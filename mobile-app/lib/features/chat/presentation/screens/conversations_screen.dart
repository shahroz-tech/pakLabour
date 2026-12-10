import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../data/comms_repository.dart';

final conversationsProvider = FutureProvider.autoDispose((ref) {
  return ref.watch(commsRepositoryProvider).fetchConversations();
});

class ConversationsScreen extends ConsumerWidget {
  const ConversationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final asyncConvs = ref.watch(conversationsProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('messages'))),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(conversationsProvider.future),
        child: asyncConvs.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(conversationsProvider),
            ),
          ),
          data: (list) => list.isEmpty
              ? const LabourEmptyView(
                  title: 'No messages yet',
                  subtitle: 'Messages with workers and customers appear here.',
                  icon: Icons.chat_bubble_outline,
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (_, idx) {
                    final conv = list[idx];
                    final title = (conv['title'] as String?) ?? 'Chat';
                    final imageUrl = conv['imageUrl'] as String?;
                    final unread = (conv['unreadCount'] as num?)?.toInt() ?? 0;
                    final lastMsg = conv['lastMessage'] as Map<String, dynamic>?;
                    final preview = lastMsg == null
                        ? 'Tap to open chat'
                        : ((lastMsg['body'] as String?)?.isNotEmpty ?? false
                            ? lastMsg['body'] as String
                            : (lastMsg['imageUrl'] != null ? 'Photo' : 'Tap to open chat'));
                    return Card(
                      child: ListTile(
                        leading: CircleAvatar(
                          backgroundColor: AppColors.accentAmberLight,
                          backgroundImage: (imageUrl != null && imageUrl.isNotEmpty) ? NetworkImage(imageUrl) : null,
                          child: (imageUrl != null && imageUrl.isNotEmpty)
                              ? null
                              : Text(
                                  title.isNotEmpty ? title[0].toUpperCase() : 'C',
                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                ),
                        ),
                        title: Text(title,
                            style: const TextStyle(fontWeight: FontWeight.w700),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis),
                        subtitle: Text(preview, maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: unread > 0
                            ? Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: AppColors.accentAmber,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  unread > 99 ? '99+' : '$unread',
                                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12),
                                ),
                              )
                            : const Icon(Icons.chevron_right),
                        onTap: () => context.push('/chat/${conv['id']}', extra: title),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
