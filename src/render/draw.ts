// Single canvas renderer used by both the preview and MP4 export, so output matches what you see.
import { CaptionStyle, Clip, Project } from '../schema/project';
import { NUMBER_REGEX, YEAR_REGEX } from '../services/autoDirector';
import { MediaCache } from './mediaCache';

const TRANSITION_SEC = 0.4;
const SERIF = '"Noto Serif Bengali", serif';
const SANS = '"Hind Siliguri", sans-serif';

export async function loadFonts() {
  const sample = 'অআকখ abc 123';
  await Promise.all(
    ['700 40px "Noto Serif Bengali"', '900 40px "Noto Serif Bengali"', '500 40px "Hind Siliguri"', '700 40px "Hind Siliguri"']
      .map((f) => document.fonts.load(f, sample))
  );
}

const canvases = new Map<string, HTMLCanvasElement>();
function layer(name: string, w: number, h: number) {
  let c = canvases.get(name);
  if (!c) canvases.set(name, (c = document.createElement('canvas')));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = c.getContext('2d', { willReadFrequently: name === 'key' })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { c, ctx };
}

export const clipsAt = (project: Project, trackId: string, t: number) =>
  project.clips.filter((c) => c.trackId === trackId && t >= c.startSec && t < c.startSec + c.durationSec);

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = word; }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

interface Block { lines: string[]; size: number; lh: number; height: number; font: string }

function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, maxW: number, maxLines: number): Block {
  let s = size;
  for (;;) {
    const font = `${weight} ${s}px ${family}`;
    ctx.font = font;
    const lines = wrap(ctx, text, maxW);
    const tooWide = lines.some((l) => ctx.measureText(l).width > maxW);
    if ((lines.length <= maxLines && !tooWide) || s <= 14) {
      const lh = s * 1.35;
      return { lines, size: s, lh, height: lines.length * lh, font };
    }
    s = Math.floor(s * 0.92);
  }
}

function drawBlock(ctx: CanvasRenderingContext2D, b: Block, x: number, top: number, color: string, align: CanvasTextAlign = 'center') {
  ctx.font = b.font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  b.lines.forEach((l, i) => ctx.fillText(l, x, top + b.lh * (i + 0.5)));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lineW = 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW; ctx.stroke(); }
}

const BN = '০১২৩৪৫৬৭৮৯';
/** Counts the number up over the first ~1s, keeping Bengali or Latin digits. */
function countUp(value: string, progress: number): string {
  return value.replace(/[\d০-৯][\d০-৯,]*/, (raw) => {
    const bn = /[০-৯]/.test(raw);
    const n = Number(raw.replace(/,/g, '').replace(/[০-৯]/g, (d) => String(BN.indexOf(d))));
    if (progress >= 1 || !Number.isFinite(n)) return raw;
    const cur = String(Math.round(n * progress));
    return bn ? cur.replace(/\d/g, (d) => BN[Number(d)]) : cur;
  });
}

interface Item { h: number; draw: (top: number) => void }

function stack(items: Item[], H: number, gap: number) {
  const total = items.reduce((a, i) => a + i.h, 0) + gap * Math.max(0, items.length - 1);
  let y = (H - total) / 2;
  for (const it of items) { it.draw(y); y += it.h + gap; }
}

function drawLayout(ctx: CanvasRenderingContext2D, clip: Clip, W: number, H: number, local: number) {
  const u = Math.min(W, H) / 1080;
  const fam = clip.fontFamily === 'serif' ? SERIF : SANS;
  const maxW = W * 0.84;
  const cx = W / 2;
  const accent = clip.accentColor;
  const text = clip.text ?? '';
  const block = (s: string, weight: number, size: number, color: string, lines = 3, family = fam, x = cx, align: CanvasTextAlign = 'center', width = maxW): Item => {
    const b = fit(ctx, s, weight, Math.round(size * u), family, width, lines);
    return { h: b.height, draw: (top) => drawBlock(ctx, b, x, top, color, align) };
  };
  const items: Item[] = [];

  switch (clip.layout) {
    case 'media_only':
      return;
    case 'year_milestone': {
      const year = text.match(YEAR_REGEX)?.[0];
      const sub = clip.sub || (year && text.trim() !== year ? text : '');
      if (clip.kicker) items.push(block(clip.kicker, 700, 46, '#d4d4d8'));
      items.push(block(year ?? text, 900, 250, accent, 2));
      if (sub) items.push(block(sub, 700, 50, '#f4f4f5'));
      break;
    }
    case 'stat_counter': {
      const found = text.match(NUMBER_REGEX)?.[0];
      const value = clip.counterValue || found || text;
      const sub = clip.sub || (value !== text ? text : '');
      if (clip.kicker) items.push(block(clip.kicker, 700, 46, '#d4d4d8'));
      items.push(block(countUp(value, Math.min(1, local / 1)), 900, 200, accent, 2));
      if (sub) items.push(block(sub, 700, 48, '#e4e4e7'));
      break;
    }
    case 'quote_card':
      if (clip.kicker) items.push(block(clip.kicker, 700, 46, accent));
      items.push(block(`“${text}”`, 700, 76, '#fff', 5));
      break;
    case 'marquee_title': {
      const title = block(text, 900, 110, '#ffe7ae', 3, fam, cx, 'center', W * 0.72);
      const sub = clip.sub ? block(clip.sub, 700, 40, '#d4d4d8', 2, fam, cx, 'center', W * 0.72) : null;
      const pad = 60 * u;
      const h = title.h + (sub ? sub.h : 0) + pad * 2;
      const y = (H - h) / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(233,180,76,0.45)';
      ctx.shadowBlur = 60 * u;
      roundRect(ctx, W * 0.09, y, W * 0.82, h, 32 * u, 'rgba(20,8,12,0.95)', accent, 8 * u);
      ctx.restore();
      title.draw(y + pad);
      sub?.draw(y + pad + title.h);
      return;
    }
    case 'poll_ab': {
      items.push(block(text, 700, 68, '#fff', 4));
      const bw = (W * 0.82 - 30 * u) / 2;
      const bh = 130 * u;
      items.push({
        h: bh,
        draw: (top) => {
          const opts: [string, string, string][] = [
            [`A: ${clip.pollA || 'হ্যাঁ'}`, '#f4ead5', '#16090d'],
            [`B: ${clip.pollB || 'না'}`, '#c8243a', '#ffffff']
          ];
          opts.forEach(([label, bg, fg], i) => {
            const x = W * 0.09 + i * (bw + 30 * u);
            roundRect(ctx, x, top, bw, bh, 28 * u, bg);
            const b = fit(ctx, label, 700, Math.round(46 * u), SANS, bw * 0.9, 2);
            drawBlock(ctx, b, x + bw / 2, top + (bh - b.height) / 2, fg);
          });
        }
      });
      break;
    }
    case 'flow_arrow': {
      const pill = (s: string, bg: string, fg: string): Item => {
        const b = fit(ctx, s, 700, Math.round(58 * u), fam, W * 0.7, 3);
        ctx.font = b.font;
        const w = Math.max(...b.lines.map((l) => ctx.measureText(l).width)) + 90 * u;
        const h = b.height + 40 * u;
        return { h, draw: (top) => { roundRect(ctx, cx - w / 2, top, w, h, 28 * u, bg); drawBlock(ctx, b, cx, top + 20 * u, fg); } };
      };
      items.push(pill(clip.kicker || 'শুরু', 'rgba(24,24,27,0.92)', '#fff'));
      items.push(block('↓', 900, 90, accent, 1, SANS));
      items.push(pill(text, accent, '#16090d'));
      if (clip.sub) items.push(block(clip.sub, 500, 40, '#d4d4d8'));
      break;
    }
    case 'cta_end': {
      items.push(block(text, 700, 76, '#fff', 4));
      const b = fit(ctx, clip.sub || 'সাবস্ক্রাইব করুন', 700, Math.round(50 * u), SANS, W * 0.6, 1);
      ctx.font = b.font;
      const w = ctx.measureText(b.lines[0]).width + 110 * u;
      const h = b.height + 44 * u;
      items.push({
        h,
        draw: (top) => {
          const pulse = 1 + 0.03 * Math.sin(local * 5);
          ctx.save();
          ctx.translate(cx, top + h / 2);
          ctx.scale(pulse, pulse);
          ctx.shadowColor = 'rgba(200,36,58,0.6)';
          ctx.shadowBlur = 40 * u;
          roundRect(ctx, -w / 2, -h / 2, w, h, h / 2, '#c8243a');
          ctx.shadowBlur = 0;
          drawBlock(ctx, b, 0, -b.height / 2, '#fff');
          ctx.restore();
        }
      });
      break;
    }
    case 'hook_card': {
      const x = W * 0.08;
      if (clip.kicker) items.push(block(clip.kicker, 700, 52, accent, 2, fam, x, 'left'));
      items.push({ h: 14 * u, draw: (top) => roundRect(ctx, x, top, 150 * u, 14 * u, 7 * u, '#c8243a') });
      items.push(block(text, 900, 120, '#fff', 4, fam, x, 'left'));
      if (clip.sub) items.push(block(clip.sub, 500, 44, '#d4d4d8', 2, fam, x, 'left'));
      break;
    }
    default:
      if (clip.kicker) items.push(block(clip.kicker, 700, 48, accent, 2));
      items.push(block(text, 900, 110, '#fff', 4));
      if (clip.sub) items.push(block(clip.sub, 500, 44, '#d4d4d8'));
  }
  stack(items, H, 26 * u);
}

function chromaKey(source: CanvasImageSource, w: number, h: number, key: string, similarity: number) {
  const { c, ctx } = layer('key', w, h);
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = parseInt(key.replace('#', ''), 16);
  const chroma = (r: number, g: number, b: number) => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];
  const [ku, kv] = chroma((n >> 16) & 255, (n >> 8) & 255, n & 255);
  const inner = similarity * 160;
  for (let i = 0; i < d.length; i += 4) {
    const [u, v] = chroma(d[i], d[i + 1], d[i + 2]);
    const dist = Math.hypot(u - ku, v - kv);
    if (dist < inner) d[i + 3] = 0;
    else if (dist < inner + 24) d[i + 3] = (d[i + 3] * (dist - inner)) / 24;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const filterOf = (c: Clip) =>
  `brightness(${c.color.brightness}) contrast(${c.color.contrast}) saturate(${c.color.saturation}) grayscale(${c.color.bw ? 0.95 : 0})`;

function drawMedia(ctx: CanvasRenderingContext2D, clip: Clip, media: MediaCache, W: number, H: number) {
  const el = media.visual(clip);
  if (!el) return;
  const sw = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const sh = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
  if (!sw || !sh) return;
  const scale =
    clip.fitMode === 'fill' ? Math.max(W / sw, H / sh) : clip.fitMode === 'fit' ? Math.min(W / sw, H / sh) : Math.min(1, W / sw, H / sh);
  const w = sw * scale;
  const h = sh * scale;
  let src: CanvasImageSource = el;
  if (clip.greenScreen.enabled) {
    const k = Math.min(1, W / w, H / h);
    src = chromaKey(el, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), clip.greenScreen.keyColor, clip.greenScreen.similarity);
  }
  ctx.save();
  ctx.globalAlpha *= clip.transform.opacity;
  ctx.translate(W / 2 + clip.transform.x, H / 2 + clip.transform.y);
  ctx.scale(clip.transform.scale, clip.transform.scale);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  ctx.restore();
}

function drawTone(ctx: CanvasRenderingContext2D, tone: string, W: number, H: number) {
  if (tone === 'none') return;
  const g = tone === 'red' ? ctx.createLinearGradient(0, 0, W, 0) : ctx.createLinearGradient(0, 0, 0, H);
  if (tone === 'red') { g.addColorStop(0, 'rgba(60,0,8,0.82)'); g.addColorStop(1, 'rgba(40,0,6,0.2)'); }
  else if (tone === 'dark') { g.addColorStop(0, 'rgba(5,3,6,0.3)'); g.addColorStop(1, 'rgba(5,3,6,0.8)'); }
  else { g.addColorStop(0.35, 'rgba(5,3,6,0)'); g.addColorStop(1, 'rgba(5,3,6,0.9)'); }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}


function easeValue(p: number, easing: string): number {
  const c = Math.max(0, Math.min(1, p));
  if (easing === 'ease_in') return c * c;
  if (easing === 'ease_out') return 1 - (1 - c) * (1 - c);
  if (easing === 'ease_in_out') return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  return c;
}

/** Smoothly interpolate Scale/X/Y/Opacity keyframes and non-destructive Auto-Zoom click telemetry. */
function interpolateTransform(clip: Clip, localSec: number) {
  let { scale, x, y, opacity } = clip.transform;
  const kfs = (clip.keyframes || []).slice().sort((a, b) => a.timeSec - b.timeSec);
  if (kfs.length === 1) {
    scale = kfs[0].scale; x = kfs[0].x; y = kfs[0].y; opacity = kfs[0].opacity;
  } else if (kfs.length > 1) {
    if (localSec <= kfs[0].timeSec) {
      ({ scale, x, y, opacity } = kfs[0]);
    } else if (localSec >= kfs[kfs.length - 1].timeSec) {
      ({ scale, x, y, opacity } = kfs[kfs.length - 1]);
    } else {
      for (let i = 0; i < kfs.length - 1; i++) {
        const a = kfs[i], b = kfs[i + 1];
        if (localSec >= a.timeSec && localSec <= b.timeSec) {
          const p = easeValue((localSec - a.timeSec) / Math.max(0.01, b.timeSec - a.timeSec), b.easing);
          scale = a.scale + (b.scale - a.scale) * p;
          x = a.x + (b.x - a.x) * p;
          y = a.y + (b.y - a.y) * p;
          opacity = a.opacity + (b.opacity - a.opacity) * p;
          break;
        }
      }
    }
  }

  // Auto-Zoom around active mouse click telemetry (non-destructive)
  const localMs = localSec * 1000;
  const activeClick = (clip.clicks || []).find(
    (ck) => ck.enabled && localMs >= ck.timestampMs - 150 && localMs <= ck.timestampMs + 1400
  );
  if (activeClick) {
    const dt = (localMs - (activeClick.timestampMs - 150)) / 1550;
    const zoomEnv = dt < 0.25 ? dt / 0.25 : dt > 0.78 ? Math.max(0, (1 - dt) / 0.22) : 1;
    scale = scale * (1 + (activeClick.zoomScale - 1) * easeValue(zoomEnv, 'ease_in_out'));
    x = x + (0.5 - activeClick.x) * 320 * zoomEnv;
    y = y + (0.5 - activeClick.y) * 180 * zoomEnv;
  }

  return { scale, x, y, opacity, activeClick };
}

function drawScene(ctx: CanvasRenderingContext2D, clip: Clip, media: MediaCache, W: number, H: number, local: number) {
  const [a, b] = clip.gradient ?? ['#09070a', '#09070a'];
  const g = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.filter = filterOf(clip);
  if (clip.src) drawMedia(ctx, clip, media, W, H);
  ctx.restore();
  drawTone(ctx, clip.tone, W, H);
  ctx.save();
  if (clip.color.bw) ctx.filter = 'grayscale(0.95)';
  drawLayout(ctx, clip, W, H, local);
  ctx.restore();
}

function makeVertGrad(ctx: CanvasRenderingContext2D, y: number, h: number, topColor: string, botColor: string) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, topColor);
  g.addColorStop(1, botColor);
  return g;
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  clip: Clip,
  baseFamily: string,
  t: number,
  W: number,
  H: number
) {
  const text = (clip.text || '').trim();
  if (!text) return;
  const family = clip.customFontFamily ? `"${clip.customFontFamily}", ${baseFamily}` : baseFamily;
  const style: CaptionStyle = clip.captionStyle;
  const hiColor = clip.highlightColor || '#f2c25b';
  const u = Math.min(W, H) / 1080;
  const heavy = [
    'gradient_hero', 'glow', 'karaoke', 'word_highlight', 'bounce',
    'hormozi_pop', 'fire_grad', 'comic_stroke', 'cyber_glitch', 'royal_serif'
  ].includes(style);
  const baseSize = style === 'gradient_hero' ? 68 : style === 'hormozi_pop' ? 62 : style === 'comic_stroke' ? 58 : 50;
  const b = fit(ctx, text, heavy ? 900 : 600, Math.round(baseSize * u), family, W * 0.84, 3);
  ctx.font = b.font;
  const tw = Math.max(...b.lines.map((l) => ctx.measureText(l).width));
  const padX = 36 * u;
  const padY = 14 * u;
  const bottom = H - (H > W ? H * 0.16 : 62 * u);
  const top = bottom - b.height - padY * 2;
  const local = Math.max(0, t - clip.startSec);
  const progress = Math.max(0, Math.min(1, local / Math.max(0.2, clip.durationSec)));

  const allWords = text.split(/\s+/).filter(Boolean);
  let activeIdx = Math.floor(progress * allWords.length);
  if (clip.words && clip.words.length === allWords.length) {
    const found = clip.words.findIndex((w) => t >= w.startSec && t < w.endSec);
    if (found >= 0) activeIdx = found;
    else if (t >= clip.words[clip.words.length - 1].endSec) activeIdx = allWords.length - 1;
  }

  ctx.save();

  // Bounce / Hormozi pop-in
  if (style === 'bounce' || style === 'hormozi_pop') {
    const bp = Math.min(1, local / 0.2);
    const scale = 0.85 + 0.15 * (1 - Math.pow(1 - bp, 3)) + (bp < 0.7 ? Math.sin(bp * Math.PI) * 0.06 : 0);
    const cy = top + (b.height + padY * 2) / 2;
    ctx.translate(W / 2, cy);
    ctx.scale(scale, scale);
    ctx.translate(-W / 2, -cy);
  }

  // Backgrounds & Bars
  if (style === 'box' || style === 'word_highlight' || style === 'karaoke' || style === 'bounce') {
    roundRect(ctx, W / 2 - tw / 2 - padX, top, tw + padX * 2, b.height + padY * 2, 22 * u, 'rgba(9,9,11,0.84)', 'rgba(255,255,255,0.16)', 2 * u);
  } else if (style === 'pastel_pill') {
    roundRect(ctx, W / 2 - tw / 2 - padX, top, tw + padX * 2, b.height + padY * 2, 999, 'rgba(255,255,255,0.18)', 'rgba(255,255,255,0.45)', 2 * u);
  } else if (style === 'news_ticker') {
    roundRect(ctx, W / 2 - tw / 2 - padX - 10 * u, top, tw + padX * 2 + 20 * u, b.height + padY * 2, 8 * u, 'rgba(15,15,20,0.92)', 'transparent', 0);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(W / 2 - tw / 2 - padX - 10 * u, top, 14 * u, b.height + padY * 2);
  } else if (style === 'neon') {
    roundRect(ctx, W / 2 - tw / 2 - padX, top, tw + padX * 2, b.height + padY * 2, 18 * u, 'rgba(0,0,0,0.52)', 'rgba(34,211,238,0.68)', 3 * u);
    ctx.shadowColor = 'rgba(34,211,238,0.95)';
    ctx.shadowBlur = 24 * u;
  } else if (style === 'glow') {
    ctx.shadowColor = 'rgba(242,194,91,1)';
    ctx.shadowBlur = 32 * u;
  } else if (style === 'minimal' || style === 'netflix_cinema') {
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = 12 * u;
    ctx.shadowOffsetY = 4 * u;
  }

  // Typewriter progressive word reveal
  const visibleWordsCount = style === 'typewriter' ? Math.max(1, Math.ceil(progress * allWords.length)) : allWords.length;

  // Gradient Hero Stack (Inspired by user's multi-gradient stacked Bengali typography: yellow / cyan / lime!)
  if (style === 'gradient_hero') {
    const gradPairs: [string, string][] = [
      ['#ffffff', '#fde047'], // white -> yellow
      ['#ffffff', '#22d3ee'], // white -> cyan
      ['#ffffff', '#4ade80']  // white -> lime green
    ];
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let wordIdx = 0;
    const spaceW = ctx.measureText(' ').width * 1.15;
    b.lines.forEach((line, lineIdx) => {
      const words = line.split(/\s+/).filter(Boolean);
      const lineW = ctx.measureText(line).width;
      let x = W / 2 - lineW / 2;
      const y = top + padY + lineIdx * b.lh;
      for (const w of words) {
        const wWidth = ctx.measureText(w).width;
        const [c1, c2] = gradPairs[wordIdx % gradPairs.length];
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowBlur = 14 * u;
        ctx.shadowOffsetY = 5 * u;
        ctx.lineWidth = 6 * u;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(w, x, y);
        ctx.fillStyle = makeVertGrad(ctx, y, b.size * 1.15, c1, c2);
        ctx.fillText(w, x, y);
        ctx.restore();
        x += wWidth + spaceW;
        wordIdx++;
      }
    });
    ctx.restore();
    return;
  }

  // Cyber Glitch dual offset
  if (style === 'cyber_glitch') {
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    b.lines.forEach((line, i) => {
      const y = top + padY + i * b.lh;
      const j = Math.sin(t * 28 + i) * 3 * u;
      ctx.fillStyle = 'rgba(34,211,238,0.85)';
      ctx.fillText(line, W / 2 - 4 * u + j, y);
      ctx.fillStyle = 'rgba(244,63,94,0.85)';
      ctx.fillText(line, W / 2 + 4 * u - j, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, W / 2, y);
    });
    ctx.restore();
    return;
  }

  // Word-by-word highlight / karaoke / bounce / hormozi / typewriter
  if (['word_highlight', 'karaoke', 'bounce', 'hormozi_pop', 'typewriter'].includes(style)) {
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let wordCursor = 0;
    const spaceW = ctx.measureText(' ').width;
    b.lines.forEach((line, lineIdx) => {
      const lineWords = line.split(/\s+/).filter(Boolean);
      const lineW = ctx.measureText(line).width;
      let x = W / 2 - lineW / 2;
      const y = top + padY + lineIdx * b.lh;
      for (const w of lineWords) {
        if (wordCursor >= visibleWordsCount) break;
        const wWidth = ctx.measureText(w).width;
        const isCurrent = wordCursor === activeIdx;
        const isPast = wordCursor < activeIdx;

        if (style === 'word_highlight' && isCurrent) {
          roundRect(ctx, x - 8 * u, y - 4 * u, wWidth + 16 * u, b.size * 1.18, 10 * u, hiColor, 'transparent', 0);
          ctx.fillStyle = '#09090b';
        } else if (style === 'karaoke') {
          ctx.fillStyle = isPast || isCurrent ? hiColor : 'rgba(255,255,255,0.68)';
        } else if (style === 'hormozi_pop') {
          ctx.lineWidth = 8 * u;
          ctx.strokeStyle = '#000';
          ctx.strokeText(w, x, y);
          ctx.fillStyle = isCurrent ? hiColor : '#ffffff';
        } else {
          ctx.fillStyle = isCurrent ? hiColor : '#ffffff';
        }
        ctx.fillText(w, x, y);
        x += wWidth + spaceW;
        wordCursor++;
      }
    });
    ctx.restore();
    return;
  }

  // Remaining full-line styled templates
  if (style === 'fire_grad') {
    ctx.fillStyle = makeVertGrad(ctx, top + padY, b.height, '#fef08a', '#f43f5e');
    ctx.shadowColor = 'rgba(244,63,94,0.75)';
    ctx.shadowBlur = 18 * u;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    b.lines.forEach((line, i) => ctx.fillText(line, W / 2, top + padY + i * b.lh));
  } else if (style === 'comic_stroke') {
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.lineWidth = 10 * u;
    ctx.strokeStyle = '#09090b';
    b.lines.forEach((line, i) => {
      const y = top + padY + i * b.lh;
      ctx.strokeText(line, W / 2, y);
      ctx.fillStyle = hiColor;
      ctx.fillText(line, W / 2, y);
    });
  } else if (style === 'royal_serif') {
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 16 * u;
    drawBlock(ctx, b, W / 2, top + padY, '#ffe7ae');
    ctx.fillStyle = '#f2c25b';
    ctx.fillRect(W / 2 - tw * 0.35, top + b.height + padY + 6 * u, tw * 0.7, 5 * u);
  } else {
    const color = style === 'neon' ? '#67e8f9' : style === 'netflix_cinema' ? '#fde047' : '#ffffff';
    drawBlock(ctx, b, W / 2, top + padY, color);
  }
  ctx.restore();
}

/** Draws the frame at time `t` in output coordinates (W x H) onto `ctx`. */
export function drawFrame(ctx: CanvasRenderingContext2D, project: Project, t: number, media: MediaCache, W: number, H: number) {
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  const scene = clipsAt(project, 't_video', t)[0];
  if (scene) {
    const local = t - scene.startSec;
    if (local < TRANSITION_SEC) {
      const prev = project.clips.find(
        (c) => c.trackId === 't_video' && c.id !== scene.id && Math.abs(c.startSec + c.durationSec - scene.startSec) < 0.06
      );
      if (prev) drawScene(ctx, prev, media, W, H, prev.durationSec);
      const p = 1 - Math.pow(1 - local / TRANSITION_SEC, 3);
      const next = layer('next', W, H);
      drawScene(next.ctx, scene, media, W, H, local);
      ctx.save();
      switch (scene.transition) {
        case 'wipe': ctx.beginPath(); ctx.rect(0, 0, W * p, H); ctx.clip(); break;
        case 'slide': ctx.translate(W * (1 - p), 0); break;
        case 'up': ctx.translate(0, H * (1 - p)); break;
        case 'zoom': {
          ctx.globalAlpha = p;
          const s = 1.2 - 0.2 * p;
          ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
          break;
        }
        case 'flash': break;
        default: ctx.globalAlpha = p;
      }
      ctx.drawImage(next.c, 0, 0, W, H);
      ctx.restore();
      if (scene.transition === 'flash') { ctx.fillStyle = `rgba(255,255,255,${1 - p})`; ctx.fillRect(0, 0, W, H); }
    } else {
      drawScene(ctx, scene, media, W, H, local);
    }
  }

  const overlayTrack = project.tracks.find((tr) => tr.id === 't_overlay');
  if (!overlayTrack?.muted) {
    for (const c of clipsAt(project, 't_overlay', t)) {
      ctx.save();
      ctx.filter = filterOf(c);
      if (c.src) drawMedia(ctx, c, media, W, H);
      else drawLayout(ctx, c, W, H, t - c.startSec);
      ctx.restore();
    }
  }

  const captionTrack = project.tracks.find((tr) => tr.id === 't_caption');
  if (project.captionMode === 'burned' && !captionTrack?.muted) {
    const cap = clipsAt(project, 't_caption', t)[0];
    // a title card already showing the same sentence doesn't need it twice
    const repeated = scene?.type === 'scene' && scene.layout !== 'media_only' && scene.text?.trim() === cap?.text?.trim();
    if (cap?.text && !repeated) drawCaption(ctx, cap, cap.captionStyle === 'royal_serif' || cap.fontFamily === 'serif' ? SERIF : SANS, t, W, H);
  }
  ctx.restore();
}
