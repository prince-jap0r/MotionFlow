import { create } from 'zustand';
import { loadWorkspaceStateSafe, saveWorkspaceStateSafe } from './workspaceMigration';
import { cloneLayout, DEFAULT_WORKSPACES } from './workspacePresets';
import {
  AppearancePrefs,
  DensityId,
  LayoutNode,
  PanelId,
  ThemeId,
  WorkspacePreset,
  WorkspaceStateFile
} from './workspaceSchema';

export type DockZone = 'center' | 'left' | 'right' | 'top' | 'bottom';

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function removePanelFromTree(node: LayoutNode, panelId: PanelId): LayoutNode | null {
  if (node.type === 'group') {
    const remaining = node.panelIds.filter((id) => id !== panelId);
    if (remaining.length === 0) return null;
    const activePanelId = remaining.includes(node.activePanelId) ? node.activePanelId : remaining[0];
    return { ...node, panelIds: remaining, activePanelId };
  }
  const nextChildren: LayoutNode[] = [];
  const nextSizes: number[] = [];
  node.children.forEach((child, i) => {
    const cleaned = removePanelFromTree(child, panelId);
    if (cleaned) {
      nextChildren.push(cleaned);
      nextSizes.push(node.sizes[i] ?? 50);
    }
  });
  if (nextChildren.length === 0) return null;
  if (nextChildren.length === 1) return nextChildren[0];
  const sum = nextSizes.reduce((a, b) => a + b, 0) || 1;
  return {
    ...node,
    children: nextChildren,
    sizes: nextSizes.map((s) => Number(((s / sum) * 100).toFixed(2)))
  };
}

function updateSplitSizesInTree(node: LayoutNode, splitId: string, sizes: number[]): LayoutNode {
  if (node.type === 'group') return node;
  if (node.id === splitId) return { ...node, sizes };
  return { ...node, children: node.children.map((c) => updateSplitSizesInTree(c, splitId, sizes)) };
}

function setActiveTabInTree(node: LayoutNode, groupId: string, panelId: PanelId): LayoutNode {
  if (node.type === 'group') {
    return node.id === groupId && node.panelIds.includes(panelId) ? { ...node, activePanelId: panelId } : node;
  }
  return { ...node, children: node.children.map((c) => setActiveTabInTree(c, groupId, panelId)) };
}

function insertPanelRelative(node: LayoutNode, targetGroupId: string, panelId: PanelId, zone: DockZone): LayoutNode {
  if (node.type === 'group') {
    if (node.id !== targetGroupId) return node;
    if (zone === 'center') {
      if (node.panelIds.includes(panelId)) return { ...node, activePanelId: panelId };
      return { ...node, panelIds: [...node.panelIds, panelId], activePanelId: panelId };
    }
    const newGroup: LayoutNode = { type: 'group', id: uid('grp'), panelIds: [panelId], activePanelId: panelId };
    const direction: 'row' | 'column' = zone === 'left' || zone === 'right' ? 'row' : 'column';
    const first = zone === 'left' || zone === 'top';
    return {
      type: 'split',
      id: uid('spl'),
      direction,
      sizes: first ? [32, 68] : [68, 32],
      children: first ? [newGroup, node] : [node, newGroup]
    };
  }
  return { ...node, children: node.children.map((c) => insertPanelRelative(c, targetGroupId, panelId, zone)) };
}

function appendPanelToFirstGroup(node: LayoutNode, panelId: PanelId): LayoutNode {
  if (node.type === 'group') {
    if (node.panelIds.includes(panelId)) return { ...node, activePanelId: panelId };
    return { ...node, panelIds: [...node.panelIds, panelId], activePanelId: panelId };
  }
  const [first, ...rest] = node.children;
  return { ...node, children: [appendPanelToFirstGroup(first, panelId), ...rest] };
}

interface WorkspaceStoreState {
  file: WorkspaceStateFile;
  maximizedPanelId: PanelId | null;
  allWorkspaces: () => WorkspacePreset[];
  getActiveRoot: () => LayoutNode;
  getHiddenPanels: () => PanelId[];

  switchWorkspace: (id: string) => void;
  saveWorkspaceAs: (name: string) => void;
  renameWorkspace: (id: string, name: string) => void;
  duplicateWorkspace: (id: string) => void;
  deleteWorkspace: (id: string) => void;
  resetCurrentWorkspace: () => void;

  setSplitSizes: (splitId: string, sizes: number[]) => void;
  setActiveTab: (groupId: string, panelId: PanelId) => void;
  dockPanel: (panelId: PanelId, targetGroupId: string, zone: DockZone) => void;
  togglePanelVisibility: (panelId: PanelId) => void;
  setMaximizedPanel: (panelId: PanelId | null) => void;

  setAppearance: (patch: Partial<AppearancePrefs>) => void;
  setTheme: (theme: ThemeId) => void;
  setDensity: (density: DensityId) => void;
}

const initial = loadWorkspaceStateSafe();

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => {
  const persist = (nextFile: WorkspaceStateFile) => {
    saveWorkspaceStateSafe(nextFile);
    set({ file: nextFile });
  };

  const getBasePreset = (id: string) => {
    const all = [...DEFAULT_WORKSPACES, ...get().file.customWorkspaces];
    return all.find((w) => w.id === id) || DEFAULT_WORKSPACES[0];
  };

  return {
    file: initial,
    maximizedPanelId: null,

    allWorkspaces: () => [...DEFAULT_WORKSPACES, ...get().file.customWorkspaces],

    getActiveRoot: () => {
      const f = get().file;
      const preset = getBasePreset(f.activeWorkspaceId);
      return f.overrideRoots[preset.id] || preset.root;
    },

    getHiddenPanels: () => {
      const f = get().file;
      const preset = getBasePreset(f.activeWorkspaceId);
      return f.overrideHidden[preset.id] || preset.hiddenPanels;
    },

    switchWorkspace: (id) => {
      set({ maximizedPanelId: null });
      persist({ ...get().file, activeWorkspaceId: id });
    },

    saveWorkspaceAs: (name) => {
      const clean = name.trim().slice(0, 60);
      if (!clean) return;
      const id = uid('ws');
      const preset: WorkspacePreset = {
        id,
        name: clean,
        description: 'Custom saved workspace',
        builtIn: false,
        root: cloneLayout(get().getActiveRoot()),
        hiddenPanels: [...get().getHiddenPanels()]
      };
      persist({
        ...get().file,
        activeWorkspaceId: id,
        customWorkspaces: [...get().file.customWorkspaces, preset]
      });
    },

    renameWorkspace: (id, name) => {
      const clean = name.trim().slice(0, 60);
      if (!clean) return;
      persist({
        ...get().file,
        customWorkspaces: get().file.customWorkspaces.map((w) => (w.id === id ? { ...w, name: clean } : w))
      });
    },

    duplicateWorkspace: (id) => {
      const src = getBasePreset(id);
      const newId = uid('ws');
      const copy: WorkspacePreset = {
        id: newId,
        name: `${src.name} Copy`,
        description: src.description,
        builtIn: false,
        root: cloneLayout(get().file.overrideRoots[src.id] || src.root),
        hiddenPanels: [...(get().file.overrideHidden[src.id] || src.hiddenPanels)]
      };
      persist({
        ...get().file,
        activeWorkspaceId: newId,
        customWorkspaces: [...get().file.customWorkspaces, copy]
      });
    },

    deleteWorkspace: (id) => {
      const f = get().file;
      const nextCustom = f.customWorkspaces.filter((w) => w.id !== id);
      const nextActive = f.activeWorkspaceId === id ? DEFAULT_WORKSPACES[0].id : f.activeWorkspaceId;
      persist({ ...f, activeWorkspaceId: nextActive, customWorkspaces: nextCustom });
    },

    resetCurrentWorkspace: () => {
      const f = get().file;
      const nextRoots = { ...f.overrideRoots };
      const nextHidden = { ...f.overrideHidden };
      delete nextRoots[f.activeWorkspaceId];
      delete nextHidden[f.activeWorkspaceId];
      set({ maximizedPanelId: null });
      persist({ ...f, overrideRoots: nextRoots, overrideHidden: nextHidden });
    },

    setSplitSizes: (splitId, sizes) => {
      const f = get().file;
      const nextRoot = updateSplitSizesInTree(cloneLayout(get().getActiveRoot()), splitId, sizes);
      persist({ ...f, overrideRoots: { ...f.overrideRoots, [f.activeWorkspaceId]: nextRoot } });
    },

    setActiveTab: (groupId, panelId) => {
      const f = get().file;
      const nextRoot = setActiveTabInTree(cloneLayout(get().getActiveRoot()), groupId, panelId);
      persist({ ...f, overrideRoots: { ...f.overrideRoots, [f.activeWorkspaceId]: nextRoot } });
    },

    dockPanel: (panelId, targetGroupId, zone) => {
      const f = get().file;
      const removed = removePanelFromTree(cloneLayout(get().getActiveRoot()), panelId);
      if (!removed) return;
      const nextRoot = insertPanelRelative(removed, targetGroupId, panelId, zone);
      const nextHidden = get().getHiddenPanels().filter((id) => id !== panelId);
      persist({
        ...f,
        overrideRoots: { ...f.overrideRoots, [f.activeWorkspaceId]: nextRoot },
        overrideHidden: { ...f.overrideHidden, [f.activeWorkspaceId]: nextHidden }
      });
    },

    togglePanelVisibility: (panelId) => {
      const f = get().file;
      const hidden = get().getHiddenPanels();
      const isHidden = hidden.includes(panelId);
      if (isHidden) {
        const nextHidden = hidden.filter((id) => id !== panelId);
        const nextRoot = appendPanelToFirstGroup(cloneLayout(get().getActiveRoot()), panelId);
        persist({
          ...f,
          overrideRoots: { ...f.overrideRoots, [f.activeWorkspaceId]: nextRoot },
          overrideHidden: { ...f.overrideHidden, [f.activeWorkspaceId]: nextHidden }
        });
      } else {
        const nextRoot = removePanelFromTree(cloneLayout(get().getActiveRoot()), panelId);
        if (!nextRoot) return; // Never allow hiding the very last visible panel
        if (get().maximizedPanelId === panelId) set({ maximizedPanelId: null });
        persist({
          ...f,
          overrideRoots: { ...f.overrideRoots, [f.activeWorkspaceId]: nextRoot },
          overrideHidden: { ...f.overrideHidden, [f.activeWorkspaceId]: [...hidden, panelId] }
        });
      }
    },

    setMaximizedPanel: (maximizedPanelId) => set({ maximizedPanelId }),

    setAppearance: (patch) => {
      const f = get().file;
      persist({ ...f, appearance: { ...f.appearance, ...patch } });
    },

    setTheme: (theme) => get().setAppearance({ theme }),
    setDensity: (density) => get().setAppearance({ density })
  };
});
