import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../../app/theme/app_theme.dart';
import '../../../../core/services/wallet_app_launcher.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';

/// Direct peer-to-peer milestone payment screen.
///
/// Pak-Labour never holds or collects money. The customer sends payment
/// directly from their own JazzCash/Easypaisa/bank account to the worker's
/// displayed receiving account, then taps "Payment Sent".
class DirectMilestonePaymentScreen extends ConsumerStatefulWidget {
  const DirectMilestonePaymentScreen({
    super.key,
    required this.orderId,
    required this.milestoneId,
  });

  final String orderId;
  final String milestoneId;

  @override
  ConsumerState<DirectMilestonePaymentScreen> createState() => _DirectMilestonePaymentScreenState();
}

class _DirectMilestonePaymentScreenState extends ConsumerState<DirectMilestonePaymentScreen> {
  final _txRefCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();
  final String _idempotencyKey = const Uuid().v4();

  bool _loading = true;
  bool _submitting = false;
  bool _showInstructions = false;
  String? _error;

  OrderModel? _order;
  MilestoneModel? _milestone;
  String _workerName = 'Worker';
  List<WorkerPaymentMethodModel> _methods = [];
  String? _selectedMethodId;
  bool _jazzCashInstalled = false;
  bool _easypaisaInstalled = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _txRefCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(ordersRepositoryProvider);
      final orderFuture = repo.fetchOrderDetail(widget.orderId);
      final methodsFuture = repo.fetchOrderPaymentMethods(widget.orderId);
      final jcFuture = WalletAppLauncher.isInstalled(WalletAppLauncher.jazzCash);
      final epFuture = WalletAppLauncher.isInstalled(WalletAppLauncher.easypaisa);

      final order = await orderFuture;
      final pmRes = await methodsFuture;
      final jc = await jcFuture;
      final ep = await epFuture;

      final ms = order.milestones.firstWhere(
        (m) => m.id == widget.milestoneId,
        orElse: () => throw Exception('Milestone not found on this order'),
      );

      if (!mounted) return;
      setState(() {
        _order = order;
        _milestone = ms;
        _workerName = pmRes.workerName;
        _methods = pmRes.methods;
        _jazzCashInstalled = jc;
        _easypaisaInstalled = ep;
        if (_methods.isNotEmpty) {
          _selectedMethodId = _methods.firstWhere((m) => m.isDefault, orElse: () => _methods.first).id;
        }
        _loading = false;
      });
    } catch (err) {
      if (mounted) {
        setState(() {
          _error = err.toString();
          _loading = false;
        });
      }
    }
  }

  WorkerPaymentMethodModel? get _selectedMethod {
    if (_selectedMethodId == null) return null;
    for (final m in _methods) {
      if (m.id == _selectedMethodId) return m;
    }
    return null;
  }

  Future<void> _copyNumber(String number) async {
    await Clipboard.setData(ClipboardData(text: number));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Account number copied to clipboard.')),
    );
  }

  Future<void> _openWalletApp(WalletAppInfo app) async {
    final selected = _selectedMethod;
    final amountText = _milestone != null ? CurrencyFormatter.formatPkr(_milestone!.amountPkr) : '';

    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Open ${app.displayName}'),
        content: Text(
          '${app.displayName} cannot auto-fill the recipient number or amount. '
          'Enter the worker\'s number${selected != null ? ' (${selected.accountNumber})' : ''} '
          'and exact amount ($amountText) manually inside ${app.displayName}.\n\n'
          'Opening ${app.displayName} does not mark the payment as sent — return here afterwards and tap "Payment Sent".',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(minimumSize: const Size(110, 42)),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text('Continue to ${app.displayName}'),
          ),
        ],
      ),
    );
    if (proceed != true) return;

    final status = await WalletAppLauncher.openAppOrStore(app);
    if (!mounted) return;
    if (status == WalletAppLaunchStatus.openedStoreFallback) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${app.displayName} is not installed. Opened store listing instead.')),
      );
    } else if (status == WalletAppLaunchStatus.unavailable) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not open ${app.displayName}. Please open it manually on your phone.')),
      );
    }
  }

  Future<void> _submitPaymentSent() async {
    final method = _selectedMethod;
    final ms = _milestone;
    if (method == null || ms == null || _submitting) return;

    final confirm = await showLabourConfirmDialog(
      context: context,
      title: 'Confirm Payment Sent',
      explanation:
          'Only tap "Payment Sent" after you have actually transferred '
          '${CurrencyFormatter.formatPkr(ms.amountPkr)} directly to ${method.accountTitle} (${method.accountNumber}). '
          'The worker will check their wallet and confirm receipt.',
      confirmLabel: 'Yes, Payment Sent',
    );
    if (!confirm || !mounted) return;

    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(ordersRepositoryProvider).reportOrderPayment(
            orderId: widget.orderId,
            milestoneId: widget.milestoneId,
            method: method.method,
            transactionRef: _txRefCtrl.text.trim(),
            note: _noteCtrl.text.trim(),
            idempotencyKey: _idempotencyKey,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Payment reported. Waiting for worker confirmation.')),
      );
      Navigator.of(context).pop(true);
    } catch (err) {
      if (mounted) {
        setState(() {
          _error = err.toString();
          _submitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    final ms = _milestone;
    final selected = _selectedMethod;

    return Scaffold(
      appBar: AppBar(title: const Text('Direct Milestone Payment')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : (order == null || ms == null)
              ? Padding(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  child: LabourErrorBanner(
                    message: _error ?? 'Could not load milestone payment details.',
                    onRetry: _load,
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  children: [
                    // Summary Card
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(order.jobTitle, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                            const SizedBox(height: 4),
                            Text('${ms.sequenceNumber}. ${ms.title}',
                                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                            const SizedBox(height: 6),
                            Text(ms.description, style: const TextStyle(fontSize: 14)),
                            const Divider(height: 22),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text('Worker', style: TextStyle(color: AppColors.textSecondary)),
                                Text(_workerName, style: const TextStyle(fontWeight: FontWeight.w700)),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Text('Approved Amount', style: TextStyle(fontWeight: FontWeight.w700)),
                                Text(
                                  CurrencyFormatter.formatPkr(ms.amountPkr),
                                  style: const TextStyle(
                                    fontSize: 19,
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.primaryNavy,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Direct P2P Notice
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: AppColors.warningSoft,
                        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                      ),
                      child: const Text(
                        'Direct wallet transfer: Pay the worker directly from your own JazzCash, Easypaisa, or bank app. Pak-Labour does not collect or hold funds.',
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                      ),
                    ),
                    const SizedBox(height: 14),

                    if (_methods.isEmpty)
                      const LabourEmptyView(
                        icon: Icons.account_balance_wallet_outlined,
                        title: 'No payment details added by worker',
                        subtitle: 'Ask the worker to add JazzCash, Easypaisa, or bank details in their profile.',
                      )
                    else ...[
                      const Text('Select Worker Receiving Account',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      ..._methods.map(
                        (m) => Card(
                          color: _selectedMethodId == m.id ? AppColors.accentAmberLight : null,
                          child: RadioListTile<String>(
                            value: m.id,
                            groupValue: _selectedMethodId,
                            onChanged: (v) => setState(() => _selectedMethodId = v),
                            title: Text(m.methodLabel, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Holder: ${m.accountTitle}'),
                                Text('Number: ${m.accountNumber}', style: const TextStyle(fontWeight: FontWeight.w600)),
                                if (m.ownershipConfirmed)
                                  const Text(
                                    'Self-declared by worker (unverified by wallet provider)',
                                    style: TextStyle(fontSize: 11, color: AppColors.textSecondary),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),

                      if (selected != null) ...[
                        if (selected.qrImageUrl != null && selected.qrImageUrl!.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Center(
                            child: Column(
                              children: [
                                const Text('Worker Payment QR', style: TextStyle(fontWeight: FontWeight.w600)),
                                const SizedBox(height: 6),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: AuthImage(url: selected.qrImageUrl!, height: 160, width: 160),
                                ),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: () => _copyNumber(selected.accountNumber),
                          icon: const Icon(Icons.copy),
                          label: Text('Copy Account Number (${selected.accountNumber})'),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _openWalletApp(WalletAppLauncher.jazzCash),
                                icon: const Icon(Icons.open_in_new, size: 18),
                                label: Text(_jazzCashInstalled ? 'Open JazzCash' : 'JazzCash App'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: () => _openWalletApp(WalletAppLauncher.easypaisa),
                                icon: const Icon(Icons.open_in_new, size: 18),
                                label: Text(_easypaisaInstalled ? 'Open Easypaisa' : 'Easypaisa App'),
                              ),
                            ),
                          ],
                        ),
                      ],

                      const SizedBox(height: 10),
                      TextButton.icon(
                        onPressed: () => setState(() => _showInstructions = !_showInstructions),
                        icon: Icon(_showInstructions ? Icons.expand_less : Icons.help_outline),
                        label: const Text('Payment Instructions'),
                      ),
                      if (_showInstructions)
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('How to complete direct payment:',
                                    style: TextStyle(fontWeight: FontWeight.w700)),
                                const SizedBox(height: 6),
                                Text('1. Tap "Copy Account Number" above.'),
                                Text('2. Open JazzCash, Easypaisa, or your banking app.'),
                                Text(
                                  '3. Enter ${selected?.accountNumber ?? 'the worker number'} and verify the holder name (${selected?.accountTitle ?? _workerName}).',
                                ),
                                Text('4. Transfer exactly ${CurrencyFormatter.formatPkr(ms.amountPkr)}.'),
                                const Text('5. Return here, optionally enter your Transaction ID, and tap "Payment Sent".'),
                              ],
                            ),
                          ),
                        ),

                      const SizedBox(height: 10),
                      TextField(
                        controller: _txRefCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Transaction Reference / TID (optional)',
                          hintText: 'e.g. TID 1234567890',
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _noteCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Payment Note (optional)',
                          hintText: 'e.g. Sent from 0300XXXXXXX',
                        ),
                      ),
                      const SizedBox(height: 16),
                      if (_error != null) ...[
                        LabourErrorBanner(message: _error!),
                        const SizedBox(height: 10),
                      ],
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(backgroundColor: AppColors.successGreen),
                        onPressed: _submitting ? null : _submitPaymentSent,
                        icon: const Icon(Icons.check_circle_outline),
                        label: Text(_submitting ? 'Reporting...' : 'Payment Sent'),
                      ),
                    ],
                  ],
                ),
    );
  }
}

