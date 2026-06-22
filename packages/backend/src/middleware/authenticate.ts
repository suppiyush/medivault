import type { FastifyRequest, FastifyReply } from 'fastify';

export interface JwtPayload {
  sub: string;
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify<JwtPayload>();
  } catch {
    return reply.unauthorized('Invalid or missing token');
  }
}

export function getUserId(request: FastifyRequest): string {
  const payload = request.user as JwtPayload;
  return payload.sub;
}
