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

  Future<List<Map<String, dynamic>>> fetchMessages(String conversationId) async {
    try {
      final res = await _dio.get(ApiEndpoints.conversationMessages(conversationId));
      return ((res.data['data'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<Map<String, dynamic>> sendMessage(String conversationId, String body) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.conversationMessages(conversationId),
        data: {'body': body},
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
