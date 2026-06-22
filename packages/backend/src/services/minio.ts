import * as Minio from 'minio';
import { env } from '../env.js';

export const minioClient = new Minio.Client({
  endPoint: env.MINIO_ENDPOINT,
  port: env.MINIO_PORT,
  useSSL: env.MINIO_USE_SSL,
  accessKey: env.MINIO_ACCESS_KEY,
  secretKey: env.MINIO_SECRET_KEY,
});

export async function ensureBucket() {
  const exists = await minioClient.bucketExists(env.MINIO_BUCKET);
  if (!exists) {
    await minioClient.makeBucket(env.MINIO_BUCKET);
  }
}

export async function uploadCiphertext(key: string, data: Buffer): Promise<void> {
  await minioClient.putObject(env.MINIO_BUCKET, key, data, data.length, {
    'Content-Type': 'application/octet-stream',
  });
}

export async function getCiphertext(key: string): Promise<Buffer> {
  const stream = await minioClient.getObject(env.MINIO_BUCKET, key);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

export async function deleteCiphertext(key: string): Promise<void> {
  await minioClient.removeObject(env.MINIO_BUCKET, key);
}
