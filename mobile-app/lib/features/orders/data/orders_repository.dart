import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/network/providers.dart';
import '../../../shared/models/marketplace_models.dart';

class OrdersRepository {
  OrdersRepository({required DioClient dioClient}) : _dio = dioClient.raw;

  final Dio _dio;
  static const _uuid = Uuid();

  Future<void> submitProposal({
    required String jobId,
    required double proposedAmountPkr,
    required int estimatedDurationDays,
    String? message,
    String? relevantExperience,
    required List<ProposalMilestoneItem> milestones,
  }) async {
    try {
      await _dio.post(ApiEndpoints.jobBids(jobId), data: {
        'proposedAmountPkr': proposedAmountPkr,
        'estimatedDurationDays': estimatedDurationDays,
        if (message != null && message.isNotEmpty) 'message': message,
        if (relevantExperience != null && relevantExperience.isNotEmpty)
          'relevantExperience': relevantExperience,
        'proposedMilestones': milestones.map((m) => m.toJson()).toList(),
      });
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<ProposalModel>> fetchJobProposals(String jobId) async {
    try {
      final res = await _dio.get(ApiEndpoints.jobBids(jobId));
      return (res.data['data'] as List<dynamic>)
          .map((e) => ProposalModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<OrderModel> acceptProposal(String bidId, {String? contractTerms}) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.acceptBid(bidId),
        data: {if (contractTerms != null) 'contractTerms': contractTerms},
      );
      return OrderModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<OrderModel>> fetchMyOrders() async {
    try {
      final res = await _dio.get(ApiEndpoints.orders);
      return (res.data['data'] as List<dynamic>)
          .map((e) => OrderModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<OrderModel> fetchOrderDetail(String orderId) async {
    try {
      final res = await _dio.get(ApiEndpoints.orderDetail(orderId));
      return OrderModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<Map<String, dynamic>> initiateMilestoneFunding({
    required String milestoneId,
    required String provider,
  }) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.initiateMilestonePayment(milestoneId),
        data: {
          'provider': provider,
          'idempotencyKey': _uuid.v4(),
        },
      );
      return res.data['data'] as Map<String, dynamic>;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> startMilestone(String orderId, String milestoneId) async {
    try {
      await _dio.post(ApiEndpoints.startMilestone(orderId, milestoneId));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> submitMilestoneWork({
    required String orderId,
    required String milestoneId,
    required String notes,
    List<String> photoUrls = const [],
  }) async {
    try {
      await _dio.post(
        ApiEndpoints.submitMilestone(orderId, milestoneId),
        data: {'notes': notes, 'photoUrls': photoUrls},
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> approveMilestone(String orderId, String milestoneId) async {
    try {
      await _dio.post(ApiEndpoints.approveMilestone(orderId, milestoneId));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> requestMilestoneRevision({
    required String orderId,
    required String milestoneId,
    required String explanation,
    required String requiredCorrections,
  }) async {
    try {
      await _dio.post(
        ApiEndpoints.revisionMilestone(orderId, milestoneId),
        data: {'explanation': explanation, 'requiredCorrections': requiredCorrections},
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> raiseDispute({
    required String orderId,
    String? milestoneId,
    required String type,
    required String summary,
  }) async {
    try {
      await _dio.post(
        ApiEndpoints.orderDisputes(orderId),
        data: {
          if (milestoneId != null) 'milestoneId': milestoneId,
          'type': type,
          'summary': summary,
        },
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> submitReview({
    required String orderId,
    required int rating,
    required String comment,
  }) async {
    try {
      await _dio.post(
        ApiEndpoints.orderReviews(orderId),
        data: {'rating': rating, 'comment': comment},
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<({WorkerWalletModel wallet, List<Map<String, dynamic>> ledger})> fetchWorkerEarnings() async {
    try {
      final res = await _dio.get(ApiEndpoints.workerEarnings);
      final data = res.data['data'] as Map<String, dynamic>;
      return (
        wallet: WorkerWalletModel.fromJson(data['wallet'] as Map<String, dynamic>),
        ledger: ((data['ledger'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>(),
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<WithdrawalRequestModel>> fetchWithdrawals() async {
    try {
      final res = await _dio.get(ApiEndpoints.workerWithdrawals);
      return (res.data['data'] as List<dynamic>)
          .map((e) => WithdrawalRequestModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<WithdrawalRequestModel> requestWithdrawal({
    required double amountPkr,
    required String method,
    required String accountTitle,
    required String accountNumber,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.workerWithdrawals, data: {
        'amountPkr': amountPkr,
        'method': method,
        'accountTitle': accountTitle,
        'accountNumber': accountNumber,
        'idempotencyKey': _uuid.v4(),
      });
      return WithdrawalRequestModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }
}

final ordersRepositoryProvider = Provider<OrdersRepository>((ref) {
  return OrdersRepository(dioClient: ref.watch(dioClientProvider));
});
