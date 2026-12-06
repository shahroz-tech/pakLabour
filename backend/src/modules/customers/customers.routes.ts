import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';
import { requirePermission } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const customersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
  city: z.string().trim().optional()
});

const idParamSchema = z.object({ id: z.string().min(1) });

export const customersRouter = Router();
customersRouter.use(requireAuth);

customersRouter.get(
  '/',
  requirePermission('customers.view'),
  validate({ query: customersQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof customersQuerySchema>;
      const where: Prisma.CustomerProfileWhereInput = {
        user: {
          deletedAt: null,
          ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
          ...(q.search
            ? {
                OR: [
                  { fullName: { contains: q.search, mode: 'insensitive' } },
                  { email: { contains: q.search, mode: 'insensitive' } }
                ]
              }
            : {})
        }
      };

      const [total, customers] = await Promise.all([
        prisma.customerProfile.count({ where }),
        prisma.customerProfile.findMany({
          where,
          skip: (q.page - 1) * q.limit,
          take: q.limit,
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                city: true,
                province: true,
                status: true,
                createdAt: true
              }
            },
            _count: { select: { jobs: true, projects: true, reviews: true } }
          }
        })
      ]);

      sendSuccess(res, customers, 200, {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.limit))
      });
    } catch (err) {
      next(err);
    }
  }
);

customersRouter.get(
  '/:id',
  requirePermission('customers.view'),
  validate({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const canViewPayments =
        req.admin?.roleSlug === 'super-admin' || req.admin?.permissions.includes('payments.view');

      const customer = await prisma.customerProfile.findFirst({
        where: { OR: [{ id }, { userId: id }] },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              city: true,
              province: true,
              address: true,
              status: true,
              createdAt: true,
              reportsReceived: { orderBy: { createdAt: 'desc' }, take: 10 }
            }
          },
          jobs: { orderBy: { createdAt: 'desc' }, take: 20 },
          reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
          ...(canViewPayments ? { payments: { orderBy: { createdAt: 'desc' }, take: 20 } } : {})
        }
      });

      if (!customer) throw new NotFoundError('Customer profile not found');
      sendSuccess(res, customer);
    } catch (err) {
      next(err);
    }
  }
);
