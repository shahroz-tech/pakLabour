import { PrismaClient } from '@prisma/client';
import { env } from './env';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    transactionOptions: {
      // Remote Supabase PostgreSQL over PgBouncer can exceed Prisma's 5s default under latency/cold starts.
      maxWait: 10_000,
      timeout: 25_000
    }
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
