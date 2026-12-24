import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/theme/app_theme.dart';

/// Legacy gateway checkout screen replaced by 0% fee Direct P2P payments.
class MilestoneCheckoutScreen extends StatelessWidget {
  const MilestoneCheckoutScreen({
    super.key,
    required this.milestoneId,
    this.orderId,
    this.orderTitle = 'Construction Order',
    required this.milestoneTitle,
    required this.amountPkr,
  });

  final String milestoneId;
  final String? orderId;
  final String orderTitle;
  final String milestoneTitle;
  final double amountPkr;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Direct Zero-Fee Payment')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Icon(Icons.verified_user, size: 48, color: AppColors.successGreen),
                  const SizedBox(height: 12),
                  const Text(
                    '0% Platform Fee — Pay Directly',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.primaryNavy),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Pak-Labour does not collect fees or hold customer money. Pay the worker directly via JazzCash, Easypaisa, Raast, Bank Transfer, or Cash from the order screen.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 14, color: Colors.black87),
                  ),
                  const SizedBox(height: 20),
                  ElevatedButton(
                    onPressed: () {
                      if (orderId != null && orderId!.isNotEmpty) {
                        context.go('/orders/$orderId');
                      } else if (context.canPop()) {
                        context.pop();
                      } else {
                        context.go('/');
                      }
                    },
                    child: const Text('Open Order to Pay Directly'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
