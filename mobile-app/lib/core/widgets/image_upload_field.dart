import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../app/theme/app_theme.dart';
import '../constants/api_endpoints.dart';
import '../network/dio_client.dart';
import '../network/providers.dart';
import '../../features/storage/data/upload_service.dart';

/// Lets the user pick an image from the gallery or camera.
/// Returns `null` if the user cancels.
Future<File?> pickImageFile(BuildContext context, {bool allowCamera = true}) async {
  final source = await showModalBottomSheet<ImageSource>(
    context: context,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 8),
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: const Text('Choose from Gallery'),
            onTap: () => Navigator.of(ctx).pop(ImageSource.gallery),
          ),
          if (allowCamera)
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Take a Photo'),
              onTap: () => Navigator.of(ctx).pop(ImageSource.camera),
            ),
          const SizedBox(height: 8),
        ],
      ),
    ),
  );
  if (source == null) return null;

  final picker = ImagePicker();
  final picked = await picker.pickImage(source: source);
  if (picked == null) return null;
  return File(picked.path);
}

/// Downsizes and re-encodes an image to reduce upload size.
/// Falls back to the original file if compression is unsupported.
Future<File> compressImage(File input, {int minSide = 1600, int quality = 82}) async {
  try {
    final output = await FlutterImageCompress.compressAndGetFile(
      input.path,
      '${input.path}.cmp.jpg',
      quality: quality,
      minWidth: minSide,
      minHeight: minSide,
    );
    return output != null ? File(output.path) : input;
  } catch (_) {
    return input;
  }
}

/// Renders an image from an authorized URL.
/// When the URL points at the Pak-Labour backend (private content endpoint),
/// the mobile JWT is attached; R2 public URLs are fetched without it.
class AuthImage extends ConsumerStatefulWidget {
  const AuthImage({
    super.key,
    required this.url,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
  });

  final String url;
  final double? width;
  final double? height;
  final BoxFit fit;

  @override
  ConsumerState<AuthImage> createState() => _AuthImageState();
}

class _AuthImageState extends ConsumerState<AuthImage> {
  Future<String?>? _tokenFuture;

  bool get _needsAuth {
    final apiHost = Uri.tryParse(ApiEndpoints.baseUrl)?.host;
    final urlHost = Uri.tryParse(widget.url)?.host;
    return apiHost != null && urlHost != null && apiHost == urlHost;
  }

  Widget _placeholder() => Container(
        width: widget.width,
        height: widget.height,
        color: AppColors.surface,
        child: const Icon(Icons.image_outlined, color: AppColors.textSecondary),
      );

  @override
  Widget build(BuildContext context) {
    if (widget.url.isEmpty) return _placeholder();
    if (!_needsAuth) {
      return Image.network(
        widget.url,
        width: widget.width,
        height: widget.height,
        fit: widget.fit,
        errorBuilder: (_, __, ___) => _placeholder(),
      );
    }
    _tokenFuture ??= ref.read(secureStorageProvider).getAccessToken();
    return FutureBuilder<String?>(
      future: _tokenFuture,
      builder: (context, snapshot) {
        final token = snapshot.data;
        if (token == null || token.isEmpty) return _placeholder();
        return Image.network(
          widget.url,
          headers: {'Authorization': 'Bearer $token'},
          width: widget.width,
          height: widget.height,
          fit: widget.fit,
          errorBuilder: (_, __, ___) => _placeholder(),
        );
      },
    );
  }
}

class _UploadItem {
  _UploadItem(this.local);

  final File local;
  double progress = 0;
  bool uploading = false;
  String? error;
  StoredFile? stored;
}

/// A reusable picker + uploader field.
///
/// Handles image selection (camera/gallery), compression, upload progress,
/// preview, retry-on-failure and removal. Emits the list of successfully
/// uploaded [StoredFile]s via [onChanged].
class ImageUploadField extends ConsumerStatefulWidget {
  const ImageUploadField({
    super.key,
    required this.category,
    required this.onChanged,
    this.label = 'Add Photos',
    this.maxFiles = 1,
    this.entityType,
    this.entityId,
    this.compress = true,
    this.enabled = true,
  });

  final String category;
  final ValueChanged<List<StoredFile>> onChanged;
  final String label;
  final int maxFiles;
  final String? entityType;
  final String? entityId;
  final bool compress;
  final bool enabled;

  @override
  ConsumerState<ImageUploadField> createState() => _ImageUploadFieldState();
}

class _ImageUploadFieldState extends ConsumerState<ImageUploadField> {
  final List<_UploadItem> _items = [];

  bool get _canAdd =>
      widget.enabled &&
      _items.where((i) => i.stored != null || i.uploading).length < widget.maxFiles;

  void _emit() {
    widget.onChanged(
      _items.where((i) => i.stored != null).map((i) => i.stored!).toList(),
    );
  }

  Future<void> _add() async {
    if (!_canAdd) return;
    final file = await pickImageFile(context);
    if (file == null) return;
    final item = _UploadItem(file);
    setState(() => _items.add(item));
    await _upload(item);
  }

  Future<void> _upload(_UploadItem item) async {
    setState(() {
      item.uploading = true;
      item.error = null;
      item.progress = 0;
    });
    try {
      final file = widget.compress ? await compressImage(item.local) : item.local;
      final stored = await ref.read(uploadServiceProvider).uploadImage(
            file: file,
            category: widget.category,
            entityType: widget.entityType,
            entityId: widget.entityId,
            onProgress: (p) {
              if (mounted) setState(() => item.progress = p);
            },
          );
      if (!mounted) return;
      setState(() {
        item.stored = stored;
        item.uploading = false;
        item.progress = 1;
      });
      _emit();
    } catch (err) {
      if (!mounted) return;
      setState(() {
        item.uploading = false;
        item.error = DioClient.mapError(err).message;
      });
    }
  }

  Future<void> _remove(_UploadItem item) async {
    final stored = item.stored;
    setState(() => _items.remove(item));
    _emit();
    // Best-effort cleanup of the orphaned object; ignore failures.
    if (stored != null) {
      try {
        await ref.read(uploadServiceProvider).delete(stored.fileId);
      } catch (_) {}
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(widget.label, style: const TextStyle(fontWeight: FontWeight.w600)),
            if (widget.maxFiles > 1)
              Text('${_items.where((i) => i.stored != null).length}/${widget.maxFiles}',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            ..._items.map(_buildThumb),
            if (_canAdd) _buildAddButton(),
          ],
        ),
      ],
    );
  }

  Widget _buildThumb(_UploadItem item) {
    return SizedBox(
      width: 92,
      height: 92,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: _thumbContent(item),
            ),
          ),
          if (item.error == null && !item.uploading)
            Positioned(
              top: -6,
              right: -6,
              child: InkWell(
                onTap: () => _remove(item),
                child: Container(
                  padding: const EdgeInsets.all(3),
                  decoration: const BoxDecoration(color: AppColors.errorRed, shape: BoxShape.circle),
                  child: const Icon(Icons.close, size: 14, color: Colors.white),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _thumbContent(_UploadItem item) {
    if (item.error != null) {
      return InkWell(
        onTap: () => _upload(item),
        child: Container(
          color: AppColors.errorRed.withOpacity(0.08),
          child: const Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.refresh, color: AppColors.errorRed),
              SizedBox(height: 2),
              Text('Retry', style: TextStyle(fontSize: 11, color: AppColors.errorRed)),
            ],
          ),
        ),
      );
    }
    if (item.uploading) {
      // Show the picked photo instantly with a loading overlay on top, so the
      // user gets immediate visual feedback while the upload runs.
      return Stack(
        fit: StackFit.expand,
        children: [
          Image.file(
            item.local,
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => Container(color: AppColors.surface),
          ),
          Container(
            color: Colors.black.withOpacity(0.35),
            child: Center(
              child: SizedBox(
                width: 26,
                height: 26,
                child: CircularProgressIndicator(
                  strokeWidth: 3,
                  value: item.progress > 0 ? item.progress : null,
                  valueColor: const AlwaysStoppedAnimation(Colors.white),
                ),
              ),
            ),
          ),
        ],
      );
    }
    final stored = item.stored;
    if (stored != null) {
      return AuthImage(url: stored.url);
    }
    return Image.file(item.local, fit: BoxFit.cover);
  }

  Widget _buildAddButton() {
    return InkWell(
      onTap: _add,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        width: 92,
        height: 92,
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.border),
          borderRadius: BorderRadius.circular(10),
          color: AppColors.surface,
        ),
        child: const Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.add_a_photo_outlined, color: AppColors.textSecondary),
            SizedBox(height: 4),
            Text('Add', style: TextStyle(fontSize: 11, color: AppColors.textSecondary)),
          ],
        ),
      ),
    );
  }
}
