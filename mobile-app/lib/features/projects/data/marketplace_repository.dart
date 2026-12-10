import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/network/providers.dart';
import '../../../core/storage/local_cache_service.dart';
import '../../../shared/models/marketplace_models.dart';

class MarketplaceRepository {
  MarketplaceRepository({required DioClient dioClient, required LocalCacheService cache})
      : _dio = dioClient.raw,
        _cache = cache;

  final Dio _dio;
  final LocalCacheService _cache;

  Future<List<CategoryModel>> fetchCategories() async {
    try {
      final res = await _dio.get(ApiEndpoints.categories, options: Options(extra: {'skipAuth': true}));
      final list = (res.data['data'] as List<dynamic>)
          .map((e) => CategoryModel.fromJson(e as Map<String, dynamic>))
          .toList();
      await _cache.writeJson('categories', list.map((c) => c.toJson()).toList());
      return list;
    } catch (err) {
      final cached = _cache.readJson<List<CategoryModel>>(
        'categories',
        (d) => (d as List<dynamic>).map((e) => CategoryModel.fromJson(e as Map<String, dynamic>)).toList(),
      );
      if (cached != null && cached.isNotEmpty) return cached;
      throw DioClient.mapError(err);
    }
  }

  Future<List<SkillModel>> fetchSkills({String? categoryId}) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.skills,
        queryParameters: {if (categoryId != null) 'categoryId': categoryId},
        options: Options(extra: {'skipAuth': true}),
      );
      return (res.data['data'] as List<dynamic>)
          .map((e) => SkillModel.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<WorkerSummary>> searchWorkers({
    String? search,
    String? city,
    bool verifiedOnly = false,
    String sortBy = 'relevance',
    double? lat,
    double? lng,
    int page = 1,
  }) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.workers,
        queryParameters: {
          'page': page,
          'limit': 20,
          if (search != null && search.isNotEmpty) 'search': search,
          if (city != null && city.isNotEmpty) 'city': city,
          if (verifiedOnly) 'verifiedOnly': 'true',
          'sortBy': sortBy,
          if (lat != null) 'lat': lat,
          if (lng != null) 'lng': lng,
        },
        options: Options(extra: {'skipAuth': true}),
      );
      return (res.data['data'] as List<dynamic>)
          .map((e) => WorkerSummary.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<WorkerSummary>> fetchRecommendedWorkers({String? city}) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.recommendedWorkers,
        queryParameters: {if (city != null && city.isNotEmpty) 'city': city},
        options: Options(extra: {'skipAuth': true}),
      );
      final workers = (res.data['data']['workers'] as List<dynamic>)
          .map((e) => WorkerSummary.fromJson(e as Map<String, dynamic>))
          .toList();
      return workers;
    } catch (_) {
      // Graceful fallback to standard worker search when recommendation service is unavailable
      return searchWorkers(city: city);
    }
  }

  Future<WorkerSummary> fetchWorkerDetail(String workerId) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.workerDetail(workerId),
        options: Options(extra: {'skipAuth': true}),
      );
      return WorkerSummary.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<JobPosting>> searchJobs({
    String? search,
    String? categoryId,
    String? city,
    int page = 1,
  }) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.jobs,
        queryParameters: {
          'page': page,
          'limit': 20,
          if (search != null && search.isNotEmpty) 'search': search,
          if (categoryId != null && categoryId.isNotEmpty) 'categoryId': categoryId,
          if (city != null && city.isNotEmpty) 'city': city,
        },
        options: Options(extra: {'skipAuth': true}),
      );
      return (res.data['data'] as List<dynamic>)
          .map((e) => JobPosting.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<List<JobPosting>> fetchMyCustomerJobs() async {
    try {
      final res = await _dio.get(ApiEndpoints.myJobs);
      return (res.data['data'] as List<dynamic>)
          .map((e) => JobPosting.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<JobPosting> createJob({
    required String title,
    required String description,
    required String categoryId,
    required double budgetPkr,
    double? budgetMinPkr,
    required String city,
    String? area,
    String? address,
    double? latitude,
    double? longitude,
    int workersNeeded = 1,
    int experienceMinYears = 0,
    int? estimatedDurationDays,
    List<String> skillIds = const [],
    List<String> imageUrls = const [],
    bool isDraft = false,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.jobs, data: {
        'title': title,
        'description': description,
        'categoryId': categoryId,
        'budgetPkr': budgetPkr,
        if (budgetMinPkr != null) 'budgetMinPkr': budgetMinPkr,
        'city': city,
        if (area != null && area.isNotEmpty) 'area': area,
        if (address != null && address.isNotEmpty) 'address': address,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
        'workersNeeded': workersNeeded,
        'experienceMinYears': experienceMinYears,
        if (estimatedDurationDays != null) 'estimatedDurationDays': estimatedDurationDays,
        'skillIds': skillIds,
        'imageUrls': imageUrls,
        'isDraft': isDraft,
      });
      return JobPosting.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<MyWorkerProfile> fetchMyWorkerProfile() async {
    try {
      final res = await _dio.get(ApiEndpoints.workerMyProfile);
      return MyWorkerProfile.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> updateWorkerProfile({
    int? serviceRadiusKm,
    bool? jobAlertsEnabled,
    List<String>? alertCategoryIds,
    double? latitude,
    double? longitude,
  }) async {
    try {
      await _dio.patch(ApiEndpoints.workerMyProfile, data: {
        if (serviceRadiusKm != null) 'serviceRadiusKm': serviceRadiusKm,
        if (jobAlertsEnabled != null) 'jobAlertsEnabled': jobAlertsEnabled,
        if (alertCategoryIds != null) 'alertCategoryIds': alertCategoryIds,
        if (latitude != null) 'latitude': latitude,
        if (longitude != null) 'longitude': longitude,
      });
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }
}

final marketplaceRepositoryProvider = Provider<MarketplaceRepository>((ref) {
  return MarketplaceRepository(
    dioClient: ref.watch(dioClientProvider),
    cache: ref.watch(localCacheProvider),
  );
});
