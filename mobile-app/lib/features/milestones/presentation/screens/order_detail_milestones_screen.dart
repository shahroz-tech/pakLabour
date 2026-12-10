import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../storage/data/upload_service.dart';

final orderDetailProvider = FutureProvider.autoDispose.family<OrderModel, String>((ref, id) {
  return ref.watch(ordersRepositoryProvider).fetchOrderDetail(id);
});

final orderPaymentsProvider =
    FutureProvider.autoDispose.family<List<DirectPaymentModel>, String>((ref, orderId) {
  return ref.watch(ordersRepositoryProvider).fetchOrderPayments(orderId);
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

  void _refresh() {
    ref.invalidate(orderDetailProvider(widget.orderId));
    ref.invalidate(orderPaymentsProvider(widget.orderId));
  }

  Future<void> _runAction(Future<void> Function() fn) async {
    setState(() => {_busy = true, _actionError = null});
    try {
      await fn();
      _refresh();
    } catch (err) {
      if (mounted) setState(() => _actionError = err.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showSubmitWorkSheet(MilestoneModel ms) async {
    final notesCtrl = TextEditingController();
    List<StoredFile> photos = [];
    final submit = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
        child: SingleChildScrollView(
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
              ImageUploadField(
                category: StorageCategory.workEvidence,
                label: 'Work Evidence Photos (optional)',
                maxFiles: 6,
                entityType: 'project',
                entityId: widget.orderId,
                onChanged: (files) => photos = files,
              ),
              const SizedBox(height: 14),
              ElevatedButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Submit Completed Work'),
              ),
            ],
          ),
        ),
      ),
    );

    if (submit == true && notesCtrl.text.trim().length >= 3) {
      await _runAction(() => ref.read(ordersRepositoryProvider).submitMilestoneWork(
            orderId: widget.orderId,
            milestoneId: ms.id,
            notes: notesCtrl.text.trim(),
            photoUrls: photos.map((f) => f.url).toList(),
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

  /// Customer taps "I've Paid": shows the worker's receiving details so the
  /// money can be sent directly, then records the report.
  Future<void> _showPaySheet(OrderModel order, MilestoneModel ms) async {
    List<WorkerPaymentMethodModel> methods = [];
    String? loadError;
    try {
      final res = await ref.read(ordersRepositoryProvider).fetchOrderPaymentMethods(order.id);
      methods = res.methods;
    } catch (err) {
      loadError = err.toString();
    }
    if (!mounted) return;

    String? selectedMethodId = methods.isNotEmpty ? methods.firstWhere((m) => m.isDefault, orElse: () => methods.first).id : null;
    final noteCtrl = TextEditingController();

    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Pay for "${ms.title}"', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Text('Amount agreed: ${CurrencyFormatter.formatPkr(ms.amountPkr)}',
                    style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                const Text(
                  'Send the money to the worker directly using one of the methods below, then tap "I have paid". '
                  'The worker will confirm when they receive it.',
                  style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 12),
                if (loadError != null)
                  LabourErrorBanner(message: loadError)
                else if (methods.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.warningSoft,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Text(
                      'The worker has not added payment details yet. Please contact them to agree how to pay.',
                      style: TextStyle(fontSize: 13),
                    ),
                  )
                else ...[
                  const Text('Worker Payment Details', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  ...methods.map(
                    (m) => Card(
                      color: selectedMethodId == m.id ? AppColors.accentAmberLight : null,
                      child: RadioListTile<String>(
                        value: m.id,
                        groupValue: selectedMethodId,
                        onChanged: (v) => setSheetState(() => selectedMethodId = v),
                        title: Text(m.methodLabel, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${m.accountTitle}\n${m.accountNumber}'),
                        isThreeLine: true,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(labelText: 'Note (optional, e.g. transaction ID)'),
                ),
                const SizedBox(height: 14),
                ElevatedButton(
                  onPressed: (methods.isEmpty || selectedMethodId == null)
                      ? null
                      : () => Navigator.of(ctx).pop(true),
                  child: const Text("I have paid"),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    if (confirmed == true && selectedMethodId != null) {
      final method = methods.firstWhere((m) => m.id == selectedMethodId);
      await _runAction(() => ref.read(ordersRepositoryProvider).reportOrderPayment(
            orderId: order.id,
            milestoneId: ms.id,
            method: method.method,
            amountPkr: ms.amountPkr,
            note: noteCtrl.text.trim(),
          ));
    }
    noteCtrl.dispose();
  }

  Future<void> _confirmReceived(DirectPaymentModel payment) async {
    final ok = await showLabourConfirmDialog(
      context: context,
      title: 'Confirm Received',
      explanation:
          'Confirm that you actually received ${CurrencyFormatter.formatPkr(payment.amountPkr)} in your account or in cash. '
          'Only confirm after you have checked your account.',
      confirmLabel: 'Yes, I received it',
    );
    if (!ok) return;
    await _runAction(() => ref.read(ordersRepositoryProvider).confirmOrderPayment(
          orderId: widget.orderId,
          paymentId: payment.id,
        ));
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
            const Text('Report a Problem', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            const Text('Describe the problem. The Pak-Labour team will review it and help both sides.'),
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
              child: const Text('Submit Report'),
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
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final isWorker = user?.isWorkerMode ?? false;
    final asyncOrder = ref.watch(orderDetailProvider(widget.orderId));
    final payments = ref.watch(orderPaymentsProvider(widget.orderId)).valueOrNull ?? [];

    return Scaffold(
      appBar: AppBar(title: const Text('Order & Payments')),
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
          onRefresh: () async {
            _refresh();
            await ref.read(orderDetailProvider(widget.orderId).future);
          },
          child: ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              if (_actionError != null) ...[
                LabourErrorBanner(message: _actionError!),
                const SizedBox(height: 12),
              ],
              _OrderSummaryCard(order: order),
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

              const Text('Work & Payment Steps',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),

              ...order.milestones.map((ms) {
                final pendingPayments = payments
                    .where((p) => p.milestoneId == ms.id && p.status == 'PAYMENT_REPORTED')
                    .toList();
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: _MilestoneCard(
                    milestone: ms,
                    isWorker: isWorker,
                    busy: _busy,
                    pendingPayments: pendingPayments,
                    onSubmit: () => _showSubmitWorkSheet(ms),
                    onApprove: () async {
                      final ok = await showLabourConfirmDialog(
                        context: context,
                        title: l10n.t('approve_completed_work'),
                        explanation:
                            'Are you satisfied with "${ms.title}"? This approves the work. You will then pay '
                            '${CurrencyFormatter.formatPkr(ms.amountPkr)} directly to ${order.workerName}.',
                        confirmLabel: 'Approve Work',
                      );
                      if (!ok) return;
                      await _runAction(() => ref
                          .read(ordersRepositoryProvider)
                          .approveMilestone(order.id, ms.id));
                    },
                    onRevision: () => _showRevisionSheet(ms),
                    onPay: () => _showPaySheet(order, ms),
                    onConfirmReceived: _confirmReceived,
                    onDispute: () => _showDisputeSheet(ms),
                  ),
                );
              }),
            ],
          ),
        ),
      ),
    );
  }
}

class _OrderSummaryCard extends StatelessWidget {
  const _OrderSummaryCard({required this.order});
  final OrderModel order;

  @override
  Widget build(BuildContext context) {
    return Card(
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
            Row(
              children: [
                LabourStatusBadge(status: order.orderStatus),
                const SizedBox(width: 8),
                LabourStatusBadge(status: order.paymentStatus),
              ],
            ),
            const Divider(height: 22),
            _SummaryRow('Total Agreed Price', CurrencyFormatter.formatPkr(order.agreedAmountPkr)),
            _SummaryRow('Paid & Confirmed', CurrencyFormatter.formatPkr(order.paidAmountPkr)),
            if (order.reportedAmountPkr > 0)
              _SummaryRow('Waiting for Worker to Confirm',
                  CurrencyFormatter.formatPkr(order.reportedAmountPkr)),
            _SummaryRow('Remaining', CurrencyFormatter.formatPkr(order.remainingAmountPkr)),
          ],
        ),
      ),
    );
  }
}

class _MilestoneCard extends StatelessWidget {
  const _MilestoneCard({
    required this.milestone,
    required this.isWorker,
    required this.busy,
    required this.pendingPayments,
    required this.onSubmit,
    required this.onApprove,
    required this.onRevision,
    required this.onPay,
    required this.onConfirmReceived,
    required this.onDispute,
  });

  final MilestoneModel milestone;
  final bool isWorker;
  final bool busy;
  final List<DirectPaymentModel> pendingPayments;
  final VoidCallback onSubmit;
  final VoidCallback onApprove;
  final VoidCallback onRevision;
  final VoidCallback onPay;
  final Future<void> Function(DirectPaymentModel) onConfirmReceived;
  final VoidCallback onDispute;

  @override
  Widget build(BuildContext context) {
    final ms = milestone;
    final workApproved = ms.isWorkApproved;
    final canPay = !isWorker && workApproved && ms.paymentStatus == 'UNPAID' && !ms.isPaid;

    return Card(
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
            Row(
              children: [
                LabourStatusBadge(status: ms.status),
                const SizedBox(width: 6),
                _PaymentChip(paymentStatus: ms.paymentStatus),
              ],
            ),
            const SizedBox(height: 8),
            Text(ms.description, style: const TextStyle(fontSize: 14)),

            // ----- Worker actions -----
            if (isWorker && ['IN_PROGRESS', 'FUNDED', 'REVISION_REQUESTED'].contains(ms.status)) ...[
              const SizedBox(height: 10),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: AppColors.accentAmber),
                onPressed: busy ? null : onSubmit,
                child: const Text('Submit Completed Work'),
              ),
            ],
            if (isWorker && pendingPayments.isNotEmpty) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.warningSoft,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Customer says they paid ${CurrencyFormatter.formatPkr(pendingPayments.first.amountPkr)} '
                      'via ${pendingPayments.first.methodLabel}. Check your account, then confirm.',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 8),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(backgroundColor: AppColors.successGreen),
                      onPressed: busy ? null : () => onConfirmReceived(pendingPayments.first),
                      child: const Text('Confirm I Received Payment'),
                    ),
                  ],
                ),
              ),
            ],

            // ----- Customer actions -----
            if (!isWorker && ms.status == 'SUBMITTED') ...[
              const SizedBox(height: 10),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: AppColors.successGreen),
                onPressed: busy ? null : onApprove,
                child: const Text('Approve Completed Work'),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: busy ? null : onRevision,
                child: Text('Request Changes (${ms.revisionCount}/${ms.maxRevisions})'),
              ),
            ],
            if (canPay) ...[
              const SizedBox(height: 10),
              ElevatedButton.icon(
                onPressed: busy ? null : onPay,
                icon: const Icon(Icons.payments_outlined),
                label: Text('Pay ${CurrencyFormatter.formatPkr(ms.amountPkr)} & Mark as Paid'),
              ),
            ],
            if (!isWorker && ms.isPaymentReported) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.accentAmberLight,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Text(
                  'You marked this as paid. Waiting for the worker to confirm they received it.',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
              ),
            ],
            if (ms.isPaid) ...[
              const SizedBox(height: 10),
              Row(
                children: const [
                  Icon(Icons.verified, color: AppColors.successGreen, size: 18),
                  SizedBox(width: 6),
                  Text('Payment confirmed by worker',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.successGreen)),
                ],
              ),
            ],

            if (!['CANCELLED', 'REFUNDED', 'DISPUTED'].contains(ms.status)) ...[
              const SizedBox(height: 6),
              TextButton.icon(
                onPressed: busy ? null : onDispute,
                icon: const Icon(Icons.report_problem_outlined, color: AppColors.errorRed, size: 18),
                label: Text(
                  'Report a Problem',
                  style: const TextStyle(color: AppColors.errorRed),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _PaymentChip extends StatelessWidget {
  const _PaymentChip({required this.paymentStatus});
  final String paymentStatus;

  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (paymentStatus) {
      'CONFIRMED' => ('Paid', AppColors.successGreen),
      'PAYMENT_REPORTED' => ('Payment reported', AppColors.accentAmber),
      'DISPUTED' => ('Payment disputed', AppColors.errorRed),
      'CANCELLED' => ('Payment cancelled', AppColors.textSecondary),
      _ => ('Unpaid', AppColors.textSecondary),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color)),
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
