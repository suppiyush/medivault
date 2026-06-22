import { prisma } from './prisma.js';
import type { Prisma } from '@prisma/client';

/**
 * Revoke the encrypted record access a grantee has to a grantor's records.
 * Deletes RecordKey rows that let `granteeProfileId` decrypt records owned by
 * `grantorProfileId` — used when an access grant is revoked/rejected.
 * Accepts an optional transaction client.
 */
export async function revokeGrantedAccess(
  granteeProfileId: string,
  grantorProfileId: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<number> {
  const res = await tx.recordKey.deleteMany({
    where: { profileId: granteeProfileId, record: { profileId: grantorProfileId } },
  });
  return res.count;
}

/**
 * Resolve the access a user has to a target profile's data.
 * - `owner`  : the profile belongs to the user (full control).
 * - `shares` : an ACTIVE grant lets one of the user's profiles view the target.
 * - `targetRole` : the role of that grant (FULL grants management).
 */
export async function resolveProfileAccess(userId: string, targetProfileId: string): Promise<{
  owner: boolean;
  shares: boolean;
  targetRole: 'FULL' | 'READ_ONLY' | null;
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profiles: { select: { id: true } } },
  });
  const myProfileIds = user ? user.profiles.map(p => p.id) : [];

  if (myProfileIds.includes(targetProfileId)) {
    return { owner: true, shares: true, targetRole: 'FULL' };
  }

  // Do any of my profiles have an ACTIVE grant to view the target's records?
  const grant = await prisma.accessGrant.findFirst({
    where: {
      granteeProfileId: { in: myProfileIds },
      grantorProfileId: targetProfileId,
      status: 'ACTIVE',
    },
  });
  if (!grant) return { owner: false, shares: false, targetRole: null };

  return { owner: false, shares: true, targetRole: grant.role };
}

/** Can the user view this profile's data (own it, or hold an active grant)? */
export async function canViewProfile(userId: string, targetProfileId: string): Promise<boolean> {
  const a = await resolveProfileAccess(userId, targetProfileId);
  return a.shares;
}

/** Can the user manage (upload/edit) this profile's data (own it, or FULL grant)? */
export async function canManageProfile(userId: string, targetProfileId: string): Promise<boolean> {
  const a = await resolveProfileAccess(userId, targetProfileId);
  return a.owner || a.targetRole === 'FULL';
}
