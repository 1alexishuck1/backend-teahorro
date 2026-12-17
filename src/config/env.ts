import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  priceTtlHours: Number(process.env.PRICE_TTL_HOURS) || 24,
  enableCronSync: process.env.ENABLE_CRON_SYNC === 'true',
  cronSchedule: process.env.CRON_SCHEDULE || '0 4 * * *',
};
