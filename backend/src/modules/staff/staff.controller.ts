import { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import {
  createStaffMember,
  listStaff,
  revokeAllStaffSessions,
  updateStaffMember
} from './staff.service';

export async function listStaffController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      search?: string;
      roleId?: string;
      isActive?: boolean;
    };
    const result = await listStaff(query);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function createStaffController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const created = await createStaffMember(req.body, req.admin, {
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateStaffController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const updated = await updateStaffMember(String(req.params.id), req.body, req.admin, {
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}

export async function revokeStaffSessionsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.admin) throw new UnauthorizedError();
    const result = await revokeAllStaffSessions(String(req.params.id), req.admin, {
      correlationId: req.requestId,
      ipAddress: req.ip
    });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
