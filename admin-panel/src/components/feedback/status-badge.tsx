import { Badge } from '@/components/ui/badge';

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'> = {
  ACTIVE: 'success',
  VERIFIED: 'success',
  SUCCEEDED: 'success',
  COMPLETED: 'success',
  APPROVED: 'success',
  RESOLVED: 'success',
  CONFIRMED: 'success',
  OK: 'success',
  CONFIGURED: 'success',
  POSITIVE: 'success',
  PENDING: 'warning',
  PAYMENT_REPORTED: 'warning',
  OPEN: 'warning',
  IN_PROGRESS: 'warning',
  UNDER_REVIEW: 'warning',
  AWAITING_INFO: 'warning',
  AWAITING_USER: 'warning',
  PROCESSING: 'warning',
  FLAGGED: 'warning',
  RESTRICTED: 'warning',
  MEDIUM: 'warning',
  HIGH: 'destructive',
  CRITICAL: 'destructive',
  ESCALATED: 'destructive',
  SUSPENDED: 'destructive',
  REJECTED: 'destructive',
  FAILED: 'destructive',
  REMOVED: 'destructive',
  DISPUTED: 'destructive',
  UNAVAILABLE: 'destructive',
  NEGATIVE: 'destructive',
  NOT_SUBMITTED: 'secondary',
  NOT_CONFIGURED: 'secondary',
  DEACTIVATED: 'secondary',
  CANCELLED: 'secondary',
  CLOSED: 'secondary',
  UNPAID: 'outline',
  LOW: 'secondary',
  NEUTRAL: 'secondary',
  DRAFT: 'outline'
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const variant = STATUS_VARIANTS[normalized] ?? 'outline';
  const label = normalized.replace(/_/g, ' ');
  return <Badge variant={variant}>{label}</Badge>;
}
