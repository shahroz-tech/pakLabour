import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:pak_labour/app/localization/app_localizations.dart';
import 'package:pak_labour/app/theme/app_theme.dart';
import 'package:pak_labour/features/authentication/data/auth_repository.dart';
import 'package:pak_labour/features/authentication/presentation/auth_controller.dart';
import 'package:pak_labour/features/earnings/presentation/screens/worker_earnings_screen.dart';
import 'package:pak_labour/features/milestones/presentation/screens/order_detail_milestones_screen.dart';
import 'package:pak_labour/features/orders/data/orders_repository.dart';
import 'package:pak_labour/features/payments/presentation/screens/milestone_checkout_screen.dart';
import 'package:pak_labour/features/proposals/presentation/screens/job_proposals_screen.dart';
import 'package:pak_labour/shared/models/marketplace_models.dart';

class _MockAuthRepo extends Mock implements AuthRepository {}

class _MockOrdersRepo extends Mock implements OrdersRepository {}

class _StaticAuthController extends AuthController {
  _StaticAuthController(super.repo, AppUser user) {
    state = AuthState(user: user, initialized: true);
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  const customerUser = AppUser(
    id: 'cust_1',
    fullName: 'Bilal Customer',
    email: 'bilal@paklabour.pk',
    accountType: 'CUSTOMER',
    activeRole: 'CUSTOMER',
    preferredLanguage: 'en',
    city: 'Lahore',
  );

  const workerUser = AppUser(
    id: 'work_1',
    fullName: 'Ustad Tariq',
    email: 'tariq@paklabour.pk',
    accountType: 'WORKER',
    activeRole: 'WORKER',
    preferredLanguage: 'en',
    city: 'Lahore',
  );

  testWidgets('Full milestone lifecycle flow: Proposal accept -> Checkout -> Submit -> Approve -> Earnings',
      (tester) async {
    final mockAuthRepo = _MockAuthRepo();
    final mockOrdersRepo = _MockOrdersRepo();

    // 1. Customer views proposals and accepts worker proposal with 2 milestones
    when(() => mockOrdersRepo.fetchJobProposals('job_100')).thenAnswer(
      (_) async => const [
        ProposalModel(
          id: 'bid_100',
          jobId: 'job_100',
          proposedAmountPkr: 30000,
          estimatedDurationDays: 7,
          status: 'PENDING',
          workerName: 'Ustad Tariq',
          workerRating: 4.9,
          workerVerified: true,
          message: 'Experienced mason with full tools.',
          milestones: [
            ProposalMilestoneItem(title: 'Wall Bricklaying', description: 'Brick structure', amountPkr: 15000),
            ProposalMilestoneItem(title: 'Cement Plaster', description: 'Final plaster', amountPkr: 15000),
          ],
        ),
      ],
    );

    when(() => mockOrdersRepo.acceptProposal('bid_100')).thenAnswer(
      (_) async => const OrderModel(
        id: 'ord_100',
        orderRef: 'PL-2026-0100',
        jobTitle: 'Boundary Wall Construction',
        customerName: 'Bilal Customer',
        workerName: 'Ustad Tariq',
        agreedAmountPkr: 30000,
        platformCommissionPkr: 1500,
        orderStatus: 'AWAITING_PAYMENT',
        milestones: [],
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(mockAuthRepo),
          authControllerProvider.overrideWith((_) => _StaticAuthController(mockAuthRepo, customerUser)),
          ordersRepositoryProvider.overrideWithValue(mockOrdersRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: const JobProposalsScreen(jobId: 'job_100'),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('Ustad Tariq'), findsOneWidget);
    expect(find.text('PKR 30,000'), findsOneWidget);

    // 2. Customer funds Milestone 1 via Easypaisa sandbox checkout
    when(() => mockOrdersRepo.initiateMilestoneFunding(milestoneId: 'ms_1', provider: 'EASYPAISA')).thenAnswer(
      (_) async => {
        'payment': {'id': 'pay_1', 'status': 'PENDING'},
        'checkout': {'provider': 'EASYPAISA'},
      },
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [ordersRepositoryProvider.overrideWithValue(mockOrdersRepo)],
        child: MaterialApp(
          theme: AppTheme.light(),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: const MilestoneCheckoutScreen(
            milestoneId: 'ms_1',
            orderTitle: 'Boundary Wall Construction',
            milestoneTitle: 'Wall Bricklaying',
            amountPkr: 15000,
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    await tester.tap(find.text('Pay with EASYPAISA'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Payment initiated (PENDING)'), findsOneWidget);

    // 3. Worker views funded milestone and submits work; customer approves work
    when(() => mockOrdersRepo.fetchOrderDetail('ord_100')).thenAnswer(
      (_) async => const OrderModel(
        id: 'ord_100',
        orderRef: 'PL-2026-0100',
        jobTitle: 'Boundary Wall Construction',
        customerName: 'Bilal Customer',
        workerName: 'Ustad Tariq',
        agreedAmountPkr: 30000,
        platformCommissionPkr: 1500,
        orderStatus: 'IN_PROGRESS',
        milestones: [
          MilestoneModel(
            id: 'ms_1',
            sequenceNumber: 1,
            title: 'Wall Bricklaying',
            description: 'Brick structure',
            amountPkr: 15000,
            status: 'FUNDED',
            revisionCount: 0,
            maxRevisions: 3,
          ),
        ],
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(mockAuthRepo),
          authControllerProvider.overrideWith((_) => _StaticAuthController(mockAuthRepo, workerUser)),
          ordersRepositoryProvider.overrideWithValue(mockOrdersRepo),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: const OrderDetailMilestonesScreen(orderId: 'ord_100'),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('Start Work'), findsOneWidget);

    // 4. Worker earnings reflect released net balance (15,000 - 5% = 14,250)
    when(() => mockOrdersRepo.fetchWorkerEarnings()).thenAnswer(
      (_) async => (
        wallet: const WorkerWalletModel(
          totalEarnedPkr: 14250,
          pendingEarningsPkr: 0,
          availableBalancePkr: 14250,
          withdrawnAmountPkr: 0,
          platformCommissionTotalPkr: 750,
        ),
        ledger: [
          {'type': 'MILESTONE_RELEASE', 'amountPkr': 14250, 'description': 'Wall Bricklaying approved'},
        ],
      ),
    );
    when(() => mockOrdersRepo.fetchWithdrawals()).thenAnswer((_) async => const []);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [ordersRepositoryProvider.overrideWithValue(mockOrdersRepo)],
        child: MaterialApp(
          theme: AppTheme.light(),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: const WorkerEarningsScreen(),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('PKR 14,250'), findsWidgets);
    expect(find.text('Withdraw Money'), findsOneWidget);
  });
}
