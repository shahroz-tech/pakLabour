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
                    final job = (conv['job'] as Map<String, dynamic>?) ?? {};
                    final msgs = (conv['messages'] as List<dynamic>?) ?? [];
                    final lastMsg = msgs.isNotEmpty ? (msgs.first as Map<String, dynamic>)['body'] as String? : null;
                    return Card(
                      child: ListTile(
                        title: Text((job['title'] as String?) ?? 'Project Chat',
                            style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(lastMsg ?? 'Tap to open chat', maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => context.push('/chat/${conv['id']}', extra: job['title'] as String?),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
