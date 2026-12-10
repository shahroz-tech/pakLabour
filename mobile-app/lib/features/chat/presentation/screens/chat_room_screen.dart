import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/providers.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../storage/data/upload_service.dart';
import '../../data/comms_repository.dart';

class ChatRoomScreen extends ConsumerStatefulWidget {
  const ChatRoomScreen({super.key, required this.conversationId, this.title});
  final String conversationId;
  final String? title;

  @override
  ConsumerState<ChatRoomScreen> createState() => _ChatRoomScreenState();
}

class _ChatRoomScreenState extends ConsumerState<ChatRoomScreen> {
  final _msgCtrl = TextEditingController();
  io.Socket? _socket;
  List<Map<String, dynamic>> _messages = [];
  bool _loading = true;
  bool _uploadingAttachment = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _initChat();
  }

  Future<void> _initChat() async {
    try {
      final history = await ref.read(commsRepositoryProvider).fetchMessages(widget.conversationId);
      if (mounted) setState(() => {_messages = history, _loading = false});

      final token = await ref.read(secureStorageProvider).getAccessToken();
      if (token != null) {
        _socket = io.io(
          '${ApiEndpoints.socketUrl}/chat',
          io.OptionBuilder()
              .setTransports(['websocket'])
              .setAuth({'token': token})
              .disableAutoConnect()
              .build(),
        );
        _socket!.connect();
        _socket!.onConnect((_) {
          _socket!.emit('join_conversation', widget.conversationId);
        });
        _socket!.on('chat:message', (data) {
          if (mounted && data is Map<String, dynamic>) {
            setState(() => _messages.add(data));
          }
        });
      }
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _loading = false});
    }
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty) return;
    _msgCtrl.clear();
    try {
      final saved = await ref.read(commsRepositoryProvider).sendMessage(widget.conversationId, text);
      _socket?.emit('send_message', {'conversationId': widget.conversationId, 'body': text});
      if (mounted && !_messages.any((m) => m['id'] == saved['id'])) {
        setState(() => _messages.add(saved));
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    }
  }

  Future<void> _sendImage() async {
    final file = await pickImageFile(context);
    if (file == null || !mounted) return;
    setState(() => _uploadingAttachment = true);
    try {
      final compressed = await compressImage(file);
      final stored = await ref.read(uploadServiceProvider).uploadImage(
            file: compressed,
            category: StorageCategory.chatAttachment,
            entityType: 'conversation',
            entityId: widget.conversationId,
          );
      final text = _msgCtrl.text.trim();
      _msgCtrl.clear();
      final saved = await ref.read(commsRepositoryProvider).sendMessage(
            widget.conversationId,
            text.isEmpty ? 'Photo' : text,
            imageUrl: stored.url,
          );
      _socket?.emit('send_message', {'conversationId': widget.conversationId, 'body': saved['body']});
      if (mounted && !_messages.any((m) => m['id'] == saved['id'])) {
        setState(() => _messages.add(saved));
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    } finally {
      if (mounted) setState(() => _uploadingAttachment = false);
    }
  }

  String _formatTime(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '';
    final hour = dt.hour.toString().padLeft(2, '0');
    final minute = dt.minute.toString().padLeft(2, '0');
    return '$hour:$minute';
  }

  @override
  void dispose() {
    _socket?.dispose();
    _msgCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final myUserId = ref.watch(authControllerProvider).user?.id;

    return Scaffold(
      appBar: AppBar(title: Text(widget.title ?? 'Messages')),
      body: Column(
        children: [
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Padding(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        child: LabourErrorBanner(message: _error!, onRetry: _initChat),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        itemCount: _messages.length,
                        itemBuilder: (_, idx) {
                          final msg = _messages[idx];
                          final senderId = msg['senderId'] ?? (msg['sender'] as Map<String, dynamic>?)?['id'];
                          final isMine = senderId == myUserId;
                          return Align(
                            alignment: isMine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                            child: Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              constraints: const BoxConstraints(maxWidth: 280),
                              decoration: BoxDecoration(
                                color: isMine ? AppColors.primaryNavy : AppColors.surface,
                                borderRadius: BorderRadius.circular(12),
                                border: isMine ? null : Border.all(color: AppColors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if ((msg['imageUrl'] as String?)?.isNotEmpty ?? false) ...[
                                    ClipRRect(
                                      borderRadius: BorderRadius.circular(8),
                                      child: AuthImage(
                                        url: msg['imageUrl'] as String,
                                        height: 180,
                                        width: 220,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                  ],
                                  if (!isMine &&
                                      (((msg['sender'] as Map<String, dynamic>?)?['fullName'] as String?)?.isNotEmpty ??
                                          false))
                                    Text(
                                      (msg['sender'] as Map<String, dynamic>)['fullName'] as String,
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                  Text(
                                    (msg['body'] as String?) ?? '',
                                    style: TextStyle(color: isMine ? Colors.white : AppColors.textPrimary, fontSize: 15),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    _formatTime(msg['createdAt'] as String?),
                                    style: TextStyle(
                                      color: isMine ? Colors.white70 : AppColors.textSecondary,
                                      fontSize: 11,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            child: Container(
              padding: const EdgeInsets.all(10),
              color: AppColors.surface,
              child: Row(
                children: [
                  IconButton(
                    onPressed: _uploadingAttachment ? null : _sendImage,
                    icon: _uploadingAttachment
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.attach_file),
                    tooltip: 'Attach photo',
                  ),
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      decoration: const InputDecoration(hintText: 'Write a message...'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _send,
                    icon: const Icon(Icons.send),
                    tooltip: 'Send message',
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
