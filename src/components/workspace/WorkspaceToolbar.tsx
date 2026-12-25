import React, { useState } from 'react';
import { Copy, LayoutDashboard, Palette, PanelLeft, RotateCcw, Save, Trash2 } from 'lucide-react';
import { PANEL_REGISTRY, PanelId, ThemeId } from '../../workspace/workspaceSchema';
import { useWorkspaceStore } from '../../workspace/workspaceStore';

const ACCENTS = ['#f59e0b', '#38bdf8', '#10b981', '#f43f5e', '#a855f7'];

export const WorkspaceToolbar: React.FC = () => {
  const {
    file,
    allWorkspaces,
    getHiddenPanels,
    switchWorkspace,
    saveWorkspaceAs,
    duplicateWorkspace,
    deleteWorkspace,
    resetCurrentWorkspace,
    togglePanelVisibility,
    setTheme,
    setDensity,
    setAppearance
  } = useWorkspaceStore();

  const [openMenu, setOpenMenu] = useState<'ws' | 'panels' | 'theme' | null>(null);
  const workspaces = allWorkspaces();
  const hidden = getHiddenPanels();
  const activeWs = workspaces.find((w) => w.id === file.activeWorkspaceId);

  return (
    <div className="flex items-center gap-1 text-[11px] relative">
      {/* Workspace selector */}
      <div className="relative">
        <button
          onClick={() => setOpenMenu(openMenu === 'ws' ? null : 'ws')}
          className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--mf-border)] bg-[var(--mf-bg-elevated)] hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]"
          title="Switch or manage workspaces"
        >
          <LayoutDashboard className="w-3 h-3 text-[var(--mf-accent)]" />
          <span className="max-w-[100px] truncate">{activeWs?.name || 'Editing'}</span>
        </button>

        {openMenu === 'ws' && (
          <div className="absolute left-0 top-full mt-1 w-56 rounded-xl border border-[var(--mf-border-strong)] bg-[var(--mf-bg-elevated)] shadow-2xl p-1.5 z-50 flex flex-col gap-0.5">
            <div className="text-[10px] text-[var(--mf-text-muted)] px-2 py-0.5 font-semibold">WORKSPACES</div>
            {workspaces.map((ws) => (
              <div key={ws.id} className="flex items-center gap-1">
                <button
                  onClick={() => { switchWorkspace(ws.id); setOpenMenu(null); }}
                  className={`flex-1 text-left px-2 py-1 rounded text-[11px] truncate ${
                    ws.id === file.activeWorkspaceId
                      ? 'bg-[var(--mf-accent-soft)] text-[var(--mf-accent)] font-semibold'
                      : 'hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]'
                  }`}
                >
                  {ws.name}
                </button>
                {!ws.builtIn && (
                  <button
                    onClick={() => deleteWorkspace(ws.id)}
                    title="Delete custom workspace"
                    className="p-1 rounded hover:bg-rose-500/20 text-[var(--mf-text-muted)] hover:text-rose-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
            <div className="border-t border-[var(--mf-border)] my-1" />
            <button
              onClick={() => {
                const name = window.prompt('Save current workspace as:');
                if (name) saveWorkspaceAs(name);
                setOpenMenu(null);
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]"
            >
              <Save className="w-3 h-3 text-emerald-400" /> Save Current As...
            </button>
            <button
              onClick={() => { duplicateWorkspace(file.activeWorkspaceId); setOpenMenu(null); }}
              className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]"
            >
              <Copy className="w-3 h-3" /> Duplicate Current
            </button>
            <button
              onClick={() => { resetCurrentWorkspace(); setOpenMenu(null); }}
              className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--mf-bg-hover)] text-[var(--mf-warning)]"
            >
              <RotateCcw className="w-3 h-3" /> Reset Workspace
            </button>
          </div>
        )}
      </div>

      {/* Panels visibility menu */}
      <div className="relative">
        <button
          onClick={() => setOpenMenu(openMenu === 'panels' ? null : 'panels')}
          className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--mf-border)] bg-[var(--mf-bg-elevated)] hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]"
          title="Show / Hide panels"
        >
          <PanelLeft className="w-3 h-3" /> Panels
        </button>
        {openMenu === 'panels' && (
          <div className="absolute left-0 top-full mt-1 w-48 rounded-xl border border-[var(--mf-border-strong)] bg-[var(--mf-bg-elevated)] shadow-2xl p-1.5 z-50 flex flex-col gap-0.5">
            {(Object.keys(PANEL_REGISTRY) as PanelId[]).map((pid) => {
              const visible = !hidden.includes(pid);
              return (
                <label key={pid} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-[var(--mf-bg-hover)] cursor-pointer text-[var(--mf-text-primary)]">
                  <input type="checkbox" checked={visible} onChange={() => togglePanelVisibility(pid)} />
                  <span>{PANEL_REGISTRY[pid].title}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Theme & Density menu */}
      <div className="relative">
        <button
          onClick={() => setOpenMenu(openMenu === 'theme' ? null : 'theme')}
          className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--mf-border)] bg-[var(--mf-bg-elevated)] hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-primary)]"
          title="Theme & UI Density"
        >
          <Palette className="w-3 h-3" />
        </button>
        {openMenu === 'theme' && (
          <div className="absolute left-0 top-full mt-1 w-52 rounded-xl border border-[var(--mf-border-strong)] bg-[var(--mf-bg-elevated)] shadow-2xl p-2.5 z-50 flex flex-col gap-2">
            <div>
              <div className="text-[10px] text-[var(--mf-text-muted)] mb-1 font-semibold">THEME</div>
              <div className="grid grid-cols-3 gap-1">
                {([
                  { id: 'pro-dark', label: 'Pro' },
                  { id: 'neutral-dark', label: 'Neutral' },
                  { id: 'light', label: 'Light' }
                ] as { id: ThemeId; label: string }[]).map((th) => (
                  <button
                    key={th.id}
                    onClick={() => setTheme(th.id)}
                    className={`px-1.5 py-1 rounded text-[10px] border ${
                      file.appearance.theme === th.id
                        ? 'border-[var(--mf-accent)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent)] font-semibold'
                        : 'border-[var(--mf-border)] text-[var(--mf-text-secondary)]'
                    }`}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--mf-text-muted)] mb-1 font-semibold">DENSITY</div>
              <div className="grid grid-cols-2 gap-1">
                {(['compact', 'comfortable'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDensity(d)}
                    className={`px-2 py-1 rounded text-[10px] border capitalize ${
                      file.appearance.density === d
                        ? 'border-[var(--mf-accent)] bg-[var(--mf-accent-soft)] text-[var(--mf-accent)] font-semibold'
                        : 'border-[var(--mf-border)] text-[var(--mf-text-secondary)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--mf-text-muted)] mb-1 font-semibold">ACCENT</div>
              <div className="flex items-center gap-1.5">
                {ACCENTS.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setAppearance({ accentColor: hex })}
                    style={{ background: hex }}
                    className={`w-5 h-5 rounded-full border-2 ${file.appearance.accentColor === hex ? 'border-white scale-110' : 'border-transparent'}`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
