import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/network/dio_client.dart';
import '../../../../core/network/providers.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../chat/data/comms_repository.dart';
import '../../../storage/data/upload_service.dart';

final notificationPrefsProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) {
  return ref.watch(commsRepositoryProvider).fetchNotificationPreferences();
});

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

  Future<void> _changeAvatar(BuildContext context, WidgetRef ref) async {
    final file = await pickImageFile(context);
    if (file == null || !context.mounted) return;

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );
    try {
      final user = ref.read(authControllerProvider).user;
      final compressed = await compressImage(file);
      final stored = await ref.read(uploadServiceProvider).uploadImage(
            file: compressed,
            category: (user?.isWorkerMode ?? false)
                ? StorageCategory.workerProfile
                : StorageCategory.customerProfile,
          );
      await ref.read(authControllerProvider.notifier).setAvatar(stored.url);
      if (context.mounted) Navigator.of(context).pop();
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Profile photo updated.')),
        );
      }
    } catch (err) {
      if (context.mounted) Navigator.of(context).pop();
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(DioClient.mapError(err).message)),
        );
      }
    }
  }

  Future<void> _confirmDeleteAccount(BuildContext context, WidgetRef ref) async {
    final firstOk = await showLabourConfirmDialog(
      context: context,
      title: 'Delete Account',
      explanation:
          'This deactivates your Pak-Labour account, revokes active sessions, and clears local chat caches from this device. Active disputes or orders remain recorded for audit purposes.',
      confirmLabel: 'Continue',
      destructive: true,
    );
    if (!firstOk || !context.mounted) return;

    final secondOk = await showLabourConfirmDialog(
      context: context,
      title: 'Confirm Permanent Deletion',
      explanation: 'Are you sure you want to permanently delete your account? This cannot be undone.',
      confirmLabel: 'Delete Account',
      destructive: true,
    );
    if (!secondOk || !context.mounted) return;

    try {
      await ref.read(authControllerProvider.notifier).deleteAccount();
      if (context.mounted) context.go('/onboarding');
    } catch (err) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(DioClient.mapError(err).message)),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final locale = ref.watch(localeProvider);
    final avatar = user?.avatarUrl;
    final prefsAsync = ref.watch(notificationPrefsProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('profile'))),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.md),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  GestureDetector(
                    onTap: () => _changeAvatar(context, ref),
                    child: Stack(
                      children: [
                        ClipOval(
                          child: SizedBox(
                            width: 60,
                            height: 60,
                            child: (avatar != null && avatar.isNotEmpty)
                                ? AuthImage(url: avatar, width: 60, height: 60)
                                : Container(
                                    color: AppColors.primaryNavy,
                                    child: const Icon(Icons.person, color: Colors.white, size: 32),
                                  ),
                          ),
                        ),
                        Positioned(
                          bottom: 0,
                          right: 0,
                          child: Container(
                            padding: const EdgeInsets.all(3),
                            decoration: const BoxDecoration(color: AppColors.primaryNavy, shape: BoxShape.circle),
                            child: const Icon(Icons.camera_alt, size: 12, color: Colors.white),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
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

          // Notification & Lock-screen Privacy Preferences
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Notifications & Privacy', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  prefsAsync.when(
                    loading: () => const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: LinearProgressIndicator(),
                    ),
                    error: (_, __) => const Text(
                      'Unable to load notification preferences.',
                      style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                    data: (prefs) {
                      final pushEnabled = prefs['pushEnabled'] != false;
                      final previewEnabled = prefs['messagePreviewOnLockScreen'] == true;
                      return Column(
                        children: [
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('Push Notifications'),
                            subtitle: const Text('Receive alerts for messages, jobs, milestones, and payments.'),
                            value: pushEnabled,
                            onChanged: (v) async {
                              await ref
                                  .read(commsRepositoryProvider)
                                  .updateNotificationPreferences(pushEnabled: v);
                              ref.invalidate(notificationPrefsProvider);
                            },
                          ),
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            title: const Text('Message Previews on Lock Screen'),
                            subtitle: const Text('Disabled by default to protect private chat messages.'),
                            value: previewEnabled,
                            onChanged: pushEnabled
                                ? (v) async {
                                    await ref
                                        .read(commsRepositoryProvider)
                                        .updateNotificationPreferences(messagePreviewOnLockScreen: v);
                                    ref.invalidate(notificationPrefsProvider);
                                  }
                                : null,
                          ),
                        ],
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),

          if (user?.isWorkerMode == true) ...[
            Card(
              child: ListTile(
                leading: const Icon(Icons.chat_bubble_outline, color: AppColors.primaryNavy),
                title: const Text('Messages', style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('View conversations with customers.'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/messages'),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                leading: const Icon(Icons.notifications_active_outlined, color: AppColors.primaryNavy),
                title: const Text('Job Alerts & Radius', style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Choose how far nearby job alerts should reach.'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/worker/alerts'),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                leading: const Icon(Icons.payments_outlined, color: AppColors.primaryNavy),
                title: const Text('My Payment Details', style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('How customers pay you directly (JazzCash, Easypaisa, bank).'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/worker/payment-methods'),
              ),
            ),
            const SizedBox(height: 10),
          ],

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
          const SizedBox(height: 10),

          Card(
            child: ListTile(
              leading: const Icon(Icons.delete_forever_outlined, color: AppColors.errorRed),
              title: const Text(
                'Delete Account',
                style: TextStyle(color: AppColors.errorRed, fontWeight: FontWeight.w700),
              ),
              subtitle: const Text('Permanently deactivate your account and clear local data.'),
              onTap: () => _confirmDeleteAccount(context, ref),
            ),
          ),
        ],
      ),
    );
  }
}
