import { z } from 'zod';

export const LAYOUT_VERSION = 1;

export const PanelIdSchema = z.enum(['media', 'preview', 'inspector', 'timeline']);
export type PanelId = z.infer<typeof PanelIdSchema>;

export const ThemeIdSchema = z.enum(['pro-dark', 'neutral-dark', 'light']);
export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const DensityIdSchema = z.enum(['compact', 'comfortable']);
export type DensityId = z.infer<typeof DensityIdSchema>;

export const PanelGroupNodeSchema = z.object({
  type: z.literal('group'),
  id: z.string(),
  panelIds: z.array(PanelIdSchema).min(1),
  activePanelId: PanelIdSchema
});
export type PanelGroupNode = z.infer<typeof PanelGroupNodeSchema>;

export type LayoutNode =
  | PanelGroupNode
  | {
      type: 'split';
      id: string;
      direction: 'row' | 'column';
      sizes: number[];
      children: LayoutNode[];
    };

export const LayoutNodeSchema: z.ZodType<LayoutNode> = z.lazy(() =>
  z.union([
    PanelGroupNodeSchema,
    z.object({
      type: z.literal('split'),
      id: z.string(),
      direction: z.enum(['row', 'column']),
      sizes: z.array(z.number().positive()).min(1),
      children: z.array(LayoutNodeSchema).min(1)
    })
  ])
);

export const WorkspacePresetSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(60),
  description: z.string().default(''),
  builtIn: z.boolean().default(false),
  root: LayoutNodeSchema,
  hiddenPanels: z.array(PanelIdSchema).default([])
});
export type WorkspacePreset = z.infer<typeof WorkspacePresetSchema>;

export const AppearancePrefsSchema = z.object({
  theme: ThemeIdSchema.default('pro-dark'),
  density: DensityIdSchema.default('compact'),
  accentColor: z.string().default('#f59e0b'),
  uiScale: z.number().min(0.85).max(1.2).default(1)
});
export type AppearancePrefs = z.infer<typeof AppearancePrefsSchema>;

export const WorkspaceStateFileSchema = z.object({
  version: z.number().default(LAYOUT_VERSION),
  activeWorkspaceId: z.string(),
  customWorkspaces: z.array(WorkspacePresetSchema).default([]),
  overrideRoots: z.record(z.string(), LayoutNodeSchema).default({}),
  overrideHidden: z.record(z.string(), z.array(PanelIdSchema)).default({}),
  appearance: AppearancePrefsSchema.default({
    theme: 'pro-dark',
    density: 'compact',
    accentColor: '#f59e0b',
    uiScale: 1
  })
});
export type WorkspaceStateFile = z.infer<typeof WorkspaceStateFileSchema>;

export const PANEL_REGISTRY: Record<PanelId, { id: PanelId; title: string; shortTitle: string; minW: number; minH: number }> = {
  media: { id: 'media', title: 'Media & Tools', shortTitle: 'Media', minW: 200, minH: 140 },
  preview: { id: 'preview', title: 'Preview Monitor', shortTitle: 'Preview', minW: 260, minH: 180 },
  inspector: { id: 'inspector', title: 'Properties & Inspector', shortTitle: 'Inspector', minW: 200, minH: 140 },
  timeline: { id: 'timeline', title: 'Timeline', shortTitle: 'Timeline', minW: 320, minH: 140 }
};
