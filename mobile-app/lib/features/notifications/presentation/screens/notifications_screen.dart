import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../chat/data/comms_repository.dart';

final notificationsListProvider = FutureProvider.autoDispose((ref) {
  return ref.watch(commsRepositoryProvider).fetchNotifications();
});

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  Future<void> _openNotification(
    BuildContext context,
    WidgetRef ref,
    Map<String, dynamic> notification,
  ) async {
    await ref.read(commsRepositoryProvider).markNotificationRead(notification['id'] as String);
    ref.invalidate(notificationsListProvider);
    if (!context.mounted) return;

    final metadata = (notification['metadata'] as Map<String, dynamic>?) ?? const {};
    final deepLink = metadata['deepLink'] as String?;
    if (deepLink == null || deepLink.isEmpty) return;

    final isWorker = ref.read(authControllerProvider).user?.isWorkerMode ?? false;
    if (deepLink.startsWith('/orders/')) {
      context.push(deepLink);
    } else if (deepLink.startsWith('/chat/')) {
      context.push(deepLink);
    } else if (deepLink.startsWith('/jobs/')) {
      final jobId = deepLink.substring('/jobs/'.length);
      if (isWorker) {
        context.go('/worker/find-jobs');
      } else {
        context.push('/customer/jobs/$jobId/proposals');
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncItems = ref.watch(notificationsListProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          TextButton(
            onPressed: () async {
              await ref.read(commsRepositoryProvider).markAllNotificationsRead();
              ref.invalidate(notificationsListProvider);
            },
            child: const Text('Mark all read'),
          ),
        ],
      ),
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
            : RefreshIndicator(
                onRefresh: () => ref.refresh(notificationsListProvider.future),
                child: ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (_, idx) {
                    final n = items[idx];
                    final isRead = n['isRead'] == true;
                    final createdAt = n['createdAt'] != null
                        ? DateTime.tryParse(n['createdAt'].toString())
                        : null;
                    return Card(
                      color: isRead ? AppColors.surface : AppColors.accentAmberLight.withValues(alpha: 0.4),
                      child: ListTile(
                        leading: Icon(
                          isRead ? Icons.notifications_none : Icons.notifications_active,
                          color: isRead ? AppColors.textSecondary : AppColors.accentAmber,
                        ),
                        title: Text(
                          (n['title'] as String?) ?? '',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text((n['body'] as String?) ?? ''),
                            if (createdAt != null) ...[
                              const SizedBox(height: 4),
                              Text(
                                _relativeTime(createdAt),
                                style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                              ),
                            ],
                          ],
                        ),
                        onTap: () => _openNotification(context, ref, n),
                      ),
                    );
                  },
                ),
              ),
      ),
    );
  }

  String _relativeTime(DateTime time) {
    final diff = DateTime.now().difference(time);
    if (diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
    if (diff.inHours < 24) return '${diff.inHours} h ago';
    return '${diff.inDays} d ago';
  }
}
