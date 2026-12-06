import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';

final orderDetailProvider = FutureProvider.autoDispose.family<OrderModel, String>((ref, id) {
  return ref.watch(ordersRepositoryProvider).fetchOrderDetail(id);
});

class OrderDetailMilestonesScreen extends ConsumerStatefulWidget {
  const OrderDetailMilestonesScreen({super.key, required this.orderId});
  final String orderId;

  @override
  ConsumerState<OrderDetailMilestonesScreen> createState() => _OrderDetailMilestonesScreenState();
}

class _OrderDetailMilestonesScreenState extends ConsumerState<OrderDetailMilestonesScreen> {
  bool _busy = false;
  String? _actionError;

  Future<void> _runAction(Future<void> Function() fn) async {
    setState(() => {_busy = true, _actionError = null});
    try {
      await fn();
      ref.invalidate(orderDetailProvider(widget.orderId));
    } catch (err) {
      if (mounted) setState(() => _actionError = err.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showSubmitWorkSheet(MilestoneModel ms) async {
    final notesCtrl = TextEditingController();
    final submit = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Submit Work: ${ms.title}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            const Text('Explain what work you finished. The customer will review and approve it.'),
            const SizedBox(height: 12),
            TextField(
              controller: notesCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Work Completion Notes'),
            ),
            const SizedBox(height: 14),
            ElevatedButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Submit Completed Work'),
            ),
          ],
        ),
      ),
    );

    if (submit == true && notesCtrl.text.trim().length >= 3) {
      await _runAction(() => ref.read(ordersRepositoryProvider).submitMilestoneWork(
            orderId: widget.orderId,
            milestoneId: ms.id,
            notes: notesCtrl.text.trim(),
          ));
    }
    notesCtrl.dispose();
  }

  Future<void> _showRevisionSheet(MilestoneModel ms) async {
    final expCtrl = TextEditingController();
    final corrCtrl = TextEditingController();
    final send = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Request Changes: ${ms.title}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            TextField(controller: expCtrl, decoration: const InputDecoration(labelText: 'What is the issue?')),
            const SizedBox(height: 10),
            TextField(controller: corrCtrl, decoration: const InputDecoration(labelText: 'What correction is needed?')),
            const SizedBox(height: 14),
            ElevatedButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Send Change Request'),
            ),
          ],
        ),
      ),
    );

    if (send == true && expCtrl.text.trim().length >= 5 && corrCtrl.text.trim().length >= 5) {
      await _runAction(() => ref.read(ordersRepositoryProvider).requestMilestoneRevision(
            orderId: widget.orderId,
            milestoneId: ms.id,
            explanation: expCtrl.text.trim(),
            requiredCorrections: corrCtrl.text.trim(),
          ));
    }
    expCtrl.dispose();
    corrCtrl.dispose();
  }

  Future<void> _showDisputeSheet(MilestoneModel ms) async {
    final summaryCtrl = TextEditingController();
    final send = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Report a Problem (Dispute)', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            const Text('Disputed milestone funds stay frozen until reviewed by the Pak-Labour team.'),
            const SizedBox(height: 12),
            TextField(
              controller: summaryCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Describe the problem clearly'),
            ),
            const SizedBox(height: 14),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: AppColors.errorRed),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Submit Dispute'),
            ),
          ],
        ),
      ),
    );

    if (send == true && summaryCtrl.text.trim().length >= 10) {
      await _runAction(() => ref.read(ordersRepositoryProvider).raiseDispute(
            orderId: widget.orderId,
            milestoneId: ms.id,
            type: 'JOB_COMPLETION',
            summary: summaryCtrl.text.trim(),
          ));
    }
    summaryCtrl.dispose();
  }

  @override
  Widget build(BuildContext context, ) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final isWorker = user?.isWorkerMode ?? false;
    final asyncOrder = ref.watch(orderDetailProvider(widget.orderId));

    return Scaffold(
      appBar: AppBar(title: const Text('Order & Milestones')),
      body: asyncOrder.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: LabourErrorBanner(
            message: err.toString(),
            onRetry: () => ref.invalidate(orderDetailProvider(widget.orderId)),
          ),
        ),
        data: (order) => RefreshIndicator(
          onRefresh: () => ref.refresh(orderDetailProvider(widget.orderId).future),
          child: ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              if (_actionError != null) ...[
                LabourErrorBanner(message: _actionError!),
                const SizedBox(height: 12),
              ],
              // Order Summary Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Order ${order.orderRef}',
                          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                      const SizedBox(height: 4),
                      Text(order.jobTitle, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 8),
                      LabourStatusBadge(status: order.orderStatus),
                      const Divider(height: 22),
                      _SummaryRow('Total Agreed Price', CurrencyFormatter.formatPkr(order.agreedAmountPkr)),
                      _SummaryRow('Funded So Far', CurrencyFormatter.formatPkr(order.fundedAmountPkr)),
                      _SummaryRow('Released to Worker', CurrencyFormatter.formatPkr(order.releasedAmountPkr)),
                      _SummaryRow(
                        'Remaining',
                        CurrencyFormatter.formatPkr(order.agreedAmountPkr - order.fundedAmountPkr),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              if (order.orderStatus == 'COMPLETED' && !isWorker) ...[
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(backgroundColor: AppColors.successGreen),
                  onPressed: () => context.push('/orders/${order.id}/review'),
                  icon: const Icon(Icons.star_outline),
                  label: const Text('Rate & Review Worker'),
                ),
                const SizedBox(height: 16),
              ],

              const Text('Milestone Progress Timeline',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),

              ...order.milestones.map((ms) => Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    '${ms.sequenceNumber}. ${ms.title}',
                                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                                  ),
                                ),
                                Text(
                                  CurrencyFormatter.formatPkr(ms.amountPkr),
                                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            LabourStatusBadge(status: ms.status),
                            const SizedBox(height: 8),
                            Text(ms.description, style: const TextStyle(fontSize: 14)),
                            const SizedBox(height: 12),

                            // Worker warning if unfunded
                            if (isWorker && ms.status == 'AWAITING_FUNDING')
                              Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: AppColors.warningSoft,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: const Text(
                                  'Do not start this step yet. Wait until the customer funds this milestone.',
                                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                                ),
                              ),

                            // Customer Actions
                            if (!isWorker && ms.status == 'AWAITING_FUNDING')
                              ElevatedButton(
                                onPressed: _busy
                                    ? null
                                    : () => context.push('/payments/milestone/${ms.id}', extra: {
                                          'orderTitle': order.jobTitle,
                                          'milestoneTitle': ms.title,
                                          'amountPkr': ms.amountPkr,
                                          'orderId': order.id,
                                        }),
                                child: Text('${l10n.t('fund_milestone')} (${CurrencyFormatter.formatPkr(ms.amountPkr)})'),
                              ),

                            if (!isWorker && ms.status == 'SUBMITTED') ...[
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(backgroundColor: AppColors.successGreen),
                                onPressed: _busy
                                    ? null
                                    : () async {
                                        final ok = await showLabourConfirmDialog(
                                          context: context,
                                          title: l10n.t('approve_completed_work'),
                                          explanation:
                                              'Are you satisfied with "${ms.title}"? Approving releases ${CurrencyFormatter.formatPkr(ms.amountPkr)} (minus platform fee) to ${order.workerName}\'s payable earnings.',
                                          confirmLabel: 'Approve & Release',
                                        );
                                        if (!ok) return;
                                        await _runAction(() => ref
                                            .read(ordersRepositoryProvider)
                                            .approveMilestone(order.id, ms.id));
                                      },
                                child: Text(l10n.t('approve_completed_work')),
                              ),
                              const SizedBox(height: 8),
                              OutlinedButton(
                                onPressed: _busy ? null : () => _showRevisionSheet(ms),
                                child: Text('${l10n.t('request_changes')} (${ms.revisionCount}/${ms.maxRevisions})'),
                              ),
                            ],

                            // Worker Actions
                            if (isWorker && ms.status == 'FUNDED')
                              ElevatedButton(
                                onPressed: _busy
                                    ? null
                                    : () => _runAction(() => ref
                                        .read(ordersRepositoryProvider)
                                        .startMilestone(order.id, ms.id)),
                                child: Text(l10n.t('start_work')),
                              ),

                            if (isWorker &&
                                ['FUNDED', 'IN_PROGRESS', 'REVISION_REQUESTED'].contains(ms.status)) ...[
                              const SizedBox(height: 8),
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(backgroundColor: AppColors.accentAmber),
                                onPressed: _busy ? null : () => _showSubmitWorkSheet(ms),
                                child: Text(l10n.t('submit_work')),
                              ),
                            ],

                            if (!['PAYMENT_RELEASED', 'CANCELLED', 'REFUNDED', 'DISPUTED']
                                .contains(ms.status)) ...[
                              const SizedBox(height: 6),
                              TextButton.icon(
                                onPressed: _busy ? null : () => _showDisputeSheet(ms),
                                icon: const Icon(Icons.report_problem_outlined, color: AppColors.errorRed, size: 18),
                                label: Text(
                                  l10n.t('raise_dispute'),
                                  style: const TextStyle(color: AppColors.errorRed),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  )),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textSecondary)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
