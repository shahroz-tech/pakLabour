import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/utils/validators.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';

final workerEarningsDataProvider = FutureProvider((ref) async {
  ref.watch(authControllerProvider);
  final repo = ref.watch(ordersRepositoryProvider);
  final earnings = await repo.fetchWorkerEarnings();
  final withdrawals = await repo.fetchWithdrawals();
  return (wallet: earnings.wallet, ledger: earnings.ledger, withdrawals: withdrawals);
});

class WorkerEarningsScreen extends ConsumerStatefulWidget {
  const WorkerEarningsScreen({super.key});

  @override
  ConsumerState<WorkerEarningsScreen> createState() => _WorkerEarningsScreenState();
}

class _WorkerEarningsScreenState extends ConsumerState<WorkerEarningsScreen> {
  Future<void> _showWithdrawSheet(WorkerWalletModel wallet) async {
    final amountCtrl = TextEditingController();
    final titleCtrl = TextEditingController();
    final numberCtrl = TextEditingController();
    String method = 'EASYPAISA';
    String? sheetError;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('Withdraw Money', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              Text('Available: ${CurrencyFormatter.formatPkr(wallet.availableBalancePkr)}'),
              const SizedBox(height: 12),
              if (sheetError != null) ...[
                LabourErrorBanner(message: sheetError!),
                const SizedBox(height: 8),
              ],
              DropdownButtonFormField<String>(
                initialValue: method,
                decoration: const InputDecoration(labelText: 'Payout Method'),
                items: const [
                  DropdownMenuItem(value: 'EASYPAISA', child: Text('Easypaisa')),
                  DropdownMenuItem(value: 'JAZZCASH', child: Text('JazzCash')),
                ],
                onChanged: (v) => setModalState(() => method = v ?? 'EASYPAISA'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: amountCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Amount (PKR)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(labelText: 'Account Holder Name'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: numberCtrl,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Mobile Wallet Number (03XXXXXXXXX)'),
              ),
              const SizedBox(height: 14),
              ElevatedButton(
                onPressed: () async {
                  final amt = double.tryParse(amountCtrl.text.trim()) ?? 0;
                  final phoneErr = AppValidators.validatePakistaniPhone(numberCtrl.text.trim());
                  if (amt <= 0 || amt > wallet.availableBalancePkr) {
                    setModalState(() => sheetError = 'Enter an amount within your available balance.');
                    return;
                  }
                  if (phoneErr != null || titleCtrl.text.trim().length < 2) {
                    setModalState(() => sheetError = phoneErr ?? 'Enter valid account title.');
                    return;
                  }
                  try {
                    await ref.read(ordersRepositoryProvider).requestWithdrawal(
                          amountPkr: amt,
                          method: method,
                          accountTitle: titleCtrl.text.trim(),
                          accountNumber: numberCtrl.text.trim(),
                        );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    ref.invalidate(workerEarningsDataProvider);
                  } catch (err) {
                    setModalState(() => sheetError = err.toString());
                  }
                },
                child: const Text('Submit Withdrawal Request'),
              ),
            ],
          ),
        ),
      ),
    );

    amountCtrl.dispose();
    titleCtrl.dispose();
    numberCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final asyncData = ref.watch(workerEarningsDataProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('earnings'))),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workerEarningsDataProvider.future),
        child: asyncData.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(workerEarningsDataProvider),
            ),
          ),
          data: (data) => ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              Card(
                color: AppColors.primaryNavy,
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Available Balance', style: TextStyle(color: Color(0xFFCBD5E1))),
                      const SizedBox(height: 4),
                      Text(
                        CurrencyFormatter.formatPkr(data.wallet.availableBalancePkr),
                        style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 14),
                      ElevatedButton(
                        style: ElevatedButton.styleFrom(backgroundColor: AppColors.accentAmber),
                        onPressed: data.wallet.availableBalancePkr > 0
                            ? () => _showWithdrawSheet(data.wallet)
                            : null,
                        child: Text(l10n.t('withdraw_money')),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: _StatMiniCard('Pending Work', CurrencyFormatter.formatPkr(data.wallet.pendingEarningsPkr)),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _StatMiniCard('Total Earned', CurrencyFormatter.formatPkr(data.wallet.totalEarnedPkr)),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _StatMiniCard('Withdrawn', CurrencyFormatter.formatPkr(data.wallet.withdrawnAmountPkr)),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _StatMiniCard('Platform Fee', CurrencyFormatter.formatPkr(data.wallet.platformCommissionTotalPkr)),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              const Text('Withdrawal Requests', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (data.withdrawals.isEmpty)
                const Text('No withdrawal requests yet.')
              else
                ...data.withdrawals.map((w) => Card(
                      child: ListTile(
                        title: Text('${w.method} (${w.accountNumberMasked})'),
                        subtitle: Text(CurrencyFormatter.formatPkr(w.amountPkr)),
                        trailing: LabourStatusBadge(status: w.status),
                      ),
                    )),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatMiniCard extends StatelessWidget {
  const _StatMiniCard(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
            const SizedBox(height: 4),
            Text(value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
          ],
        ),
      ),
    );
  }
}
