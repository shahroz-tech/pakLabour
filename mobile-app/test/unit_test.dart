import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pak_labour/app/localization/app_localizations.dart';
import 'package:pak_labour/core/errors/api_exception.dart';
import 'package:pak_labour/core/network/dio_client.dart';
import 'package:pak_labour/core/utils/currency_formatter.dart';
import 'package:pak_labour/core/utils/validators.dart';
import 'package:pak_labour/shared/models/marketplace_models.dart';

void main() {
  group('AppValidators — Pakistani Inputs & Milestones', () {
    test('accepts valid 03XXXXXXXXX and +923XXXXXXXXX phone numbers', () {
      expect(AppValidators.validatePakistaniPhone('03001234567'), isNull);
      expect(AppValidators.validatePakistaniPhone('+923001234567'), isNull);
      expect(AppValidators.validatePakistaniPhone('0300-1234567'), isNull);
      expect(AppValidators.validatePakistaniPhone('0300 1234567'), isNull);
    });

    test('rejects invalid or empty Pakistani phone numbers', () {
      expect(AppValidators.validatePakistaniPhone(''), isNotNull);
      expect(AppValidators.validatePakistaniPhone('12345'), isNotNull);
      expect(AppValidators.validatePakistaniPhone('04235761234'), isNotNull);
    });

    test('validates email format', () {
      expect(AppValidators.validateEmail('mason@paklabour.pk'), isNull);
      expect(AppValidators.validateEmail('invalid-email'), isNotNull);
    });

    test('validates minimum password length of 8 characters', () {
      expect(AppValidators.validatePassword('Pass123!'), isNull);
      expect(AppValidators.validatePassword('1234567'), isNotNull);
    });

    test('validates milestone amounts sum equals agreed proposal price', () {
      expect(
        AppValidators.validateMilestoneAmountsMatch(
          totalAmount: 50000,
          milestoneAmounts: [20000, 30000],
        ),
        isTrue,
      );
      expect(
        AppValidators.validateMilestoneAmountsMatch(
          totalAmount: 50000,
          milestoneAmounts: [20000, 25000],
        ),
        isFalse,
      );
      expect(
        AppValidators.validateMilestoneAmountsMatch(
          totalAmount: 50000,
          milestoneAmounts: [],
        ),
        isFalse,
      );
    });
  });

  group('OrderModel & CurrencyFormatter — PKR Ledger Math', () {
    test('computes paid, reported and remaining amounts accurately', () {
      final order = OrderModel.fromJson({
        'id': 'ord_1',
        'orderRef': 'PL-2026-0001',
        'agreedAmountPkr': 45000,
        'platformCommissionPkr': 2250,
        'orderStatus': 'IN_PROGRESS',
        'job': {'title': 'Kitchen Tile & Grout Work'},
        'customer': {
          'user': {'fullName': 'Bilal Ahmed'}
        },
        'worker': {
          'user': {'fullName': 'Ustad Tariq'}
        },
        'milestones': [
          {
            'id': 'ms_1',
            'sequenceNumber': 1,
            'title': 'Floor Levelling',
            'description': 'Prepare kitchen floor',
            'amountPkr': 15000,
            'status': 'APPROVED',
            'paymentStatus': 'CONFIRMED',
            'revisionCount': 0,
            'maxRevisions': 3,
          },
          {
            'id': 'ms_2',
            'sequenceNumber': 2,
            'title': 'Tile Laying',
            'description': 'Install porcelain tiles',
            'amountPkr': 20000,
            'status': 'SUBMITTED',
            'paymentStatus': 'PAYMENT_REPORTED',
            'revisionCount': 0,
            'maxRevisions': 3,
          },
          {
            'id': 'ms_3',
            'sequenceNumber': 3,
            'title': 'Final Grout & Cleaning',
            'description': 'Grouting and inspection',
            'amountPkr': 10000,
            'status': 'IN_PROGRESS',
            'paymentStatus': 'UNPAID',
            'revisionCount': 0,
            'maxRevisions': 3,
          },
        ],
      });

      expect(order.milestones.length, 3);
      expect(order.paidAmountPkr, 15000);
      expect(order.reportedAmountPkr, 20000);
      expect(order.remainingAmountPkr, 30000);
    });

    test('formats PKR amounts clearly', () {
      expect(CurrencyFormatter.formatPkr(25000), 'PKR 25,000');
    });
  });

  group('AppLocalizations — English & Simple Urdu Support', () {
    test('supports en and ur locales with non-empty everyday labels', () {
      expect(AppLocalizations.supportedLocales.map((l) => l.languageCode), ['en', 'ur']);

      final en = AppLocalizations(const Locale('en'));
      final ur = AppLocalizations(const Locale('ur'));

      expect(en.isUrdu, isFalse);
      expect(ur.isUrdu, isTrue);
      expect(en.t('send_your_price'), 'Send Your Price');
      expect(ur.t('send_your_price'), isNot('send_your_price'));
      expect(ur.t('withdraw_money'), isNot('withdraw_money'));
    });
  });

  group('DioClient.mapError', () {
    test('maps backend error payload to ApiException with code and status', () {
      final req = RequestOptions(path: '/api/v1/auth/login');
      final dioErr = DioException(
        requestOptions: req,
        type: DioExceptionType.badResponse,
        response: Response(
          requestOptions: req,
          statusCode: 503,
          data: {
            'success': false,
            'error': {
              'code': 'PROVIDER_NOT_CONFIGURED',
              'message': 'Easypaisa merchant credentials are not configured.',
            },
          },
        ),
      );

      final mapped = DioClient.mapError(dioErr);
      expect(mapped, isA<ApiException>());
      expect(mapped.statusCode, 503);
      expect(mapped.code, 'PROVIDER_NOT_CONFIGURED');
      expect(mapped.message, 'Easypaisa merchant credentials are not configured.');
    });
  });
}
