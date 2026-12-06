export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: Record<string, string[]>;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
  error?: ApiErrorPayload;
  requestId?: string;
}

export interface AdminRoleSummary {
  id: string;
  name: string;
  slug: string;
}

export interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  department: string | null;
  mfaEnabled: boolean;
  lastLoginAt?: string | null;
  sessionId?: string;
  role: AdminRoleSummary;
  permissions: string[];
}

export interface AdminSessionItem {
  id: string;
  deviceLabel: string | null;
  ipAddress: string | null;
  lastActivityAt: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  isCurrent: boolean;
}

export interface RoleRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  staffCount?: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PermissionRecord {
  id: string;
  key: string;
  module: string;
  description: string;
}

export interface StaffMemberRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
  department: string | null;
  isActive: boolean;
  mfaEnabled: boolean;
  role: AdminRoleSummary | null;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  correlationId: string | null;
  ipAddress: string | null;
  metadataJson: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; fullName: string; email: string } | null;
}
