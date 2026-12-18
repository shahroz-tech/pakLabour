import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';
import { logger } from '../config/logger';
import { env } from '../config/env';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {})
      },
      requestId: req.requestId
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.flatten().fieldErrors
      },
      requestId: req.requestId
    });
    return;
  }

  if (
    err instanceof Prisma.PrismaClientKnownRequestError ||
    err instanceof Prisma.PrismaClientUnknownRequestError ||
    err instanceof Prisma.PrismaClientInitializationError
  ) {
    logger.error(
      {
        requestId: req.requestId,
        path: req.originalUrl,
        method: req.method,
        prismaCode: err instanceof Prisma.PrismaClientKnownRequestError ? err.code : undefined,
        err: err.message
      },
      'Database error'
    );

    const isTimeout = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2028';
    res.status(isTimeout ? 503 : 500).json({
      success: false,
      error: {
        code: isTimeout ? 'DATABASE_TIMEOUT' : 'DATABASE_ERROR',
        message: isTimeout
          ? 'The database took too long to respond. Please try again.'
          : 'A database error occurred while processing your request.'
      },
      requestId: req.requestId
    });
    return;
  }

  logger.error(
    {
      requestId: req.requestId,
      path: req.originalUrl,
      method: req.method,
      err: err instanceof Error ? err.message : 'Unknown error'
    },
    'Unhandled API error'
  );

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err instanceof Error ? err.message : 'Unknown error'
    },
    requestId: req.requestId
  });
}
