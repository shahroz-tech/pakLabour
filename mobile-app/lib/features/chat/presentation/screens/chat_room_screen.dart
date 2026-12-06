import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/providers.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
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
                              child: Text(
                                (msg['body'] as String?) ?? '',
                                style: TextStyle(color: isMine ? Colors.white : AppColors.textPrimary, fontSize: 15),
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
