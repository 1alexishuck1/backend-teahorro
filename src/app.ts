import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { errorLoggerMiddleware } from './middlewares/error-logger.middleware';
import { apiRateLimiter } from './middlewares/rate-limit.middleware';
import { apiRouter } from './routes/api.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origen no permitido por CORS: ${origin}`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiRateLimiter);

  app.get('/api/health', async (_req, res) => {
    let dbConnected = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    res.json({
      ok: true,
      service: 'te-ahorro-backend',
      dbConnected,
      groqEnabled: Boolean(env.groqApiKey),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRouter);
  app.use(errorLoggerMiddleware);

  return app;
}
