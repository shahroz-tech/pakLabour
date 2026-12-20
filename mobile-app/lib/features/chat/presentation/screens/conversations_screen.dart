import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../data/chat_local_store.dart';
import '../../data/comms_repository.dart';

class ConversationsScreen extends ConsumerStatefulWidget {
  const ConversationsScreen({super.key});

  @override
  ConsumerState<ConversationsScreen> createState() => _ConversationsScreenState();
}

class _ConversationsScreenState extends ConsumerState<ConversationsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  bool _offline = false;
  bool _navigating = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final userId = ref.read(authControllerProvider).user?.id;
    if (userId != null) {
      final cached = await ref.read(chatLocalStoreProvider).getConversations(userId);
      if (cached.isNotEmpty && mounted) {
        setState(() {
          _items = cached;
          _loading = false;
        });
      }
    }

    try {
      final remote = await ref.read(commsRepositoryProvider).fetchConversations();
      if (userId != null) {
        await ref.read(chatLocalStoreProvider).saveConversations(userId, remote);
      }
      if (mounted) {
        setState(() {
          _items = remote;
          _loading = false;
          _offline = false;
          _error = null;
        });
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _loading = false;
          _offline = _items.isNotEmpty;
          _error = _items.isEmpty ? err.toString() : null;
        });
      }
    }
  }

  String _previewFor(Map<String, dynamic>? lastMsg) {
    if (lastMsg == null) return 'Tap to open chat';
    final type = lastMsg['messageType'] as String?;
    if (type == 'VOICE' || (lastMsg['audioUrl'] as String?)?.isNotEmpty == true) {
      return 'Voice message';
    }
    final body = lastMsg['body'] as String?;
    if (body != null && body.isNotEmpty) return body;
    if (lastMsg['imageUrl'] != null) return 'Photo';
    return 'Tap to open chat';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('messages'))),
      body: Column(
        children: [
          if (_offline)
            Container(
              width: double.infinity,
              color: AppColors.warningSoft,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: const Text(
                'Showing saved conversations offline. Pull to refresh when connected.',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Padding(
                          padding: const EdgeInsets.all(AppSpacing.md),
                          child: LabourErrorBanner(message: _error!, onRetry: _load),
                        )
                      : _items.isEmpty
                          ? ListView(
                              children: const [
                                SizedBox(height: 80),
                                LabourEmptyView(
                                  title: 'No messages yet',
                                  subtitle: 'Messages with workers and customers appear here.',
                                  icon: Icons.chat_bubble_outline,
                                ),
                              ],
                            )
                          : ListView.separated(
                              padding: const EdgeInsets.all(AppSpacing.md),
                              itemCount: _items.length,
                              separatorBuilder: (_, __) => const SizedBox(height: 8),
                              itemBuilder: (_, idx) {
                                final conv = _items[idx];
                                final title = (conv['title'] as String?) ?? 'Chat';
                                final imageUrl = conv['imageUrl'] as String?;
                                final unread = (conv['unreadCount'] as num?)?.toInt() ?? 0;
                                final lastMsg = conv['lastMessage'] as Map<String, dynamic>?;
                                final preview = _previewFor(lastMsg);

                                return Card(
                                  child: ListTile(
                                    leading: ClipOval(
                                      child: SizedBox(
                                        width: 44,
                                        height: 44,
                                        child: (imageUrl != null && imageUrl.isNotEmpty)
                                            ? AuthImage(url: imageUrl, width: 44, height: 44)
                                            : CircleAvatar(
                                                backgroundColor: AppColors.accentAmberLight,
                                                child: Text(
                                                  title.isNotEmpty ? title[0].toUpperCase() : 'C',
                                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                                ),
                                              ),
                                      ),
                                    ),
                                    title: Text(
                                      title,
                                      style: const TextStyle(fontWeight: FontWeight.w700),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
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
                                              style: const TextStyle(
                                                color: Colors.white,
                                                fontWeight: FontWeight.w700,
                                                fontSize: 12,
                                              ),
                                            ),
                                          )
                                        : const Icon(Icons.chevron_right),
                                    onTap: () async {
                                      if (_navigating) return;
                                      _navigating = true;
                                      try {
                                        await context.push('/chat/${conv['id']}', extra: title);
                                        if (mounted) await _load();
                                      } finally {
                                        _navigating = false;
                                      }
                                    },
                                  ),
                                );
                              },
                            ),
            ),
          ),
        ],
      ),
    );
  }
}
