import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../orders/data/orders_repository.dart';

class MilestoneCheckoutScreen extends ConsumerStatefulWidget {
  const MilestoneCheckoutScreen({
    super.key,
    required this.milestoneId,
    required this.orderTitle,
    required this.milestoneTitle,
    required this.amountPkr,
  });

  final String milestoneId;
  final String orderTitle;
  final String milestoneTitle;
  final double amountPkr;

  @override
  ConsumerState<MilestoneCheckoutScreen> createState() => _MilestoneCheckoutScreenState();
}

class _MilestoneCheckoutScreenState extends ConsumerState<MilestoneCheckoutScreen> {
  String _provider = 'EASYPAISA';
  bool _loading = false;
  String? _error;
  String? _initiatedPaymentId;
  String? _statusMessage;

  Future<void> _proceedCheckout() async {
    setState(() => {_loading = true, _error = null, _statusMessage = null});
    try {
      final result = await ref.read(ordersRepositoryProvider).initiateMilestoneFunding(
            milestoneId: widget.milestoneId,
            provider: _provider,
          );
      final payment = result['payment'] as Map<String, dynamic>;
      final checkout = result['checkout'] as Map<String, dynamic>?;
      setState(() {
        _initiatedPaymentId = payment['id'] as String?;
        _statusMessage =
            'Payment initiated (${payment['status']}). Complete payment on the gateway and tap Verify Payment Status.';
      });
      final urlStr = checkout?['checkoutUrl'] as String?;
      if (urlStr != null) {
        final uri = Uri.tryParse(urlStr);
        if (uri != null && await canLaunchUrl(uri)) {
          await launchUrl(uri, mode: LaunchMode.externalApplication);
        }
      }
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final platformFee = widget.amountPkr * 0.05;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('fund_milestone'))),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.md),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(widget.orderTitle, style: const TextStyle(fontSize: 14, color: AppColors.textSecondary)),
                  const SizedBox(height: 4),
                  Text(widget.milestoneTitle, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const Divider(height: 22),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Milestone Amount'),
                      Text(CurrencyFormatter.formatPkr(widget.amountPkr),
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Expanded(child: Text('Included Platform Fee (5% from worker payout)')),
                      const SizedBox(width: 8),
                      Text(CurrencyFormatter.formatPkr(platformFee)),
                    ],
                  ),
                  const Divider(height: 20),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Total Payable Now', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      Text(CurrencyFormatter.formatPkr(widget.amountPkr),
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.primaryNavy)),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          const Text('Select Payment Method', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          RadioListTile<String>(
            value: 'EASYPAISA',
            groupValue: _provider,
            onChanged: (v) => setState(() => _provider = v ?? 'EASYPAISA'),
            title: Text(l10n.t('easypaisa'), style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: const Text('Pay via Easypaisa Mobile Account'),
            tileColor: AppColors.surface,
          ),
          const SizedBox(height: 8),
          RadioListTile<String>(
            value: 'JAZZCASH',
            groupValue: _provider,
            onChanged: (v) => setState(() => _provider = v ?? 'JAZZCASH'),
            title: Text(l10n.t('jazzcash'), style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: const Text('Pay via JazzCash Mobile Wallet'),
            tileColor: AppColors.surface,
          ),
          const SizedBox(height: 16),
          if (_error != null) ...[
            LabourErrorBanner(message: _error!),
            const SizedBox(height: 12),
          ],
          if (_statusMessage != null) ...[
            Card(
              color: AppColors.warningSoft,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Text(_statusMessage!, style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
            ),
            const SizedBox(height: 12),
          ],
          ElevatedButton(
            onPressed: _loading ? null : _proceedCheckout,
            child: Text(_loading ? 'Connecting to $_provider...' : 'Pay with $_provider'),
          ),
          if (_initiatedPaymentId != null) ...[
            const SizedBox(height: 10),
            const Text(
              'Note: Milestone becomes Funded only after server-side gateway callback verification.',
              style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
              textAlign: TextAlign.center,
            ),
          ],
        ],
      ),
    );
  }
}
