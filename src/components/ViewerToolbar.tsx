import React, { useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  Compass,
  FolderOpen,
  HelpCircle,
  Maximize,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  Search,
  Sun,
} from 'lucide-react';
import { PriorySigil, type PriorySigilKind, type ViewerLayoutMode } from '@leurn/viewer-canvas';
import type { SampleOntologyDescriptor } from '../samples/index.js';

export interface ViewerToolbarProps {
  samples: SampleOntologyDescriptor[];
  activeSampleId: string | null;
  customFileName: string | null;
  hasOntology?: boolean;
  onSelectSample: (sampleId: string) => void;
  onOpenFile: (file: File) => void;
  onResetToBlank?: () => void;
  onStartWalkthrough?: () => void;
  tourOpen?: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  isPresentationMode?: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onTogglePresentationMode?: () => void;
  onOpenPalette: () => void;
  layoutMode: ViewerLayoutMode;
  onChangeLayoutMode: (mode: ViewerLayoutMode) => void;
  theme: 'day' | 'night';
  onToggleTheme: () => void;
  legendOpen?: boolean;
  onToggleLegend?: () => void;
  onCloseLegend?: () => void;
  fileInputRef?: React.RefObject<HTMLInputElement>;
}

const ACCEPTED_EXTENSIONS = '.ttl,.owl,.rdf,.xml,.jsonld,.omn';

const LAYOUT_SEGMENTS: Array<{
  id: string;
  label: string;
  mode: ViewerLayoutMode;
  matches: (m: ViewerLayoutMode) => boolean;
}> = [
  { id: 'dag-tb', label: 'DAG', mode: 'dag-tb', matches: (m) => m === 'dag-tb' },
  { id: 'dag-lr', label: 'DAG LR', mode: 'dag-lr', matches: (m) => m === 'dag-lr' },
  { id: 'strata-2d', label: 'Strata 2D', mode: 'strata-2d', matches: (m) => m === 'strata-2d' },
  { id: 'strata-3d', label: 'Strata 3D', mode: 'cutaway-25d', matches: (m) => m === 'cutaway-25d' },
];

const BFO_LEGEND_ITEMS: Array<{ kind: PriorySigilKind; label: string; gloss: string }> = [
  { kind: 'cont', label: 'Continuant', gloss: 'Things & materials' },
  { kind: 'proc', label: 'Process / Occurrent', gloss: 'Events & activities' },
  { kind: 'role', label: 'Realizable / Role', gloss: 'Functions & roles' },
  { kind: 'gdc', label: 'Information (GDC/ICE)', gloss: 'Records & specs' },
  { kind: 'qual', label: 'Quality', gloss: 'Measurable attributes' },
  { kind: 'ind', label: 'Individual', gloss: 'Named instances' },
];

const OWL_SYMBOL_ITEMS: Array<{ symbol: string; label: string }> = [
  { symbol: '⊢', label: 'Asserted / Entailed' },
  { symbol: '≈', label: 'Defined-class genus' },
  { symbol: '⊑', label: 'SubClassOf' },
  { symbol: '≡', label: 'EquivalentClass' },
  { symbol: '⊥', label: 'DisjointWith' },
  { symbol: '∃', label: 'Some (existential)' },
  { symbol: '∀', label: 'Only (universal)' },
  { symbol: '∈', label: 'Instance (rdf:type)' },
];

const SHORTCUT_ITEMS: Array<{ keys: string; label: string }> = [
  { keys: '⌘K / /', label: 'Search' },
  { keys: '⌘O', label: 'Open file' },
  { keys: '⌘0', label: 'Fit view' },
  { keys: 'F', label: 'Focus selected' },
  { keys: 'Drag (3D)', label: 'Orbit · ⌘+Drag: Move' },
  { keys: 'Edge / ⊥', label: 'Click to inspect · Drag label' },
  { keys: '+ / -', label: 'Zoom' },
  { keys: '⌘B', label: 'Toggle tree' },
  { keys: 'H', label: 'Presentation mode' },
  { keys: '⇧T', label: 'Theme' },
  { keys: '?', label: 'Legend' },
];

export const ViewerToolbar: React.FC<ViewerToolbarProps> = ({
  samples,
  activeSampleId,
  customFileName,
  hasOntology: hasOntologyProp,
  onSelectSample,
  onOpenFile,
  onResetToBlank,
  onStartWalkthrough,
  tourOpen = false,
  leftOpen,
  rightOpen,
  isPresentationMode = false,
  onToggleLeft,
  onToggleRight,
  onTogglePresentationMode,
  onOpenPalette,
  layoutMode,
  onChangeLayoutMode,
  theme,
  onToggleTheme,
  legendOpen = false,
  onToggleLegend,
  onCloseLegend,
  fileInputRef: externalFileInputRef,
}) => {
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalFileInputRef ?? internalRef;
  const legendBtnRef = useRef<HTMLButtonElement>(null);
  const legendPopoverRef = useRef<HTMLDivElement>(null);

  const activeSample = samples.find((s) => s.id === activeSampleId) ?? null;
  const hasOntology = hasOntologyProp ?? Boolean(activeSampleId || customFileName);

  useEffect(() => {
    if (!legendOpen || !onCloseLegend) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (legendPopoverRef.current?.contains(target)) return;
      if (legendBtnRef.current?.contains(target)) return;
      onCloseLegend();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseLegend();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [legendOpen, onCloseLegend]);

  return (
    <header className="wb-toolbar w-full min-w-0 overflow-hidden select-none gap-1 sm:gap-1.5 px-1 sm:px-2.5">
      {/* Brand mark + title (click to return to blank canvas) */}
      <div className="flex items-center shrink-0 pr-1.5 sm:pr-2 border-r border-subtle">
        <h1 className="m-0 flex items-center">
          <button
            type="button"
            onClick={onResetToBlank}
            title="Return to blank canvas"
            className="flex items-center gap-1.5 sm:gap-2 bg-transparent border-0 p-0 text-left cursor-pointer hover:opacity-80 transition-opacity"
          >
            <svg
              width="16"
              height="16"
              viewBox="16 16 480 480"
              role="img"
              aria-label="Leurn mark"
              className="shrink-0"
            >
              <path
                fill="var(--accent-ochre)"
                opacity="0.22"
                d="M 107.48 72.59 A 236 236 0 0 1 404.52 72.59 L 335.29 158.08 A 126 126 0 0 0 176.71 158.08 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 389.68 162.73 A 163 163 0 0 1 389.68 349.27 A 9 9 0 0 1 374.92 338.97 A 145 145 0 0 0 374.92 173.03 A 9 9 0 0 1 389.68 162.73 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 432.32 119.47 A 223 223 0 0 1 432.32 392.53 A 9 9 0 0 1 418.09 381.51 A 205 205 0 0 0 418.09 130.49 A 9 9 0 0 1 432.32 119.47 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 349.27 389.68 A 163 163 0 0 1 162.73 389.68 A 9 9 0 0 1 173.03 374.92 A 145 145 0 0 0 338.97 374.92 A 9 9 0 0 1 349.27 389.68 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 392.53 432.32 A 223 223 0 0 1 119.47 432.32 A 9 9 0 0 1 130.49 418.09 A 205 205 0 0 0 381.51 418.09 A 9 9 0 0 1 392.53 432.32 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 122.32 349.27 A 163 163 0 0 1 122.32 162.73 A 9 9 0 0 1 137.08 173.03 A 145 145 0 0 0 137.08 338.97 A 9 9 0 0 1 122.32 349.27 Z"
              />
              <path
                fill="var(--text-primary)"
                opacity="0.32"
                d="M 79.68 392.53 A 223 223 0 0 1 79.68 119.47 A 9 9 0 0 1 93.91 130.49 A 205 205 0 0 0 93.91 381.51 A 9 9 0 0 1 79.68 392.53 Z"
              />
              <path
                fill="var(--accent-ochre)"
                d="M 167.13 106.41 A 174 174 0 0 1 344.87 106.41 A 20 20 0 0 1 324.44 140.8 A 134 134 0 0 0 187.56 140.8 A 20 20 0 0 1 167.13 106.41 Z"
              />
              <path
                fill="var(--accent-ochre)"
                d="M 122.55 63.79 A 234 234 0 0 1 389.45 63.79 A 20 20 0 0 1 366.64 96.64 A 194 194 0 0 0 145.36 96.64 A 20 20 0 0 1 122.55 63.79 Z"
              />
              <path
                fill="var(--accent-ochre)"
                fillRule="evenodd"
                d="M 158.99 301.14 A 107 107 0 1 1 210.86 353.01 L 159.14 362.13 A 8 8 0 0 1 149.87 352.86 L 158.99 301.14 Z M 216.21 319.57 A 75 75 0 1 0 192.43 295.79 L 187.83 321.85 A 2 2 0 0 0 190.15 324.17 L 216.21 319.57 Z"
              />
            </svg>
            <span className="hidden lg:block text-[12.5px] font-semibold text-primary tracking-tight whitespace-nowrap">
              Leurn Ontology Viewer
            </span>
          </button>
        </h1>
      </div>

      {/* File Open + Sample Switcher */}
      <div
        data-tour-target="open-and-samples"
        className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink"
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onOpenFile(file);
            }
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn btn-secondary h-[24px] min-h-[24px] w-[24px] sm:w-auto px-0 sm:px-2 text-[11.5px] shrink-0"
          onClick={() => inputRef.current?.click()}
          title="Open local ontology file (.ttl, .owl, .rdf, .xml, .jsonld, .omn), Cmd/Ctrl+O"
          aria-label="Open local ontology file"
        >
          <FolderOpen size={13} strokeWidth={1.5} />
          <span className="hidden sm:inline">Open File…</span>
        </button>

        <select
          data-tour-cursor="sample-switcher"
          aria-label="Active sample ontology"
          value={customFileName ? '__custom__' : activeSampleId ?? '__none__'}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__blank__') {
              onResetToBlank?.();
            } else if (val !== '__custom__' && val !== '__none__') {
              onSelectSample(val);
            }
          }}
          className="h-[24px] min-h-[24px] min-w-0 max-w-[92px] sm:max-w-[136px] lg:max-w-[152px] xl:max-w-[220px] text-[11.5px] px-1.5 sm:px-2 bg-surface-1 text-primary border border-subtle rounded-[2px] truncate"
          title={
            customFileName
              ? `Local file: ${customFileName}`
              : activeSample?.subtitle ?? 'Select a built-in public sample'
          }
        >
          {!hasOntology && <option value="__none__">Select sample…</option>}
          {hasOntology && <option value="__blank__">Welcome / Blank canvas</option>}
          {customFileName && (
            <option value="__custom__">Local: {customFileName}</option>
          )}
          {samples.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </div>

      {/* Spacer */}
      <div className="flex-1 min-w-0 sm:min-w-2" />

      {/* Mobile compact layout selector */}
      <select
        data-tour-target="layout-switcher"
        aria-label="Graph layout mode"
        value={layoutMode}
        disabled={!hasOntology}
        onChange={(e) => onChangeLayoutMode(e.target.value as ViewerLayoutMode)}
        className="sm:hidden h-[24px] min-h-[24px] max-w-[84px] text-[11px] px-1 bg-surface-1 text-primary border border-subtle rounded-[2px] shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
      >
        {LAYOUT_SEGMENTS.map((seg) => (
          <option key={seg.id} value={seg.mode}>
            {seg.label}
          </option>
        ))}
        {layoutMode === 'radial' && <option value="radial">Radial</option>}
      </select>

      {/* Segmented Layout / Strata Switch */}
      <div
        data-tour-target="layout-switcher"
        role="group"
        aria-label="Graph layout mode"
        className={`hidden sm:inline-flex items-center h-[24px] border border-subtle bg-surface-1 rounded-[2px] overflow-hidden shrink-0 ${
          !hasOntology ? 'opacity-45' : ''
        }`}
      >
        {LAYOUT_SEGMENTS.map((seg, idx) => {
          const active = hasOntology && seg.matches(layoutMode);
          return (
            <button
              key={seg.id}
              type="button"
              data-tour-cursor={`layout-${seg.id}`}
              disabled={!hasOntology}
              onClick={() => onChangeLayoutMode(seg.mode)}
              aria-pressed={active}
              className={`h-full px-2 text-[11px] font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed ${
                idx > 0 ? 'border-l border-subtle' : ''
              } ${
                active
                  ? 'bg-accent text-accent-text'
                  : 'bg-surface-1 text-secondary hover:bg-surface-2 hover:text-primary'
              }`}
              title={
                hasOntology
                  ? `Switch canvas layout to ${seg.label}`
                  : 'Load an ontology to change layout'
              }
            >
              {seg.label}
            </button>
          );
        })}
      </div>

      {/* Search, Guide, pane toggles, theme toggle & legend */}
      <div
        data-tour-target="search-and-controls"
        className="flex items-center gap-0.5 sm:gap-1 pl-1 border-l border-subtle shrink-0"
      >
        <button
          type="button"
          data-tour-cursor="search-trigger"
          onClick={onOpenPalette}
          disabled={!hasOntology}
          className="btn btn-secondary h-[24px] min-h-[24px] w-[24px] xl:w-auto px-0 xl:px-2 text-[11.5px] text-secondary hover:text-primary shrink-0"
          title={
            hasOntology
              ? 'Search classes, properties, individuals, and commands (Cmd/Ctrl+K or /)'
              : 'Load an ontology to search entities'
          }
          aria-label="Search entities and commands"
        >
          <Search size={13} strokeWidth={1.5} />
          <span className="hidden xl:inline">Search…</span>
          <kbd className="hidden xl:inline text-[10.5px] tabular-nums text-muted border border-subtle bg-surface-2 px-1 leading-[14px] rounded-[2px]">
            ⌘K
          </kbd>
        </button>

        {onStartWalkthrough && (
          <button
            type="button"
            onClick={onStartWalkthrough}
            aria-pressed={tourOpen}
            aria-label="Interactive feature walkthrough"
            title="Interactive feature walkthrough"
            className={`btn btn-secondary h-[24px] min-h-[24px] w-[24px] lg:w-auto px-0 lg:px-1.5 text-[11px] shrink-0 ${
              tourOpen
                ? 'bg-accent text-accent-text border-accent'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <Compass size={13} strokeWidth={1.5} />
            <span className="hidden lg:inline">Guide</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLeft}
          disabled={!hasOntology}
          aria-label="Toggle hierarchy pane"
          aria-pressed={hasOntology && leftOpen}
          title={
            !hasOntology
              ? 'Load an ontology to open hierarchy pane'
              : leftOpen
              ? 'Collapse hierarchy pane (Cmd/Ctrl+B)'
              : 'Expand hierarchy pane (Cmd/Ctrl+B)'
          }
          className={`btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 ${
            hasOntology && leftOpen ? 'text-primary bg-surface-3/60' : 'text-muted'
          }`}
        >
          <PanelLeft size={13} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onToggleRight}
          disabled={!hasOntology}
          aria-label="Toggle inspector pane"
          aria-pressed={hasOntology && rightOpen}
          title={
            !hasOntology
              ? 'Load an ontology to open inspector pane'
              : rightOpen
              ? 'Collapse inspector pane'
              : 'Expand inspector pane'
          }
          className={`btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 ${
            hasOntology && rightOpen ? 'text-primary bg-surface-3/60' : 'text-muted'
          }`}
        >
          <PanelRight size={13} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onTogglePresentationMode}
          disabled={!hasOntology}
          data-testid="toggle-presentation-mode"
          aria-pressed={hasOntology && isPresentationMode}
          aria-label="Toggle presentation mode"
          title="Presentation mode: hide both sidebars (H)"
          className={`hidden sm:inline-flex btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 ${
            hasOntology && isPresentationMode
              ? 'bg-accent text-accent-text'
              : 'text-secondary hover:text-primary'
          }`}
        >
          {isPresentationMode ? (
            <Minimize2 size={13} strokeWidth={1.5} />
          ) : (
            <Maximize size={13} strokeWidth={1.5} />
          )}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'day' ? 'Switch to Nocturne dark theme' : 'Switch to Daylight light theme'
          }
          title={
            theme === 'day'
              ? 'Switch to Nocturne theme (Shift+T)'
              : 'Switch to Daylight theme (Shift+T)'
          }
          className="btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 text-secondary hover:text-primary"
        >
          {theme === 'day' ? (
            <Moon size={13} strokeWidth={1.5} />
          ) : (
            <Sun size={13} strokeWidth={1.5} />
          )}
        </button>
        <button
          ref={legendBtnRef}
          type="button"
          onClick={onToggleLegend}
          aria-label="Notation and keyboard shortcuts legend"
          aria-expanded={legendOpen}
          aria-haspopup="dialog"
          title="Notation & Shortcuts (?)"
          className={`btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 ${
            legendOpen ? 'bg-accent text-accent-text' : 'text-secondary hover:text-primary'
          }`}
        >
          <HelpCircle size={13} strokeWidth={1.5} />
        </button>
      </div>

      {/* Transient flat Notation & Shortcuts Popover */}
      {legendOpen && (
        <div
          ref={legendPopoverRef}
          role="dialog"
          aria-label="Notation and shortcuts legend"
          className="wb-popover fixed top-[38px] right-[10px] z-[95] w-[min(300px,calc(100vw-20px))] max-h-[calc(100vh-56px)] overflow-y-auto text-[11.5px] text-primary"
        >
          <div className="px-2.5 py-1.5 bg-surface-2 border-b border-strong flex items-center justify-between">
            <span className="text-[11px] font-semibold text-primary">Notation &amp; Shortcuts</span>
            <kbd className="text-[10px] text-muted border border-subtle bg-surface-1 px-1 rounded-[2px]">
              ?
            </kbd>
          </div>

          <div className="wb-sec-hdr border-t-0">
            <span>BFO 2020 Sigils</span>
          </div>
          <div>
            {BFO_LEGEND_ITEMS.map((item) => (
              <div
                key={item.kind}
                className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-subtle"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-[16px] inline-flex items-center justify-center shrink-0">
                    <PriorySigil kind={item.kind} />
                  </span>
                  <span className="text-[11.5px] text-primary truncate">{item.label}</span>
                </span>
                <span className="text-[10.5px] text-muted shrink-0">{item.gloss}</span>
              </div>
            ))}
          </div>

          <div className="wb-sec-hdr">
            <span>OWL &amp; Epistemic Symbols</span>
          </div>
          <div>
            {OWL_SYMBOL_ITEMS.map((item) => (
              <div
                key={item.symbol}
                className="flex items-center gap-2 px-2.5 py-1 border-b border-subtle"
              >
                <span className="w-[16px] text-center text-[12px] text-accent shrink-0 font-semibold">
                  {item.symbol}
                </span>
                <span className="text-[11.5px] text-primary">{item.label}</span>
              </div>
            ))}
          </div>

          <div className="wb-sec-hdr">
            <span>Keyboard Shortcuts</span>
          </div>
          <div>
            {SHORTCUT_ITEMS.map((item) => (
              <div
                key={item.keys}
                className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-subtle last:border-b-0"
              >
                <span className="text-[11.5px] text-secondary">{item.label}</span>
                <kbd className="text-[10.5px] tabular-nums text-primary border border-subtle bg-surface-2 px-1.5 leading-[16px] rounded-[2px]">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quiet link to Full Workbench */}
      <a
        href="https://www.leurn.co/ontology-workbench"
        target="_blank"
        rel="noopener noreferrer"
        className="hidden md:inline-flex items-center gap-0.5 pl-2 border-l border-subtle h-[24px] text-[11px] font-medium text-secondary hover:text-primary whitespace-nowrap shrink-0"
        title="Open Leurn Ontology Workbench overview"
      >
        <span>Full Workbench</span>
        <ArrowUpRight size={12} strokeWidth={1.5} />
      </a>
    </header>
  );
};
