import 'dart:async';
import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/errors/api_exception.dart';
import '../../storage/data/upload_service.dart';
import 'chat_local_store.dart';
import 'comms_repository.dart';

/// Tracks whichever conversation screen is currently open in the foreground so
/// foreground push notifications don't pop a redundant alert for the active chat.
final activeConversationIdProvider = StateProvider<String?>((ref) => null);

/// Coordinates optimistic sends, encrypted local message caching, background
/// synchronization, and connectivity-aware outbox retries without duplicates.
class ChatSyncService {
  ChatSyncService({
    required CommsRepository commsRepo,
    required ChatLocalStore localStore,
    required UploadService uploadService,
  })  : _commsRepo = commsRepo,
        _localStore = localStore,
        _uploadService = uploadService;

  final CommsRepository _commsRepo;
  final ChatLocalStore _localStore;
  final UploadService _uploadService;

  static const _uuid = Uuid();
  final Set<String> _inFlightClientIds = <String>{};
  StreamSubscription<List<ConnectivityResult>>? _connSub;
  String? _listeningUserId;

  void startConnectivitySync(String userId, {void Function(String conversationId)? onConversationUpdated}) {
    if (_listeningUserId == userId && _connSub != null) return;
    _connSub?.cancel();
    _listeningUserId = userId;
    _connSub = Connectivity().onConnectivityChanged.listen((results) {
      final hasNet = results.any((r) => r != ConnectivityResult.none);
      if (hasNet) {
        flushOutbox(userId, onConversationUpdated: onConversationUpdated);
      }
    });
  }

  void stopConnectivitySync() {
    _connSub?.cancel();
    _connSub = null;
    _listeningUserId = null;
  }

  Future<List<Map<String, dynamic>>> loadCachedMessages(String userId, String conversationId) {
    return _localStore.getMessages(userId, conversationId);
  }

  /// Fetches incremental updates (`after`) or initial history from the server
  /// and merges them into the encrypted local store.
  Future<List<Map<String, dynamic>>> syncConversation(String userId, String conversationId) async {
    final cached = await _localStore.getMessages(userId, conversationId);
    DateTime? latestServerTime;
    for (final m in cached.reversed) {
      final id = m['id'] as String?;
      if (id != null && !id.startsWith('local_')) {
        latestServerTime = DateTime.tryParse((m['createdAt'] as String?) ?? '');
        if (latestServerTime != null) break;
      }
    }

    final remote = await _commsRepo.fetchMessages(
      conversationId,
      after: latestServerTime,
      limit: latestServerTime == null ? 50 : 100,
    );
    return _localStore.mergeServerMessages(userId, conversationId, remote);
  }

  Future<List<Map<String, dynamic>>> loadOlderMessages(String userId, String conversationId) async {
    final cached = await _localStore.getMessages(userId, conversationId);
    DateTime? oldestServerTime;
    for (final m in cached) {
      final id = m['id'] as String?;
      if (id != null && !id.startsWith('local_')) {
        oldestServerTime = DateTime.tryParse((m['createdAt'] as String?) ?? '');
        if (oldestServerTime != null) break;
      }
    }
    if (oldestServerTime == null) return cached;

    final older = await _commsRepo.fetchMessages(
      conversationId,
      before: oldestServerTime,
      limit: 30,
    );
    if (older.isEmpty) return cached;
    return _localStore.mergeServerMessages(userId, conversationId, older);
  }

  /// Sends or queues a message with a guaranteed unique `clientMessageId`.
  Future<({List<Map<String, dynamic>> messages, Map<String, dynamic> optimistic})> sendOrQueueMessage({
    required String userId,
    required String conversationId,
    required String body,
    String messageType = 'TEXT',
    String? imageUrl,
    String? audioUrl,
    String? audioFileId,
    String? audioMimeType,
    int? audioDurationSec,
    String? localFilePath,
    String? existingClientMessageId,
    void Function(List<Map<String, dynamic>> messages)? onOptimistic,
    void Function(double progress)? onProgress,
  }) async {
    final clientId = existingClientMessageId ?? _uuid.v4();
    final nowIso = DateTime.now().toUtc().toIso8601String();

    final optimistic = <String, dynamic>{
      'id': 'local_$clientId',
      'clientMessageId': clientId,
      'conversationId': conversationId,
      'senderId': userId,
      'messageType': messageType,
      'body': body,
      if (imageUrl != null) 'imageUrl': imageUrl,
      if (audioUrl != null) 'audioUrl': audioUrl,
      if (audioFileId != null) 'audioFileId': audioFileId,
      if (audioMimeType != null) 'audioMimeType': audioMimeType,
      if (audioDurationSec != null) 'audioDurationSec': audioDurationSec,
      if (localFilePath != null) 'localFilePath': localFilePath,
      'isRead': false,
      'localStatus': 'sending',
      'createdAt': nowIso,
    };

    var updatedList = await _localStore.upsertMessage(userId, conversationId, optimistic);
    await _localStore.enqueueOutbox(userId, optimistic);

    // Surface the optimistic bubble to the UI immediately, before the
    // (potentially slow) upload + network round-trip completes.
    onOptimistic?.call(updatedList);

    final sentResult = await _transmitOutboxItem(userId, optimistic, onProgress: onProgress);
    if (sentResult != null) {
      updatedList = sentResult;
    } else {
      updatedList = await _localStore.getMessages(userId, conversationId);
    }

    return (messages: updatedList, optimistic: optimistic);
  }

  Future<List<Map<String, dynamic>>?> _transmitOutboxItem(
    String userId,
    Map<String, dynamic> item, {
    void Function(double progress)? onProgress,
  }) async {
    final clientId = item['clientMessageId'] as String?;
    final convId = item['conversationId'] as String?;
    if (clientId == null || convId == null) return null;
    if (_inFlightClientIds.contains(clientId)) return null;

    _inFlightClientIds.add(clientId);
    try {
      String? imageUrl = item['imageUrl'] as String?;
      String? audioUrl = item['audioUrl'] as String?;
      String? audioFileId = item['audioFileId'] as String?;
      String? audioMimeType = item['audioMimeType'] as String?;
      final localFilePath = item['localFilePath'] as String?;
      final messageType = (item['messageType'] as String?) ?? 'TEXT';

      // Upload pending local attachment if not uploaded yet
      if (localFilePath != null && localFilePath.isNotEmpty) {
        final file = File(localFilePath);
        if (await file.exists()) {
          if (messageType == 'VOICE' && (audioUrl == null || audioUrl.isEmpty)) {
            final stored = await _uploadService.uploadFile(
              file: file,
              category: StorageCategory.chatVoice,
              contentTypeOverride: audioMimeType,
              entityType: 'conversation',
              entityId: convId,
            );
            audioUrl = stored.url;
            audioFileId = stored.fileId;
            audioMimeType = stored.mimeType;
            // Clean up temp voice file after confirmed upload
            try {
              await file.delete();
            } catch (_) {}
          } else if (messageType == 'IMAGE' && (imageUrl == null || imageUrl.isEmpty)) {
            final stored = await _uploadService.uploadImage(
              file: file,
              category: StorageCategory.chatAttachment,
              entityType: 'conversation',
              entityId: convId,
              onProgress: onProgress,
            );
            imageUrl = stored.url;
          }
        }
      }

      final saved = await _commsRepo.sendMessage(
        convId,
        (item['body'] as String?) ?? '',
        clientMessageId: clientId,
        messageType: messageType,
        imageUrl: imageUrl,
        audioUrl: audioUrl,
        audioFileId: audioFileId,
        audioMimeType: audioMimeType,
        audioDurationSec: (item['audioDurationSec'] as num?)?.toInt(),
      );

      await _localStore.removeOutbox(userId, clientId);
      return await _localStore.upsertMessage(userId, convId, {
        ...saved,
        'localStatus': saved['isRead'] == true ? 'read' : 'sent',
      });
    } catch (err) {
      final isNetwork = err is ApiException && err.code == 'NETWORK_ERROR';
      await _localStore.upsertMessage(userId, convId, {
        ...item,
        'localStatus': isNetwork ? 'sending' : 'failed',
      });
      if (!isNetwork) {
        // Keep failed messages in outbox only for explicit retry or offline queue;
        // mark failed locally so the user sees a Retry button.
        await _localStore.enqueueOutbox(userId, {
          ...item,
          'localStatus': 'failed',
        });
      }
      return null;
    } finally {
      _inFlightClientIds.remove(clientId);
    }
  }

  Future<void> retryMessage(String userId, Map<String, dynamic> msg) async {
    final convId = msg['conversationId'] as String?;
    final clientId = msg['clientMessageId'] as String?;
    if (convId == null || clientId == null) return;
    final updated = {...msg, 'localStatus': 'sending'};
    await _localStore.upsertMessage(userId, convId, updated);
    await _localStore.enqueueOutbox(userId, updated);
    await _transmitOutboxItem(userId, updated);
  }

  Future<void> flushOutbox(
    String userId, {
    void Function(String conversationId)? onConversationUpdated,
  }) async {
    final items = await _localStore.getOutbox(userId);
    for (final item in items) {
      if (item['localStatus'] == 'failed') continue;
      final res = await _transmitOutboxItem(userId, item);
      if (res != null) {
        final convId = item['conversationId'] as String?;
        if (convId != null) onConversationUpdated?.call(convId);
      }
    }
  }
}

final chatSyncServiceProvider = Provider<ChatSyncService>((ref) {
  return ChatSyncService(
    commsRepo: ref.watch(commsRepositoryProvider),
    localStore: ref.watch(chatLocalStoreProvider),
    uploadService: ref.watch(uploadServiceProvider),
  );
});

