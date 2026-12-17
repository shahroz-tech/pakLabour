import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/providers.dart';
import '../../../core/services/push_notification_service.dart';
import '../../../shared/models/marketplace_models.dart';
import '../../chat/data/chat_local_store.dart';
import '../../chat/data/chat_sync_service.dart';
import '../data/auth_repository.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(
    dioClient: ref.watch(dioClientProvider),
    storage: ref.watch(secureStorageProvider),
  );
});

class AuthState {
  const AuthState({
    this.user,
    this.isLoading = false,
    this.initialized = false,
    this.errorMessage,
  });

  final AppUser? user;
  final bool isLoading;
  final bool initialized;
  final String? errorMessage;

  bool get isAuthenticated => user != null;

  AuthState copyWith({
    AppUser? user,
    bool clearUser = false,
    bool? isLoading,
    bool? initialized,
    String? errorMessage,
    bool clearError = false,
  }) {
    return AuthState(
      user: clearUser ? null : (user ?? this.user),
      isLoading: isLoading ?? this.isLoading,
      initialized: initialized ?? this.initialized,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class AuthController extends StateNotifier<AuthState> {
  AuthController(this._repo, {ChatLocalStore? chatLocalStore, ChatSyncService? chatSync})
      : _chatLocalStore = chatLocalStore,
        _chatSync = chatSync,
        super(const AuthState());

  final AuthRepository _repo;
  final ChatLocalStore? _chatLocalStore;
  final ChatSyncService? _chatSync;

  Future<void> initialize() async {
    final user = await _repo.restoreSession();
    state = AuthState(user: user, initialized: true);
    if (user != null) {
      _chatSync?.startConnectivitySync(user.id);
    }
  }

  Future<bool> login(String identifier, String password) async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final user = await _repo.login(identifier: identifier, password: password);
      // Clear any leftover local chat caches from a different account before activating.
      await _chatLocalStore?.clearAllChatCaches();
      _chatSync?.startConnectivitySync(user.id);
      state = AuthState(user: user, initialized: true, isLoading: false);
      return true;
    } catch (err) {
      state = state.copyWith(isLoading: false, errorMessage: err.toString());
      return false;
    }
  }

  Future<bool> register({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    required String accountType,
    String? city,
    String? area,
    String preferredLanguage = 'en',
  }) async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final user = await _repo.register(
        fullName: fullName,
        email: email,
        phone: phone,
        password: password,
        accountType: accountType,
        city: city,
        area: area,
        preferredLanguage: preferredLanguage,
      );
      await _chatLocalStore?.clearAllChatCaches();
      _chatSync?.startConnectivitySync(user.id);
      state = AuthState(user: user, initialized: true, isLoading: false);
      return true;
    } catch (err) {
      state = state.copyWith(isLoading: false, errorMessage: err.toString());
      return false;
    }
  }

  Future<void> switchRole() async {
    final current = state.user;
    if (current == null) return;
    final nextRole = current.isWorkerMode ? 'CUSTOMER' : 'WORKER';
    final updatedRole = await _repo.switchRole(nextRole);
    state = state.copyWith(user: current.copyWith(activeRole: updatedRole));
  }

  /// Persists a new avatar URL on the backend and reflects it in local state.
  Future<void> setAvatar(String avatarUrl) async {
    final current = state.user;
    if (current == null) return;
    await _repo.updateProfile(avatarUrl: avatarUrl);
    state = state.copyWith(user: current.copyWith(avatarUrl: avatarUrl));
  }

  Future<void> logout() async {
    final userId = state.user?.id;
    _chatSync?.stopConnectivitySync();
    final fcmToken = PushNotificationService.instance.currentToken;
    if (fcmToken != null && fcmToken.isNotEmpty) {
      await _repo.unregisterFcmToken(fcmToken);
    }
    await _repo.logout();
    if (userId != null) {
      await _chatLocalStore?.clearUserCache(userId);
    }
    await _chatLocalStore?.clearAllChatCaches();
    state = const AuthState(initialized: true);
  }

  Future<void> deleteAccount() async {
    final userId = state.user?.id;
    _chatSync?.stopConnectivitySync();
    await _repo.deleteAccount();
    if (userId != null) {
      await _chatLocalStore?.clearUserCache(userId);
    }
    await _chatLocalStore?.clearAllChatCaches();
    state = const AuthState(initialized: true);
  }
}

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>((ref) {
  return AuthController(
    ref.watch(authRepositoryProvider),
    chatLocalStore: ref.watch(chatLocalStoreProvider),
    chatSync: ref.watch(chatSyncServiceProvider),
  );
});
