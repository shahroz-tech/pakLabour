import { AlertCircle, Inbox, Loader2, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  title = 'No records found',
  description = 'Try adjusting your search or filter criteria.'
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-card p-8 text-center">
      <Inbox className="h-8 w-8 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="flex min-h-[200px] flex-col items-center justify-center gap-3 border-red-200 bg-red-50/40 p-6 text-center">
      <AlertCircle className="h-7 w-7 text-destructive" />
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="max-w-md text-xs text-muted-foreground">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </Card>
  );
}

export function ForbiddenState({
  message = 'You do not have permission to access this administrative module.'
}: {
  message?: string;
}) {
  return (
    <Card className="flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center">
      <ShieldAlert className="h-9 w-9 text-amber-600" />
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Access Restricted</h2>
        <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      </div>
    </Card>
  );
}
