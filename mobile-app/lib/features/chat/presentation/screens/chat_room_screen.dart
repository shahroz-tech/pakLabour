import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'package:uuid/uuid.dart';

import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/network/providers.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../data/chat_local_store.dart';
import '../../data/chat_sync_service.dart';
import '../widgets/voice_message_widgets.dart';

class ChatRoomScreen extends ConsumerStatefulWidget {
  const ChatRoomScreen({super.key, required this.conversationId, this.title});
  final String conversationId;
  final String? title;

  @override
  ConsumerState<ChatRoomScreen> createState() => _ChatRoomScreenState();
}

class _ChatRoomScreenState extends ConsumerState<ChatRoomScreen> {
  final _msgCtrl = TextEditingController();
  final _scrollCtrl = ScrollController();
  final _recorder = AudioRecorder();
  static const _uuid = Uuid();
  static const int _maxVoiceSeconds = 600;
  static const int _maxVoiceBytes = 10 * 1024 * 1024;

  io.Socket? _socket;
  String? _socketConversationId;
  bool _disposed = false;

  List<Map<String, dynamic>> _messages = [];
  bool _loading = true;
  bool _loadingOlder = false;
  bool _hasMoreOlder = true;
  bool _uploadingAttachment = false;
  // Live 0..1 progress of the in-flight attachment upload (one at a time in chat).
  double? _attachmentProgress;
  bool _sendingText = false;
  bool _hasText = false;
  String? _error;

  // Voice recording & preview state
  bool _isRecording = false;
  int _recordingSeconds = 0;
  Timer? _recTimer;
  String? _activeRecordingPath;
  String? _previewVoicePath;
  int _previewVoiceSeconds = 0;
  bool _sendingVoice = false;

  StateController<String?>? _activeConvNotifier;

  @override
  void initState() {
    super.initState();
    _msgCtrl.addListener(_onTextChanged);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _activeConvNotifier = ref.read(activeConversationIdProvider.notifier);
        _activeConvNotifier?.state = widget.conversationId;
      }
    });
    _initChat();
  }

  @override
  void didUpdateWidget(covariant ChatRoomScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.conversationId != widget.conversationId) {
      _teardownSocket();
      _discardPreviewVoice();
      ref.read(activeConversationIdProvider.notifier).state = widget.conversationId;
      _messages = [];
      _loading = true;
      _hasMoreOlder = true;
      _initChat();
    }
  }

  void _onTextChanged() {
    final has = _msgCtrl.text.trim().isNotEmpty;
    if (has != _hasText && mounted) {
      setState(() => _hasText = has);
    }
  }

  String? get _userId => ref.read(authControllerProvider).user?.id;

  Future<void> _initChat() async {
    final userId = _userId;
    if (userId == null) {
      if (mounted) setState(() => {_error = 'Please sign in again.', _loading = false});
      return;
    }

    // 1. Load locally cached messages immediately for instant offline display
    final cached = await ref.read(chatSyncServiceProvider).loadCachedMessages(userId, widget.conversationId);
    if (mounted && cached.isNotEmpty) {
      setState(() {
        _messages = cached;
        _loading = false;
        _error = null;
      });
      _scrollToBottom();
    }

    // 2. Sync newer messages in background and flush any queued outbox items
    try {
      await ref.read(chatSyncServiceProvider).flushOutbox(userId);
      final synced = await ref.read(chatSyncServiceProvider).syncConversation(userId, widget.conversationId);
      if (mounted) {
        setState(() {
          _messages = synced;
          _loading = false;
          _error = null;
        });
        _scrollToBottom();
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _loading = false;
          if (_messages.isEmpty) _error = err.toString();
        });
      }
    }

    // 3. Connect single Socket.IO listener for this conversation
    await _connectSocket();
  }

  Future<void> _connectSocket() async {
    if (_disposed) return;
    final token = await ref.read(secureStorageProvider).getAccessToken();
    if (token == null || _disposed) return;

    // Prevent duplicate socket connections/listeners
    if (_socket != null && _socketConversationId == widget.conversationId) {
      if (!_socket!.connected) _socket!.connect();
      return;
    }
    _teardownSocket();

    final convId = widget.conversationId;
    _socketConversationId = convId;
    final socket = io.io(
      '${ApiEndpoints.socketUrl}/chat',
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .disableAutoConnect()
          .build(),
    );
    _socket = socket;

    socket.onConnect((_) {
      if (!_disposed && _socketConversationId == convId) {
        socket.emit('join_conversation', convId);
      }
    });

    socket.on('chat:message', (data) async {
      if (_disposed || !mounted || data is! Map) return;
      final msg = Map<String, dynamic>.from(data);
      if (msg['conversationId'] != convId) return;
      final userId = _userId;
      if (userId == null) return;

      final merged = await ref.read(chatLocalStoreProvider).upsertMessage(userId, convId, {
        ...msg,
        'localStatus': msg['isRead'] == true ? 'read' : 'sent',
      });
      if (mounted && !_disposed) {
        setState(() => _messages = merged);
        _scrollToBottom();
      }
    });

    socket.on('chat:read', (data) async {
      if (_disposed || !mounted || data is! Map) return;
      if (data['conversationId'] != convId) return;
      final readerId = data['readerId'] as String?;
      final readAt = (data['readAt'] as String?) ?? DateTime.now().toUtc().toIso8601String();
      final userId = _userId;
      if (userId == null || readerId == null) return;

      final updated = await ref.read(chatLocalStoreProvider).markReadLocally(userId, convId, readerId, readAt);
      if (mounted && !_disposed) {
        setState(() => _messages = updated);
      }
    });

    socket.connect();
  }

  void _teardownSocket() {
    final socket = _socket;
    final convId = _socketConversationId;
    if (socket != null) {
      if (convId != null) {
        socket.emit('leave_conversation', convId);
      }
      socket.clearListeners();
      socket.dispose();
    }
    _socket = null;
    _socketConversationId = null;
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _loadOlder() async {
    final userId = _userId;
    if (userId == null || _loadingOlder || !_hasMoreOlder) return;
    setState(() => _loadingOlder = true);
    try {
      final beforeCount = _messages.length;
      final merged = await ref.read(chatSyncServiceProvider).loadOlderMessages(userId, widget.conversationId);
      if (mounted) {
        setState(() {
          _messages = merged;
          _hasMoreOlder = merged.length > beforeCount;
          _loadingOlder = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingOlder = false);
    }
  }

  Future<void> _sendText() async {
    final userId = _userId;
    final text = _msgCtrl.text.trim();
    if (userId == null || text.isEmpty || _sendingText) return;

    _sendingText = true;
    _msgCtrl.clear();
    try {
      final result = await ref.read(chatSyncServiceProvider).sendOrQueueMessage(
            userId: userId,
            conversationId: widget.conversationId,
            body: text,
            messageType: 'TEXT',
            onOptimistic: (messages) {
              if (mounted) {
                setState(() => _messages = messages);
                _scrollToBottom();
              }
            },
          );
      if (mounted) {
        setState(() => _messages = result.messages);
        _scrollToBottom();
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    } finally {
      _sendingText = false;
    }
  }

  Future<void> _sendImage() async {
    final userId = _userId;
    if (userId == null) return;
    final file = await pickImageFile(context);
    if (file == null || !mounted) return;
    setState(() {
      _uploadingAttachment = true;
      _attachmentProgress = null;
    });
    try {
      final compressed = await compressImage(file, minSide: 1280);
      final text = _msgCtrl.text.trim();
      _msgCtrl.clear();
      final result = await ref.read(chatSyncServiceProvider).sendOrQueueMessage(
            userId: userId,
            conversationId: widget.conversationId,
            body: text.isEmpty ? 'Photo' : text,
            messageType: 'IMAGE',
            localFilePath: compressed.path,
            // Show the photo bubble instantly, then paint live upload progress
            // over it while the bytes go to R2.
            onOptimistic: (messages) {
              if (mounted) {
                setState(() => _messages = messages);
                _scrollToBottom();
              }
            },
            onProgress: (p) {
              if (mounted) setState(() => _attachmentProgress = p);
            },
          );
      if (mounted) {
        setState(() => _messages = result.messages);
        _scrollToBottom();
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    } finally {
      if (mounted) {
        setState(() {
          _uploadingAttachment = false;
          _attachmentProgress = null;
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Voice Recording
  // ---------------------------------------------------------------------------

  Future<bool> _ensureMicPermission() async {
    var status = await Permission.microphone.status;
    if (status.isGranted) return true;
    status = await Permission.microphone.request();
    if (status.isGranted) return true;

    if (!mounted) return false;
    if (status.isPermanentlyDenied) {
      final open = await showLabourConfirmDialog(
        context: context,
        title: 'Microphone Permission Required',
        explanation: 'Enable microphone access in Settings to record voice messages.',
        confirmLabel: 'Open Settings',
      );
      if (open) await openAppSettings();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Microphone permission is needed for voice messages.')),
      );
    }
    return false;
  }

  Future<void> _startRecording() async {
    if (_isRecording || _sendingVoice) return;
    final granted = await _ensureMicPermission();
    if (!granted || !mounted) return;

    try {
      final dir = await getTemporaryDirectory();
      final filePath = '${dir.path}/pl_voice_${_uuid.v4()}.m4a';
      await _recorder.start(
        const RecordConfig(
          encoder: AudioEncoder.aacLc,
          bitRate: 64000,
          sampleRate: 44100,
          numChannels: 1,
        ),
        path: filePath,
      );
      _activeRecordingPath = filePath;
      _recTimer?.cancel();
      setState(() {
        _isRecording = true;
        _recordingSeconds = 0;
        _previewVoicePath = null;
      });
      _recTimer = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted) return;
        setState(() => _recordingSeconds += 1);
        if (_recordingSeconds >= _maxVoiceSeconds) {
          _stopRecording();
        }
      });
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not start recording: $err')),
        );
      }
    }
  }

  Future<void> _stopRecording() async {
    if (!_isRecording) return;
    _recTimer?.cancel();
    final elapsed = _recordingSeconds;
    try {
      final path = await _recorder.stop();
      if (!mounted) return;
      if (path == null || elapsed < 1) {
        if (path != null) await _safeDeleteFile(path);
        setState(() {
          _isRecording = false;
          _activeRecordingPath = null;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Recording too short. Hold or tap to record at least 1 second.')),
        );
        return;
      }

      final file = File(path);
      if (!await file.exists()) {
        setState(() => _isRecording = false);
        return;
      }
      final size = await file.length();
      if (size > _maxVoiceBytes) {
        await _safeDeleteFile(path);
        if (mounted) {
          setState(() => _isRecording = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Voice message exceeds the 10MB size limit.')),
          );
        }
        return;
      }

      setState(() {
        _isRecording = false;
        _activeRecordingPath = null;
        _previewVoicePath = path;
        _previewVoiceSeconds = elapsed;
      });
    } catch (_) {
      if (mounted) setState(() => _isRecording = false);
    }
  }

  Future<void> _cancelRecording() async {
    _recTimer?.cancel();
    try {
      await _recorder.cancel();
    } catch (_) {}
    if (_activeRecordingPath != null) {
      await _safeDeleteFile(_activeRecordingPath!);
    }
    if (mounted) {
      setState(() {
        _isRecording = false;
        _recordingSeconds = 0;
        _activeRecordingPath = null;
      });
    }
  }

  Future<void> _discardPreviewVoice() async {
    final p = _previewVoicePath;
    if (p != null) await _safeDeleteFile(p);
    if (mounted) {
      setState(() {
        _previewVoicePath = null;
        _previewVoiceSeconds = 0;
      });
    }
  }

  Future<void> _sendVoicePreview() async {
    final userId = _userId;
    final path = _previewVoicePath;
    final duration = _previewVoiceSeconds;
    if (userId == null || path == null || _sendingVoice) return;

    setState(() => _sendingVoice = true);
    try {
      setState(() {
        _previewVoicePath = null;
        _previewVoiceSeconds = 0;
      });
      final result = await ref.read(chatSyncServiceProvider).sendOrQueueMessage(
            userId: userId,
            conversationId: widget.conversationId,
            body: 'Voice message',
            messageType: 'VOICE',
            audioMimeType: 'audio/mp4',
            audioDurationSec: duration > 0 ? duration : 1,
            localFilePath: path,
            onOptimistic: (messages) {
              if (mounted) {
                setState(() => _messages = messages);
                _scrollToBottom();
              }
            },
          );
      if (mounted) {
        setState(() => _messages = result.messages);
        _scrollToBottom();
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.toString())));
      }
    } finally {
      if (mounted) setState(() => _sendingVoice = false);
    }
  }

  Future<void> _retryFailedMessage(Map<String, dynamic> msg) async {
    final userId = _userId;
    if (userId == null) return;
    await ref.read(chatSyncServiceProvider).retryMessage(userId, msg);
    final refreshed = await ref.read(chatSyncServiceProvider).loadCachedMessages(userId, widget.conversationId);
    if (mounted) setState(() => _messages = refreshed);
  }

  Future<void> _safeDeleteFile(String path) async {
    try {
      final f = File(path);
      if (await f.exists()) await f.delete();
    } catch (_) {}
  }

  /// Renders an image still being uploaded from its local file, with an
  /// optional loading overlay showing live upload progress.
  Widget _buildLocalImagePreview(String path, {required bool showLoading}) {
    final hasProgress =
        _attachmentProgress != null && _attachmentProgress! > 0 && _attachmentProgress! < 1;
    return SizedBox(
      width: 220,
      height: 180,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.file(
            File(path),
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => Container(
              color: AppColors.surface,
              child: const Icon(Icons.image_outlined, color: AppColors.textSecondary),
            ),
          ),
          if (showLoading)
            Container(
              color: Colors.black.withOpacity(0.35),
              child: Center(
                child: SizedBox(
                  width: 30,
                  height: 30,
                  child: CircularProgressIndicator(
                    strokeWidth: 3,
                    value: hasProgress ? _attachmentProgress : null,
                    valueColor: const AlwaysStoppedAnimation(Colors.white),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  String _formatTime(String? iso) {
    if (iso == null || iso.isEmpty) return '';
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '';
    final hour = dt.hour.toString().padLeft(2, '0');
    final minute = dt.minute.toString().padLeft(2, '0');
    return '$hour:$minute';
  }

  Widget _buildStatusIcon(Map<String, dynamic> msg) {
    final status = msg['localStatus'] as String?;
    final isRead = msg['isRead'] == true || status == 'read';
    if (status == 'failed') {
      return const Icon(Icons.error_outline, size: 14, color: Colors.amberAccent);
    }
    if (status == 'sending') {
      return const Icon(Icons.access_time, size: 13, color: Colors.white70);
    }
    if (isRead) {
      return const Icon(Icons.done_all, size: 14, color: Colors.lightBlueAccent);
    }
    return const Icon(Icons.done, size: 14, color: Colors.white70);
  }

  @override
  void dispose() {
    _disposed = true;
    _recTimer?.cancel();
    _recorder.dispose();
    if (_activeRecordingPath != null) _safeDeleteFile(_activeRecordingPath!);
    if (_previewVoicePath != null) _safeDeleteFile(_previewVoicePath!);
    _teardownSocket();
    _msgCtrl.removeListener(_onTextChanged);
    _msgCtrl.dispose();
    _scrollCtrl.dispose();
    final notifier = _activeConvNotifier;
    final convId = widget.conversationId;
    if (notifier != null) {
      Future.microtask(() {
        if (notifier.mounted && notifier.state == convId) {
          notifier.state = null;
        }
      });
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final myUserId = ref.watch(authControllerProvider).user?.id;
    final isWorker = ref.watch(authControllerProvider).user?.isWorkerMode ?? false;

    return Scaffold(
      appBar: AppBar(
        leading: AppBackButton(homeLocation: isWorker ? '/worker/home' : '/customer/home'),
        title: Text(widget.title ?? 'Messages'),
      ),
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
                        controller: _scrollCtrl,
                        padding: const EdgeInsets.all(AppSpacing.md),
                        itemCount: _messages.length + (_hasMoreOlder && _messages.length >= 30 ? 1 : 0),
                        itemBuilder: (_, rawIdx) {
                          final showOlderHeader = _hasMoreOlder && _messages.length >= 30;
                          if (showOlderHeader && rawIdx == 0) {
                            return Center(
                              child: TextButton(
                                onPressed: _loadingOlder ? null : _loadOlder,
                                child: Text(_loadingOlder ? 'Loading...' : 'Load older messages'),
                              ),
                            );
                          }
                          final idx = showOlderHeader ? rawIdx - 1 : rawIdx;
                          final msg = _messages[idx];
                          final senderId = msg['senderId'] ?? (msg['sender'] as Map<String, dynamic>?)?['id'];
                          final isMine = senderId == myUserId;
                          final msgType = (msg['messageType'] as String?) ?? 'TEXT';
                          final isVoice = msgType == 'VOICE' ||
                              ((msg['audioUrl'] as String?)?.isNotEmpty ?? false) ||
                              (msg['localFilePath'] != null && msg['audioDurationSec'] != null);
                          final isFailed = msg['localStatus'] == 'failed';
                          final msgKey = (msg['id'] as String?) ??
                              (msg['clientMessageId'] as String?) ??
                              'idx_$idx';

                          return Align(
                            alignment: isMine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                            child: GestureDetector(
                              onTap: isMine && isFailed ? () => _retryFailedMessage(msg) : null,
                              child: Container(
                                margin: const EdgeInsets.only(bottom: 8),
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                constraints: const BoxConstraints(maxWidth: 290),
                                decoration: BoxDecoration(
                                  color: isMine ? AppColors.primaryNavy : AppColors.surface,
                                  borderRadius: BorderRadius.circular(12),
                                  border: isMine ? null : Border.all(color: AppColors.border),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    if (!isMine &&
                                        (((msg['sender'] as Map<String, dynamic>?)?['fullName'] as String?)?.isNotEmpty ??
                                            false))
                                      Padding(
                                        padding: const EdgeInsets.only(bottom: 4),
                                        child: Text(
                                          (msg['sender'] as Map<String, dynamic>)['fullName'] as String,
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                            color: AppColors.textSecondary,
                                          ),
                                        ),
                                      ),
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
                                    ] else if (msgType == 'IMAGE' &&
                                        ((msg['localFilePath'] as String?)?.isNotEmpty ?? false)) ...[
                                      ClipRRect(
                                        borderRadius: BorderRadius.circular(8),
                                        child: _buildLocalImagePreview(
                                          msg['localFilePath'] as String,
                                          showLoading: msg['localStatus'] == 'sending',
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                    ],
                                    if (isVoice) ...[
                                      VoiceMessageBubble(
                                        messageKey: msgKey,
                                        isMine: isMine,
                                        durationSec: (msg['audioDurationSec'] as num?)?.toInt() ?? 1,
                                        audioUrl: msg['audioUrl'] as String?,
                                        audioFileId: msg['audioFileId'] as String?,
                                        localFilePath: msg['localFilePath'] as String?,
                                      ),
                                    ] else ...[
                                      Text(
                                        (msg['body'] as String?) ?? '',
                                        style: TextStyle(
                                          color: isMine ? Colors.white : AppColors.textPrimary,
                                          fontSize: 15,
                                        ),
                                      ),
                                    ],
                                    const SizedBox(height: 4),
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          _formatTime(msg['createdAt'] as String?),
                                          style: TextStyle(
                                            color: isMine ? Colors.white70 : AppColors.textSecondary,
                                            fontSize: 11,
                                          ),
                                        ),
                                        if (isMine) ...[
                                          const SizedBox(width: 4),
                                          _buildStatusIcon(msg),
                                          if (isFailed)
                                            const Padding(
                                              padding: EdgeInsets.only(left: 4),
                                              child: Text(
                                                'Tap to retry',
                                                style: TextStyle(fontSize: 10, color: Colors.amberAccent),
                                              ),
                                            ),
                                        ],
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            child: _previewVoicePath != null
                ? VoicePreviewBar(
                    filePath: _previewVoicePath!,
                    durationSec: _previewVoiceSeconds,
                    onDiscard: _discardPreviewVoice,
                    onSend: _sendVoicePreview,
                    sending: _sendingVoice,
                  )
                : _isRecording
                    ? Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        color: AppColors.surface,
                        child: Row(
                          children: [
                            const Icon(Icons.mic, color: AppColors.errorRed),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'Recording ${formatVoiceDuration(_recordingSeconds)}',
                                style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.errorRed),
                              ),
                            ),
                            TextButton(
                              onPressed: _cancelRecording,
                              child: const Text('Cancel', style: TextStyle(color: AppColors.textSecondary)),
                            ),
                            const SizedBox(width: 4),
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(minimumSize: const Size(90, 40)),
                              onPressed: _stopRecording,
                              icon: const Icon(Icons.stop, size: 18),
                              label: const Text('Stop'),
                            ),
                          ],
                        ),
                      )
                    : Container(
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
                                textInputAction: TextInputAction.send,
                                onSubmitted: (_) => _sendText(),
                                decoration: const InputDecoration(hintText: 'Write a message...'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            if (_hasText)
                              IconButton.filled(
                                onPressed: _sendText,
                                icon: const Icon(Icons.send),
                                tooltip: 'Send message',
                              )
                            else
                              GestureDetector(
                                onLongPressStart: (_) => _startRecording(),
                                onLongPressEnd: (_) => _stopRecording(),
                                child: IconButton.filled(
                                  style: IconButton.styleFrom(backgroundColor: AppColors.accentAmber),
                                  onPressed: _startRecording,
                                  icon: const Icon(Icons.mic),
                                  tooltip: 'Tap or hold to record voice message',
                                ),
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
