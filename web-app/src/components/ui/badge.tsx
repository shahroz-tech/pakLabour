import { cn } from '@/lib/utils';

const STATUS_MAP: Record<string, { label: string; tone: string }> = {
  VERIFIED: { label: 'Verified', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  COMPLETED: { label: 'Completed', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  PAYMENT_RELEASED: { label: 'Payment Released', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  APPROVED: { label: 'Approved', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  ACCEPTED: { label: 'Accepted', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  FUNDED: { label: 'Funded', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  ACTIVE: { label: 'Active', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  OPEN: { label: 'Open', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  IN_PROGRESS: { label: 'In Progress', tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  SUBMITTED: { label: 'Waiting for Approval', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  PENDING: { label: 'Pending', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  AWAITING_FUNDING: { label: 'Awaiting Funding', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  AWAITING_PAYMENT: { label: 'Awaiting Payment', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  PAYMENT_REPORTED: { label: 'Payment Reported', tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  CONFIRMED: { label: 'Manually Confirmed', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  UNPAID: { label: 'Unpaid', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  LOCKED: { label: 'Locked', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  PAYMENT_PROCESSING: { label: 'Processing Payment', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  REVISION_REQUESTED: { label: 'Changes Requested', tone: 'bg-orange-100 text-orange-900 border-orange-200' },
  UNDER_REVIEW: { label: 'Under Review', tone: 'bg-amber-100 text-amber-900 border-amber-200' },
  DISPUTED: { label: 'Disputed', tone: 'bg-red-100 text-red-800 border-red-200' },
  REJECTED: { label: 'Rejected', tone: 'bg-red-100 text-red-800 border-red-200' },
  FAILED: { label: 'Failed', tone: 'bg-red-100 text-red-800 border-red-200' },
  CANCELLED: { label: 'Cancelled', tone: 'bg-slate-200 text-slate-700 border-slate-300' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'bg-slate-200 text-slate-700 border-slate-300' },
  NOT_SUBMITTED: { label: 'Not Verified', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  DRAFT: { label: 'Draft', tone: 'bg-slate-100 text-slate-700 border-slate-200' }
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const info = STATUS_MAP[status] ?? {
    label: status.replace(/_/g, ' '),
    tone: 'bg-slate-100 text-slate-700 border-slate-200'
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-tight',
        info.tone,
        className
      )}
    >
      {info.label}
    </span>
  );
}
