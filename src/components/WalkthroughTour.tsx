import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Layers, X } from 'lucide-react';
import type { ViewerLayoutMode } from '@leurn/viewer-canvas';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface TourStep {
  id: string;
  target: string;
  title: string;
  body: string;
  placementHint: 'bottom' | 'top' | 'right' | 'left';
  actionHint?: 'open-left' | 'open-right-chem-synth' | 'preview-3d';
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'open-and-samples',
    target: 'open-and-samples',
    title: 'Open Local File & Sample Switcher',
    body: 'Load OWL 2, Turtle, RDF/XML, JSON-LD, or Manchester files up to 25 MB inside browser memory with zero uploads, or drag and drop anywhere on the window. Use the sample switcher to browse public reference ontologies or return to the blank canvas.',
    placementHint: 'bottom',
  },
  {
    id: 'hierarchy-pane',
    target: 'hierarchy-pane',
    title: 'Hierarchy Tree & Documentation Audit',
    body: 'Browse Classes, Object Properties, Data Properties, and Individuals marked with BFO 2020 sigils and nested sub-property badges. Filter by Domain to hide upper scaffolding or toggle No def to highlight undocumented terms in the tree and on the canvas.',
    placementHint: 'right',
    actionHint: 'open-left',
  },
  {
    id: 'layout-switcher',
    target: 'layout-switcher',
    title: 'Structural & 3D Strata Layouts',
    body: 'Switch between DAG, DAG LR, Strata 2D, and Strata 3D cutaway decks to compare subsumption structure across BFO reality layers. Use the live preview control below to project the active graph into stratified 3D depth.',
    placementHint: 'bottom',
    actionHint: 'preview-3d',
  },
  {
    id: 'canvas-subbar',
    target: 'canvas-subbar',
    title: 'Focus Mode, Strata Floors & Exports',
    body: 'Scope the viewport with All, Focus hops, or Deps gravity views, and click any floor badge to solo layers IV to I. Open Display to toggle individuals, disjointness barriers, or the MiniMap, and Export to save .svg, .png, Mermaid, .csv, or .md.',
    placementHint: 'bottom',
  },
  {
    id: 'inspector-pane',
    target: 'inspector-pane',
    title: 'Read-Only Axiom Inspector',
    body: 'Review Label or CURIE headers, formal definitions, Equivalent Classes, and Disjoint Classes for the active entity. On Chemical Synthesis, Referenced By (Usages) links to Manufacturer Role and Production Batch, alongside [Manchester | Turtle] frames and Overview stats.',
    placementHint: 'left',
    actionHint: 'open-right-chem-synth',
  },
  {
    id: 'search-and-controls',
    target: 'search-and-controls',
    title: 'Instant Search, Presentation & Theme',
    body: 'Jump to any class, property, individual, or command with Search (⌘K or /), or reopen this Guide anytime. Press H for full-canvas presentation mode, Shift+T to switch Daylight and Nocturne themes, and ? for the notation legend.',
    placementHint: 'bottom',
  },
];

export interface WalkthroughTourProps {
  isOpen: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
  layoutMode: ViewerLayoutMode;
  onChangeLayoutMode: (mode: ViewerLayoutMode) => void;
}

interface RectBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const SPOTLIGHT_PAD = 3;
const POPOVER_GAP = 12;
const VIEWPORT_MARGIN = 10;
const DEFAULT_POPOVER_H = 212;

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, val));
}

function findVisibleTarget(targetKey: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour-target="${targetKey}"]`);
  for (let i = 0; i < nodes.length; i += 1) {
    const r = nodes[i].getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return nodes[i];
    }
  }
  return null;
}

function rectToBox(r: DOMRect): RectBox {
  return {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

export const WalkthroughTour: React.FC<WalkthroughTourProps> = ({
  isOpen,
  stepIndex,
  onStepChange,
  onClose,
  layoutMode,
  onChangeLayoutMode,
}) => {
  const safeIndex = clamp(stepIndex, 0, TOUR_STEPS.length - 1);
  const step = TOUR_STEPS[safeIndex];
  const popoverRef = useRef<HTMLDivElement>(null);

  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1440, height: 900 }
  );
  const [popoverHeight, setPopoverHeight] = useState<number>(DEFAULT_POPOVER_H);

  const measure = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });
    const el = findVisibleTarget(step.target);
    setTargetRect(el ? rectToBox(el.getBoundingClientRect()) : null);
    if (popoverRef.current) {
      const h = popoverRef.current.getBoundingClientRect().height;
      if (h > 0) setPopoverHeight(h);
    }
  }, [step.target]);

  useIsomorphicLayoutEffect(() => {
    if (!isOpen) return;
    measure();
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      measure();
      raf2 = requestAnimationFrame(measure);
    });
    const timer = window.setTimeout(measure, 60);

    let ro: ResizeObserver | null = null;
    const el = findVisibleTarget(step.target);
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }

    const onResizeOrScroll = () => measure();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [isOpen, step.target, layoutMode, measure]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (inEditable) return;

      if (e.key === 'ArrowRight') {
        if (safeIndex < TOUR_STEPS.length - 1) {
          e.preventDefault();
          onStepChange(safeIndex + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        if (safeIndex > 0) {
          e.preventDefault();
          onStepChange(safeIndex - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, safeIndex, onStepChange, onClose]);

  if (!isOpen) return null;

  const vw = viewport.width;
  const vh = viewport.height;
  const popW = Math.min(320, Math.max(220, vw - VIEWPORT_MARGIN * 2));
  const popH = Math.min(popoverHeight, vh - VIEWPORT_MARGIN * 2);

  const hasSpotlight = targetRect !== null;
  const cutTop = hasSpotlight ? clamp(targetRect.top - SPOTLIGHT_PAD, 0, vh) : 0;
  const cutLeft = hasSpotlight ? clamp(targetRect.left - SPOTLIGHT_PAD, 0, vw) : 0;
  const cutRight = hasSpotlight ? clamp(targetRect.right + SPOTLIGHT_PAD, 0, vw) : 0;
  const cutBottom = hasSpotlight ? clamp(targetRect.bottom + SPOTLIGHT_PAD, 0, vh) : 0;

  let popTop = 48;
  let popLeft = clamp(Math.round((vw - popW) / 2), VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN);

  if (hasSpotlight) {
    const midX = (cutLeft + cutRight) / 2;
    const roomRight = vw - cutRight - POPOVER_GAP - VIEWPORT_MARGIN;
    const roomLeft = cutLeft - POPOVER_GAP - VIEWPORT_MARGIN;
    const roomBelow = vh - cutBottom - POPOVER_GAP - VIEWPORT_MARGIN;
    const roomAbove = cutTop - POPOVER_GAP - VIEWPORT_MARGIN;

    if (step.placementHint === 'right' && roomRight >= popW) {
      popLeft = cutRight + POPOVER_GAP;
      popTop = clamp(cutTop + 16, VIEWPORT_MARGIN, vh - popH - VIEWPORT_MARGIN);
    } else if (step.placementHint === 'left' && roomLeft >= popW) {
      popLeft = cutLeft - POPOVER_GAP - popW;
      popTop = clamp(cutTop + 16, VIEWPORT_MARGIN, vh - popH - VIEWPORT_MARGIN);
    } else if (step.placementHint === 'top' && roomAbove >= popH) {
      popTop = cutTop - POPOVER_GAP - popH;
      popLeft = clamp(midX - popW / 2, VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN);
    } else if (roomBelow >= popH) {
      popTop = cutBottom + POPOVER_GAP;
      popLeft = clamp(midX - popW / 2, VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN);
    } else if (roomAbove >= popH) {
      popTop = cutTop - POPOVER_GAP - popH;
      popLeft = clamp(midX - popW / 2, VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN);
    } else {
      // Narrow / mobile fallback: anchor neatly to the bottom edge inside viewport
      popLeft = clamp(Math.round((vw - popW) / 2), VIEWPORT_MARGIN, vw - popW - VIEWPORT_MARGIN);
      popTop = clamp(vh - popH - VIEWPORT_MARGIN, VIEWPORT_MARGIN, vh - popH - VIEWPORT_MARGIN);
    }
  } else {
    popTop = clamp(48, VIEWPORT_MARGIN, vh - popH - VIEWPORT_MARGIN);
  }

  const progressLabel = `Step ${String(safeIndex + 1).padStart(2, '0')} / ${String(
    TOUR_STEPS.length
  ).padStart(2, '0')}`;
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === TOUR_STEPS.length - 1;

  return (
    <div
      data-testid="walkthrough-tour"
      role="dialog"
      aria-modal="false"
      aria-label={`Interactive walkthrough: ${progressLabel}`}
      className="pointer-events-none fixed inset-0 z-[104]"
    >
      {/* 4 flat scrim strips framing the spotlight cutout (zero blur) */}
      {hasSpotlight ? (
        <>
          <div
            aria-hidden="true"
            className="fixed z-[105] bg-canvas/75 pointer-events-auto"
            style={{ top: 0, left: 0, width: vw, height: cutTop }}
            onClick={(e) => e.stopPropagation()}
          />
          <div
            aria-hidden="true"
            className="fixed z-[105] bg-canvas/75 pointer-events-auto"
            style={{
              top: cutBottom,
              left: 0,
              width: vw,
              height: Math.max(0, vh - cutBottom),
            }}
            onClick={(e) => e.stopPropagation()}
          />
          <div
            aria-hidden="true"
            className="fixed z-[105] bg-canvas/75 pointer-events-auto"
            style={{
              top: cutTop,
              left: 0,
              width: cutLeft,
              height: Math.max(0, cutBottom - cutTop),
            }}
            onClick={(e) => e.stopPropagation()}
          />
          <div
            aria-hidden="true"
            className="fixed z-[105] bg-canvas/75 pointer-events-auto"
            style={{
              top: cutTop,
              left: cutRight,
              width: Math.max(0, vw - cutRight),
              height: Math.max(0, cutBottom - cutTop),
            }}
            onClick={(e) => e.stopPropagation()}
          />
          <div
            aria-hidden="true"
            className="fixed z-[106] border-2 border-accent-ochre rounded-[2px] pointer-events-none"
            style={{
              top: cutTop,
              left: cutLeft,
              width: Math.max(0, cutRight - cutLeft),
              height: Math.max(0, cutBottom - cutTop),
            }}
          />
        </>
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[105] bg-canvas/75 pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        />
      )}

      {/* Transient flat walkthrough popover */}
      <div
        ref={popoverRef}
        data-testid="walkthrough-popover"
        className="wb-popover pointer-events-auto fixed z-[110] w-[min(320px,calc(100vw-20px))] max-h-[calc(100vh-20px)] overflow-y-auto text-primary"
        style={{
          top: Math.round(popTop),
          left: Math.round(popLeft),
        }}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface-2 border-b border-subtle">
          <span className="text-[11px] font-semibold tabular-nums text-accent-ochre">
            {progressLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close walkthrough"
            title="Close walkthrough (Esc)"
            className="btn btn-ghost w-[20px] h-[20px] min-h-[20px] p-0 text-muted hover:text-primary"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>

        <div className="px-3 py-2.5">
          <div className="text-[12.5px] font-semibold text-primary leading-snug">
            {step.title}
          </div>
          <p className="mt-1 text-[11.5px] text-secondary leading-relaxed m-0">
            {step.body}
          </p>

          {step.actionHint === 'preview-3d' && (
            <button
              type="button"
              data-testid="tour-preview-3d-btn"
              onClick={() =>
                onChangeLayoutMode(layoutMode === 'cutaway-25d' ? 'strata-2d' : 'cutaway-25d')
              }
              className="mt-2.5 btn btn-secondary h-[24px] min-h-[24px] px-2 text-[11px] text-accent"
            >
              <Layers size={12} strokeWidth={1.5} />
              <span>
                {layoutMode === 'cutaway-25d' ? 'Back to Strata 2D' : 'Preview Strata 3D'}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface-2 border-t border-subtle">
          <button
            type="button"
            onClick={() => onStepChange(safeIndex - 1)}
            disabled={isFirst}
            className="btn btn-secondary h-[24px] min-h-[24px] px-2.5 text-[11px]"
          >
            Back
          </button>
          <span className="text-[10.5px] text-muted tabular-nums select-none">
            ← → Esc
          </span>
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onClose();
              } else {
                onStepChange(safeIndex + 1);
              }
            }}
            className="btn btn-primary h-[24px] min-h-[24px] px-2.5 text-[11px]"
          >
            {isLast ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};
