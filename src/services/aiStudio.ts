import { Clip, MediaAsset, Project, SceneLayout, ToneType, TransitionType, WordTimestamp } from '../schema/project';
import { BUNDLED_SFX, analyzeScriptLine } from './autoDirector';

export interface StoryboardScene {
  id: string;
  index: number;
  text: string;
  durationSec: number;
  layout: SceneLayout;
  tone: ToneType;
  bw: boolean;
  transition: TransitionType;
  kicker?: string;
  sub?: string;
  brollKeywords: string[];
  matchedAssetId?: string;
  matchedAssetName?: string;
  sfxFile?: string;
  sfxName?: string;
}

export interface CutSuggestion {
  clipId: string;
  label: string;
  issue: string;
  recommendedTransition: TransitionType;
  suggestedSplitAtSec?: number;
}

const BROLL_TOPIC_MAP: { keys: string[]; tags: string[] }[] = [
  { keys: ['টাকা', 'ব্যবসা', 'আয়', 'বিক্রি', 'ই-কমার্স', 'money', 'business', 'sales'], tags: ['ecommerce', 'money chart', 'shop owner', 'analytics'] },
  { keys: ['প্রযুক্তি', 'কম্পিউটার', 'সফটওয়্যার', 'এআই', 'ai', 'app', 'tech', 'কোড'], tags: ['laptop coding', 'digital screen', 'futuristic ui', 'server'] },
  { keys: ['ইতিহাস', 'সাল', '১৯', '২০', 'পুরনো', 'history', 'past', 'year'], tags: ['vintage archive', 'timeline photo', 'old newspaper'] },
  { keys: ['সাফল্য', 'স্বপ্ন', 'জয়', 'লক্ষ্য', 'success', 'dream', 'growth'], tags: ['sunrise silhouette', 'trophy', 'mountain peak'] },
  { keys: ['কষ্ট', 'বেদনা', 'মৃত্যু', 'বিতর্ক', 'হারিয়ে', 'sad', 'loss', 'war'], tags: ['rain window', 'dramatic shadow', 'monochrome portrait'] },
  { keys: ['ভিডিও', 'কন্টেন্ট', 'ইউটিউব', 'রিলস', 'video', 'youtube', 'reels'], tags: ['camera filming', 'creator studio', 'timeline editing'] },
  { keys: ['শিক্ষা', 'টিউটোরিয়াল', 'বই', 'শেখা', 'study', 'tutorial', 'book'], tags: ['notebook desk', 'classroom', 'writing hand'] }
];

export function suggestBRollKeywords(line: string): string[] {
  const lower = line.toLowerCase();
  const hits: string[] = [];
  for (const item of BROLL_TOPIC_MAP) {
    if (item.keys.some((k) => lower.includes(k))) {
      hits.push(...item.tags.slice(0, 2));
    }
  }
  if (hits.length === 0) {
    return ['cinematic background', 'minimal gradient', 'editorial visual'];
  }
  return Array.from(new Set(hits)).slice(0, 4);
}

/** Generate proportional word-level timestamps for any caption text (offline fallback or pre-sync). */
export function buildWordTimestamps(text: string, startSec: number, durationSec: number): WordTimestamp[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const weights = words.map((w) => Math.max(1, [...w].length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let cursor = startSec;
  return words.map((word, idx) => {
    const share = (weights[idx] / totalWeight) * durationSec;
    const wStart = Number(cursor.toFixed(3));
    const wEnd = idx === words.length - 1 ? Number((startSec + durationSec).toFixed(3)) : Number((cursor + share).toFixed(3));
    cursor += share;
    return { word, startSec: wStart, endSec: Math.max(wStart + 0.08, wEnd) };
  });
}

/** Build a Visual Storyboard from raw script lines + smart B-Roll + SFX matching. */
export function buildStoryboardFromScript(
  scriptText: string,
  baseDur: number,
  assets: MediaAsset[]
): StoryboardScene[] {
  const lines = scriptText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const mediaPool = assets.filter((a) => a.kind === 'image' || a.kind === 'video');
  let lastUsedId: string | undefined;

  return lines.map((line, idx) => {
    const plan = analyzeScriptLine(line, idx, lines.length, baseDur);
    const brollKeywords = suggestBRollKeywords(line);

    // Smart B-Roll asset matching by keyword in filename, fallback to sequential unused asset
    const lowerWords = brollKeywords.map((k) => k.toLowerCase().split(' ')).flat();
    let matched = mediaPool.find(
      (a) => a.id !== lastUsedId && lowerWords.some((kw) => kw.length > 2 && a.name.toLowerCase().includes(kw))
    );
    if (!matched && mediaPool[idx] && mediaPool[idx].id !== lastUsedId) {
      matched = mediaPool[idx];
    }
    if (matched) lastUsedId = matched.id;

    return {
      id: `sb_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      index: idx + 1,
      text: line,
      durationSec: plan.durationSec,
      layout: plan.layout,
      tone: plan.tone,
      bw: plan.bw,
      transition: plan.transition,
      kicker: plan.kicker,
      sub: plan.sub,
      brollKeywords,
      matchedAssetId: matched?.id,
      matchedAssetName: matched?.name,
      sfxFile: plan.sfxFile ?? BUNDLED_SFX[0].file,
      sfxName: plan.sfxName ?? BUNDLED_SFX[0].name
    };
  });
}

/** Auto Director: Analyze timeline clips for long pacing cuts and transition suggestions. */
export function analyzeTimelineDirector(project: Project): CutSuggestion[] {
  const videoClips = project.clips
    .filter((c) => c.trackId === 't_video')
    .sort((a, b) => a.startSec - b.startSec);

  const suggestions: CutSuggestion[] = [];
  videoClips.forEach((clip, idx) => {
    const prev = videoClips[idx - 1];
    let recTr: TransitionType = clip.transition;
    if (idx === 0) recTr = 'fade';
    else if (clip.layout === 'year_milestone' || clip.layout === 'stat_counter') recTr = 'zoom';
    else if (clip.tone === 'red') recTr = 'flash';
    else if (prev && prev.transition === clip.transition) {
      const alt: TransitionType[] = ['wipe', 'slide', 'zoom', 'fade', 'up'];
      recTr = alt[idx % alt.length];
    }

    if (clip.durationSec > 6.5) {
      suggestions.push({
        clipId: clip.id,
        label: clip.label,
        issue: `সিনটি ${clip.durationSec.toFixed(1)}s — দর্শকের মনোযোগ ধরে রাখতে মাঝখানে কাট করার পরামর্শ`,
        recommendedTransition: recTr,
        suggestedSplitAtSec: Number((clip.startSec + clip.durationSec / 2).toFixed(2))
      });
    } else if (recTr !== clip.transition) {
      suggestions.push({
        clipId: clip.id,
        label: clip.label,
        issue: `ট্রানজিশন "${clip.transition}" → "${recTr}" করলে পেসিং ভালো হবে`,
        recommendedTransition: recTr
      });
    }
  });
  return suggestions;
}

/** Export word-level captions JSON for reuse in Remotion/web/analytics. */
export function exportCaptionsToJson(project: Project): string {
  const caps = project.clips
    .filter((c) => c.trackId === 't_caption' && c.text?.trim())
    .sort((a, b) => a.startSec - b.startSec)
    .map((c, idx) => ({
      index: idx + 1,
      startSec: Number(c.startSec.toFixed(3)),
      endSec: Number((c.startSec + c.durationSec).toFixed(3)),
      text: c.text!.trim(),
      style: c.captionStyle,
      words: c.words?.length ? c.words : buildWordTimestamps(c.text!.trim(), c.startSec, c.durationSec)
    }));
  return JSON.stringify({ project: project.name, generatedAt: new Date().toISOString(), captions: caps }, null, 2);
}

/** Build timeline clips from an approved Visual Storyboard. */
export function storyboardToClips(
  storyboard: StoryboardScene[],
  assets: MediaAsset[],
  captionStyle: Clip['captionStyle'],
  autoSfx: boolean
): Clip[] {
  const palettes: [string, string][] = [
    ['#2a1b22', '#09070a'],
    ['#1e1b4b', '#09070a'],
    ['#5a1220', '#0b0508'],
    ['#0f172a', '#1d4ed8'],
    ['#064e3b', '#09070a']
  ];
  const DEFAULT_COLOR = { brightness: 1, contrast: 1, saturation: 1, bw: false };
  const DEFAULT_GREEN = { enabled: false, keyColor: '#00ff00', similarity: 0.35 };
  const out: Clip[] = [];
  let cursor = 0;

  storyboard.forEach((sc, idx) => {
    const asset = sc.matchedAssetId ? assets.find((a) => a.id === sc.matchedAssetId) : undefined;
    out.push({
      id: `scn_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      trackId: 't_video',
      type: asset ? (asset.kind === 'video' ? 'video' : 'image') : 'scene',
      layout: asset ? 'media_only' : sc.layout,
      label: `সিন ${idx + 1}`,
      startSec: cursor,
      durationSec: sc.durationSec,
      src: asset?.src,
      trimStartSec: 0,
      text: sc.text,
      kicker: sc.kicker,
      sub: sc.sub,
      tone: sc.tone,
      transition: sc.transition,
      fontFamily: 'serif',
      gradient: palettes[idx % palettes.length],
      accentColor: '#f2c25b',
      captionStyle,
      highlightColor: '#f2c25b',
      fitMode: 'fill',
      color: { ...DEFAULT_COLOR, bw: sc.bw },
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    });

    out.push({
      id: `cap_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      trackId: 't_caption',
      type: 'caption',
      layout: 'reveal',
      label: `ক্যাপশন ${idx + 1}`,
      startSec: cursor,
      durationSec: sc.durationSec,
      trimStartSec: 0,
      text: sc.text,
      words: buildWordTimestamps(sc.text, cursor, sc.durationSec),
      tone: 'none',
      transition: 'fade',
      fontFamily: 'sans',
      accentColor: '#f2c25b',
      captionStyle,
      highlightColor: '#f2c25b',
      fitMode: 'center',
      color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    });

    if (autoSfx && sc.sfxFile) {
      out.push({
        id: `sfx_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        trackId: 't_audio',
        type: 'audio',
        role: 'sfx',
        layout: 'media_only',
        label: `SFX: ${sc.sfxName || 'Transition'}`,
        startSec: cursor,
        durationSec: 1.8,
        trimStartSec: 0,
        src: sc.sfxFile,
        tone: 'none',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#c8243a',
        captionStyle,
        highlightColor: '#f2c25b',
        fitMode: 'center',
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume: 0.45,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      });
    }

    cursor = Number((cursor + sc.durationSec).toFixed(2));
  });

  return out;
}

/** Convert parsed SRT cues directly into synced Scene + Caption (with word-level timestamps) + optional SFX & BGM clips. */
export function buildVideoFromSrt(
  cues: { startSec: number; endSec: number; text: string }[],
  assets: MediaAsset[],
  captionStyle: Clip['captionStyle'],
  highlightColor: string,
  customFontFamily: string | undefined,
  autoSfx: boolean,
  includeBgm: boolean,
  mergeShortCues = true
): Clip[] {
  // Optionally merge ultra-short consecutive cues (< 1.2s) if helpful for pacing
  const grouped: { startSec: number; endSec: number; text: string }[] = [];
  for (const cue of cues) {
    const prev = grouped[grouped.length - 1];
    if (mergeShortCues && prev && prev.endSec - prev.startSec < 1.2 && cue.endSec - prev.startSec <= 5.5) {
      prev.endSec = cue.endSec;
      prev.text = `${prev.text} ${cue.text}`.trim();
    } else {
      grouped.push({ ...cue });
    }
  }

  const palettes: [string, string][] = [
    ['#2a1b22', '#09070a'],
    ['#1e1b4b', '#09070a'],
    ['#5a1220', '#0b0508'],
    ['#0f172a', '#1d4ed8'],
    ['#064e3b', '#09070a']
  ];
  const DEFAULT_COLOR = { brightness: 1, contrast: 1, saturation: 1, bw: false };
  const DEFAULT_GREEN = { enabled: false, keyColor: '#00ff00', similarity: 0.35 };
  const mediaPool = assets.filter((a) => a.kind === 'image' || a.kind === 'video');
  let lastMediaId: string | undefined;
  const out: Clip[] = [];
  let maxEnd = 0;

  grouped.forEach((cue, idx) => {
    const startSec = Number(cue.startSec.toFixed(3));
    const dur = Math.max(0.4, Number((cue.endSec - cue.startSec).toFixed(3)));
    maxEnd = Math.max(maxEnd, startSec + dur);

    const plan = analyzeScriptLine(cue.text, idx, grouped.length, dur);
    const kws = suggestBRollKeywords(cue.text).map((k) => k.toLowerCase());
    let media = mediaPool.find(
      (a) => a.id !== lastMediaId && kws.some((kw) => a.name.toLowerCase().includes(kw.split(' ')[0]))
    );
    if (!media && mediaPool[idx % Math.max(1, mediaPool.length)] && mediaPool.length > 0) {
      const candidate = mediaPool[idx % mediaPool.length];
      if (candidate.id !== lastMediaId || mediaPool.length === 1) media = candidate;
    }
    if (media) lastMediaId = media.id;

    // Scene clip snapped EXACTLY to SRT cue timestamps
    out.push({
      id: `srt_scn_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      trackId: 't_video',
      type: media ? (media.kind === 'video' ? 'video' : 'image') : 'scene',
      layout: media ? 'media_only' : plan.layout,
      label: `SRT সিন ${idx + 1}`,
      startSec,
      durationSec: dur,
      src: media?.src,
      trimStartSec: 0,
      text: cue.text,
      kicker: plan.kicker,
      sub: plan.sub,
      tone: plan.tone,
      transition: plan.transition,
      fontFamily: 'serif',
      customFontFamily,
      gradient: palettes[idx % palettes.length],
      accentColor: highlightColor || '#f2c25b',
      captionStyle,
      highlightColor: highlightColor || '#f2c25b',
      fitMode: 'fill',
      color: { ...DEFAULT_COLOR, bw: plan.bw },
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    });

    // Synced Caption clip with exact Word-level timestamps
    out.push({
      id: `srt_cap_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      trackId: 't_caption',
      type: 'caption',
      layout: 'reveal',
      label: `SRT ক্যাপ ${idx + 1}`,
      startSec,
      durationSec: dur,
      trimStartSec: 0,
      text: cue.text,
      words: buildWordTimestamps(cue.text, startSec, dur),
      tone: 'none',
      transition: 'fade',
      fontFamily: 'sans',
      customFontFamily,
      accentColor: highlightColor || '#f2c25b',
      captionStyle,
      highlightColor: highlightColor || '#f2c25b',
      fitMode: 'center',
      color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 1,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    });

    if (autoSfx && plan.sfxFile && (idx === 0 || idx % 2 === 0)) {
      out.push({
        id: `srt_sfx_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        trackId: 't_audio',
        type: 'audio',
        role: 'sfx',
        layout: 'media_only',
        label: `SFX: ${plan.sfxName || 'Transition'}`,
        startSec,
        durationSec: Math.min(1.8, dur),
        trimStartSec: 0,
        src: plan.sfxFile,
        tone: 'none',
        transition: 'fade',
        fontFamily: 'sans',
        accentColor: '#c8243a',
        captionStyle,
        highlightColor: highlightColor || '#f2c25b',
        fitMode: 'center',
        color: DEFAULT_COLOR,
        greenScreen: DEFAULT_GREEN,
        volume: 0.4,
        transform: { scale: 1, x: 0, y: 0, opacity: 1 }
      });
    }
  });

  if (includeBgm && maxEnd > 0) {
    out.push({
      id: `srt_bgm_${Date.now()}`,
      trackId: 't_audio',
      type: 'audio',
      role: 'bgm',
      layout: 'media_only',
      label: 'Cinematic Story BGM',
      startSec: 0,
      durationSec: Number(maxEnd.toFixed(2)),
      trimStartSec: 0,
      src: './sounds/music.mp3',
      tone: 'none',
      transition: 'fade',
      fontFamily: 'sans',
      accentColor: '#c8243a',
      captionStyle,
      highlightColor: highlightColor || '#f2c25b',
      fitMode: 'center',
      color: DEFAULT_COLOR,
      greenScreen: DEFAULT_GREEN,
      volume: 0.2,
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    });
  }

  return out;
}
