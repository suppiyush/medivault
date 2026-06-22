import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import sensible from '@fastify/sensible';

import { env } from './env.js';
import { authRoutes } from './routes/auth.js';
import { recordRoutes } from './routes/records.js';
import { profileRoutes } from './routes/profiles.js';
import { familyRoutes } from './routes/family.js';
import { emergencyRoutes } from './routes/emergency.js';
import { ensureBucket } from './services/minio.js';

const app = Fastify({
  logger: {
    level: 'info',
    serializers: {
      req(req) {
        return { method: req.method, url: req.url, hostname: req.hostname };
      },
    },
  },
});

await app.register(cors, {
  origin: env.FRONTEND_URL,
  credentials: true,
});

await app.register(helmet, { contentSecurityPolicy: false });

await app.register(jwt, { secret: env.JWT_SECRET });

await app.register(multipart, {
  limits: { fileSize: 200 * 1024 * 1024, files: 1 },
});

await app.register(rateLimit, {
  global: true,
  max: 200,
  timeWindow: '1 minute',
});

await app.register(sensible);

await app.register(authRoutes, { prefix: '/auth' });
await app.register(recordRoutes, { prefix: '/records' });
await app.register(profileRoutes, { prefix: '/profiles' });
await app.register(familyRoutes, { prefix: '/family' });
await app.register(emergencyRoutes, { prefix: '/emergency' });

app.get('/health', async () => ({ status: 'ok' }));

await ensureBucket();

const address = await app.listen({ port: env.PORT, host: '0.0.0.0' });
app.log.info(`Server listening at ${address}`);
