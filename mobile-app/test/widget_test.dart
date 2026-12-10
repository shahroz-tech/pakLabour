import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:pak_labour/app/localization/app_localizations.dart';
import 'package:pak_labour/app/theme/app_theme.dart';
import 'package:pak_labour/features/authentication/data/auth_repository.dart';
import 'package:pak_labour/features/authentication/presentation/auth_controller.dart';
import 'package:pak_labour/features/authentication/presentation/screens/login_screen.dart';
import 'package:pak_labour/features/authentication/presentation/screens/register_screen.dart';
import 'package:pak_labour/features/customer/presentation/screens/customer_home_screen.dart';
import 'package:pak_labour/features/earnings/presentation/screens/worker_earnings_screen.dart';
import 'package:pak_labour/features/milestones/presentation/screens/order_detail_milestones_screen.dart';
import 'package:pak_labour/features/orders/data/orders_repository.dart';
import 'package:pak_labour/features/payments/presentation/screens/milestone_checkout_screen.dart';
import 'package:pak_labour/features/projects/data/marketplace_repository.dart';
import 'package:pak_labour/features/proposals/presentation/screens/submit_proposal_screen.dart';
import 'package:pak_labour/features/worker/presentation/screens/worker_home_screen.dart';
import 'package:pak_labour/shared/models/marketplace_models.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

class MockMarketplaceRepository extends Mock implements MarketplaceRepository {}

class MockOrdersRepository extends Mock implements OrdersRepository {}

class _PreloadedAuthController extends AuthController {
  _PreloadedAuthController(super.repo, AppUser initialUser) {
    state = AuthState(user: initialUser, initialized: true);
  }
}

Widget _wrapWithProviders({
  required Widget child,
  List<Override> overrides = const [],
}) {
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
  late MockAuthRepository mockAuthRepo;
  late MockMarketplaceRepository mockMarketRepo;
  late MockOrdersRepository mockOrdersRepo;

  const customerUser = AppUser(
    id: 'user_cust_1',
    fullName: 'Bilal Customer',
    email: 'bilal@paklabour.pk',
    phone: '+923001112233',
    accountType: 'CUSTOMER',
    activeRole: 'CUSTOMER',
    preferredLanguage: 'en',
    city: 'Lahore',
  );

  const workerUser = AppUser(
    id: 'user_work_1',
    fullName: 'Ustad Tariq',
    email: 'tariq@paklabour.pk',
    phone: '+923211112233',
    accountType: 'WORKER',
    activeRole: 'WORKER',
    preferredLanguage: 'en',
    city: 'Lahore',
    workerVerificationStatus: 'PENDING',
  );

  setUp(() {
    mockAuthRepo = MockAuthRepository();
    mockMarketRepo = MockMarketplaceRepository();
    mockOrdersRepo = MockOrdersRepository();
  });

  testWidgets('LoginScreen validates empty fields and displays sign-in controls', (tester) async {
    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [authRepositoryProvider.overrideWithValue(mockAuthRepo)],
        child: const LoginScreen(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Email or Mobile Number (03XXXXXXXXX)'), findsOneWidget);
    expect(find.text('Sign In'), findsWidgets);

    await tester.tap(find.widgetWithText(ElevatedButton, 'Sign In'));
    await tester.pumpAndSettle();

    expect(find.text('Please enter your email or mobile number.'), findsOneWidget);
    expect(find.text('Please enter your password.'), findsOneWidget);
  });

  testWidgets('RegisterScreen allows selecting Customer or Worker role and Pakistani cities', (tester) async {
    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [authRepositoryProvider.overrideWithValue(mockAuthRepo)],
        child: const RegisterScreen(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('I need construction work done (Customer)'), findsOneWidget);
    expect(find.text('I provide construction services (Worker)'), findsOneWidget);

    await tester.tap(find.text('I provide construction services (Worker)'));
    await tester.pump();
    expect(find.text('Lahore'), findsWidgets);
  });

  testWidgets('CustomerHomeScreen displays categories, Post a Job button, and active orders', (tester) async {
    when(() => mockMarketRepo.fetchCategories()).thenAnswer(
      (_) async => const [CategoryModel(id: 'cat_1', name: 'Masonry', slug: 'masonry')],
    );
    when(() => mockMarketRepo.fetchRecommendedWorkers(city: 'Lahore')).thenAnswer(
      (_) async => const [],
    );
    when(() => mockOrdersRepo.fetchMyOrders()).thenAnswer(
      (_) async => const [
        OrderModel(
          id: 'ord_1',
          orderRef: 'PL-1001',
          jobTitle: 'Room Plastering',
          customerName: 'Bilal Customer',
          workerName: 'Ustad Tariq',
          agreedAmountPkr: 30000,
          platformCommissionPkr: 1500,
          orderStatus: 'IN_PROGRESS',
          milestones: [],
        ),
      ],
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [
          authRepositoryProvider.overrideWithValue(mockAuthRepo),
          authControllerProvider.overrideWith((_) => _PreloadedAuthController(mockAuthRepo, customerUser)),
          marketplaceRepositoryProvider.overrideWithValue(mockMarketRepo),
          ordersRepositoryProvider.overrideWithValue(mockOrdersRepo),
        ],
        child: const CustomerHomeScreen(),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('Post a Job'), findsOneWidget);
    expect(find.text('Masonry'), findsOneWidget);
    expect(find.text('Room Plastering'), findsOneWidget);
  });

  testWidgets('WorkerHomeScreen shows verification banner, available balance, and open jobs', (tester) async {
    when(() => mockMarketRepo.searchJobs(city: 'Lahore')).thenAnswer(
      (_) async => const [
        JobPosting(
          id: 'job_1',
          title: 'Bathroom Plumbing Repair',
          description: 'Replace leakage pipes',
          budgetPkr: 12000,
          city: 'Lahore',
          status: 'OPEN',
          categoryName: 'Plumbing',
          bidsCount: 2,
        ),
      ],
    );
    when(() => mockOrdersRepo.fetchMyOrders()).thenAnswer((_) async => const []);
    when(() => mockOrdersRepo.fetchWorkerEarnings()).thenAnswer(
      (_) async => (
        wallet: const WorkerWalletModel(
          totalEarnedPkr: 40000,
          pendingEarningsPkr: 10000,
          availableBalancePkr: 18500,
          withdrawnAmountPkr: 21500,
          platformCommissionTotalPkr: 2000,
        ),
        ledger: <Map<String, dynamic>>[],
      ),
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [
          authRepositoryProvider.overrideWithValue(mockAuthRepo),
          authControllerProvider.overrideWith((_) => _PreloadedAuthController(mockAuthRepo, workerUser)),
          marketplaceRepositoryProvider.overrideWithValue(mockMarketRepo),
          ordersRepositoryProvider.overrideWithValue(mockOrdersRepo),
        ],
        child: const WorkerHomeScreen(),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.textContaining('Verification: PENDING'), findsOneWidget);
    expect(find.text('PKR 18,500'), findsOneWidget);
    expect(find.text('Bathroom Plumbing Repair'), findsOneWidget);
  });

  testWidgets('SubmitProposalScreen enforces milestone total matching proposal amount', (tester) async {
    tester.view.physicalSize = const Size(900, 2600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    const job = JobPosting(
      id: 'job_1',
      title: 'House Exterior Paint',
      description: '2 coats weather shield',
      budgetPkr: 40000,
      city: 'Rawalpindi',
      status: 'OPEN',
      categoryName: 'Painting',
      bidsCount: 0,
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [ordersRepositoryProvider.overrideWithValue(mockOrdersRepo)],
        child: const SubmitProposalScreen(jobId: 'job_1', job: job),
      ),
    );
    await tester.pumpAndSettle();

    // Pre-filled to 40000; change total price without updating milestone row to trigger mismatch check
    await tester.enterText(find.widgetWithText(TextField, 'Your Total Price (PKR)'), '50000');
    await tester.pump();

    await tester.ensureVisible(find.widgetWithText(ElevatedButton, 'Send Your Price'));
    await tester.tap(find.widgetWithText(ElevatedButton, 'Send Your Price'));
    await tester.pumpAndSettle();

    expect(find.textContaining('must add up to your total price'), findsOneWidget);
  });

  testWidgets('OrderDetailMilestonesScreen shows Approve Completed Work for submitted milestone to customer',
      (tester) async {
    when(() => mockOrdersRepo.fetchOrderDetail('ord_1')).thenAnswer(
      (_) async => const OrderModel(
        id: 'ord_1',
        orderRef: 'PL-2026-0009',
        jobTitle: 'Wall Tiling',
        customerName: 'Bilal Customer',
        workerName: 'Ustad Tariq',
        agreedAmountPkr: 20000,
        platformCommissionPkr: 1000,
        orderStatus: 'IN_PROGRESS',
        milestones: [
          MilestoneModel(
            id: 'ms_1',
            sequenceNumber: 1,
            title: 'Tile Fixing',
            description: 'Fix kitchen tiles cleanly',
            amountPkr: 20000,
            status: 'SUBMITTED',
            revisionCount: 0,
            maxRevisions: 3,
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [
          authRepositoryProvider.overrideWithValue(mockAuthRepo),
          authControllerProvider.overrideWith((_) => _PreloadedAuthController(mockAuthRepo, customerUser)),
          ordersRepositoryProvider.overrideWithValue(mockOrdersRepo),
        ],
        child: const OrderDetailMilestonesScreen(orderId: 'ord_1'),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('1. Tile Fixing'), findsOneWidget);
    expect(find.text('Approve Completed Work'), findsOneWidget);
    expect(find.textContaining('Request Changes'), findsOneWidget);
  });

  testWidgets('MilestoneCheckoutScreen supports Easypaisa/JazzCash choice and shows 503 message cleanly',
      (tester) async {
    when(() => mockOrdersRepo.initiateMilestoneFunding(milestoneId: 'ms_1', provider: 'JAZZCASH')).thenThrow(
      Exception('JazzCash merchant credentials are not configured.'),
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [ordersRepositoryProvider.overrideWithValue(mockOrdersRepo)],
        child: const MilestoneCheckoutScreen(
          milestoneId: 'ms_1',
          orderTitle: 'Electrical Wiring',
          milestoneTitle: 'Phase 1 Conduits',
          amountPkr: 15000,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('PKR 15,000'), findsWidgets);
    await tester.tap(find.text('JazzCash'));
    await tester.pump();
    await tester.tap(find.text('Pay with JAZZCASH'));
    await tester.pumpAndSettle();

    expect(find.textContaining('JazzCash merchant credentials are not configured.'), findsOneWidget);
  });

  testWidgets('WorkerEarningsScreen displays wallet balance, ledger entry, and Withdraw Money action',
      (tester) async {
    when(() => mockOrdersRepo.fetchWorkerEarnings()).thenAnswer(
      (_) async => (
        wallet: const WorkerWalletModel(
          totalEarnedPkr: 50000,
          pendingEarningsPkr: 15000,
          availableBalancePkr: 25000,
          withdrawnAmountPkr: 25000,
          platformCommissionTotalPkr: 2500,
        ),
        ledger: [
          {'type': 'MILESTONE_RELEASE', 'amountPkr': 25000, 'description': 'Milestone 1 released'},
        ],
      ),
    );
    when(() => mockOrdersRepo.fetchWithdrawals()).thenAnswer(
      (_) async => [
        WithdrawalRequestModel(
          id: 'wd_1',
          amountPkr: 10000,
          method: 'EASYPAISA',
          accountNumberMasked: '0300****567',
          status: 'COMPLETED',
          requestedAt: DateTime(2026, 12, 1),
        ),
      ],
    );

    await tester.pumpWidget(
      _wrapWithProviders(
        overrides: [ordersRepositoryProvider.overrideWithValue(mockOrdersRepo)],
        child: const WorkerEarningsScreen(),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('PKR 25,000'), findsWidgets);
    expect(find.text('Withdraw Money'), findsOneWidget);
    expect(find.text('EASYPAISA (0300****567)'), findsOneWidget);
  });
}
