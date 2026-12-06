import 'package:flutter/material.dart';
import '../../app/theme/app_theme.dart';

class LabourStatusBadge extends StatelessWidget {
  const LabourStatusBadge({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final normalized = status.toUpperCase();
    Color bg = const Color(0xFFF1F5F9);
    Color fg = AppColors.infoSlate;
    IconData icon = Icons.info_outline;

    if (['VERIFIED', 'FUNDED', 'APPROVED', 'PAYMENT_RELEASED', 'COMPLETED', 'SUCCEEDED']
        .contains(normalized)) {
      bg = AppColors.successSoft;
      fg = AppColors.successGreen;
      icon = Icons.check_circle_outline;
    } else if (['PENDING', 'AWAITING_FUNDING', 'SUBMITTED', 'UNDER_REVIEW', 'IN_PROGRESS', 'PROCESSING']
        .contains(normalized)) {
      bg = AppColors.warningSoft;
      fg = AppColors.warningAmber;
      icon = Icons.schedule;
    } else if (['REJECTED', 'FAILED', 'DISPUTED', 'CANCELLED', 'REVISION_REQUESTED']
        .contains(normalized)) {
      bg = AppColors.errorSoft;
      fg = AppColors.errorRed;
      icon = Icons.warning_amber_rounded;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: fg),
          const SizedBox(width: 5),
          Text(
            normalized.replaceAll('_', ' '),
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: fg),
          ),
        ],
      ),
    );
  }
}

class LabourErrorBanner extends StatelessWidget {
  const LabourErrorBanner({super.key, required this.message, this.onRetry});

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.errorSoft,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.errorRed.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.error_outline, color: AppColors.errorRed, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  message,
                  style: const TextStyle(color: AppColors.errorRed, fontSize: 14, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          if (onRetry != null) ...[
            const SizedBox(height: 8),
            TextButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Try Again'),
            ),
          ]
        ],
      ),
    );
  }
}

class LabourEmptyView extends StatelessWidget {
  const LabourEmptyView({super.key, required this.title, required this.subtitle, this.icon = Icons.inbox_outlined});

  final String title;
  final String subtitle;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: AppColors.textSecondary),
            const SizedBox(height: 12),
            Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700), textAlign: TextAlign.center),
            const SizedBox(height: 6),
            Text(subtitle, style: const TextStyle(fontSize: 14, color: AppColors.textSecondary), textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }
}

Future<bool> showLabourConfirmDialog({
  required BuildContext context,
  required String title,
  required String explanation,
  required String confirmLabel,
  bool destructive = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      content: Text(explanation, style: const TextStyle(fontSize: 15)),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(ctx).pop(false),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            minimumSize: const Size(120, 48),
            backgroundColor: destructive ? AppColors.errorRed : AppColors.primaryNavy,
          ),
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return result ?? false;
}
