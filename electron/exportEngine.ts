import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import path from 'path';
import type {
  ConcreteEncoderId,
  ExportAdvancedSettings,
  ExportAudioItem,
  ExportAudioSettings,
  ExportEncodeProgress,
  ExportEncoderInfo,
  ExportStartRequest,
  ExportValidationResult,
  HardwareDetectionReport,
  QualityPresetId,
  VideoEncoderId
} from '../src/types/export';

const CANDIDATE_ENCODERS: { id: ConcreteEncoderId; label: string; vendor: 'NVIDIA' | 'Intel' | 'AMD' | 'CPU' }[] = [
  { id: 'h264_nvenc', label: 'NVIDIA NVENC', vendor: 'NVIDIA' },
  { id: 'h264_qsv', label: 'Intel Quick Sync (QSV)', vendor: 'Intel' },
  { id: 'h264_amf', label: 'AMD AMF', vendor: 'AMD' },
  { id: 'libx264', label: 'CPU (libx264)', vendor: 'CPU' }
];

let cachedReport: HardwareDetectionReport | null = null;

function runCapture(bin: string, args: string[], timeoutMs = 10000): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let done = false;
    let timedOut = false;
    let proc: ChildProcessWithoutNullStreams | null = null;
    const timer = setTimeout(() => {
      if (done) return;
      timedOut = true;
      try { proc?.kill('SIGKILL'); } catch {}
    }, timeoutMs);

    try {
      proc = spawn(bin, args);
      proc.stdout.on('data', (d) => (stdout += String(d)));
      proc.stderr.on('data', (d) => (stderr += String(d)));
      proc.on('error', (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: stderr + err.message, timedOut });
      });
      proc.on('close', (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code, stdout, stderr, timedOut });
      });
    } catch (err: any) {
      done = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err?.message || err), timedOut });
    }
  });
}

export function resolveFfprobePath(ffmpegPath: string): string | null {
  const dir = path.dirname(ffmpegPath);
  const exe = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  const sibling = path.join(dir, exe);
  if (fs.existsSync(sibling)) return sibling;
  return process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
}

function encoderTestArgs(id: ConcreteEncoderId): string[] {
  const common = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30', '-frames:v', '3', '-pix_fmt', 'yuv420p'];
  if (id === 'h264_nvenc') return [...common, '-c:v', 'h264_nvenc', '-preset', 'p2', '-f', 'null', '-'];
  if (id === 'h264_qsv') return [...common, '-c:v', 'h264_qsv', '-preset', 'veryfast', '-f', 'null', '-'];
  if (id === 'h264_amf') return [...common, '-c:v', 'h264_amf', '-quality', 'speed', '-f', 'null', '-'];
  return [...common, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-f', 'null', '-'];
}

export async function detectHardwareEncoders(ffmpegPath: string, forceRefresh = false): Promise<HardwareDetectionReport> {
  if (cachedReport && !forceRefresh) return cachedReport;

  const [verRes, encRes, hwRes] = await Promise.all([
    runCapture(ffmpegPath, ['-version'], 6000),
    runCapture(ffmpegPath, ['-hide_banner', '-encoders'], 6000),
    runCapture(ffmpegPath, ['-hide_banner', '-hwaccels'], 6000)
  ]);

  const versionLine = (verRes.stdout.split(/\r?\n/)[0] || 'Unknown FFmpeg version').trim();
  const encoderListText = encRes.stdout;
  const hwaccels = hwRes.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.toLowerCase().includes('hardware acceleration'));

  const encoders: ExportEncoderInfo[] = [];
  for (const cand of CANDIDATE_ENCODERS) {
    const listed = new RegExp(`\\b${cand.id}\\b`).test(encoderListText);
    if (!listed) {
      encoders.push({
        ...cand,
        listedInFfmpeg: false,
        usable: false,
        reason: `Not compiled into this FFmpeg build (${cand.id} missing).`
      });
      continue;
    }
    const t0 = Date.now();
    const test = await runCapture(ffmpegPath, encoderTestArgs(cand.id), 10000);
    const ms = Date.now() - t0;
    if (test.code === 0) {
      encoders.push({ ...cand, listedInFfmpeg: true, usable: true, testEncodeMs: ms });
    } else {
      const reason = test.timedOut
        ? 'Test encode timed out.'
        : (test.stderr.trim().split(/\r?\n/).slice(-1)[0] || 'Driver or hardware unavailable.').slice(0, 140);
      encoders.push({ ...cand, listedInFfmpeg: true, usable: false, reason, testEncodeMs: ms });
    }
  }

  const recommended: ConcreteEncoderId =
    encoders.find((e) => e.id !== 'libx264' && e.usable)?.id ||
    (encoders.find((e) => e.id === 'libx264' && e.usable)?.id ?? 'libx264');

  const ffprobeBin = resolveFfprobePath(ffmpegPath);
  let verifiedFfprobe: string | null = null;
  if (ffprobeBin) {
    const probeCheck = await runCapture(ffprobeBin, ['-version'], 4000);
    if (probeCheck.code === 0) verifiedFfprobe = ffprobeBin;
  }

  cachedReport = {
    ffmpegPath,
    ffmpegVersion: versionLine,
    ffprobePath: verifiedFfprobe,
    hwaccels,
    encoders,
    recommended,
    checkedAt: new Date().toISOString()
  };
  return cachedReport;
}

export function selectEncoderChain(requested: VideoEncoderId, report: HardwareDetectionReport): ConcreteEncoderId[] {
  const usableIds = new Set(report.encoders.filter((e) => e.usable).map((e) => e.id));
  if (requested === 'auto') {
    const chain: ConcreteEncoderId[] = [];
    for (const id of ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'] as ConcreteEncoderId[]) {
      if (usableIds.has(id)) chain.push(id);
    }
    return chain.length ? chain : ['libx264'];
  }
  const chain: ConcreteEncoderId[] = [requested];
  if (requested !== 'libx264' && usableIds.has('libx264')) {
    chain.push('libx264');
  }
  return chain;
}

export function buildVideoEncoderArgs(
  encoder: ConcreteEncoderId,
  qualityPreset: QualityPresetId,
  fps: number,
  adv: ExportAdvancedSettings
): string[] {
  const gop = Math.max(12, Math.round((adv.gopSec && adv.gopSec > 0 ? adv.gopSec : 2) * fps));
  const useBitrate = qualityPreset === 'custom' && Boolean(adv.bitrateKbps && adv.bitrateKbps > 0);
  const args: string[] = ['-c:v', encoder, '-g', String(gop)];

  const qDefault = qualityPreset === 'draft' ? 26 : qualityPreset === 'high' ? 16 : 20;
  const qVal = Math.max(1, Math.min(51, Math.round(qualityPreset === 'custom' ? adv.qualityValue || qDefault : qDefault)));

  if (encoder === 'libx264') {
    const preset = qualityPreset === 'custom' && adv.preset
      ? adv.preset
      : qualityPreset === 'draft' ? 'ultrafast' : qualityPreset === 'high' ? 'medium' : 'veryfast';
    args.push('-preset', preset);
    if (useBitrate) {
      args.push('-b:v', `${Math.round(adv.bitrateKbps!)}k`);
      if (adv.maxBitrateKbps) args.push('-maxrate', `${Math.round(adv.maxBitrateKbps)}k`);
      if (adv.bufferSizeKbps) args.push('-bufsize', `${Math.round(adv.bufferSizeKbps)}k`);
    } else {
      args.push('-crf', String(qVal));
    }
    if (adv.profile) args.push('-profile:v', adv.profile);
    if (adv.level) args.push('-level:v', adv.level);
    if (adv.bframes !== undefined) args.push('-bf', String(Math.max(0, Math.min(4, Math.round(adv.bframes)))));
  } else if (encoder === 'h264_nvenc') {
    const nvPreset = qualityPreset === 'custom' && adv.preset && /^p[1-7]$/.test(adv.preset)
      ? adv.preset
      : qualityPreset === 'draft' ? 'p2' : qualityPreset === 'high' ? 'p6' : 'p4';
    args.push('-preset', nvPreset);
    if (useBitrate) {
      args.push('-rc', 'vbr', '-b:v', `${Math.round(adv.bitrateKbps!)}k`);
      if (adv.maxBitrateKbps) args.push('-maxrate', `${Math.round(adv.maxBitrateKbps)}k`);
      if (adv.bufferSizeKbps) args.push('-bufsize', `${Math.round(adv.bufferSizeKbps)}k`);
    } else {
      args.push('-rc', 'vbr', '-cq', String(qVal), '-b:v', '0');
    }
    if (adv.profile) args.push('-profile:v', adv.profile);
    if (adv.bframes !== undefined) args.push('-bf', String(Math.max(0, Math.min(4, Math.round(adv.bframes)))));
  } else if (encoder === 'h264_qsv') {
    const qsvPreset = qualityPreset === 'custom' && adv.preset && ['veryfast', 'faster', 'fast', 'medium', 'slow'].includes(adv.preset)
      ? adv.preset
      : qualityPreset === 'draft' ? 'veryfast' : qualityPreset === 'high' ? 'slow' : 'medium';
    args.push('-preset', qsvPreset);
    if (useBitrate) {
      args.push('-b:v', `${Math.round(adv.bitrateKbps!)}k`);
      if (adv.maxBitrateKbps) args.push('-maxrate', `${Math.round(adv.maxBitrateKbps)}k`);
      if (adv.bufferSizeKbps) args.push('-bufsize', `${Math.round(adv.bufferSizeKbps)}k`);
    } else {
      args.push('-global_quality', String(qVal));
    }
  } else if (encoder === 'h264_amf') {
    const amfQuality = qualityPreset === 'draft' ? 'speed' : qualityPreset === 'high' ? 'quality' : 'balanced';
    args.push('-quality', amfQuality);
    if (useBitrate) {
      args.push('-rc', 'vbr_peak', '-b:v', `${Math.round(adv.bitrateKbps!)}k`);
      if (adv.maxBitrateKbps) args.push('-maxrate', `${Math.round(adv.maxBitrateKbps)}k`);
      if (adv.bufferSizeKbps) args.push('-bufsize', `${Math.round(adv.bufferSizeKbps)}k`);
    } else {
      args.push('-rc', 'cqp', '-qp_i', String(qVal), '-qp_p', String(Math.min(51, qVal + 2)));
    }
  }

  // Broadly compatible SDR Rec.709 YUV420P MP4 metadata
  args.push(
    '-pix_fmt', 'yuv420p',
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-movflags', '+faststart'
  );
  return args;
}

/**
 * Builds FFmpeg audio input args and filter_complex graph.
 * Fixes the v2.1 sidechaincompress bug by using asplit=2 and tracking the actual BGM input index
 * even when earlier clips are skipped.
 */
export function buildAudioFilterGraph(
  audioItems: { item: ExportAudioItem; file: string }[],
  duration: number,
  settings: ExportAudioSettings
): { inputArgs: string[]; filterComplex: string | null; streamCount: number } {
  const inputArgs: string[] = [];
  const filters: string[] = [];
  let n = 0;
  let bgmStreamNum: number | null = null;
  const sr = settings.sampleRate === 44100 ? 44100 : 48000;

  for (const { item, file } of audioItems) {
    const dur = Math.min(item.durationSec, duration - item.startSec);
    if (dur <= 0) continue;
    if (item.loop) inputArgs.push('-stream_loop', '-1');
    inputArgs.push('-ss', String(Math.max(0, item.trimStartSec)), '-t', dur.toFixed(3), '-i', file);
    n++;
    if (item.loop && bgmStreamNum === null) bgmStreamNum = n;
    const clipFadeOut = Math.min(item.fadeOut || 0.05, dur / 2);
    const delayMs = Math.max(0, Math.round(item.startSec * 1000));
    filters.push(
      `[${n}:a]aformat=sample_rates=${sr}:channel_layouts=stereo,volume=${item.volume},` +
      `afade=t=out:st=${Math.max(0, dur - clipFadeOut).toFixed(3)}:d=${clipFadeOut.toFixed(3)},` +
      `adelay=${delayMs}:all=1[a${n}]`
    );
  }

  if (n === 0) return { inputArgs: [], filterComplex: null, streamCount: 0 };

  let currentLabel = '';
  if (settings.ducking && n > 1 && bgmStreamNum !== null) {
    const bgmLabel = `[a${bgmStreamNum}]`;
    const others = Array.from({ length: n }, (_, i) => i + 1)
      .filter((idx) => idx !== bgmStreamNum)
      .map((idx) => `[a${idx}]`);
    if (others.length === 1) {
      filters.push(`${others[0]}asplit=2[sc_ref][sc_out]`);
    } else {
      filters.push(`${others.join('')}amix=inputs=${others.length}:normalize=0,asplit=2[sc_ref][sc_out]`);
    }
    filters.push(`${bgmLabel}[sc_ref]sidechaincompress=threshold=0.05:ratio=6:attack=80:release=420[bgm_duck]`);
    filters.push(`[bgm_duck][sc_out]amix=inputs=2:normalize=0:dropout_transition=0[amixed]`);
    currentLabel = '[amixed]';
  } else if (n === 1) {
    currentLabel = '[a1]';
  } else {
    const allLabels = Array.from({ length: n }, (_, i) => `[a${i + 1}]`).join('');
    filters.push(`${allLabels}amix=inputs=${n}:normalize=0:dropout_transition=0[amixed]`);
    currentLabel = '[amixed]';
  }

  const postChain: string[] = [];
  if (settings.loudnorm) postChain.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  if (settings.fadeInSec && settings.fadeInSec > 0) {
    const fi = Math.min(settings.fadeInSec, duration / 2);
    postChain.push(`afade=t=in:st=0:d=${fi.toFixed(3)}`);
  }
  if (settings.fadeOutSec && settings.fadeOutSec > 0) {
    const fo = Math.min(settings.fadeOutSec, duration / 2);
    postChain.push(`afade=t=out:st=${Math.max(0, duration - fo).toFixed(3)}:d=${fo.toFixed(3)}`);
  }
  if (settings.limiter) postChain.push('alimiter=limit=0.95');
  postChain.push('apad');

  filters.push(`${currentLabel}${postChain.join(',')}[aout]`);
  return { inputArgs, filterComplex: filters.join(';'), streamCount: n };
}

export function buildFfmpegExportArgs(
  req: ExportStartRequest,
  encoder: ConcreteEncoderId,
  audioPlan: { inputArgs: string[]; filterComplex: string | null; streamCount: number },
  tmpPath: string
): string[] {
  const inputVideoArgs =
    req.transferMode === 'raw'
      ? ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${req.width}x${req.height}`, '-r', String(req.fps), '-i', 'pipe:0']
      : ['-f', 'image2pipe', '-framerate', String(req.fps), '-c:v', 'mjpeg', '-i', 'pipe:0'];

  const vf =
    req.transferMode === 'raw'
      ? 'scale=in_range=full:out_range=tv,format=yuv420p'
      : 'scale=in_range=full:out_range=tv,format=yuv420p';

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-progress', 'pipe:2',
    '-nostats',
    ...inputVideoArgs,
    ...audioPlan.inputArgs
  ];

  if (audioPlan.streamCount > 0 && audioPlan.filterComplex) {
    const sr = req.audioSettings.sampleRate === 44100 ? 44100 : 48000;
    const br = [128, 192, 256, 320].includes(req.audioSettings.bitrateKbps) ? req.audioSettings.bitrateKbps : 192;
    args.push(
      '-filter_complex', audioPlan.filterComplex,
      '-map', '0:v',
      '-map', '[aout]',
      '-c:a', 'aac',
      '-profile:a', 'aac_low',
      '-ar', String(sr),
      '-ac', '2',
      '-b:a', `${br}k`
    );
  } else {
    args.push('-map', '0:v');
  }

  args.push(
    '-vf', vf,
    ...buildVideoEncoderArgs(encoder, req.qualityPreset, req.fps, req.advanced),
    '-r', String(req.fps),
    '-map_metadata', '-1',
    '-map_chapters', '-1',
    '-t', req.duration.toFixed(3),
    tmpPath
  );
  return args;
}

export function parseFfmpegProgressBlock(chunk: string, totalDurationSec: number): ExportEncodeProgress | null {
  const timeMatch = chunk.match(/out_time_us=(\d+)/) || chunk.match(/out_time_ms=(\d+)/);
  if (!timeMatch) return null;
  const outTimeSec = Number(timeMatch[1]) / 1_000_000;
  const fpsMatch = chunk.match(/fps=([\d.]+)/);
  const speedMatch = chunk.match(/speed=\s*([^\s]+)/);
  return {
    outTimeSec,
    encodeProgress: totalDurationSec > 0 ? Math.max(0, Math.min(1, outTimeSec / totalDurationSec)) : 0,
    encodeFps: fpsMatch ? Number(fpsMatch[1]) : 0,
    speed: speedMatch ? speedMatch[1] : undefined
  };
}

function parseFraction(rate?: string): number | undefined {
  if (!rate) return undefined;
  const parts = rate.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num)) return num / den;
  }
  const v = Number(rate);
  return Number.isFinite(v) ? v : undefined;
}

export async function validateExportWithFfprobe(
  ffmpegPath: string,
  filePath: string,
  expected: { width: number; height: number; fps: number; durationSec: number; expectAudio: boolean }
): Promise<ExportValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const base: ExportValidationResult = {
    valid: false,
    filePath,
    fileSizeBytes: 0,
    containerValid: false,
    hasVideo: false,
    hasAudio: false,
    decodeOk: false,
    errors,
    warnings
  };

  if (!fs.existsSync(filePath)) {
    errors.push('Output file does not exist.');
    return base;
  }
  const stat = fs.statSync(filePath);
  base.fileSizeBytes = stat.size;
  if (stat.size <= 0) {
    errors.push('Output file is empty (0 bytes).');
    return base;
  }

  const ffprobePath = resolveFfprobePath(ffmpegPath);
  if (!ffprobePath) {
    warnings.push('ffprobe binary not found; skipped deep stream validation.');
    base.valid = true;
    base.decodeOk = true;
    base.containerValid = true;
    return base;
  }

  const probe = await runCapture(ffprobePath, [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath
  ], 15000);

  if (probe.code !== 0) {
    errors.push(`FFprobe failed: ${probe.stderr.trim() || 'Invalid container'}`);
    return base;
  }

  let parsed: any;
  try {
    parsed = JSON.parse(probe.stdout);
  } catch {
    errors.push('FFprobe returned invalid JSON.');
    return base;
  }

  const fmtName = String(parsed.format?.format_name || '');
  base.containerValid = fmtName.includes('mp4') || fmtName.includes('mov');
  if (!base.containerValid) errors.push(`Unexpected container format: ${fmtName}`);

  const streams: any[] = Array.isArray(parsed.streams) ? parsed.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  const aStream = streams.find((s) => s.codec_type === 'audio');

  if (!vStream) {
    errors.push('Missing H.264 video stream.');
  } else {
    base.hasVideo = true;
    base.videoCodec = vStream.codec_name;
    base.width = Number(vStream.width);
    base.height = Number(vStream.height);
    base.fps = parseFraction(vStream.avg_frame_rate) || parseFraction(vStream.r_frame_rate);
    if (base.videoCodec !== 'h264') errors.push(`Expected video codec h264, got ${base.videoCodec}.`);
    if (base.width !== expected.width || base.height !== expected.height) {
      errors.push(`Resolution mismatch: expected ${expected.width}x${expected.height}, got ${base.width}x${base.height}.`);
    }
    if (base.fps && Math.abs(base.fps - expected.fps) > 0.5) {
      warnings.push(`FPS slightly off: expected ${expected.fps}, got ${base.fps.toFixed(2)}.`);
    }
  }

  const fmtDur = Number(parsed.format?.duration || vStream?.duration || 0);
  base.durationSec = fmtDur;
  const durTol = Math.max(0.25, expected.durationSec * 0.03);
  if (Math.abs(fmtDur - expected.durationSec) > durTol) {
    errors.push(`Duration mismatch: expected ${expected.durationSec.toFixed(2)}s, got ${fmtDur.toFixed(2)}s.`);
  }

  if (aStream) {
    base.hasAudio = true;
    base.audioCodec = aStream.codec_name;
    base.audioSampleRate = Number(aStream.sample_rate);
    if (base.audioCodec !== 'aac') errors.push(`Expected audio codec aac, got ${base.audioCodec}.`);
    const vDur = Number(vStream?.duration || fmtDur);
    const aDur = Number(aStream.duration || fmtDur);
    base.avSyncDeltaSec = Number(Math.abs(vDur - aDur).toFixed(3));
    if (base.avSyncDeltaSec > 0.5) {
      warnings.push(`A/V duration delta is ${base.avSyncDeltaSec.toFixed(3)}s.`);
    }
  } else if (expected.expectAudio) {
    errors.push('Project contains audio, but output MP4 has no audio stream.');
  }

  // Decode integrity check (fast null decode)
  const dec = await runCapture(ffmpegPath, ['-v', 'error', '-i', filePath, '-f', 'null', '-'], 25000);
  base.decodeOk = dec.code === 0 && !dec.stderr.trim();
  if (!base.decodeOk) {
    errors.push(`Decode check error: ${dec.stderr.trim().slice(0, 220) || `exit code ${dec.code}`}`);
  }

  base.valid = errors.length === 0;
  return base;
}
