import React from 'react';
import { CaptionStyle, FontFamilyType, SceneLayout, ToneType, TransitionType } from '../schema/project';
import { useEditorStore } from '../store/useEditorStore';

export const Inspector: React.FC = () => {
  const { project, selectedClipId, updateClip } = useEditorStore();
  const clip = project.clips.find((c) => c.id === selectedClipId);

  if (!clip) {
    return (
      <aside className="w-64 bg-zinc-900 border-l border-zinc-800 p-4 text-xs text-zinc-500">
        প্রপার্টি এডিট করতে টাইমলাইন থেকে একটি ক্লিপ সিলেক্ট করুন।
      </aside>
    );
  }

  return (
    <aside className="w-64 bg-zinc-900 border-l border-zinc-800 p-3 flex flex-col gap-2.5 overflow-y-auto text-xs">
      <div className="border-b border-zinc-800 pb-2">
        <div className="text-[10px] uppercase tracking-wider text-amber-400">Inspector</div>
        <div className="font-semibold text-sm text-white truncate">{clip.label}</div>
      </div>

      {clip.type === 'scene' && clip.layout === 'poll_ab' && (
        <div className="grid grid-cols-2 gap-2">
          <input placeholder="A: হ্যাঁ" value={clip.pollA ?? ''} onChange={(e) => updateClip(clip.id, { pollA: e.target.value })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 min-w-0" />
          <input placeholder="B: না" value={clip.pollB ?? ''} onChange={(e) => updateClip(clip.id, { pollB: e.target.value })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1 min-w-0" />
        </div>
      )}

      {clip.type === 'scene' && (
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Scene Layout</span>
          <select
            value={clip.layout}
            onChange={(e) => updateClip(clip.id, { layout: e.target.value as SceneLayout })}
            className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1"
          >
            <option value="hook_card">Hook Card</option>
            <option value="reveal">Title Reveal</option>
            <option value="year_milestone">Year Milestone</option>
            <option value="quote_card">Quote / Moral</option>
            <option value="stat_counter">Stat / Counter</option>
            <option value="marquee_title">Marquee Frame</option>
            <option value="poll_ab">Poll (A/B)</option>
            <option value="flow_arrow">Flow (From → To)</option>
            <option value="cta_end">Ending CTA</option>
          </select>
        </label>
      )}

      {(clip.type === 'scene' || clip.type === 'caption') && (
        <>
          {clip.type === 'scene' && (
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Kicker</span>
              <input value={clip.kicker ?? ''} onChange={(e) => updateClip(clip.id, { kicker: e.target.value })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-zinc-400">মূল টেক্সট (BN / EN)</span>
            <textarea value={clip.text ?? ''} onChange={(e) => updateClip(clip.id, { text: e.target.value })} rows={2} className="bg-zinc-950 border border-zinc-700 rounded-lg p-2 focus:outline-none focus:border-amber-400" />
          </label>
          {clip.type === 'scene' && (
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Sub / Button</span>
              <input value={clip.sub ?? ''} onChange={(e) => updateClip(clip.id, { sub: e.target.value })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Font</span>
              <select value={clip.fontFamily} onChange={(e) => updateClip(clip.id, { fontFamily: e.target.value as FontFamilyType })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1">
                <option value="serif">Noto Serif BN</option>
                <option value="sans">Hind Siliguri</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Transition</span>
              <select value={clip.transition} onChange={(e) => updateClip(clip.id, { transition: e.target.value as TransitionType })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1">
                <option value="fade">Fade</option>
                <option value="zoom">Zoom</option>
                <option value="wipe">Wipe</option>
                <option value="slide">Slide</option>
                <option value="up">Up</option>
                <option value="flash">Flash</option>
              </select>
            </label>
          </div>
          {clip.type === 'scene' && (
            <label className="flex flex-col gap-1">
              <span className="text-zinc-400">Tone Overlay</span>
              <select value={clip.tone} onChange={(e) => updateClip(clip.id, { tone: e.target.value as ToneType })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1">
                <option value="grad">Gradient</option>
                <option value="dark">Dark</option>
                <option value="red">Red (Drama)</option>
                <option value="none">None</option>
              </select>
            </label>
          )}
        </>
      )}

      {(clip.type === 'audio' || clip.type === 'video') && (
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Trim start (s)</span>
          <input type="number" step={0.1} min={0} value={clip.trimStartSec} onChange={(e) => updateClip(clip.id, { trimStartSec: Number(e.target.value) })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
        </label>
      )}

      {(clip.type === 'audio' || clip.type === 'video') && (
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Volume ({Math.round(clip.volume * 100)}%)</span>
          <input type="range" min={0} max={1} step={0.05} value={Math.min(1, clip.volume)} onChange={(e) => updateClip(clip.id, { volume: Number(e.target.value) })} />
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Start (s)</span>
          <input type="number" step={0.1} min={0} value={clip.startSec} onChange={(e) => updateClip(clip.id, { startSec: Number(e.target.value) })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-zinc-400">Duration (s)</span>
          <input type="number" step={0.1} min={0.3} value={clip.durationSec} onChange={(e) => updateClip(clip.id, { durationSec: Number(e.target.value) })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1" />
        </label>
      </div>

      <div className="border-t border-zinc-800 pt-2 flex flex-col gap-1.5">
        <div className="font-semibold text-zinc-200">Colour</div>
        <label className="flex flex-col">
          <span className="text-zinc-400">Brightness ({clip.color.brightness.toFixed(2)})</span>
          <input type="range" min={0.4} max={1.8} step={0.05} value={clip.color.brightness} onChange={(e) => updateClip(clip.id, { color: { ...clip.color, brightness: Number(e.target.value) } })} />
        </label>
        <label className="flex flex-col">
          <span className="text-zinc-400">Contrast ({clip.color.contrast.toFixed(2)})</span>
          <input type="range" min={0.5} max={2} step={0.05} value={clip.color.contrast} onChange={(e) => updateClip(clip.id, { color: { ...clip.color, contrast: Number(e.target.value) } })} />
        </label>
        <label className="flex flex-col">
          <span className="text-zinc-400">Saturation ({clip.color.saturation.toFixed(2)})</span>
          <input type="range" min={0} max={2} step={0.05} value={clip.color.saturation} onChange={(e) => updateClip(clip.id, { color: { ...clip.color, saturation: Number(e.target.value) } })} />
        </label>
        <label className="flex items-center gap-2 text-zinc-300 mt-1">
          <input type="checkbox" checked={clip.color.bw} onChange={(e) => updateClip(clip.id, { color: { ...clip.color, bw: e.target.checked } })} />
          Black & White (Dramatic)
        </label>
      </div>

      {(clip.type === 'video' || clip.type === 'image') && (
        <div className="border-t border-zinc-800 pt-2 flex flex-col gap-1.5">
          <label className="flex flex-col gap-1">
            <span className="text-zinc-400">Fit</span>
            <select value={clip.fitMode} onChange={(e) => updateClip(clip.id, { fitMode: e.target.value as 'fit' | 'fill' | 'center' })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1">
              <option value="fill">Fill</option>
              <option value="fit">Fit</option>
              <option value="center">Center</option>
            </select>
          </label>
          {([['scale', 'Scale', 0.1, 4, 0.05], ['x', 'Position X', -1200, 1200, 10], ['y', 'Position Y', -1200, 1200, 10], ['opacity', 'Opacity', 0, 1, 0.05]] as const).map(([key, label, min, max, step]) => (
            <label key={key} className="flex flex-col">
              <span className="text-zinc-400">{label} ({clip.transform[key]})</span>
              <input type="range" min={min} max={max} step={step} value={clip.transform[key]} onChange={(e) => updateClip(clip.id, { transform: { ...clip.transform, [key]: Number(e.target.value) } })} />
            </label>
          ))}
          <label className="flex items-center gap-2 font-semibold text-emerald-400">
            <input type="checkbox" checked={clip.greenScreen.enabled} onChange={(e) => updateClip(clip.id, { greenScreen: { ...clip.greenScreen, enabled: e.target.checked } })} />
            Green Screen (Chroma Key)
          </label>
          {clip.greenScreen.enabled && (
            <>
              <label className="flex items-center justify-between">
                <span className="text-zinc-400">Key colour</span>
                <input type="color" value={clip.greenScreen.keyColor} onChange={(e) => updateClip(clip.id, { greenScreen: { ...clip.greenScreen, keyColor: e.target.value } })} />
              </label>
              <label className="flex flex-col">
                <span className="text-zinc-400">Similarity ({clip.greenScreen.similarity})</span>
                <input type="range" min={0.05} max={0.8} step={0.01} value={clip.greenScreen.similarity} onChange={(e) => updateClip(clip.id, { greenScreen: { ...clip.greenScreen, similarity: Number(e.target.value) } })} />
              </label>
            </>
          )}
        </div>
      )}

      {clip.type === 'caption' && (
        <label className="flex flex-col gap-1 border-t border-zinc-800 pt-2">
          <span className="text-zinc-400">Caption Style</span>
          <select value={clip.captionStyle} onChange={(e) => updateClip(clip.id, { captionStyle: e.target.value as CaptionStyle })} className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1">
            <option value="box">Box</option>
            <option value="glow">Glow</option>
            <option value="neon">Neon</option>
            <option value="minimal">Minimal</option>
            <option value="word_highlight">Word Highlight</option>
            <option value="karaoke">Karaoke</option>
            <option value="bounce">Bounce Animated</option>
            <option value="gradient_hero">Gradient Hero Stack</option>
            <option value="hormozi_pop">Hormozi Punch</option>
            <option value="netflix_cinema">Cinema Yellow</option>
            <option value="typewriter">Typewriter</option>
            <option value="fire_grad">Fire Sunset</option>
            <option value="royal_serif">Royal Gold Serif</option>
            <option value="news_ticker">Breaking News Bar</option>
            <option value="cyber_glitch">Cyber Glitch</option>
            <option value="comic_stroke">Bold Comic Stroke</option>
            <option value="pastel_pill">Soft Glass Pill</option>
          </select>
        </label>
      )}
    
      {/* Speed Ramp & Keyframes (v2.0) */}
      <div className="border-t border-zinc-800 pt-2 flex flex-col gap-1.5">
        <div className="font-semibold text-amber-300">Speed Ramp & Keyframes (K)</div>
        <label className="flex flex-col">
          <span className="text-zinc-400">Speed ({(clip.speed ?? 1).toFixed(2)}x)</span>
          <input type="range" min={0.25} max={4} step={0.05} value={clip.speed ?? 1} onChange={(e) => updateClip(clip.id, { speed: Number(e.target.value) })} />
        </label>
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>Keyframes: {(clip.keyframes || []).length}</span>
          <button
            onClick={() => updateClip(clip.id, {
              keyframes: [...(clip.keyframes || []), {
                id: `kf_${Date.now()}`,
                timeSec: 0,
                scale: clip.transform.scale,
                x: clip.transform.x,
                y: clip.transform.y,
                opacity: clip.transform.opacity,
                easing: 'ease_in_out'
              }]
            })}
            className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40"
          >
            + Add KF
          </button>
        </div>
        {(clip.keyframes || []).length > 0 && (
          <button onClick={() => updateClip(clip.id, { keyframes: [] })} className="text-left text-[10px] text-rose-400 hover:underline">
            Clear all keyframes
          </button>
        )}
      </div>

    </aside>
  );
};
