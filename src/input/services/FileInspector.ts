import type { DetectedFileInfo } from '../core/InputTypes';
import {
  detectMimeFromMagicBytes,
  getExtension,
  isSuspiciousFilename,
  lookupFormatByExtension
} from './MimeDetector';

export function isSafePath(filePath: string): boolean {
  if (!filePath || filePath.includes('\0')) return false;
  const normalized = filePath.replace(/\\/g, '/');
  if (/(^|\/)\.\.(\/|$)/.test(normalized)) return false;
  return true;
}

export function inspectFileInfo(input: {
  name: string;
  path?: string;
  src?: string;
  sizeBytes?: number;
  mimeHint?: string;
  magicBytes?: Uint8Array | number[];
}): DetectedFileInfo {
  const ext = getExtension(input.name);
  const spec = lookupFormatByExtension(input.name);
  const suspicious = isSuspiciousFilename(input.name);
  const magicMime = input.magicBytes ? detectMimeFromMagicBytes(input.magicBytes) : null;

  if (input.path && !isSafePath(input.path)) {
    return {
      name: input.name,
      path: input.path,
      src: input.src,
      ext,
      mime: input.mimeHint || 'application/octet-stream',
      sizeBytes: input.sizeBytes,
      category: 'unknown',
      support: 'unsupported',
      suspicious: true,
      error: 'Unsafe file path rejected (path traversal or null byte detected).'
    };
  }

  if (magicMime === 'application/x-dosexec' || suspicious) {
    return {
      name: input.name,
      path: input.path,
      src: input.src,
      ext,
      mime: magicMime || input.mimeHint || 'application/octet-stream',
      sizeBytes: input.sizeBytes,
      category: 'unknown',
      support: 'unsupported',
      suspicious: true,
      error: 'Executable or suspicious file blocked for security.'
    };
  }

  if (!spec) {
    return {
      name: input.name,
      path: input.path,
      src: input.src,
      ext,
      mime: magicMime || input.mimeHint || 'application/octet-stream',
      sizeBytes: input.sizeBytes,
      category: 'unknown',
      support: 'unsupported',
      error: `Unsupported file format (${ext || 'no extension'}).`,
      suggestedAlternative: 'MP4, MP3/WAV, PNG/JPG, SRT/VTT/ASS, JSON, TXT, ZIP, TTF/OTF'
    };
  }

  let warning: string | undefined;
  let signatureMatched: boolean | undefined;
  if (magicMime) {
    const extTop = spec.mime.split('/')[0];
    const magicTop = magicMime.split('/')[0];
    signatureMatched = spec.mime === magicMime || (extTop === magicTop && extTop !== 'application');
    if (!signatureMatched) {
      warning = `File extension (${ext}) does not match detected content (${magicMime}).`;
    }
  }

  if (spec.support === 'limited') {
    warning = warning ? `${warning} ${spec.description}` : spec.description;
  }

  return {
    name: input.name,
    path: input.path,
    src: input.src,
    ext,
    mime: magicMime || input.mimeHint || spec.mime,
    sizeBytes: input.sizeBytes,
    category: spec.category,
    support: spec.support,
    signatureMatched,
    warning,
    error: spec.support === 'unsupported' ? `${spec.description}` : undefined,
    suggestedAlternative: spec.suggestedAlternative
  };
}
