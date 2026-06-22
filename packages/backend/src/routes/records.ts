import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { webcrypto } from 'crypto';
import { prisma } from '../services/prisma.js';
import { uploadCiphertext, getCiphertext } from '../services/minio.js';
import { analyzeReport, getDietAdvice, chatDietReply, extractVitals } from '../services/llm.js';
import { extractText, detectFileKind, isImageKind } from '../services/ocr.js';
import { authenticate, getUserId } from '../middleware/authenticate.js';
import { canManageProfile } from '../services/familyAccess.js';

const DEK_ROUTES = ['/records/:id/analyze', '/records/:id/diet-advice'];

async function assertRecordAccess(userId: string, recordId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profiles: { select: { id: true } } },
  });
  if (!user) return null;
  const profileIds = user.profiles.map(p => p.id);

  const recordKey = await prisma.recordKey.findFirst({
    where: { recordId, profileId: { in: profileIds } },
    include: { record: { include: { profile: true, summary: true, dietRecommendation: true, uploadedByProfile: { select: { id: true, name: true } } } } },
  });
  return recordKey;
}

export async function recordRoutes(app: FastifyInstance) {
  // Upload a new encrypted record
  app.post('/', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const parts = request.parts();
    const fields: Record<string, string> = {};
    let fileBuffer: Buffer | null = null;

    for await (const part of parts) {
      if (part.type === 'file') {
        fileBuffer = await part.toBuffer();
      } else {
        fields[part.fieldname] = part.value as string;
      }
    }

    if (!fileBuffer) return reply.badRequest('Missing file');
    if (!fields.metadata) return reply.badRequest('Missing metadata');

    const meta = z
      .object({
        profileId: z.string(),
        title: z.string().optional(),
        recordType: z.string(),
        recordDate: z.string(),
        doctorName: z.string().optional(),
        fileName: z.string().optional(),
        iv: z.string(),
        wrappedDek: z.string(),
      })
      .safeParse(JSON.parse(fields.metadata));

    if (!meta.success) return reply.badRequest(meta.error.message);
    const m = meta.data;

    // Owner of the profile, or a FULL family member, may upload on its behalf.
    if (!(await canManageProfile(userId, m.profileId))) return reply.forbidden('No upload access to this profile');

    // The uploader is the authenticated user's own (password-derived) profile —
    // may differ from the patient profile when uploading for a family member.
    const uploaderProfile = await prisma.profile.findFirst({
      where: { ownerUserId: userId, keyWrapMethod: 'PASSWORD_DERIVED' },
      select: { id: true },
    });

    const recordId = uuidv4();
    const storageKey = `${m.profileId}/${recordId}`;

    await uploadCiphertext(storageKey, fileBuffer);

    const record = await prisma.medicalRecord.create({
      data: {
        id: recordId,
        profileId: m.profileId,
        uploadedByProfileId: uploaderProfile?.id ?? m.profileId,
        title: m.title?.trim() || undefined,
        recordType: m.recordType,
        recordDate: new Date(m.recordDate),
        doctorName: m.doctorName,
        fileName: m.fileName,
        storageKey,
        iv: Buffer.from(m.iv, 'base64'),
        recordKeys: {
          create: {
            profileId: m.profileId,
            wrappedDek: Buffer.from(m.wrappedDek, 'base64'),
          },
        },
      },
    });

    return reply.code(201).send({ id: record.id });
  });

  // List records accessible to the caller's profiles
  app.get('/', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { profileId } = (request.query as { profileId?: string });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profiles: { select: { id: true } } },
    });
    if (!user) return reply.notFound();

    const profileIds = profileId
      ? [profileId]
      : user.profiles.map(p => p.id);

    const recordKeys = await prisma.recordKey.findMany({
      // Only records OWNED by the queried profile(s) — records shared in from
      // family members are viewed via their member dashboard, not here.
      where: { profileId: { in: profileIds }, record: { profileId: { in: profileIds } } },
      include: {
        record: {
          select: {
            id: true,
            profileId: true,
            title: true,
            recordType: true,
            recordDate: true,
            doctorName: true,
            fileName: true,
            createdAt: true,
            summary: { select: { id: true } },
            dietRecommendation: { select: { id: true, isStale: true } },
            uploadedByProfile: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { record: { recordDate: 'desc' } },
    });

    return recordKeys.map(rk => ({
      ...rk.record,
      uploadedByProfile: undefined,
      uploadedByName: rk.record.uploadedByProfile?.name ?? null,
      wrappedDek: rk.wrappedDek.toString('base64'),
      iv: undefined,
      hasAnalysis: !!rk.record.summary,
      hasDietAdvice: !!rk.record.dietRecommendation,
      dietAdviceStale: rk.record.dietRecommendation?.isStale ?? false,
    }));
  });

  // List records OWNED by another profile that have been shared with the caller
  // (used by the family member dashboard). Access is implicit: the caller only
  // sees records they hold a RecordKey for.
  app.get('/shared-by/:ownerProfileId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { ownerProfileId } = request.params as { ownerProfileId: string };

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profiles: { select: { id: true } } },
    });
    if (!user) return reply.notFound();
    const profileIds = user.profiles.map(p => p.id);

    const recordKeys = await prisma.recordKey.findMany({
      where: { profileId: { in: profileIds }, record: { profileId: ownerProfileId } },
      include: {
        record: {
          select: {
            id: true, profileId: true, title: true, recordType: true, recordDate: true,
            doctorName: true, fileName: true, createdAt: true,
            summary: { select: { id: true } },
            dietRecommendation: { select: { id: true, isStale: true } },
            uploadedByProfile: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { record: { recordDate: 'desc' } },
    });

    return recordKeys.map(rk => ({
      ...rk.record,
      uploadedByProfile: undefined,
      uploadedByName: rk.record.uploadedByProfile?.name ?? null,
      wrappedDek: rk.wrappedDek.toString('base64'),
      iv: undefined,
      hasAnalysis: !!rk.record.summary,
      hasDietAdvice: !!rk.record.dietRecommendation,
      dietAdviceStale: rk.record.dietRecommendation?.isStale ?? false,
    }));
  });

  // Get a single record with wrappedDek for the caller
  app.get('/:id', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden('No access to this record');

    const r = access.record;
    return {
      id: r.id,
      profileId: r.profileId,
      title: r.title,
      recordType: r.recordType,
      recordDate: r.recordDate,
      doctorName: r.doctorName,
      fileName: r.fileName,
      iv: r.iv.toString('base64'),
      createdAt: r.createdAt,
      uploadedByName: r.uploadedByProfile?.name ?? null,
      wrappedDek: access.wrappedDek.toString('base64'),
      hasAnalysis: !!r.summary,
      hasDietAdvice: !!r.dietRecommendation,
    };
  });

  // Download the ciphertext from object storage
  app.get('/:id/download', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    const ciphertext = await getCiphertext(access.record.storageKey);
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${access.record.fileName ?? 'record.bin'}"`)
      .send(ciphertext);
  });

  // Get summary (encrypted) for a record
  app.get('/:id/summary', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    const summary = await prisma.aiReportSummary.findUnique({ where: { recordId: id } });
    if (!summary) return reply.notFound('No summary yet');

    return {
      encryptedDoctorSummary: summary.encryptedDoctorSummary.toString('base64'),
      encryptedPatientSummary: summary.encryptedPatientSummary.toString('base64'),
      iv: summary.iv.toString('base64'),
      generatedAt: summary.generatedAt,
    };
  });

  // AI analyze — scoped plaintext endpoint. Body excluded from logging (see serializer config in index.ts).
  app.post('/:id/analyze', { preHandler: authenticate }, async (request: FastifyRequest, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z.object({ dek: z.string() }).safeParse(request.body);
    if (!body.success) return reply.badRequest('Missing dek');

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    // Audit only — no content logged
    request.log.info({ event: 'analyze_request', recordId: id, userId });

    const dekBuffer = Buffer.from(body.data.dek, 'base64');
    const ciphertext = await getCiphertext(access.record.storageKey);
    const iv = access.record.iv;

    const { subtle } = webcrypto;
    const dek = await subtle.importKey('raw', dekBuffer, { name: 'AES-GCM' }, false, ['decrypt']);
    const plaintext = await subtle.decrypt({ name: 'AES-GCM', iv }, dek, ciphertext);

    // Detect the real file kind so imaging is handled differently from text reports.
    const buf = Buffer.from(plaintext);
    const kind = detectFileKind(buf);
    const isImage = isImageKind(kind);
    const text = await extractText(buf);

    const analysis = await analyzeReport(text, {
      recordType: access.record.recordType,
      isImage,
      imageBase64: isImage ? buf.toString('base64') : undefined,
    });

    // Encrypt summaries with the same DEK
    const encDek = await subtle.importKey('raw', dekBuffer, { name: 'AES-GCM' }, false, ['encrypt']);
    const summaryIV = webcrypto.getRandomValues(new Uint8Array(12));
    const encDoctor = await subtle.encrypt(
      { name: 'AES-GCM', iv: summaryIV },
      encDek,
      new TextEncoder().encode(analysis.doctorSummary),
    );
    const encPatient = await subtle.encrypt(
      { name: 'AES-GCM', iv: summaryIV },
      encDek,
      new TextEncoder().encode(analysis.patientSummary),
    );

    await prisma.aiReportSummary.upsert({
      where: { recordId: id },
      update: {
        encryptedDoctorSummary: Buffer.from(encDoctor),
        encryptedPatientSummary: Buffer.from(encPatient),
        iv: Buffer.from(summaryIV),
        generatedAt: new Date(),
      },
      create: {
        recordId: id,
        encryptedDoctorSummary: Buffer.from(encDoctor),
        encryptedPatientSummary: Buffer.from(encPatient),
        iv: Buffer.from(summaryIV),
      },
    });

    // Mark existing diet advice stale
    await prisma.dietRecommendation.updateMany({
      where: { recordId: id },
      data: { isStale: true },
    });

    // Extract numeric vitals/labs from text reports and attach them to this
    // record (dated to the report) so the dashboard charts/trends populate.
    if (!isImage && text.trim()) {
      try {
        const vitals = await extractVitals(text);
        await prisma.vitalReading.deleteMany({ where: { recordId: id } });
        if (vitals.length) {
          await prisma.vitalReading.createMany({
            data: vitals.map(v => ({
              profileId: access.record.profileId,
              recordId: id,
              date: access.record.recordDate,
              metric: v.metric,
              value: v.value,
              unit: v.unit ?? null,
            })),
          });
        }
        request.log.info({ event: 'vitals_extracted', recordId: id, count: vitals.length });
      } catch (err) {
        request.log.warn({ event: 'vitals_extract_failed', recordId: id, err });
      }
    }

    request.log.info({ event: 'analyze_complete', recordId: id });

    return {
      encryptedDoctorSummary: Buffer.from(encDoctor).toString('base64'),
      encryptedPatientSummary: Buffer.from(encPatient).toString('base64'),
      iv: Buffer.from(summaryIV).toString('base64'),
    };
  });

  // Diet chat — free-form Q&A across all reports. Context is assembled and
  // decrypted on the client, then passed in as plaintext (an AI-feature
  // exception, like analyze/diet-advice). Degrades gracefully if Ollama is down.
  app.post('/diet-chat', { preHandler: authenticate }, async (request: FastifyRequest, reply) => {
    const userId = getUserId(request);
    const body = z.object({
      question: z.string().min(1),
      context: z.string().optional(),
      history: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })).optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.badRequest('Missing question');

    request.log.info({ event: 'diet_chat_request', userId });

    try {
      const answer = await chatDietReply(
        body.data.question,
        body.data.context ?? '',
        body.data.history ?? [],
      );
      return { reply: answer, offline: false };
    } catch (err) {
      request.log.warn({ event: 'diet_chat_offline', err });
      return {
        reply:
          "I couldn't reach the local AI just now (Ollama may be offline). " +
          'In the meantime, your saved diet advice above still applies. ' +
          'For Indian diets, a good general rule is plenty of dal, seasonal sabzi, ' +
          'whole grains like roti, and limiting fried and sugary foods — but please ' +
          'consult a registered dietitian before making major changes.',
        offline: true,
      };
    }
  });

  // Diet advice — scoped plaintext endpoint
  app.post('/:id/diet-advice', { preHandler: authenticate }, async (request: FastifyRequest, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z.object({ dek: z.string() }).safeParse(request.body);
    if (!body.success) return reply.badRequest('Missing dek');

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    request.log.info({ event: 'diet_advice_request', recordId: id, userId });

    const dekBuffer = Buffer.from(body.data.dek, 'base64');

    // Decrypt the summary (not the raw file) to get medical text
    const summary = await prisma.aiReportSummary.findUnique({ where: { recordId: id } });
    let reportText: string;

    const { subtle } = webcrypto;

    if (summary) {
      const dek = await subtle.importKey('raw', dekBuffer, { name: 'AES-GCM' }, false, ['decrypt']);
      const plain = await subtle.decrypt(
        { name: 'AES-GCM', iv: summary.iv },
        dek,
        summary.encryptedPatientSummary,
      );
      reportText = new TextDecoder().decode(plain);
    } else {
      // Fall back to decrypting the source record
      const ciphertext = await getCiphertext(access.record.storageKey);
      const dek = await subtle.importKey('raw', dekBuffer, { name: 'AES-GCM' }, false, ['decrypt']);
      const plain = await subtle.decrypt(
        { name: 'AES-GCM', iv: access.record.iv },
        dek,
        ciphertext,
      );
      const mime = access.record.fileName?.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
      reportText = await extractText(Buffer.from(plain), mime);
    }

    const profile = await prisma.profile.findUnique({ where: { id: access.record.profileId } });
    const age = profile?.dob
      ? Math.floor((Date.now() - profile.dob.getTime()) / (1000 * 60 * 60 * 24 * 365.25))
      : null;

    const advice = await getDietAdvice(reportText, age, null);

    const encDek = await subtle.importKey('raw', dekBuffer, { name: 'AES-GCM' }, false, ['encrypt']);
    const adviceIV = webcrypto.getRandomValues(new Uint8Array(12));
    const encAdvice = await subtle.encrypt(
      { name: 'AES-GCM', iv: adviceIV },
      encDek,
      new TextEncoder().encode(JSON.stringify(advice)),
    );

    await prisma.dietRecommendation.upsert({
      where: { recordId: id },
      update: {
        encryptedRecommendation: Buffer.from(encAdvice),
        iv: Buffer.from(adviceIV),
        isStale: false,
        generatedAt: new Date(),
      },
      create: {
        recordId: id,
        encryptedRecommendation: Buffer.from(encAdvice),
        iv: Buffer.from(adviceIV),
      },
    });

    request.log.info({ event: 'diet_advice_complete', recordId: id });

    return {
      encryptedRecommendation: Buffer.from(encAdvice).toString('base64'),
      iv: Buffer.from(adviceIV).toString('base64'),
    };
  });

  // Share a record with another profile
  app.post('/:id/share', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z
      .object({ profileId: z.string(), wrappedDek: z.string() })
      .safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    await prisma.recordKey.upsert({
      where: { recordId_profileId: { recordId: id, profileId: body.data.profileId } },
      update: { wrappedDek: Buffer.from(body.data.wrappedDek, 'base64') },
      create: {
        recordId: id,
        profileId: body.data.profileId,
        wrappedDek: Buffer.from(body.data.wrappedDek, 'base64'),
      },
    });

    return { success: true };
  });

  // Revoke access
  app.delete('/:id/share/:profileId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id, profileId } = request.params as { id: string; profileId: string };

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    await prisma.recordKey.deleteMany({ where: { recordId: id, profileId } });
    return { success: true };
  });

  // Get diet advice (encrypted)
  app.get('/:id/diet-advice', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const access = await assertRecordAccess(userId, id);
    if (!access) return reply.forbidden();

    const rec = await prisma.dietRecommendation.findUnique({ where: { recordId: id } });
    if (!rec) return reply.notFound('No diet advice yet');

    return {
      encryptedRecommendation: rec.encryptedRecommendation.toString('base64'),
      iv: rec.iv.toString('base64'),
      isStale: rec.isStale,
      generatedAt: rec.generatedAt,
    };
  });
}
