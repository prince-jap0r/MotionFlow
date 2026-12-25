import { z } from 'zod';

export const AspectRatioSchema = z.enum(['16:9', '9:16', '1:1', '4:5', '21:9']);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '16:9': { width: 1920, height: 1080, label: '16:9 YouTube' },
  '9:16': { width: 1080, height: 1920, label: '9:16 Reels / Shorts' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square' },
  '4:5': { width: 1080, height: 1350, label: '4:5 Portrait' },
  '21:9': { width: 2560, height: 1080, label: '21:9 Cinema' }
};

export const CaptionStyleSchema = z.enum([
  'gradient_hero',
  'word_highlight',
  'karaoke',
  'bounce',
  'hormozi_pop',
  'netflix_cinema',
  'typewriter',
  'fire_grad',
  'royal_serif',
  'news_ticker',
  'cyber_glitch',
  'comic_stroke',
  'pastel_pill',
  'neon',
  'glow',
  'box',
  'minimal'
]);
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const CaptionModeSchema = z.enum(['burned', 'clean']);
export type CaptionMode = z.infer<typeof CaptionModeSchema>;

export const SceneLayoutSchema = z.enum([
  'hook_card',
  'reveal',
  'year_milestone',
  'quote_card',
  'stat_counter',
  'marquee_title',
  'poll_ab',
  'flow_arrow',
  'cta_end',
  'media_only'
]);
export type SceneLayout = z.infer<typeof SceneLayoutSchema>;

export const ToneSchema = z.enum(['grad', 'dark', 'red', 'none']);
export type ToneType = z.infer<typeof ToneSchema>;

export const TransitionSchema = z.enum(['fade', 'wipe', 'zoom', 'slide', 'up', 'flash']);
export type TransitionType = z.infer<typeof TransitionSchema>;

export const FontFamilySchema = z.enum(['sans', 'serif']);
export type FontFamilyType = z.infer<typeof FontFamilySchema>;

export const ClipColorSchema = z.object({
  brightness: z.number().min(0.4).max(1.8).default(1),
  contrast: z.number().min(0.5).max(2).default(1),
  saturation: z.number().min(0).max(2).default(1),
  bw: z.boolean().default(false)
});

export const GreenScreenSchema = z.object({
  enabled: z.boolean().default(false),
  keyColor: z.string().default('#00ff00'),
  similarity: z.number().min(0.05).max(0.8).default(0.35)
});

export const CustomFontSchema = z.object({
  id: z.string(),
  name: z.string(),
  family: z.string(),
  src: z.string()
});
export type CustomFont = z.infer<typeof CustomFontSchema>;

export const WordTimestampSchema = z.object({
  word: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().min(0)
});
export type WordTimestamp = z.infer<typeof WordTimestampSchema>;

export const KeyframeSchema = z.object({
  id: z.string(),
  timeSec: z.number().min(0), // relative to clip start
  scale: z.number().min(0.1).max(4).default(1),
  x: z.number().default(0),
  y: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
  easing: z.enum(['linear', 'ease_in', 'ease_out', 'ease_in_out']).default('ease_in_out')
});
export type Keyframe = z.infer<typeof KeyframeSchema>;

export const ClickTelemetrySchema = z.object({
  timestampMs: z.number().min(0),
  x: z.number(), // normalized 0..1 or pixel coords
  y: z.number(),
  button: z.enum(['left', 'right', 'middle']).default('left'),
  enabled: z.boolean().default(true),
  zoomScale: z.number().min(1).max(3).default(1.45)
});
export type ClickTelemetry = z.infer<typeof ClickTelemetrySchema>;

export const ClipSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  type: z.enum(['video', 'image', 'scene', 'caption', 'audio']),
  label: z.string(),
  startSec: z.number().min(0),
  durationSec: z.number().min(0.2),
  src: z.string().optional(),
  trimStartSec: z.number().min(0).default(0),
  role: z.enum(['bgm', 'sfx', 'voice']).optional(),
  text: z.string().optional(),
  layout: SceneLayoutSchema.default('reveal'),
  kicker: z.string().optional(),
  sub: z.string().optional(),
  tone: ToneSchema.default('grad'),
  transition: TransitionSchema.default('fade'),
  fontFamily: FontFamilySchema.default('serif'),
  pollA: z.string().optional(),
  pollB: z.string().optional(),
  counterValue: z.string().optional(),
  gradient: z.tuple([z.string(), z.string()]).optional(),
  accentColor: z.string().default('#f2c25b'),
  captionStyle: CaptionStyleSchema.default('box'),
  highlightColor: z.string().default('#f2c25b'),
  customFontFamily: z.string().optional(),
  speed: z.number().min(0.25).max(4).default(1),
  keyframes: z.array(KeyframeSchema).default([]),
  clicks: z.array(ClickTelemetrySchema).default([]),
  words: z.array(WordTimestampSchema).optional(),
  fitMode: z.enum(['fit', 'fill', 'center']).default('fill'),
  color: ClipColorSchema.default({ brightness: 1, contrast: 1, saturation: 1, bw: false }),
  greenScreen: GreenScreenSchema.default({ enabled: false, keyColor: '#00ff00', similarity: 0.35 }),
  volume: z.number().min(0).max(2).default(0.9),
  transform: z
    .object({
      scale: z.number().min(0.1).max(4).default(1),
      x: z.number().default(0),
      y: z.number().default(0),
      opacity: z.number().min(0).max(1).default(1)
    })
    .default({ scale: 1, x: 0, y: 0, opacity: 1 })
});

export type Clip = z.infer<typeof ClipSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['video', 'overlay', 'caption', 'audio']),
  muted: z.boolean().default(false),
  locked: z.boolean().default(false)
});

export type Track = z.infer<typeof TrackSchema>;

export const MediaAssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['video', 'image', 'audio', 'srt']),
  src: z.string(),
  durationSec: z.number().optional()
});

export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const ProjectSchema = z.object({
  version: z.literal('1.0'),
  name: z.string().default('MotionFlow Story'),
  aspectRatio: AspectRatioSchema.default('16:9'),
  captionMode: CaptionModeSchema.default('burned'),
  fps: z.number().default(30),
  tracks: z.array(TrackSchema),
  clips: z.array(ClipSchema),
  assets: z.array(MediaAssetSchema).default([]),
  customFonts: z.array(CustomFontSchema).default([]),
  updatedAt: z.string()
});

export type Project = z.infer<typeof ProjectSchema>;

export const SceneJsonItemSchema = z.object({
  id: z.string().optional(),
  text: z.string().min(1),
  durationSec: z.number().min(1).max(6.5).default(3.2),
  layout: SceneLayoutSchema.optional(),
  kicker: z.string().optional(),
  sub: z.string().optional(),
  tone: ToneSchema.optional(),
  bgStart: z.string().default('#2a1b22'),
  bgEnd: z.string().default('#09070a'),
  accentColor: z.string().default('#f2c25b'),
  captionStyle: CaptionStyleSchema.default('box')
});

export const SceneJsonBundleSchema = z.object({
  aspectRatio: AspectRatioSchema.optional(),
  scenes: z.array(SceneJsonItemSchema).min(1)
});

export type SceneJsonBundle = z.infer<typeof SceneJsonBundleSchema>;
