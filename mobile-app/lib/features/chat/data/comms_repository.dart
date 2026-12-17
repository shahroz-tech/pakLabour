import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/network/providers.dart';

class CommsRepository {
  CommsRepository({required DioClient dioClient}) : _dio = dioClient.raw;
  final Dio _dio;

  Future<List<Map<String, dynamic>>> fetchConversations() async {
    try {
      final res = await _dio.get(ApiEndpoints.conversations);
      return ((res.data['data'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<Map<String, dynamic>>> fetchMessages(
    String conversationId, {
    DateTime? after,
    DateTime? before,
    int? limit,
  }) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.conversationMessages(conversationId),
        queryParameters: {
          if (after != null) 'after': after.toUtc().toIso8601String(),
          if (before != null) 'before': before.toUtc().toIso8601String(),
          if (limit != null) 'limit': limit,
        },
      );
      return ((res.data['data'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Creates or reuses a direct conversation with a worker/user and returns it.
  /// Used by "Contact Worker" so the chat opens immediately.
  Future<Map<String, dynamic>> openDirectConversation({String? workerId, String? userId}) async {
    try {
      final res = await _dio.post(ApiEndpoints.directConversation, data: {
        if (workerId != null && workerId.isNotEmpty) 'workerId': workerId,
        if (userId != null && userId.isNotEmpty) 'userId': userId,
      });
      return res.data['data'] as Map<String, dynamic>;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> markConversationRead(String conversationId) async {
    try {
      await _dio.post(ApiEndpoints.conversationRead(conversationId));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<Map<String, dynamic>> sendMessage(
    String conversationId,
    String body, {
    String? clientMessageId,
    String messageType = 'TEXT',
    String? imageUrl,
    String? audioUrl,
    String? audioFileId,
    String? audioMimeType,
    int? audioDurationSec,
  }) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.conversationMessages(conversationId),
        data: {
          if (clientMessageId != null && clientMessageId.isNotEmpty) 'clientMessageId': clientMessageId,
          'messageType': messageType,
          'body': body,
          if (imageUrl != null && imageUrl.isNotEmpty) 'imageUrl': imageUrl,
          if (audioUrl != null && audioUrl.isNotEmpty) 'audioUrl': audioUrl,
          if (audioFileId != null && audioFileId.isNotEmpty) 'audioFileId': audioFileId,
          if (audioMimeType != null && audioMimeType.isNotEmpty) 'audioMimeType': audioMimeType,
          if (audioDurationSec != null) 'audioDurationSec': audioDurationSec,
        },
      );
      return res.data['data'] as Map<String, dynamic>;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<Map<String, dynamic>>> fetchNotifications() async {
    try {
      final res = await _dio.get(ApiEndpoints.notifications);
      return ((res.data['data'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> markNotificationRead(String id) async {
    try {
      await _dio.post(ApiEndpoints.markNotificationRead(id));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> markAllNotificationsRead() async {
    try {
      await _dio.post(ApiEndpoints.notificationsReadAll);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<int> fetchUnreadNotificationCount() async {
    try {
      final res = await _dio.get(ApiEndpoints.notificationsUnreadCount);
      final data = res.data['data'] as Map<String, dynamic>;
      return (data['unreadCount'] as num?)?.toInt() ?? 0;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<Map<String, dynamic>> fetchNotificationPreferences() async {
    try {
      final res = await _dio.get(ApiEndpoints.notificationPreferences);
      return (res.data['data'] as Map<String, dynamic>?) ?? const {};
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<Map<String, dynamic>> updateNotificationPreferences({
    bool? pushEnabled,
    bool? messagePreviewOnLockScreen,
  }) async {
    try {
      final res = await _dio.patch(ApiEndpoints.notificationPreferences, data: {
        if (pushEnabled != null) 'pushEnabled': pushEnabled,
        if (messagePreviewOnLockScreen != null)
          'messagePreviewOnLockScreen': messagePreviewOnLockScreen,
      });
      return (res.data['data'] as Map<String, dynamic>?) ?? const {};
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> createSupportTicket({
    required String category,
    required String subject,
    required String message,
  }) async {
    try {
      await _dio.post(ApiEndpoints.supportTickets, data: {
        'category': category,
        'subject': subject,
        'message': message,
      });
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }
}

final commsRepositoryProvider = Provider<CommsRepository>((ref) {
  return CommsRepository(dioClient: ref.watch(dioClientProvider));
});
