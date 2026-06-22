// All client-side cryptography lives here.
// No SubtleCrypto calls anywhere else in the frontend.

const subtle = window.crypto.subtle;

// ── Helpers ──────────────────────────────────────────────────────────────────

export function bufToB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function b64ToBuf(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return window.crypto.getRandomValues(new Uint8Array(n) as Uint8Array<ArrayBuffer>);
}

// ── Key pair (RSA-OAEP-2048) ─────────────────────────────────────────────────

export async function generateKeyPair(): Promise<CryptoKeyPair> {
  return subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true, // must be extractable to wrap/export
    ['wrapKey', 'unwrapKey'],
  );
}

export async function exportPublicKey(key: CryptoKey): Promise<ArrayBuffer> {
  return subtle.exportKey('spki', key);
}

export async function importPublicKey(spki: ArrayBuffer): Promise<CryptoKey> {
  return subtle.importKey(
    'spki',
    spki,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['wrapKey'],
  );
}

// ── KEK (AES-256-GCM derived from password via PBKDF2) ───────────────────────

export async function deriveKEK(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const passwordKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 200_000, hash: 'SHA-256' },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

// ── Private key wrap / unwrap ─────────────────────────────────────────────────

export async function wrapPrivateKey(
  privateKey: CryptoKey,
  kek: CryptoKey,
): Promise<{ blob: ArrayBuffer; iv: Uint8Array }> {
  const iv = randomBytes(12);
  const blob = await subtle.wrapKey('pkcs8', privateKey, kek, { name: 'AES-GCM', iv });
  return { blob, iv };
}

export async function unwrapPrivateKey(
  blob: ArrayBuffer,
  iv: Uint8Array<ArrayBuffer>,
  kek: CryptoKey,
): Promise<CryptoKey> {
  return subtle.unwrapKey(
    'pkcs8',
    blob,
    kek,
    { name: 'AES-GCM', iv },
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false, // not extractable — stays in memory only
    ['unwrapKey'],
  );
}

// ── DEK (AES-256-GCM, random per document) ───────────────────────────────────

export async function generateDEK(): Promise<CryptoKey> {
  return subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true, // extractable: required for wrapKey (sharing) and exportKey (AI analyze)
    ['encrypt', 'decrypt', 'wrapKey'],
  );
}

export async function exportDEKRaw(dek: CryptoKey): Promise<ArrayBuffer> {
  return subtle.exportKey('raw', dek);
}

export async function importDEKRaw(raw: ArrayBuffer): Promise<CryptoKey> {
  return subtle.importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt', 'wrapKey']);
}

// ── DEK wrapping / unwrapping (RSA-OAEP) ─────────────────────────────────────

export async function wrapDEK(dek: CryptoKey, publicKey: CryptoKey): Promise<ArrayBuffer> {
  return subtle.wrapKey('raw', dek, publicKey, { name: 'RSA-OAEP' });
}

export async function unwrapDEK(
  wrappedDek: ArrayBuffer,
  privateKey: CryptoKey,
): Promise<CryptoKey> {
  return subtle.unwrapKey(
    'raw',
    wrappedDek,
    privateKey,
    { name: 'RSA-OAEP' },
    { name: 'AES-GCM', length: 256 },
    true, // extractable for re-wrapping (sharing) and export (AI analyze)
    ['encrypt', 'decrypt', 'wrapKey'],
  );
}

// ── File encryption / decryption ─────────────────────────────────────────────

export async function encryptFile(
  file: File | ArrayBuffer,
  dek: CryptoKey,
): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array }> {
  const plaintext = file instanceof File ? await file.arrayBuffer() : file;
  const iv = randomBytes(12);
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv }, dek, plaintext);
  return { ciphertext, iv };
}

export async function decryptFile(
  ciphertext: ArrayBuffer,
  iv: Uint8Array<ArrayBuffer> | ArrayBuffer,
  dek: CryptoKey,
): Promise<ArrayBuffer> {
  const ivArr: Uint8Array<ArrayBuffer> = iv instanceof Uint8Array ? iv : new Uint8Array(iv) as Uint8Array<ArrayBuffer>;
  return subtle.decrypt({ name: 'AES-GCM', iv: ivArr }, dek, ciphertext);
}

// ── Bytes encryption / decryption (for summaries, diet advice) ───────────────

export async function encryptText(
  text: string,
  dek: CryptoKey,
): Promise<{ ciphertext: ArrayBuffer; iv: Uint8Array }> {
  const iv = randomBytes(12);
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(text),
  );
  return { ciphertext, iv };
}

export async function decryptText(
  ciphertext: ArrayBuffer,
  iv: Uint8Array<ArrayBuffer> | ArrayBuffer,
  dek: CryptoKey,
): Promise<string> {
  const ivArr: Uint8Array<ArrayBuffer> = iv instanceof Uint8Array ? iv : new Uint8Array(iv) as Uint8Array<ArrayBuffer>;
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: ivArr }, dek, ciphertext);
  return new TextDecoder().decode(plain);
}

// ── Recovery code ─────────────────────────────────────────────────────────────

export function generateRecoveryCode(): { code: string; raw: Uint8Array } {
  const raw = randomBytes(32);
  const code = bufToB64(raw)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
  return { code, raw };
}

export async function deriveRecoveryKEK(recoveryCode: string): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(recoveryCode);
  const salt = new TextEncoder().encode('medivault-recovery-v1');
  const passwordKey = await subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}
