import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import '../../../core/network/providers.dart';
import '../../../core/storage/secure_storage_service.dart';

/// Encrypted, user-isolated local persistent storage for conversations, messages,
/// and offline outgoing message queue.
///
/// Uses Hive AES-256 encryption with the key stored in [SecureStorageService].
/// All boxes are strictly partitioned by `userId` and wiped on logout or
/// account switch so users can never see another account's cached messages.
class ChatLocalStore {
  ChatLocalStore({required SecureStorageService secureStorage})
      : _secureStorage = secureStorage;

  final SecureStorageService _secureStorage;
  HiveAesCipher? _cipher;

  static const String _registryBoxName = 'pl_chat_user_registry';

  Future<HiveAesCipher> _getCipher() async {
    if (_cipher != null) return _cipher!;
    final Uint8List key = await _secureStorage.getOrCreateChatEncryptionKey();
    _cipher = HiveAesCipher(key);
    return _cipher!;
  }

  String _convsBoxName(String userId) => 'pl_chat_convs_$userId';
  String _msgsBoxName(String userId, String convId) => 'pl_chat_msgs_${userId}_$convId';
  String _outboxBoxName(String userId) => 'pl_chat_outbox_$userId';

  Future<void> _trackBoxForUser(String userId, String boxName) async {
    final cipher = await _getCipher();
    final reg = await Hive.openBox<String>(_registryBoxName, encryptionCipher: cipher);
    final raw = reg.get(userId);
    final list = raw != null ? (jsonDecode(raw) as List<dynamic>).cast<String>().toSet() : <String>{};
    if (list.add(boxName)) {
      await reg.put(userId, jsonEncode(list.toList()));
    }
  }

  Future<Box<String>> _openEncryptedBox(String userId, String boxName) async {
    final cipher = await _getCipher();
    await _trackBoxForUser(userId, boxName);
    if (Hive.isBoxOpen(boxName)) {
      return Hive.box<String>(boxName);
    }
    return Hive.openBox<String>(boxName, encryptionCipher: cipher);
  }

  // ---------------------------------------------------------------------------
  // Conversations
  // ---------------------------------------------------------------------------

  Future<List<Map<String, dynamic>>> getConversations(String userId) async {
    final box = await _openEncryptedBox(userId, _convsBoxName(userId));
    final raw = box.get('list');
    if (raw == null) return [];
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      return decoded.cast<Map<String, dynamic>>();
    } catch (_) {
      return [];
    }
  }

  Future<void> saveConversations(String userId, List<Map<String, dynamic>> conversations) async {
    final box = await _openEncryptedBox(userId, _convsBoxName(userId));
    await box.put('list', jsonEncode(conversations));
  }

  // ---------------------------------------------------------------------------
  // Messages (deduplicated, timestamp-ordered, status-aware)
  // ---------------------------------------------------------------------------

  Future<List<Map<String, dynamic>>> getMessages(String userId, String conversationId) async {
    final box = await _openEncryptedBox(userId, _msgsBoxName(userId, conversationId));
    final items = <Map<String, dynamic>>[];
    for (final raw in box.values) {
      try {
        items.add(Map<String, dynamic>.from(jsonDecode(raw) as Map));
      } catch (_) {}
    }
    return sortAndDedupeMessages(items);
  }

  /// Inserts or reconciles a single message (optimistic, socket, or server).
  /// Guarantees that one `id` or `clientMessageId` produces at most one record.
  Future<List<Map<String, dynamic>>> upsertMessage(
    String userId,
    String conversationId,
    Map<String, dynamic> incoming,
  ) async {
    final box = await _openEncryptedBox(userId, _msgsBoxName(userId, conversationId));
    final normalized = Map<String, dynamic>.from(incoming);
    final serverId = normalized['id'] as String?;
    final clientId = normalized['clientMessageId'] as String?;

    // Find any existing local/optimistic record matching either serverId or clientMessageId
    String? existingKey;
    Map<String, dynamic>? existingVal;
    for (final entry in box.toMap().entries) {
      try {
        final decoded = Map<String, dynamic>.from(jsonDecode(entry.value) as Map);
        final sameServerId = serverId != null && serverId.isNotEmpty && decoded['id'] == serverId;
        final sameClientId =
            clientId != null && clientId.isNotEmpty && decoded['clientMessageId'] == clientId;
        if (sameServerId || sameClientId) {
          existingKey = entry.key as String;
          existingVal = decoded;
          break;
        }
      } catch (_) {}
    }

    final storageKey = _messageStorageKey(normalized);
    final merged = existingVal != null ? {...existingVal, ...normalized} : normalized;
    if (merged['id'] != null &&
        !(merged['id'] as String).startsWith('local_') &&
        (merged['localStatus'] == null || merged['localStatus'] == 'sending')) {
      merged['localStatus'] = merged['isRead'] == true ? 'read' : 'sent';
    }

    if (existingKey != null && existingKey != storageKey) {
      await box.delete(existingKey);
    }
    await box.put(storageKey, jsonEncode(merged));
    return getMessages(userId, conversationId);
  }

  /// Merges a batch of authoritative server messages into the local store,
  /// preserving any still-pending local outbox messages.
  Future<List<Map<String, dynamic>>> mergeServerMessages(
    String userId,
    String conversationId,
    List<Map<String, dynamic>> serverMessages,
  ) async {
    for (final msg in serverMessages) {
      await upsertMessage(userId, conversationId, {
        ...msg,
        'localStatus': msg['isRead'] == true
            ? 'read'
            : (msg['deliveredAt'] != null ? 'delivered' : 'sent'),
      });
    }
    return getMessages(userId, conversationId);
  }

  /// Marks all messages sent by the current user as read locally when a read
  /// receipt arrives from the server or socket.
  Future<List<Map<String, dynamic>>> markReadLocally(
    String userId,
    String conversationId,
    String readerId,
    String readAtIso,
  ) async {
    final box = await _openEncryptedBox(userId, _msgsBoxName(userId, conversationId));
    for (final entry in box.toMap().entries) {
      try {
        final msg = Map<String, dynamic>.from(jsonDecode(entry.value) as Map);
        final senderId = msg['senderId'] ?? (msg['sender'] as Map<String, dynamic>?)?['id'];
        if (senderId != null && senderId != readerId && msg['isRead'] != true) {
          msg['isRead'] = true;
          msg['readAt'] = readAtIso;
          if (msg['localStatus'] == 'sent' || msg['localStatus'] == 'delivered') {
            msg['localStatus'] = 'read';
          }
          await box.put(entry.key, jsonEncode(msg));
        }
      } catch (_) {}
    }
    return getMessages(userId, conversationId);
  }

  // ---------------------------------------------------------------------------
  // Offline Outbox Queue
  // ---------------------------------------------------------------------------

  Future<void> enqueueOutbox(String userId, Map<String, dynamic> item) async {
    final box = await _openEncryptedBox(userId, _outboxBoxName(userId));
    final clientMessageId = item['clientMessageId'] as String;
    await box.put(clientMessageId, jsonEncode(item));
  }

  Future<List<Map<String, dynamic>>> getOutbox(String userId) async {
    final box = await _openEncryptedBox(userId, _outboxBoxName(userId));
    final list = <Map<String, dynamic>>[];
    for (final raw in box.values) {
      try {
        list.add(Map<String, dynamic>.from(jsonDecode(raw) as Map));
      } catch (_) {}
    }
    list.sort((a, b) => (a['createdAt'] as String? ?? '').compareTo(b['createdAt'] as String? ?? ''));
    return list;
  }

  Future<void> removeOutbox(String userId, String clientMessageId) async {
    final box = await _openEncryptedBox(userId, _outboxBoxName(userId));
    await box.delete(clientMessageId);
  }

  // ---------------------------------------------------------------------------
  // Security: Wipe user's local chat cache on logout / account switch
  // ---------------------------------------------------------------------------

  Future<void> clearUserCache(String userId) async {
    final cipher = await _getCipher();
    final reg = await Hive.openBox<String>(_registryBoxName, encryptionCipher: cipher);
    final raw = reg.get(userId);
    if (raw != null) {
      try {
        final boxNames = (jsonDecode(raw) as List<dynamic>).cast<String>();
        for (final name in boxNames) {
          if (Hive.isBoxOpen(name)) {
            await Hive.box<String>(name).clear();
            await Hive.box<String>(name).close();
          }
          await Hive.deleteBoxFromDisk(name);
        }
      } catch (_) {}
      await reg.delete(userId);
    }
  }

  Future<void> clearAllChatCaches() async {
    final cipher = await _getCipher();
    final reg = await Hive.openBox<String>(_registryBoxName, encryptionCipher: cipher);
    for (final userId in reg.keys.cast<String>().toList()) {
      await clearUserCache(userId);
    }
  }

  static String _messageStorageKey(Map<String, dynamic> msg) {
    final serverId = msg['id'] as String?;
    if (serverId != null && serverId.isNotEmpty && !serverId.startsWith('local_')) {
      return 'srv_$serverId';
    }
    final clientId = msg['clientMessageId'] as String?;
    if (clientId != null && clientId.isNotEmpty) {
      return 'cli_$clientId';
    }
    return 'tmp_${DateTime.now().microsecondsSinceEpoch}';
  }

  /// Pure deterministic deduplication + chronological ordering helper.
  /// Useful both at runtime and in unit tests.
  static List<Map<String, dynamic>> sortAndDedupeMessages(List<Map<String, dynamic>> raw) {
    final byIdentity = <String, Map<String, dynamic>>{};
    final clientToKey = <String, String>{};

    for (final item in raw) {
      final serverId = item['id'] as String?;
      final clientId = item['clientMessageId'] as String?;
      final isRealServerId = serverId != null && serverId.isNotEmpty && !serverId.startsWith('local_');

      String? existingKey;
      if (isRealServerId && byIdentity.containsKey('srv:$serverId')) {
        existingKey = 'srv:$serverId';
      } else if (clientId != null && clientId.isNotEmpty && clientToKey.containsKey(clientId)) {
        existingKey = clientToKey[clientId];
      } else if (serverId != null && serverId.isNotEmpty && byIdentity.containsKey('id:$serverId')) {
        existingKey = 'id:$serverId';
      }

      final targetKey = isRealServerId
          ? 'srv:$serverId'
          : (clientId != null && clientId.isNotEmpty ? 'cli:$clientId' : 'id:${serverId ?? byIdentity.length}');

      if (existingKey != null) {
        final merged = {...byIdentity[existingKey]!, ...item};
        if (existingKey != targetKey) {
          byIdentity.remove(existingKey);
        }
        byIdentity[targetKey] = merged;
      } else {
        byIdentity[targetKey] = Map<String, dynamic>.from(item);
      }

      if (clientId != null && clientId.isNotEmpty) {
        clientToKey[clientId] = targetKey;
      }
    }

    final result = byIdentity.values.toList();
    result.sort((a, b) {
      final ta = DateTime.tryParse((a['createdAt'] as String?) ?? '') ?? DateTime.fromMillisecondsSinceEpoch(0);
      final tb = DateTime.tryParse((b['createdAt'] as String?) ?? '') ?? DateTime.fromMillisecondsSinceEpoch(0);
      final cmp = ta.compareTo(tb);
      if (cmp != 0) return cmp;
      return ((a['id'] as String?) ?? '').compareTo((b['id'] as String?) ?? '');
    });
    return result;
  }
}

final chatLocalStoreProvider = Provider<ChatLocalStore>((ref) {
  return ChatLocalStore(secureStorage: ref.watch(secureStorageProvider));
});

