import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { summarizeEmergency } from '../services/llm.js';
import { authenticate, getUserId } from '../middleware/authenticate.js';
import { canViewProfile, canManageProfile } from '../services/familyAccess.js';

async function getProfile(profileId: string) {
  return prisma.profile.findUnique({ where: { id: profileId }, select: { name: true, dob: true } });
}

function flagLabel(f: { label: string; severity: string | null }) {
  return f.severity ? `${f.label} (${f.severity})` : f.label;
}

function serialize(
  profile: { name: string; dob: Date | null },
  card: {
    profileId: string; summary: string; bloodGroup: string | null;
    conditions: string | null; medications: string | null; allergies: string | null;
    generatedAt: Date; updatedAt: Date;
  },
) {
  return {
    profileId: card.profileId,
    patientName: profile.name,
    dob: profile.dob,
    bloodGroup: card.bloodGroup,
    summary: card.summary,
    conditions: card.conditions ? (JSON.parse(card.conditions) as string[]) : [],
    medications: card.medications ? (JSON.parse(card.medications) as string[]) : [],
    allergies: card.allergies ? (JSON.parse(card.allergies) as string[]) : [],
    generatedAt: card.generatedAt,
    updatedAt: card.updatedAt,
  };
}

export async function emergencyRoutes(app: FastifyInstance) {
  // Fetch the emergency card for a profile (plaintext by design)
  app.get('/:profileId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { profileId } = request.params as { profileId: string };

    if (!(await canViewProfile(userId, profileId))) return reply.forbidden('No access to this profile');
    const profile = await getProfile(profileId);
    if (!profile) return reply.notFound('Profile not found');

    const card = await prisma.emergencyCard.findUnique({ where: { profileId } });
    if (!card) return reply.notFound('No emergency card yet');

    return serialize(profile, card);
  });

  // Generate / regenerate the emergency summary.
  // Body: { context } — report summaries decrypted on the client (each record
  // has its own DEK, so a single server-side dek can't decrypt them all). This
  // is the same AI-feature exception used by analyze/diet endpoints.
  app.post('/:profileId/generate', { preHandler: authenticate }, async (request: FastifyRequest, reply) => {
    const userId = getUserId(request);
    const { profileId } = request.params as { profileId: string };

    if (!(await canManageProfile(userId, profileId))) return reply.forbidden('You do not have full access to this profile');
    const profile = await getProfile(profileId);
    if (!profile) return reply.notFound('Profile not found');

    const body = z.object({ context: z.string().optional() }).safeParse(request.body ?? {});
    if (!body.success) return reply.badRequest('Invalid body');

    request.log.info({ event: 'emergency_generate_request', profileId, userId });

    const flags = await prisma.conditionFlag.findMany({ where: { profileId } });
    const conditions = flags.filter(f => f.type !== 'allergy').map(flagLabel);
    const allergies = flags.filter(f => f.type === 'allergy').map(flagLabel);

    let summary: string;
    try {
      summary = await summarizeEmergency(body.data.context ?? '', conditions);
    } catch (err) {
      request.log.warn({ event: 'emergency_generate_offline', err });
      return reply.serviceUnavailable('Could not reach the AI service (Ollama). Ensure it is running and try again.');
    }

    const existing = await prisma.emergencyCard.findUnique({ where: { profileId } });
    const card = await prisma.emergencyCard.upsert({
      where: { profileId },
      update: {
        summary,
        conditions: JSON.stringify(conditions),
        allergies: JSON.stringify(allergies),
        generatedAt: new Date(),
      },
      create: {
        profileId,
        summary,
        conditions: JSON.stringify(conditions),
        allergies: JSON.stringify(allergies),
        bloodGroup: existing?.bloodGroup ?? null,
        medications: existing?.medications ?? null,
      },
    });

    return serialize(profile, card);
  });
}
