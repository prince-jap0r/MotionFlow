import type { InputCategory } from '../core/InputTypes';
import { lookupFormatByExtension } from '../services/MimeDetector';

export interface UrlValidationResult {
  valid: boolean;
  normalized?: string;
  protocol?: string;
  hostname?: string;
  category: InputCategory;
  error?: string;
}

export function validateInputUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, category: 'url', error: 'URL cannot be empty.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, category: 'url', error: 'Invalid URL syntax. Include https:// or http://.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      protocol: parsed.protocol,
      category: 'url',
      error: `Blocked protocol (${parsed.protocol}). Only http:// and https:// URLs are allowed.`
    };
  }
  const pathname = parsed.pathname || '';
  const fileName = pathname.split('/').pop() || '';
  const spec = fileName ? lookupFormatByExtension(fileName) : null;
  return {
    valid: true,
    normalized: parsed.toString(),
    protocol: parsed.protocol,
    hostname: parsed.hostname,
    category: spec ? spec.category : 'url'
  };
}
