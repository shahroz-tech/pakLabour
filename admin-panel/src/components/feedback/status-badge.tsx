import { Badge } from '@/components/ui/badge';

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'> = {
  ACTIVE: 'success',
  VERIFIED: 'success',
  SUCCEEDED: 'success',
  COMPLETED: 'success',
  APPROVED: 'success',
  RESOLVED: 'success',
  OK: 'success',
  CONFIGURED: 'success',
  PENDING: 'warning',
  UNDER_REVIEW: 'warning',
  AWAITING_INFO: 'warning',
  AWAITING_USER: 'warning',
  PROCESSING: 'warning',
  FLAGGED: 'warning',
  RESTRICTED: 'warning',
  SUSPENDED: 'destructive',
  REJECTED: 'destructive',
  FAILED: 'destructive',
  REMOVED: 'destructive',
  DISPUTED: 'destructive',
  UNAVAILABLE: 'destructive',
  NOT_SUBMITTED: 'secondary',
  NOT_CONFIGURED: 'secondary',
  DEACTIVATED: 'secondary',
  CLOSED: 'secondary',
  DRAFT: 'outline'
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const variant = STATUS_VARIANTS[normalized] ?? 'outline';
  const label = normalized.replace(/_/g, ' ');
  return <Badge variant={variant}>{label}</Badge>;
}
