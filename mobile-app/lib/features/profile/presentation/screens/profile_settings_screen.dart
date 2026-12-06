import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/network/providers.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../chat/data/comms_repository.dart';

class ProfileSettingsScreen extends ConsumerWidget {
  const ProfileSettingsScreen({super.key});

  Future<void> _openSupportDialog(BuildContext context, WidgetRef ref) async {
    final subjectCtrl = TextEditingController();
    final msgCtrl = TextEditingController();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Help & Support'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: subjectCtrl, decoration: const InputDecoration(labelText: 'Subject')),
            const SizedBox(height: 10),
            TextField(controller: msgCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'How can we help?')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(minimumSize: const Size(100, 44)),
            onPressed: () async {
              if (subjectCtrl.text.trim().length < 3 || msgCtrl.text.trim().length < 5) return;
              await ref.read(commsRepositoryProvider).createSupportTicket(
                    category: 'GENERAL',
                    subject: subjectCtrl.text.trim(),
                    message: msgCtrl.text.trim(),
                  );
              if (ctx.mounted) {
                Navigator.of(ctx).pop();
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Support ticket submitted. Our team will respond soon.')),
                );
              }
            },
            child: const Text('Send'),
          ),
        ],
      ),
    );
    subjectCtrl.dispose();
    msgCtrl.dispose();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final locale = ref.watch(localeProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('profile'))),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.md),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(user?.fullName ?? '', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text(user?.phone ?? user?.email ?? '', style: const TextStyle(color: AppColors.textSecondary)),
                  Text('${user?.city ?? 'Pakistan'} · Active Mode: ${user?.activeRole ?? 'CUSTOMER'}'),
                  if (user?.isWorkerMode == true && user?.workerVerificationStatus != null) ...[
                    const SizedBox(height: 8),
                    LabourStatusBadge(status: user!.workerVerificationStatus!),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),

          // Switch Role (Customer <-> Worker without duplicate account)
          Card(
            child: ListTile(
              leading: const Icon(Icons.swap_horiz, color: AppColors.primaryNavy),
              title: Text(
                user?.isWorkerMode == true ? l10n.t('switch_to_customer') : l10n.t('switch_to_worker'),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              subtitle: const Text('Use the same account to hire workers or offer your construction services.'),
              onTap: () async {
                await ref.read(authControllerProvider.notifier).switchRole();
                if (!context.mounted) return;
                final updated = ref.read(authControllerProvider).user!;
                context.go(updated.isWorkerMode ? '/worker/home' : '/customer/home');
              },
            ),
          ),
          const SizedBox(height: 10),

          // Language Selector (English / Urdu RTL)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(l10n.t('language'), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  SegmentedButton<String>(
                    segments: [
                      ButtonSegment(value: 'en', label: Text(l10n.t('english'))),
                      ButtonSegment(value: 'ur', label: Text(l10n.t('urdu'))),
                    ],
                    selected: {locale.languageCode},
                    onSelectionChanged: (sel) async {
                      final code = sel.first;
                      ref.read(localeProvider.notifier).state = Locale(code);
                      await ref.read(secureStorageProvider).saveLanguage(code);
                      try {
                        await ref.read(authRepositoryProvider).updateProfile(preferredLanguage: code);
                      } catch (_) {}
                    },
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),

          Card(
            child: ListTile(
              leading: const Icon(Icons.support_agent_outlined),
              title: const Text('Help & Support'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _openSupportDialog(context, ref),
            ),
          ),
          const SizedBox(height: 10),

          Card(
            child: ListTile(
              leading: const Icon(Icons.logout, color: AppColors.errorRed),
              title: Text(l10n.t('logout'), style: const TextStyle(color: AppColors.errorRed, fontWeight: FontWeight.w700)),
              onTap: () async {
                final ok = await showLabourConfirmDialog(
                  context: context,
                  title: l10n.t('logout'),
                  explanation: 'Are you sure you want to log out of Pak-Labour?',
                  confirmLabel: l10n.t('logout'),
                  destructive: true,
                );
                if (!ok || !context.mounted) return;
                await ref.read(authControllerProvider.notifier).logout();
                if (context.mounted) context.go('/onboarding');
              },
            ),
          ),
        ],
      ),
    );
  }
}
