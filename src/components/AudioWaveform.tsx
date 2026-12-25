import React, { useEffect, useState } from 'react';
import { toPlayableUrl } from '../services/media';

const peakCache = new Map<string, number[]>();

export const AudioWaveform: React.FC<{ src?: string; bars?: number }> = ({ src, bars = 40 }) => {
  const [peaks, setPeaks] = useState<number[]>([]);

  useEffect(() => {
    if (!src) return;
    const key = `${src}|${bars}`;
    if (peakCache.has(key)) { setPeaks(peakCache.get(key)!); return; }

    let alive = true;
    const url = src.startsWith('blob:') || src.startsWith('./') ? src : toPlayableUrl(src);
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        const ctx = new AudioContext();
        return ctx.decodeAudioData(buf).finally(() => ctx.close());
      })
      .then((audioBuf) => {
        const data = audioBuf.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / bars));
        const out: number[] = [];
        for (let i = 0; i < bars; i++) {
          let max = 0;
          for (let j = 0; j < step; j++) {
            const v = Math.abs(data[i * step + j] || 0);
            if (v > max) max = v;
          }
          out.push(Math.max(0.12, Math.min(1, max)));
        }
        peakCache.set(key, out);
        if (alive) setPeaks(out);
      })
      .catch(() => {});

    return () => { alive = false; };
  }, [src, bars]);

  if (peaks.length === 0) return null;
  return (
    <div className="absolute inset-0 flex items-center gap-[1px] px-1 opacity-40 pointer-events-none">
      {peaks.map((p, i) => (
        <div key={i} className="flex-1 bg-white rounded-full" style={{ height: `${Math.round(p * 86)}%` }} />
      ))}
    </div>
  );
};
