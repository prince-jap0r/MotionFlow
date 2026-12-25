import React, { useRef, useState } from 'react';
import { GripVertical, Maximize2, Minimize2, X } from 'lucide-react';
import { LayoutNode, PANEL_REGISTRY, PanelGroupNode, PanelId } from '../../workspace/workspaceSchema';
import { DockZone, useWorkspaceStore } from '../../workspace/workspaceStore';

const DRAG_MIME = 'application/x-motionflow-panel';

interface DockWorkspaceProps {
  renderPanel: (panelId: PanelId) => React.ReactNode;
}

const DockGroupView: React.FC<{
  node: PanelGroupNode;
  renderPanel: (panelId: PanelId) => React.ReactNode;
}> = ({ node, renderPanel }) => {
  const { setActiveTab, dockPanel, togglePanelVisibility, maximizedPanelId, setMaximizedPanel } = useWorkspaceStore();
  const [hoverZone, setHoverZone] = useState<DockZone | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  const computeZone = (e: React.DragEvent): DockZone => {
    const rect = groupRef.current?.getBoundingClientRect();
    if (!rect) return 'center';
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 0.22) return 'left';
    if (x > 0.78) return 'right';
    if (y < 0.22) return 'top';
    if (y > 0.78) return 'bottom';
    return 'center';
  };

  const indicatorStyle: React.CSSProperties =
    hoverZone === 'left'
      ? { top: 0, bottom: 0, left: 0, width: '36%' }
      : hoverZone === 'right'
      ? { top: 0, bottom: 0, right: 0, width: '36%' }
      : hoverZone === 'top'
      ? { left: 0, right: 0, top: 0, height: '36%' }
      : hoverZone === 'bottom'
      ? { left: 0, right: 0, bottom: 0, height: '36%' }
      : { inset: 4 };

  const activeId = node.panelIds.includes(node.activePanelId) ? node.activePanelId : node.panelIds[0];
  const isMax = maximizedPanelId === activeId;

  return (
    <div
      ref={groupRef}
      className="mf-panel relative w-full h-full"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault();
        e.stopPropagation();
        setHoverZone(computeZone(e));
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setHoverZone(null);
      }}
      onDrop={(e) => {
        const panelId = e.dataTransfer.getData(DRAG_MIME) as PanelId;
        if (!panelId || !(panelId in PANEL_REGISTRY)) return;
        e.preventDefault();
        e.stopPropagation();
        const zone = computeZone(e);
        setHoverZone(null);
        dockPanel(panelId, node.id, zone);
      }}
    >
      <div className="mf-panel-header">
        <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto">
          {node.panelIds.map((pid) => {
            const meta = PANEL_REGISTRY[pid];
            const active = pid === activeId;
            return (
              <div
                key={pid}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_MIME, pid);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onClick={() => setActiveTab(node.id, pid)}
                title="Drag to dock or reorder panel"
                className={`flex items-center gap-1 px-2 py-0.5 rounded-t text-[11px] font-medium cursor-grab active:cursor-grabbing whitespace-nowrap transition ${
                  active
                    ? 'bg-[var(--mf-bg-panel)] text-[var(--mf-text-primary)] border-t-2 border-[var(--mf-accent)]'
                    : 'text-[var(--mf-text-muted)] hover:text-[var(--mf-text-primary)]'
                }`}
              >
                <GripVertical className="w-3 h-3 opacity-50" />
                <span>{meta.shortTitle}</span>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => setMaximizedPanel(isMax ? null : activeId)}
            title={isMax ? 'Restore panel' : 'Maximize panel'}
            className="p-1 rounded hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-muted)] hover:text-[var(--mf-text-primary)]"
          >
            {isMax ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            onClick={() => togglePanelVisibility(activeId)}
            title="Hide panel (restore from Panels menu)"
            className="p-1 rounded hover:bg-[var(--mf-bg-hover)] text-[var(--mf-text-muted)] hover:text-[var(--mf-error)]"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 min-w-0 flex overflow-hidden">
        {renderPanel(activeId)}
      </div>

      {hoverZone && <div className="mf-drop-indicator" style={indicatorStyle} />}
    </div>
  );
};

const SplitView: React.FC<{
  node: Extract<LayoutNode, { type: 'split' }>;
  renderPanel: (panelId: PanelId) => React.ReactNode;
}> = ({ node, renderPanel }) => {
  const setSplitSizes = useWorkspaceStore((s) => s.setSplitSizes);
  const containerRef = useRef<HTMLDivElement>(null);

  const startResize = (index: number, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const isRow = node.direction === 'row';
    const totalPx = isRow ? rect.width : rect.height;
    const startPos = isRow ? e.clientX : e.clientY;
    const startSizes = [...node.sizes];

    const onMove = (ev: PointerEvent) => {
      const deltaPct = (((isRow ? ev.clientX : ev.clientY) - startPos) / Math.max(1, totalPx)) * 100;
      const a = startSizes[index] + deltaPct;
      const b = startSizes[index + 1] - deltaPct;
      const minPct = 12;
      if (a < minPct || b < minPct) return;
      const next = [...startSizes];
      next[index] = Number(a.toFixed(2));
      next[index + 1] = Number(b.toFixed(2));
      setSplitSizes(node.id, next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const isRow = node.direction === 'row';
  return (
    <div ref={containerRef} className={`flex w-full h-full min-w-0 min-h-0 ${isRow ? 'flex-row' : 'flex-col'}`}>
      {node.children.map((child, idx) => (
        <React.Fragment key={child.id}>
          <div style={{ flex: `${node.sizes[idx] ?? 50} 1 0%` }} className="min-w-0 min-h-0 flex overflow-hidden">
            <LayoutNodeRenderer node={child} renderPanel={renderPanel} />
          </div>
          {idx < node.children.length - 1 && (
            <div
              onPointerDown={(e) => startResize(idx, e)}
              className={`mf-splitter ${isRow ? 'mf-splitter-row' : 'mf-splitter-col'}`}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

const LayoutNodeRenderer: React.FC<{
  node: LayoutNode;
  renderPanel: (panelId: PanelId) => React.ReactNode;
}> = ({ node, renderPanel }) => {
  if (node.type === 'group') return <DockGroupView node={node} renderPanel={renderPanel} />;
  return <SplitView node={node} renderPanel={renderPanel} />;
};

export const DockWorkspace: React.FC<DockWorkspaceProps> = ({ renderPanel }) => {
  const root = useWorkspaceStore((s) => s.getActiveRoot());
  const maximized = useWorkspaceStore((s) => s.maximizedPanelId);
  const setMaximizedPanel = useWorkspaceStore((s) => s.setMaximizedPanel);

  if (maximized) {
    return (
      <div className="flex-1 min-h-0 min-w-0 p-1 flex" style={{ background: 'var(--mf-bg-workspace)' }}>
        <div className="mf-panel w-full h-full">
          <div className="mf-panel-header">
            <span className="text-[11px] font-semibold px-2">{PANEL_REGISTRY[maximized].title} (Maximized)</span>
            <button
              onClick={() => setMaximizedPanel(null)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--mf-accent-soft)] text-[var(--mf-accent)] text-[10px] font-semibold"
            >
              <Minimize2 className="w-3 h-3" /> Restore
            </button>
          </div>
          <div className="flex-1 min-h-0 min-w-0 flex overflow-hidden">{renderPanel(maximized)}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 min-w-0 p-1 flex" style={{ background: 'var(--mf-bg-workspace)' }}>
      <LayoutNodeRenderer node={root} renderPanel={renderPanel} />
    </div>
  );
};
