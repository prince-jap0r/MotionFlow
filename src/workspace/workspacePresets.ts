import type { WorkspacePreset } from './workspaceSchema';

export const DEFAULT_WORKSPACES: WorkspacePreset[] = [
  {
    id: 'editing',
    name: 'Editing',
    description: 'Balanced Media, Preview, Inspector, and Timeline layout',
    builtIn: true,
    hiddenPanels: [],
    root: {
      type: 'split',
      id: 'root_edit',
      direction: 'column',
      sizes: [64, 36],
      children: [
        {
          type: 'split',
          id: 'top_edit',
          direction: 'row',
          sizes: [24, 52, 24],
          children: [
            { type: 'group', id: 'g_media', panelIds: ['media'], activePanelId: 'media' },
            { type: 'group', id: 'g_preview', panelIds: ['preview'], activePanelId: 'preview' },
            { type: 'group', id: 'g_inspector', panelIds: ['inspector'], activePanelId: 'inspector' }
          ]
        },
        { type: 'group', id: 'g_timeline', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  },
  {
    id: 'vertical_shorts',
    name: 'Vertical Shorts',
    description: 'Optimized for 9:16 Reels, Shorts, and TikTok editing',
    builtIn: true,
    hiddenPanels: [],
    root: {
      type: 'split',
      id: 'root_vert',
      direction: 'column',
      sizes: [68, 32],
      children: [
        {
          type: 'split',
          id: 'top_vert',
          direction: 'row',
          sizes: [28, 42, 30],
          children: [
            { type: 'group', id: 'g_v_media', panelIds: ['media'], activePanelId: 'media' },
            { type: 'group', id: 'g_v_preview', panelIds: ['preview'], activePanelId: 'preview' },
            { type: 'group', id: 'g_v_insp', panelIds: ['inspector'], activePanelId: 'inspector' }
          ]
        },
        { type: 'group', id: 'g_v_tl', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  },
  {
    id: 'audio',
    name: 'Audio',
    description: 'Expanded timeline height for waveform and voiceover editing',
    builtIn: true,
    hiddenPanels: [],
    root: {
      type: 'split',
      id: 'root_aud',
      direction: 'column',
      sizes: [48, 52],
      children: [
        {
          type: 'split',
          id: 'top_aud',
          direction: 'row',
          sizes: [26, 48, 26],
          children: [
            { type: 'group', id: 'g_a_media', panelIds: ['media'], activePanelId: 'media' },
            { type: 'group', id: 'g_a_preview', panelIds: ['preview'], activePanelId: 'preview' },
            { type: 'group', id: 'g_a_insp', panelIds: ['inspector'], activePanelId: 'inspector' }
          ]
        },
        { type: 'group', id: 'g_a_tl', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  },
  {
    id: 'media',
    name: 'Media',
    description: 'Large Media Library browser alongside Preview & Inspector tabs',
    builtIn: true,
    hiddenPanels: [],
    root: {
      type: 'split',
      id: 'root_med',
      direction: 'column',
      sizes: [68, 32],
      children: [
        {
          type: 'split',
          id: 'top_med',
          direction: 'row',
          sizes: [46, 54],
          children: [
            { type: 'group', id: 'g_m_media', panelIds: ['media'], activePanelId: 'media' },
            { type: 'group', id: 'g_m_tabs', panelIds: ['preview', 'inspector'], activePanelId: 'preview' }
          ]
        },
        { type: 'group', id: 'g_m_tl', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  },
  {
    id: 'color',
    name: 'Color & Preview',
    description: 'Large Preview Monitor with focused Inspector controls',
    builtIn: true,
    hiddenPanels: ['media'],
    root: {
      type: 'split',
      id: 'root_col',
      direction: 'column',
      sizes: [72, 28],
      children: [
        {
          type: 'split',
          id: 'top_col',
          direction: 'row',
          sizes: [68, 32],
          children: [
            { type: 'group', id: 'g_c_preview', panelIds: ['preview'], activePanelId: 'preview' },
            { type: 'group', id: 'g_c_insp', panelIds: ['inspector'], activePanelId: 'inspector' }
          ]
        },
        { type: 'group', id: 'g_c_tl', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  },
  {
    id: 'minimal',
    name: 'Minimal',
    description: 'Distraction-free Preview Monitor and Timeline only',
    builtIn: true,
    hiddenPanels: ['media', 'inspector'],
    root: {
      type: 'split',
      id: 'root_min',
      direction: 'column',
      sizes: [68, 32],
      children: [
        { type: 'group', id: 'g_min_prev', panelIds: ['preview'], activePanelId: 'preview' },
        { type: 'group', id: 'g_min_tl', panelIds: ['timeline'], activePanelId: 'timeline' }
      ]
    }
  }
];

export function cloneLayout<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}
