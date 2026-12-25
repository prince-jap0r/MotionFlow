import type { ExportEncodeProgress, ExportStartRequest, ExportStartResponse, ExportValidationResult, HardwareDetectionReport } from './export';

export interface ElectronFileItem {
  path: string;
  name: string;
  ext: string;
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

export interface TTSVoiceItem {
  id: string;
  name: string;
  language?: string;
}

export interface SilenceSegment {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export type TTSProvider = 'cartesia' | 'elevenlabs' | 'openai';

declare global {
  interface Window {
    motionflowAPI?: {
      openMedia: () => Promise<ElectronFileItem[]>;
      openFonts: () => Promise<{ name: string; family: string; src: string }[]>;
      geminiTest: (req: { apiKey: string; model?: string }) => Promise<{ ok: boolean; message: string }>;
      geminiPlanScenes: (req: { apiKey: string; model?: string; script: string }) => Promise<string>;
      geminiTranscribe: (req: { apiKey: string; model?: string; src: string; language?: string }) => Promise<{ text: string; segments: { startSec: number; endSec: number; text: string }[] }>;
      geminiRewrite: (req: { apiKey: string; model?: string; text: string; mode: string }) => Promise<string>;
      geminiSeo: (req: { apiKey: string; model?: string; script: string }) => Promise<string>;
      agentDetect: () => Promise<{ id: 'claude' | 'codex' | 'opencode'; name: string; available: boolean }[]>;
      extractZipBundle: () => Promise<{ ok: boolean; zipName?: string; dir?: string; files: { name: string; path: string; ext: string; sizeBytes?: number }[]; error?: string }>;
      inputOpenFolder: () => Promise<{ ok: boolean; dir?: string; files: { name: string; path: string; ext: string; sizeBytes?: number }[]; error?: string }>;
      inputInspectFiles: (paths: string[]) => Promise<{ path: string; name: string; exists: boolean; sizeBytes: number; magicBytes: number[]; error?: string }[]>;
      inputCheckUrl: (url: string) => Promise<{ ok: boolean; status?: number; finalUrl?: string; contentType?: string; contentLength?: number; error?: string }>;
      inputDownloadUrl: (url: string) => Promise<{ ok: boolean; name: string; path: string; src: string; sizeBytes: number; contentType: string }>;
      inputCancelDownload: () => Promise<{ ok: boolean }>;
      onDownloadProgress: (cb: (p: { url: string; received: number; totalBytes: number }) => void) => () => void;
      keysSave: (req: { name: string; value: string }) => Promise<boolean>;
      keysLoad: (name: string) => Promise<string>;
      mediaCheckMissing: (paths: string[]) => Promise<string[]>;
      mediaRelink: (oldSrc: string) => Promise<{ ok: boolean; oldSrc?: string; newSrc?: string; name?: string }>;
      recorderGetSources: () => Promise<{ id: string; name: string }[]>;
      recorderSaveRecording: (req: { buffer: ArrayBuffer; clicksJson: string }) => Promise<{ videoPath: string; clicksPath: string }>;
      recorderStartClicks: () => Promise<{ ok: boolean; mode: 'global' | 'window' }>;
      recorderStopClicks: () => Promise<{ ok: boolean }>;
      onRecorderClick: (cb: (click: { timestampMs: number; x: number; y: number; button: 'left' | 'right' | 'middle'; enabled: boolean; zoomScale: number }) => void) => () => void;
      agentRun: (req: { agent: 'claude' | 'codex' | 'opencode'; prompt: string }) => Promise<{ ok: boolean; output: string }>;
      onAgentCommand: (cb: (cmd: { type: string; payload: any }) => void) => () => void;
      pathForFile: (file: File) => string;
      readText: (path: string) => Promise<string>;
      saveProject: (jsonContent: string, defaultName?: string) => Promise<{ saved: boolean; filePath?: string }>;
      loadProject: () => Promise<{ loaded: boolean; filePath?: string; content?: string }>;
      saveText: (content: string, defaultName: string) => Promise<boolean>;
      selectExportPath: (defaultName?: string) => Promise<string | null>;
      detectEncoders: (forceRefresh?: boolean) => Promise<HardwareDetectionReport>;
      exportStart: (opts: ExportStartRequest) => Promise<ExportStartResponse>;
      exportFrame: (data: ArrayBuffer) => Promise<void>;
      exportFinish: () => Promise<{ ok: boolean; validation: ExportValidationResult }>;
      exportValidate: (req: { filePath: string; width: number; height: number; fps: number; durationSec: number; expectAudio: boolean }) => Promise<ExportValidationResult>;
      exportCancel: () => Promise<void>;
      onExportProgress: (cb: (prog: ExportEncodeProgress) => void) => () => void;
      showItem: (path: string) => Promise<void>;
      ttsTest: (apiKey: string, provider?: TTSProvider) => Promise<{ ok: boolean; message: string }>;
      ttsListVoices: (req: { provider: TTSProvider; apiKey: string }) => Promise<TTSVoiceItem[]>;
      ttsGenerate: (req: {
        provider?: TTSProvider;
        apiKey: string;
        voiceId: string;
        text: string;
        language: string;
        modelId?: string;
        baseUrl?: string;
      }) => Promise<{ src: string; durationSec: number }>;
      detectSilence: (req: { src: string; noiseDb?: number; minDuration?: number }) => Promise<SilenceSegment[]>;
      transcribeAudio: (req: {
        src: string;
        apiKey: string;
        endpoint?: string;
        model?: string;
        language?: string;
      }) => Promise<{ text: string; words: { word: string; startSec: number; endSec: number }[] }>;
      aiPlanScenes: (req: {
        apiKey: string;
        model: string;
        script: string;
      }) => Promise<string>;
    };
  }
}

export {};
