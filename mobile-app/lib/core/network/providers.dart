import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../network/dio_client.dart';
import '../storage/local_cache_service.dart';
import '../storage/secure_storage_service.dart';

final secureStorageProvider = Provider<SecureStorageService>((ref) {
  return SecureStorageService();
});

final localCacheProvider = Provider<LocalCacheService>((ref) {
  return LocalCacheService();
});

final sessionExpiredSignalProvider = StateProvider<int>((ref) => 0);

final dioClientProvider = Provider<DioClient>((ref) {
  final storage = ref.watch(secureStorageProvider);
  return DioClient(
    storage: storage,
    onSessionExpired: () {
      ref.read(sessionExpiredSignalProvider.notifier).state++;
    },
  );
});
