import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/pakistani_cities.dart';
import '../../../../core/utils/validators.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../auth_controller.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _areaCtrl = TextEditingController();

  String _accountType = 'CUSTOMER';
  String _selectedCity = 'Lahore';

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _passwordCtrl.dispose();
    _areaCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final lang = ref.read(localeProvider).languageCode;
    final ok = await ref.read(authControllerProvider.notifier).register(
          fullName: _nameCtrl.text.trim(),
          email: _emailCtrl.text.trim(),
          phone: _phoneCtrl.text.trim(),
          password: _passwordCtrl.text,
          accountType: _accountType,
          city: _selectedCity,
          area: _areaCtrl.text.trim(),
          preferredLanguage: lang,
        );
    if (!mounted || !ok) return;
    context.go(_accountType == 'WORKER' ? '/worker/home' : '/customer/home');
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final authState = ref.watch(authControllerProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('create_account'))),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Center(child: PakLabourLogo(size: 88)),
                const SizedBox(height: 14),
                const Text(
                  'Choose what you want to do on Pak-Labour:',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 10),
                _RoleChoiceCard(
                  selected: _accountType == 'CUSTOMER',
                  icon: Icons.home_work_outlined,
                  title: l10n.t('need_work'),
                  subtitle: 'Post jobs, compare worker prices, and pay safely by milestones.',
                  onTap: () => setState(() => _accountType = 'CUSTOMER'),
                ),
                const SizedBox(height: 10),
                _RoleChoiceCard(
                  selected: _accountType == 'WORKER',
                  icon: Icons.handyman_outlined,
                  title: l10n.t('provide_work'),
                  subtitle: 'Find nearby construction work, send your price, and withdraw earnings.',
                  onTap: () => setState(() => _accountType = 'WORKER'),
                ),
                const SizedBox(height: 20),
                if (authState.errorMessage != null) ...[
                  LabourErrorBanner(message: authState.errorMessage!),
                  const SizedBox(height: 16),
                ],
                TextFormField(
                  controller: _nameCtrl,
                  decoration: InputDecoration(labelText: l10n.t('full_name')),
                  validator: (v) => AppValidators.validateRequired(v, 'your full name'),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(labelText: l10n.t('phone')),
                  validator: AppValidators.validatePakistaniPhone,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: InputDecoration(labelText: l10n.t('email')),
                  validator: AppValidators.validateEmail,
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<String>(
                  initialValue: _selectedCity,
                  decoration: InputDecoration(labelText: l10n.t('city')),
                  items: PakistaniCities.majorCities
                      .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                      .toList(),
                  onChanged: (v) => setState(() => _selectedCity = v ?? 'Lahore'),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _areaCtrl,
                  decoration: InputDecoration(labelText: l10n.t('area')),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _passwordCtrl,
                  obscureText: true,
                  decoration: InputDecoration(labelText: l10n.t('password')),
                  validator: AppValidators.validatePassword,
                ),
                const SizedBox(height: 22),
                ElevatedButton(
                  onPressed: authState.isLoading ? null : _submit,
                  child: Text(authState.isLoading ? 'Creating account...' : l10n.t('create_account')),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _RoleChoiceCard extends StatelessWidget {
  const _RoleChoiceCard({
    required this.selected,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final bool selected;
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? AppColors.accentAmberLight : AppColors.surface,
          borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
          border: Border.all(
            color: selected ? AppColors.accentAmber : AppColors.border,
            width: selected ? 2 : 1,
          ),
        ),
        child: Row(
          children: [
            Icon(icon, size: 30, color: AppColors.primaryNavy),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 2),
                  Text(subtitle, style: const TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                ],
              ),
            ),
            Icon(
              selected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
              color: selected ? AppColors.primaryNavy : AppColors.textSecondary,
            ),
          ],
        ),
      ),
    );
  }
}
