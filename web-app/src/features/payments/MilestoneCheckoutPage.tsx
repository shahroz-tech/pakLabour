import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function MilestoneCheckoutPage() {
  return (
    <div className="mx-auto max-w-xl py-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            Direct Zero-Fee Payments
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-700">
          <p>
            Pak-Labour charges <strong>0% platform fees</strong> and does not collect or hold customer funds. All payments are made directly between the customer and the worker using <strong>JazzCash, Easypaisa, Raast, Bank Transfer, or Cash</strong>.
          </p>
          <p>
            Open your order page to view the worker&apos;s receiving account or QR code, send payment directly, and mark the milestone as paid.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to="/customer/projects">
              <Button>Go to My Orders</Button>
            </Link>
            <Link to="/worker/orders">
              <Button variant="outline">Worker Orders</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
