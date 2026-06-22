import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as Minio from 'minio';
import bcryptjs from 'bcryptjs';
import { randomUUID } from 'node:crypto';

// ── Crypto setup ─────────────────────────────────────────────────────────────
const subtle = globalThis.crypto.subtle;
const rand   = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const enc    = new TextEncoder();

function bufToB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str);
}

// ── Clients ───────────────────────────────────────────────────────────────────
const prisma = new PrismaClient();

const minio = new Minio.Client({
  endPoint:  process.env.MINIO_ENDPOINT  || 'localhost',
  port:      parseInt(process.env.MINIO_PORT || '9000'),
  useSSL:    process.env.MINIO_USE_SSL   === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin',
});
const BUCKET = process.env.MINIO_BUCKET || 'medivault-records';

// ── Crypto helpers ────────────────────────────────────────────────────────────
async function setupUserCrypto(password: string) {
  // RSA-OAEP keypair (matches generateKeyPair in crypto.ts)
  const keyPair = await subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['wrapKey', 'unwrapKey'],
  ) as CryptoKeyPair;

  // Export public key as SPKI bytes
  const spki = await subtle.exportKey('spki', keyPair.publicKey);

  // Derive KEK from password using PBKDF2 (matches deriveKEK in crypto.ts)
  const keySalt = rand(32);
  const pwKey   = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const kek     = await subtle.deriveKey(
    { name: 'PBKDF2', salt: keySalt, iterations: 200_000, hash: 'SHA-256' },
    pwKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );

  // Wrap private key with KEK (matches wrapPrivateKey in crypto.ts)
  const privIV   = rand(12);
  const encPriv  = await subtle.wrapKey('pkcs8', keyPair.privateKey, kek, { name: 'AES-GCM', iv: privIV });

  // Recovery code (matches generateRecoveryCode + deriveRecoveryKEK in crypto.ts)
  const recovRaw  = rand(32);
  const recovCode = bufToB64(recovRaw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  const recovKey  = await subtle.importKey('raw', enc.encode(recovCode), 'PBKDF2', false, ['deriveKey']);
  const recovKEK  = await subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('medivault-recovery-v1'), iterations: 100_000, hash: 'SHA-256' },
    recovKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
  const recovIV      = rand(12);
  const encPrivRecov = await subtle.wrapKey('pkcs8', keyPair.privateKey, recovKEK, { name: 'AES-GCM', iv: recovIV });

  return { keyPair, spki, keySalt, privIV, encPriv, recovIV, encPrivRecov };
}

// ── Create user + profile ─────────────────────────────────────────────────────
async function createUser(email: string, password: string, name: string, dob: string) {
  const passwordHash = await bcryptjs.hash(password, 12);
  const crypto       = await setupUserCrypto(password);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      profiles: {
        create: {
          name,
          dob: new Date(dob),
          publicKey:                   Buffer.from(crypto.spki),
          encryptedPrivateKey:         Buffer.from(crypto.encPriv),
          privateKeyIV:                Buffer.from(crypto.privIV),
          keyWrapMethod:               'PASSWORD_DERIVED',
          keySalt:                     Buffer.from(crypto.keySalt),
          recoveryEncryptedPrivateKey: Buffer.from(crypto.encPrivRecov),
          recoveryKeyIV:               Buffer.from(crypto.recovIV),
        },
      },
    },
    include: { profiles: true },
  });

  return { user, keyPair: crypto.keyPair, profile: user.profiles[0] };
}

// ── Create encrypted medical record ──────────────────────────────────────────
async function createRecord(
  profileId: string,
  publicKey: CryptoKey,
  uploadedByProfileId: string,
  data: {
    recordType:     string;
    recordDate:     Date;
    doctorName:     string;
    fileName:       string;
    content:        string;
    doctorSummary:  string;
    patientSummary: string;
    dietAdvice?: {
      eat:     { food: string; reason: string; dailyLimit: string }[];
      avoid:   { food: string; reason: string }[];
      summary: string;
    };
  },
) {
  const recordId = randomUUID();

  // Generate DEK (matches generateDEK in crypto.ts)
  const dek = await subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt', 'wrapKey'],
  );

  // Encrypt file content (matches encryptFile in crypto.ts)
  const fileIV     = rand(12);
  const encContent = await subtle.encrypt({ name: 'AES-GCM', iv: fileIV }, dek, enc.encode(data.content));

  // Upload to MinIO (storage key format: profileId/recordId)
  const storageKey = `${profileId}/${recordId}`;
  const buf = Buffer.from(encContent);
  await minio.putObject(BUCKET, storageKey, buf, buf.length, { 'Content-Type': 'application/octet-stream' });

  // Wrap DEK with user's RSA public key (matches wrapDEK in crypto.ts)
  const wrappedDek = await subtle.wrapKey('raw', dek, publicKey, { name: 'RSA-OAEP' });

  // Encrypt AI summaries with same DEK + same IV (matches backend analyze endpoint)
  const sumIV      = rand(12);
  const encDocSum  = await subtle.encrypt({ name: 'AES-GCM', iv: sumIV }, dek, enc.encode(data.doctorSummary));
  const encPatSum  = await subtle.encrypt({ name: 'AES-GCM', iv: sumIV }, dek, enc.encode(data.patientSummary));

  // Build create data
  const createData: Parameters<typeof prisma.medicalRecord.create>[0]['data'] = {
    id:         recordId,
    profileId,
    uploadedByProfileId,
    recordType: data.recordType,
    recordDate: data.recordDate,
    doctorName: data.doctorName,
    fileName:   data.fileName,
    storageKey,
    iv:         Buffer.from(fileIV),
    recordKeys: {
      create: { profileId, wrappedDek: Buffer.from(wrappedDek) },
    },
    summary: {
      create: {
        encryptedDoctorSummary:  Buffer.from(encDocSum),
        encryptedPatientSummary: Buffer.from(encPatSum),
        iv:                      Buffer.from(sumIV),
      },
    },
  };

  // Encrypt and attach diet advice if provided
  if (data.dietAdvice) {
    const dietIV  = rand(12);
    const dietBuf = enc.encode(JSON.stringify(data.dietAdvice));
    const encDiet = await subtle.encrypt({ name: 'AES-GCM', iv: dietIV }, dek, dietBuf);
    (createData as Record<string, unknown>).dietRecommendation = {
      create: {
        encryptedRecommendation: Buffer.from(encDiet),
        iv:                      Buffer.from(dietIV),
        isStale:                 false,
      },
    };
  }

  const record = await prisma.medicalRecord.create({ data: createData });
  console.log(`    ✓ ${data.fileName}`);
  return record;
}

// Re-wrap every record owned by `ownerProfileId` to `recipient`'s public key,
// granting them decrypt access (mirrors the client-side share-on-accept flow).
async function shareAllRecords(
  ownerProfileId: string, ownerPrivateKey: CryptoKey,
  recipientProfileId: string, recipientPublicKey: CryptoKey,
) {
  const keys = await prisma.recordKey.findMany({
    where: { profileId: ownerProfileId, record: { profileId: ownerProfileId } }, // only records they OWN
    select: { recordId: true, wrappedDek: true },
  });
  for (const k of keys) {
    const dek = await subtle.unwrapKey(
      'raw', k.wrappedDek, ownerPrivateKey,
      { name: 'RSA-OAEP' }, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt', 'wrapKey'],
    );
    const wrapped = await subtle.wrapKey('raw', dek, recipientPublicKey, { name: 'RSA-OAEP' });
    await prisma.recordKey.create({ data: { recordId: k.recordId, profileId: recipientProfileId, wrappedDek: Buffer.from(wrapped) } });
  }
}

// ── Clean up existing seed users ──────────────────────────────────────────────
async function cleanupUser(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { profiles: { select: { id: true } } },
  });
  if (!user) return;

  const profileIds = user.profiles.map(p => p.id);
  if (profileIds.length > 0) {
    const records = await prisma.medicalRecord.findMany({
      where: { profileId: { in: profileIds } },
      select: { id: true },
    });
    const recordIds = records.map(r => r.id);

    if (recordIds.length > 0) {
      await prisma.dietRecommendation.deleteMany({ where: { recordId: { in: recordIds } } });
      await prisma.aiReportSummary.deleteMany({ where: { recordId: { in: recordIds } } });
      await prisma.vitalReading.deleteMany({ where: { recordId: { in: recordIds } } });
      await prisma.recordKey.deleteMany({ where: { recordId: { in: recordIds } } });
      await prisma.medicalRecord.deleteMany({ where: { id: { in: recordIds } } });
    }
    await prisma.accessGrant.deleteMany({ where: { OR: [{ grantorProfileId: { in: profileIds } }, { granteeProfileId: { in: profileIds } }] } });
    await prisma.appointment.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.conditionFlag.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.vitalReading.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.recordKey.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.emergencyCard.deleteMany({ where: { profileId: { in: profileIds } } });
    await prisma.profile.deleteMany({ where: { id: { in: profileIds } } });
  }
  await prisma.user.delete({ where: { id: user.id } });
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n🌱  MediVault seed starting…\n');

  // Ensure MinIO bucket
  const bucketExists = await minio.bucketExists(BUCKET);
  if (!bucketExists) {
    await minio.makeBucket(BUCKET);
    console.log(`  ✓ Created MinIO bucket: ${BUCKET}`);
  }

  // Clean previous seed data
  console.log('  Cleaning up previous seed data…');
  await cleanupUser('piyush@gmail.com');
  await cleanupUser('ramesh.sharma@gmail.com');

  // ── 1. Create piyush@gmail.com ───────────────────────────────────────────
  console.log('\n👤  Creating piyush@gmail.com (password: Demo@123456)…');
  const piyush = await createUser('piyush@gmail.com', 'Demo@123456', 'Piyush Sharma', '1992-07-14');
  const pid = piyush.profile.id;
  const pubKey = piyush.keyPair.publicKey;
  console.log(`    Profile ID: ${pid}`);

  // Physical details + signup-time conditions
  await prisma.profile.update({
    where: { id: pid },
    data: {
      height: 174,
      weight: 70.5,
      signupConditions: JSON.stringify(['Sinus']),
    },
  });

  // ── 2. Create 10 medical records ─────────────────────────────────────────
  console.log('\n📄  Creating 10 medical records…');

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2025-11-05'),
    doctorName:  'Dr. Meera Patel',
    fileName:    'CBC_Nov2025.txt',
    content: `COMPLETE BLOOD COUNT (CBC)
Patient: Piyush Sharma  DOB: 14-Jul-1992  Age: 33Y
Date: 05-Nov-2025  Lab: SRL Diagnostics

TEST                   RESULT    UNIT      REF RANGE
Hemoglobin (Hb)        11.2      g/dL      13.5–17.5  [LOW]
RBC Count              4.1       million/µL 4.5–5.9
WBC Count              7,800     /µL       4,000–11,000
Platelets              210,000   /µL       1,50,000–4,00,000
MCV                    72        fL        80–100      [LOW]
MCH                    23        pg        27–33       [LOW]
MCHC                   30        g/dL      31.5–34.5   [LOW]
RDW                    16.5      %         11.5–14.5   [HIGH]

Impression: Hypochromic microcytic anemia. Pattern consistent with iron deficiency.
Suggested: Serum Iron, TIBC, Ferritin.
Reporting Pathologist: Dr. Suresh Nair, MD (Pathology)`,
    doctorSummary: `Clinical Summary – CBC (05-Nov-2025)

Patient presents with mild hypochromic microcytic anemia (Hb 11.2 g/dL; ref 13.5–17.5). The red cell indices (MCV 72 fL, MCH 23 pg, MCHC 30 g/dL) and elevated RDW (16.5%) are consistent with iron deficiency anemia (IDA), which is the most common nutritional deficiency globally.

Differential diagnosis includes: (1) Iron deficiency anemia – most likely given microcytic hypochromic picture; (2) Thalassaemia trait – less likely without family history; (3) Anaemia of chronic disease – unlikely without underlying chronic illness evidence.

Recommended investigations: Serum ferritin (most sensitive for iron stores), serum iron, TIBC. Start empirical iron supplementation pending results. Dietary counselling for iron-rich foods and vitamin C co-administration advised.

Follow-up CBC in 8–12 weeks after therapy initiation.`,
    patientSummary: `Your Blood Count Results – What They Mean

Your hemoglobin (the protein in red blood cells that carries oxygen) is 11.2 g/dL, which is slightly below the normal range for men (13.5–17.5 g/dL). This means your blood isn't carrying as much oxygen as it should.

The pattern of your results – smaller and paler red blood cells than normal – points to iron deficiency anemia. This is very common and very treatable. Your body simply doesn't have enough iron to make healthy red blood cells.

What you might feel: fatigue, shortness of breath on exertion, pale skin, or cold hands/feet.

Good news: Iron supplementation and dietary changes (see Diet Advisor) typically show improvement in 6–8 weeks. We'll recheck your CBC in about 3 months.`,
    dietAdvice: {
      eat: [
        { food: 'Spinach (palak) & leafy greens', reason: 'Highest plant-based iron source; cook with lemon juice to boost absorption', dailyLimit: '1 bowl cooked daily' },
        { food: 'Rajma (kidney beans) & moong dal', reason: 'Excellent non-haem iron + protein; pair with tomatoes', dailyLimit: '1 katori cooked' },
        { food: 'Pomegranate (anar)', reason: 'Rich in iron and vitamin C which doubles iron absorption', dailyLimit: '1 fruit or 1 glass juice' },
        { food: 'Sesame seeds (til) & pumpkin seeds', reason: '14 mg iron per 100 g – one of highest plant sources', dailyLimit: '1–2 tbsp' },
        { food: 'Jaggery (gur)', reason: 'Contains 11 mg iron per 100 g; traditional and effective', dailyLimit: '1 small piece' },
        { food: 'Amla (Indian gooseberry)', reason: 'Highest natural vitamin C source in Indian diet; dramatically boosts iron absorption', dailyLimit: '1–2 fresh or 1 tsp powder' },
      ],
      avoid: [
        { food: 'Tea & coffee with meals', reason: 'Tannins bind iron and reduce absorption by up to 60%. Drink 1 hour before or after meals.' },
        { food: 'Maida-based foods (white bread, biscuits)', reason: 'Phytates in refined grains inhibit iron absorption.' },
        { food: 'Excessive calcium-rich foods at iron-rich meals', reason: 'Calcium competes with iron at the intestinal absorption site. Space dairy 2 hours from iron-rich meals.' },
      ],
      summary: 'Based on your CBC showing iron deficiency anemia (Hb 11.2 g/dL), focus on iron-rich Indian foods paired with vitamin C. Eat spinach, dal, rajma, and til daily. Take iron supplement (if prescribed) with water or amla juice – never with milk or tea. Avoid tea/coffee within 1 hour of meals. Your hemoglobin typically improves in 6–8 weeks with good compliance.',
    },
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2025-11-05'),
    doctorName:  'Dr. Meera Patel',
    fileName:    'LipidPanel_Nov2025.txt',
    content: `LIPID PROFILE
Patient: Piyush Sharma  DOB: 14-Jul-1992
Date: 05-Nov-2025  Lab: SRL Diagnostics

TEST                    RESULT    UNIT    REF RANGE       STATUS
Total Cholesterol       212       mg/dL   <200            BORDERLINE HIGH
HDL Cholesterol         44        mg/dL   >40 (men)       NORMAL (LOW NORMAL)
LDL Cholesterol         142       mg/dL   <100 optimal    HIGH
                                          <130 near opt.
Triglycerides           185       mg/dL   <150            BORDERLINE HIGH
VLDL                    37        mg/dL   5–40            NORMAL
TC/HDL Ratio            4.82              <5              BORDERLINE
Non-HDL Cholesterol     168       mg/dL   <130            HIGH

Reporting Pathologist: Dr. Suresh Nair`,
    doctorSummary: `Clinical Summary – Lipid Profile (05-Nov-2025)

Patient (33M) presents with borderline dyslipidaemia: Total cholesterol 212 mg/dL (borderline high), LDL 142 mg/dL (above 130 mg/dL near-optimal threshold for low-risk individuals), HDL 44 mg/dL (low-normal), and borderline elevated triglycerides at 185 mg/dL.

Risk stratification: Low-moderate cardiovascular risk (young male, no diabetes, no hypertension documented, non-smoker). ASCVD 10-year risk calculation pending BP data.

Management plan: (1) Therapeutic lifestyle changes (TLC) – dietary modification, weight management, 150 min/week aerobic exercise; (2) Statin therapy not indicated at this stage; (3) Repeat lipid profile in 3–6 months to assess response to TLC; (4) Address modifiable risk factors.

Target LDL: <130 mg/dL (near-optimal for low-risk). Target TG: <150 mg/dL.`,
    patientSummary: `Your Cholesterol Results – What They Mean

Cholesterol is a fatty substance your body needs, but too much can clog arteries over time.
AI Advisor
Your Total Cholesterol is 212 mg/dL – slightly above the ideal of 200. Think of it as a warning signal, not an emergency.

Your LDL ("bad" cholesterol) is 142 mg/dL. This is the type that deposits in artery walls. Ideal is under 100; yours needs improvement.

Your HDL ("good" cholesterol) is 44 mg/dL. HDL cleans up LDL. Yours is in the normal range but could be higher – exercise helps this the most.

Your Triglycerides are 185 mg/dL – slightly high. Sugar, refined carbs, and alcohol raise these the most.

The great news: At your age, lifestyle changes alone can bring these to normal within 3–6 months. No medication is needed yet. See your Diet Advisor for specific food guidance.`,
    dietAdvice: {
      eat: [
        { food: 'Oats (daliya/oats porridge)', reason: 'Beta-glucan fibre directly lowers LDL cholesterol by binding bile acids', dailyLimit: '1 bowl breakfast' },
        { food: 'Flaxseeds (alsi)', reason: 'Rich in omega-3 ALA and lignans; lowers LDL and triglycerides', dailyLimit: '1 tbsp ground, add to roti dough' },
        { food: 'Walnuts (akhrot)', reason: 'Only nut with significant omega-3; raises HDL', dailyLimit: '5–7 halves daily' },
        { food: 'Garlic (lahsun)', reason: 'Allicin in raw garlic lowers total cholesterol 10–15%', dailyLimit: '2 raw cloves empty stomach' },
        { food: 'Beans & lentils (all dals, rajma, chana)', reason: 'Soluble fibre binds cholesterol; protein replaces animal fat', dailyLimit: '1 katori per meal' },
        { food: 'Bhindi (okra)', reason: 'Unusually high soluble fibre (mucilage) that traps cholesterol', dailyLimit: '1 serving 3x/week' },
      ],
      avoid: [
        { food: 'Ghee, butter & full-fat dairy in excess', reason: 'Saturated fat raises LDL. Limit to 1 tsp ghee per day; switch to low-fat dairy.' },
        { food: 'Fried snacks (samosa, chips, pakoda)', reason: 'Trans fats from reused oils are the worst cholesterol-raisers.' },
        { food: 'White rice in large portions', reason: 'Refined carbs spike triglycerides. Switch to brown rice or eat smaller portions with dal.' },
        { food: 'Sweets, mithai & sugar-sweetened drinks', reason: 'Excess sugar converts to triglycerides in the liver.' },
      ],
      summary: 'Your LDL of 142 mg/dL and triglycerides of 185 mg/dL are both higher than ideal. A 3-month dietary intervention can realistically reduce LDL by 20–30 mg/dL. Eat oats for breakfast daily, replace snacks with walnuts, increase dal/beans intake, and strictly cut fried foods and sweets. Add 30 min brisk walking 5 days/week – this raises your HDL (good cholesterol) faster than any food.',
    },
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2025-11-10'),
    doctorName:  'Pathcare Labs',
    fileName:    'FastingGlucose_Nov2025.txt',
    content: `BLOOD GLUCOSE (FASTING) & HbA1c
Patient: Piyush Sharma  Date: 10-Nov-2025
Lab: Pathcare Diagnostics

TEST              RESULT   UNIT    REF RANGE    STATUS
Fasting Glucose   104      mg/dL   70–99        PRE-DIABETIC
HbA1c             6.0      %       <5.7 Normal  BORDERLINE PRE-DIABETIC
                                   5.7–6.4 Pre-DM

Note: Repeat fasting glucose after 3 months recommended.`,
    doctorSummary: `Clinical Summary – Fasting Glucose & HbA1c (10-Nov-2025)

Fasting plasma glucose 104 mg/dL (pre-diabetic range: 100–125 mg/dL per ADA criteria) with HbA1c 6.0% (pre-diabetes: 5.7–6.4%). This is early-stage pre-diabetes identified at a routine screen.

Pre-diabetes indicates impaired fasting glucose and/or impaired glucose tolerance. Without intervention, ~15–30% of pre-diabetics progress to T2DM within 5 years. With lifestyle intervention (5–7% weight loss, 150 min/week exercise), progression risk reduced by 58% (Diabetes Prevention Program).

Management: (1) Intensive lifestyle counselling; (2) Dietary carbohydrate modification; (3) Aerobic exercise ≥150 min/week; (4) Repeat FBS and HbA1c in 3 months; (5) Metformin not indicated at this stage; (6) Monitor for other metabolic syndrome components (BP, lipids, waist circumference).`,
    patientSummary: `Your Blood Sugar Results – Early Warning Detected

Normal fasting blood sugar is under 100 mg/dL. Yours is 104 mg/dL – just above normal. This is called "pre-diabetes."

Think of it as a yellow traffic light. You haven't crossed into diabetes, but your body is showing early signs of difficulty managing sugar. Your HbA1c of 6.0% (a 3-month average) also shows you're in the pre-diabetic zone.

This is actually good news – you've caught it early when it's completely reversible. With lifestyle changes:
• 58% of people with pre-diabetes never develop full diabetes
• Changes work faster at this stage than with medication

Main culprits to address: refined carbs (white rice, maida), sweet drinks, and sedentary lifestyle.

Your next test in 3 months will show if the changes are working.`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'consultation',
    recordDate:  new Date('2025-12-15'),
    doctorName:  'Dr. Arjun Mehta (Cardiologist)',
    fileName:    'CardiologyConsult_Dec2025.txt',
    content: `CARDIOLOGY CONSULTATION
Patient: Piyush Sharma  Age: 33  Date: 15-Dec-2025
Consultant: Dr. Arjun Mehta, DM Cardiology, Fortis Hospital

PRESENTING COMPLAINTS:
Referred for cardiac evaluation in context of borderline dyslipidaemia and family history (father: hypertension, dyslipidaemia).

EXAMINATION:
BP: 126/83 mmHg (borderline; repeat in office: 124/82)
Heart Rate: 72 bpm regular
BMI: 24.1 kg/m²
Heart sounds: S1 S2 normal, no murmurs
Peripheral pulses: All present, equal bilaterally

INVESTIGATIONS REVIEWED:
Lipid profile Nov-2025: LDL 142, TG 185
ECG (today): Normal sinus rhythm, no ST-T changes
Echo (today): EF 62%, no wall motion abnormalities, mild trace MR (insignificant)

IMPRESSION:
1. Borderline dyslipidaemia – lifestyle-modifiable, no pharmacotherapy yet
2. Borderline elevated BP – white-coat component possible; home BP monitoring advised
3. Family history of cardiovascular disease (paternal) – risk factor

PLAN:
- Lifestyle modification: Mediterranean/DASH diet, exercise 150 min/week
- Home BP monitoring log for 4 weeks
- Statin deferred; reassess lipids at 6 months
- Repeat consult in 6 months

Dr. Arjun Mehta, DM Cardiology`,
    doctorSummary: `Clinical Notes – Cardiology Consultation (15-Dec-2025)

33-year-old male referred for cardiovascular risk evaluation. Asymptomatic. Family history significant for paternal hypertension and dyslipidaemia (father aged 62, on amlodipine + atorvastatin).

Findings: BP 126/83 mmHg (borderline Stage 1; likely white coat effect given office measurement); normal cardiac examination. Echocardiography: EF 62% (normal), structurally normal heart, insignificant trace mitral regurgitation (common incidental finding). ECG: normal sinus rhythm.

Risk assessment: 10-year ASCVD risk estimated <5% (low). Framingham score: 3%. No immediate pharmacological intervention required. Lifestyle modification is first-line and highly effective at this stage.

Recommendations: (1) DASH/Mediterranean dietary pattern; (2) aerobic exercise 150 min/week (target HR 60–70% max); (3) home BP monitoring x4 weeks (target <130/80); (4) Repeat lipids at 6 months; (5) Consider statin only if LDL remains >130 after 6-month TLC.`,
    patientSummary: `Your Cardiology Check-up Results

The cardiologist did a thorough check of your heart and blood pressure. Here's the summary:

Your Heart: Normal. An echocardiogram (heart ultrasound) showed your heart is pumping well (62% efficiency, which is good). ECG (electrical activity) was also completely normal.

Your Blood Pressure: 126/83 mmHg – slightly above ideal (120/80). The doctor noted this might be partly due to "white coat effect" (BP rises in clinics). Home monitoring will tell us the true picture.

Given your family history (father has heart disease), the cardiologist wants to keep close watch. But the message is reassuring: at 33, you have time to reverse these trends with lifestyle changes. No medication needed yet.

Action items from the cardiologist:
1. Check BP at home twice daily for 4 weeks
2. Start 30 min brisk walking 5 days/week
3. Follow the dietary changes discussed
4. Repeat check-up in 6 months`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2026-01-08'),
    doctorName:  'SRL Diagnostics',
    fileName:    'ThyroidFunction_Jan2026.txt',
    content: `THYROID FUNCTION TEST (TFT)
Patient: Piyush Sharma  Date: 08-Jan-2026
Lab: SRL Diagnostics

TEST        RESULT    UNIT    REF RANGE      STATUS
TSH         2.8       µIU/mL  0.5–5.0        NORMAL
Free T3     3.1       pg/mL   2.3–4.2        NORMAL
Free T4     1.2       ng/dL   0.89–1.76      NORMAL

Anti-TPO Antibodies: Not done (add if clinical suspicion of Hashimoto's)

Impression: Thyroid function within normal limits. No evidence of hypothyroidism or hyperthyroidism.`,
    doctorSummary: `Clinical Summary – Thyroid Function Test (08-Jan-2026)

Thyroid function tests are within normal limits: TSH 2.8 µIU/mL (normal 0.5–5.0), Free T3 3.1 pg/mL (normal), Free T4 1.2 ng/dL (normal). No thyroid dysfunction detected. TSH is in the mid-normal range, suggesting a well-functioning pituitary-thyroid axis.

Clinical note: Thyroid disorders were screened given the context of unexplained fatigue and anemia. Normal thyroid function effectively excludes hypothyroidism as a contributing cause of his fatigue and anemia. The anaemia is most consistent with iron deficiency as identified on previous CBC.

No thyroid-related management needed. Repeat TFT only if symptoms of thyroid dysfunction develop.`,
    patientSummary: `Your Thyroid Test Results – All Normal!

Your thyroid is working perfectly. The thyroid gland regulates your metabolism, energy levels, and many body functions. We checked it because fatigue and anemia can sometimes be caused by a slow thyroid (hypothyroidism).

All three thyroid hormones (TSH, T3, T4) are in the healthy range. This is good news – it means your tiredness and low hemoglobin are NOT due to a thyroid problem.

We can focus on the iron deficiency we found earlier as the main cause of your fatigue. No thyroid medication or follow-up needed.`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2026-02-12'),
    doctorName:  'Pathcare Labs',
    fileName:    'IronStudies_Feb2026.txt',
    content: `IRON STUDIES & SERUM FERRITIN
Patient: Piyush Sharma  Date: 12-Feb-2026
Lab: Pathcare Diagnostics

TEST              RESULT    UNIT       REF RANGE (Men)  STATUS
Serum Iron        52        µg/dL      65–175           LOW
TIBC              430       µg/dL      250–370          HIGH
Transferrin Sat   12.1      %          20–50%           LOW
Serum Ferritin    9         ng/mL      30–400           LOW (Iron depletion)

Blood Glucose (Fasting): 98 mg/dL [Normal – improving from 104 in Nov-2025]
Hemoglobin (spot check): 11.5 g/dL [Mildly low – slight improvement]

Conclusion: Confirmed Iron Deficiency Anemia. Oral iron therapy recommended.
Reporting: Dr. Priya Singh, MD Pathology`,
    doctorSummary: `Clinical Summary – Iron Studies (12-Feb-2026)

Comprehensive iron studies confirm iron deficiency anemia: Serum iron 52 µg/dL (low; N 65–175), TIBC 430 µg/dL (high, indicating increased iron-binding capacity due to depleted stores), transferrin saturation 12.1% (low; N 20–50%), and serum ferritin 9 ng/mL (critically low; N 30–400 – iron depletion stage).

Incidentally: Fasting glucose improved to 98 mg/dL (from 104 in Nov-2025), suggesting positive response to dietary changes. Spot Hb 11.5 g/dL shows early improvement from 11.2 in November.

Diagnosis: Confirmed iron deficiency anemia (IDA) – Stage III (iron depletion with anemia). Oral iron supplementation is first-line. Ferrous sulphate 200 mg (65 mg elemental iron) BID or ferrous bis-glycinate 100 mg daily – better tolerability. Add Vitamin C 500 mg with each dose for enhanced absorption. Duration: minimum 3–6 months.`,
    patientSummary: `Your Iron Test Results – Confirmed Iron Deficiency

These tests confirm that your anaemia is caused by iron deficiency. Here's what the tests found:

Your Iron Level: 52 µg/dL (should be 65–175) – Low. Your body's iron supply is running low.

Your Ferritin: 9 ng/mL (should be 30–400) – This is the most important number. Ferritin is your body's iron store. At 9, your tank is almost empty.

Your TIBC: 430 (should be under 370) – High TIBC means your blood is desperately trying to grab more iron from food and supplements. It's like an empty truck with many hooks, waiting for cargo.

Good news from this test: Your blood sugar dropped from 104 to 98 – back to normal! Your dietary changes are working.

Next step: Start prescribed iron supplements. Take them with amla juice or orange juice (vitamin C doubles absorption). Never with milk or tea.`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2026-03-18'),
    doctorName:  'Dr. Meera Patel',
    fileName:    'CBC_Followup_Mar2026.txt',
    content: `COMPLETE BLOOD COUNT (CBC) – FOLLOW UP
Patient: Piyush Sharma  Date: 18-Mar-2026
Lab: SRL Diagnostics  (3 months after iron supplementation started)

TEST              RESULT   UNIT       PREV (Nov-25)  CHANGE
Hemoglobin (Hb)   11.5     g/dL       11.2           +0.3 ↑
MCV               76       fL         72             +4 ↑
MCH               25       pg         23             +2 ↑
MCHC              31       g/dL       30             +1 ↑
RDW               15.5     %          16.5           -1 ↓ (improving)
RBC               4.3      million/µL  4.1            +0.2 ↑
WBC               8,200    /µL        7,800          Normal
Platelets         220,000  /µL        210,000        Normal

Response to therapy: Partial improvement. Continue iron therapy.
Target Hb for men: 13.5 g/dL – expect to reach in 3–4 more months.`,
    doctorSummary: `Clinical Summary – CBC Follow-up (18-Mar-2026)

Three months post-iron supplementation initiation: Hb has risen from 11.2 to 11.5 g/dL (+0.3 g/dL). Red cell indices improving: MCV 76 fL (from 72; approaching normal 80+), MCH 25 pg (from 23). RDW decreasing (16.5 → 15.5%), indicating normalization of red cell size. Partial response to iron therapy – expected at 3 months.

Expected trajectory: Full hemoglobin repletion (Hb ≥13.5 g/dL for males) typically takes 4–6 months of adequate therapy. Iron stores (ferritin) take an additional 3 months to replete after Hb normalises.

Continue iron supplementation. Emphasise compliance and co-administration with vitamin C. Avoid antacids/PPI concurrent use. Repeat CBC at 3 months.`,
    patientSummary: `Your CBC Follow-up – Progress Report

Good news! Your iron treatment is working.

Compared to November:
• Hemoglobin: 11.2 → 11.5 g/dL (going up ✓)
• Red cell size (MCV): 72 → 76 fL (getting more normal ✓)
• Red cell irregularity (RDW): 16.5% → 15.5% (decreasing = more uniform cells ✓)

The improvement is real but gradual – this is expected. Iron deficiency anemia takes 4–6 months of treatment to fully correct. Think of it like refilling a nearly empty water tank – it takes time even with a good flow.

Your target is hemoglobin of 13.5 g/dL or more. You're at 11.5. You'll get there by June if you keep up with:
1. Your iron tablets (with vitamin C, not tea/milk)
2. Iron-rich foods daily (spinach, dal, til)
3. Avoiding tea/coffee with meals`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'lab_report',
    recordDate:  new Date('2026-04-22'),
    doctorName:  'Pathcare Labs',
    fileName:    'LipidProfile_Apr2026.txt',
    content: `LIPID PROFILE – FOLLOW UP
Patient: Piyush Sharma  Date: 22-Apr-2026
Lab: Pathcare Diagnostics  (5 months after lifestyle changes)

TEST                    RESULT    UNIT    PREV (Nov-25)  CHANGE
Total Cholesterol       196       mg/dL   212            -16 ↓ IMPROVED
HDL Cholesterol         47        mg/dL   44             +3 ↑ IMPROVED
LDL Cholesterol         128       mg/dL   142            -14 ↓ IMPROVED
Triglycerides           165       mg/dL   185            -20 ↓ IMPROVED
VLDL                    33        mg/dL   37             -4 ↓ IMPROVED
TC/HDL Ratio            4.17              4.82           IMPROVED
Non-HDL Cholesterol     149       mg/dL   168            -19 ↓ IMPROVED

5-month lifestyle change results: All parameters improved.
Continue current regimen. Consider adding omega-3 for TG reduction.`,
    doctorSummary: `Clinical Summary – Lipid Profile Follow-up (22-Apr-2026)

Excellent response to 5 months of therapeutic lifestyle changes (TLC): Total cholesterol reduced 212→196 mg/dL (-7.5%), LDL 142→128 mg/dL (-9.9%), HDL improved 44→47 mg/dL (+6.8%), triglycerides 185→165 mg/dL (-10.8%). All parameters trending in correct direction.

LDL is now 128 mg/dL – approaching the <130 near-optimal target for a low-risk individual. Further reduction expected with continued adherence. Statin therapy remains deferred. TC/HDL ratio improved to 4.17 (from 4.82) – significant cardiovascular risk improvement.

Management: Continue TLC. Consider adding omega-3 fatty acid supplementation (1–2 g EPA+DHA daily) for TG reduction. Repeat lipids in 2–3 months. Target: LDL <100 mg/dL (optimal), TG <150 mg/dL.`,
    patientSummary: `Your Cholesterol Results – 5 Months Later

Excellent progress! Your lifestyle changes are clearly working. Every single number has improved:

Compared to November:
• Total Cholesterol: 212 → 196 mg/dL (now in "desirable" range ✓)
• LDL ("bad" cholesterol): 142 → 128 mg/dL (down 14 points ✓)
• HDL ("good" cholesterol): 44 → 47 mg/dL (going up ✓)
• Triglycerides: 185 → 165 mg/dL (coming down ✓)

You've achieved this without any medication – just dietary changes and exercise. That's genuinely impressive.

What's next: Keep going! Your LDL target is under 130 (you're almost there). The doctor may suggest an omega-3 supplement (fish oil or flaxseed oil) to help bring triglycerides further down. A final check in a couple of months should show you at target.`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'prescription',
    recordDate:  new Date('2026-05-10'),
    doctorName:  'Dr. Anil Kumar (Gen. Medicine)',
    fileName:    'Rx_IronOmega3_May2026.txt',
    content: `PRESCRIPTION
Dr. Anil Kumar, MBBS, MD (Internal Medicine)
Reg. No: MH/12345  Apollo Clinic, Pune

Patient: Piyush Sharma  Age: 33Y
Date: 10-May-2026  Wt: 70.5 kg

Rx:
1. Ferrous Bisglycinate 100 mg
   1 tablet DAILY, morning on empty stomach with half glass orange juice
   Duration: 3 months

2. Vitamin C (Ascorbic Acid) 500 mg
   1 tablet with iron tablet
   Duration: 3 months

3. Omega-3 Fatty Acids (EPA + DHA) 1000 mg
   1 capsule TWICE daily with meals
   Duration: 3 months

Advice:
- Avoid taking iron with antacids, milk, tea or coffee
- Iron tablet may cause dark stools (harmless)
- Report if stomach upset is severe (can switch to evening dose with food)
- Repeat CBC and Lipid profile in 6 weeks

Dr. Anil Kumar`,
    doctorSummary: `Prescription Summary – Iron & Lipid Management (10-May-2026)

Prescription issued for:
(1) Ferrous bisglycinate 100 mg daily: Chelated iron form with superior GI tolerability vs. ferrous sulphate. Target: replete iron stores (ferritin >30 ng/mL). Co-prescribe vitamin C 500 mg for absorption enhancement.

(2) Omega-3 fatty acids 1000 mg EPA+DHA twice daily: Indicated for borderline hypertriglyceridaemia (TG 165 mg/dL as of April 2026). At 2 g/day, expected TG reduction: 20–30%. Evidence also supports modest HDL raising (+1–3 mg/dL) and anti-inflammatory benefit.

Monitoring: CBC + ferritin at 6 weeks to assess iron supplementation response. Lipid profile at 6 weeks to assess omega-3 TG response. If adequate response, continue for total 6-month course. Patient counselled on medication-food interactions.`,
    patientSummary: `Your Prescription – What to Take and How

Dr. Anil Kumar has prescribed 3 items:

1. IRON TABLET (Ferrous Bisglycinate 100 mg) – Once daily, morning
   This is a gentler form of iron than usual. Take it on an empty stomach with the Vitamin C tablet.
   Expected effect: Hemoglobin should reach 13+ g/dL within 6–8 weeks.
   Side effect: Your stools may turn dark/black – this is NORMAL and harmless.

2. VITAMIN C (500 mg) – Once daily, with iron tablet
   Doubles the amount of iron your gut absorbs. Always take with the iron tablet, not separately.

3. OMEGA-3 CAPSULES (1000 mg) – Twice daily, with meals
   These are fish oil capsules for your triglycerides (high-fat in blood). They help bring levels down safely.
   Take with food to prevent fishy taste/burps.

Remember: Take iron AT LEAST 2 hours away from milk, antacids, or tea. The orange juice is key – it helps iron absorb.`,
  });

  await createRecord(pid, pubKey, pid, {
    recordType:  'consultation',
    recordDate:  new Date('2026-05-18'),
    doctorName:  'Dr. Meera Patel',
    fileName:    'AnnualCheckup_May2026.txt',
    content: `ANNUAL HEALTH CHECKUP – SUMMARY
Patient: Piyush Sharma  Age: 33Y  Date: 18-May-2026
Consulting Physician: Dr. Meera Patel, MD (Family Medicine)

VITALS:
Blood Pressure:    118/76 mmHg        (TARGET ACHIEVED ✓)
Heart Rate:        70 bpm regular
Weight:            70.5 kg  (Height: 174 cm; BMI 23.3 – NORMAL ✓)
Temperature:       98.4°F
SpO2:              99%

INVESTIGATIONS TODAY:
Hemoglobin:        11.8 g/dL          [Improving – was 11.2 in Nov-25]
Fasting Glucose:   92 mg/dL           [NORMAL – was 104 in Nov-25]
LDL Cholesterol:   122 mg/dL          [Improving – was 142 in Nov-25]
Total Cholesterol: 184 mg/dL          [NORMAL – was 212 in Nov-25]
Triglycerides:     152 mg/dL          [Near target – was 185 in Nov-25]
HDL:               51 mg/dL           [IMPROVED – was 44 in Nov-25]

OVERALL ASSESSMENT:
Remarkable improvement across all metabolic parameters over 6 months.
Continue current management. Review iron supplementation at 8 weeks.

Plan:
- Continue Ferrous Bisglycinate + Vit C x 8 more weeks
- Continue Omega-3 1000mg BD x 3 months
- Diet: maintain current improvements
- Exercise: continue 30 min/day, 5 days/week
- Next annual checkup: May 2027
- Endocrinology follow-up booked: June 28, 2026

Dr. Meera Patel`,
    doctorSummary: `Annual Health Assessment – Clinical Summary (18-May-2026)

Comprehensive review of a 33-year-old male who was identified with multiple metabolic risk factors in November 2025 (iron deficiency anemia, borderline dyslipidaemia, borderline pre-diabetes, elevated BP) and instituted an intensive lifestyle modification program with targeted supplementation.

6-month outcomes:
• BP: 126/83 → 118/76 mmHg (now normotensive; excellent response)
• Hemoglobin: 11.2 → 11.8 g/dL (improving; iron therapy ongoing)
• Fasting glucose: 104 → 92 mg/dL (reverted to normal range; pre-diabetes reversed)
• LDL: 142 → 122 mg/dL (14% reduction; near-optimal range achieved)
• Total cholesterol: 212 → 184 mg/dL (13% reduction; now desirable)
• HDL: 44 → 51 mg/dL (16% improvement)
• BMI: remains 23.3 (healthy)

Assessment: Exceptional lifestyle change response. Pre-diabetes reversed. BP normalised. Dyslipidaemia substantially improved without pharmacotherapy. Iron deficiency anemia in recovery phase. Cardiovascular risk profile markedly improved.

Continue current management. Projected full hemoglobin normalisation by July–August 2026.`,
    patientSummary: `Your Annual Check-up – 6-Month Report Card

This check-up compared where you are now vs. when we started in November. The results are remarkable.

Your 6-Month Progress:

Blood Pressure: 126/83 → 118/76 ✓ NORMAL (heart-healthy target!)
Blood Sugar: 104 → 92 ✓ NORMAL (pre-diabetes reversed!)
Total Cholesterol: 212 → 184 ✓ NORMAL
LDL Cholesterol: 142 → 122 ✓ IMPROVED (14% drop)
HDL Cholesterol: 44 → 51 ✓ IMPROVED (good cholesterol going up!)
Hemoglobin: 11.2 → 11.8 – Still improving (iron therapy working)

Weight & BMI: 70.5 kg, BMI 23.3 – Healthy range, maintained

In 6 months, through diet and lifestyle changes alone, you:
• Reversed pre-diabetes
• Normalised your blood pressure
• Significantly improved all cholesterol levels
• Brought hemoglobin up (still in progress)

One ongoing item: Hemoglobin is still slightly low (11.8; target >13.5). Continue iron tablets for 8 more weeks. Everything else is looking great.`,
  });

  // ── 2b. Give each record a friendly name ──────────────────────────────────
  const RECORD_TITLES: Record<string, string> = {
    'CBC_Nov2025.txt':            'Complete Blood Count — Nov 2025',
    'LipidPanel_Nov2025.txt':     'Lipid Profile — Nov 2025',
    'FastingGlucose_Nov2025.txt': 'Fasting Glucose & HbA1c — Nov 2025',
    'CardiologyConsult_Dec2025.txt': 'Cardiology Consultation — Dec 2025',
    'ThyroidFunction_Jan2026.txt':   'Thyroid Function Test — Jan 2026',
    'IronStudies_Feb2026.txt':       'Iron Studies & Ferritin — Feb 2026',
    'CBC_Followup_Mar2026.txt':      'CBC Follow-up — Mar 2026',
    'LipidProfile_Apr2026.txt':      'Lipid Profile Follow-up — Apr 2026',
    'Rx_IronOmega3_May2026.txt':     'Prescription: Iron & Omega-3 — May 2026',
    'AnnualCheckup_May2026.txt':     'Annual Health Checkup — May 2026',
  };
  for (const [fileName, title] of Object.entries(RECORD_TITLES)) {
    await prisma.medicalRecord.updateMany({ where: { profileId: pid, fileName }, data: { title } });
  }

  // ── 3. Add health conditions ──────────────────────────────────────────────
  console.log('\n🏥  Adding health conditions…');
  await prisma.conditionFlag.createMany({
    data: [
      { profileId: pid, type: 'chronic_condition', label: 'Iron Deficiency Anemia',  severity: 'mild',     notedAt: new Date('2025-11-05') },
      { profileId: pid, type: 'chronic_condition', label: 'Dyslipidaemia (Borderline)', severity: 'mild',  notedAt: new Date('2025-11-05') },
      { profileId: pid, type: 'chronic_condition', label: 'Pre-diabetes (Reversed)',  severity: 'resolved', notedAt: new Date('2025-11-10') },
      { profileId: pid, type: 'allergy',           label: 'Dust Mite Allergy',        severity: 'mild',    notedAt: new Date('2025-09-01') },
    ],
  });
  console.log('    ✓ 4 conditions added');

  // ── 3b. Emergency card (plaintext by design) ──────────────────────────────
  console.log('\n🚑  Creating emergency card…');
  await prisma.emergencyCard.upsert({
    where: { profileId: pid },
    update: {},
    create: {
      profileId: pid,
      bloodGroup: 'B+',
      summary: `33-year-old male (Piyush Sharma, DOB 14-Jul-1992) presenting with iron deficiency anemia (current Hb 11.8 g/dL, improving from 11.2 with ferrous bisglycinate 100mg daily + Vitamin C). Borderline dyslipidaemia improving with lifestyle changes: LDL 122 mg/dL (down from 142), total cholesterol 184 (down from 212), HDL 51 (up from 44). Pre-diabetes reversed — fasting glucose 92 mg/dL (was 104). Blood pressure normalised at 118/76 mmHg. Currently on Omega-3 1000mg BD for residual hypertriglyceridaemia (TG 152). Thyroid function normal (TSH 2.8). Cardiac evaluation normal — Echo EF 62%, no structural abnormalities. BMI 23.3 (healthy). Family history significant for paternal hypertension and T2DM. Known dust mite allergy (mild). No drug allergies documented.`,
      conditions: JSON.stringify([
        'Iron Deficiency Anemia (mild, improving)',
        'Dyslipidaemia (borderline, improving)',
        'Dust Mite Allergy (mild)',
      ]),
      medications: JSON.stringify([
        'Ferrous Bisglycinate 100mg — 1 tablet daily (morning, empty stomach)',
        'Vitamin C 500mg — 1 tablet daily (with iron)',
        'Omega-3 (EPA+DHA) 1000mg — 1 capsule twice daily with meals',
      ]),
      allergies: JSON.stringify([
        'Dust mites (mild)',
      ]),
    },
  });
  console.log('    ✓ Emergency card created');

  // ── 4. Add appointments ───────────────────────────────────────────────────
  console.log('\n📅  Adding appointments…');
  await prisma.appointment.createMany({
    data: [
      { profileId: pid, doctorName: 'Dr. Meera Patel', location: 'Apollo Clinic, Pune',     scheduledAt: new Date('2026-05-18T08:00:00'), notes: 'Annual health checkup – completed' },
      { profileId: pid, doctorName: 'Dr. Arjun Mehta (Cardiology)', location: 'Fortis Hospital', scheduledAt: new Date('2026-06-18T08:00:00'), notes: 'Lipid profile review + BP check' },
      { profileId: pid, doctorName: 'Dr. Shalini Iyer (Endocrinology)', location: 'KEM Hospital, Pune', scheduledAt: new Date('2026-06-28T10:30:00'), notes: 'Thyroid & glucose follow-up' },
      { profileId: pid, doctorName: 'Dr. Meera Patel', location: 'Apollo Clinic, Pune',     scheduledAt: new Date('2026-07-15T11:00:00'), notes: 'CBC + ferritin recheck – 8 weeks post-prescription' },
    ],
  });
  console.log('    ✓ 4 appointments added');

  // ── 5. Seed vital readings (8 months: Nov 2025 – Jun 2026) ──────────────────
  console.log('\n📊  Seeding vital readings…');
  const VITALS_SERIES = [
    // Each entry corresponds to a real lab/consult date for Piyush
    { date: '2025-11-05', systolic: 128, diastolic: 84, glucose: 104, ldl: 142, hdl: 44, totalChol: 212, weight: 74.0,  hemoglobin: 11.2 },
    { date: '2025-12-15', systolic: 126, diastolic: 83, glucose: 101, ldl: 138, hdl: 45, totalChol: 206, weight: 73.4,  hemoglobin: 11.3 },
    { date: '2026-01-08', systolic: 124, diastolic: 82, glucose: 99,  ldl: 135, hdl: 46, totalChol: 201, weight: 72.8,  hemoglobin: 11.4 },
    { date: '2026-02-12', systolic: 122, diastolic: 80, glucose: 98,  ldl: 131, hdl: 47, totalChol: 196, weight: 72.1,  hemoglobin: 11.5 },
    { date: '2026-03-18', systolic: 121, diastolic: 79, glucose: 96,  ldl: 128, hdl: 48, totalChol: 192, weight: 71.6,  hemoglobin: 11.6 },
    { date: '2026-04-22', systolic: 119, diastolic: 78, glucose: 95,  ldl: 126, hdl: 49, totalChol: 189, weight: 71.2,  hemoglobin: 11.7 },
    { date: '2026-05-18', systolic: 118, diastolic: 77, glucose: 94,  ldl: 124, hdl: 50, totalChol: 186, weight: 70.8,  hemoglobin: 11.7 },
    { date: '2026-06-21', systolic: 118, diastolic: 76, glucose: 92,  ldl: 122, hdl: 51, totalChol: 184, weight: 70.5,  hemoglobin: 11.8 },
  ] as const;

  const vitalRows: { profileId: string; date: Date; metric: string; value: number; unit: string }[] = [];
  for (const s of VITALS_SERIES) {
    const date = new Date(s.date);
    vitalRows.push(
      { profileId: pid, date, metric: 'systolic',   value: s.systolic,   unit: 'mmHg'  },
      { profileId: pid, date, metric: 'diastolic',  value: s.diastolic,  unit: 'mmHg'  },
      { profileId: pid, date, metric: 'glucose',    value: s.glucose,    unit: 'mg/dL' },
      { profileId: pid, date, metric: 'ldl',        value: s.ldl,        unit: 'mg/dL' },
      { profileId: pid, date, metric: 'hdl',        value: s.hdl,        unit: 'mg/dL' },
      { profileId: pid, date, metric: 'totalChol',  value: s.totalChol,  unit: 'mg/dL' },
      { profileId: pid, date, metric: 'weight',     value: s.weight,     unit: 'kg'    },
      { profileId: pid, date, metric: 'hemoglobin', value: s.hemoglobin, unit: 'g/dL'  },
    );
  }
  // Height is constant – stored once so frontend can compute BMI
  vitalRows.push({ profileId: pid, date: new Date('2025-11-05'), metric: 'height', value: 174, unit: 'cm' });

  await prisma.vitalReading.createMany({ data: vitalRows });
  console.log(`    ✓ ${vitalRows.length} vital readings added`);

  // ── 6. Create father: ramesh.sharma@gmail.com ─────────────────────────────
  console.log('\n👴  Creating ramesh.sharma@gmail.com (password: Demo@123456)…');
  const ramesh = await createUser('ramesh.sharma@gmail.com', 'Demo@123456', 'Ramesh Sharma', '1962-03-10');
  const rid = ramesh.profile.id;
  console.log(`    Profile ID: ${rid}`);

  // Father appointments
  await prisma.appointment.createMany({
    data: [
      { profileId: rid, doctorName: 'Dr. Vivek Sharma (Cardiology)', location: 'Ruby Hall Clinic, Pune', scheduledAt: new Date('2026-06-12T11:15:00'), notes: 'Quarterly cardiology review – BP & statin check' },
      { profileId: rid, doctorName: 'Apollo Physiotherapy Centre',   location: 'Apollo Clinic, Pune',    scheduledAt: new Date('2026-06-24T17:30:00'), notes: 'Knee physiotherapy session #6' },
    ],
  });

  // Father conditions
  await prisma.conditionFlag.createMany({
    data: [
      { profileId: rid, type: 'chronic_condition', label: 'Hypertension (Stage 1)',     severity: 'moderate', notedAt: new Date('2018-01-01') },
      { profileId: rid, type: 'chronic_condition', label: 'Type 2 Diabetes Mellitus',   severity: 'moderate', notedAt: new Date('2020-06-01') },
      { profileId: rid, type: 'chronic_condition', label: 'Dyslipidaemia',              severity: 'moderate', notedAt: new Date('2018-01-01') },
      { profileId: rid, type: 'chronic_condition', label: 'Knee Osteoarthritis (mild)', severity: 'mild',     notedAt: new Date('2024-03-01') },
      { profileId: rid, type: 'allergy',           label: 'Penicillin Allergy',         severity: 'moderate', notedAt: new Date('2005-01-01') },
    ],
  });

  // Father physical details + signup conditions
  await prisma.profile.update({
    where: { id: rid },
    data: {
      height: 168,
      weight: 80.5,
      signupConditions: JSON.stringify(['Hypertension', 'Diabetes', 'High Cholesterol']),
    },
  });
  const rpub = ramesh.keyPair.publicKey;

  // ── 6b. Create Ramesh's medical records ───────────────────────────────────
  console.log('\n📄  Creating Ramesh\'s medical records…');

  await createRecord(rid, rpub, rid, {
    recordType: 'lab_report',
    recordDate: new Date('2025-11-12'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'HbA1c_Glucose_Nov2025.txt',
    content: `GLYCAEMIC PANEL — DIABETES MONITORING
Patient: Ramesh Sharma  DOB: 10-Mar-1962  Age: 63Y
Date: 12-Nov-2025  Lab: Ruby Hall Clinic Diagnostics

TEST                    RESULT    UNIT     REF RANGE        STATUS
HbA1c                   8.1       %        <7.0 (diabetic)  HIGH
Estimated Avg Glucose   186       mg/dL    —
Fasting Blood Sugar     156       mg/dL    70–100           HIGH
Post-Prandial (2h)      232       mg/dL    <140             HIGH

Impression: Sub-optimally controlled Type 2 Diabetes Mellitus. HbA1c above target.
Recommend treatment intensification and dietary review.
Reporting Pathologist: Dr. S. Kulkarni, MD`,
    doctorSummary: `Clinical Summary – Glycaemic Panel (12-Nov-2025)

63-year-old male, known T2DM (since 2020), presents with sub-optimal glycaemic control. HbA1c 8.1% (target <7.0%), fasting glucose 156 mg/dL, 2-hour post-prandial 232 mg/dL — all above target. Estimated average glucose 186 mg/dL.

Assessment: Inadequate glycaemic control on current regimen. Contributing factors likely include dietary indiscretion and possibly suboptimal adherence.

Plan: (1) Intensify metformin to 1000 mg BD; consider adding a sulfonylurea (glimepiride) if no improvement; (2) Structured dietary counselling — carbohydrate moderation; (3) Encourage 30 min daily walking as knee permits; (4) Repeat HbA1c in 3 months. Target HbA1c <7.0%, fasting glucose <130 mg/dL. Screen for microvascular complications (retina, renal, foot).`,
    patientSummary: `Your Diabetes Blood Test – What It Means

Your HbA1c is 8.1%. This number reflects your average blood sugar over the last 3 months, and the goal for you is below 7.0%. Right now it's a little high, which means your sugar has been running above the ideal range.

Your fasting sugar (156) and after-meal sugar (232) are also higher than target. The good news: this is very manageable. With a small medicine adjustment, mindful eating (less rice/sugar, more vegetables and dal), and regular walking, most people bring this down within 3 months.

We'll recheck your HbA1c in 3 months to confirm improvement.`,
    dietAdvice: {
      eat: [
        { food: 'Methi (fenugreek) & bitter gourd (karela)', reason: 'Traditional foods shown to help lower blood glucose', dailyLimit: '1 serving daily' },
        { food: 'Whole pulses — moong, chana, rajma', reason: 'Low glycaemic index, high fibre and protein; steadies sugar', dailyLimit: '1–2 katori' },
        { food: 'Millets (bajra, jowar, ragi) rotis', reason: 'Lower GI than wheat/rice; slow sugar release', dailyLimit: '2–3 rotis/day' },
        { food: 'Non-starchy vegetables (lauki, bhindi, palak)', reason: 'Fill half the plate to blunt post-meal sugar spikes', dailyLimit: 'Generous' },
      ],
      avoid: [
        { food: 'White rice, maida, sugar & sweets', reason: 'Cause rapid blood sugar spikes; replace with millets/brown rice' },
        { food: 'Fruit juices & sugary drinks', reason: 'Concentrated sugar without fibre — eat whole fruit instead, in moderation' },
        { food: 'Deep-fried snacks (samosa, pakora)', reason: 'High calorie + worsen lipids and weight' },
      ],
      summary: 'Your HbA1c (8.1%) shows sugar control needs improvement. Switch from white rice/maida to millets and whole pulses, fill half your plate with non-starchy vegetables, and include methi and karela. Avoid sweets, juices, and fried snacks. A 30-minute daily walk (as your knee allows) meaningfully lowers blood sugar. These changes plus the medicine adjustment typically drop HbA1c by 1% in 3 months.',
    },
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'lab_report',
    recordDate: new Date('2025-11-12'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'LipidProfile_Nov2025.txt',
    content: `LIPID PROFILE
Patient: Ramesh Sharma  DOB: 10-Mar-1962
Date: 12-Nov-2025  Lab: Ruby Hall Clinic Diagnostics
(On Atorvastatin 10 mg daily)

TEST                    RESULT    UNIT    REF RANGE        STATUS
Total Cholesterol       192       mg/dL   <200             BORDERLINE
HDL Cholesterol         36        mg/dL   >40 (men)        LOW
LDL Cholesterol         104       mg/dL   <70 (diabetic)   HIGH
Triglycerides           198       mg/dL   <150             HIGH
Non-HDL Cholesterol     156       mg/dL   <100 (diabetic)  HIGH

Reporting Pathologist: Dr. S. Kulkarni`,
    doctorSummary: `Clinical Summary – Lipid Profile (12-Nov-2025)

Diabetic dyslipidaemia on atorvastatin 10 mg. LDL 104 mg/dL — above the stringent <70 mg/dL target for a diabetic (high cardiovascular risk) patient. HDL low at 36 mg/dL, triglycerides elevated at 198 mg/dL, non-HDL 156 mg/dL (target <100).

Assessment: Inadequate LDL lowering for risk category; atherogenic pattern (low HDL, high TG) typical of poorly controlled diabetes.

Plan: (1) Up-titrate atorvastatin to 20 mg daily; (2) Glycaemic control will improve the TG/HDL pattern; (3) Emphasise exercise and omega-3-rich diet; (4) Recheck lipids in 3 months. Target LDL <70 mg/dL.`,
    patientSummary: `Your Cholesterol Results – What They Mean

Because you have diabetes, your heart-risk targets are stricter than usual. Your LDL ("bad" cholesterol) is 104 — for you we'd like it under 70. Your "good" cholesterol (HDL) is a bit low and your triglycerides are high, a pattern that improves as blood sugar improves.

We'll increase your cholesterol tablet slightly and recheck in 3 months. Walking, less fried food, and better sugar control all push these numbers in the right direction.`,
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'lab_report',
    recordDate: new Date('2025-12-10'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'RenalFunction_Dec2025.txt',
    content: `RENAL FUNCTION TEST + URINE MICROALBUMIN
Patient: Ramesh Sharma  DOB: 10-Mar-1962
Date: 10-Dec-2025  Lab: Ruby Hall Clinic Diagnostics

TEST                        RESULT    UNIT      REF RANGE      STATUS
Serum Creatinine            1.1       mg/dL     0.7–1.3        NORMAL
Blood Urea                  34        mg/dL     15–40          NORMAL
eGFR (CKD-EPI)              72        mL/min    >90            MILD ↓
Serum Potassium             4.4       mmol/L    3.5–5.1        NORMAL
Urine Albumin:Creatinine    38        mg/g      <30            HIGH

Impression: Early diabetic kidney changes — microalbuminuria with mildly reduced eGFR (CKD stage 2). Reporting Pathologist: Dr. S. Kulkarni`,
    doctorSummary: `Clinical Summary – Renal Function (10-Dec-2025)

Screening for diabetic nephropathy in a long-standing T2DM/hypertensive patient. Creatinine normal (1.1 mg/dL) but eGFR mildly reduced at 72 mL/min (CKD stage 2). Urine albumin:creatinine ratio elevated at 38 mg/g (microalbuminuria), the earliest marker of diabetic kidney disease.

Plan: (1) An ACE-inhibitor/ARB is renoprotective — telmisartan already indicated for his hypertension, continue/optimise; (2) Tight BP (<130/80) and glycaemic control are the key interventions; (3) Avoid nephrotoxic NSAIDs for knee pain — prefer paracetamol/topical; (4) Repeat ACR and eGFR in 6 months.`,
    patientSummary: `Your Kidney Test – What It Means

Diabetes can slowly affect the kidneys, so we screen for it. Your main kidney value (creatinine) is normal, but a sensitive urine test picked up a small amount of protein leaking — the earliest, very treatable sign of kidney strain.

The best protection is keeping blood pressure and sugar well controlled (your BP tablet also protects the kidneys). Importantly, avoid painkillers like ibuprofen/diclofenac for your knee — use paracetamol instead. We'll recheck in 6 months.`,
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'consultation',
    recordDate: new Date('2025-12-18'),
    doctorName: 'Dr. Vivek Sharma (Cardiology)',
    fileName:   'CardiologyConsult_Dec2025.txt',
    content: `CARDIOLOGY CONSULTATION
Patient: Ramesh Sharma  DOB: 10-Mar-1962  Age: 63Y
Date: 18-Dec-2025  Ruby Hall Clinic, Pune

PRESENTING: Routine review of hypertension + diabetes. Occasional exertional breathlessness climbing stairs. No chest pain.
EXAM: BP 146/92 mmHg (seated, repeated 144/90). Pulse 78 regular. BMI 28.5. No pedal oedema. Heart sounds normal, no murmurs.
ECG: Normal sinus rhythm, rate 76. Mild LV hypertrophy (voltage criteria). No ischaemic changes.
2D ECHO: LVEF 58% (normal). Mild concentric LV hypertrophy. Grade I diastolic dysfunction. No regional wall motion abnormality. Valves normal.

IMPRESSION: Stage 1 hypertension, sub-optimally controlled. Hypertensive heart disease (mild LVH, diastolic dysfunction). Preserved systolic function.
PLAN: Increase Telmisartan to 40 mg; add Amlodipine 5 mg if BP remains >140/90 at 4 weeks. Continue diabetes/lipid management. Home BP monitoring. Review in 3 months.`,
    doctorSummary: `Clinical Summary – Cardiology Review (18-Dec-2025)

63-year-old diabetic/hypertensive male with sub-optimally controlled BP (146/92) and exertional dyspnoea. ECG shows mild LV hypertrophy; echo confirms hypertensive heart disease — mild concentric LVH and grade I diastolic dysfunction with preserved EF (58%). No ischaemia or valvular disease.

Assessment: Hypertensive heart disease with preserved ejection fraction; BP above target for a diabetic (<130/80).

Plan: Telmisartan up-titrated to 40 mg (also renoprotective given his microalbuminuria); add amlodipine 5 mg if inadequate at 4 weeks. Optimise glycaemia and weight. Home BP log. Cardiology review in 3 months.`,
    patientSummary: `Your Heart Check-up – What It Means

Your heart's pumping function is normal (echo EF 58%). Because your blood pressure has been a bit high for a while, the heart muscle has thickened slightly and become a little stiff — common and manageable with good BP control.

We've increased your BP tablet, which also protects your kidneys. If your home readings stay above 140/90 over the next month, we'll add a second small tablet. Keep a home BP diary, reduce salt, and keep up gentle activity. See you in 3 months.`,
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'scan',
    recordDate: new Date('2026-01-15'),
    doctorName: 'Dr. Anjali Rao (Radiology)',
    fileName:   'KneeXray_Jan2026.txt',
    content: `X-RAY BOTH KNEES (AP & LATERAL, WEIGHT-BEARING)
Patient: Ramesh Sharma  DOB: 10-Mar-1962
Date: 15-Jan-2026  Apollo Clinic, Pune

FINDINGS:
- Medial tibiofemoral joint space narrowing, more marked on the right.
- Marginal osteophytes at the tibial spines and femoral condyles.
- Subchondral sclerosis of the medial tibial plateau.
- No fracture, no joint effusion, no loose bodies.
- Patellofemoral compartment relatively preserved.

IMPRESSION: Bilateral primary osteoarthritis of the knees, Kellgren–Lawrence Grade 2 (right > left).
Radiologist: Dr. Anjali Rao, MD (Radiodiagnosis)`,
    doctorSummary: `Clinical Summary – Knee Radiographs (15-Jan-2026)

Weight-bearing radiographs confirm bilateral primary knee osteoarthritis, Kellgren–Lawrence grade 2 (right worse than left): medial joint space narrowing, marginal osteophytes, and subchondral sclerosis. No fracture or effusion.

Assessment: Mild-to-moderate symptomatic knee OA in an overweight diabetic patient.

Plan: (1) Weight reduction is the single most effective measure — every kilogram lost reduces knee load significantly; (2) Quadriceps-strengthening physiotherapy; (3) For pain, prefer paracetamol/topical NSAIDs over oral NSAIDs given his kidney findings; (4) Low-impact exercise (cycling, swimming) rather than high-impact.`,
    patientSummary: `Your Knee X-ray – What It Means

The X-ray shows mild wear-and-tear arthritis in both knees (a bit more on the right) — the cushioning cartilage has thinned and small bony spurs have formed. This is common with age and is helped most by two things: losing some weight and strengthening the thigh muscles with physiotherapy.

For pain, please use paracetamol or a pain gel rather than tablets like ibuprofen, which aren't ideal for your kidneys. Gentle, low-impact activity like cycling or swimming is better for your knees than walking on hard ground.`,
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'lab_report',
    recordDate: new Date('2026-04-20'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'HbA1c_Followup_Apr2026.txt',
    content: `GLYCAEMIC PANEL — FOLLOW-UP
Patient: Ramesh Sharma  DOB: 10-Mar-1962
Date: 20-Apr-2026  Lab: Ruby Hall Clinic Diagnostics

TEST                    RESULT    UNIT     REF RANGE        STATUS
HbA1c                   7.2       %        <7.0 (diabetic)  SLIGHTLY HIGH
Estimated Avg Glucose   160       mg/dL    —
Fasting Blood Sugar     128       mg/dL    70–100           MILD HIGH
Post-Prandial (2h)      178       mg/dL    <140             HIGH

Impression: Significant improvement in glycaemic control (HbA1c 8.1% → 7.2%). Near target. Continue current regimen.`,
    doctorSummary: `Clinical Summary – Glycaemic Follow-up (20-Apr-2026)

Marked improvement after treatment intensification and dietary change: HbA1c down from 8.1% to 7.2% over 5 months, fasting glucose 156 → 128 mg/dL, post-prandial 232 → 178 mg/dL. Now close to the <7.0% target.

Assessment: Good response to metformin up-titration + lifestyle modification. Approaching glycaemic target.

Plan: Continue current regimen (metformin 1000 mg BD, glimepiride 1 mg); maintain diet and walking. Recheck HbA1c in 3 months; if plateaued above 7%, consider further escalation. Continue annual complication screening.`,
    patientSummary: `Your Diabetes Follow-up – Great Progress!

Your HbA1c has dropped from 8.1% to 7.2% — that's excellent work and very close to your goal of under 7%. Your fasting and after-meal sugars have improved too. This shows the medicine adjustment and your dietary changes (millets, pulses, fewer sweets) and walking are clearly working.

Please keep doing exactly what you're doing. We'll recheck in 3 months and aim to cross below 7%.`,
    dietAdvice: {
      eat: [
        { food: 'Continue millets & whole pulses', reason: 'Maintaining the low-GI base that improved your HbA1c', dailyLimit: 'As before' },
        { food: 'Nuts (almonds, walnuts) — small handful', reason: 'Healthy fats improve insulin sensitivity and lipids', dailyLimit: '20–25 g/day' },
        { food: 'Curd / buttermilk (unsweetened)', reason: 'Protein + probiotics; low glycaemic impact', dailyLimit: '1 bowl/glass daily' },
      ],
      avoid: [
        { food: 'Festival sweets & jaggery in excess', reason: 'Can quickly undo your hard-won HbA1c improvement' },
        { food: 'Large rice portions at dinner', reason: 'Evening carbs raise fasting sugar; keep dinner light and early' },
      ],
      summary: 'Your HbA1c improved from 8.1% to 7.2% — keep going. Maintain millets and whole pulses, add a small handful of nuts and unsweetened curd, and keep dinner light and early (fewer carbs at night helps your fasting sugar). Stay strict with sweets, especially around festivals. Combined with your daily walk, this should take you below 7% at the next check.',
    },
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'prescription',
    recordDate: new Date('2026-04-20'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'Prescription_Apr2026.txt',
    content: `PRESCRIPTION
Patient: Ramesh Sharma  Age: 64Y  Date: 20-Apr-2026
Dr. Vivek Sharma, MD (Medicine) — Ruby Hall Clinic, Pune

Rx
1. Tab Metformin 1000 mg        — 1 tablet twice daily, after meals
2. Tab Glimepiride 1 mg          — 1 tablet once daily, before breakfast
3. Tab Telmisartan 40 mg         — 1 tablet once daily, morning
4. Tab Atorvastatin 20 mg        — 1 tablet once daily, at night
5. Tab Paracetamol 500 mg        — 1 tablet as needed for knee pain (max 3/day)
6. Cap Vitamin D3 60,000 IU      — 1 capsule weekly x 8 weeks

ADVICE: Low-salt, low-sugar diet. 30 min walking daily as knee permits. Home BP & sugar monitoring. Avoid NSAIDs (ibuprofen/diclofenac) for knee pain. Review in 3 months with repeat HbA1c, lipids, and renal function.`,
    doctorSummary: `Clinical Summary – Prescription (20-Apr-2026)

Current regimen for T2DM, hypertension, dyslipidaemia, and knee OA: Metformin 1000 mg BD + Glimepiride 1 mg OD (glycaemia), Telmisartan 40 mg OD (BP + renoprotection), Atorvastatin 20 mg nocte (lipids), Paracetamol PRN (knee — NSAIDs avoided due to microalbuminuria), and an 8-week Vitamin D repletion course.

Monitoring: home BP/glucose; 3-monthly HbA1c, lipids, renal function.`,
    patientSummary: `Your Prescription – What Each Medicine Does

• Metformin & Glimepiride — control your blood sugar.
• Telmisartan — lowers blood pressure and protects your kidneys.
• Atorvastatin — lowers cholesterol to protect your heart (take at night).
• Paracetamol — for knee pain when needed (please avoid ibuprofen-type painkillers).
• Vitamin D — a short weekly course to correct a deficiency.

Take them as written, keep a home BP and sugar diary, walk daily as your knee allows, and come back in 3 months for repeat blood tests.`,
  });

  await createRecord(rid, rpub, rid, {
    recordType: 'lab_report',
    recordDate: new Date('2026-05-25'),
    doctorName: 'Dr. Vivek Sharma',
    fileName:   'AnnualCheckup_May2026.txt',
    content: `COMPREHENSIVE ANNUAL HEALTH CHECK
Patient: Ramesh Sharma  DOB: 10-Mar-1962  Age: 64Y
Date: 25-May-2026  Ruby Hall Clinic, Pune

VITALS: BP 134/84 mmHg · Pulse 74 · Weight 77 kg · BMI 27.3 · SpO2 98%
HbA1c 7.2% · Fasting glucose 126 mg/dL
Lipids: TC 172, LDL 90, HDL 39, TG 168 mg/dL
Renal: Creatinine 1.1, eGFR 73, Urine ACR 32 mg/g
Liver: SGOT 28, SGPT 31 (normal)
TSH 3.1 mIU/L (normal) · Vitamin D 28 ng/mL (improved) · Vitamin B12 310 pg/mL
ECG: NSR, mild LVH (stable)

IMPRESSION: Stable, improving multi-morbidity. BP and sugar trending to target; lipids improving on statin; early diabetic kidney change stable. Continue current management.`,
    doctorSummary: `Clinical Summary – Annual Health Check (25-May-2026)

Overall trajectory is positive across all chronic conditions. BP improved to 134/84, HbA1c steady at 7.2%, fasting glucose 126. Lipids improving on atorvastatin 20 mg (LDL 90, target <70 — continue). Renal status stable (eGFR 73, ACR 32 — borderline, well managed on telmisartan). Liver and thyroid normal; Vitamin D repleted. Weight down 3.5 kg to 77 kg (BMI 27.3). Mild LVH stable on ECG.

Plan: Continue current regimen. Push LDL toward <70 and BP toward <130/80. Maintain weight loss and activity. Routine 3-monthly diabetic review; annual eye and foot screening.`,
    patientSummary: `Your Annual Check-up – Strong Overall Progress

Across the board you're heading in the right direction: blood pressure down to 134/84, sugar steady (HbA1c 7.2%), cholesterol improving, kidneys stable, and you've lost about 3.5 kg. Liver, thyroid, and vitamin levels are all fine now.

Two gentle goals for the year: nudge your cholesterol and blood pressure a little lower with the current plan, and keep up the weight loss and walking. Don't forget your yearly eye and foot checks for diabetes. Excellent work overall!`,
  });

  // Friendly titles for Ramesh's records
  const RAMESH_TITLES: Record<string, string> = {
    'HbA1c_Glucose_Nov2025.txt':   'HbA1c & Glucose — Nov 2025',
    'LipidProfile_Nov2025.txt':    'Lipid Profile — Nov 2025',
    'RenalFunction_Dec2025.txt':   'Renal Function & Microalbumin — Dec 2025',
    'CardiologyConsult_Dec2025.txt': 'Cardiology Consultation — Dec 2025',
    'KneeXray_Jan2026.txt':        'Knee X-ray (Both) — Jan 2026',
    'HbA1c_Followup_Apr2026.txt':  'HbA1c Follow-up — Apr 2026',
    'Prescription_Apr2026.txt':    'Prescription: Diabetes & BP — Apr 2026',
    'AnnualCheckup_May2026.txt':   'Annual Health Checkup — May 2026',
  };
  for (const [fileName, title] of Object.entries(RAMESH_TITLES)) {
    await prisma.medicalRecord.updateMany({ where: { profileId: rid, fileName }, data: { title } });
  }
  console.log('    ✓ 8 records created for Ramesh');

  // Ramesh emergency card
  await prisma.emergencyCard.upsert({
    where: { profileId: rid },
    update: {},
    create: {
      profileId: rid,
      bloodGroup: 'O+',
      summary: `64-year-old male (Ramesh Sharma, DOB 10-Mar-1962) with Type 2 Diabetes Mellitus (since 2020, HbA1c improved 8.1% → 7.2% on metformin 1000mg BD + glimepiride 1mg), Stage 1 Hypertension with hypertensive heart disease (mild LVH, grade I diastolic dysfunction, LVEF 58%; BP improved to 134/84 on telmisartan 40mg), and diabetic dyslipidaemia (LDL 90 on atorvastatin 20mg). Early diabetic nephropathy — microalbuminuria with mildly reduced eGFR (73 mL/min), stable; AVOID NSAIDs (use paracetamol). Bilateral knee osteoarthritis (Kellgren-Lawrence grade 2). PENICILLIN ALLERGY (moderate). Weight 77 kg, BMI 27.3. No history of MI or stroke.`,
      conditions: JSON.stringify([
        'Type 2 Diabetes Mellitus (HbA1c 7.2%, improving)',
        'Hypertension — Stage 1 (controlled)',
        'Hypertensive heart disease (mild LVH, preserved EF)',
        'Diabetic dyslipidaemia',
        'Early diabetic nephropathy (microalbuminuria) — avoid NSAIDs',
        'Bilateral knee osteoarthritis (grade 2)',
      ]),
      medications: JSON.stringify([
        'Metformin 1000mg — 1 tablet twice daily after meals',
        'Glimepiride 1mg — 1 tablet once daily before breakfast',
        'Telmisartan 40mg — 1 tablet once daily (morning)',
        'Atorvastatin 20mg — 1 tablet once daily (night)',
        'Paracetamol 500mg — as needed for knee pain (NSAIDs contraindicated)',
      ]),
      allergies: JSON.stringify([
        'Penicillin (moderate)',
      ]),
    },
  });
  console.log('    ✓ Ramesh emergency card created');

  // Ramesh vital readings (diabetic/hypertensive, improving with treatment)
  console.log('\n📊  Seeding Ramesh\'s vital readings…');
  const RAMESH_VITALS = [
    { date: '2025-11-12', systolic: 148, diastolic: 94, glucose: 156, ldl: 104, hdl: 36, totalChol: 192, weight: 80.5, hemoglobin: 13.8 },
    { date: '2025-12-18', systolic: 146, diastolic: 92, glucose: 150, ldl: 100, hdl: 37, totalChol: 188, weight: 80.0, hemoglobin: 13.9 },
    { date: '2026-01-15', systolic: 142, diastolic: 90, glucose: 144, ldl: 98,  hdl: 37, totalChol: 184, weight: 79.4, hemoglobin: 14.0 },
    { date: '2026-02-20', systolic: 140, diastolic: 88, glucose: 138, ldl: 96,  hdl: 38, totalChol: 180, weight: 78.8, hemoglobin: 14.0 },
    { date: '2026-03-22', systolic: 138, diastolic: 86, glucose: 134, ldl: 94,  hdl: 38, totalChol: 178, weight: 78.2, hemoglobin: 14.1 },
    { date: '2026-04-20', systolic: 136, diastolic: 85, glucose: 128, ldl: 92,  hdl: 39, totalChol: 175, weight: 77.6, hemoglobin: 14.1 },
    { date: '2026-05-25', systolic: 134, diastolic: 84, glucose: 126, ldl: 90,  hdl: 39, totalChol: 172, weight: 77.0, hemoglobin: 14.2 },
    { date: '2026-06-20', systolic: 132, diastolic: 82, glucose: 124, ldl: 88,  hdl: 40, totalChol: 170, weight: 76.5, hemoglobin: 14.2 },
  ] as const;

  const rameshVitalRows: { profileId: string; date: Date; metric: string; value: number; unit: string }[] = [];
  for (const s of RAMESH_VITALS) {
    const date = new Date(s.date);
    rameshVitalRows.push(
      { profileId: rid, date, metric: 'systolic',   value: s.systolic,   unit: 'mmHg'  },
      { profileId: rid, date, metric: 'diastolic',  value: s.diastolic,  unit: 'mmHg'  },
      { profileId: rid, date, metric: 'glucose',    value: s.glucose,    unit: 'mg/dL' },
      { profileId: rid, date, metric: 'ldl',        value: s.ldl,        unit: 'mg/dL' },
      { profileId: rid, date, metric: 'hdl',        value: s.hdl,        unit: 'mg/dL' },
      { profileId: rid, date, metric: 'totalChol',  value: s.totalChol,  unit: 'mg/dL' },
      { profileId: rid, date, metric: 'weight',     value: s.weight,     unit: 'kg'    },
      { profileId: rid, date, metric: 'hemoglobin', value: s.hemoglobin, unit: 'g/dL'  },
    );
  }
  rameshVitalRows.push({ profileId: rid, date: new Date('2025-11-12'), metric: 'height', value: 168, unit: 'cm' });
  await prisma.vitalReading.createMany({ data: rameshVitalRows });
  console.log(`    ✓ ${rameshVitalRows.length} vital readings added for Ramesh`);

  // ── 7. Link the family (directional access grants, both ways) ─────────────
  console.log('\n👨‍👩‍👦  Linking the Sharma family…');
  await prisma.accessGrant.createMany({
    data: [
      // Ramesh can access Piyush's records (relationship = Ramesh's label for Piyush)
      { grantorProfileId: pid, granteeProfileId: rid, role: 'FULL', relationship: 'SON',    status: 'ACTIVE' },
      // Piyush can access Ramesh's records
      { grantorProfileId: rid, granteeProfileId: pid, role: 'FULL', relationship: 'FATHER', status: 'ACTIVE' },
    ],
  });
  await shareAllRecords(pid, piyush.keyPair.privateKey, rid, ramesh.keyPair.publicKey); // Piyush's records → Ramesh
  await shareAllRecords(rid, ramesh.keyPair.privateKey, pid, piyush.keyPair.publicKey); // Ramesh's records → Piyush
  console.log(`    ✓ Piyush ⇄ Ramesh linked (full access, both directions)`);

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                   Seed complete! 🎉                         ║
╠══════════════════════════════════════════════════════════════╣
║  piyush@gmail.com        password: Demo@123456              ║
║  ramesh.sharma@gmail.com password: Demo@123456              ║
║                                                             ║
║  Piyush: 10 records, 65 vitals, emergency card            ║
║  Ramesh: 8 records, 65 vitals, emergency card             ║
║  Diet advice on CBC, Lipid, HbA1c records                 ║
║  Appointments: 4 (Piyush) + 2 (Ramesh)                    ║
║  Conditions: 4 (Piyush) + 5 (Ramesh)                      ║
║  Family: Piyush ⇄ Ramesh (full access both ways)           ║
╚══════════════════════════════════════════════════════════════╝
`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
