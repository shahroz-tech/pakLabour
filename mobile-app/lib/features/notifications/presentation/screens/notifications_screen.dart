import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../chat/data/comms_repository.dart';

final notificationsListProvider = FutureProvider.autoDispose((ref) {
  return ref.watch(commsRepositoryProvider).fetchNotifications();
});

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncItems = ref.watch(notificationsListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: asyncItems.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: LabourErrorBanner(
            message: err.toString(),
            onRetry: () => ref.invalidate(notificationsListProvider),
          ),
        ),
        data: (items) => items.isEmpty
            ? const LabourEmptyView(
                title: 'No notifications yet',
                subtitle: 'Order updates, bids, and payment confirmations appear here.',
                icon: Icons.notifications_none,
              )
            : ListView.separated(
                padding: const EdgeInsets.all(AppSpacing.md),
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, idx) {
                  final n = items[idx];
                  final isRead = n['isRead'] == true;
                  return Card(
                    color: isRead ? AppColors.surface : AppColors.accentAmberLight.withValues(alpha: 0.4),
                    child: ListTile(
                      title: Text((n['title'] as String?) ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text((n['body'] as String?) ?? ''),
                      onTap: () async {
                        await ref.read(commsRepositoryProvider).markNotificationRead(n['id'] as String);
                        ref.invalidate(notificationsListProvider);
                      },
                    ),
                  );
                },
              ),
      ),
    );
  }
}
