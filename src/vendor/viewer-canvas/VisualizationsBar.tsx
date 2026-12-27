/**
 * Docked 28px bottom Visualizations tab strip for fast switching, inline saving,
 * inline double-click renaming, and self-contained flat context-menu management
 * of viewer-local saved perspectives.
 */

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit2,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedViewLite } from './savedViewsLite.js';

interface LocalMenuItem {
  type?: 'item' | 'separator';
  id: string;
  label?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onSelect?: () => void;
}

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const FlatContextMenu: React.FC<{
  x: number;
  y: number;
  items: LocalMenuItem[];
  onClose: () => void;
}> = ({ x, y, items, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: Math.min(Math.max(pad, x), Math.max(pad, window.innerWidth - rect.width - pad)),
      top: Math.min(Math.max(pad, y), Math.max(pad, window.innerHeight - rect.height - pad)),
    });
  }, [x, y, items.length]);

  useEffect(() => {
    const handleMouse = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleMouse, { capture: true });
    window.addEventListener('keydown', handleKey, { capture: true });
    return () => {
      document.removeEventListener('mousedown', handleMouse, { capture: true });
      window.removeEventListener('keydown', handleKey, { capture: true });
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="wb-popover fixed z-[120] min-w-[168px] py-1 bg-surface-1 border border-strong rounded-[2px] text-[12px] select-none outline-none"
    >
      {items.map((item) => {
        if (item.type === 'separator') {
          return <div key={item.id} role="separator" className="my-0.5 border-t border-subtle" />;
        }
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              item.onSelect?.();
            }}
            className={`w-full px-2.5 h-[24px] text-left flex items-center gap-2 transition-colors ${
              item.danger
                ? 'text-status-avoid hover:bg-status-avoid-bg'
                : 'text-primary hover:bg-surface-2'
            }`}
          >
            {item.icon && <span className="shrink-0 text-secondary">{item.icon}</span>}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export interface VisualizationsBarProps {
  views: SavedViewLite[];
  activeViewId: string | null;
  currentEntityCount: number;
  onSelectView: (viewId: string | null) => void;
  onSaveView: (name: string) => void;
  onRenameView?: (viewId: string, newName: string) => void;
  onDuplicateView?: (viewId: string) => void;
  onDeleteView?: (viewId: string) => void;
}

function getScopeTag(view: SavedViewLite): string {
  if (view.snapshot.canvasScope === 'subgraph') return `${view.snapshot.hops ?? 1}h`;
  if (view.snapshot.canvasScope === 'gravity') return 'Grv';
  return 'All';
}

export const VisualizationsBar: React.FC<VisualizationsBarProps> = ({
  views,
  activeViewId,
  currentEntityCount,
  onSelectView,
  onSaveView,
  onRenameView,
  onDuplicateView,
  onDeleteView,
}) => {
  const stripRef = useRef<HTMLDivElement>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    viewId: string;
  } | null>(null);

  const menuTarget = contextMenu
    ? views.find((v) => v.id === contextMenu.viewId) ?? null
    : null;

  const menuItems = useMemo<LocalMenuItem[]>(() => {
    if (!menuTarget) return [];
    const list: LocalMenuItem[] = [];
    if (onRenameView) {
      list.push({
        id: 'rename',
        label: 'Rename',
        icon: <Edit2 size={12} strokeWidth={1.5} />,
        onSelect: () => {
          setRenamingId(menuTarget.id);
          setRenameValue(menuTarget.name);
        },
      });
    }
    if (onDuplicateView) {
      list.push({
        id: 'duplicate',
        label: 'Duplicate',
        icon: <Copy size={12} strokeWidth={1.5} />,
        onSelect: () => onDuplicateView(menuTarget.id),
      });
    }
    if (onDeleteView) {
      if (list.length > 0) list.push({ type: 'separator', id: 'sep' });
      list.push({
        id: 'delete',
        label: 'Delete',
        danger: true,
        icon: <Trash2 size={12} strokeWidth={1.5} />,
        onSelect: () => onDeleteView(menuTarget.id),
      });
    }
    return list;
  }, [menuTarget, onRenameView, onDuplicateView, onDeleteView]);

  const handleCommitCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSaveView(trimmed);
    setNewName('');
    setIsCreating(false);
  };

  const handleCommitRename = (view: SavedViewLite) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (trimmed && trimmed !== view.name) {
      onRenameView?.(view.id, trimmed);
    }
  };

  return (
    <div
      data-testid="viewer-visualizations-bar"
      role="region"
      aria-label="Saved Perspectives"
      className="h-[28px] px-2 bg-surface-2 border-t border-strong flex items-center justify-between gap-2 shrink-0 select-none rounded-none"
    >
      <div className="flex items-center gap-1 min-w-0 flex-1 h-full">
        <span className="shrink-0 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted pr-2 mr-0.5 border-r border-subtle h-[16px]">
          <Layers size={12} strokeWidth={1.5} className="text-secondary shrink-0" />
          <span>Views</span>
        </span>

        <div
          ref={stripRef}
          role="tablist"
          aria-label="Saved views"
          className="wb-bottom-tabs h-full gap-0 flex items-center overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeViewId === null}
            onClick={() => onSelectView(null)}
            className={`h-full px-2 inline-flex items-center gap-1.5 text-[11.5px] whitespace-nowrap shrink-0 border-r border-subtle border-b-2 rounded-none transition-colors ${
              activeViewId === null
                ? 'bg-surface-1 border-b-[var(--accent-primary)] font-semibold text-primary'
                : 'bg-transparent border-b-transparent text-secondary hover:bg-surface-3 hover:text-primary font-medium'
            }`}
          >
            <span>Overview</span>
            <span className="text-[10.5px] text-muted font-normal tabular-nums">
              {currentEntityCount}
            </span>
          </button>

          {views.map((view) => {
            const isActive = view.id === activeViewId;
            if (renamingId === view.id) {
              return (
                <div
                  key={view.id}
                  className="h-full px-1 inline-flex items-center border-r border-subtle bg-surface-1 border-b-2 border-b-[var(--accent-primary)] rounded-none shrink-0"
                >
                  <input
                    type="text"
                    value={renameValue}
                    autoFocus
                    onChange={(e) => setRenameValue(e.target.value)}
                    onBlur={() => handleCommitRename(view)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCommitRename(view);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setRenamingId(null);
                      }
                    }}
                    className="w-[120px] h-[20px] px-1.5 text-[11.5px] bg-surface-1 border border-accent rounded-[2px]"
                  />
                </div>
              );
            }

            return (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={view.description ? `${view.name} — ${view.description}` : view.name}
                onClick={() => onSelectView(view.id)}
                onDoubleClick={() => {
                  if (!onRenameView) return;
                  setRenamingId(view.id);
                  setRenameValue(view.name);
                }}
                onContextMenu={(e) => {
                  if (!onRenameView && !onDuplicateView && !onDeleteView) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({ x: e.clientX, y: e.clientY, viewId: view.id });
                }}
                className={`h-full px-2 inline-flex items-center gap-1.5 text-[11.5px] whitespace-nowrap shrink-0 border-r border-subtle border-b-2 rounded-none transition-colors ${
                  isActive
                    ? 'bg-surface-1 border-b-[var(--accent-primary)] font-semibold text-primary'
                    : 'bg-transparent border-b-transparent text-secondary hover:bg-surface-3 hover:text-primary font-medium'
                }`}
              >
                <span className="truncate max-w-[150px]">{view.name}</span>
                <span className="text-[10.5px] text-muted font-normal tabular-nums">
                  {getScopeTag(view)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {isCreating ? (
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={newName}
              autoFocus
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCommitCreate();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsCreating(false);
                  setNewName('');
                }
              }}
              placeholder="View name…"
              className="w-[128px] h-[20px] px-1.5 text-[11px] bg-surface-1 border border-strong rounded-[2px]"
            />
            <button
              type="button"
              disabled={!newName.trim()}
              onClick={handleCommitCreate}
              className="h-[20px] px-1.5 rounded-[2px] bg-accent text-accent-text text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Check size={11} strokeWidth={1.5} />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setNewName('');
              }}
              aria-label="Cancel save view"
              className="w-[20px] h-[20px] rounded-[2px] flex items-center justify-center text-muted hover:text-primary hover:bg-surface-3"
            >
              <X size={11} strokeWidth={1.5} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            title="Save current canvas perspective locally"
            className="h-[20px] px-2 rounded-[2px] border border-strong bg-surface-1 hover:bg-surface-3 text-primary text-[11px] font-medium inline-flex items-center gap-1"
          >
            <Plus size={11} strokeWidth={1.5} />
            <span>Save View</span>
          </button>
        )}
      </div>

      {contextMenu && menuTarget && menuItems.length > 0 && (
        <FlatContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={menuItems}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
