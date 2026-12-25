import React, { useEffect, useRef, useState } from 'react';
import { Copy, Lock, Redo2, Scissors, Trash2, Undo2, Unlock, Volume2, VolumeX } from 'lucide-react';
import { Clip } from '../schema/project';
import { useEditorStore } from '../store/useEditorStore';
import { AudioWaveform } from './AudioWaveform';

type DragMode = 'move' | 'left' | 'right';
interface Drag {
  id: string;
  mode: DragMode;
  x: number;
  orig: Clip;
  origMap: Record<string, Clip>;
  patches: Record<string, Partial<Clip>>;
}

const COLORS: Record<Clip['type'], string> = {
  scene: 'bg-amber-600/85 border-amber-300/60 text-zinc-950',
  image: 'bg-emerald-600/80 border-emerald-400/50',
  video: 'bg-sky-600/80 border-sky-400/50',
  caption: 'bg-purple-600/80 border-purple-400/50',
  audio: 'bg-rose-600/80 border-rose-400/50'
};

const r2 = (n: number) => Number(n.toFixed(2));

export const Timeline: React.FC = () => {
  const {
    project,
    selectedClipId,
    selectedClipIds,
    playheadSec,
    isPlaying,
    setSelectedClipId,
    toggleSelectClip,
    setPlayheadSec,
    splitClipAtPlayhead,
    deleteSelectedClips,
    duplicateClip,
    updateClipsBatch,
    toggleTrack,
    undo,
    redo,
    past,
    future,
    getTotalDurationSec
  } = useEditorStore();
  const [px, setPx] = useState(56);
  const [drag, setDrag] = useState<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const totalDur = Math.max(getTotalDurationSec() + 4, 15);
  const selSet = new Set(selectedClipIds.length ? selectedClipIds : selectedClipId ? [selectedClipId] : []);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !isPlaying) return;
    const x = playheadSec * px;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - 40;
  }, [playheadSec, isPlaying, px]);

  const scrub = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setPlayheadSec((e.clientX - rect.left) / px);
  };

  const snap = (t: number, ignoreIds: Set<string>) => {
    const edges = [
      0,
      playheadSec,
      ...project.clips.filter((c) => !ignoreIds.has(c.id)).flatMap((c) => [c.startSec, c.startSec + c.durationSec])
    ];
    const best = edges.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), edges[0]);
    return Math.abs(best - t) * px <= 7 ? best : t;
  };

  const onDragMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const { orig, mode, id, origMap } = drag;
    const dt = (e.clientX - drag.x) / px;
    const end = orig.startSec + orig.durationSec;
    const movingIds = new Set(Object.keys(origMap));
    const patches: Record<string, Partial<Clip>> = {};

    if (mode === 'move') {
      let targetStart = orig.startSec + dt;
      const snappedStart = snap(targetStart, movingIds);
      targetStart = snappedStart !== targetStart ? snappedStart : snap(targetStart + orig.durationSec, movingIds) - orig.durationSec;
      let delta = targetStart - orig.startSec;
      // Keep every clip in the multi-selection >= 0s while preserving relative spacing
      const minOrigStart = Math.min(...Object.values(origMap).map((c) => c.startSec));
      if (minOrigStart + delta < 0) delta = -minOrigStart;
      for (const [cid, c] of Object.entries(origMap)) {
        patches[cid] = { startSec: r2(Math.max(0, c.startSec + delta)) };
      }
    } else if (mode === 'right') {
      patches[id] = { durationSec: r2(Math.max(0.2, snap(end + dt, new Set([id])) - orig.startSec)) };
    } else {
      const trimmable = orig.type === 'video' || orig.type === 'audio';
      const min = trimmable ? Math.max(0, orig.startSec - orig.trimStartSec) : 0;
      const start = Math.min(end - 0.2, Math.max(min, snap(orig.startSec + dt, new Set([id]))));
      const p: Partial<Clip> = { startSec: r2(start), durationSec: r2(end - start) };
      if (trimmable) p.trimStartSec = r2(orig.trimStartSec + (start - orig.startSec));
      patches[id] = p;
    }

    if (Math.abs(e.clientX - drag.x) > 3 || Object.keys(drag.patches).length) {
      setDrag({ ...drag, patches });
    }
  };

  const onDragEnd = () => {
    if (drag) {
      const updates = Object.entries(drag.patches).map(([id, patch]) => ({ id, patch }));
      if (updates.length > 0) updateClipsBatch(updates);
    }
    setDrag(null);
  };

  const startDrag = (e: React.PointerEvent, clip: Clip, mode: DragMode, locked: boolean) => {
    e.stopPropagation();
    const multiKey = e.shiftKey || e.ctrlKey || e.metaKey;
    if (multiKey && mode === 'move') {
      toggleSelectClip(clip.id);
      return;
    }
    const alreadyInGroup = selSet.has(clip.id) && selSet.size > 1 && mode === 'move';
    if (!alreadyInGroup) {
      setSelectedClipId(clip.id);
    }
    if (locked || e.button !== 0) return;

    const activeIds = alreadyInGroup ? Array.from(selSet) : [clip.id];
    const origMap: Record<string, Clip> = {};
    for (const c of project.clips) {
      const tr = project.tracks.find((t) => t.id === c.trackId);
      if (activeIds.includes(c.id) && !tr?.locked) {
        origMap[c.id] = c;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: clip.id, mode, x: e.clientX, orig: clip, origMap, patches: {} });
  };

  const btn = 'flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40';

  return (
    <div className="h-60 bg-zinc-900 border-t border-zinc-800 flex flex-col shrink-0">
      <div className="h-9 px-3 border-b border-zinc-800 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <button onClick={splitClipAtPlayhead} disabled={!selectedClipId} className={btn}><Scissors className="w-3.5 h-3.5" /> Split (S)</button>
          <button onClick={() => selectedClipId && duplicateClip(selectedClipId)} disabled={!selectedClipId} className={btn}><Copy className="w-3.5 h-3.5" /> Duplicate</button>
          <button onClick={deleteSelectedClips} disabled={selSet.size === 0} className={btn}>
            <Trash2 className="w-3.5 h-3.5" /> Delete{selSet.size > 1 ? ` (${selSet.size})` : ''}
          </button>
          {selSet.size > 1 && (
            <span className="text-[11px] text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded px-2 py-0.5">
              {selSet.size}টি ক্লিপ সিলেক্টেড — ড্র্যাগ করে একসাথে সরান
            </span>
          )}
          {selSet.size <= 1 && (
            <span className="hidden md:inline text-[10px] text-zinc-500">Shift/Ctrl+Click: Multi-Select</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-zinc-500">Zoom</span>
          <input type="range" min={12} max={160} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-28" />
          <button onClick={undo} disabled={past.length === 0} className={btn}><Undo2 className="w-3.5 h-3.5" /></button>
          <button onClick={redo} disabled={future.length === 0} className={btn}><Redo2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="w-44 shrink-0 bg-zinc-950 border-r border-zinc-800 flex flex-col">
          <div className="h-6 border-b border-zinc-800 text-[10px] text-zinc-500 flex items-center px-2">TRACKS</div>
          {project.tracks.map((track) => (
            <div key={track.id} className="h-11 border-b border-zinc-800/80 px-2 flex items-center gap-1 text-[11px] font-medium text-zinc-300">
              <span className="truncate flex-1">{track.name}</span>
              <button onClick={() => toggleTrack(track.id, 'muted')} title="Mute / Hide" className={track.muted ? 'text-rose-400' : 'text-zinc-500'}>
                {track.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => toggleTrack(track.id, 'locked')} title="Lock" className={track.locked ? 'text-amber-400' : 'text-zinc-500'}>
                {track.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>

        <div ref={scroller} className="flex-1 overflow-x-auto overflow-y-hidden relative">
          <div style={{ width: totalDur * px }} className="relative h-full">
            <div
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
              onPointerMove={(e) => e.buttons === 1 && scrub(e)}
              className="h-6 border-b border-zinc-800 bg-zinc-950/60 cursor-pointer relative"
            >
              {Array.from({ length: Math.ceil(totalDur) }).map((_, sec) => (
                <div key={sec} className="absolute top-0 bottom-0 border-l border-zinc-700/60 text-[10px] text-zinc-500 pl-1 pointer-events-none" style={{ left: sec * px }}>
                  {sec % (px < 30 ? 5 : 1) === 0 ? `${sec}s` : ''}
                </div>
              ))}
            </div>

            {project.tracks.map((track) => (
              <div key={track.id} onPointerDown={scrub} className="h-11 border-b border-zinc-800/60 relative">
                {project.clips.filter((c) => c.trackId === track.id).map((original) => {
                  const patch = drag?.patches[original.id];
                  const clip = patch ? { ...original, ...patch } : original;
                  const isSelected = selSet.has(clip.id);
                  const isPrimary = selectedClipId === clip.id;
                  const clipWidth = Math.max(clip.durationSec * px, 8);
                  return (
                    <div
                      key={clip.id}
                      onPointerDown={(e) => startDrag(e, original, 'move', track.locked)}
                      onPointerMove={onDragMove}
                      onPointerUp={onDragEnd}
                      style={{ left: clip.startSec * px, width: clipWidth }}
                      className={`absolute top-1 bottom-1 rounded-md border px-2 flex items-center text-[11px] font-semibold cursor-grab touch-none overflow-hidden ${COLORS[clip.type]} ${isPrimary ? 'ring-2 ring-white z-10' : isSelected ? 'ring-2 ring-amber-300 z-10' : 'opacity-90'}`}
                    >
                      {clip.type === 'audio' && clip.src && (
                        <AudioWaveform src={clip.src} bars={Math.max(12, Math.min(120, Math.round(clipWidth / 5)))} />
                      )}
                      <span className="truncate relative z-10 drop-shadow">{clip.type === 'audio' ? clip.label : clip.text || clip.label}</span>
                      {!track.locked && (['left', 'right'] as const).map((side) => (
                        <div
                          key={side}
                          onPointerDown={(e) => startDrag(e, original, side, track.locked)}
                          onPointerMove={(e) => { e.stopPropagation(); onDragMove(e); }}
                          onPointerUp={(e) => { e.stopPropagation(); onDragEnd(); }}
                          className={`absolute top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/60 z-20 ${side === 'left' ? 'left-0' : 'right-0'}`}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}

            <div className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none z-20" style={{ left: playheadSec * px }}>
              <div className="w-2.5 h-2.5 bg-amber-400 -ml-1 rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
