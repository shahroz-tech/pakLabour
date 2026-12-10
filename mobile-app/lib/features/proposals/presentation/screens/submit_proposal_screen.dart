import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/utils/validators.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../storage/data/upload_service.dart';

class _MilestoneDraftRow {
  final titleCtrl = TextEditingController();
  final descCtrl = TextEditingController();
  final amountCtrl = TextEditingController();

  void dispose() {
    titleCtrl.dispose();
    descCtrl.dispose();
    amountCtrl.dispose();
  }
}

class SubmitProposalScreen extends ConsumerStatefulWidget {
  const SubmitProposalScreen({super.key, required this.jobId, this.job});

  final String jobId;
  final JobPosting? job;

  @override
  ConsumerState<SubmitProposalScreen> createState() => _SubmitProposalScreenState();
}

class _SubmitProposalScreenState extends ConsumerState<SubmitProposalScreen> {
  final _amountCtrl = TextEditingController();
  final _daysCtrl = TextEditingController(text: '10');
  final _messageCtrl = TextEditingController();
  final List<_MilestoneDraftRow> _milestones = [_MilestoneDraftRow()];
  final List<StoredFile> _attachments = [];
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.job != null) {
      _amountCtrl.text = widget.job!.budgetPkr.toStringAsFixed(0);
      _milestones.first.titleCtrl.text = 'Complete Project Work';
      _milestones.first.descCtrl.text = 'Full work according to job instructions';
      _milestones.first.amountCtrl.text = widget.job!.budgetPkr.toStringAsFixed(0);
    }
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _daysCtrl.dispose();
    _messageCtrl.dispose();
    for (final m in _milestones) {
      m.dispose();
    }
    super.dispose();
  }

  double get _milestoneSum => _milestones.fold<double>(
        0,
        (acc, row) => acc + (double.tryParse(row.amountCtrl.text.trim()) ?? 0),
      );

  Future<void> _submit() async {
    final total = double.tryParse(_amountCtrl.text.trim()) ?? 0;
    final days = int.tryParse(_daysCtrl.text.trim()) ?? 0;
    if (total <= 0 || days <= 0) {
      setState(() => _error = 'Please enter a valid price in PKR and number of days.');
      return;
    }

    final amounts = _milestones.map((m) => double.tryParse(m.amountCtrl.text.trim()) ?? 0).toList();
    if (!AppValidators.validateMilestoneAmountsMatch(totalAmount: total, milestoneAmounts: amounts)) {
      setState(() => _error =
          'Your milestone amounts (${CurrencyFormatter.formatPkr(_milestoneSum)}) must add up to your total price (${CurrencyFormatter.formatPkr(total)}).');
      return;
    }

    final confirmed = await showLabourConfirmDialog(
      context: context,
      title: 'Send Your Price?',
      explanation:
          'You are offering to complete this job for ${CurrencyFormatter.formatPkr(total)} in $days days across ${_milestones.length} milestone(s).',
      confirmLabel: 'Send Price',
    );
    if (!confirmed) return;

    setState(() => {_submitting = true, _error = null});
    try {
      await ref.read(ordersRepositoryProvider).submitProposal(
            jobId: widget.jobId,
            proposedAmountPkr: total,
            estimatedDurationDays: days,
            message: _messageCtrl.text.trim(),
            milestones: _milestones
                .map((m) => ProposalMilestoneItem(
                      title: m.titleCtrl.text.trim(),
                      description: m.descCtrl.text.trim(),
                      amountPkr: double.tryParse(m.amountCtrl.text.trim()) ?? 0,
                    ))
                .toList(),
            attachmentUrls: _attachments.map((f) => f.url).toList(),
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Your price and milestone plan were sent to the customer.')),
      );
      context.pop();
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _submitting = false});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final totalPrice = double.tryParse(_amountCtrl.text.trim()) ?? 0;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('send_your_price'))),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.md),
        children: [
          if (widget.job != null) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(widget.job!.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text('Customer Budget: ${CurrencyFormatter.formatPkr(widget.job!.budgetPkr)}'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
          ],
          if (_error != null) ...[
            LabourErrorBanner(message: _error!),
            const SizedBox(height: 12),
          ],
          TextField(
            controller: _amountCtrl,
            keyboardType: TextInputType.number,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(labelText: 'Your Total Price (PKR)'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _daysCtrl,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'Days Needed to Finish'),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _messageCtrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Short Message to Customer',
              hintText: 'Example: I have 8 years experience in this work and can start tomorrow.',
            ),
          ),
          const SizedBox(height: 20),
          ImageUploadField(
            category: StorageCategory.workerPortfolio,
            label: 'Work Photos (optional)',
            maxFiles: 3,
            onChanged: (files) {
              _attachments
                ..clear()
                ..addAll(files);
            },
          ),
          const SizedBox(height: 20),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Milestone Plan (Payments in Steps)',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              TextButton.icon(
                onPressed: () => setState(() => _milestones.add(_MilestoneDraftRow())),
                icon: const Icon(Icons.add),
                label: const Text('Add Step'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ..._milestones.asMap().entries.map((entry) {
            final idx = entry.key;
            final row = entry.value;
            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('Step ${idx + 1}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          if (_milestones.length > 1)
                            IconButton(
                              icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
                              onPressed: () => setState(() => _milestones.removeAt(idx).dispose()),
                            ),
                        ],
                      ),
                      TextField(
                        controller: row.titleCtrl,
                        decoration: const InputDecoration(labelText: 'Step Title (e.g. Foundation Work)'),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: row.descCtrl,
                        decoration: const InputDecoration(labelText: 'What work will be done'),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: row.amountCtrl,
                        keyboardType: TextInputType.number,
                        onChanged: (_) => setState(() {}),
                        decoration: const InputDecoration(labelText: 'Step Amount (PKR)'),
                      ),
                    ],
                  ),
                ),
              ),
            );
          }),
          Card(
            color: (_milestoneSum - totalPrice).abs() < 0.01 ? AppColors.successSoft : AppColors.warningSoft,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Text(
                'Milestone Total: ${CurrencyFormatter.formatPkr(_milestoneSum)} / Proposed Total: ${CurrencyFormatter.formatPkr(totalPrice)}',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ),
          const SizedBox(height: 18),
          ElevatedButton(
            onPressed: _submitting ? null : _submit,
            child: Text(_submitting ? 'Sending...' : l10n.t('send_your_price')),
          ),
        ],
      ),
    );
  }
}
