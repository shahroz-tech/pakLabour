import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:just_audio/just_audio.dart';

import '../../../../app/theme/app_theme.dart';
import '../../../storage/data/upload_service.dart';

/// Shared audio playback state so only one voice message plays at a time and
/// playback survives list recycling while scrolling inside a conversation.
class VoicePlaybackState {
  const VoicePlaybackState({
    this.activeMessageKey,
    this.isPlaying = false,
    this.isLoading = false,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.errorMessage,
  });

  final String? activeMessageKey;
  final bool isPlaying;
  final bool isLoading;
  final Duration position;
  final Duration duration;
  final String? errorMessage;

  VoicePlaybackState copyWith({
    String? activeMessageKey,
    bool clearActive = false,
    bool? isPlaying,
    bool? isLoading,
    Duration? position,
    Duration? duration,
    String? errorMessage,
    bool clearError = false,
  }) {
    return VoicePlaybackState(
      activeMessageKey: clearActive ? null : (activeMessageKey ?? this.activeMessageKey),
      isPlaying: isPlaying ?? this.isPlaying,
      isLoading: isLoading ?? this.isLoading,
      position: position ?? this.position,
      duration: duration ?? this.duration,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class VoicePlaybackController extends StateNotifier<VoicePlaybackState> {
  VoicePlaybackController(this._uploadService) : super(const VoicePlaybackState()) {
    _posSub = _player.positionStream.listen((pos) {
      if (mounted) state = state.copyWith(position: pos);
    });
    _durSub = _player.durationStream.listen((dur) {
      if (mounted && dur != null) state = state.copyWith(duration: dur);
    });
    _stateSub = _player.playerStateStream.listen((ps) {
      if (!mounted) return;
      if (ps.processingState == ProcessingState.completed) {
        _player.seek(Duration.zero);
        _player.pause();
        state = state.copyWith(isPlaying: false, position: Duration.zero);
      } else {
        state = state.copyWith(
          isPlaying: ps.playing,
          isLoading: ps.processingState == ProcessingState.loading ||
              ps.processingState == ProcessingState.buffering,
        );
      }
    });
  }

  final UploadService _uploadService;
  final AudioPlayer _player = AudioPlayer();
  StreamSubscription<Duration>? _posSub;
  StreamSubscription<Duration?>? _durSub;
  StreamSubscription<PlayerState>? _stateSub;

  Future<void> togglePlay({
    required String messageKey,
    String? localFilePath,
    String? audioFileId,
    String? audioUrl,
  }) async {
    if (state.activeMessageKey == messageKey) {
      if (_player.playing) {
        await _player.pause();
      } else {
        await _player.play();
      }
      return;
    }

    state = VoicePlaybackState(activeMessageKey: messageKey, isLoading: true);
    try {
      if (localFilePath != null && localFilePath.isNotEmpty && await File(localFilePath).exists()) {
        await _player.setFilePath(localFilePath);
      } else {
        final fileId = audioFileId ?? _extractFileId(audioUrl);
        final resolvedUrl = (fileId != null && fileId.isNotEmpty)
            ? await _uploadService.getSignedUrl(fileId)
            : audioUrl;
        if (resolvedUrl == null || resolvedUrl.isEmpty) {
          throw Exception('Audio file is unavailable.');
        }
        await _player.setUrl(resolvedUrl);
      }
      await _player.play();
    } catch (err) {
      state = state.copyWith(
        isLoading: false,
        isPlaying: false,
        errorMessage: 'Unable to play voice message',
      );
    }
  }

  Future<void> seekTo(String messageKey, double fraction) async {
    if (state.activeMessageKey != messageKey || state.duration <= Duration.zero) return;
    final ms = (state.duration.inMilliseconds * fraction.clamp(0.0, 1.0)).round();
    await _player.seek(Duration(milliseconds: ms));
  }

  Future<void> stop() async {
    await _player.stop();
    state = const VoicePlaybackState();
  }

  static String? _extractFileId(String? url) {
    if (url == null || url.isEmpty) return null;
    final match = RegExp(r'/storage/files/([^/]+)/content').firstMatch(url);
    return match?.group(1);
  }

  @override
  void dispose() {
    _posSub?.cancel();
    _durSub?.cancel();
    _stateSub?.cancel();
    _player.dispose();
    super.dispose();
  }
}

final voicePlaybackProvider =
    StateNotifierProvider.autoDispose<VoicePlaybackController, VoicePlaybackState>((ref) {
  return VoicePlaybackController(ref.watch(uploadServiceProvider));
});

String formatVoiceDuration(int totalSeconds) {
  final mins = (totalSeconds ~/ 60).toString().padLeft(2, '0');
  final secs = (totalSeconds % 60).toString().padLeft(2, '0');
  return '$mins:$secs';
}

class VoiceMessageBubble extends ConsumerWidget {
  const VoiceMessageBubble({
    super.key,
    required this.messageKey,
    required this.isMine,
    required this.durationSec,
    this.audioUrl,
    this.audioFileId,
    this.localFilePath,
  });

  final String messageKey;
  final bool isMine;
  final int durationSec;
  final String? audioUrl;
  final String? audioFileId;
  final String? localFilePath;

  static const _barHeights = <double>[
    0.35, 0.7, 0.5, 0.9, 0.45, 0.8, 0.6, 1.0, 0.55, 0.75, 0.4, 0.85, 0.65, 0.5, 0.7, 0.4
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final playback = ref.watch(voicePlaybackProvider);
    final isActive = playback.activeMessageKey == messageKey;
    final isPlaying = isActive && playback.isPlaying;
    final isLoading = isActive && playback.isLoading;

    final totalDur = (isActive && playback.duration > Duration.zero)
        ? playback.duration
        : Duration(seconds: durationSec);
    final posDur = isActive ? playback.position : Duration.zero;
    final progress = totalDur.inMilliseconds > 0
        ? (posDur.inMilliseconds / totalDur.inMilliseconds).clamp(0.0, 1.0)
        : 0.0;

    final fg = isMine ? Colors.white : AppColors.primaryNavy;
    final muted = isMine ? Colors.white54 : AppColors.textSecondary.withValues(alpha: 0.45);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            InkWell(
              onTap: isLoading
                  ? null
                  : () => ref.read(voicePlaybackProvider.notifier).togglePlay(
                        messageKey: messageKey,
                        localFilePath: localFilePath,
                        audioFileId: audioFileId,
                        audioUrl: audioUrl,
                      ),
              borderRadius: BorderRadius.circular(20),
              child: Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: isMine ? Colors.white24 : AppColors.primaryNavy.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                child: isLoading
                    ? Padding(
                        padding: const EdgeInsets.all(9),
                        child: CircularProgressIndicator(strokeWidth: 2, color: fg),
                      )
                    : Icon(isPlaying ? Icons.pause : Icons.play_arrow, color: fg, size: 22),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  LayoutBuilder(
                    builder: (ctx, constraints) => GestureDetector(
                      onTapDown: isActive
                          ? (details) {
                              final frac = (details.localPosition.dx / constraints.maxWidth).clamp(0.0, 1.0);
                              ref.read(voicePlaybackProvider.notifier).seekTo(messageKey, frac);
                            }
                          : null,
                      child: SizedBox(
                        height: 24,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: List.generate(_barHeights.length, (i) {
                            final barPos = (i + 1) / _barHeights.length;
                            final activeBar = progress >= barPos;
                            return Container(
                              width: 3,
                              height: 22 * _barHeights[i],
                              decoration: BoxDecoration(
                                color: activeBar ? (isMine ? AppColors.accentAmber : AppColors.primaryNavy) : muted,
                                borderRadius: BorderRadius.circular(2),
                              ),
                            );
                          }),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    isActive
                        ? '${formatVoiceDuration(posDur.inSeconds)} / ${formatVoiceDuration(totalDur.inSeconds)}'
                        : formatVoiceDuration(durationSec),
                    style: TextStyle(
                      fontSize: 11,
                      color: isMine ? Colors.white70 : AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        if (isActive && playback.errorMessage != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              playback.errorMessage!,
              style: TextStyle(fontSize: 11, color: isMine ? Colors.amber[200] : AppColors.errorRed),
            ),
          ),
      ],
    );
  }
}

class VoicePreviewBar extends StatefulWidget {
  const VoicePreviewBar({
    super.key,
    required this.filePath,
    required this.durationSec,
    required this.onDiscard,
    required this.onSend,
    this.sending = false,
  });

  final String filePath;
  final int durationSec;
  final VoidCallback onDiscard;
  final VoidCallback onSend;
  final bool sending;

  @override
  State<VoicePreviewBar> createState() => _VoicePreviewBarState();
}

class _VoicePreviewBarState extends State<VoicePreviewBar> {
  final AudioPlayer _previewPlayer = AudioPlayer();
  bool _playing = false;
  StreamSubscription<PlayerState>? _sub;

  @override
  void initState() {
    super.initState();
    _sub = _previewPlayer.playerStateStream.listen((ps) {
      if (!mounted) return;
      if (ps.processingState == ProcessingState.completed) {
        _previewPlayer.seek(Duration.zero);
        _previewPlayer.pause();
        setState(() => _playing = false);
      } else {
        setState(() => _playing = ps.playing);
      }
    });
  }

  Future<void> _toggle() async {
    if (_playing) {
      await _previewPlayer.pause();
    } else {
      await _previewPlayer.setFilePath(widget.filePath);
      await _previewPlayer.play();
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _previewPlayer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      color: AppColors.surface,
      child: Row(
        children: [
          IconButton(
            onPressed: widget.sending ? null : widget.onDiscard,
            icon: const Icon(Icons.delete_outline, color: AppColors.errorRed),
            tooltip: 'Discard recording',
          ),
          IconButton(
            onPressed: widget.sending ? null : _toggle,
            icon: Icon(_playing ? Icons.pause_circle : Icons.play_circle, color: AppColors.primaryNavy, size: 32),
            tooltip: _playing ? 'Pause preview' : 'Preview voice message',
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Voice message ready', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                Text(
                  'Duration: ${formatVoiceDuration(widget.durationSec)}',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          IconButton.filled(
            onPressed: widget.sending ? null : widget.onSend,
            icon: widget.sending
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.send),
            tooltip: 'Send voice message',
          ),
        ],
      ),
    );
  }
}

