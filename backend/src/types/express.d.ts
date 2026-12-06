import 'express';

import { AccountType } from '@prisma/client';

export interface AuthenticatedAdmin {
  userId: string;
  email: string;
  fullName: string;
  sessionId: string;
  roleId: string;
  roleSlug: string;
  roleName: string;
  permissions: string[];
}

export interface AuthenticatedMobileUser {
  userId: string;
  email: string;
  fullName: string;
  sessionId: string;
  accountType: AccountType;
  activeRole: AccountType;
  customerProfileId: string | null;
  workerProfileId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      admin?: AuthenticatedAdmin;
      mobileUser?: AuthenticatedMobileUser;
    }
  }
}
