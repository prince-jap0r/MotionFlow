import { ASPECT_DIMENSIONS, AspectRatio } from '../schema/project';
import { AudioBitrateKbps, ConcreteEncoderId, ExportConfig, QualityPresetId, ResolutionPresetId } from '../types/export';

export const RESOLUTION_PRESETS: Record<Exclude<ResolutionPresetId, 'custom'>, { label: string; longEdge: number; shortEdge: number }> = {
  '720p': { label: '720p HD', longEdge: 1280, shortEdge: 720 },
  '1080p': { label: '1080p Full HD', longEdge: 1920, shortEdge: 1080 },
  '1440p': { label: '1440p QHD', longEdge: 2560, shortEdge: 1440 },
  '2160p': { label: '4K UHD', longEdge: 3840, shortEdge: 2160 }
};

export const SUPPORTED_FPS = [24, 25, 30, 48, 50, 60, 90, 120] as const;

const even = (n: number) => Math.max(16, Math.round(n / 2) * 2);

/**
 * Computes H.264/YUV420P-safe even output dimensions while preserving the project aspect ratio
 * for standard presets, or validating explicit custom dimensions.
 */
export function resolveOutputDimensions(
  aspectRatio: AspectRatio,
  preset: ResolutionPresetId,
  customWidth?: number,
  customHeight?: number
): { width: number; height: number; valid: boolean; error?: string } {
  const base = ASPECT_DIMENSIONS[aspectRatio];
  if (preset === 'custom') {
    const w = Math.floor(Number(customWidth) || 0);
    const h = Math.floor(Number(customHeight) || 0);
    if (w < 128 || h < 128) return { width: even(base.width), height: even(base.height), valid: false, error: 'Custom resolution must be at least 128×128.' };
    if (w > 7680 || h > 4320) return { width: even(base.width), height: even(base.height), valid: false, error: 'Custom resolution cannot exceed 7680×4320 (8K).' };
    return { width: even(w), height: even(h), valid: true };
  }

  const target = RESOLUTION_PRESETS[preset];
  const isLandscape = base.width >= base.height;
  const ratio = base.width / base.height;

  if (aspectRatio === '16:9') {
    return { width: target.longEdge, height: target.shortEdge, valid: true };
  }
  if (aspectRatio === '9:16') {
    return { width: target.shortEdge, height: target.longEdge, valid: true };
  }
  if (aspectRatio === '1:1') {
    return { width: target.shortEdge, height: target.shortEdge, valid: true };
  }
  if (isLandscape) {
    return { width: even(target.longEdge), height: even(target.longEdge / ratio), valid: true };
  }
  return { width: even(target.shortEdge), height: even(target.shortEdge / ratio), valid: true };
}

export function getPresetDefaults(preset: Exclude<QualityPresetId, 'custom'>): {
  qualityValue: number;
  x264Preset: string;
  nvencPreset: string;
  qsvPreset: string;
  amfQuality: string;
  bpp: number;
} {
  if (preset === 'draft') {
    return { qualityValue: 26, x264Preset: 'ultrafast', nvencPreset: 'p2', qsvPreset: 'veryfast', amfQuality: 'speed', bpp: 0.045 };
  }
  if (preset === 'high') {
    return { qualityValue: 16, x264Preset: 'medium', nvencPreset: 'p6', qsvPreset: 'slow', amfQuality: 'quality', bpp: 0.14 };
  }
  return { qualityValue: 20, x264Preset: 'veryfast', nvencPreset: 'p4', qsvPreset: 'medium', amfQuality: 'balanced', bpp: 0.085 };
}

/**
 * Rough estimate of MP4 output size in bytes based on resolution, FPS, quality target, and audio bitrate.
 */
export function estimateOutputSizeBytes(opts: {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  qualityPreset: QualityPresetId;
  customBitrateKbps?: number;
  audioBitrateKbps: AudioBitrateKbps;
  hasAudio: boolean;
  encoder?: ConcreteEncoderId;
}): number {
  const dur = Math.max(0.5, opts.durationSec);
  const videoKbps =
    opts.qualityPreset === 'custom' && opts.customBitrateKbps && opts.customBitrateKbps > 0
      ? opts.customBitrateKbps
      : (() => {
          const p = getPresetDefaults(opts.qualityPreset === 'custom' ? 'balanced' : opts.qualityPreset);
          // Hardware encoders tend to produce slightly larger files at similar visual quality
          const encFactor = opts.encoder && opts.encoder !== 'libx264' ? 1.15 : 1.0;
          return (opts.width * opts.height * Math.min(opts.fps, 120) * p.bpp * encFactor) / 1000;
        })();
  const audioKbps = opts.hasAudio ? opts.audioBitrateKbps : 0;
  const totalKbps = videoKbps + audioKbps;
  // MP4 container overhead ~2%
  return Math.round(((totalKbps * 1000) / 8) * dur * 1.02);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function getDefaultExportConfig(): ExportConfig {
  return {
    resolutionPreset: '1080p',
    fitMode: 'fit',
    fps: 30,
    encoder: 'auto',
    qualityPreset: 'balanced',
    advanced: {
      qualityValue: 20,
      gopSec: 2,
      profile: 'high',
      bframes: 2
    },
    audio: {
      sampleRate: 48000,
      bitrateKbps: 192,
      ducking: true,
      loudnorm: false,
      limiter: true,
      fadeInSec: 0,
      fadeOutSec: 0.8
    },
    transferMode: 'raw'
  };
}
