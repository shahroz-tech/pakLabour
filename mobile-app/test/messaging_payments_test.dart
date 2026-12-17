import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:pak_labour/app/localization/app_localizations.dart';
import 'package:pak_labour/app/theme/app_theme.dart';
import 'package:pak_labour/core/network/providers.dart';
import 'package:pak_labour/core/storage/secure_storage_service.dart';
import 'package:pak_labour/features/authentication/data/auth_repository.dart';
import 'package:pak_labour/features/authentication/presentation/auth_controller.dart';
import 'package:pak_labour/features/chat/data/chat_local_store.dart';
import 'package:pak_labour/features/chat/data/chat_sync_service.dart';
import 'package:pak_labour/features/chat/data/comms_repository.dart';
import 'package:pak_labour/features/chat/presentation/screens/chat_room_screen.dart';
import 'package:pak_labour/features/milestones/presentation/screens/order_detail_milestones_screen.dart';
import 'package:pak_labour/features/orders/data/orders_repository.dart';
import 'package:pak_labour/features/payments/presentation/screens/direct_milestone_payment_screen.dart';
import 'package:pak_labour/features/worker/presentation/screens/worker_payment_methods_screen.dart';
import 'package:pak_labour/shared/models/marketplace_models.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockOrdersRepository extends Mock implements OrdersRepository {}

class MockCommsRepository extends Mock implements CommsRepository {}

class MockChatSyncService extends Mock implements ChatSyncService {}

class MockChatLocalStore extends Mock implements ChatLocalStore {}

class MockSecureStorageService extends Mock implements SecureStorageService {}

class _TestAuthController extends AuthController {
  _TestAuthController(super.repo, AppUser user) {
    state = AuthState(user: user, initialized: true);
  }
}

Widget _wrap({required Widget child, List<Override> overrides = const []}) {
  return ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      theme: AppTheme.light(),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: child,
    ),
  );
}

void main() {
  const customerUser = AppUser(
    id: 'cust-1',
    fullName: 'Bilal Customer',
    email: 'bilal@paklabour.pk',
    accountType: 'CUSTOMER',
    activeRole: 'CUSTOMER',
    preferredLanguage: 'en',
  );

  const workerUser = AppUser(
    id: 'work-1',
    fullName: 'Ustad Tariq',
    email: 'tariq@paklabour.pk',
    accountType: 'WORKER',
    activeRole: 'WORKER',
    preferredLanguage: 'en',
  );

  group('ChatLocalStore deduplication & reconciliation', () {
    test('reconciles optimistic local message with server message sharing clientMessageId without duplicates', () {
      final raw = [
        {
          'id': 'local_cli-1',
          'clientMessageId': 'cli-1',
          'senderId': 'cust-1',
          'body': 'Assalam o Alaikum',
          'localStatus': 'sending',
          'createdAt': '2026-12-17T06:00:00.000Z',
        },
        {
          'id': 'srv-msg-1',
          'clientMessageId': 'cli-1',
          'senderId': 'cust-1',
          'body': 'Assalam o Alaikum',
          'isRead': false,
          'createdAt': '2026-12-17T06:00:01.000Z',
        },
        // Duplicate realtime echo with same server id
        {
          'id': 'srv-msg-1',
          'clientMessageId': 'cli-1',
          'senderId': 'cust-1',
          'body': 'Assalam o Alaikum',
          'isRead': false,
          'createdAt': '2026-12-17T06:00:01.000Z',
        },
      ];

      final deduped = ChatLocalStore.sortAndDedupeMessages(raw);
      expect(deduped.length, 1);
      expect(deduped.first['id'], 'srv-msg-1');
    });

    test('reconciles when realtime event arrives BEFORE optimistic local entry', () {
      final raw = [
        {
          'id': 'srv-msg-2',
          'clientMessageId': 'cli-2',
          'senderId': 'cust-1',
          'body': 'Second message',
          'createdAt': '2026-12-17T06:05:00.000Z',
        },
        {
          'id': 'local_cli-2',
          'clientMessageId': 'cli-2',
          'senderId': 'cust-1',
          'body': 'Second message',
          'createdAt': '2026-12-17T06:04:59.000Z',
        },
      ];

      final deduped = ChatLocalStore.sortAndDedupeMessages(raw);
      expect(deduped.length, 1);
    });
  });

  group('Direct Payment Models & Screens', () {
    test('DirectPaymentModel parses manual confirmation and audit trail', () {
      final p = DirectPaymentModel.fromJson({
        'id': 'dp-1',
        'amountPkr': 25000,
        'method': 'JAZZCASH',
        'status': 'CONFIRMED',
        'transactionRef': 'TID-12345',
        'confirmationMethod': 'MANUAL_WORKER_CONFIRMATION',
        'auditLogs': [
          {'id': 'a1', 'actorRole': 'CUSTOMER', 'fromStatus': 'UNPAID', 'toStatus': 'PAYMENT_REPORTED'},
          {'id': 'a2', 'actorRole': 'WORKER', 'fromStatus': 'PAYMENT_REPORTED', 'toStatus': 'CONFIRMED'},
        ],
      });

      expect(p.isManuallyConfirmed, isTrue);
      expect(p.transactionRef, 'TID-12345');
      expect(p.auditLogs.length, 2);
    });

    testWidgets('DirectMilestonePaymentScreen displays worker details, Copy, Open JazzCash/Easypaisa, and Payment Sent',
        (tester) async {
      final mockOrders = MockOrdersRepository();
      when(() => mockOrders.fetchOrderDetail('ord-1')).thenAnswer(
        (_) async => const OrderModel(
          id: 'ord-1',
          orderRef: 'PL-ORD-1',
          jobTitle: 'Bathroom Plumbing',
          customerName: 'Bilal Customer',
          workerName: 'Ustad Tariq',
          agreedAmountPkr: 15000,
          platformCommissionPkr: 0,
          orderStatus: 'ACTIVE',
          milestones: [
            MilestoneModel(
              id: 'ms-1',
              sequenceNumber: 1,
              title: 'Pipe Fitting',
              description: 'Complete bathroom pipes',
              amountPkr: 15000,
              status: 'APPROVED',
              revisionCount: 0,
              maxRevisions: 3,
            ),
          ],
        ),
      );
      when(() => mockOrders.fetchOrderPaymentMethods('ord-1')).thenAnswer(
        (_) async => (
          workerName: 'Ustad Tariq',
          methods: const [
            WorkerPaymentMethodModel(
              id: 'pm-1',
              method: 'JAZZCASH',
              accountTitle: 'Tariq Mahmood',
              accountNumber: '03001234567',
              isDefault: true,
              ownershipConfirmed: true,
            ),
          ],
        ),
      );

      await tester.pumpWidget(
        _wrap(
          overrides: [ordersRepositoryProvider.overrideWithValue(mockOrders)],
          child: const DirectMilestonePaymentScreen(orderId: 'ord-1', milestoneId: 'ms-1'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Bathroom Plumbing'), findsOneWidget);
      expect(find.text('1. Pipe Fitting'), findsOneWidget);
      expect(find.text('Ustad Tariq'), findsOneWidget);
      expect(find.text('Copy Account Number (03001234567)'), findsOneWidget);
      expect(find.text('JazzCash App'), findsOneWidget);
      expect(find.text('Easypaisa App'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Payment Sent'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Payment Instructions'), findsOneWidget);
      expect(find.text('Payment Sent'), findsOneWidget);
    });

    testWidgets('WorkerPaymentMethodsScreen shows saved JazzCash method and security notice', (tester) async {
      final mockOrders = MockOrdersRepository();
      when(() => mockOrders.fetchWorkerPaymentMethods()).thenAnswer(
        (_) async => const [
          WorkerPaymentMethodModel(
            id: 'pm-1',
            method: 'JAZZCASH',
            accountTitle: 'Ustad Tariq',
            accountNumber: '03001234567',
            isDefault: true,
            ownershipConfirmed: true,
          ),
        ],
      );

      await tester.pumpWidget(
        _wrap(
          overrides: [ordersRepositoryProvider.overrideWithValue(mockOrders)],
          child: const WorkerPaymentMethodsScreen(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('JazzCash'), findsOneWidget);
      expect(find.text('Ustad Tariq'), findsOneWidget);
      expect(find.text('03001234567'), findsOneWidget);
      expect(find.textContaining('PIN, password, or OTP'), findsOneWidget);
    });

    testWidgets('OrderDetailMilestonesScreen shows worker Confirm & Not Received buttons and locked milestone 2',
        (tester) async {
      final mockAuth = MockAuthRepository();
      final mockOrders = MockOrdersRepository();
      when(() => mockOrders.fetchOrderDetail('ord-1')).thenAnswer(
        (_) async => const OrderModel(
          id: 'ord-1',
          orderRef: 'PL-ORD-1',
          jobTitle: 'Wall Plastering',
          customerName: 'Bilal Customer',
          workerName: 'Ustad Tariq',
          agreedAmountPkr: 30000,
          platformCommissionPkr: 0,
          orderStatus: 'ACTIVE',
          paymentStatus: 'PAYMENT_REPORTED',
          milestones: [
            MilestoneModel(
              id: 'ms-1',
              sequenceNumber: 1,
              title: 'Phase 1',
              description: 'Base coat',
              amountPkr: 15000,
              status: 'APPROVED',
              paymentStatus: 'PAYMENT_REPORTED',
              revisionCount: 0,
              maxRevisions: 3,
            ),
            MilestoneModel(
              id: 'ms-2',
              sequenceNumber: 2,
              title: 'Phase 2',
              description: 'Finishing coat',
              amountPkr: 15000,
              status: 'DRAFT',
              paymentStatus: 'UNPAID',
              revisionCount: 0,
              maxRevisions: 3,
            ),
          ],
        ),
      );
      when(() => mockOrders.fetchOrderPayments('ord-1')).thenAnswer(
        (_) async => const [
          DirectPaymentModel(
            id: 'dp-1',
            milestoneId: 'ms-1',
            amountPkr: 15000,
            method: 'EASYPAISA',
            status: 'PAYMENT_REPORTED',
            transactionRef: 'EP-8899',
          ),
        ],
      );

      await tester.pumpWidget(
        _wrap(
          overrides: [
            authControllerProvider.overrideWith((_) => _TestAuthController(mockAuth, workerUser)),
            ordersRepositoryProvider.overrideWithValue(mockOrders),
          ],
          child: const OrderDetailMilestonesScreen(orderId: 'ord-1'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Confirm Payment Received'), findsOneWidget);
      expect(find.text('Report Payment Not Received'), findsOneWidget);
      await tester.scrollUntilVisible(find.textContaining('Locked until the previous milestone'), 200);
      expect(find.textContaining('Locked until the previous milestone'), findsOneWidget);
    });
  });

  group('ChatRoomScreen single-send & voice UI', () {
    testWidgets('displays mic button when empty, switches to send on typing, and creates 1 bubble on send',
        (tester) async {
      final mockAuth = MockAuthRepository();
      final mockSync = MockChatSyncService();
      final mockLocal = MockChatLocalStore();
      final mockStorage = MockSecureStorageService();

      when(() => mockStorage.getAccessToken()).thenAnswer((_) async => null);
      when(() => mockSync.loadCachedMessages('cust-1', 'conv-1')).thenAnswer((_) async => []);
      when(() => mockSync.flushOutbox('cust-1')).thenAnswer((_) async {});
      when(() => mockSync.syncConversation('cust-1', 'conv-1')).thenAnswer((_) async => []);
      when(
        () => mockSync.sendOrQueueMessage(
          userId: 'cust-1',
          conversationId: 'conv-1',
          body: 'Salam',
          messageType: 'TEXT',
        ),
      ).thenAnswer(
        (_) async => (
          messages: [
            {
              'id': 'msg-1',
              'clientMessageId': 'cli-1',
              'conversationId': 'conv-1',
              'senderId': 'cust-1',
              'messageType': 'TEXT',
              'body': 'Salam',
              'localStatus': 'sent',
              'createdAt': '2026-12-17T06:00:00.000Z',
            }
          ],
          optimistic: <String, dynamic>{},
        ),
      );

      await tester.pumpWidget(
        _wrap(
          overrides: [
            authControllerProvider.overrideWith((_) => _TestAuthController(mockAuth, customerUser)),
            chatSyncServiceProvider.overrideWithValue(mockSync),
            chatLocalStoreProvider.overrideWithValue(mockLocal),
            secureStorageProvider.overrideWithValue(mockStorage),
          ],
          child: const ChatRoomScreen(conversationId: 'conv-1', title: 'Ustad Tariq'),
        ),
      );
      await tester.pumpAndSettle();

      // Microphone button shown when input is empty
      expect(find.byIcon(Icons.mic), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'Salam');
      await tester.pump();
      expect(find.byIcon(Icons.send), findsOneWidget);

      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();

      expect(find.text('Salam'), findsOneWidget);
    });
  });
}
