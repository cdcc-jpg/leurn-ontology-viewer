/**
 * Props-driven read-only Cmd/Ctrl+K Command Palette for navigating
 * Classes, Object Properties, Data Properties, Named Individuals, and viewer actions.
 * Zero authoring, mutation, or diagnostic check actions.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import type { EntityType, Ontology } from '@leurn/core';
import { PriorySigil, resolveBfoSigilKind } from './PriorySemiotics.js';
import { getBfoCategory } from './entityColors.js';
import { formatCurie } from './curieFormat.js';
import { pushRecent, rankItems, type Searchable } from './fuzzy.js';

export interface ReadOnlyPaletteAction {
  id: string;
  label: string;
  sublabel?: string;
  shortcut?: string;
  keywords?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface ReadOnlyCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  ontology: Ontology;
  onSelectEntity: (iri: string, type: EntityType) => void;
  actions?: ReadOnlyPaletteAction[];
  persistRecents?: boolean;
}

interface PaletteItem extends Searchable {
  kind: 'entity' | 'action';
  entityType?: EntityType;
  iri?: string;
  curie?: string;
  sigilKind?: ReturnType<typeof resolveBfoSigilKind>;
  shortcut?: string;
  icon?: React.ReactNode;
  onSelect?: () => void;
}

const RECENT_STORAGE_KEY = 'leurn_viewer_recent_palette_v1';

function readRecents(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeRecents(ids: string[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export const ReadOnlyCommandPalette: React.FC<ReadOnlyCommandPaletteProps> = ({
  isOpen,
  onClose,
  ontology,
  onSelectEntity,
  actions = [],
  persistRecents = true,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recents, setRecents] = useState<string[]>(() => (persistRecents ? readRecents() : []));

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    if (persistRecents) {
      setRecents(readRecents());
    }
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [isOpen, persistRecents]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    for (const action of actions) {
      list.push({
        id: `action:${action.id}`,
        kind: 'action',
        label: action.label,
        sublabel: action.sublabel,
        keywords: action.keywords,
        shortcut: action.shortcut,
        icon: action.icon,
        onSelect: action.onSelect,
      });
    }

    const pushEntities = (type: EntityType) => {
      for (const ent of ontology.getEntities(type)) {
        const curie = formatCurie(ontology, ent.iri).curie;
        const bfoCat = getBfoCategory(ent.iri, false, type, ontology);
        const sigilKind =
          type === 'NamedIndividual'
            ? 'ind'
            : type === 'ObjectProperty'
            ? 'proc'
            : type === 'DataProperty'
            ? 'qual'
            : resolveBfoSigilKind(bfoCat !== 'Other' ? bfoCat : ent.iri);
        list.push({
          id: `${type}:${ent.iri}`,
          kind: 'entity',
          entityType: type,
          iri: ent.iri,
          curie,
          sigilKind,
          label: ent.label?.trim() || curie,
          sublabel: curie,
          keywords: `${type} ${ent.iri} ${curie} ${'comment' in ent && ent.comment ? ent.comment : ''}`,
        });
      }
    };

    pushEntities('Class');
    pushEntities('ObjectProperty');
    pushEntities('DataProperty');
    pushEntities('NamedIndividual');

    return list;
  }, [ontology, actions]);

  const ranked = useMemo(() => rankItems(allItems, query, recents).slice(0, 60), [
    allItems,
    query,
    recents,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const activeEl = listRef.current?.querySelector(`[data-palette-idx="${activeIndex}"]`);
    if (activeEl && 'scrollIntoView' in activeEl) {
      (activeEl as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const commitItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    const nextRecents = pushRecent(recents, item.id, 8);
    setRecents(nextRecents);
    if (persistRecents) {
      writeRecents(nextRecents);
    }
    onClose();
    if (item.kind === 'entity' && item.iri && item.entityType) {
      onSelectEntity(item.iri, item.entityType);
    } else if (item.kind === 'action' && item.onSelect) {
      item.onSelect();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="readonly-command-palette-backdrop"
      className="fixed inset-0 z-[140] flex items-start justify-center pt-[14vh] px-4 bg-canvas/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search entities and viewer commands"
        data-testid="readonly-command-palette"
        className="wb-popover w-full max-w-[560px] bg-surface-1 border border-strong rounded-[2px] flex flex-col overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => (ranked.length > 0 ? (prev + 1) % ranked.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) =>
              ranked.length > 0 ? (prev - 1 + ranked.length) % ranked.length : 0
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            commitItem(ranked[activeIndex]);
          }
        }}
      >
        <div className="h-[36px] px-3 border-b border-subtle flex items-center gap-2 shrink-0">
          <Search size={14} strokeWidth={1.5} className="text-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search entities or views…"
            className="flex-1 bg-transparent border-0 outline-none text-[12.5px] text-primary placeholder:text-muted"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="text-muted hover:text-primary"
            >
              <X size={13} strokeWidth={1.5} />
            </button>
          )}
          <kbd className="px-1 py-0 text-[10px] tabular-nums border border-subtle bg-surface-2 text-muted rounded-[2px]">
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[360px] overflow-y-auto divide-y divide-subtle">
          {ranked.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-muted">
              No matching entities or commands
            </div>
          ) : (
            ranked.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-palette-idx={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitItem(item)}
                  className={`w-full px-3 h-[30px] flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-surface-2 text-primary' : 'bg-surface-1 text-primary hover:bg-surface-2'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {item.kind === 'entity' && item.sigilKind ? (
                      <PriorySigil kind={item.sigilKind} />
                    ) : (
                      <span className="w-[12px] h-[12px] flex items-center justify-center shrink-0 text-secondary">
                        {item.icon ?? <CornerDownLeft size={11} strokeWidth={1.5} />}
                      </span>
                    )}
                    <span className="text-[12px] font-medium truncate">{item.label}</span>
                    {item.kind === 'entity' && item.curie && (
                      <code className="text-[11px] text-muted truncate shrink-0">
                        {item.curie}
                      </code>
                    )}
                    {item.kind === 'action' && item.sublabel && (
                      <span className="text-[11px] text-muted truncate">{item.sublabel}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.kind === 'entity' && item.entityType && (
                      <span className="text-[10.5px] text-muted">
                        {item.entityType === 'NamedIndividual'
                          ? 'Individual'
                          : item.entityType === 'ObjectProperty'
                          ? 'Object Prop'
                          : item.entityType === 'DataProperty'
                          ? 'Data Prop'
                          : 'Class'}
                      </span>
                    )}
                    {item.shortcut && (
                      <kbd className="text-[10.5px] tabular-nums text-muted border border-subtle bg-surface-2 px-1 rounded-[2px]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
