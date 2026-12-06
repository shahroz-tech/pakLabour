import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FeedbackBanner, LoadingState } from '@/components/shared/FeedbackBanner';
import { getApiErrorMessage } from '@/lib/api';
import { formatPkr, isValidPakistaniPhone } from '@/lib/utils';
import { paymentsService } from '@/services/apiServices';

export function WorkerEarningsPage() {
  const qc = useQueryClient();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [method, setMethod] = useState<'EASYPAISA' | 'JAZZCASH'>('EASYPAISA');
  const [amount, setAmount] = useState('');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const earningsQ = useQuery({ queryKey: ['worker-earnings'], queryFn: paymentsService.getWorkerEarnings });
  const withdrawalsQ = useQuery({ queryKey: ['worker-withdrawals'], queryFn: paymentsService.getWithdrawals });

  if (earningsQ.isLoading || withdrawalsQ.isLoading) return <LoadingState label="Loading your PKR earnings..." />;

  const wallet = earningsQ.data?.wallet;
  const ledger = earningsQ.data?.ledger ?? [];
  const withdrawals = withdrawalsQ.data ?? [];
  const availableNum = Number(wallet?.availableBalancePkr ?? 0);

  const chartData = [
    { name: 'Total Earned', pkr: Number(wallet?.totalEarnedPkr ?? 0) },
    { name: 'Pending Work', pkr: Number(wallet?.pendingEarningsPkr ?? 0) },
    { name: 'Available', pkr: availableNum },
    { name: 'Withdrawn', pkr: Number(wallet?.withdrawnAmountPkr ?? 0) }
  ];

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const amt = Number(amount);
    if (!amt || amt <= 0 || amt > availableNum) {
      setMsg({ type: 'error', text: 'Enter a PKR amount within your available balance.' });
      return;
    }
    if (!isValidPakistaniPhone(accountNumber)) {
      setMsg({ type: 'error', text: 'Enter a valid Pakistani mobile wallet number (03XXXXXXXXX).' });
      return;
    }
    setBusy(true);
    try {
      await paymentsService.requestWithdrawal({
        amountPkr: amt,
        method,
        accountTitle: accountTitle.trim(),
        accountNumber: accountNumber.trim(),
        idempotencyKey: `web-wd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      });
      await qc.invalidateQueries({ queryKey: ['worker-earnings'] });
      await qc.invalidateQueries({ queryKey: ['worker-withdrawals'] });
      setWithdrawOpen(false);
      setAmount('');
      setMsg({ type: 'success', text: 'Withdrawal request submitted cleanly for payout processing.' });
    } catch (err) {
      setMsg({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl bg-navy p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase text-amber-300">Available Balance</p>
          <h1 className="mt-1 text-3xl font-extrabold">{formatPkr(availableNum)}</h1>
          <p className="mt-1 text-xs text-slate-300">
            Pending Milestone Earnings: {formatPkr(wallet?.pendingEarningsPkr)} · 5% Platform Fee Paid: {formatPkr(wallet?.platformCommissionTotalPkr)}
          </p>
        </div>
        <Button variant="accent" disabled={availableNum <= 0} onClick={() => setWithdrawOpen(true)}>
          Withdraw Money
        </Button>
      </div>

      {msg && <FeedbackBanner type={msg.type} message={msg.text} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Total Earned</p>
          <p className="mt-1 text-xl font-extrabold">{formatPkr(wallet?.totalEarnedPkr)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Pending Work</p>
          <p className="mt-1 text-xl font-extrabold text-amber-600">{formatPkr(wallet?.pendingEarningsPkr)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Withdrawn</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{formatPkr(wallet?.withdrawnAmountPkr)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs font-bold text-slate-500">Platform Commission</p>
          <p className="mt-1 text-xl font-extrabold text-slate-700">{formatPkr(wallet?.platformCommissionTotalPkr)}</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Earnings Overview (PKR)</CardTitle></CardHeader>
        <CardContent className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <XAxis dataKey="name" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Bar dataKey="pkr" fill="#0F2A4A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Withdrawal Requests</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {withdrawals.length === 0 ? (
              <p className="text-sm text-slate-500">No withdrawal requests yet.</p>
            ) : (
              withdrawals.map((w) => (
                <div key={w.id} className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-sm">
                  <div>
                    <p className="font-bold">{w.method} ({w.accountNumberMasked})</p>
                    <p className="text-xs text-slate-500">{w.accountTitle}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatPkr(w.amountPkr)}</p>
                    <StatusBadge status={w.status} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Platform Financial Ledger</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {ledger.length === 0 ? (
              <p className="text-sm text-slate-500">Ledger entries appear once milestones are approved.</p>
            ) : (
              ledger.slice(0, 10).map((item) => (
                <div key={item.id} className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{item.description}</p>
                    <p className="text-xs text-slate-500">{item.type}</p>
                  </div>
                  <span className="font-bold text-slate-900">{formatPkr(item.amountPkr)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent title="Withdraw Money">
          <form onSubmit={handleWithdraw} className="space-y-4">
            <p className="text-sm text-slate-600">Available balance: <strong>{formatPkr(availableNum)}</strong></p>
            <div>
              <label className="mb-1 block text-sm font-semibold">Payout Method</label>
              <Select value={method} onChange={(e) => setMethod(e.target.value as 'EASYPAISA' | 'JAZZCASH')}>
                <option value="EASYPAISA">Easypaisa</option>
                <option value="JAZZCASH">JazzCash</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Amount (PKR)</label>
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Account Holder Name</label>
              <Input value={accountTitle} onChange={(e) => setAccountTitle(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold">Mobile Wallet Number (03XXXXXXXXX)</label>
              <Input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="03001234567" required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setWithdrawOpen(false)}>Cancel</Button>
              <Button type="submit" variant="accent" disabled={busy}>
                {busy ? 'Submitting...' : 'Submit Withdrawal Request'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
