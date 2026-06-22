import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { authenticate, getUserId } from '../middleware/authenticate.js';

const registerBody = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  dob: z.string().optional(),
  height: z.number().optional(),
  weight: z.number().optional(),
  conditions: z.array(z.string()).optional(),
  publicKey: z.string(),
  encryptedPrivateKey: z.string(),
  privateKeyIV: z.string(),
  keySalt: z.string(),
  recoveryEncryptedPrivateKey: z.string(),
  recoveryKeyIV: z.string(),
});

const loginBody = z.object({
  email: z.string().email(),
  password: z.string(),
});

export async function authRoutes(app: FastifyInstance) {
  app.post('/register', async (request, reply) => {
    const body = registerBody.safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);
    const d = body.data;

    const existing = await prisma.user.findUnique({ where: { email: d.email } });
    if (existing) return reply.conflict('Email already registered');

    const passwordHash = await bcrypt.hash(d.password, 12);

    const user = await prisma.user.create({
      data: {
        email: d.email,
        passwordHash,
        profiles: {
          create: {
            name: d.name,
            dob: d.dob ? new Date(d.dob) : undefined,
            height: d.height,
            weight: d.weight,
            signupConditions: d.conditions ? JSON.stringify(d.conditions) : undefined,
            publicKey: Buffer.from(d.publicKey, 'base64'),
            encryptedPrivateKey: Buffer.from(d.encryptedPrivateKey, 'base64'),
            privateKeyIV: Buffer.from(d.privateKeyIV, 'base64'),
            keyWrapMethod: 'PASSWORD_DERIVED',
            keySalt: Buffer.from(d.keySalt, 'base64'),
            recoveryEncryptedPrivateKey: Buffer.from(d.recoveryEncryptedPrivateKey, 'base64'),
            recoveryKeyIV: Buffer.from(d.recoveryKeyIV, 'base64'),
          },
        },
      },
      include: { profiles: true },
    });

    const profile = user.profiles[0];
    const token = app.jwt.sign({ sub: user.id }, { expiresIn: '7d' });

    return reply.code(201).send({
      token,
      user: { id: user.id, email: user.email },
      profile: {
        id: profile.id,
        name: profile.name,
        publicKey: profile.publicKey.toString('base64'),
        encryptedPrivateKey: profile.encryptedPrivateKey.toString('base64'),
        privateKeyIV: profile.privateKeyIV.toString('base64'),
        keySalt: profile.keySalt?.toString('base64'),
      },
    });
  });

  app.post('/login', async (request, reply) => {
    const body = loginBody.safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const user = await prisma.user.findUnique({
      where: { email: body.data.email },
      include: { profiles: { where: { keyWrapMethod: 'PASSWORD_DERIVED' }, take: 1 } },
    });

    if (!user) return reply.unauthorized('Invalid credentials');

    const valid = await bcrypt.compare(body.data.password, user.passwordHash);
    if (!valid) return reply.unauthorized('Invalid credentials');

    const profile = user.profiles[0];
    if (!profile) return reply.internalServerError('No profile found');

    const token = app.jwt.sign({ sub: user.id }, { expiresIn: '7d' });

    return {
      token,
      user: { id: user.id, email: user.email },
      profile: {
        id: profile.id,
        name: profile.name,
        dob: profile.dob,
        publicKey: profile.publicKey.toString('base64'),
        encryptedPrivateKey: profile.encryptedPrivateKey.toString('base64'),
        privateKeyIV: profile.privateKeyIV.toString('base64'),
        keySalt: profile.keySalt?.toString('base64'),
      },
    };
  });

  app.get('/me', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        profiles: {
          select: {
            id: true,
            name: true,
            dob: true,
            keyWrapMethod: true,
            publicKey: true,
          },
        },
      },
    });
    if (!user) return reply.notFound();
    return {
      id: user.id,
      email: user.email,
      profiles: user.profiles.map(p => ({
        id: p.id,
        name: p.name,
        dob: p.dob,
        keyWrapMethod: p.keyWrapMethod,
        publicKey: p.publicKey.toString('base64'),
      })),
    };
  });
}
