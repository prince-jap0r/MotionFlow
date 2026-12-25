import { Project, SceneLayout, ToneType, TransitionType } from '../schema/project';

// Bundled offline SFX library
export const BUNDLED_SFX = [
  { id: 'whoosh', name: 'Whoosh Swoosh', file: './sounds/sfx/3. Whoosh Swoosh.wav' },
  { id: 'wind', name: 'Cinematic Wind Swoosh', file: './sounds/sfx/mixkit-cinematic-wind-swoosh-1471.wav' },
  { id: 'riser', name: 'Trailer Riser', file: './sounds/sfx/mixkit-cinematic-trailer-riser-790.wav' },
  { id: 'drum', name: 'Deep Drum Heartbeat', file: './sounds/sfx/mixkit-horror-deep-drum-heartbeat-559.wav' },
  { id: 'bells', name: 'Positive Bells', file: './sounds/sfx/bells-positive-sound-SBA-300462621.mp3' },
  { id: 'click_hd', name: 'Click (HD)', file: './sounds/sfx/Click - Sound Effect (HD).mp3' },
  { id: 'click_soft', name: 'Click (Soft)', file: './sounds/sfx/Click (2).wav' },
  { id: 'shutter', name: 'Camera Shutter', file: './sounds/sfx/camera Shutter 2.wav' },
  { id: 'keyboard', name: 'Keyboard Typing', file: './sounds/sfx/Writing on keyboard Sound Effect.mp3' }
];

export const BUNDLED_MUSIC = {
  id: 'bgm_story',
  name: 'Cinematic Story BGM',
  file: './sounds/music.mp3'
};

export interface DirectedLinePlan {
  layout: SceneLayout;
  tone: ToneType;
  bw: boolean;
  transition: TransitionType;
  kicker?: string;
  sub?: string;
  sfxFile?: string;
  sfxName?: string;
  durationSec: number;
}

const SAD_KEYWORDS = ['মৃত্যু', 'কষ্ট', 'বেদনা', 'বিতর্ক', 'হারিয়ে', 'অশ্রু', 'ভুল', 'যুদ্ধ', 'দুঃখ', 'ক্ষতি', 'পতন', 'sad', 'lost', 'death'];
const CTA_KEYWORDS = ['সাবস্ক্রাইব', 'লাইক', 'শেয়ার', 'ফলো', 'কমেন্ট', 'subscribe', 'like', 'follow'];
const QUOTE_KEYWORDS = ['বলেছেন', 'স্বপ্ন', 'সত্য', 'জীবন', 'উক্তি', 'মনে রাখবেন', 'শেখায়'];
export const YEAR_REGEX = /(?<![\d০-৯])(?:(?:১[৮৯]|২০)[০-৯]{2}|(?:18|19|20)\d{2})(?![\d০-৯])/;
export const NUMBER_REGEX = /([\d০-৯][\d০-৯,.]*)\s*(%|হাজার|লাখ|কোটি|মিলিয়ন|বিলিয়ন|বার|বছর|[KMB]\+?|\+)/;

// Smart pacing + content-aware layout + auto-SFX pairing (Native MotionFlow Engine)
export function analyzeScriptLine(line: string, index: number, total: number, baseDur: number): DirectedLinePlan {
  // Enforce cinematic pacing clamp: 2.0s to 6.5s
  const wordCount = line.split(/\s+/).filter(Boolean).length;
  const estDur = Math.max(2.2, Math.min(6.2, Math.max(baseDur, wordCount * 0.42)));

  const lower = line.toLowerCase();
  const isSad = SAD_KEYWORDS.some((k) => lower.includes(k));
  const isCta = index === total - 1 && CTA_KEYWORDS.some((k) => lower.includes(k));
  const isYear = YEAR_REGEX.test(line);
  const isStat = NUMBER_REGEX.test(line);
  const isQuestion = line.includes('?') || line.includes('কীভাবে') || line.includes('কেন');
  const isQuote = QUOTE_KEYWORDS.some((k) => lower.includes(k));

  if (index === 0) {
    return {
      layout: 'hook_card',
      tone: 'grad',
      bw: false,
      transition: 'fade',
      kicker: 'শুরুর গল্প',
      sfxFile: BUNDLED_SFX[2].file, // riser
      sfxName: 'Trailer Riser',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isCta) {
    return {
      layout: 'cta_end',
      tone: 'dark',
      bw: false,
      transition: 'up',
      sub: 'সাবস্ক্রাইব করুন',
      sfxFile: BUNDLED_SFX[4].file, // bells
      sfxName: 'Positive Bells',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isYear) {
    return {
      layout: 'year_milestone',
      tone: isSad ? 'red' : 'dark',
      bw: isSad,
      transition: 'zoom',
      kicker: 'স্মরণীয় সময়',
      sfxFile: BUNDLED_SFX[3].file, // deep drum
      sfxName: 'Deep Drum',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isStat) {
    return {
      layout: 'stat_counter',
      tone: 'dark',
      bw: false,
      transition: 'zoom',
      kicker: 'পরিসংখ্যান',
      sfxFile: BUNDLED_SFX[0].file, // whoosh
      sfxName: 'Whoosh Swoosh',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isQuestion) {
    return {
      layout: 'poll_ab',
      tone: 'dark',
      bw: false,
      transition: 'slide',
      kicker: 'আপনার মতামত',
      sfxFile: BUNDLED_SFX[5].file, // click
      sfxName: 'Click (HD)',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isQuote) {
    return {
      layout: 'quote_card',
      tone: isSad ? 'red' : 'dark',
      bw: isSad,
      transition: 'fade',
      kicker: 'মূল কথা',
      sfxFile: BUNDLED_SFX[4].file, // bells
      sfxName: 'Positive Bells',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  if (isSad) {
    return {
      layout: 'reveal',
      tone: 'red',
      bw: true,
      transition: 'fade',
      sfxFile: BUNDLED_SFX[3].file, // heartbeat
      sfxName: 'Heartbeat Drum',
      durationSec: Number(estDur.toFixed(1))
    };
  }

  const cycleTransitions: TransitionType[] = ['fade', 'zoom', 'wipe', 'slide'];
  return {
    layout: 'reveal',
    tone: 'grad',
    bw: false,
    transition: cycleTransitions[index % cycleTransitions.length],
    sfxFile: index % 2 === 0 ? BUNDLED_SFX[7].file : BUNDLED_SFX[1].file,
    sfxName: index % 2 === 0 ? 'Camera Shutter' : 'Wind Swoosh',
    durationSec: Number(estDur.toFixed(1))
  };
}

export const LAYOUT_PRESETS: { layout: SceneLayout; label: string; desc: string; kicker?: string; sub?: string; sample: string }[] = [
  { layout: 'hook_card', label: 'Hook Name Card', desc: 'প্রথম ১০ সেকেন্ডের হুক কার্ড', kicker: 'এক সাধারণ তরুণ', sample: 'অসাধারণ যাত্রা' },
  { layout: 'reveal', label: 'Big Title Reveal', desc: 'বড় হেডলাইন ও প্রশ্ন', kicker: 'অধ্যায় ১', sample: 'কীভাবে সম্ভব হলো?' },
  { layout: 'year_milestone', label: 'Year Milestone', desc: 'বড় সাল হাইলাইট', kicker: 'ইতিহাসের মোড়', sub: 'স্মরণীয় বছর', sample: '১৯৯৫' },
  { layout: 'quote_card', label: 'Quote / Moral', desc: 'প্রভাবশালী উক্তি', kicker: 'মূল কথা', sample: 'স্বপ্ন দেখলে তা পূরণ হবেই' },
  { layout: 'stat_counter', label: 'Stat / Counter', desc: 'সংখ্যা ও পরিসংখ্যান', kicker: 'মোট সাফল্য', sub: 'মাত্র ৩০ দিনে', sample: '500K+' },
  { layout: 'marquee_title', label: 'Marquee Frame', desc: 'সোনালী বর্ডার টাইটেল', sub: 'স্পেশাল ফিচার', sample: 'মহানায়ক' },
  { layout: 'poll_ab', label: 'Audience Poll (A/B)', desc: 'দর্শকের মতামত প্রশ্ন', sample: 'আপনার মতে কোনটি সেরা?' },
  { layout: 'flow_arrow', label: 'Flow (From → To)', desc: 'রূপান্তর সিন', kicker: 'সাধারণ শুরু', sub: 'একটি সিদ্ধান্তে পরিবর্তন', sample: 'বড় সাফল্য' },
  { layout: 'cta_end', label: 'Ending CTA', desc: 'লাইক ও সাবস্ক্রাইব', sub: 'সাবস্ক্রাইব করুন', sample: 'গল্পটি ভালো লাগলে' }
];

function formatSrtTime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportProjectToSrt(project: Project): string {
  const captions = project.clips
    .filter((c) => c.trackId === 't_caption' && c.text?.trim())
    .sort((a, b) => a.startSec - b.startSec);
  return captions
    .map((c, idx) => `${idx + 1}\n${formatSrtTime(c.startSec)} --> ${formatSrtTime(c.startSec + c.durationSec)}\n${c.text?.trim()}\n`)
    .join('\n');
}
