import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, LoadingState } from '@/components/shared/FeedbackBanner';
import { commsService } from '@/services/apiServices';

export function NotificationsPage() {
  const qc = useQueryClient();
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: commsService.getNotifications
  });

  const handleMarkRead = async (id: string) => {
    await commsService.markRead(id);
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleReadAll = async () => {
    await commsService.markAllRead();
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  if (isLoading) return <LoadingState label="Loading notifications..." />;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">Notifications</h1>
        {items.some((i) => !i.isRead) && (
          <Button size="sm" variant="outline" onClick={handleReadAll}>
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState title="No notifications yet" description="Updates about bids, milestones, and payments appear here." />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id} className={n.isRead ? 'bg-white' : 'border-amber-300 bg-amber-50/40'}>
              <CardContent className="flex items-start justify-between gap-3 p-4">
                <div className="flex gap-3">
                  <Bell className={`mt-0.5 h-5 w-5 shrink-0 ${n.isRead ? 'text-slate-400' : 'text-amber-600'}`} />
                  <div>
                    <p className="font-bold text-slate-900">{n.title}</p>
                    <p className="mt-0.5 text-sm text-slate-700">{n.body}</p>
                  </div>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => handleMarkRead(n.id)}>
                    Mark Read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
