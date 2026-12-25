import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  FolderOpen,
  ListOrdered,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  XCircle,
  Zap
} from 'lucide-react';
import { exportVideo, projectDuration } from '../services/exporter';
import {
  estimateOutputSizeBytes,
  formatBytes,
  formatDuration,
  getDefaultExportConfig,
  RESOLUTION_PRESETS,
  resolveOutputDimensions,
  SUPPORTED_FPS
} from '../services/exportEstimator';
import { globalRenderQueue } from '../services/renderQueue';
import { useEditorStore } from '../store/useEditorStore';
import {
  AudioBitrateKbps,
  AudioSampleRate,
  ConcreteEncoderId,
  ExportConfig,
  ExportProgressSnapshot,
  ExportQueueJob,
  HardwareDetectionReport,
  QualityPresetId,
  ResolutionPresetId,
  VideoEncoderId
} from '../types/export';

const INITIAL_PROGRESS: ExportProgressSnapshot = {
  stage: 'idle',
  renderingFrame: 0,
  totalFrames: 0,
  renderProgress: 0,
  encodeProgress: 0,
  currentFps: 0,
  elapsedSec: 0,
  etaSec: null
};

export const ExportDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const project = useEditorStore((s) => s.project);
  const [tab, setTab] = useState<'settings' | 'queue'>('settings');
  const [config, setConfig] = useState<ExportConfig>(getDefaultExportConfig);
  const [report, setReport] = useState<HardwareDetectionReport | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [progress, setProgress] = useState<ExportProgressSnapshot>(INITIAL_PROGRESS);
  const [queueJobs, setQueueJobs] = useState<ExportQueueJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [lastError, setLastError] = useState('');
  const [lastOutPath, setLastOutPath] = useState('');
  const cancelRef = useRef(false);

  const durationSec = projectDuration(project);
  const hasAudio = useMemo(
    () =>
      project.clips.some(
        (c) => c.src && (c.type === 'audio' || c.type === 'video') && !project.tracks.find((t) => t.id === c.trackId)?.muted && c.volume > 0
      ),
    [project]
  );

  const dims = resolveOutputDimensions(
    project.aspectRatio,
    config.resolutionPreset,
    config.customWidth,
    config.customHeight
  );

  const activeEncoderPreview: ConcreteEncoderId =
    config.encoder === 'auto' ? report?.recommended || 'libx264' : config.encoder;

  const estimatedBytes = estimateOutputSizeBytes({
    width: dims.width,
    height: dims.height,
    fps: config.fps,
    durationSec,
    qualityPreset: config.qualityPreset,
    customBitrateKbps: config.advanced.bitrateKbps,
    audioBitrateKbps: config.audio.bitrateKbps,
    hasAudio,
    encoder: activeEncoderPreview
  });

  const running = progress.stage === 'detecting' || progress.stage === 'rendering' || progress.stage === 'encoding' || progress.stage === 'validating';

  const runDetection = async (forceRefresh = false) => {
    const api = window.motionflowAPI;
    if (!api?.detectEncoders) return;
    setDetecting(true);
    try {
      const res = await api.detectEncoders(forceRefresh);
      setReport(res);
    } catch {
      // Keep UI functional even if detection fails
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    runDetection(false);
    return globalRenderQueue.subscribe(setQueueJobs);
  }, []);

  const executeJob = async (job: ExportQueueJob) => {
    cancelRef.current = false;
    setActiveJobId(job.id);
    setLastError('');
    setLastOutPath(job.outPath);
    useEditorStore.getState().setIsPlaying(false);
    globalRenderQueue.update(job.id, { status: 'running', progress: 0, error: undefined });

    const res = await exportVideo(
      project,
      job.outPath,
      job.config,
      (snap) => {
        setProgress(snap);
        globalRenderQueue.update(job.id, {
          status: snap.stage === 'validating' ? 'validating' : 'running',
          progress: snap.renderProgress,
          encoderUsed: snap.encoderUsed
        });
      },
      () => cancelRef.current
    );

    if (res.ok && res.validation) {
      globalRenderQueue.markCompleted(job.id, res.encoderUsed || 'libx264', res.validation);
    } else if (res.cancelled) {
      globalRenderQueue.cancel(job.id);
    } else {
      const msg = res.error || 'Export failed.';
      setLastError(msg);
      globalRenderQueue.markFailed(job.id, msg, res.validation);
    }
    setActiveJobId(null);

    // Sequentially process next queued job automatically
    const next = globalRenderQueue.getNextQueued();
    if (next && !cancelRef.current) {
      void executeJob(next);
    }
  };

  const pickPath = async () => {
    const api = window.motionflowAPI;
    if (!api) {
      setLastError('MP4 export is only available in the desktop app.');
      return null;
    }
    const safeName = `${project.name.replace(/[\\/:*?"<>|]/g, '_')}_${config.resolutionPreset}_${config.fps}fps.mp4`;
    return api.selectExportPath(safeName);
  };

  const handleStartNow = async () => {
    if (!dims.valid) return setLastError(dims.error || 'Invalid resolution.');
    const outPath = await pickPath();
    if (!outPath) return;
    const job = globalRenderQueue.enqueue({
      name: `${project.name} (${dims.width}×${dims.height} @ ${config.fps}fps)`,
      outPath,
      width: dims.width,
      height: dims.height,
      fps: config.fps,
      config
    });
    if (!running) {
      void executeJob(job);
    } else {
      setTab('queue');
    }
  };

  const handleAddToQueue = async () => {
    if (!dims.valid) return setLastError(dims.error || 'Invalid resolution.');
    const outPath = await pickPath();
    if (!outPath) return;
    globalRenderQueue.enqueue({
      name: `${project.name} (${dims.width}×${dims.height} @ ${config.fps}fps)`,
      outPath,
      width: dims.width,
      height: dims.height,
      fps: config.fps,
      config
    });
    setTab('queue');
  };

  const field = 'bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400';

  const encoderInfo = (id: ConcreteEncoderId) => report?.encoders.find((e) => e.id === id);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-[740px] max-w-[96vw] max-h-[92vh] bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-sm text-white">Export MP4 Engine v3.0</div>
              <div className="text-[10px] text-zinc-400">H.264 / AVC • YUV420P • Rec.709 • FFprobe Validated</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('settings')}
              className={`px-3 py-1 rounded-lg flex items-center gap-1.5 ${tab === 'settings' ? 'bg-amber-400 text-zinc-950 font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}
            >
              <Sliders className="w-3.5 h-3.5" /> Settings
            </button>
            <button
              onClick={() => setTab('queue')}
              className={`px-3 py-1 rounded-lg flex items-center gap-1.5 ${tab === 'queue' ? 'bg-amber-400 text-zinc-950 font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}
            >
              <ListOrdered className="w-3.5 h-3.5" /> Queue ({queueJobs.length})
            </button>
            <button onClick={onClose} disabled={running} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          {tab === 'settings' ? (
            <>
              {/* Hardware Encoder Section */}
              <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-zinc-100 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-amber-300" /> Hardware Encoder
                  </div>
                  <button
                    onClick={() => runDetection(true)}
                    disabled={detecting || running}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3 h-3 ${detecting ? 'animate-spin' : ''}`} />
                    {detecting ? 'Probing...' : 'Re-detect'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {([
                    { id: 'auto', label: 'Auto (Best)' },
                    { id: 'h264_nvenc', label: 'NVIDIA NVENC' },
                    { id: 'h264_qsv', label: 'Intel QSV' },
                    { id: 'h264_amf', label: 'AMD AMF' },
                    { id: 'libx264', label: 'CPU (x264)' }
                  ] as { id: VideoEncoderId; label: string }[]).map((opt) => {
                    const info = opt.id === 'auto' ? null : encoderInfo(opt.id);
                    const disabled = opt.id !== 'auto' && report !== null && info && !info.usable;
                    const active = config.encoder === opt.id;
                    return (
                      <button
                        key={opt.id}
                        disabled={running || Boolean(disabled)}
                        title={disabled ? info?.reason || 'Unavailable' : info?.testEncodeMs ? `Verified (${info.testEncodeMs}ms test)` : 'Recommended automatic selection'}
                        onClick={() => setConfig({ ...config, encoder: opt.id })}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-medium transition ${
                          active
                            ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                            : disabled
                            ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-zinc-500'
                        }`}
                      >
                        <div>{opt.label}</div>
                        <div className="text-[9px] mt-0.5 opacity-80">
                          {opt.id === 'auto'
                            ? report
                              ? `→ ${report.recommended}`
                              : 'Pending'
                            : info
                            ? info.usable
                              ? 'Ready'
                              : 'Unavailable'
                            : '...'}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="text-[10px] text-zinc-500">
                  GPU hardware encoding accelerates the final H.264 encode step only — Canvas rendering, fonts, and effects still execute on Chromium/CPU.
                </div>
              </div>

              {/* Video Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 flex flex-col gap-2.5">
                  <div className="font-semibold text-zinc-100">Video & Frame Rate</div>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Resolution</span>
                    <select
                      disabled={running}
                      value={config.resolutionPreset}
                      onChange={(e) => setConfig({ ...config, resolutionPreset: e.target.value as ResolutionPresetId })}
                      className={field}
                    >
                      {Object.entries(RESOLUTION_PRESETS).map(([k, v]) => (
                        <option key={k} value={k}>{v.label}</option>
                      ))}
                      <option value="custom">Custom Resolution</option>
                    </select>
                  </label>
                  {config.resolutionPreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        disabled={running}
                        placeholder="Width"
                        value={config.customWidth || dims.width}
                        onChange={(e) => setConfig({ ...config, customWidth: Number(e.target.value) })}
                        className={field}
                      />
                      <input
                        type="number"
                        disabled={running}
                        placeholder="Height"
                        value={config.customHeight || dims.height}
                        onChange={(e) => setConfig({ ...config, customHeight: Number(e.target.value) })}
                        className={field}
                      />
                    </div>
                  )}
                  <div className="text-[10px] text-zinc-400 flex items-center justify-between">
                    <span>Output: <strong className="text-zinc-200">{dims.width}×{dims.height}</strong> ({project.aspectRatio})</span>
                    {!dims.valid && <span className="text-rose-400">{dims.error}</span>}
                  </div>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Scaling Mode</span>
                    <select
                      disabled={running}
                      value={config.fitMode}
                      onChange={(e) => setConfig({ ...config, fitMode: e.target.value as any })}
                      className={field}
                    >
                      <option value="fit">Fit (Preserve Aspect / Letterbox)</option>
                      <option value="cover">Cover (Fill & Crop)</option>
                      <option value="stretch">Stretch</option>
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Frame Rate (FPS)</span>
                    <select
                      disabled={running}
                      value={config.fps}
                      onChange={(e) => setConfig({ ...config, fps: Number(e.target.value) })}
                      className={field}
                    >
                      {SUPPORTED_FPS.map((f) => (
                        <option key={f} value={f}>{f} FPS</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Frame Transfer</span>
                    <select
                      disabled={running}
                      value={config.transferMode}
                      onChange={(e) => setConfig({ ...config, transferMode: e.target.value as any })}
                      className={field}
                    >
                      <option value="raw">Raw RGBA (Sharpest / No JPEG loss)</option>
                      <option value="jpeg">JPEG Stream (Lower IPC Bandwidth)</option>
                    </select>
                  </label>
                </div>

                {/* Quality & Audio */}
                <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3.5 flex flex-col gap-2.5">
                  <div className="font-semibold text-zinc-100">Quality & Audio (AAC-LC)</div>
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Quality Preset</span>
                    <select
                      disabled={running}
                      value={config.qualityPreset}
                      onChange={(e) => setConfig({ ...config, qualityPreset: e.target.value as QualityPresetId })}
                      className={field}
                    >
                      <option value="draft">Draft (Fast / Test)</option>
                      <option value="balanced">Balanced (Recommended)</option>
                      <option value="high">High Quality (Publish)</option>
                      <option value="custom">Custom Manual</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-zinc-400">Audio Sample Rate</span>
                      <select
                        disabled={running}
                        value={config.audio.sampleRate}
                        onChange={(e) => setConfig({ ...config, audio: { ...config.audio, sampleRate: Number(e.target.value) as AudioSampleRate } })}
                        className={field}
                      >
                        <option value={48000}>48 kHz (Video Std)</option>
                        <option value={44100}>44.1 kHz</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-zinc-400">Audio Bitrate</span>
                      <select
                        disabled={running}
                        value={config.audio.bitrateKbps}
                        onChange={(e) => setConfig({ ...config, audio: { ...config.audio, bitrateKbps: Number(e.target.value) as AudioBitrateKbps } })}
                        className={field}
                      >
                        <option value={128}>128 kbps</option>
                        <option value={192}>192 kbps</option>
                        <option value={256}>256 kbps</option>
                        <option value={320}>320 kbps</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px] text-zinc-200 pt-0.5">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" disabled={running} checked={config.audio.ducking} onChange={(e) => setConfig({ ...config, audio: { ...config.audio, ducking: e.target.checked } })} />
                      Audio Ducking
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" disabled={running} checked={config.audio.limiter} onChange={(e) => setConfig({ ...config, audio: { ...config.audio, limiter: e.target.checked } })} />
                      Limiter (0.95)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" disabled={running} checked={config.audio.loudnorm} onChange={(e) => setConfig({ ...config, audio: { ...config.audio, loudnorm: e.target.checked } })} />
                      Loudnorm (-16 LUFS)
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-zinc-400">Audio Fade-in (s)</span>
                      <input type="number" step={0.1} min={0} max={10} disabled={running} value={config.audio.fadeInSec} onChange={(e) => setConfig({ ...config, audio: { ...config.audio, fadeInSec: Math.max(0, Number(e.target.value)) } })} className={field} />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-zinc-400">Audio Fade-out (s)</span>
                      <input type="number" step={0.1} min={0} max={10} disabled={running} value={config.audio.fadeOutSec} onChange={(e) => setConfig({ ...config, audio: { ...config.audio, fadeOutSec: Math.max(0, Number(e.target.value)) } })} className={field} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Advanced Custom Controls */}
              {config.qualityPreset === 'custom' && (
                <div className="bg-zinc-950/60 border border-amber-500/30 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">
                      {activeEncoderPreview === 'libx264' ? 'CRF (1–51)' : activeEncoderPreview === 'h264_nvenc' ? 'CQ (1–51)' : activeEncoderPreview === 'h264_qsv' ? 'Global Q' : 'QP (1–51)'}
                    </span>
                    <input type="number" min={1} max={51} disabled={running} value={config.advanced.qualityValue} onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, qualityValue: Number(e.target.value) } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">Bitrate (kbps, opt)</span>
                    <input type="number" min={0} step={500} disabled={running} value={config.advanced.bitrateKbps || ''} placeholder="Auto" onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, bitrateKbps: Number(e.target.value) || undefined } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">Maxrate (kbps)</span>
                    <input type="number" min={0} step={500} disabled={running} value={config.advanced.maxBitrateKbps || ''} placeholder="Auto" onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, maxBitrateKbps: Number(e.target.value) || undefined } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">GOP (sec)</span>
                    <input type="number" min={0.5} max={10} step={0.5} disabled={running} value={config.advanced.gopSec || 2} onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, gopSec: Number(e.target.value) || 2 } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">Profile</span>
                    <select disabled={running} value={config.advanced.profile || 'high'} onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, profile: e.target.value as any } })} className={field}>
                      <option value="baseline">Baseline</option>
                      <option value="main">Main</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">B-Frames (0–4)</span>
                    <input type="number" min={0} max={4} disabled={running} value={config.advanced.bframes ?? 2} onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, bframes: Number(e.target.value) } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">Level (opt)</span>
                    <input type="text" disabled={running} value={config.advanced.level || ''} placeholder="e.g. 4.1" onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, level: e.target.value || undefined } })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-zinc-400">Bufsize (kbps)</span>
                    <input type="number" min={0} step={500} disabled={running} value={config.advanced.bufferSizeKbps || ''} placeholder="Auto" onChange={(e) => setConfig({ ...config, advanced: { ...config.advanced, bufferSizeKbps: Number(e.target.value) || undefined } })} className={field} />
                  </label>
                </div>
              )}

              {/* Estimate Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-[11px] text-zinc-300">
                <span>Duration: <strong>{formatDuration(durationSec)}</strong> ({Math.ceil(durationSec * config.fps)} frames)</span>
                <span>Est. Size: <strong className="text-amber-300">~{formatBytes(estimatedBytes)}</strong></span>
                <span>Audio: <strong>{hasAudio ? `${config.audio.sampleRate / 1000}kHz / ${config.audio.bitrateKbps}k AAC` : 'Silent'}</strong></span>
                <span>Encoder: <strong>{activeEncoderPreview}</strong></span>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-zinc-100">Sequential Export Queue</div>
                <button onClick={() => globalRenderQueue.clearCompleted()} className="text-[10px] px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300">Clear Done</button>
              </div>
              {queueJobs.length === 0 ? (
                <div className="text-center text-zinc-500 py-10 border border-dashed border-zinc-800 rounded-xl">
                  No jobs queued yet. Use "Add to Queue" or "Start Export".
                </div>
              ) : (
                queueJobs.map((j) => (
                  <div key={j.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-zinc-100 truncate">{j.name}</div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        j.status === 'completed' ? 'bg-emerald-500/20 text-emerald-300' :
                        j.status === 'failed' ? 'bg-rose-500/20 text-rose-300' :
                        j.status === 'running' || j.status === 'validating' ? 'bg-amber-400/20 text-amber-300' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>{j.status.toUpperCase()}</span>
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">{j.outPath}</div>
                    {(j.status === 'running' || j.status === 'validating') && (
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-amber-400" style={{ width: `${Math.round(j.progress * 100)}%` }} />
                      </div>
                    )}
                    {j.error && <div className="text-[10px] text-rose-300">{j.error}</div>}
                    <div className="flex items-center gap-2 pt-1">
                      {j.status === 'completed' && (
                        <button onClick={() => window.motionflowAPI?.showItem(j.outPath)} className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-emerald-300 flex items-center gap-1">
                          <FolderOpen className="w-3 h-3" /> Open Folder
                        </button>
                      )}
                      {(j.status === 'failed' || j.status === 'cancelled') && (
                        <button onClick={() => { globalRenderQueue.retry(j.id); if (!running) { const next = globalRenderQueue.getNextQueued(); if (next) void executeJob(next); } }} className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300 flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" /> Retry
                        </button>
                      )}
                      {(j.status === 'queued' || j.status === 'running' || j.status === 'validating') && (
                        <button onClick={() => { if (j.id === activeJobId) cancelRef.current = true; else globalRenderQueue.cancel(j.id); }} className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-rose-300">
                          Cancel
                        </button>
                      )}
                      {j.status !== 'running' && j.status !== 'validating' && (
                        <button onClick={() => globalRenderQueue.remove(j.id)} className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400 flex items-center gap-1 ml-auto">
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Live Export Dashboard */}
          {progress.stage !== 'idle' && (
            <div className="bg-zinc-950 border border-zinc-700 rounded-xl p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-zinc-100 flex items-center gap-1.5">
                  {progress.stage === 'completed' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> :
                   progress.stage === 'failed' || progress.stage === 'cancelled' ? <XCircle className="w-4 h-4 text-rose-400" /> :
                   <ShieldCheck className="w-4 h-4 text-amber-300" />}
                  {progress.stage.toUpperCase()} {progress.encoderUsed ? `• ${progress.encoderUsed}` : ''}
                </span>
                <span className="text-zinc-400">
                  Frame {progress.renderingFrame}/{progress.totalFrames} • {progress.currentFps.toFixed(1)} FPS • Elapsed {formatDuration(progress.elapsedSec)}
                  {progress.etaSec !== null ? ` • ETA ${formatDuration(progress.etaSec)}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] text-zinc-500 mb-0.5">Render {Math.round(progress.renderProgress * 100)}%</div>
                  <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden"><div className="h-full bg-amber-400" style={{ width: `${progress.renderProgress * 100}%` }} /></div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500 mb-0.5">Encode {Math.round(progress.encodeProgress * 100)}%</div>
                  <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden"><div className="h-full bg-sky-400" style={{ width: `${progress.encodeProgress * 100}%` }} /></div>
                </div>
              </div>
              {progress.fallbackReason && (
                <div className="text-[10px] text-amber-300">Fallback to CPU (libx264): {progress.fallbackReason}</div>
              )}
              {progress.message && <div className="text-[10px] text-zinc-300">{progress.message}</div>}
              {progress.stage === 'completed' && lastOutPath && (
                <button onClick={() => window.motionflowAPI?.showItem(lastOutPath)} className="self-start text-[11px] text-emerald-300 underline flex items-center gap-1">
                  <FolderOpen className="w-3.5 h-3.5" /> Open Output Folder
                </button>
              )}
            </div>
          )}

          {lastError && <div className="text-xs text-rose-300 bg-rose-950/50 border border-rose-700/60 rounded-lg px-3 py-2">{lastError}</div>}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-zinc-800 bg-zinc-950/60 flex items-center justify-between gap-2">
          <div className="text-[10px] text-zinc-500 truncate">
            {report ? `FFmpeg ready • ${report.hwaccels.length} hwaccels • FFprobe: ${report.ffprobePath ? 'OK' : 'Missing'}` : 'Checking local FFmpeg encoders...'}
          </div>
          <div className="flex items-center gap-2">
            {running ? (
              <button onClick={() => { cancelRef.current = true; }} className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold">
                Cancel Export
              </button>
            ) : (
              <>
                <button onClick={onClose} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200">Close</button>
                <button onClick={handleAddToQueue} disabled={!dims.valid} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 font-semibold disabled:opacity-40">
                  Add to Queue
                </button>
                <button onClick={handleStartNow} disabled={!dims.valid} className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold flex items-center gap-1.5 disabled:opacity-40">
                  <Play className="w-3.5 h-3.5 fill-current" /> Start Export
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
