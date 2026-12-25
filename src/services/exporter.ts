import { ASPECT_DIMENSIONS, Project } from '../schema/project';
import { drawFrame, loadFonts } from '../render/draw';
import { MediaCache } from '../render/mediaCache';
import {
  ConcreteEncoderId,
  ExportConfig,
  ExportProgressSnapshot,
  ExportValidationResult
} from '../types/export';
import { resolveOutputDimensions } from './exportEstimator';

export const projectDuration = (p: Project) =>
  Math.max(1, ...p.clips.map((c) => c.startSec + c.durationSec));

export interface ExportRunResult {
  ok: boolean;
  cancelled?: boolean;
  encoderUsed?: ConcreteEncoderId;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  validation?: ExportValidationResult;
  error?: string;
}

/**
 * Renders the project using src/render/draw.ts as the single source of truth,
 * streams raw RGBA frames (or optional JPEG fallback) over IPC to FFmpeg with backpressure,
 * and validates the final MP4 with FFprobe before reporting success.
 */
export async function exportVideo(
  project: Project,
  outPath: string,
  config: ExportConfig,
  onProgress: (snap: ExportProgressSnapshot) => void,
  isCancelled: () => boolean
): Promise<ExportRunResult> {
  const api = window.motionflowAPI;
  if (!api) {
    return { ok: false, error: 'MP4 export is only available in the desktop app.' };
  }

  const dims = ASPECT_DIMENSIONS[project.aspectRatio];
  const resolved = resolveOutputDimensions(
    project.aspectRatio,
    config.resolutionPreset,
    config.customWidth,
    config.customHeight
  );
  if (!resolved.valid) {
    return { ok: false, error: resolved.error || 'Invalid output resolution.' };
  }

  const { width, height } = resolved;
  const fps = Math.max(12, Math.min(120, Math.round(config.fps || 30)));
  const duration = projectDuration(project);
  const totalFrames = Math.ceil(duration * fps);

  const audio = project.clips
    .filter((c) => c.src && (c.type === 'audio' || c.type === 'video'))
    .filter((c) => !project.tracks.find((t) => t.id === c.trackId)?.muted && c.volume > 0)
    .map((c) => ({
      src: c.src!,
      startSec: c.startSec,
      durationSec: c.durationSec,
      trimStartSec: c.trimStartSec,
      volume: c.volume,
      loop: c.role === 'bgm',
      fadeOut: c.role === 'bgm' ? 1.2 : 0.05
    }));

  const startedAt = Date.now();
  let latestEncodeProgress = 0;
  let latestEncodeFps = 0;

  onProgress({
    stage: 'detecting',
    renderingFrame: 0,
    totalFrames,
    renderProgress: 0,
    encodeProgress: 0,
    currentFps: 0,
    elapsedSec: 0,
    etaSec: null,
    message: 'Preparing fonts, hardware encoder, and FFmpeg pipeline...'
  });

  await loadFonts();
  const media = new MediaCache();

  // Design canvas renders at project's native aspect ratio; output canvas applies fit/cover/stretch cleanly
  const designCanvas = document.createElement('canvas');
  designCanvas.width = dims.width;
  designCanvas.height = dims.height;
  const designCtx = designCanvas.getContext('2d')!;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: config.transferMode === 'raw' })!;

  const unsubProgress = api.onExportProgress?.((p) => {
    latestEncodeProgress = p.encodeProgress;
    if (p.encodeFps > 0) latestEncodeFps = p.encodeFps;
  });

  let startRes;
  try {
    startRes = await api.exportStart({
      outPath,
      width,
      height,
      fps,
      duration: totalFrames / fps,
      encoder: config.encoder,
      qualityPreset: config.qualityPreset,
      advanced: config.advanced,
      audio,
      audioSettings: config.audio,
      transferMode: config.transferMode
    });
  } catch (e: any) {
    unsubProgress?.();
    return {
      ok: false,
      error: String(e?.message || e).replace(/^Error invoking remote method '[^']+': Error: /, '')
    };
  }

  const encoderUsed = startRes.encoderUsed;
  const fallbackReason = startRes.fallbackReason;

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (isCancelled()) {
        await api.exportCancel();
        onProgress({
          stage: 'cancelled',
          renderingFrame: i,
          totalFrames,
          renderProgress: i / totalFrames,
          encodeProgress: latestEncodeProgress,
          currentFps: 0,
          elapsedSec: (Date.now() - startedAt) / 1000,
          etaSec: null,
          encoderUsed,
          message: 'Export cancelled and temporary files removed.'
        });
        return { ok: false, cancelled: true, encoderUsed };
      }

      const t = i / fps;
      const needed = project.clips
        .filter((c) => (c.trackId === 't_video' || c.trackId === 't_overlay') && t >= c.startSec && t < c.startSec + c.durationSec)
        .flatMap((c) => {
          const prev =
            c.trackId === 't_video' && t - c.startSec < 0.4
              ? project.clips.find((p) => p.trackId === 't_video' && p.id !== c.id && Math.abs(p.startSec + p.durationSec - c.startSec) < 0.06)
              : undefined;
          return [{ clip: c, t }, ...(prev ? [{ clip: prev, t: prev.startSec + prev.durationSec }] : [])];
        });

      await media.prepare(needed);

      // Single source of truth: drawFrame in full design coordinates
      designCtx.setTransform(1, 0, 0, 1, 0, 0);
      drawFrame(designCtx, project, t, media, dims.width, dims.height);

      // Aspect-ratio-preserving scaling onto output canvas (never stretches unless explicitly chosen)
      outCtx.setTransform(1, 0, 0, 1, 0, 0);
      outCtx.fillStyle = '#000000';
      outCtx.fillRect(0, 0, width, height);

      if (config.fitMode === 'stretch' || (width / height).toFixed(3) === (dims.width / dims.height).toFixed(3)) {
        outCtx.drawImage(designCanvas, 0, 0, width, height);
      } else {
        const scale =
          config.fitMode === 'cover'
            ? Math.max(width / dims.width, height / dims.height)
            : Math.min(width / dims.width, height / dims.height);
        const dw = dims.width * scale;
        const dh = dims.height * scale;
        outCtx.drawImage(designCanvas, (width - dw) / 2, (height - dh) / 2, dw, dh);
      }

      if (startRes.transferMode === 'raw') {
        const imgData = outCtx.getImageData(0, 0, width, height);
        await api.exportFrame(imgData.data.buffer);
      } else {
        const blob = await new Promise<Blob>((res, rej) =>
          outCanvas.toBlob((b) => (b ? res(b) : rej(new Error('JPEG frame encode failed'))), 'image/jpeg', 0.94)
        );
        await api.exportFrame(await blob.arrayBuffer());
      }

      const doneFrames = i + 1;
      const elapsedSec = (Date.now() - startedAt) / 1000;
      const renderFps = elapsedSec > 0.1 ? doneFrames / elapsedSec : 0;
      const renderProgress = doneFrames / totalFrames;
      const etaSec = renderFps > 0.1 ? Math.max(0, (totalFrames - doneFrames) / renderFps) : null;

      onProgress({
        stage: 'rendering',
        renderingFrame: doneFrames,
        totalFrames,
        renderProgress,
        encodeProgress: Math.max(latestEncodeProgress, renderProgress * 0.95),
        currentFps: latestEncodeFps > 0 ? latestEncodeFps : renderFps,
        elapsedSec,
        etaSec,
        encoderUsed,
        fallbackReason
      });
    }

    onProgress({
      stage: 'validating',
      renderingFrame: totalFrames,
      totalFrames,
      renderProgress: 1,
      encodeProgress: 0.99,
      currentFps: latestEncodeFps,
      elapsedSec: (Date.now() - startedAt) / 1000,
      etaSec: null,
      encoderUsed,
      fallbackReason,
      message: 'Finalizing MP4 & running FFprobe validation...'
    });

    const finishRes = await api.exportFinish();
    if (!finishRes.ok || !finishRes.validation.valid) {
      const errMsg = finishRes.validation.errors.join(' | ') || 'FFprobe validation failed.';
      onProgress({
        stage: 'failed',
        renderingFrame: totalFrames,
        totalFrames,
        renderProgress: 1,
        encodeProgress: 1,
        currentFps: 0,
        elapsedSec: (Date.now() - startedAt) / 1000,
        etaSec: null,
        encoderUsed,
        message: errMsg
      });
      return { ok: false, encoderUsed, validation: finishRes.validation, error: errMsg };
    }

    onProgress({
      stage: 'completed',
      renderingFrame: totalFrames,
      totalFrames,
      renderProgress: 1,
      encodeProgress: 1,
      currentFps: latestEncodeFps,
      elapsedSec: (Date.now() - startedAt) / 1000,
      etaSec: 0,
      encoderUsed,
      fallbackReason,
      message: 'Export verified & ready!'
    });
    return {
      ok: true,
      encoderUsed,
      fallbackUsed: startRes.fallbackUsed,
      fallbackReason,
      validation: finishRes.validation
    };
  } catch (e: any) {
    try { await api.exportCancel(); } catch {}
    const msg = String(e?.message || e).replace(/^Error invoking remote method '[^']+': Error: /, '');
    onProgress({
      stage: 'failed',
      renderingFrame: 0,
      totalFrames,
      renderProgress: 0,
      encodeProgress: latestEncodeProgress,
      currentFps: 0,
      elapsedSec: (Date.now() - startedAt) / 1000,
      etaSec: null,
      encoderUsed,
      message: msg
    });
    return { ok: false, encoderUsed, error: msg };
  } finally {
    unsubProgress?.();
  }
}
