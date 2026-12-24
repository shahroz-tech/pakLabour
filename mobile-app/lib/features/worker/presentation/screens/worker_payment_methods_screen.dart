import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/validators.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../storage/data/upload_service.dart';

/// Lets a worker add and edit the receiving accounts (JazzCash, Easypaisa,
/// Raast, bank, cash) that customers use to pay them directly.
class WorkerPaymentMethodsScreen extends ConsumerStatefulWidget {
  const WorkerPaymentMethodsScreen({super.key});

  @override
  ConsumerState<WorkerPaymentMethodsScreen> createState() => _WorkerPaymentMethodsScreenState();
}

class _WorkerPaymentMethodsScreenState extends ConsumerState<WorkerPaymentMethodsScreen> {
  bool _loading = true;
  String? _error;
  List<WorkerPaymentMethodModel> _methods = [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final methods = await ref.read(ordersRepositoryProvider).fetchWorkerPaymentMethods();
      if (mounted) {
        setState(() {
          _methods = methods;
          _loading = false;
        });
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _error = err.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _openEditor({WorkerPaymentMethodModel? existing}) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _PaymentMethodEditorSheet(existing: existing),
    );
    if (saved == true) _load();
  }

  Future<void> _delete(WorkerPaymentMethodModel method) async {
    final ok = await showLabourConfirmDialog(
      context: context,
      title: 'Remove Payment Method',
      explanation: 'Remove "${method.methodLabel}" from your receiving accounts?',
      confirmLabel: 'Remove',
      destructive: true,
    );
    if (!ok) return;
    try {
      await ref.read(ordersRepositoryProvider).deleteWorkerPaymentMethod(method.id);
      _load();
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Payment Details')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _openEditor(),
        icon: const Icon(Icons.add),
        label: const Text('Add Method'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(AppSpacing.md),
                children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: AppColors.warningSoft,
                      borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                    ),
                    child: const Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(Icons.shield_outlined, color: AppColors.warningAmber, size: 20),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Your receiving details are never shown publicly. They are shared only with the customer of an accepted order. Pak-Labour never asks for your wallet PIN, password, or OTP.',
                            style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  if (_error != null) ...[
                    LabourErrorBanner(message: _error!, onRetry: _load),
                    const SizedBox(height: 12),
                  ],
                  if (_methods.isEmpty)
                    const LabourEmptyView(
                      icon: Icons.account_balance_wallet_outlined,
                      title: 'No payment methods yet',
                      subtitle: 'Add JazzCash, Easypaisa, or bank details so customers can pay you directly.',
                    )
                  else
                    ..._methods.map(
                      (m) => Card(
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Icon(Icons.payments_outlined, color: AppColors.primaryNavy),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(m.methodLabel, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                                        Text(m.accountTitle, style: const TextStyle(fontWeight: FontWeight.w600)),
                                        Text(m.accountNumber, style: const TextStyle(color: AppColors.textSecondary)),
                                      ],
                                    ),
                                  ),
                                  if (m.isDefault)
                                    const Tooltip(
                                      message: 'Preferred method',
                                      child: Icon(Icons.check_circle, color: AppColors.successGreen, size: 20),
                                    ),
                                  IconButton(
                                    tooltip: 'Edit',
                                    icon: const Icon(Icons.edit_outlined, color: AppColors.primaryNavy),
                                    onPressed: () => _openEditor(existing: m),
                                  ),
                                  IconButton(
                                    tooltip: 'Remove',
                                    icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
                                    onPressed: () => _delete(m),
                                  ),
                                ],
                              ),
                              if (m.ownershipConfirmed) ...[
                                const SizedBox(height: 6),
                                const Text(
                                  'Self-declared account ownership (unverified by provider)',
                                  style: TextStyle(fontSize: 11, color: AppColors.textSecondary),
                                ),
                              ],
                              if (m.qrImageUrl != null && m.qrImageUrl!.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(8),
                                  child: AuthImage(url: m.qrImageUrl!, height: 90, width: 90),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
    );
  }
}

class _PaymentMethodEditorSheet extends ConsumerStatefulWidget {
  const _PaymentMethodEditorSheet({this.existing});
  final WorkerPaymentMethodModel? existing;

  @override
  ConsumerState<_PaymentMethodEditorSheet> createState() => _PaymentMethodEditorSheetState();
}

class _PaymentMethodEditorSheetState extends ConsumerState<_PaymentMethodEditorSheet> {
  late String _method;
  late final TextEditingController _titleCtrl;
  late final TextEditingController _numberCtrl;
  late final TextEditingController _bankCtrl;
  String? _qrImageUrl;
  bool _ownershipConfirmed = false;
  bool _isDefault = true;
  bool _saving = false;
  String? _error;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    _method = e?.method ?? 'JAZZCASH';
    _titleCtrl = TextEditingController(text: e?.accountTitle ?? '');
    _numberCtrl = TextEditingController(text: e?.accountNumber ?? '');
    _bankCtrl = TextEditingController(text: e?.bankName ?? '');
    _qrImageUrl = e?.qrImageUrl;
    _ownershipConfirmed = e?.ownershipConfirmed ?? false;
    _isDefault = e?.isDefault ?? true;
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _numberCtrl.dispose();
    _bankCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    final number = _numberCtrl.text.trim();
    if (title.length < 2) {
      setState(() => _error = 'Enter the full account holder name.');
      return;
    }
    if (_method == 'JAZZCASH' || _method == 'EASYPAISA') {
      final phoneErr = AppValidators.validatePakistaniPhone(number);
      if (phoneErr != null) {
        setState(() => _error = phoneErr);
        return;
      }
    } else if (number.length < 4) {
      setState(() => _error = 'Enter a valid account or IBAN number.');
      return;
    }
    if (_method == 'BANK_TRANSFER' && _bankCtrl.text.trim().length < 2) {
      setState(() => _error = 'Enter your bank name.');
      return;
    }
    if (!_ownershipConfirmed) {
      setState(() => _error = 'Please confirm that you own and control this receiving account.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final repo = ref.read(ordersRepositoryProvider);
      if (_isEdit) {
        await repo.updateWorkerPaymentMethod(
          id: widget.existing!.id,
          accountTitle: title,
          accountNumber: number,
          bankName: _method == 'BANK_TRANSFER' ? _bankCtrl.text.trim() : null,
          qrImageUrl: _qrImageUrl,
          ownershipConfirmed: _ownershipConfirmed,
          isDefault: _isDefault,
        );
      } else {
        await repo.addWorkerPaymentMethod(
          method: _method,
          accountTitle: title,
          accountNumber: number,
          bankName: _method == 'BANK_TRANSFER' ? _bankCtrl.text.trim() : null,
          qrImageUrl: _qrImageUrl,
          ownershipConfirmed: _ownershipConfirmed,
          isDefault: _isDefault,
        );
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const methods = {
      'JAZZCASH': 'JazzCash',
      'EASYPAISA': 'Easypaisa',
      'RAAST': 'Raast',
      'BANK_TRANSFER': 'Bank Transfer',
      'CASH': 'Cash',
    };
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _isEdit ? 'Edit Payment Method' : 'Add Payment Method',
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _method,
              decoration: const InputDecoration(labelText: 'Payment Provider'),
              items: methods.entries
                  .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                  .toList(),
              onChanged: _isEdit ? null : (v) => setState(() => _method = v ?? 'JAZZCASH'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(labelText: 'Account Holder Name'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _numberCtrl,
              keyboardType: (_method == 'JAZZCASH' || _method == 'EASYPAISA')
                  ? TextInputType.phone
                  : TextInputType.text,
              textCapitalization: _method == 'BANK_TRANSFER'
                  ? TextCapitalization.characters
                  : TextCapitalization.none,
              decoration: InputDecoration(
                labelText: (_method == 'JAZZCASH' || _method == 'EASYPAISA')
                    ? 'Registered Mobile Number (03XXXXXXXXX)'
                    : _method == 'CASH'
                        ? 'Contact / Note (e.g. Cash on site)'
                        : 'Account Number / IBAN / Raast ID',
              ),
            ),
            if (_method == 'BANK_TRANSFER') ...[
              const SizedBox(height: 10),
              TextField(
                controller: _bankCtrl,
                decoration: const InputDecoration(labelText: 'Bank Name'),
              ),
            ],
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFF0F9FF),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFBAE6FD)),
              ),
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Easy 3-Step QR Guide (Optional)',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF0C4A6E)),
                  ),
                  SizedBox(height: 4),
                  Text(
                    '1. Open JazzCash / Easypaisa / Bank app  •  2. Tap "My QR" & screenshot it  •  3. Upload below so customers can scan & pay you directly.',
                    style: TextStyle(fontSize: 11, color: Color(0xFF0369A1)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            ImageUploadField(
              category: StorageCategory.workerPaymentQr,
              label: 'Optional Wallet / Raast QR Image',
              maxFiles: 1,
              onChanged: (files) => _qrImageUrl = files.isNotEmpty ? files.first.url : null,
            ),
            const SizedBox(height: 6),
            CheckboxListTile(
              value: _ownershipConfirmed,
              onChanged: (v) => setState(() => _ownershipConfirmed = v ?? false),
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: const Text(
                'I confirm this receiving account belongs to me (no PIN/OTP required).',
                style: TextStyle(fontSize: 13),
              ),
            ),
            SwitchListTile(
              value: _isDefault,
              onChanged: (v) => setState(() => _isDefault = v),
              title: const Text('Make this my preferred method'),
              contentPadding: EdgeInsets.zero,
            ),
            if (_error != null) ...[
              LabourErrorBanner(message: _error!),
              const SizedBox(height: 8),
            ],
            ElevatedButton(
              onPressed: _saving ? null : _submit,
              child: Text(_saving ? 'Saving...' : (_isEdit ? 'Update Payment Method' : 'Save Payment Method')),
            ),
          ],
        ),
      ),
    );
  }
}
