import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';

/// Lets a worker add the receiving accounts (JazzCash, Easypaisa, Raast, bank,
/// cash) that customers use to pay them directly.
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

  Future<void> _addMethod() async {
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _AddPaymentMethodSheet(),
    );
    if (added == true) _load();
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
        onPressed: _addMethod,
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
                      children: [
                        Icon(Icons.shield_outlined, color: AppColors.warningAmber, size: 20),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Only share receiving account details here. Pak-Labour will never ask for your PIN, password or OTP.',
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
                      subtitle: 'Add how you want customers to pay you directly.',
                    )
                  else
                    ..._methods.map(
                      (m) => Card(
                        child: ListTile(
                          leading: const Icon(Icons.payments_outlined, color: AppColors.primaryNavy),
                          title: Text(m.methodLabel, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('${m.accountTitle}\n${m.accountNumber}'),
                          isThreeLine: true,
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (m.isDefault)
                                const Padding(
                                  padding: EdgeInsets.only(right: 6),
                                  child: Icon(Icons.check_circle, color: AppColors.successGreen, size: 20),
                                ),
                              IconButton(
                                icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
                                onPressed: () => _delete(m),
                              ),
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

class _AddPaymentMethodSheet extends ConsumerStatefulWidget {
  const _AddPaymentMethodSheet();

  @override
  ConsumerState<_AddPaymentMethodSheet> createState() => _AddPaymentMethodSheetState();
}

class _AddPaymentMethodSheetState extends ConsumerState<_AddPaymentMethodSheet> {
  String _method = 'JAZZCASH';
  final _titleCtrl = TextEditingController();
  final _numberCtrl = TextEditingController();
  final _bankCtrl = TextEditingController();
  bool _isDefault = true;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _numberCtrl.dispose();
    _bankCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_titleCtrl.text.trim().length < 2 || _numberCtrl.text.trim().length < 4) {
      setState(() => _error = 'Enter the account holder name and the account/mobile number.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(ordersRepositoryProvider).addWorkerPaymentMethod(
            method: _method,
            accountTitle: _titleCtrl.text.trim(),
            accountNumber: _numberCtrl.text.trim(),
            bankName: _method == 'BANK_TRANSFER' ? _bankCtrl.text.trim() : null,
            isDefault: _isDefault,
          );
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
            const Text('Add Payment Method', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _method,
              decoration: const InputDecoration(labelText: 'Method'),
              items: methods.entries
                  .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                  .toList(),
              onChanged: (v) => setState(() => _method = v ?? 'JAZZCASH'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(labelText: 'Account Holder Name'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _numberCtrl,
              keyboardType: _method == 'CASH' ? TextInputType.text : TextInputType.number,
              decoration: InputDecoration(
                labelText: _method == 'CASH'
                    ? 'Contact / Note (e.g. Cash on site)'
                    : 'Account or Mobile Number',
              ),
            ),
            if (_method == 'BANK_TRANSFER') ...[
              const SizedBox(height: 10),
              TextField(
                controller: _bankCtrl,
                decoration: const InputDecoration(labelText: 'Bank Name'),
              ),
            ],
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
              child: Text(_saving ? 'Saving...' : 'Save Payment Method'),
            ),
          ],
        ),
      ),
    );
  }
}
