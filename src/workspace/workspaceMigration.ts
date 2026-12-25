import { DEFAULT_WORKSPACES } from './workspacePresets';
import { LAYOUT_VERSION, WorkspaceStateFile, WorkspaceStateFileSchema } from './workspaceSchema';

export const WORKSPACE_STORAGE_KEY = 'motionflow_workspace_state_v1';
export const WORKSPACE_CORRUPT_BACKUP_KEY = 'motionflow_workspace_corrupt_backup';

export function createSafeDefaultState(): WorkspaceStateFile {
  return {
    version: LAYOUT_VERSION,
    activeWorkspaceId: DEFAULT_WORKSPACES[0].id,
    customWorkspaces: [],
    overrideRoots: {},
    overrideHidden: {},
    appearance: {
      theme: 'pro-dark',
      density: 'compact',
      accentColor: '#f59e0b',
      uiScale: 1
    }
  };
}

export function loadWorkspaceStateSafe(): WorkspaceStateFile {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return createSafeDefaultState();
    const parsed = JSON.parse(raw);
    const validated = WorkspaceStateFileSchema.safeParse(parsed);
    if (!validated.success) {
      // Preserve corrupt layout data for diagnosis without preventing app startup
      localStorage.setItem(WORKSPACE_CORRUPT_BACKUP_KEY, raw);
      return createSafeDefaultState();
    }
    return { ...validated.data, version: LAYOUT_VERSION };
  } catch {
    return createSafeDefaultState();
  }
}

export function saveWorkspaceStateSafe(state: WorkspaceStateFile) {
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}
