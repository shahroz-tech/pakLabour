import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';

/// Full-screen "Receive Payment" QR card for workers.
/// Lets the customer standing nearby scan the worker's real JazzCash / Easypaisa /
/// Raast / Bank QR code, then lets the worker confirm receipt on the same screen.
class ReceivePaymentQrScreen extends ConsumerStatefulWidget {
  const ReceivePaymentQrScreen({
    super.key,
    required this.orderId,
    required this.amountPkr,
    this.title,
    this.pendingPaymentId,
    this.onConfirmed,
  });

  final String orderId;
  final double amountPkr;
  final String? title;
  final String? pendingPaymentId;
  final VoidCallback? onConfirmed;

  @override
  ConsumerState<ReceivePaymentQrScreen> createState() => _ReceivePaymentQrScreenState();
}

class _ReceivePaymentQrScreenState extends ConsumerState<ReceivePaymentQrScreen> {
  List<WorkerPaymentMethodModel> _methods = [];
  int _selectedIdx = 0;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadMethods();
  }

  Future<void> _loadMethods() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(ordersRepositoryProvider).fetchWorkerPaymentMethods();
      if (!mounted) return;
      setState(() {
        _methods = list;
        _selectedIdx = 0;
        _loading = false;
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  Future<void> _copy(String value, String label) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('$label copied')),
    );
  }

  Future<void> _confirmReceived() async {
    final paymentId = widget.pendingPaymentId;
    if (paymentId == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Payment Received?'),
        content: Text(
          'Only tap Confirm after verifying ${CurrencyFormatter.formatPkr(widget.amountPkr)} actually arrived in your real account or cash in hand.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Yes, Received'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(ordersRepositoryProvider).confirmOrderPayment(
            orderId: widget.orderId,
            paymentId: paymentId,
          );
      widget.onConfirmed?.call();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Payment confirmed!')),
      );
      Navigator.of(context).pop(true);
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.toString();
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final selected = _methods.isNotEmpty ? _methods[_selectedIdx.clamp(0, _methods.length - 1)] : null;

    return Scaffold(
      backgroundColor: AppColors.primaryNavy,
      appBar: AppBar(
        backgroundColor: AppColors.primaryNavy,
        foregroundColor: Colors.white,
        title: const Text('Receive Payment'),
        elevation: 0,
      ),
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: Colors.white))
            : _methods.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.qr_code_2, size: 48, color: AppColors.primaryNavy),
                              const SizedBox(height: 12),
                              const Text(
                                'No payment account added yet',
                                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Add your JazzCash, Easypaisa, Raast, or Bank account (with optional QR screenshot) in My Payment Details.',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 13, color: Colors.black54),
                              ),
                              const SizedBox(height: 16),
                              ElevatedButton(
                                onPressed: () => Navigator.of(context).pop(),
                                child: const Text('Go Back'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  )
                : SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_methods.length > 1)
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: List.generate(_methods.length, (i) {
                                final m = _methods[i];
                                final active = i == _selectedIdx;
                                return Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: ChoiceChip(
                                    label: Text(m.method.replaceAll('_', ' ')),
                                    selected: active,
                                    onSelected: (_) => setState(() => _selectedIdx = i),
                                  ),
                                );
                              }),
                            ),
                          ),
                        const SizedBox(height: 14),
                        Container(
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Column(
                            children: [
                              Text(
                                widget.title ?? 'Amount to Receive',
                                style: const TextStyle(fontSize: 13, color: Colors.black54),
                                textAlign: TextAlign.center,
                              ),
                              const SizedBox(height: 4),
                              Text(
                                CurrencyFormatter.formatPkr(widget.amountPkr),
                                style: const TextStyle(
                                  fontSize: 30,
                                  fontWeight: FontWeight.w800,
                                  color: AppColors.primaryNavy,
                                ),
                              ),
                              const SizedBox(height: 4),
                              const Text(
                                '0% Platform Fee · Direct Payment',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF047857),
                                ),
                              ),
                              const SizedBox(height: 16),
                              if (selected?.qrImageUrl != null && selected!.qrImageUrl!.isNotEmpty) ...[
                                GestureDetector(
                                  onTap: () => showDialog<void>(
                                    context: context,
                                    builder: (ctx) => Dialog(
                                      backgroundColor: Colors.white,
                                      child: InteractiveViewer(
                                        child: Padding(
                                          padding: const EdgeInsets.all(16),
                                          child: AuthImage(
                                            url: selected.qrImageUrl!,
                                            fit: BoxFit.contain,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  child: Container(
                                    padding: const EdgeInsets.all(14),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(14),
                                      border: Border.all(color: const Color(0xFFE2E8F0), width: 2),
                                    ),
                                    child: SizedBox(
                                      height: 220,
                                      width: 220,
                                      child: AuthImage(
                                        url: selected.qrImageUrl!,
                                        fit: BoxFit.contain,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                const Text(
                                  'Customer scans this QR with their JazzCash / Easypaisa / Bank app (tap to zoom)',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(fontSize: 11, color: Colors.black54),
                                ),
                              ] else ...[
                                Container(
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF8FAFC),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: const Color(0xFFE2E8F0)),
                                  ),
                                  child: const Column(
                                    children: [
                                      Icon(Icons.account_balance_wallet, size: 40, color: AppColors.primaryNavy),
                                      SizedBox(height: 6),
                                      Text(
                                        'No QR screenshot uploaded for this account. Customer can pay using the account number below.',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(fontSize: 12, color: Colors.black54),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              if (selected != null) ...[
                                Text(
                                  selected.accountTitle,
                                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                                ),
                                if (selected.bankName != null && selected.bankName!.isNotEmpty)
                                  Text(selected.bankName!, style: const TextStyle(fontSize: 13, color: Colors.black54)),
                                const SizedBox(height: 6),
                                SelectableText(
                                  selected.accountNumber,
                                  style: const TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: 0.6,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                OutlinedButton.icon(
                                  onPressed: () => _copy(selected.accountNumber, 'Account number'),
                                  icon: const Icon(Icons.copy, size: 16),
                                  label: const Text('Copy Number / IBAN'),
                                ),
                              ],
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFFFBEB),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: const Color(0xFFFDE68A)),
                                ),
                                child: const Text(
                                  'Scanning or opening a wallet app does NOT auto-confirm payment. Pak-Labour will never ask for your PIN or OTP.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(fontSize: 11, color: Color(0xFF92400E)),
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          LabourErrorBanner(message: _error!),
                        ],
                        if (widget.pendingPaymentId != null) ...[
                          const SizedBox(height: 16),
                          LoadingButton(
                            isLoading: _busy,
                            onPressed: _confirmReceived,
                            label: 'Confirm I Received ${CurrencyFormatter.formatPkr(widget.amountPkr)}',
                          ),
                        ],
                      ],
                    ),
                  ),
      ),
    );
  }
}
