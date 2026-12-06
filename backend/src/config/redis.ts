import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis | null {
  if (env.NODE_ENV === 'test') {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true
    });
    redisClient.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis connection warning');
    });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<{ status: 'ok' | 'unavailable'; latencyMs?: number }> {
  const client = getRedisClient();
  if (!client) {
    return { status: 'unavailable' };
  }
  const start = Date.now();
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const pong = await client.ping();
    return pong === 'PONG'
      ? { status: 'ok', latencyMs: Date.now() - start }
      : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}
