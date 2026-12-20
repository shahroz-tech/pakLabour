import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/widgets/labour_widgets.dart';

class OnboardingScreen extends ConsumerWidget {
  const OnboardingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final currentLocale = ref.watch(localeProvider);

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'en', label: Text('English')),
                      ButtonSegment(value: 'ur', label: Text('اردو')),
                    ],
                    selected: {currentLocale.languageCode},
                    onSelectionChanged: (sel) {
                      ref.read(localeProvider.notifier).state = Locale(sel.first);
                    },
                  ),
                ],
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: AppColors.border),
                ),
                child: const PakLabourLogo(size: 112),
              ),
              const SizedBox(height: 24),
              Text(
                l10n.t('app_name'),
                style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: AppColors.primaryNavy),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 10),
              Text(
                l10n.t('tagline'),
                style: const TextStyle(fontSize: 16, color: AppColors.textSecondary, height: 1.4),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 24),
              const _FeaturePoint(
                icon: Icons.verified_user_outlined,
                text: 'Clear step-by-step milestones before any payment is released.',
              ),
              const SizedBox(height: 10),
              const _FeaturePoint(
                icon: Icons.payments_outlined,
                text: 'Pay and withdraw easily in PKR with Easypaisa & JazzCash.',
              ),
              const Spacer(),
              ElevatedButton(
                onPressed: () => pushOnce(context, '/register'),
                child: Text(l10n.t('create_account')),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () => pushOnce(context, '/login'),
                child: Text(l10n.t('sign_in')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FeaturePoint extends StatelessWidget {
  const _FeaturePoint({required this.icon, required this.text});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, color: AppColors.accentAmber, size: 24),
        const SizedBox(width: 12),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 14, color: AppColors.textPrimary))),
      ],
    );
  }
}
