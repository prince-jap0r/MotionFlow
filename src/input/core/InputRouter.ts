import type { DetectedFileInfo, InputDestination, RouteDecision } from './InputTypes';

export function routeInput(info: DetectedFileInfo, context: InputDestination = 'auto'): RouteDecision {
  if (info.support === 'unsupported' || info.suspicious) {
    return {
      destination: 'none',
      adapter: 'unsupported',
      requiresConfirmation: false,
      reason: info.error || `Unsupported format: ${info.ext || info.name}`
    };
  }

  switch (info.category) {
    case 'project':
      return {
        destination: 'project',
        adapter: 'project',
        requiresConfirmation: true,
        reason: 'Opening a project file will replace the current project. Confirmation required.'
      };
    case 'video':
      return {
        destination: context === 'timeline' ? 'timeline' : 'media_library',
        adapter: 'video',
        requiresConfirmation: false,
        reason: context === 'timeline' ? 'Drop onto video timeline track.' : 'Add video asset to Media Library.'
      };
    case 'audio':
      return {
        destination: context === 'timeline' ? 'timeline' : 'media_library',
        adapter: 'audio',
        requiresConfirmation: false,
        reason: context === 'timeline' ? 'Drop onto audio timeline track.' : 'Add audio asset to Media Library.'
      };
    case 'image':
      return {
        destination: context === 'timeline' ? 'timeline' : 'media_library',
        adapter: 'image',
        requiresConfirmation: false,
        reason: context === 'timeline' ? 'Drop image onto timeline.' : 'Add image asset to Media Library.'
      };
    case 'subtitle':
      return {
        destination: 'subtitle',
        adapter: 'subtitle',
        requiresConfirmation: true,
        reason: 'Importing subtitles will replace existing caption cues on the caption track.'
      };
    case 'font':
      return {
        destination: 'fonts',
        adapter: 'font',
        requiresConfirmation: false,
        reason: 'Install custom font for offline Bengali/English rendering.'
      };
    case 'archive':
      return {
        destination: 'archive_import',
        adapter: 'archive',
        requiresConfirmation: true,
        reason: 'Extract ZIP bundle safely and inspect assets before timeline import.'
      };
    case 'document':
      return {
        destination: 'script',
        adapter: 'document',
        requiresConfirmation: false,
        reason: 'Load text/markdown content into Script editor.'
      };
    case 'data':
      return {
        destination: context === 'project' ? 'project' : 'ai_studio',
        adapter: 'data',
        requiresConfirmation: true,
        reason: 'JSON/CSV data can contain a project, scene bundle, or skill plan — confirm target before applying.'
      };
    case 'url':
      return {
        destination: 'media_library',
        adapter: 'url',
        requiresConfirmation: true,
        reason: 'Check URL availability and confirm before downloading.'
      };
    default:
      return {
        destination: 'none',
        adapter: 'unsupported',
        requiresConfirmation: false,
        reason: 'Could not determine a safe destination for this input.'
      };
  }
}
