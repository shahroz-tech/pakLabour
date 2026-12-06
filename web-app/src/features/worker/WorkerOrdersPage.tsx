import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState, LoadingState } from '@/components/shared/FeedbackBanner';
import { formatPkr } from '@/lib/utils';
import { ordersService } from '@/services/apiServices';

export function WorkerOrdersPage() {
  const { data: orders = [], isLoading } = useQuery({ queryKey: ['my-orders'], queryFn: ordersService.getOrders });
  if (isLoading) return <LoadingState label="Loading your orders..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">My Construction Orders</h1>
        <p className="text-sm text-slate-600">Check which milestone is funded, start work, and submit finished stages.</p>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Send a price on an open job to start receiving milestone-funded work."
          action={<Button asChild variant="accent"><Link to="/jobs">Find Jobs</Link></Button>}
        />
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => (
            <Card key={ord.id}>
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{ord.job?.title || ord.orderRef}</span>
                    <StatusBadge status={ord.orderStatus} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Order Ref: {ord.orderRef || ord.id} · Customer: {ord.customer?.user.fullName} · Agreed: {formatPkr(ord.agreedAmountPkr)}
                  </p>
                </div>
                <Button asChild>
                  <Link to={`/orders/${ord.id}`}>Open Milestones</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
