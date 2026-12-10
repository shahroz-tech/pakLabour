import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../core/widgets/location_picker.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../projects/data/marketplace_repository.dart';

/// Worker settings for nearby job alerts: enable/disable, how far away to
/// receive alerts (radius), preferred categories and the work location used
/// for distance-based matching.
class JobAlertsScreen extends ConsumerStatefulWidget {
  const JobAlertsScreen({super.key});

  @override
  ConsumerState<JobAlertsScreen> createState() => _JobAlertsScreenState();
}

class _JobAlertsScreenState extends ConsumerState<JobAlertsScreen> {
  static const _radiusOptions = [5, 10, 20, 30, 50, 100];

  bool _loading = true;
  bool _saving = false;
  String? _error;

  bool _alertsEnabled = true;
  int _radiusKm = 20;
  final Set<String> _categoryIds = {};
  LocationResult? _location;

  List<CategoryModel> _categories = [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    try {
      final repo = ref.read(marketplaceRepositoryProvider);
      final results = await Future.wait([repo.fetchMyWorkerProfile(), repo.fetchCategories()]);
      final profile = results[0] as MyWorkerProfile;
      if (!mounted) return;
      setState(() {
        _alertsEnabled = profile.jobAlertsEnabled;
        _radiusKm = _radiusOptions.contains(profile.serviceRadiusKm) ? profile.serviceRadiusKm : 20;
        _categoryIds
          ..clear()
          ..addAll(profile.alertCategoryIds);
        if (profile.hasLocation) {
          _location = LocationResult(latitude: profile.latitude!, longitude: profile.longitude!);
        }
        _categories = results[1] as List<CategoryModel>;
        _loading = false;
      });
    } catch (err) {
      if (mounted) {
        setState(() {
          _error = err.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(marketplaceRepositoryProvider).updateWorkerProfile(
            jobAlertsEnabled: _alertsEnabled,
            serviceRadiusKm: _radiusKm,
            alertCategoryIds: _categoryIds.toList(),
            latitude: _location?.latitude,
            longitude: _location?.longitude,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Job alert settings saved.')),
      );
    } catch (err) {
      if (mounted) setState(() => _error = err.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Job Alerts & Radius')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(AppSpacing.md),
              children: [
                if (_error != null) ...[
                  LabourErrorBanner(message: _error!, onRetry: _load),
                  const SizedBox(height: 12),
                ],
                Card(
                  child: SwitchListTile(
                    value: _alertsEnabled,
                    onChanged: (v) => setState(() => _alertsEnabled = v),
                    title: const Text('Nearby Job Alerts', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: const Text('Get notified when a matching job is posted close to you.'),
                  ),
                ),
                const SizedBox(height: 14),

                const Text('How far can you travel for work?',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _radiusOptions
                      .map((km) => ChoiceChip(
                            label: Text('$km km'),
                            selected: _radiusKm == km,
                            onSelected: _alertsEnabled ? (_) => setState(() => _radiusKm = km) : null,
                          ))
                      .toList(),
                ),
                const SizedBox(height: 16),

                const Text('Your Work Location',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text(
                  'Used only to measure distance to new jobs. Your exact address is never shown to customers.',
                  style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 8),
                LocationPickerField(
                  label: 'Work Location',
                  value: _location,
                  onChanged: (res) => setState(() => _location = res),
                ),
                const SizedBox(height: 16),

                const Text('Preferred Job Categories (optional)',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                const Text(
                  'Leave empty to receive alerts for all categories.',
                  style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: _categories
                      .map((c) => FilterChip(
                            label: Text(c.name),
                            selected: _categoryIds.contains(c.id),
                            onSelected: (sel) => setState(() {
                              if (sel) {
                                _categoryIds.add(c.id);
                              } else {
                                _categoryIds.remove(c.id);
                              }
                            }),
                          ))
                      .toList(),
                ),
                const SizedBox(height: 24),
                ElevatedButton(
                  onPressed: _saving ? null : _save,
                  child: Text(_saving ? 'Saving...' : 'Save Settings'),
                ),
              ],
            ),
    );
  }
}
