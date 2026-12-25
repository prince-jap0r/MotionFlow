export type InputCategory =
  | 'video'
  | 'audio'
  | 'image'
  | 'document'
  | 'subtitle'
  | 'data'
  | 'archive'
  | 'font'
  | 'project'
  | 'url'
  | 'text'
  | 'unknown';

export type InputSourceType = 'file' | 'folder' | 'drop' | 'clipboard' | 'url' | 'text';

export type InputDestination =
  | 'media_library'
  | 'timeline'
  | 'script'
  | 'subtitle'
  | 'fonts'
  | 'project'
  | 'ai_studio'
  | 'archive_import'
  | 'none';

export type SupportLevel = 'full' | 'limited' | 'unsupported';

export interface SupportedFormatSpec {
  ext: string;
  mime: string;
  category: InputCategory;
  support: SupportLevel;
  description: string;
  suggestedAlternative?: string;
}

export interface DetectedFileInfo {
  name: string;
  path?: string;
  src?: string;
  ext: string;
  mime: string;
  sizeBytes?: number;
  category: InputCategory;
  support: SupportLevel;
  signatureMatched?: boolean;
  suspicious?: boolean;
  warning?: string;
  error?: string;
  suggestedAlternative?: string;
}

export interface RouteDecision {
  destination: InputDestination;
  adapter:
    | 'video'
    | 'audio'
    | 'image'
    | 'subtitle'
    | 'document'
    | 'data'
    | 'archive'
    | 'font'
    | 'project'
    | 'url'
    | 'text'
    | 'unsupported';
  requiresConfirmation: boolean;
  reason: string;
}

export type InputTaskStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface InputQueueTask {
  id: string;
  name: string;
  source: InputSourceType;
  category: InputCategory;
  destination: InputDestination;
  sizeBytes?: number;
  status: InputTaskStatus;
  progress: number; // 0..1
  error?: string;
  warning?: string;
  createdAt: string;
  completedAt?: string;
}

export interface ImportHistoryEntry {
  id: string;
  name: string;
  source: InputSourceType;
  location: string;
  category: InputCategory;
  destination: InputDestination;
  status: 'completed' | 'failed' | 'skipped' | 'cancelled';
  reason?: string;
  timestamp: string;
}
