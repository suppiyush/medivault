import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { authenticate, getUserId } from '../middleware/authenticate.js';
import { canViewProfile } from '../services/familyAccess.js';

export async function profileRoutes(app: FastifyInstance) {
  // Create a dependent/managed profile
  app.post('/', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const body = z
      .object({
        name: z.string().min(1),
        dob: z.string().optional(),
        publicKey: z.string(),
        encryptedPrivateKey: z.string(),
        privateKeyIV: z.string(),
      })
      .safeParse(request.body);

    if (!body.success) return reply.badRequest(body.error.message);
    const d = body.data;

    const profile = await prisma.profile.create({
      data: {
        ownerUserId: userId,
        name: d.name,
        dob: d.dob ? new Date(d.dob) : undefined,
        publicKey: Buffer.from(d.publicKey, 'base64'),
        encryptedPrivateKey: Buffer.from(d.encryptedPrivateKey, 'base64'),
        privateKeyIV: Buffer.from(d.privateKeyIV, 'base64'),
        keyWrapMethod: 'GUARDIAN_WRAPPED',
      },
    });

    return reply.code(201).send({
      id: profile.id,
      name: profile.name,
      dob: profile.dob,
      publicKey: profile.publicKey.toString('base64'),
    });
  });

  // Get a profile's public key (for family sharing)
  app.get('/:id/public-key', { preHandler: authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const profile = await prisma.profile.findUnique({
      where: { id },
      select: { id: true, name: true, publicKey: true },
    });
    if (!profile) return reply.notFound();
    return { id: profile.id, name: profile.name, publicKey: profile.publicKey.toString('base64') };
  });

  // Look up a profile by user email (for inviting)
  app.get('/by-email/:email', { preHandler: authenticate }, async (request, reply) => {
    const { email } = request.params as { email: string };
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        profiles: {
          where: { keyWrapMethod: 'PASSWORD_DERIVED' },
          take: 1,
          select: { id: true, name: true, publicKey: true },
        },
      },
    });
    if (!user || user.profiles.length === 0) return reply.notFound('User not found');
    const p = user.profiles[0];
    return { profileId: p.id, name: p.name, publicKey: p.publicKey.toString('base64') };
  });

  // List conditions for a profile
  app.get('/:id/conditions', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    if (!(await canViewProfile(userId, id))) return reply.forbidden();

    const conditions = await prisma.conditionFlag.findMany({ where: { profileId: id } });
    return conditions;
  });

  // Add a condition flag
  app.post('/:id/conditions', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z
      .object({ type: z.enum(['allergy', 'chronic_condition']), label: z.string(), severity: z.string().optional() })
      .safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const profile = await prisma.profile.findFirst({ where: { id, ownerUserId: userId } });
    if (!profile) return reply.forbidden();

    const condition = await prisma.conditionFlag.create({
      data: { profileId: id, ...body.data },
    });
    return reply.code(201).send(condition);
  });

  // Delete a condition flag
  app.delete('/:id/conditions/:conditionId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id, conditionId } = request.params as { id: string; conditionId: string };

    const profile = await prisma.profile.findFirst({ where: { id, ownerUserId: userId } });
    if (!profile) return reply.forbidden();

    await prisma.conditionFlag.deleteMany({ where: { id: conditionId, profileId: id } });
    return { success: true };
  });

  // List appointments for a profile
  app.get('/:id/appointments', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const profile = await prisma.profile.findFirst({ where: { id, ownerUserId: userId } });
    if (!profile) return reply.forbidden();

    return prisma.appointment.findMany({
      where: { profileId: id },
      orderBy: { scheduledAt: 'asc' },
    });
  });

  // List vital readings for a profile
  app.get('/:id/vitals', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    if (!(await canViewProfile(userId, id))) return reply.forbidden();

    return prisma.vitalReading.findMany({
      where: { profileId: id },
      orderBy: { date: 'asc' },
      select: { id: true, date: true, metric: true, value: true, unit: true },
    });
  });

  // Create appointment
  app.post('/:id/appointments', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z
      .object({
        doctorName: z.string(),
        location: z.string().optional(),
        scheduledAt: z.string(),
        notes: z.string().optional(),
      })
      .safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const profile = await prisma.profile.findFirst({ where: { id, ownerUserId: userId } });
    if (!profile) return reply.forbidden();

    const appt = await prisma.appointment.create({
      data: { profileId: id, ...body.data, scheduledAt: new Date(body.data.scheduledAt) },
    });
    return reply.code(201).send(appt);
  });

  // Get full profile details (name, dob, height, weight, signup conditions)
  app.get('/:id/details', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const profile = await prisma.profile.findFirst({
      where: { id, ownerUserId: userId },
      select: { id: true, name: true, dob: true, height: true, weight: true, signupConditions: true },
    });
    if (!profile) return reply.forbidden();

    const { signupConditions, ...rest } = profile;
    return {
      ...rest,
      conditions: signupConditions ? (JSON.parse(signupConditions) as string[]) : [],
    };
  });

  // Update editable profile details
  app.put('/:id/details', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { id } = request.params as { id: string };

    const body = z
      .object({
        name: z.string().min(1).optional(),
        dob: z.string().nullable().optional(),
        height: z.number().nullable().optional(),
        weight: z.number().nullable().optional(),
        conditions: z.array(z.string()).optional(),
      })
      .safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const profile = await prisma.profile.findFirst({ where: { id, ownerUserId: userId } });
    if (!profile) return reply.forbidden();

    const d = body.data;
    const updated = await prisma.profile.update({
      where: { id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.dob !== undefined ? { dob: d.dob ? new Date(d.dob) : null } : {}),
        ...(d.height !== undefined ? { height: d.height } : {}),
        ...(d.weight !== undefined ? { weight: d.weight } : {}),
        ...(d.conditions !== undefined ? { signupConditions: JSON.stringify(d.conditions) } : {}),
      },
      select: { id: true, name: true, dob: true, height: true, weight: true, signupConditions: true },
    });

    const { signupConditions, ...rest } = updated;
    return {
      ...rest,
      conditions: signupConditions ? (JSON.parse(signupConditions) as string[]) : [],
    };
  });
}
