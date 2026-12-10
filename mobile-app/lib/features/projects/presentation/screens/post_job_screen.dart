import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/pakistani_cities.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/image_upload_field.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../core/widgets/location_picker.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../projects/data/marketplace_repository.dart';
import '../../../storage/data/upload_service.dart';

class PostJobScreen extends ConsumerStatefulWidget {
  const PostJobScreen({super.key});

  @override
  ConsumerState<PostJobScreen> createState() => _PostJobScreenState();
}

class _PostJobScreenState extends ConsumerState<PostJobScreen> {
  int _step = 0;
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _areaCtrl = TextEditingController();
  final _budgetMinCtrl = TextEditingController();
  final _budgetMaxCtrl = TextEditingController();
  final _daysCtrl = TextEditingController(text: '14');
  final _workersCountCtrl = TextEditingController(text: '1');

  String _city = 'Lahore';
  String? _selectedCategoryId;
  List<CategoryModel> _categories = [];
  final List<StoredFile> _jobImages = [];
  LocationResult? _location;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      try {
        final cats = await ref.read(marketplaceRepositoryProvider).fetchCategories();
        if (mounted) {
          setState(() {
            _categories = cats;
            if (cats.isNotEmpty) _selectedCategoryId = cats.first.id;
          });
        }
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
      }
    });
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _areaCtrl.dispose();
    _budgetMinCtrl.dispose();
    _budgetMaxCtrl.dispose();
    _daysCtrl.dispose();
    _workersCountCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit({required bool isDraft}) async {
    if (_selectedCategoryId == null) {
      setState(() => _error = 'Please choose a construction category.');
      return;
    }
    final budget = double.tryParse(_budgetMaxCtrl.text.trim()) ?? 0;
    if (budget <= 0) {
      setState(() => _error = 'Please enter a valid budget in PKR.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(marketplaceRepositoryProvider).createJob(
            title: _titleCtrl.text.trim(),
            description: _descCtrl.text.trim(),
            categoryId: _selectedCategoryId!,
            budgetPkr: budget,
            budgetMinPkr: double.tryParse(_budgetMinCtrl.text.trim()),
            city: _city,
            area: _areaCtrl.text.trim(),
            address: _location?.displayText,
            latitude: _location?.latitude,
            longitude: _location?.longitude,
            workersNeeded: int.tryParse(_workersCountCtrl.text.trim()) ?? 1,
            estimatedDurationDays: int.tryParse(_daysCtrl.text.trim()),
            isDraft: isDraft,
            imageUrls: _jobImages.map((f) => f.url).toList(),
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(isDraft ? 'Job draft saved.' : 'Job published! Workers can now send prices.')),
      );
      context.go('/customer/projects');
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _submitting = false});
    }
  }

  @override
  Widget build(BuildContext context) {
    final stepsTotal = 5;
    return Scaffold(
      appBar: AppBar(title: const Text('Post a Job')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              LinearProgressIndicator(value: (_step + 1) / stepsTotal, minHeight: 8),
              const SizedBox(height: 8),
              Text('Step ${_step + 1} of $stepsTotal',
                  style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.textSecondary)),
              const SizedBox(height: 14),
              if (_error != null) ...[
                LabourErrorBanner(message: _error!),
                const SizedBox(height: 12),
              ],
              Expanded(
                child: SingleChildScrollView(
                  child: switch (_step) {
                    0 => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text('What work do you need done?',
                              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _titleCtrl,
                            decoration: const InputDecoration(
                              labelText: 'Job Title (e.g. Bathroom Tile Work)',
                            ),
                          ),
                          const SizedBox(height: 14),
                          const Text('Select Category', style: TextStyle(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: _categories
                                .map((c) => ChoiceChip(
                                      label: Text(c.name),
                                      selected: _selectedCategoryId == c.id,
                                      onSelected: (_) => setState(() => _selectedCategoryId = c.id),
                                    ))
                                .toList(),
                          ),
                          const SizedBox(height: 14),
                          TextField(
                            controller: _descCtrl,
                            maxLines: 4,
                            decoration: const InputDecoration(
                              labelText: 'Describe the work clearly',
                              hintText: 'Example: 2 bathrooms floor and wall tiles, material already bought.',
                            ),
                          ),
                          const SizedBox(height: 16),
                          ImageUploadField(
                            category: StorageCategory.jobImage,
                            label: 'Site Photos (optional)',
                            maxFiles: 5,
                            onChanged: (files) {
                              _jobImages
                                ..clear()
                                ..addAll(files);
                            },
                          ),
                        ],
                      ),
                    1 => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text('How many workers do you need?',
                              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _workersCountCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Number of Workers'),
                          ),
                          const SizedBox(height: 14),
                          TextField(
                            controller: _daysCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Expected Days to Complete'),
                          ),
                        ],
                      ),
                    2 => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text('Where is the construction site?',
                              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                          const SizedBox(height: 6),
                          const Text(
                            'Set the exact site location so nearby workers get your job alert.',
                            style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                          ),
                          const SizedBox(height: 12),
                          LocationPickerField(
                            label: 'Job Site Location',
                            value: _location,
                            onChanged: (res) => setState(() {
                              _location = res;
                              final matched = res.city?.toLowerCase().trim();
                              if (matched != null) {
                                final match = PakistaniCities.majorCities
                                    .where((c) => c.toLowerCase() == matched)
                                    .toList();
                                if (match.isNotEmpty) _city = match.first;
                              }
                            }),
                          ),
                          const SizedBox(height: 14),
                          DropdownButtonFormField<String>(
                            initialValue: _city,
                            decoration: const InputDecoration(labelText: 'City'),
                            items: PakistaniCities.majorCities
                                .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                                .toList(),
                            onChanged: (v) => setState(() => _city = v ?? 'Lahore'),
                          ),
                          const SizedBox(height: 14),
                          TextField(
                            controller: _areaCtrl,
                            decoration: const InputDecoration(labelText: 'Area / Sector / Mohalla'),
                          ),
                        ],
                      ),
                    3 => Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          const Text('Your Budget in PKR',
                              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                          const SizedBox(height: 12),
                          TextField(
                            controller: _budgetMinCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Minimum Budget (PKR, optional)'),
                          ),
                          const SizedBox(height: 14),
                          TextField(
                            controller: _budgetMaxCtrl,
                            keyboardType: TextInputType.number,
                            decoration: const InputDecoration(labelText: 'Maximum Budget (PKR)'),
                          ),
                        ],
                      ),
                    _ => Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Review Your Job Before Publishing',
                                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 12),
                              Text('Title: ${_titleCtrl.text}', style: const TextStyle(fontWeight: FontWeight.w600)),
                              Text('Location: ${_location?.displayText ?? '$_city ${_areaCtrl.text}'}'),
                              Text(
                                'Budget: ${CurrencyFormatter.formatPkr(double.tryParse(_budgetMaxCtrl.text) ?? 0)}',
                              ),
                              Text('Workers Needed: ${_workersCountCtrl.text} · Duration: ${_daysCtrl.text} days'),
                              const SizedBox(height: 8),
                              Text(_descCtrl.text),
                              const SizedBox(height: 12),
                              const Text(
                                'After publishing, verified workers nearby can send you prices with milestone plans.',
                                style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                      ),
                  },
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  if (_step > 0) ...[
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () => setState(() => _step--),
                        child: const Text('Back'),
                      ),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    flex: 2,
                    child: _step < stepsTotal - 1
                        ? ElevatedButton(
                            onPressed: () => setState(() => _step++),
                            child: const Text('Next'),
                          )
                        : ElevatedButton(
                            onPressed: _submitting ? null : () => _submit(isDraft: false),
                            child: Text(_submitting ? 'Publishing...' : 'Publish Job'),
                          ),
                  ),
                ],
              ),
              if (_step == stepsTotal - 1) ...[
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _submitting ? null : () => _submit(isDraft: true),
                  child: const Text('Save as Draft'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
