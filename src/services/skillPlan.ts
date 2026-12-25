import { z } from 'zod';
import {
  AspectRatioSchema,
  CaptionModeSchema,
  CaptionStyleSchema,
  Clip,
  CustomFont,
  MediaAsset,
  Project,
  SceneLayoutSchema,
  ToneSchema,
  TransitionSchema
} from '../schema/project';

export const SkillClipSchema = z.object({
  track: z.enum(['video', 'overlay', 'caption', 'audio']).default('video'),
  role: z.enum(['bgm', 'sfx', 'voice']).optional(),
  file: z.string().optional(),
  font: z.string().optional(),
  startSec: z.number().min(0),
  durationSec: z.number().min(0.2).default(3.2),
  layout: SceneLayoutSchema.optional(),
  kicker: z.string().optional(),
  text: z.string().optional(),
  sub: z.string().optional(),
  tone: ToneSchema.optional(),
  transition: TransitionSchema.optional(),
  bw: z.boolean().optional(),
  fitMode: z.enum(['fit', 'fill', 'center']).optional(),
  volume: z.number().min(0).max(2).optional(),
  captionStyle: CaptionStyleSchema.optional(),
  highlightColor: z.string().optional()
});

export const SkillPlanSchema = z.object({
  version: z.string().default('1.0'),
  name: z.string().default('Claude Skill Project'),
  aspectRatio: AspectRatioSchema.default('16:9'),
  captionMode: CaptionModeSchema.default('burned'),
  fps: z.number().default(30),
  fonts: z.array(z.string()).default([]),
  clips: z.array(SkillClipSchema).min(1)
});

export type BundleFile = { name: string; path: string; ext: string };

const IMG_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const VID_EXT = ['.mp4', '.mov', '.webm'];
const AUD_EXT = ['.mp3', '.wav', '.m4a'];
const FONT_EXT = ['.ttf', '.otf', '.woff', '.woff2'];

/** Map extracted ZIP files + Claude Skill JSON plan directly into a ready-to-render MotionFlow Project. */
export function buildProjectFromZipAndPlan(
  currentProject: Project,
  bundleFiles: BundleFile[],
  rawJson: string
): { project: Project; matched: number; missing: string[]; fontsToRegister: CustomFont[] } {
  const cleaned = rawJson.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const plan = SkillPlanSchema.parse(JSON.parse(cleaned));

  // Case-insensitive basename lookup map
  const byName = new Map<string, BundleFile>();
  for (const f of bundleFiles) byName.set(f.name.toLowerCase(), f);

  // Build Media Assets list from all usable ZIP files
  const assets: MediaAsset[] = [];
  const fontsToRegister: CustomFont[] = [];
  const fontFamilyByName = new Map<string, string>();

  for (const f of bundleFiles) {
    if (IMG_EXT.includes(f.ext)) {
      assets.push({ id: `zip_${assets.length}`, name: f.name, kind: 'image', src: `file://${f.path}` });
    } else if (VID_EXT.includes(f.ext)) {
      assets.push({ id: `zip_${assets.length}`, name: f.name, kind: 'video', src: `file://${f.path}` });
    } else if (AUD_EXT.includes(f.ext)) {
      assets.push({ id: `zip_${assets.length}`, name: f.name, kind: 'audio', src: `file://${f.path}` });
    } else if (FONT_EXT.includes(f.ext)) {
      const raw = f.name.replace(/\.[^.]+$/, '');
      const family = `MF_${raw.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const cf: CustomFont = { id: `zf_${fontsToRegister.length}`, name: raw, family, src: `file://${f.path}` };
      fontsToRegister.push(cf);
      fontFamilyByName.set(f.name.toLowerCase(), family);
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

  let matched = 0;
  const missing: string[] = [];

  const clips: Clip[] = plan.clips.map((sc, idx) => {
    const fileMatch = sc.file ? byName.get(sc.file.toLowerCase()) : undefined;
    if (sc.file) {
      if (fileMatch) matched++;
      else missing.push(sc.file);
    }
    const fontFamilyName = sc.font ? fontFamilyByName.get(sc.font.toLowerCase()) : undefined;

    const isImg = fileMatch && IMG_EXT.includes(fileMatch.ext);
    const isVid = fileMatch && VID_EXT.includes(fileMatch.ext);
    const clipType: Clip['type'] =
      sc.track === 'caption'
        ? 'caption'
        : sc.track === 'audio'
          ? 'audio'
          : isVid
            ? 'video'
            : isImg
              ? 'image'
              : 'scene';

    const trackId =
      sc.track === 'overlay'
        ? 't_overlay'
        : sc.track === 'caption'
          ? 't_caption'
          : sc.track === 'audio'
            ? 't_audio'
            : 't_video';

    return {
      id: `sk_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      trackId,
      type: clipType,
      role: sc.role,
      layout: sc.layout || (fileMatch ? 'media_only' : 'reveal'),
      label: sc.file || sc.text?.slice(0, 24) || `Clip ${idx + 1}`,
      startSec: Number(sc.startSec.toFixed(3)),
      durationSec: Number(sc.durationSec.toFixed(3)),
      src: fileMatch ? `file://${fileMatch.path}` : undefined,
      trimStartSec: 0,
      text: sc.text,
      kicker: sc.kicker,
      sub: sc.sub,
      tone: sc.tone || (sc.track === 'video' ? 'grad' : 'none'),
      transition: sc.transition || 'fade',
      fontFamily: 'serif',
      customFontFamily: fontFamilyName,
      gradient: palettes[idx % palettes.length],
      accentColor: sc.highlightColor || '#f2c25b',
      captionStyle: sc.captionStyle || 'gradient_hero',
      highlightColor: sc.highlightColor || '#f2c25b',
      fitMode: sc.fitMode || 'fill',
      color: { ...DEFAULT_COLOR, bw: Boolean(sc.bw) },
      greenScreen: DEFAULT_GREEN,
      volume: sc.volume ?? (sc.role === 'bgm' ? 0.22 : sc.role === 'sfx' ? 0.5 : 1),
      transform: { scale: 1, x: 0, y: 0, opacity: 1 }
    };
  });

  const project: Project = {
    ...currentProject,
    name: plan.name,
    aspectRatio: plan.aspectRatio,
    captionMode: plan.captionMode,
    fps: plan.fps,
    assets,
    customFonts: [...(currentProject.customFonts || []), ...fontsToRegister],
    clips,
    updatedAt: new Date().toISOString()
  };

  return { project, matched, missing, fontsToRegister };
}
