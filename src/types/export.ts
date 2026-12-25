export type VideoEncoderId = 'auto' | 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'libx264';
export type ConcreteEncoderId = 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'libx264';
export type QualityPresetId = 'draft' | 'balanced' | 'high' | 'custom';
export type ResolutionPresetId = '720p' | '1080p' | '1440p' | '2160p' | 'custom';
export type FitScalingMode = 'fit' | 'cover' | 'stretch';
export type AudioSampleRate = 44100 | 48000;
export type AudioBitrateKbps = 128 | 192 | 256 | 320;
export type FrameTransferMode = 'raw' | 'jpeg';
export type ExportStage =
  | 'idle'
  | 'detecting'
  | 'rendering'
  | 'encoding'
  | 'validating'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ExportEncoderInfo {
  id: ConcreteEncoderId;
  label: string;
  vendor: 'NVIDIA' | 'Intel' | 'AMD' | 'CPU';
  listedInFfmpeg: boolean;
  usable: boolean;
  reason?: string;
  testEncodeMs?: number;
}

export interface HardwareDetectionReport {
  ffmpegPath: string;
  ffmpegVersion: string;
  ffprobePath: string | null;
  hwaccels: string[];
  encoders: ExportEncoderInfo[];
  recommended: ConcreteEncoderId;
  checkedAt: string;
}

export interface ExportAudioSettings {
  sampleRate: AudioSampleRate;
  bitrateKbps: AudioBitrateKbps;
  ducking: boolean;
  loudnorm: boolean;
  limiter: boolean;
  fadeInSec: number;
  fadeOutSec: number;
}

export interface ExportAdvancedSettings {
  qualityValue: number; // CRF for libx264, CQ for nvenc, global_quality for qsv, QP for amf
  bitrateKbps?: number;
  maxBitrateKbps?: number;
  bufferSizeKbps?: number;
  gopSec?: number;
  preset?: string;
  profile?: 'baseline' | 'main' | 'high';
  level?: string;
  bframes?: number;
}

export interface ExportConfig {
  resolutionPreset: ResolutionPresetId;
  customWidth?: number;
  customHeight?: number;
  fitMode: FitScalingMode;
  fps: number;
  encoder: VideoEncoderId;
  qualityPreset: QualityPresetId;
  advanced: ExportAdvancedSettings;
  audio: ExportAudioSettings;
  transferMode: FrameTransferMode;
}

export interface ExportAudioItem {
  src: string;
  startSec: number;
  durationSec: number;
  trimStartSec: number;
  volume: number;
  loop: boolean;
  fadeOut: number;
}

export interface ExportStartRequest {
  outPath: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  encoder: VideoEncoderId;
  qualityPreset: QualityPresetId;
  advanced: ExportAdvancedSettings;
  audio: ExportAudioItem[];
  audioSettings: ExportAudioSettings;
  transferMode: FrameTransferMode;
}

export interface ExportStartResponse {
  encoderUsed: ConcreteEncoderId;
  fallbackUsed: boolean;
  fallbackReason?: string;
  transferMode: FrameTransferMode;
  tmpPath: string;
}

export interface ExportEncodeProgress {
  outTimeSec: number;
  encodeProgress: number; // 0..1
  encodeFps: number;
  speed?: string;
}

export interface ExportValidationResult {
  valid: boolean;
  filePath: string;
  fileSizeBytes: number;
  containerValid: boolean;
  hasVideo: boolean;
  videoCodec?: string;
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  hasAudio: boolean;
  audioCodec?: string;
  audioSampleRate?: number;
  avSyncDeltaSec?: number;
  decodeOk: boolean;
  errors: string[];
  warnings: string[];
}

export interface ExportProgressSnapshot {
  stage: ExportStage;
  renderingFrame: number;
  totalFrames: number;
  renderProgress: number; // 0..1
  encodeProgress: number; // 0..1
  currentFps: number;
  elapsedSec: number;
  etaSec: number | null;
  encoderUsed?: ConcreteEncoderId;
  fallbackReason?: string;
  message?: string;
}

export type QueueJobStatus = 'queued' | 'running' | 'validating' | 'completed' | 'failed' | 'cancelled';

export interface ExportQueueJob {
  id: string;
  name: string;
  outPath: string;
  width: number;
  height: number;
  fps: number;
  encoder: VideoEncoderId;
  encoderUsed?: ConcreteEncoderId;
  qualityPreset: QualityPresetId;
  status: QueueJobStatus;
  progress: number; // 0..1
  error?: string;
  validation?: ExportValidationResult;
  createdAt: string;
  completedAt?: string;
  config: ExportConfig;
}
