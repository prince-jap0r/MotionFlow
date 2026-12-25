import type { SupportedFormatSpec } from '../core/InputTypes';

export const SUPPORTED_FORMATS: SupportedFormatSpec[] = [
  // Video
  { ext: '.mp4', mime: 'video/mp4', category: 'video', support: 'full', description: 'MP4 Video (H.264/AAC recommended)' },
  { ext: '.mov', mime: 'video/quicktime', category: 'video', support: 'full', description: 'QuickTime MOV Video' },
  { ext: '.webm', mime: 'video/webm', category: 'video', support: 'full', description: 'WebM Video (VP8/VP9)' },
  { ext: '.m4v', mime: 'video/x-m4v', category: 'video', support: 'full', description: 'M4V Video' },
  { ext: '.mkv', mime: 'video/x-matroska', category: 'video', support: 'limited', description: 'MKV Video (playback depends on codec; export converts via FFmpeg)', suggestedAlternative: 'MP4 (H.264)' },
  { ext: '.avi', mime: 'video/x-msvideo', category: 'video', support: 'limited', description: 'AVI Video (legacy container)', suggestedAlternative: 'MP4 (H.264)' },

  // Audio
  { ext: '.mp3', mime: 'audio/mpeg', category: 'audio', support: 'full', description: 'MP3 Audio' },
  { ext: '.wav', mime: 'audio/wav', category: 'audio', support: 'full', description: 'WAV PCM Audio' },
  { ext: '.m4a', mime: 'audio/mp4', category: 'audio', support: 'full', description: 'M4A / AAC Audio' },
  { ext: '.aac', mime: 'audio/aac', category: 'audio', support: 'full', description: 'AAC Audio' },
  { ext: '.ogg', mime: 'audio/ogg', category: 'audio', support: 'full', description: 'OGG Vorbis/Opus Audio' },
  { ext: '.flac', mime: 'audio/flac', category: 'audio', support: 'limited', description: 'FLAC Lossless Audio (browser support varies)', suggestedAlternative: 'WAV or M4A' },

  // Images
  { ext: '.png', mime: 'image/png', category: 'image', support: 'full', description: 'PNG Image (supports transparency)' },
  { ext: '.jpg', mime: 'image/jpeg', category: 'image', support: 'full', description: 'JPEG Image' },
  { ext: '.jpeg', mime: 'image/jpeg', category: 'image', support: 'full', description: 'JPEG Image' },
  { ext: '.webp', mime: 'image/webp', category: 'image', support: 'full', description: 'WebP Image' },
  { ext: '.gif', mime: 'image/gif', category: 'image', support: 'full', description: 'GIF Image (static first frame in canvas)' },
  { ext: '.svg', mime: 'image/svg+xml', category: 'image', support: 'limited', description: 'SVG Vector Image (sanitized rendering only)', suggestedAlternative: 'PNG' },

  // Subtitles
  { ext: '.srt', mime: 'application/x-subrip', category: 'subtitle', support: 'full', description: 'SubRip Subtitle (.srt)' },
  { ext: '.vtt', mime: 'text/vtt', category: 'subtitle', support: 'full', description: 'WebVTT Subtitle (.vtt)' },
  { ext: '.ass', mime: 'text/x-ssa', category: 'subtitle', support: 'full', description: 'Advanced SubStation Alpha (.ass)' },
  { ext: '.ssa', mime: 'text/x-ssa', category: 'subtitle', support: 'full', description: 'SubStation Alpha (.ssa)' },

  // Documents & Scripts
  { ext: '.txt', mime: 'text/plain', category: 'document', support: 'full', description: 'Plain Text / Script (UTF-8 / Bengali)' },
  { ext: '.md', mime: 'text/markdown', category: 'document', support: 'full', description: 'Markdown Script / Notes' },
  { ext: '.pdf', mime: 'application/pdf', category: 'document', support: 'unsupported', description: 'PDF Document (no native PDF text extractor bundled)', suggestedAlternative: 'TXT or MD' },
  { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', category: 'document', support: 'unsupported', description: 'Word DOCX (no native DOCX parser bundled)', suggestedAlternative: 'TXT or MD' },
  { ext: '.rtf', mime: 'application/rtf', category: 'document', support: 'unsupported', description: 'Rich Text Format (no native RTF parser bundled)', suggestedAlternative: 'TXT' },

  // Data & Project
  { ext: '.mfs.json', mime: 'application/json', category: 'project', support: 'full', description: 'MotionFlow Studio Project File' },
  { ext: '.json', mime: 'application/json', category: 'data', support: 'full', description: 'JSON Data / Scene Bundle / Project' },
  { ext: '.csv', mime: 'text/csv', category: 'data', support: 'limited', description: 'CSV Tabular Data (text preview/parse only)', suggestedAlternative: 'JSON' },
  { ext: '.xml', mime: 'application/xml', category: 'data', support: 'unsupported', description: 'XML Data', suggestedAlternative: 'JSON' },

  // Archives
  { ext: '.zip', mime: 'application/zip', category: 'archive', support: 'full', description: 'ZIP Asset Bundle (safe extraction)' },
  { ext: '.7z', mime: 'application/x-7z-compressed', category: 'archive', support: 'unsupported', description: '7-Zip Archive (not natively supported)', suggestedAlternative: 'ZIP' },
  { ext: '.tar', mime: 'application/x-tar', category: 'archive', support: 'unsupported', description: 'TAR Archive (not natively supported)', suggestedAlternative: 'ZIP' },
  { ext: '.gz', mime: 'application/gzip', category: 'archive', support: 'unsupported', description: 'GZIP Archive (not natively supported)', suggestedAlternative: 'ZIP' },

  // Fonts
  { ext: '.ttf', mime: 'font/ttf', category: 'font', support: 'full', description: 'TrueType Font' },
  { ext: '.otf', mime: 'font/otf', category: 'font', support: 'full', description: 'OpenType Font' },
  { ext: '.woff', mime: 'font/woff', category: 'font', support: 'full', description: 'WOFF Web Font' },
  { ext: '.woff2', mime: 'font/woff2', category: 'font', support: 'full', description: 'WOFF2 Web Font' }
];

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.mjs', '.cjs', '.sh', '.msi', '.dll', '.scr', '.com', '.hta'
]);

export function getExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.mfs.json')) return '.mfs.json';
  const idx = lower.lastIndexOf('.');
  return idx >= 0 ? lower.slice(idx) : '';
}

export function isSuspiciousFilename(filename: string): boolean {
  const ext = getExtension(filename);
  if (BLOCKED_EXTENSIONS.has(ext)) return true;
  // Detect double-extension tricks like video.exe.mp4 or script.ps1.txt
  const parts = filename.toLowerCase().split('.');
  if (parts.length >= 3) {
    for (let i = 1; i < parts.length - 1; i++) {
      if (BLOCKED_EXTENSIONS.has(`.${parts[i]}`)) return true;
    }
  }
  return false;
}

export function lookupFormatByExtension(filename: string): SupportedFormatSpec | null {
  const ext = getExtension(filename);
  return SUPPORTED_FORMATS.find((f) => f.ext === ext) || null;
}

export function detectMimeFromMagicBytes(bytes: Uint8Array | number[]): string | null {
  if (!bytes || bytes.length < 4) return null;
  const b = (i: number) => bytes[i] ?? 0;
  // PNG
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return 'image/png';
  // JPEG
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  // GIF
  if (b(0) === 0x47 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x38) return 'image/gif';
  // WebP / WAV (RIFF....WEBP / RIFF....WAVE)
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && bytes.length >= 12) {
    const tag = String.fromCharCode(b(8), b(9), b(10), b(11));
    if (tag === 'WEBP') return 'image/webp';
    if (tag === 'WAVE') return 'audio/wav';
    if (tag === 'AVI ') return 'video/x-msvideo';
  }
  // MP4 / MOV / M4A (....ftyp)
  if (bytes.length >= 8 && b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70) {
    return 'video/mp4';
  }
  // WebM / MKV (EBML)
  if (b(0) === 0x1a && b(1) === 0x45 && b(2) === 0xdf && b(3) === 0xa3) return 'video/webm';
  // ZIP
  if (b(0) === 0x50 && b(1) === 0x4b && (b(2) === 0x03 || b(2) === 0x05)) return 'application/zip';
  // PDF
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return 'application/pdf';
  // MP3 (ID3 or MPEG sync)
  if ((b(0) === 0x49 && b(1) === 0x44 && b(2) === 0x33) || (b(0) === 0xff && (b(1) & 0xe0) === 0xe0)) return 'audio/mpeg';
  // OGG
  if (b(0) === 0x4f && b(1) === 0x67 && b(2) === 0x67 && b(3) === 0x53) return 'audio/ogg';
  // FLAC
  if (b(0) === 0x66 && b(1) === 0x4c && b(2) === 0x61 && b(3) === 0x43) return 'audio/flac';
  // WOFF / WOFF2
  if (b(0) === 0x77 && b(1) === 0x4f && b(2) === 0x46 && b(3) === 0x46) return 'font/woff';
  if (b(0) === 0x77 && b(1) === 0x4f && b(2) === 0x46 && b(3) === 0x32) return 'font/woff2';
  // OTF / TTF
  if (b(0) === 0x4f && b(1) === 0x54 && b(2) === 0x54 && b(3) === 0x4f) return 'font/otf';
  if (b(0) === 0x00 && b(1) === 0x01 && b(2) === 0x00 && b(3) === 0x00) return 'font/ttf';
  // Windows PE executable (MZ) — flag disguised executables!
  if (b(0) === 0x4d && b(1) === 0x5a) return 'application/x-dosexec';
  return null;
}
