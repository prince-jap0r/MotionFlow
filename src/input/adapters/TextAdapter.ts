import { validateInputUrl } from './UrlAdapter';

export type ClassifiedTextKind =
  | 'url'
  | 'srt'
  | 'vtt'
  | 'ass'
  | 'project_json'
  | 'scene_json'
  | 'json'
  | 'script';

export interface TextClassification {
  kind: ClassifiedTextKind;
  chars: number;
  words: number;
  lines: number;
  hasBengali: boolean;
  valid: boolean;
  error?: string;
}

export function classifyTextInput(raw: string): TextClassification {
  const trimmed = raw.trim();
  const lines = trimmed ? trimmed.split(/\r?\n/).length : 0;
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const hasBengali = /[\u0980-\u09FF]/.test(trimmed);

  if (!trimmed) {
    return { kind: 'script', chars: 0, words: 0, lines: 0, hasBengali: false, valid: false, error: 'Text is empty.' };
  }

  // Single-line URL
  if (!trimmed.includes('\n') && /^https?:\/\/\S+$/i.test(trimmed)) {
    const check = validateInputUrl(trimmed);
    return { kind: 'url', chars: trimmed.length, words: 1, lines: 1, hasBengali: false, valid: check.valid, error: check.error };
  }

  // Subtitle formats
  if (trimmed.startsWith('WEBVTT')) {
    return { kind: 'vtt', chars: trimmed.length, words, lines, hasBengali, valid: true };
  }
  if (trimmed.includes('[Script Info]') || trimmed.includes('Dialogue:')) {
    return { kind: 'ass', chars: trimmed.length, words, lines, hasBengali, valid: true };
  }
  if (/\d+:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d+:\d{2}:\d{2}[,.]\d{1,3}/.test(trimmed)) {
    return { kind: 'srt', chars: trimmed.length, words, lines, hasBengali, valid: true };
  }

  // JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if ('tracks' in parsed && 'clips' in parsed) {
          return { kind: 'project_json', chars: trimmed.length, words, lines, hasBengali, valid: true };
        }
        if ('scenes' in parsed && Array.isArray((parsed as any).scenes)) {
          return { kind: 'scene_json', chars: trimmed.length, words, lines, hasBengali, valid: true };
        }
      }
      return { kind: 'json', chars: trimmed.length, words, lines, hasBengali, valid: true };
    } catch (e: any) {
      return {
        kind: 'json',
        chars: trimmed.length,
        words,
        lines,
        hasBengali,
        valid: false,
        error: `Malformed JSON: ${String(e?.message || 'parse error')}`
      };
    }
  }

  return { kind: 'script', chars: trimmed.length, words, lines, hasBengali, valid: true };
}
