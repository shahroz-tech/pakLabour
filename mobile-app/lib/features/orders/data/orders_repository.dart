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
    List<String> attachmentUrls = const [],
    required List<ProposalMilestoneItem> milestones,
  }) async {
    try {
      await _dio.post(ApiEndpoints.jobBids(jobId), data: {
        'proposedAmountPkr': proposedAmountPkr,
        'estimatedDurationDays': estimatedDurationDays,
        if (message != null && message.isNotEmpty) 'message': message,
        if (relevantExperience != null && relevantExperience.isNotEmpty)
          'relevantExperience': relevantExperience,
        'attachmentUrls': attachmentUrls,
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

  // --- Direct (peer-to-peer) payments — no escrow, no wallet ---

  Future<List<WorkerPaymentMethodModel>> fetchWorkerPaymentMethods() async {
    try {
      final res = await _dio.get(ApiEndpoints.workerPaymentMethods);
      return (res.data['data'] as List<dynamic>)
          .map((e) => WorkerPaymentMethodModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<WorkerPaymentMethodModel> addWorkerPaymentMethod({
    required String method,
    required String accountTitle,
    required String accountNumber,
    String? bankName,
    String? qrImageUrl,
    bool ownershipConfirmed = true,
    bool isDefault = false,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.workerPaymentMethods, data: {
        'method': method,
        'accountTitle': accountTitle,
        'accountNumber': accountNumber,
        if (bankName != null && bankName.isNotEmpty) 'bankName': bankName,
        if (qrImageUrl != null && qrImageUrl.isNotEmpty) 'qrImageUrl': qrImageUrl,
        'ownershipConfirmed': ownershipConfirmed,
        'isDefault': isDefault,
      });
      return WorkerPaymentMethodModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<WorkerPaymentMethodModel> updateWorkerPaymentMethod({
    required String id,
    String? accountTitle,
    String? accountNumber,
    String? bankName,
    String? qrImageUrl,
    bool? ownershipConfirmed,
    bool? isDefault,
  }) async {
    try {
      final res = await _dio.patch(ApiEndpoints.workerPaymentMethod(id), data: {
        if (accountTitle != null) 'accountTitle': accountTitle,
        if (accountNumber != null) 'accountNumber': accountNumber,
        if (bankName != null) 'bankName': bankName,
        if (qrImageUrl != null) 'qrImageUrl': qrImageUrl,
        if (ownershipConfirmed != null) 'ownershipConfirmed': ownershipConfirmed,
        if (isDefault != null) 'isDefault': isDefault,
      });
      return WorkerPaymentMethodModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> deleteWorkerPaymentMethod(String id) async {
    try {
      await _dio.delete(ApiEndpoints.workerPaymentMethod(id));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Returns the worker's receiving details for an order. Customer-only.
  Future<({String workerName, List<WorkerPaymentMethodModel> methods})> fetchOrderPaymentMethods(
    String orderId,
  ) async {
    try {
      final res = await _dio.get(ApiEndpoints.orderPaymentMethods(orderId));
      final data = res.data['data'] as Map<String, dynamic>;
      return (
        workerName: (data['workerName'] as String?) ?? 'Worker',
        methods: ((data['methods'] as List<dynamic>?) ?? [])
            .map((e) => WorkerPaymentMethodModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<DirectPaymentModel>> fetchOrderPayments(String orderId) async {
    try {
      final res = await _dio.get(ApiEndpoints.orderPayments(orderId));
      return (res.data['data'] as List<dynamic>)
          .map((e) => DirectPaymentModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<DirectPaymentModel> reportOrderPayment({
    required String orderId,
    String? milestoneId,
    required String method,
    String? transactionRef,
    String? note,
    String? idempotencyKey,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.reportOrderPayment(orderId), data: {
        if (milestoneId != null) 'milestoneId': milestoneId,
        'method': method,
        if (transactionRef != null && transactionRef.isNotEmpty) 'transactionRef': transactionRef,
        if (note != null && note.isNotEmpty) 'note': note,
        'idempotencyKey': idempotencyKey ?? _uuid.v4(),
      });
      return DirectPaymentModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<DirectPaymentModel> confirmOrderPayment({
    required String orderId,
    required String paymentId,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.confirmOrderPayment(orderId, paymentId));
      return DirectPaymentModel.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> disputeOrderPayment({
    required String orderId,
    required String paymentId,
    String? reason,
  }) async {
    try {
      await _dio.post(
        ApiEndpoints.disputeOrderPayment(orderId, paymentId),
        data: {if (reason != null && reason.isNotEmpty) 'reason': reason},
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> cancelOrderPayment({
    required String orderId,
    required String paymentId,
  }) async {
    try {
      await _dio.post(ApiEndpoints.cancelOrderPayment(orderId, paymentId));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }
}

final ordersRepositoryProvider = Provider<OrdersRepository>((ref) {
  return OrdersRepository(dioClient: ref.watch(dioClientProvider));
});
