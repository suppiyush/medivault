import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { authenticate, getUserId } from '../middleware/authenticate.js';
import { revokeGrantedAccess } from '../services/familyAccess.js';

const RELATIONSHIPS = ['FATHER', 'MOTHER', 'SON', 'DAUGHTER', 'BROTHER', 'SISTER', 'COUSIN', 'SPOUSE', 'OTHER'] as const;
const relationshipSchema = z.enum(RELATIONSHIPS);
const roleSchema = z.enum(['FULL', 'READ_ONLY']);

async function getProfileIds(userId: string): Promise<string[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profiles: { select: { id: true } } },
  });
  return user ? user.profiles.map(p => p.id) : [];
}

const profileSelect = { id: true, name: true, dob: true, publicKey: true } as const;
const pubProfile = (p: { id: string; name: string; dob: Date | null; publicKey: Buffer }) => ({
  id: p.id, name: p.name, dob: p.dob, publicKey: p.publicKey.toString('base64'),
});

export async function familyRoutes(app: FastifyInstance) {
  // Active access in both directions
  app.get('/access', { preHandler: authenticate }, async (request) => {
    const userId = getUserId(request);
    const profileIds = await getProfileIds(userId);

    // Grants where I'm the grantee → people whose records I can access.
    const iCanAccess = await prisma.accessGrant.findMany({
      where: { granteeProfileId: { in: profileIds }, status: 'ACTIVE' },
      include: { grantor: { select: profileSelect } },
      orderBy: { createdAt: 'asc' },
    });
    // Grants where I'm the grantor → people who can access my records.
    const canAccessMe = await prisma.accessGrant.findMany({
      where: { grantorProfileId: { in: profileIds }, status: 'ACTIVE' },
      include: { grantee: { select: profileSelect } },
      orderBy: { createdAt: 'asc' },
    });

    return {
      iCanAccess: iCanAccess.map(g => ({
        id: g.id, role: g.role, relationship: g.relationship, profile: pubProfile(g.grantor),
      })),
      canAccessMe: canAccessMe.map(g => ({
        id: g.id, role: g.role, relationship: g.relationship, profile: pubProfile(g.grantee),
      })),
    };
  });

  // Pending requests in both directions
  app.get('/requests', { preHandler: authenticate }, async (request) => {
    const userId = getUserId(request);
    const profileIds = await getProfileIds(userId);

    // Someone asked to access MY records — I approve.
    const incoming = await prisma.accessGrant.findMany({
      where: { grantorProfileId: { in: profileIds }, status: 'PENDING' },
      include: { grantee: { select: profileSelect } },
      orderBy: { createdAt: 'desc' },
    });
    // I asked to access someone — awaiting their approval.
    const outgoing = await prisma.accessGrant.findMany({
      where: { granteeProfileId: { in: profileIds }, status: 'PENDING' },
      include: { grantor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return {
      incoming: incoming.map(g => ({
        id: g.id, role: g.role, relationship: g.relationship,
        requester: { id: g.grantee.id, name: g.grantee.name, publicKey: g.grantee.publicKey.toString('base64') },
      })),
      outgoing: outgoing.map(g => ({
        id: g.id, role: g.role, relationship: g.relationship,
        target: { id: g.grantor.id, name: g.grantor.name },
      })),
    };
  });

  // A single grant I hold as grantee (powers the member dashboard)
  app.get('/access/:grantId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const profileIds = await getProfileIds(userId);

    const grant = await prisma.accessGrant.findUnique({
      where: { id: grantId },
      include: { grantor: { select: profileSelect } },
    });
    if (!grant || grant.status !== 'ACTIVE' || !profileIds.includes(grant.granteeProfileId)) {
      return reply.notFound('Access not found');
    }
    return { id: grant.id, role: grant.role, relationship: grant.relationship, profile: pubProfile(grant.grantor) };
  });

  // Request access to someone's records (I become the grantee; they approve).
  app.post('/request', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const body = z.object({
      profileId: z.string(),          // my profile (the grantee)
      email: z.string().email(),      // the person whose records I want to access
      role: roleSchema,
      relationship: relationshipSchema.optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);

    const profileIds = await getProfileIds(userId);
    if (!profileIds.includes(body.data.profileId)) return reply.forbidden('Not your profile');

    const target = await prisma.user.findUnique({
      where: { email: body.data.email.toLowerCase() },
      include: { profiles: { select: { id: true } } },
    });
    const grantorProfileId = target?.profiles[0]?.id;
    if (!grantorProfileId) return reply.notFound('No MediVault user with that email');
    if (grantorProfileId === body.data.profileId) return reply.badRequest("That's your own account");

    try {
      const grant = await prisma.accessGrant.create({
        data: {
          grantorProfileId,
          granteeProfileId: body.data.profileId,
          role: body.data.role,
          relationship: body.data.relationship ?? null,
          status: 'PENDING',
        },
      });
      return reply.code(201).send({ id: grant.id });
    } catch (err) {
      // @@unique([grantorProfileId, granteeProfileId]) — already requested/active
      if ((err as { code?: string }).code === 'P2002') return reply.conflict('You have already requested access to this person');
      throw err;
    }
  });

  // Approve an incoming request — caller must be the grantor (record owner).
  // Returns the grantee's public key so the caller's browser can re-wrap record keys.
  app.post('/requests/:grantId/accept', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const profileIds = await getProfileIds(userId);

    const result = await prisma.$transaction(async tx => {
      const grant = await tx.accessGrant.findUnique({
        where: { id: grantId },
        include: { grantee: { select: profileSelect } },
      });
      if (!grant || !profileIds.includes(grant.grantorProfileId)) return { ok: false as const, code: 404 as const };

      // Conditional activate (guards double-accept under concurrency).
      const updated = await tx.accessGrant.updateMany({
        where: { id: grantId, status: 'PENDING' },
        data: { status: 'ACTIVE' },
      });
      if (updated.count === 0) return { ok: false as const, code: 409 as const };

      return {
        ok: true as const,
        granteeProfileId: grant.granteeProfileId,
        grantorProfileId: grant.grantorProfileId,
        granteePublicKey: grant.grantee.publicKey.toString('base64'),
      };
    }, { isolationLevel: 'Serializable' });

    if (!result.ok) {
      return result.code === 409 ? reply.conflict('Request already handled') : reply.notFound('Request not found');
    }
    return {
      success: true,
      granteeProfileId: result.granteeProfileId,
      grantorProfileId: result.grantorProfileId,
      granteePublicKey: result.granteePublicKey,
    };
  });

  // Reject an incoming request — caller must be the grantor.
  app.post('/requests/:grantId/reject', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const profileIds = await getProfileIds(userId);

    const grant = await prisma.accessGrant.findUnique({ where: { id: grantId } });
    if (!grant || !profileIds.includes(grant.grantorProfileId)) return reply.notFound('Request not found');
    await prisma.accessGrant.deleteMany({ where: { id: grantId, status: 'PENDING' } });
    return { success: true };
  });

  // Cancel an outgoing request — caller must be the grantee who sent it.
  app.delete('/requests/:grantId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const profileIds = await getProfileIds(userId);

    const grant = await prisma.accessGrant.findUnique({ where: { id: grantId } });
    if (!grant || !profileIds.includes(grant.granteeProfileId)) return reply.notFound('Request not found');
    await prisma.accessGrant.deleteMany({ where: { id: grantId, status: 'PENDING' } });
    return { success: true };
  });

  // Change a grant's access level — only the grantor (record owner) decides how
  // much access others have. Pure permission change; record keys are untouched.
  app.patch('/access/:grantId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const body = z.object({ role: roleSchema }).safeParse(request.body);
    if (!body.success) return reply.badRequest(body.error.message);
    const profileIds = await getProfileIds(userId);

    const grant = await prisma.accessGrant.findUnique({ where: { id: grantId } });
    if (!grant || grant.status !== 'ACTIVE' || !profileIds.includes(grant.grantorProfileId)) {
      return reply.notFound('Access not found');
    }
    await prisma.accessGrant.update({ where: { id: grantId }, data: { role: body.data.role } });
    return { success: true };
  });

  // Revoke an active grant — either party may sever it. Deletes the grant and
  // the grantee's encrypted access to the grantor's records.
  app.delete('/access/:grantId', { preHandler: authenticate }, async (request, reply) => {
    const userId = getUserId(request);
    const { grantId } = request.params as { grantId: string };
    const profileIds = await getProfileIds(userId);

    const result = await prisma.$transaction(async tx => {
      const grant = await tx.accessGrant.findUnique({ where: { id: grantId } });
      if (!grant) return { status: 404 as const };
      const involved = profileIds.includes(grant.grantorProfileId) || profileIds.includes(grant.granteeProfileId);
      if (!involved) return { status: 403 as const };

      await tx.accessGrant.delete({ where: { id: grantId } });
      await revokeGrantedAccess(grant.granteeProfileId, grant.grantorProfileId, tx);
      return { status: 200 as const };
    }, { isolationLevel: 'Serializable' });

    if (result.status === 404) return reply.notFound('Access not found');
    if (result.status === 403) return reply.forbidden('Not your grant');
    return { success: true };
  });
}
