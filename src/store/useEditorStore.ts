import { create } from 'zustand';
import {
  AspectRatio,
  CaptionMode,
  CaptionStyle,
  Clip,
  MediaAsset,
  Project,
  SceneJsonBundle,
  SceneLayout,
  Track
} from '../schema/project';
import { BUNDLED_MUSIC, analyzeScriptLine } from '../services/autoDirector';
import { Cue } from '../services/srt';

export type UILanguage = 'bn' | 'en';

const PALETTES: [string, string][] = [
  ['#2a1b22', '#09070a'],
  ['#1e1b4b', '#09070a'],
  ['#5a1220', '#0b0508'],
  ['#0f172a', '#1d4ed8'],
  ['#064e3b', '#09070a']
];

function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

const DEFAULT_COLOR = { brightness: 1, contrast: 1, saturation: 1, bw: false };
const DEFAULT_GREEN = { enabled: false, keyColor: '#00ff00', similarity: 0.35 };

const DEFAULT_TRACKS: Track[] = [
  { id: 't_video', name: 'Video / Scene', type: 'video', muted: false, locked: false },
  { id: 't_overlay', name: 'Overlay / Logo', type: 'overlay', muted: false, locked: false },
  { id: 't_caption', name: 'Captions (BN/EN)', type: 'caption', muted: false, locked: false },
  { id: 't_audio', name: 'Audio (VO / BGM / SFX)', type: 'audio', muted: false, locked: false }
];

const INITIAL_PROJECT: Project = {
  version: '1.0',
  name: 'MotionFlow Story',
  aspectRatio: '16:9',
  captionMode: 'burned',
  fps: 30,
  tracks: DEFAULT_TRACKS,
  assets: [],
  clips: [
    {
      id: 'c_1',
      trackId: 't_video',
      type: 'scene',
      layout: 'hook_card',
      kicker: 'MotionFlow Studio',
      label: 'হুক কার্ড',
      startSec: 0,
      durationSec: 3.5,
      text: 'স্ক্রিপ্ট থেকে এক ক্লিকেই ভিডিও',
      sub: 'সম্পূর্ণ অফলাইন ও পোর্টেবল',
      tone: 'grad',
      transition: 'fade',
      fontFamily: 'serif',
      gradient: ['#2a1b22', '#09070a'],
      accentColor: '#f2c25b',
      captionStyle: 'box',
      fitMode: 'fill',
      trimStartSec: 0,
        color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    },
    {
      id: 'c_2',
      trackId: 't_video',
      type: 'scene',
      layout: 'year_milestone',
      kicker: 'স্মরণীয় বছর',
      label: 'সাল হাইলাইট',
      startSec: 3.5,
      durationSec: 3.2,
      text: '২০২৬',
      sub: 'অটো-SFX ও স্মার্ট পেসিং বিল্ট-ইন',
      tone: 'dark',
      transition: 'zoom',
      fontFamily: 'serif',
      gradient: ['#1e1b4b', '#09070a'],
      accentColor: '#f2c25b',
      captionStyle: 'box',
      fitMode: 'fill',
      trimStartSec: 0,
        color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    },
    {
      id: 'c_cap_1',
      trackId: 't_caption',
      type: 'caption',
      layout: 'reveal',
      label: 'ক্যাপশন ১',
      startSec: 0,
      durationSec: 3.5,
      text: 'কন্টেন্ট বুঝে অটো লেআউট ও SFX পেয়ারিং',
      tone: 'none',
      transition: 'fade',
      fontFamily: 'sans',
      accentColor: '#f2c25b',
      captionStyle: 'box',
      fitMode: 'center',
      trimStartSec: 0,
        color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    }
  ],
  updatedAt: new Date().toISOString()
};

interface EditorState {
  project: Project;
  past: Project[];
  future: Project[];
  selectedClipId: string | null;
  selectedClipIds: string[];
  playheadSec: number;
  isPlaying: boolean;
  uiLang: UILanguage;
  activeCaptionStyle: CaptionStyle;
  cartesiaKey: string;
  cartesiaVoiceId: string;

  setUILang: (lang: UILanguage) => void;
  setProjectName: (name: string) => void;
  setAspectRatio: (ratio: AspectRatio) => void;
  setCaptionMode: (mode: CaptionMode) => void;
  setSelectedClipId: (id: string | null) => void;
  setSelectedClipIds: (ids: string[]) => void;
  toggleSelectClip: (id: string) => void;
  updateClipsBatch: (updates: { id: string; patch: Partial<Clip> }[]) => void;
  deleteSelectedClips: () => void;
  relinkMedia: (oldSrc: string, newSrc: string, newName?: string) => void;
  setPlayheadSec: (sec: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setCartesiaConfig: (apiKey: string, voiceId: string) => void;

  getTotalDurationSec: () => number;
  addAssets: (assets: MediaAsset[]) => void;
  addClipFromAsset: (asset: MediaAsset, overlay?: boolean) => void;
  importCaptions: (cues: Cue[]) => void;
  applyVoiceover: (items: { captionId: string; src: string; durationSec: number }[]) => void;
  toggleTrack: (id: string, key: 'muted' | 'locked') => void;
  duplicateClip: (id: string) => void;
  newProject: () => void;
  addLayoutPreset: (layout: SceneLayout, label: string, text: string, kicker?: string, sub?: string) => void;
  addAudioClip: (name: string, src: string, durationSec?: number, volume?: number) => void;
  updateClip: (id: string, patch: Partial<Clip>) => void;
  deleteClip: (id: string) => void;
  splitClipAtPlayhead: () => void;
  applyCaptionStyleToExisting: (style: CaptionStyle) => void;
  buildSmartScriptPlan: (scriptText: string, baseDur: number, autoSfx: boolean, includeBgm: boolean) => void;
  importSceneJson: (bundle: SceneJsonBundle) => void;
  loadProject: (project: Project) => void;

  undo: () => void;
  redo: () => void;
}

const stored = (key: string) => {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
};

let lastEdit = { key: '', at: 0 };

const isLocked = (p: Project, trackId: string) => !!p.tracks.find((t) => t.id === trackId)?.locked;

function pushHistory(state: EditorState, nextProject: Project) {
  lastEdit = { key: '', at: 0 };
  return {
    project: { ...nextProject, updatedAt: new Date().toISOString() },
    past: [...state.past.slice(-29), state.project],
    future: []
  };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: INITIAL_PROJECT,
  past: [],
  future: [],
  selectedClipId: 'c_1',
  selectedClipIds: ['c_1'],
  playheadSec: 0,
  isPlaying: false,
  uiLang: 'bn',
  activeCaptionStyle: 'box',
  cartesiaKey: stored('motionflow_cartesia_key'),
  cartesiaVoiceId: stored('motionflow_cartesia_voice'),

  setUILang: (uiLang) => set({ uiLang }),
  setProjectName: (name) => set((s) => ({ project: { ...s.project, name } })),
  setAspectRatio: (aspectRatio) => set((s) => pushHistory(s, { ...s.project, aspectRatio })),
  setCaptionMode: (captionMode) => set((s) => pushHistory(s, { ...s.project, captionMode })),
  setSelectedClipId: (selectedClipId) => set({ selectedClipId, selectedClipIds: selectedClipId ? [selectedClipId] : [] }),
  setSelectedClipIds: (ids) => set({ selectedClipIds: ids, selectedClipId: ids[ids.length - 1] ?? null }),
  toggleSelectClip: (id) =>
    set((s) => {
      const exists = s.selectedClipIds.includes(id);
      const next = exists ? s.selectedClipIds.filter((x) => x !== id) : [...s.selectedClipIds, id];
      return { selectedClipIds: next, selectedClipId: next[next.length - 1] ?? null };
    }),
  updateClipsBatch: (updates) =>
    set((s) => {
      const byId = new Map(updates.map((u) => [u.id, u.patch]));
      const nextClips = s.project.clips.map((c) => {
        const patch = byId.get(c.id);
        if (!patch || isLocked(s.project, c.trackId)) return c;
        const safe = { ...patch };
        if (safe.startSec !== undefined) safe.startSec = Math.max(0, Number(safe.startSec) || 0);
        if (safe.durationSec !== undefined) safe.durationSec = Math.max(0.2, Number(safe.durationSec) || 0.2);
        if (safe.trimStartSec !== undefined) safe.trimStartSec = Math.max(0, Number(safe.trimStartSec) || 0);
        return { ...c, ...safe };
      });
      return pushHistory(s, { ...s.project, clips: nextClips });
    }),
  deleteSelectedClips: () =>
    set((s) => {
      const ids = s.selectedClipIds.length ? s.selectedClipIds : s.selectedClipId ? [s.selectedClipId] : [];
      if (!ids.length) return s;
      const removable = new Set(
        s.project.clips.filter((c) => ids.includes(c.id) && !isLocked(s.project, c.trackId)).map((c) => c.id)
      );
      if (!removable.size) return s;
      return {
        ...pushHistory(s, { ...s.project, clips: s.project.clips.filter((c) => !removable.has(c.id)) }),
        selectedClipId: null,
        selectedClipIds: []
      };
    }),
  relinkMedia: (oldSrc, newSrc, newName) =>
    set((s) => {
      const nextAssets = s.project.assets.map((a) =>
        a.src === oldSrc ? { ...a, src: newSrc, name: newName || a.name } : a
      );
      const nextClips = s.project.clips.map((c) =>
        c.src === oldSrc ? { ...c, src: newSrc, label: newName && c.type !== 'caption' && c.type !== 'scene' ? newName : c.label } : c
      );
      return pushHistory(s, { ...s.project, assets: nextAssets, clips: nextClips });
    }),
  setPlayheadSec: (sec) => {
    const max = Math.max(get().getTotalDurationSec(), 1);
    set({ playheadSec: Math.max(0, Math.min(sec, max)) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setCartesiaConfig: (cartesiaKey, cartesiaVoiceId) => {
    try {
      localStorage.setItem('motionflow_cartesia_key', cartesiaKey);
      localStorage.setItem('motionflow_cartesia_voice', cartesiaVoiceId);
    } catch {}
    set({ cartesiaKey, cartesiaVoiceId });
  },

  getTotalDurationSec: () => {
    const clips = get().project.clips;
    if (clips.length === 0) return 5;
    return Math.max(5, ...clips.map((c) => c.startSec + c.durationSec));
  },

  addAssets: (newAssets) =>
    set((s) => ({ project: { ...s.project, assets: [...s.project.assets, ...newAssets] } })),

  addClipFromAsset: (asset, overlay = false) =>
    set((s) => {
      if (asset.kind === 'srt') return s; // subtitles go through importCaptions
      const trackId = asset.kind === 'audio' ? 't_audio' : overlay ? 't_overlay' : 't_video';
      if (isLocked(s.project, trackId)) return s;
      const existing = s.project.clips.filter((c) => c.trackId === trackId);
      const startSec = overlay
        ? Number(s.playheadSec.toFixed(2))
        : existing.length > 0 ? Math.max(...existing.map((c) => c.startSec + c.durationSec)) : 0;
      const clip: Clip = {
        id: uid('clip'),
        trackId,
        type: asset.kind === 'video' ? 'video' : asset.kind === 'image' ? 'image' : asset.kind === 'audio' ? 'audio' : 'caption',
        layout: 'media_only',
        label: asset.name,
        startSec,
        durationSec: asset.durationSec ?? (asset.kind === 'image' ? 4 : 5),
        src: asset.src,
        tone: overlay ? 'none' : 'grad',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#f2c25b',
        captionStyle: s.activeCaptionStyle,
        fitMode: overlay ? 'center' : 'fill',
        trimStartSec: 0,
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume: 0.9,
        transform: { scale: overlay ? 0.5 : 1, x: 0, y: 0, opacity: 1 }
      };
      return {
        ...pushHistory(s, { ...s.project, clips: [...s.project.clips, clip] }),
        selectedClipId: clip.id
      };
    }),

  addLayoutPreset: (layout, label, text, kicker, sub) =>
    set((s) => {
      const videoClips = s.project.clips.filter((c) => c.trackId === 't_video');
      const startSec =
        videoClips.length > 0
          ? Number(Math.max(...videoClips.map((c) => c.startSec + c.durationSec)).toFixed(2))
          : 0;
      const grad = PALETTES[videoClips.length % PALETTES.length];
      const clip: Clip = {
        id: uid('scn'),
        trackId: 't_video',
        type: 'scene',
        layout,
        label,
        kicker,
        sub,
        text,
        startSec,
        durationSec: 3.5,
        tone: layout === 'hook_card' ? 'grad' : 'dark',
        transition: layout === 'year_milestone' || layout === 'stat_counter' ? 'zoom' : 'fade',
        fontFamily: 'serif',
        gradient: grad,
        accentColor: '#f2c25b',
        captionStyle: s.activeCaptionStyle,
        fitMode: 'fill',
        trimStartSec: 0,
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume: 1,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      };
      return {
        ...pushHistory(s, { ...s.project, clips: [...s.project.clips, clip] }),
        selectedClipId: clip.id,
        playheadSec: startSec
      };
    }),

  addAudioClip: (name, src, durationSec = 2.5, volume = 0.7) =>
    set((s) => {
      const clip: Clip = {
        id: uid('aud'),
        trackId: 't_audio',
        type: 'audio',
        layout: 'media_only',
        label: name,
        role: src.endsWith('music.mp3') ? 'bgm' : src.startsWith('./sounds/') ? 'sfx' : undefined,
        startSec: Number(s.playheadSec.toFixed(2)),
        durationSec,
        src,
        tone: 'none',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#c8243a',
        captionStyle: s.activeCaptionStyle,
        fitMode: 'center',
        trimStartSec: 0,
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      };
      return {
        ...pushHistory(s, { ...s.project, clips: [...s.project.clips, clip] }),
        selectedClipId: clip.id
      };
    }),

  updateClip: (id, patch) =>
    set((s) => {
      const target = s.project.clips.find((c) => c.id === id);
      if (!target || isLocked(s.project, target.trackId)) return s;
      const safe = { ...patch };
      if (safe.startSec !== undefined) safe.startSec = Math.max(0, Number(safe.startSec) || 0);
      if (safe.durationSec !== undefined) safe.durationSec = Math.max(0.2, Number(safe.durationSec) || 0.2);
      if (safe.trimStartSec !== undefined) safe.trimStartSec = Math.max(0, Number(safe.trimStartSec) || 0);
      const next = { ...s.project, clips: s.project.clips.map((c) => (c.id === id ? { ...c, ...safe } : c)) };
      // typing / slider drags collapse into one undo step
      const key = `${id}:${Object.keys(safe).join(',')}`;
      const now = Date.now();
      const merge = key === lastEdit.key && now - lastEdit.at < 800;
      const result = merge ? { project: next, future: [] } : pushHistory(s, next);
      lastEdit = { key, at: now };
      return result;
    }),

  deleteClip: (id) =>
    set((s) => {
      const target = s.project.clips.find((c) => c.id === id);
      if (!target || isLocked(s.project, target.trackId)) return s;
      return {
        ...pushHistory(s, { ...s.project, clips: s.project.clips.filter((c) => c.id !== id) }),
        selectedClipId: s.selectedClipId === id ? null : s.selectedClipId,
        selectedClipIds: s.selectedClipIds.filter((x) => x !== id)
      };
    }),

  duplicateClip: (id) =>
    set((s) => {
      const src = s.project.clips.find((c) => c.id === id);
      if (!src || isLocked(s.project, src.trackId)) return s;
      const copy: Clip = { ...src, id: uid('dup'), startSec: Number((src.startSec + src.durationSec).toFixed(2)) };
      return { ...pushHistory(s, { ...s.project, clips: [...s.project.clips, copy] }), selectedClipId: copy.id };
    }),

  toggleTrack: (id, key) =>
    set((s) => pushHistory(s, { ...s.project, tracks: s.project.tracks.map((t) => (t.id === id ? { ...t, [key]: !t[key] } : t)) })),

  newProject: () =>
    set((s) => ({ ...pushHistory(s, { ...INITIAL_PROJECT, clips: [], assets: [] }), selectedClipId: null, playheadSec: 0, isPlaying: false })),

  importCaptions: (cues) =>
    set((s) => {
      if (!cues.length || isLocked(s.project, 't_caption')) return s;
      const captions: Clip[] = cues.map((cue, i) => ({
        id: uid('srt'),
        trackId: 't_caption',
        type: 'caption',
        layout: 'reveal',
        label: `ক্যাপশন ${i + 1}`,
        startSec: cue.startSec,
        durationSec: Math.max(0.2, cue.endSec - cue.startSec),
        trimStartSec: 0,
        text: cue.text,
        tone: 'none',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#f2c25b',
        captionStyle: s.activeCaptionStyle,
        fitMode: 'center',
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume: 1,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      }));
      const others = s.project.clips.filter((c) => c.trackId !== 't_caption');
      return pushHistory(s, { ...s.project, clips: [...others, ...captions] });
    }),

  // Lengthens each caption slot to fit its narration and shifts everything after it.
  applyVoiceover: (items) =>
    set((s) => {
      const byId = new Map(items.map((i) => [i.captionId, i]));
      const base = s.project.clips.filter((c) => c.role !== 'voice');
      const slots = base.filter((c) => byId.has(c.id)).sort((a, b) => a.startSec - b.startSec);
      const grow: { start: number; end: number; extra: number }[] = [];
      let lastEnd = 0;
      for (const cap of slots) {
        const end = cap.startSec + cap.durationSec;
        if (cap.startSec < lastEnd - 0.01) continue;
        lastEnd = end;
        grow.push({ start: cap.startSec, end, extra: Math.max(0, byId.get(cap.id)!.durationSec + 0.25 - cap.durationSec) });
      }
      const warp = (t: number) =>
        Number(grow.reduce((acc, g) => acc + g.extra * Math.min(1, Math.max(0, (t - g.start) / (g.end - g.start))), t).toFixed(3));
      const clips: Clip[] = base.map((c) => {
        const startSec = warp(c.startSec);
        const fixedLength = c.type === 'audio' && c.role !== 'bgm';
        return {
          ...c,
          startSec,
          durationSec: fixedLength ? c.durationSec : Math.max(0.2, Number((warp(c.startSec + c.durationSec) - startSec).toFixed(3))),
          volume: c.role === 'bgm' ? Math.min(c.volume, 0.15) : c.volume
        };
      });
      const voice: Clip[] = slots.map((cap, i) => ({
        ...cap,
        id: uid('vo'),
        trackId: 't_audio',
        type: 'audio',
        role: 'voice',
        layout: 'media_only',
        label: `Voice ${i + 1}`,
        src: byId.get(cap.id)!.src,
        startSec: warp(cap.startSec),
        durationSec: Math.max(0.2, byId.get(cap.id)!.durationSec),
        volume: 1
      }));
      return pushHistory(s, { ...s.project, clips: [...clips, ...voice] });
    }),

  splitClipAtPlayhead: () =>
    set((s) => {
      const target = s.project.clips.find((c) => c.id === s.selectedClipId);
      if (!target || isLocked(s.project, target.trackId)) return s;
      const t = s.playheadSec;
      if (t <= target.startSec + 0.25 || t >= target.startSec + target.durationSec - 0.25) return s;
      const leftDur = Number((t - target.startSec).toFixed(2));
      const rightDur = Number((target.durationSec - leftDur).toFixed(2));
      const leftClip: Clip = { ...target, durationSec: leftDur };
      const rightClip: Clip = {
        ...target,
        id: uid('clip'),
        label: `${target.label} (2)`,
        startSec: Number(t.toFixed(2)),
        durationSec: rightDur,
        trimStartSec: target.trimStartSec + leftDur
      };
      return {
        ...pushHistory(s, {
          ...s.project,
          clips: s.project.clips.flatMap((c) => (c.id === target.id ? [leftClip, rightClip] : [c]))
        }),
        selectedClipId: rightClip.id
      };
    }),

  applyCaptionStyleToExisting: (style) =>
    set((s) => ({
      activeCaptionStyle: style,
      ...pushHistory(s, {
        ...s.project,
        clips: s.project.clips.map((c) => (c.type === 'caption' ? { ...c, captionStyle: style } : c))
      })
    })),

  // Native Smart Script-to-Video Engine (Pacing + Content-Aware Layout + Auto-SFX + No-Repeat Media)
  buildSmartScriptPlan: (scriptText, baseDur, autoSfx, includeBgm) =>
    set((s) => {
      const lines = scriptText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return s;

      const mediaPool = s.project.assets.filter((a) => a.kind === 'image' || a.kind === 'video');
      let lastMediaSrc: string | undefined;
      const nextClips: Clip[] = [];
      let cursor = 0;

      lines.forEach((line, idx) => {
        const plan = analyzeScriptLine(line, idx, lines.length, baseDur);
        let pickedMedia = mediaPool[idx];
        // Never repeat the same photo in neighboring scenes
        if (pickedMedia && pickedMedia.src === lastMediaSrc) {
          pickedMedia = undefined as any;
        }
        if (pickedMedia) lastMediaSrc = pickedMedia.src;

        const grad = PALETTES[idx % PALETTES.length];
        nextClips.push({
          id: uid('scn'),
          trackId: 't_video',
          type: pickedMedia ? (pickedMedia.kind === 'video' ? 'video' : 'image') : 'scene',
          layout: pickedMedia ? 'media_only' : plan.layout,
          label: `সিন ${idx + 1}`,
          startSec: cursor,
          durationSec: plan.durationSec,
          src: pickedMedia?.src,
          text: line,
          kicker: plan.kicker,
          sub: plan.sub,
          tone: plan.tone,
          transition: plan.transition,
          fontFamily: 'serif',
          gradient: grad,
          accentColor: '#f2c25b',
          captionStyle: s.activeCaptionStyle,
          fitMode: 'fill',
          trimStartSec: 0,
          color: { ...DEFAULT_COLOR, bw: plan.bw },
          greenScreen: DEFAULT_GREEN,
          volume: 1,
          transform: { scale: 1, x: 0, y: 0, opacity: 1 }
        });

        nextClips.push({
          id: uid('cap'),
          trackId: 't_caption',
          type: 'caption',
          layout: 'reveal',
          label: `ক্যাপশন ${idx + 1}`,
          startSec: cursor,
          durationSec: plan.durationSec,
          text: line,
          tone: 'none',
          transition: 'fade',
          fontFamily: 'sans',
          accentColor: '#f2c25b',
          captionStyle: s.activeCaptionStyle,
          fitMode: 'center',
          trimStartSec: 0,
        color: DEFAULT_COLOR,
          greenScreen: DEFAULT_GREEN,
          volume: 1,
          transform: { scale: 1, x: 0, y: 0, opacity: 1 }
        });

        if (autoSfx && plan.sfxFile) {
          nextClips.push({
            id: uid('sfx'),
            trackId: 't_audio',
            type: 'audio',
            layout: 'media_only',
            label: `SFX: ${plan.sfxName}`,
            role: 'sfx',
            startSec: cursor,
            durationSec: 1.8,
            src: plan.sfxFile,
            tone: 'none',
            transition: 'fade',
            fontFamily: 'sans',
            accentColor: '#c8243a',
            captionStyle: s.activeCaptionStyle,
            fitMode: 'center',
            trimStartSec: 0,
        color: DEFAULT_COLOR,
            greenScreen: DEFAULT_GREEN,
            volume: 0.45,
            transform: { scale: 1, x: 0, y: 0, opacity: 1 }
          });
        }

        cursor = Number((cursor + plan.durationSec).toFixed(2));
      });

      if (includeBgm) {
        nextClips.push({
          id: uid('bgm'),
          trackId: 't_audio',
          type: 'audio',
          layout: 'media_only',
          label: BUNDLED_MUSIC.name,
          role: 'bgm',
          startSec: 0,
          durationSec: Math.max(5, cursor),
          src: BUNDLED_MUSIC.file,
          tone: 'none',
          transition: 'fade',
          fontFamily: 'sans',
          accentColor: '#c8243a',
          captionStyle: s.activeCaptionStyle,
          fitMode: 'center',
          trimStartSec: 0,
        color: DEFAULT_COLOR,
          greenScreen: DEFAULT_GREEN,
          volume: 0.22,
          transform: { scale: 1, x: 0, y: 0, opacity: 1 }
        });
      }

      return {
        ...pushHistory(s, { ...s.project, clips: nextClips }),
        playheadSec: 0,
        selectedClipId: nextClips[0]?.id ?? null
      };
    }),

  importSceneJson: (bundle) =>
    set((s) => {
      const nextClips: Clip[] = [];
      let cursor = 0;
      bundle.scenes.forEach((scene, idx) => {
        nextClips.push({
          id: scene.id || uid('jscn'),
          trackId: 't_video',
          type: 'scene',
          layout: scene.layout || 'reveal',
          kicker: scene.kicker,
          sub: scene.sub,
          label: `JSON সিন ${idx + 1}`,
          startSec: cursor,
          durationSec: scene.durationSec,
          text: scene.text,
          tone: scene.tone || 'grad',
          transition: 'fade',
          fontFamily: 'serif',
          gradient: [scene.bgStart, scene.bgEnd],
          accentColor: scene.accentColor,
          captionStyle: scene.captionStyle,
          fitMode: 'fill',
          trimStartSec: 0,
        color: DEFAULT_COLOR,
          greenScreen: DEFAULT_GREEN,
          volume: 1,
          transform: { scale: 1, x: 0, y: 0, opacity: 1 }
        });
        nextClips.push({
          id: uid('jcap'),
          trackId: 't_caption',
          type: 'caption',
          layout: 'reveal',
          label: `ক্যাপশন ${idx + 1}`,
          startSec: cursor,
          durationSec: scene.durationSec,
          text: scene.text,
          tone: 'none',
          transition: 'fade',
          fontFamily: 'sans',
          accentColor: scene.accentColor,
          captionStyle: scene.captionStyle,
          fitMode: 'center',
          trimStartSec: 0,
        color: DEFAULT_COLOR,
          greenScreen: DEFAULT_GREEN,
          volume: 1,
          transform: { scale: 1, x: 0, y: 0, opacity: 1 }
        });
        cursor = Number((cursor + scene.durationSec).toFixed(2));
      });
      return {
        ...pushHistory(s, {
          ...s.project,
          aspectRatio: bundle.aspectRatio ?? s.project.aspectRatio,
          clips: nextClips
        }),
        playheadSec: 0,
        selectedClipId: nextClips[0]?.id ?? null
      };
    }),

  loadProject: (project) =>
    set((s) => ({
      ...pushHistory(s, project),
      playheadSec: 0,
      selectedClipId: project.clips[0]?.id ?? null
    })),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const previous = s.past[s.past.length - 1];
      return { project: previous, past: s.past.slice(0, -1), future: [s.project, ...s.future] };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      return { project: next, past: [...s.past, s.project], future: s.future.slice(1) };
    })
}));
