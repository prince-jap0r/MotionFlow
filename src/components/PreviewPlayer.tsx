import React, { useEffect, useRef } from 'react';
import { Pause, Play, SkipBack } from 'lucide-react';
import { ASPECT_DIMENSIONS } from '../schema/project';
import { useEditorStore } from '../store/useEditorStore';
import { drawFrame, loadFonts } from '../render/draw';
import { MediaCache } from '../render/mediaCache';
import { projectDuration } from '../services/exporter';

const formatTime = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;

export const PreviewPlayer: React.FC = () => {
  const { project, playheadSec, isPlaying, setPlayheadSec, setIsPlaying } = useEditorStore();
  const totalDur = projectDuration(project);
  const dims = ASPECT_DIMENSIONS[project.aspectRatio];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const media = useRef(new MediaCache());
  // preview renders at a reduced resolution; layout coordinates stay identical to export
  const k = Math.min(1, 960 / Math.max(dims.width, dims.height));

  const paint = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = useEditorStore.getState();
    const d = ASPECT_DIMENSIONS[s.project.aspectRatio];
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(canvas.width / d.width, 0, 0, canvas.height / d.height, 0, 0);
    drawFrame(ctx, s.project, s.playheadSec, media.current, d.width, d.height);
  };

  useEffect(() => {
    media.current.onUpdate = paint;
    loadFonts().then(paint);
    return () => media.current.pauseAll();
  }, []);

  useEffect(() => {
    media.current.sync(project, playheadSec, isPlaying);
    paint();
  });

  useEffect(() => {
    if (!isPlaying) return;
    if (useEditorStore.getState().playheadSec >= totalDur - 0.05) setPlayheadSec(0);
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now: number) {
      const next = useEditorStore.getState().playheadSec + Math.max(0, now - last) / 1000;
      last = now;
      if (next >= totalDur) {
        setIsPlaying(false);
        setPlayheadSec(totalDur);
        return;
      }
      setPlayheadSec(next);
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, totalDur, setPlayheadSec, setIsPlaying]);

  return (
    <div className="flex-1 flex flex-col items-center bg-zinc-950/90 p-4 min-h-0 min-w-0">
      <div className="flex-1 w-full min-h-0 relative">
        <canvas
          ref={canvasRef}
          width={Math.round(dims.width * k)}
          height={Math.round(dims.height * k)}
          className="absolute inset-0 m-auto max-w-full max-h-full rounded-xl border border-zinc-800 shadow-2xl"
        />
      </div>

      <div className="mt-3 flex items-center gap-3 bg-zinc-900/90 border border-zinc-800 px-4 py-1.5 rounded-full shrink-0">
        <button onClick={() => { setIsPlaying(false); setPlayheadSec(0); }} className="text-zinc-400 hover:text-white transition">
          <SkipBack className="w-4 h-4" />
        </button>
        <button onClick={() => setIsPlaying(!isPlaying)} className="w-8 h-8 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 flex items-center justify-center transition">
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <span className="font-mono text-xs text-zinc-300 tabular-nums">
          {formatTime(playheadSec)} / {formatTime(totalDur)}
        </span>
        {project.captionMode === 'clean' && <span className="text-[10px] text-zinc-400">Clean Mode (.srt only)</span>}
      </div>
    </div>
  );
};
