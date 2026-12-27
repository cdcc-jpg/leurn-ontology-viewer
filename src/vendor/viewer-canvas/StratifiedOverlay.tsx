import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  X,
  Layers,
  AlertTriangle,
  Check,
  Pin,
  Orbit,
  Hand,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  SlidersHorizontal,
} from 'lucide-react';
import {
  BUILT_IN_STRATUM_PROFILES,
  type StratumDefinition,
  type StratumProfile,
  type StratumSigilKind,
} from '@leurn/core';
import {
  PriorySigil,
  type PrioryThemeTokens,
} from './PriorySemiotics.js';
import {
  CAMERA_3D_PRESETS,
  DEFAULT_CAMERA_3D,
  projectCutawayBandPolygon,
  projectDeckSlab3D,
  projectFoundation3D,
  type Camera3DState,
  type GraphNode,
  type PortalRing3D,
  type StratumBandGeometry,
} from './layout.js';

export interface PendingStratumDrop {
  nodeId: string;
  nodeLabel: string;
  fromStratum: StratumDefinition;
  targetStratum: StratumDefinition;
  originX?: number;
  originY?: number;
}

export interface CrossStratumAlert {
  id: string;
  sourceLabel: string;
  predicateLabel: string;
  targetLabel: string;
  message: string;
}

const SIGIL_KIND_OPTIONS: Array<{ kind: StratumSigilKind; label: string }> = [
  { kind: 'cont', label: 'Continuant (●)' },
  { kind: 'proc', label: 'Process / Occurrent (»)' },
  { kind: 'role', label: 'Realizable / Role (◇)' },
  { kind: 'gdc', label: 'Information / ICE (◈)' },
  { kind: 'qual', label: 'Quality (◐)' },
  { kind: 'ind', label: 'Individual (◆)' },
];

function getProfileShortButtonLabel(profile: StratumProfile): string {
  if (profile.id === 'bfo-2020-3d') return 'BFO 3D';
  if (profile.id === 'ies4-boro-4d') return 'IES4 4D';
  return profile.label;
}

function getStratumCompactBadge(stratum: StratumDefinition): string {
  const token = (stratum.shortTag || stratum.title || '').split(/[\s·]+/)[0];
  return token ? token.slice(0, 6) : `L${stratum.order + 1}`;
}

function getStratumColor(kind: StratumSigilKind, tokens: PrioryThemeTokens): string {
  return tokens.sigil[kind] || tokens.sigil.cont;
}

/**
 * Pure inline SVG 12x12 geometry matching PRIORY_SIGILS_SVG for crisp vector rendering inside SVG <g>.
 */
function SvgInlineSigil({
  kind,
  color,
  x,
  y,
}: {
  kind: StratumSigilKind;
  color: string;
  x: number;
  y: number;
}) {
  return (
    <g transform={`translate(${x}, ${y})`} color={color}>
      {kind === 'cont' && <circle cx="6" cy="6" r="4" fill={color} />}
      {kind === 'proc' && (
        <path
          d="M2.5 3l3 3-3 3M6.5 3l3 3-3 3"
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {kind === 'role' && (
        <path
          d="M6 1.75L10.25 6 6 10.25 1.75 6z"
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {kind === 'gdc' && (
        <>
          <path
            d="M6 1.5L10.5 6 6 10.5 1.5 6z"
            fill="none"
            stroke={color}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <circle cx="6" cy="6" r="1.4" fill={color} />
        </>
      )}
      {kind === 'qual' && (
        <>
          <circle cx="6" cy="6" r="4.25" fill="none" stroke={color} strokeWidth="1.35" />
          <path d="M6 1.75A4.25 4.25 0 0 0 6 10.25z" fill={color} />
        </>
      )}
      {kind === 'ind' && <path d="M6 1.5L10.5 6 6 10.5 1.5 6z" fill={color} />}
    </g>
  );
}

/**
 * Hit-tests a canvas point (cx, cy) against rendered StratumBandGeometry plates
 * in either flat 2D swimlane or projected 2.5D cutaway coordinates.
 */
export function findStratumBandAtPoint(
  cx: number,
  cy: number,
  bands: StratumBandGeometry[],
  layoutMode: 'strata-2d' | 'cutaway-25d',
  zSpread: number,
  camera?: Camera3DState
): StratumBandGeometry | null {
  if (bands.length === 0) return null;

  if (layoutMode === 'strata-2d') {
    for (const band of bands) {
      if (
        cx >= band.x &&
        cx <= band.x + band.width &&
        cy >= band.y &&
        cy <= band.y + band.height
      ) {
        return band;
      }
    }
    return null;
  }

  // 3D Cutaway: check projected top-face polygons AND camera-facing side walls (top-most stratum first)
  const ordered = [...bands].sort((a, b) => b.zElevation - a.zElevation);
  const effectiveCam = camera
    ? { ...camera, zSpread }
    : { ...DEFAULT_CAMERA_3D, zSpread };
  for (const band of ordered) {
    const slab = projectDeckSlab3D(band, effectiveCam);
    if (
      isPointInPolygon(cx, cy, slab.topCorners) ||
      slab.sideWalls.some((w) => isPointInPolygon(cx, cy, w.points))
    ) {
      return band;
    }
  }
  return null;
}

function isPointInPolygon(
  px: number,
  py: number,
  polygon: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi === 0 ? 1e-9 : yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export interface StratifiedSubBarProps {
  layoutMode: string;
  activeProfileId: string;
  activeProfile: StratumProfile;
  onSelectProfile: (profileId: string) => void;
  readOnly?: boolean;
  onAddCustomStratum?: (custom: Omit<StratumDefinition, 'isCustom'>) => void;
  onRemoveCustomStratum?: (stratumId: string) => void;
  zSpread: number;
  onChangeZSpread: (next: number) => void;
  camera3D?: Camera3DState;
  onChangeCamera3D?: (next: Camera3DState) => void;
  onStepCamera3DAxes?: (deltaRight: number, deltaDepth: number, deltaUpZ: number) => void;
  onApplyCameraPreset3D?: (presetId: 'iso' | 'side' | 'plan') => void;
  dragMode3D?: 'orbit' | 'pan';
  onChangeDragMode3D?: (next: 'orbit' | 'pan') => void;
  isolatedStratumId?: string | null;
  onToggleIsolateStratum?: (stratumId: string) => void;
  isAutoOrbiting?: boolean;
  onToggleAutoOrbit?: () => void;
  edgeVisibility3D?: 'smart' | 'cross' | 'all';
  onChangeEdgeVisibility3D?: (next: 'smart' | 'cross' | 'all') => void;
  onResetView3D?: () => void;
  defaultCameraPopoverOpen?: boolean;
}

export const StratifiedSubBar: React.FC<StratifiedSubBarProps> = ({
  layoutMode,
  activeProfileId,
  activeProfile,
  onSelectProfile,
  readOnly = false,
  onAddCustomStratum,
  onRemoveCustomStratum,
  zSpread,
  onChangeZSpread,
  camera3D,
  onChangeCamera3D,
  onStepCamera3DAxes,
  onApplyCameraPreset3D,
  dragMode3D = 'pan',
  onChangeDragMode3D,
  isolatedStratumId = null,
  onToggleIsolateStratum,
  isAutoOrbiting = false,
  onToggleAutoOrbit,
  edgeVisibility3D = 'smart',
  onChangeEdgeVisibility3D,
  onResetView3D,
  defaultCameraPopoverOpen = false,
}) => {
  const effectiveCam = camera3D ?? { ...DEFAULT_CAMERA_3D, zSpread };
  const sortedStrataTopDown = [...activeProfile.strata].sort((a, b) => a.order - b.order);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(defaultCameraPopoverOpen);
  const [titleInput, setTitleInput] = useState('');
  const [shortTagInput, setShortTagInput] = useState('');
  const [positionPreset, setPositionPreset] = useState<'top' | 'middle' | 'ground'>('top');
  const [sigilKind, setSigilKind] = useState<StratumSigilKind>('gdc');
  const [rootIriInput, setRootIriInput] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);
  const cameraPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isAddOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsAddOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isAddOpen]);

  useEffect(() => {
    if (!isCameraOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (cameraPopoverRef.current && !cameraPopoverRef.current.contains(e.target as Node)) {
        setIsCameraOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCameraOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isCameraOpen]);

  if (layoutMode !== 'strata-2d' && layoutMode !== 'cutaway-25d') {
    return null;
  }

  const customStrata = activeProfile.strata.filter((s) => s.isCustom);

  const handleCreateCustomStratum = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) return;

    const cleanTag =
      shortTagInput.trim() ||
      cleanTitle
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim()
        .slice(0, 22);

    const stratumCount = activeProfile.strata.length;
    const order =
      positionPreset === 'top'
        ? 0
        : positionPreset === 'ground'
        ? stratumCount
        : Math.max(1, Math.floor(stratumCount / 2));
    const zElevation = positionPreset === 'top' ? 4 : positionPreset === 'ground' ? -1 : 2;

    const rawRoot = rootIriInput.trim();
    const anchorIris: string[] = [];
    const namespacePrefixes: string[] = [];
    const localNamePatterns: string[] = [];

    if (rawRoot) {
      for (const token of rawRoot.split(',').map((t) => t.trim()).filter(Boolean)) {
        if (token.endsWith('#') || token.endsWith('/')) {
          namespacePrefixes.push(token);
        } else if (
          token.startsWith('http://') ||
          token.startsWith('https://') ||
          token.startsWith('urn:') ||
          token.includes(':')
        ) {
          anchorIris.push(token);
        } else {
          localNamePatterns.push(token);
        }
      }
    } else {
      localNamePatterns.push(cleanTitle.replace(/\s+/g, ''));
    }

    const slug = cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    onAddCustomStratum?.({
      id: `custom-${slug || 'layer'}-${Date.now()}`,
      order,
      zElevation,
      title: cleanTitle,
      shortTag: cleanTag,
      sigilKind,
      defaultSuperClassIri: anchorIris[0],
      matchRule: {
        anchorIris,
        namespacePrefixes: namespacePrefixes.length > 0 ? namespacePrefixes : undefined,
        localNamePatterns: localNamePatterns.length > 0 ? localNamePatterns : undefined,
      },
    });

    setTitleInput('');
    setShortTagInput('');
    setRootIriInput('');
    setIsAddOpen(false);
  };

  return (
    <div
      data-testid="stratified-subbar"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="wb-subtoolbar h-[28px] min-h-[28px] px-2 flex-nowrap justify-between gap-2 overflow-visible relative z-20 shrink-0"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {/* Profile Selector Segmented Buttons (BFO 3D | IES4 4D) */}
        <div
          role="group"
          aria-label="Stratification Profile"
          className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
        >
          {BUILT_IN_STRATUM_PROFILES.map((profile, idx) => {
            const isActive = activeProfileId === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                data-testid={`stratum-profile-${profile.id}`}
                aria-pressed={isActive}
                onClick={() => onSelectProfile(profile.id)}
                title={profile.description}
                className={`h-[22px] px-1.5 rounded-none text-[11px] font-medium transition-colors whitespace-nowrap ${
                  idx < BUILT_IN_STRATUM_PROFILES.length - 1 ? 'border-r border-subtle' : ''
                } ${
                  isActive
                    ? 'bg-accent text-accent-text font-semibold'
                    : 'text-secondary hover:text-primary hover:bg-surface-2'
                }`}
              >
                {getProfileShortButtonLabel(profile)}
              </button>
            );
          })}
        </div>

        {/* + Layer Popover Trigger */}
        {!readOnly && onAddCustomStratum && (
        <div ref={popoverRef} className="relative shrink-0">
          <button
            type="button"
            data-testid="add-stratum-layer-btn"
            aria-expanded={isAddOpen}
            onClick={() => setIsAddOpen((prev) => !prev)}
            className={`h-[22px] px-1.5 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
              isAddOpen
                ? 'bg-accent text-accent-text border-accent'
                : 'bg-surface-1 text-primary border-subtle hover:border-strong'
            }`}
            title="Add custom metaphysical stratum layer"
          >
            <Plus size={11} strokeWidth={1.5} />
            <span>Layer</span>
          </button>

          {isAddOpen && (
            <form
              onSubmit={handleCreateCustomStratum}
              data-testid="add-stratum-popover"
              className="absolute left-0 top-full mt-1 w-80 wb-popover p-2.5 z-50 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between border-b border-subtle pb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                  Add Custom Stratum Layer
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="text-muted hover:text-primary"
                  aria-label="Close add layer form"
                >
                  <X size={12} strokeWidth={1.5} />
                </button>
              </div>

              <label className="flex flex-col gap-0.5 text-[11px] text-secondary">
                <span className="font-medium">Title</span>
                <input
                  type="text"
                  required
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Epistemic Provenance"
                  className="w-full"
                />
              </label>

              <label className="flex flex-col gap-0.5 text-[11px] text-secondary">
                <span className="font-medium">Short Tag</span>
                <input
                  type="text"
                  value={shortTagInput}
                  onChange={(e) => setShortTagInput(e.target.value)}
                  placeholder="e.g. V · PROVENANCE"
                  className="w-full"
                />
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5 text-[11px] text-secondary">
                  <span className="font-medium">Order / Position</span>
                  <select
                    value={positionPreset}
                    onChange={(e) =>
                      setPositionPreset(e.target.value as 'top' | 'middle' | 'ground')
                    }
                    className="w-full"
                  >
                    <option value="top">Top (z=4)</option>
                    <option value="middle">Middle</option>
                    <option value="ground">Ground (z=-1)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-0.5 text-[11px] text-secondary">
                  <span className="font-medium">Sigil Kind</span>
                  <select
                    value={sigilKind}
                    onChange={(e) => setSigilKind(e.target.value as StratumSigilKind)}
                    className="w-full"
                  >
                    {SIGIL_KIND_OPTIONS.map((opt) => (
                      <option key={opt.kind} value={opt.kind}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-0.5 text-[11px] text-secondary">
                <span className="font-medium">Namespace / Root IRI</span>
                <input
                  type="text"
                  value={rootIriInput}
                  onChange={(e) => setRootIriInput(e.target.value)}
                  placeholder="http://www.w3.org/ns/prov# or :AnchorClass"
                  className="w-full"
                />
              </label>

              <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-subtle">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="btn btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={12} strokeWidth={1.5} />
                  <span>Add Layer</span>
                </button>
              </div>
            </form>
          )}
        </div>
        )}

        {/* Custom Stratum Chips */}
        {!readOnly && customStrata.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {customStrata.map((cs) => (
              <span
                key={cs.id}
                data-testid={`custom-stratum-chip-${cs.id}`}
                className="h-[22px] pl-1.5 pr-1 rounded-[2px] bg-surface-1 border border-subtle text-[11px] text-primary flex items-center gap-1 shrink-0"
                title={cs.title}
              >
                <PriorySigil kind={cs.sigilKind} />
                <span className="truncate max-w-[130px] font-medium">
                  {cs.shortTag || cs.title}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveCustomStratum?.(cs.id)}
                  aria-label={`Remove stratum ${cs.title}`}
                  title={`Remove custom layer ${cs.title}`}
                  className="w-3.5 h-3.5 rounded-[2px] flex items-center justify-center text-muted hover:text-status-avoid hover:bg-status-avoid-bg"
                >
                  <X size={10} strokeWidth={1.5} />
                </button>
              </span>
            ))}
          </div>
        )}
        {/* Floor Focus / Dive Elevator: All | IV | III | II | I (available in 2D & 3D strata) */}
        <div
          role="group"
          aria-label="Focus Stratum Floor"
          className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
        >
          <button
            type="button"
            data-testid="strata-isolate-all"
            aria-pressed={!isolatedStratumId}
            onClick={() => {
              if (onResetView3D && !isolatedStratumId && layoutMode === 'cutaway-25d') {
                onResetView3D();
              } else {
                onToggleIsolateStratum?.('');
              }
            }}
            title="Show & frame all strata (Esc or 0)"
            className={`h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] font-medium transition-colors ${
              !isolatedStratumId
                ? 'bg-accent text-accent-text font-semibold'
                : 'text-secondary hover:text-primary hover:bg-surface-2'
            }`}
          >
            All
          </button>
          {sortedStrataTopDown.map((s, sIdx) => {
            const isSolo = isolatedStratumId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                data-testid={`strata-isolate-${s.id}`}
                aria-pressed={isSolo}
                onClick={() => onToggleIsolateStratum?.(s.id)}
                title={`Focus & zoom into ${s.title} (or click slab on canvas)`}
                className={`h-[22px] px-1.5 rounded-none text-[11px] tabular-nums font-medium flex items-center gap-1 transition-colors ${
                  sIdx < sortedStrataTopDown.length - 1 ? 'border-r border-subtle' : ''
                } ${
                  isSolo
                    ? 'bg-accent text-accent-text font-semibold'
                    : 'text-secondary hover:text-primary hover:bg-surface-2'
                }`}
              >
                <PriorySigil kind={s.sigilKind} />
                <span>{getStratumCompactBadge(s)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Cluster: Streamlined 3D Navigation + Transient Camera Popover */}
      {layoutMode === 'cutaway-25d' && (
        <div className="flex items-center flex-nowrap gap-1.5 shrink-0 pl-2 border-l border-subtle">
          {/* Drag Mode: Move | Orbit */}
          <div
            role="group"
            aria-label="3D Canvas Drag Mode"
            className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
          >
            <button
              type="button"
              data-testid="strata-3d-pan-toggle"
              aria-pressed={dragMode3D === 'pan'}
              onClick={() => onChangeDragMode3D?.('pan')}
              title="Drag: Move X/Depth · Cmd+Drag: Orbit/Tilt · Option+Drag or Cmd+Scroll: Up/Down Z"
              className={`h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] flex items-center gap-1 transition-colors ${
                dragMode3D === 'pan'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
            >
              <Hand size={11} strokeWidth={1.5} />
              <span>Move</span>
            </button>
            <button
              type="button"
              data-testid="strata-3d-orbit-toggle"
              aria-pressed={dragMode3D === 'orbit'}
              onClick={() => onChangeDragMode3D?.('orbit')}
              title="Drag: Orbit/Tilt 3D · Cmd+Drag or Right-drag: Move X/Depth · Option+Drag or Cmd+Scroll: Up/Down Z"
              className={`h-[22px] px-1.5 rounded-none text-[11px] flex items-center gap-1 transition-colors ${
                dragMode3D === 'orbit'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
            >
              <Orbit size={11} strokeWidth={1.5} />
              <span>Orbit</span>
            </button>
          </div>

          {/* 3D Camera & Clarity Popover Trigger */}
          <div ref={cameraPopoverRef} className="relative shrink-0">
            <button
              type="button"
              data-testid="strata-3d-camera-popover-btn"
              aria-expanded={isCameraOpen}
              onClick={() => setIsCameraOpen((prev) => !prev)}
              title="3D Camera presets, Pitch, Z-Gap, Edge clarity & Axis controls"
              className={`h-[22px] px-1.5 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                isCameraOpen || isAutoOrbiting
                  ? 'bg-accent text-accent-text border-accent font-semibold'
                  : 'bg-surface-1 text-secondary hover:text-primary border-subtle hover:border-strong'
              }`}
            >
              <SlidersHorizontal size={11} strokeWidth={1.5} />
              <span>3D</span>
            </button>

            {isCameraOpen && (
              <div
                data-testid="strata-3d-camera-popover"
                className="absolute right-0 top-full mt-1 w-[276px] wb-popover p-2.5 z-50 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between border-b border-subtle pb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                    3D Camera & Clarity
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCameraOpen(false)}
                    className="text-muted hover:text-primary"
                    aria-label="Close 3D camera controls"
                  >
                    <X size={12} strokeWidth={1.5} />
                  </button>
                </div>

                {/* Presets + Spin */}
                <div className="flex items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="3D Camera Presets"
                    className="flex items-center bg-surface-1 border border-subtle rounded-[2px] flex-1"
                  >
                    {(
                      [
                        { id: 'iso', label: 'Iso', title: '3/4 Isometric Perspective' },
                        { id: 'side', label: 'Side', title: 'Low-angle architectural cross-section' },
                        { id: 'plan', label: 'Top', title: 'High-angle planimetric projection' },
                      ] as const
                    ).map((preset, pIdx) => {
                      const p = CAMERA_3D_PRESETS[preset.id];
                      const isMatch =
                        Math.abs(effectiveCam.yawDeg - p.yawDeg) < 2 &&
                        Math.abs(effectiveCam.pitchDeg - p.pitchDeg) < 2;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`strata-3d-preset-${preset.id}`}
                          aria-pressed={isMatch}
                          onClick={() => {
                            if (onApplyCameraPreset3D) {
                              onApplyCameraPreset3D(preset.id);
                            } else {
                              onChangeCamera3D?.({
                                ...effectiveCam,
                                yawDeg: p.yawDeg,
                                pitchDeg: p.pitchDeg,
                              });
                            }
                          }}
                          title={preset.title}
                          className={`flex-1 h-[22px] px-1.5 rounded-none text-[11px] font-medium transition-colors ${
                            pIdx < 2 ? 'border-r border-subtle' : ''
                          } ${
                            isMatch
                              ? 'bg-surface-3 text-primary font-semibold'
                              : 'text-secondary hover:text-primary hover:bg-surface-2'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-testid="strata-3d-turntable-btn"
                    aria-pressed={isAutoOrbiting}
                    onClick={() => onToggleAutoOrbit?.()}
                    title="Toggle slow 3D turntable spin"
                    className={`h-[22px] px-2 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 transition-colors shrink-0 ${
                      isAutoOrbiting
                        ? 'bg-accent text-accent-text border-accent font-semibold'
                        : 'bg-surface-1 text-secondary hover:text-primary border-subtle hover:border-strong'
                    }`}
                  >
                    <RotateCw size={11} strokeWidth={1.5} />
                    <span>Spin</span>
                  </button>
                </div>

                {/* Edge Clarity: Smart | Cross | All */}
                {onChangeEdgeVisibility3D && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-secondary">Edges</span>
                    <div
                      role="group"
                      aria-label="3D Edge Clarity"
                      className="flex items-center bg-surface-1 border border-subtle rounded-[2px]"
                    >
                      {(
                        [
                          {
                            id: 'smart',
                            label: 'Smart',
                            title: 'Quiet background edges behind cards; spotlight selected or hovered entity',
                          },
                          {
                            id: 'cross',
                            label: 'Cross',
                            title: 'Show cross-stratum vertical conduits only (hide intra-floor lines)',
                          },
                          {
                            id: 'all',
                            label: 'All',
                            title: 'Show all edges and predicate badges in foreground',
                          },
                        ] as const
                      ).map((modeOpt, mIdx) => {
                        const isActive = edgeVisibility3D === modeOpt.id;
                        return (
                          <button
                            key={modeOpt.id}
                            type="button"
                            data-testid={`strata-3d-edges-${modeOpt.id}`}
                            aria-pressed={isActive}
                            onClick={() => onChangeEdgeVisibility3D(modeOpt.id)}
                            title={modeOpt.title}
                            className={`h-[22px] px-2 rounded-none text-[11px] font-medium transition-colors ${
                              mIdx < 2 ? 'border-r border-subtle' : ''
                            } ${
                              isActive
                                ? 'bg-surface-3 text-primary font-semibold'
                                : 'text-secondary hover:text-primary hover:bg-surface-2'
                            }`}
                          >
                            {modeOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pitch Slider */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-subtle">
                  <span className="text-[11px] font-medium text-secondary w-11 shrink-0 whitespace-nowrap">
                    Pitch
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={80}
                    step={1}
                    value={Math.round(effectiveCam.pitchDeg)}
                    onChange={(e) =>
                      onChangeCamera3D?.({
                        ...effectiveCam,
                        pitchDeg: Number(e.target.value),
                      })
                    }
                    aria-label="Camera Pitch"
                    data-testid="strata-3d-pitch-slider"
                    className="flex-1 min-w-0 cursor-pointer"
                  />
                  <span className="text-[11px] tabular-nums font-semibold text-primary w-8 text-right shrink-0">
                    {Math.round(effectiveCam.pitchDeg)}°
                  </span>
                </div>

                {/* Z-Gap Slider */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-secondary w-11 shrink-0 whitespace-nowrap">
                    Z-Gap
                  </span>
                  <input
                    type="range"
                    min={160}
                    max={520}
                    step={10}
                    value={effectiveCam.zSpread}
                    onChange={(e) => {
                      const nextZ = Number(e.target.value);
                      onChangeZSpread(nextZ);
                      onChangeCamera3D?.({ ...effectiveCam, zSpread: nextZ });
                    }}
                    aria-label="Z-Gap"
                    data-testid="cutaway-zspread-slider"
                    className="flex-1 min-w-0 cursor-pointer"
                  />
                  <span
                    data-testid="cutaway-zspread-readout"
                    className="text-[11px] tabular-nums font-semibold text-primary w-8 text-right shrink-0"
                  >
                    {effectiveCam.zSpread}
                  </span>
                </div>

                {/* Axis Nudge Controls */}
                {onStepCamera3DAxes && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-subtle">
                    <span className="text-[11px] font-medium text-secondary">Axes</span>
                    <div
                      role="group"
                      aria-label="3D Axis Navigation Controls"
                      data-testid="strata-3d-axis-controls"
                      className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
                    >
                      <button
                        type="button"
                        data-testid="strata-3d-axis-left"
                        onClick={() => onStepCamera3DAxes(-90, 0, 0)}
                        title="Move camera Left along X axis (A or Left Arrow)"
                        className="h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] text-secondary hover:text-primary hover:bg-surface-2 flex items-center"
                        aria-label="Move 3D camera left"
                      >
                        <ArrowLeft size={11} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        data-testid="strata-3d-axis-right"
                        onClick={() => onStepCamera3DAxes(90, 0, 0)}
                        title="Move camera Right along X axis (D or Right Arrow)"
                        className="h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] text-secondary hover:text-primary hover:bg-surface-2 flex items-center"
                        aria-label="Move 3D camera right"
                      >
                        <ArrowRight size={11} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        data-testid="strata-3d-z-up"
                        onClick={() => onStepCamera3DAxes(0, 0, 90)}
                        title="Elevate camera Up along Z axis (E, PageUp, Cmd+Scroll Up, or Option+Drag)"
                        className="h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] font-medium text-secondary hover:text-primary hover:bg-surface-2 flex items-center gap-0.5"
                        aria-label="Move 3D camera up Z axis"
                      >
                        <span>Z</span>
                        <ArrowUp size={10} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        data-testid="strata-3d-z-down"
                        onClick={() => onStepCamera3DAxes(0, 0, -90)}
                        title="Descend camera Down along Z axis (Q, PageDown, Cmd+Scroll Down, or Option+Drag)"
                        className="h-[22px] px-1.5 rounded-none text-[11px] font-medium text-secondary hover:text-primary hover:bg-surface-2 flex items-center gap-0.5"
                        aria-label="Move 3D camera down Z axis"
                      >
                        <span>Z</span>
                        <ArrowDown size={10} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-1 border-t border-subtle text-[10.5px] text-muted tabular-nums leading-snug">
                  Drag: Move · Cmd+Drag: Orbit · Opt+Drag / Cmd+Scroll / QE: Z · WASD: Fly · Click slab: Focus
                </div>
              </div>
            )}
          </div>

          {/* Live Yaw · Pitch · Z Readout (click to Reset View) */}
          <button
            type="button"
            data-testid="strata-3d-angle-readout"
            onClick={() => onResetView3D?.()}
            title="Current 3D Yaw · Pitch · Z elevation (click to reset)"
            className="h-[22px] text-[10.5px] tabular-nums text-secondary hover:text-primary hover:bg-surface-2 font-medium px-1.5 border-l border-subtle shrink-0 rounded-none whitespace-nowrap"
          >
            {`${Math.round(effectiveCam.yawDeg)}°·${Math.round(effectiveCam.pitchDeg)}°${
              Math.abs(Math.round(effectiveCam.panWorldZ ?? 0)) > 0
                ? `·Z${Math.round(effectiveCam.panWorldZ ?? 0) >= 0 ? '+' : ''}${Math.round(
                    effectiveCam.panWorldZ ?? 0
                  )}`
                : ''
            }`}
          </button>
        </div>
      )}
    </div>
  );
};

export interface StratumDropGuardrailBannerProps {
  pendingDrop: PendingStratumDrop | null;
  anchorLabel?: string;
  onAssertSubClass: (drop: PendingStratumDrop) => void;
  onPinAnnotation: (drop: PendingStratumDrop) => void;
  onDismiss: () => void;
}

export const StratumDropGuardrailBanner: React.FC<StratumDropGuardrailBannerProps> = ({
  pendingDrop,
  anchorLabel,
  onAssertSubClass,
  onPinAnnotation,
  onDismiss,
}) => {
  if (!pendingDrop) return null;

  const targetTitle = pendingDrop.targetStratum.shortTag || pendingDrop.targetStratum.title;
  const superLabel = anchorLabel || pendingDrop.targetStratum.defaultSuperClassIri;

  return (
    <div
      data-testid="stratum-drop-guardrail-banner"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="h-[28px] min-h-[28px] px-2.5 bg-status-warn-bg border-b border-status-warn-border text-primary flex items-center justify-between gap-2 shrink-0 rounded-none text-[11.5px]"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <PriorySigil kind={pendingDrop.targetStratum.sigilKind} />
        <span className="truncate">
          Dropped <strong className="font-semibold">{pendingDrop.nodeLabel}</strong> into{' '}
          <strong className="font-semibold">{targetTitle}</strong>
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {pendingDrop.targetStratum.defaultSuperClassIri && (
          <button
            type="button"
            data-testid="stratum-drop-assert-subclass-btn"
            onClick={() => onAssertSubClass(pendingDrop)}
            className="h-[22px] px-2 rounded-[2px] text-[11px] font-medium bg-surface-1 hover:bg-surface-2 text-primary border border-status-warn-border flex items-center gap-1"
            title={`Assert SubClassOf / Type ${pendingDrop.targetStratum.defaultSuperClassIri}`}
          >
            <Check size={11} strokeWidth={1.5} className="text-status-warn" />
            <span>{`Assert SubClassOf ${superLabel}`}</span>
          </button>
        )}
        <button
          type="button"
          data-testid="stratum-drop-pin-annotation-btn"
          onClick={() => onPinAnnotation(pendingDrop)}
          className="h-[22px] px-2 rounded-[2px] text-[11px] font-medium bg-surface-1 hover:bg-surface-2 text-primary border border-subtle flex items-center gap-1"
          title="Pin stratum via leurn:stratum annotation assertion"
        >
          <Pin size={11} strokeWidth={1.5} />
          <span>Pin Stratum Annotation</span>
        </button>
        <button
          type="button"
          data-testid="stratum-drop-dismiss-btn"
          onClick={onDismiss}
          className="h-[22px] px-2 rounded-[2px] text-[11px] font-medium text-secondary hover:text-primary hover:bg-surface-2 flex items-center gap-1"
        >
          <X size={11} strokeWidth={1.5} />
          <span>Dismiss</span>
        </button>
      </div>
    </div>
  );
};

export interface CrossStratumViolationBannerProps {
  alert: CrossStratumAlert | null;
  onDismiss: () => void;
}

export const CrossStratumViolationBanner: React.FC<CrossStratumViolationBannerProps> = ({
  alert,
  onDismiss,
}) => {
  if (!alert) return null;

  return (
    <div
      data-testid="cross-stratum-violation-banner"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="h-[28px] min-h-[28px] px-2.5 bg-status-avoid-bg border-b border-status-avoid-border text-status-avoid flex items-center justify-between gap-2 shrink-0 rounded-none text-[11.5px]"
    >
      <div
        className="flex items-center gap-1.5 min-w-0"
        title={`${alert.sourceLabel} -> ${alert.predicateLabel} -> ${alert.targetLabel}: ${alert.message}`}
      >
        <AlertTriangle size={13} strokeWidth={1.5} className="shrink-0" />
        <span className="font-semibold shrink-0">Cross-Stratum Guardrail:</span>
        <span className="truncate">
          {`${alert.sourceLabel} -> ${alert.predicateLabel} -> ${alert.targetLabel} · ${alert.message}`}
        </span>
      </div>
      <button
        type="button"
        data-testid="cross-stratum-dismiss-btn"
        onClick={onDismiss}
        className="h-[22px] px-1.5 rounded-[2px] text-[11px] font-medium hover:bg-surface-1 flex items-center gap-1 shrink-0"
      >
        <X size={11} strokeWidth={1.5} />
        <span>Dismiss</span>
      </button>
    </div>
  );
};

export interface StratifiedSvgUnderlayProps {
  bands: StratumBandGeometry[];
  layoutMode: 'strata-2d' | 'cutaway-25d';
  zSpread: number;
  tokens: PrioryThemeTokens;
  highlightedStratumId?: string | null;
  hoveredStratumId?: string | null;
  isolatedStratumId?: string | null;
}

export const StratifiedSvgUnderlay: React.FC<StratifiedSvgUnderlayProps> = ({
  bands,
  layoutMode,
  zSpread,
  tokens,
  highlightedStratumId,
  hoveredStratumId,
  isolatedStratumId,
}) => {
  if (bands.length === 0) return null;

  if (layoutMode === 'strata-2d') {
    return (
      <g data-testid="stratified-svg-underlay-2d" pointerEvents="none">
        {bands.map((band, idx) => {
          const sigilColor = getStratumColor(band.stratum.sigilKind, tokens);
          const isHighlighted = highlightedStratumId === band.stratum.id;
          const isHovered = hoveredStratumId === band.stratum.id;
          const isSolo = isolatedStratumId === band.stratum.id;
          const isDimmed = Boolean(isolatedStratumId && !isSolo);
          const fill = idx % 2 === 0 ? tokens.bgSurface1 : tokens.bgCanvas;
          const countLabel = `${band.nodeIds.length}`;

          return (
            <g key={band.stratum.id} opacity={isDimmed ? 0.38 : 1}>
              {/* Flat Swimlane Container */}
              <rect
                x={band.x}
                y={band.y}
                width={band.width}
                height={band.height}
                rx={0}
                fill={fill}
                fillOpacity={isHovered || isSolo ? 0.88 : 0.74}
                stroke={
                  isHighlighted
                    ? tokens.accentPrimary
                    : isHovered || isSolo
                    ? sigilColor
                    : tokens.borderSubtle
                }
                strokeWidth={isHighlighted || isHovered || isSolo ? 1.5 : 1}
              />
              {/* 26px Flat Header Strip */}
              <rect
                x={band.x}
                y={band.y}
                width={band.width}
                height={26}
                rx={0}
                fill={tokens.bgSurface2}
                fillOpacity={0.92}
              />
              <line
                x1={band.x}
                y1={band.y + 26}
                x2={band.x + band.width}
                y2={band.y + 26}
                stroke={tokens.borderSubtle}
                strokeWidth={1}
              />
              {/* 2px Left Accent Bar */}
              <rect
                x={band.x}
                y={band.y}
                width={2}
                height={band.height}
                rx={0}
                fill={sigilColor}
              />
              {/* Inline SVG Sigil */}
              <SvgInlineSigil
                kind={band.stratum.sigilKind}
                color={sigilColor}
                x={band.x + 10}
                y={band.y + 7}
              />
              {/* Short Tag + Title */}
              <text
                x={band.x + 28}
                y={band.y + 17}
                fill={sigilColor}
                fontSize="11"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                fontWeight="700"
                letterSpacing="0.03em"
              >
                {band.stratum.shortTag}
                <tspan fill={tokens.textPrimary} fontWeight="600" dx="8">
                  {band.stratum.title}
                </tspan>
              </text>
              {/* Right-Aligned Tabular Entity Count */}
              <text
                x={band.x + band.width - 12}
                y={band.y + 17}
                textAnchor="end"
                fill={tokens.textMuted}
                fontSize="11"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                fontWeight="600"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {countLabel}
              </text>
            </g>
          );
        })}
      </g>
    );
  }

  // 3D Volumetric Cutaway fallback (when rendered inside unified non-interleaved SVG)
  const orderedForPaint = [...bands].sort((a, b) => a.zElevation - b.zElevation);
  const cam = { ...DEFAULT_CAMERA_3D, zSpread };

  return (
    <g data-testid="stratified-svg-underlay-25d" pointerEvents="none">
      {orderedForPaint.map((band, idx) => {
        const slab = projectDeckSlab3D(band, cam);
        const sigilColor = getStratumColor(band.stratum.sigilKind, tokens);
        const isHighlighted = highlightedStratumId === band.stratum.id;
        const plateFill = idx % 2 === 0 ? tokens.bgSurface1 : tokens.bgSurface2;
        const plaqueText = `${band.stratum.shortTag} · ${band.nodeIds.length}`;
        const plaqueW = Math.max(128, Math.round(plaqueText.length * 6.5 + 32));

        return (
          <g key={band.stratum.id}>
            {slab.sideWalls.map((wall, wIdx) => (
              <polygon
                key={`wall_${wIdx}`}
                points={wall.pointsAttr}
                fill={wall.tone === 'front' ? tokens.bgSurface2 : tokens.bgSurface3}
                fillOpacity={0.92}
                stroke={tokens.borderStrong}
                strokeWidth={1}
              />
            ))}
            <polygon
              points={slab.topPointsAttr}
              fill={plateFill}
              fillOpacity={0.8}
              stroke={isHighlighted ? tokens.accentPrimary : tokens.borderStrong}
              strokeWidth={isHighlighted ? 1.75 : 1.15}
            />
            {slab.gridLines.map((gl, gIdx) => (
              <line
                key={`g_${gIdx}`}
                x1={gl.p0.x}
                y1={gl.p0.y}
                x2={gl.p1.x}
                y2={gl.p1.y}
                stroke={tokens.borderSubtle}
                strokeWidth={0.8}
                opacity={0.6}
              />
            ))}
            {slab.sideWalls.map((wall, wIdx) => (
              <line
                key={`lip_${wIdx}`}
                x1={wall.points[0].x}
                y1={wall.points[0].y}
                x2={wall.points[1].x}
                y2={wall.points[1].y}
                stroke={sigilColor}
                strokeWidth={2.5}
                strokeLinecap="square"
              />
            ))}
            <g transform={`translate(${slab.plaqueAnchor.x + 8}, ${slab.plaqueAnchor.y - 26})`}>
              <rect
                x={0}
                y={0}
                width={plaqueW}
                height={22}
                rx={2}
                fill={tokens.bgSurface1}
                stroke={isHighlighted ? tokens.accentPrimary : tokens.borderStrong}
                strokeWidth={1}
              />
              <rect x={0} y={0} width={2} height={22} rx={0} fill={sigilColor} />
              <SvgInlineSigil kind={band.stratum.sigilKind} color={sigilColor} x={8} y={5} />
              <text
                x={24}
                y={14.5}
                fill={tokens.textPrimary}
                fontSize="11"
                fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                fontWeight="600"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {plaqueText}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
};

export interface Stratified3DFoundationSvgProps {
  decks: StratumBandGeometry[];
  camera3D: Camera3DState;
  tokens: PrioryThemeTokens;
  zIndex?: number;
}

export const Stratified3DFoundationSvg: React.FC<Stratified3DFoundationSvgProps> = ({
  decks,
  camera3D,
  tokens,
  zIndex = 4,
}) => {
  const foundation = projectFoundation3D(decks, camera3D);
  if (!foundation) return null;

  return (
    <svg
      data-testid="stratified-3d-foundation-svg"
      viewBox="-2800 -2800 5600 5600"
      style={{
        position: 'absolute',
        left: -2800,
        top: -2800,
        width: 5600,
        height: 5600,
        overflow: 'visible',
        zIndex,
        pointerEvents: 'none',
      }}
    >
      {/* Base Datum Plinth at z = -52 */}
      <polygon
        points={foundation.plinthPointsAttr}
        fill={tokens.bgSurface2}
        fillOpacity={0.22}
        stroke={tokens.borderStrong}
        strokeWidth={1}
        strokeDasharray="5,4"
      />
      {/* Corner Z-columns (back dashed + leftmost graduated elevation axis) */}
      {foundation.columns.map((col) => (
        <g key={`fcol_${col.cornerIndex}`}>
          {col.isBackColumn && (
            <line
              x1={col.bottom.x}
              y1={col.bottom.y}
              x2={col.top.x}
              y2={col.top.y}
              stroke={tokens.borderStrong}
              strokeWidth={1}
              strokeDasharray="3,4"
              opacity={0.48}
            />
          )}
          {col.ticks.map((tk, tIdx) => (
            <g key={`ztick_${col.cornerIndex}_${tIdx}`}>
              <line
                x1={tk.x1}
                y1={tk.y1}
                x2={tk.x2}
                y2={tk.y2}
                stroke={tokens.borderStrong}
                strokeWidth={tk.label ? 1.25 : 0.85}
                opacity={tk.label ? 0.85 : 0.5}
              />
              {tk.label && (
                <text
                  x={tk.x1 - 5}
                  y={tk.y1 + 3.5}
                  textAnchor="end"
                  fill={tokens.textMuted}
                  fontSize="11.5"
                  fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                  fontWeight="600"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {tk.label}
                </text>
              )}
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
};

export interface Stratified3DForegroundColumnsSvgProps {
  decks: StratumBandGeometry[];
  camera3D: Camera3DState;
  tokens: PrioryThemeTokens;
}

export const Stratified3DForegroundColumnsSvg: React.FC<Stratified3DForegroundColumnsSvgProps> = ({
  decks,
  camera3D,
  tokens,
}) => {
  const foundation = projectFoundation3D(decks, camera3D);
  if (!foundation) return null;

  return (
    <g data-testid="stratified-3d-fg-columns" pointerEvents="none">
      {foundation.columns
        .filter((col) => !col.isBackColumn)
        .map((col) => (
          <line
            key={`fgcol_${col.cornerIndex}`}
            x1={col.bottom.x}
            y1={col.bottom.y}
            x2={col.top.x}
            y2={col.top.y}
            stroke={tokens.borderStrong}
            strokeWidth={0.95}
            opacity={0.42}
          />
        ))}
    </g>
  );
};

export interface Stratified3DDeckSvgProps {
  deck: StratumBandGeometry;
  nodesOnDeck: GraphNode[];
  camera3D: Camera3DState;
  tokens: PrioryThemeTokens;
  portals?: PortalRing3D[];
  highlighted?: boolean;
  isHovered?: boolean;
  isSolo?: boolean;
  isDimmed?: boolean;
  isDark?: boolean;
  viewportZoom?: number;
  compactPlaque?: boolean;
  onToggleSolo?: (stratumId: string) => void;
  zIndex: number;
}

export const Stratified3DDeckSvg: React.FC<Stratified3DDeckSvgProps> = ({
  deck,
  nodesOnDeck,
  camera3D,
  tokens,
  portals = [],
  highlighted = false,
  isHovered = false,
  isSolo = false,
  isDimmed = false,
  isDark = false,
  viewportZoom = 1,
  compactPlaque = false,
  onToggleSolo,
  zIndex,
}) => {
  const slab = projectDeckSlab3D(deck, camera3D, nodesOnDeck);
  const sigilColor = getStratumColor(deck.stratum.sigilKind, tokens);
  const shortPlaque = `${deck.stratum.shortTag} · ${deck.nodeIds.length}`;
  const plaqueW = Math.max(120, Math.round(shortPlaque.length * 7.2 + 32));
  const basePlateOpacity = isDimmed
    ? 0.02
    : isSolo
    ? isDark
      ? 0.78
      : 0.76
    : isHovered
    ? isDark
      ? 0.28
      : 0.3
    : isDark
    ? 0.16
    : 0.18;
  const sigilWashOpacity = isDimmed
    ? 0.01
    : isSolo
    ? isDark
      ? 0.14
      : 0.1
    : isHovered
    ? isDark
      ? 0.17
      : 0.13
    : isDark
    ? 0.11
    : 0.08;
  const wallOpacity = isDimmed ? 0.08 : 0.96;
  const plaqueScale = compactPlaque
    ? Math.round(Math.max(0.95, Math.min(1.18, 0.68 / Math.max(0.32, viewportZoom))) * 100) / 100
    : Math.round(Math.max(1, Math.min(1.65, 0.72 / Math.max(0.28, viewportZoom))) * 100) / 100;

  return (
    <svg
      data-testid={`stratified-3d-deck-${deck.stratum.id}`}
      viewBox="-2800 -2800 5600 5600"
      style={{
        position: 'absolute',
        left: -2800,
        top: -2800,
        width: 5600,
        height: 5600,
        overflow: 'visible',
        zIndex,
        pointerEvents: 'none',
      }}
    >
      {/* Extruded 3D Side Skirts (camera-facing faces only) */}
      {slab.sideWalls.map((wall, wIdx) => (
        <polygon
          key={`wall_${deck.stratum.id}_${wIdx}`}
          points={wall.pointsAttr}
          fill={wall.tone === 'front' ? tokens.bgSurface2 : tokens.bgSurface3}
          fillOpacity={wallOpacity}
          stroke={isSolo || isHovered ? sigilColor : tokens.borderStrong}
          strokeWidth={isSolo || isHovered ? 1.5 : 1.15}
        />
      ))}

      {/* Top Deck Base Plate */}
      <polygon
        points={slab.topPointsAttr}
        fill={tokens.bgSurface1}
        fillOpacity={basePlateOpacity}
        stroke={
          highlighted
            ? tokens.accentPrimary
            : isSolo || isHovered
            ? sigilColor
            : tokens.borderStrong
        }
        strokeWidth={highlighted || isSolo ? 2 : isHovered ? 1.8 : 1.35}
      />

      {/* Canonical BFO Sigil Tonal Wash */}
      <polygon
        points={slab.topPointsAttr}
        fill={sigilColor}
        fillOpacity={sigilWashOpacity}
        stroke="none"
      />

      {/* Perspective Interior Structural Floor Grid */}
      {slab.gridLines.map((gl, gIdx) => (
        <line
          key={`grid_${deck.stratum.id}_${gIdx}`}
          x1={gl.p0.x}
          y1={gl.p0.y}
          x2={gl.p1.x}
          y2={gl.p1.y}
          stroke={tokens.borderSubtle}
          strokeWidth={0.95}
          opacity={isDimmed ? 0.06 : isHovered ? 0.85 : 0.72}
        />
      ))}

      {/* Leading Semantic Rim Highlight along Camera-Facing Top Edges */}
      {slab.sideWalls.map((wall, wIdx) => (
        <line
          key={`rim_${deck.stratum.id}_${wIdx}`}
          x1={wall.points[0].x}
          y1={wall.points[0].y}
          x2={wall.points[1].x}
          y2={wall.points[1].y}
          stroke={sigilColor}
          strokeWidth={isHovered && !isDimmed ? 4 : 3.25}
          strokeLinecap="square"
          opacity={isDimmed ? 0.14 : 1}
        />
      ))}

      {/* Piercing Cross-Stratum Portal Rings landing on this Deck */}
      {portals.map((ring, rIdx) => (
        <g key={`portal_${deck.stratum.id}_${rIdx}`} opacity={isDimmed ? 0.18 : 0.85}>
          <ellipse
            cx={ring.x}
            cy={ring.y}
            rx={ring.rx}
            ry={ring.ry}
            fill={tokens.bgCanvas}
            fillOpacity={0.65}
            stroke={tokens.accentEntail}
            strokeWidth={1.3}
          />
          <circle cx={ring.x} cy={ring.y} r={2.2} fill={tokens.accentEntail} />
        </g>
      ))}

      {/* Floor Footprint Pads & 12px Vertical Card Pedestals */}
      {slab.nodePads.map((pad) => (
        <g key={`pad_${pad.nodeId}`} opacity={isDimmed ? 0.14 : 0.94}>
          <polygon
            points={pad.pointsAttr}
            fill={sigilColor}
            fillOpacity={0.12}
            stroke={sigilColor}
            strokeOpacity={0.55}
            strokeWidth={1}
          />
          <line
            x1={pad.anchor.x}
            y1={pad.anchor.y}
            x2={pad.stemTop.x}
            y2={pad.stemTop.y}
            stroke={sigilColor}
            strokeWidth={1.5}
          />
          <circle
            cx={pad.anchor.x}
            cy={pad.anchor.y}
            r={3}
            fill={sigilColor}
            stroke={tokens.bgSurface1}
            strokeWidth={1.1}
          />
        </g>
      ))}

      {/* Inset Front-Left Corner Stratum Badge (never overhangs or clips off viewport edges) */}
      <g
        data-stratum-plaque="true"
        data-testid={`stratum-plaque-${deck.stratum.id}`}
        pointerEvents="all"
        style={{ cursor: onToggleSolo ? 'pointer' : 'default' }}
        opacity={isDimmed ? 0.22 : 0.94}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onToggleSolo?.(deck.stratum.id);
        }}
        transform={`translate(${slab.plaqueAnchor.x}, ${slab.plaqueAnchor.y}) scale(${plaqueScale}) translate(${compactPlaque ? 10 : 8}, ${compactPlaque ? -34 : -28})`}
      >
        <title>{`${deck.stratum.title} (${deck.nodeIds.length} entities) — Click anywhere on slab to focus floor`}</title>
        <rect
          x={0}
          y={0}
          width={plaqueW}
          height={24}
          rx={2}
          fill={isSolo || isHovered ? tokens.bgSurface2 : tokens.bgSurface1}
          stroke={isSolo || isHovered || highlighted ? sigilColor : tokens.borderStrong}
          strokeWidth={isSolo || isHovered ? 1.6 : 1.2}
        />
        <rect x={0} y={0} width={2.5} height={24} rx={0} fill={sigilColor} />
        <SvgInlineSigil kind={deck.stratum.sigilKind} color={sigilColor} x={7} y={6} />
        <text
          x={23}
          y={16}
          fill={tokens.textPrimary}
          fontSize="11.5"
          fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
          fontWeight={isSolo || isHovered ? '700' : '600'}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {shortPlaque}
        </text>
      </g>
    </svg>
  );
};
