/**
 * Read-only interactive Ontology Canvas component adhering to the Priory UI & Workbench Specification.
 * Renders SVG underlay + physics-routed Bezier edges + crisp DOM entity cards +
 * 2D/3D Stratified Architecture decks + Defined Class & Disjointness Axiom Lenses.
 * Zero authoring, mutation, or floating-dock chrome.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Hand,
  Maximize2,
  Minus,
  Orbit,
  Plus,
  RotateCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BUILT_IN_STRATUM_PROFILES,
  detectBestStratumProfile,
  type EntityType,
  type Ontology,
  type StratumDefinition,
  type StratumProfile,
} from '@leurn/core';
import {
  PriorySigil,
  readPrioryThemeTokens,
  resolveBfoSigilKind,
} from './PriorySemiotics.js';
import { getEntityStyling } from './entityColors.js';
import { formatCurie } from './curieFormat.js';
import { buildOntologyGraph } from './graphBuilder.js';
import {
  CAMERA_3D_PRESETS,
  DEFAULT_CAMERA_3D,
  compute3DEdgeCurve,
  computeDeckFocusBounds2D,
  computeSlabPiercePortals,
  layoutGravitationalFocus,
  layoutHierarchicalDAG,
  layoutRadial,
  layoutStratified3D,
  layoutStratifiedReality,
  panCamera3DByAxes,
  reprojectStratified3DNodes,
  type Camera3DState,
  type GraphEdge,
  type GraphNode,
  type StratumBandGeometry,
} from './layout.js';
import {
  computeGravitationalDependencySubgraph,
  extractNeighborhood,
  type DependencyNodeMeta,
} from './graphScope.js';
import {
  computeEdgeFanAndBow,
  computePhysicsEdgeCurve,
  formatCleanEdgeLabel,
  projectWorldPointToEdgeBend,
  relaxGraphWithEdgePhysics,
  solveEdgeLabelPositions,
  type EdgeLabelPlacement,
  type ManualEdgeRoute,
  type PhysicsEdgeCurve,
} from './edgePhysics.js';
import {
  Stratified3DDeckSvg,
  Stratified3DForegroundColumnsSvg,
  Stratified3DFoundationSvg,
  StratifiedSvgUnderlay,
  findStratumBandAtPoint,
} from './StratifiedOverlay.js';
import {
  exportSvgToPngBlob,
  generateCleanDiagramSvg,
  generateMermaidFlowchart,
  generateOntologyGlossaryCsv,
  generateOntologyMarkdownSummary,
} from './diagramExport.js';
import {
  AxiomLensSvgOverlay,
  DefinedLensBar,
  computeDefinedClassLensEvaluations,
  computeDisjointnessBarriers,
  type DisjointnessBarrierInfo,
} from './AxiomLensOverlay.js';
import {
  PaperReliefBackdrop,
  type PaperReliefMode,
} from './PaperReliefBackdrop.js';

export type ViewerLayoutMode =
  | 'dag-tb'
  | 'dag-lr'
  | 'radial'
  | 'strata-2d'
  | 'cutaway-25d';

export type ViewerCanvasScope = 'full' | 'subgraph' | 'gravity';

export interface ViewerOntologyCanvasProps {
  ontology: Ontology;
  selectedEntityIri: string | null;
  onSelectEntity: (iri: string | null, type?: EntityType) => void;
  layoutMode: ViewerLayoutMode;
  onChangeLayoutMode: (mode: ViewerLayoutMode) => void;
  theme: 'day' | 'night';
  definedLensClassIri?: string | null;
  onChangeDefinedLensClassIri?: (iri: string | null) => void;
  ontologyKey?: string;
  focusRequest?: { iri: string; seq: number } | null;
  missingDefHighlightIris?: ReadonlySet<string> | null;
  markSrc?: string;
}

type CanvasPopoverKind = 'camera3d' | 'display' | 'export' | null;

const LARGE_GRAPH_NODE_THRESHOLD = 120;
const PHYSICS_BYPASS_NODE_THRESHOLD = 120;
const PHYSICS_BYPASS_EDGE_THRESHOLD = 260;

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 3.0;
const SVG_EXTENT = 4800;
const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif";

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

function formatEdgeBadgeGlyph(edge: GraphEdge): string {
  if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') return '⊑';
  if (edge.type === 'equivalentTo') return '≡';
  if (edge.type === 'disjointWith') return '⊥';
  if (edge.type === 'type') return '∈';
  const lbl = edge.label?.trim() || 'rel';
  if (edge.quantifier === 'some') return `∃ ${lbl}`;
  if (edge.quantifier === 'only') return `∀ ${lbl}`;
  if (edge.quantifier?.startsWith('min ')) return `≥${edge.quantifier.slice(4)} ${lbl}`;
  if (edge.quantifier?.startsWith('max ')) return `≤${edge.quantifier.slice(4)} ${lbl}`;
  if (edge.quantifier?.startsWith('exact ')) return `=${edge.quantifier.slice(6)} ${lbl}`;
  if (edge.quantifier === 'value') return `∋ ${lbl}`;
  if (edge.quantifier === 'domain->range') return `→ ${lbl}`;
  return formatCleanEdgeLabel(edge).text || lbl;
}

function describeEdgePlainEnglish(
  edge: GraphEdge,
  sourceLabel: string,
  targetLabel: string
): string {
  const lbl = edge.label?.trim() || 'relates to';
  if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') {
    return `${sourceLabel} is a subtype of ${targetLabel} (subClassOf ⊑)`;
  }
  if (edge.type === 'equivalentTo') {
    return `${sourceLabel} is logically equivalent to ${targetLabel} (≡)`;
  }
  if (edge.type === 'type') {
    return `${sourceLabel} is an instance of ${targetLabel} (rdf:type ∈)`;
  }
  if (edge.quantifier === 'some') {
    return `Every ${sourceLabel} has at least one "${lbl}" link to ${targetLabel} (∃ some)`;
  }
  if (edge.quantifier === 'only') {
    return `All "${lbl}" links from ${sourceLabel} go only to ${targetLabel} (∀ only)`;
  }
  if (edge.quantifier === 'domain->range') {
    return `Property "${lbl}" maps domain ${sourceLabel} → range ${targetLabel}`;
  }
  if (edge.quantifier?.startsWith('min ')) {
    return `${sourceLabel} has at least ${edge.quantifier.slice(4)} "${lbl}" link(s) to ${targetLabel}`;
  }
  if (edge.quantifier?.startsWith('max ')) {
    return `${sourceLabel} has at most ${edge.quantifier.slice(4)} "${lbl}" link(s) to ${targetLabel}`;
  }
  if (edge.quantifier?.startsWith('exact ')) {
    return `${sourceLabel} has exactly ${edge.quantifier.slice(6)} "${lbl}" link(s) to ${targetLabel}`;
  }
  return `${sourceLabel} — ${lbl} → ${targetLabel}`;
}

function resolveStratumProfile(profileId: string): StratumProfile {
  return (
    BUILT_IN_STRATUM_PROFILES.find((p) => p.id === profileId) ??
    BUILT_IN_STRATUM_PROFILES[0]
  );
}

function getStratumFloorBadge(stratum: StratumDefinition): string {
  const token = (stratum.shortTag || stratum.title || '').split(/[\s·]+/)[0];
  return token ? token.slice(0, 6) : `L${stratum.order + 1}`;
}

function getProfileMenuLabel(profile: StratumProfile): string {
  if (profile.id === 'bfo-2020-3d') return 'BFO 2020 (3D)';
  if (profile.id === 'ies4-boro-4d') return 'IES4 / BORO (4D)';
  return profile.label;
}

function buildExportFileStem(ontology: Ontology): string {
  const raw = ontology.iri || 'ontology';
  const tail = raw.split(/[#/]/).filter(Boolean).pop() || 'ontology';
  const clean = tail
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');
  return clean || 'ontology';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface TransformState {
  x: number;
  y: number;
  zoom: number;
}

interface DragState {
  kind: 'pan' | 'orbit' | 'pan-z' | 'node' | 'edge-label' | 'edge-bend';
  startClientX: number;
  startClientY: number;
  startTransformX: number;
  startTransformY: number;
  startCamera: Camera3DState;
  nodeId?: string;
  startNodeX?: number;
  startNodeY?: number;
  edgeId?: string;
  edgePropertyIri?: string;
  startOffsetX?: number;
  startOffsetY?: number;
  edgeSx?: number;
  edgeSy?: number;
  edgeTx?: number;
  edgeTy?: number;
  hasMoved: boolean;
}

interface TouchGestureState {
  kind: 'pan' | 'orbit' | 'pinch';
  startClientX: number;
  startClientY: number;
  startTransformX: number;
  startTransformY: number;
  startZoom: number;
  startCamera: Camera3DState;
  startDist: number;
  startMidX: number;
  startMidY: number;
}

const MINIMAP_W = 192;
const MINIMAP_H = 128;
const VIEWER_DEFAULT_CAMERA_3D: Camera3DState = {
  ...DEFAULT_CAMERA_3D,
  pitchDeg: 29,
  zSpread: 470,
};

export const ViewerOntologyCanvas: React.FC<ViewerOntologyCanvasProps> = ({
  ontology,
  selectedEntityIri,
  onSelectEntity,
  layoutMode,
  onChangeLayoutMode,
  theme,
  definedLensClassIri = null,
  onChangeDefinedLensClassIri,
  ontologyKey,
  focusRequest = null,
  missingDefHighlightIris = null,
  markSrc = './leurn-mark.png',
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [viewportMeasured, setViewportMeasured] = useState(false);
  const [transform, setTransform] = useState<TransformState>({ x: 0, y: 0, zoom: 0.85 });
  const transformRef = useRef<TransformState>(transform);
  transformRef.current = transform;

  // Scope & display toggles (streamlined defaults)
  const [scope, setScope] = useState<ViewerCanvasScope>('full');
  const [subgraphHops, setSubgraphHops] = useState<1 | 2 | 3>(1);
  const [gravityRootIri, setGravityRootIri] = useState<string | null>(null);
  const [showIndividuals, setShowIndividuals] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showDisjointness, setShowDisjointness] = useState(true);
  const [showObjectPropertyEdges, setShowObjectPropertyEdges] = useState(true);
  const [showSubClassEdges, setShowSubClassEdges] = useState(true);
  const [edgePhysicsEnabled, setEdgePhysicsEnabled] = useState(true);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredBarrier, setHoveredBarrier] = useState<DisjointnessBarrierInfo | null>(null);
  const [selectedBarrier, setSelectedBarrier] = useState<DisjointnessBarrierInfo | null>(null);
  const [manualEdgeLabelOffsets, setManualEdgeLabelOffsets] = useState<
    Record<string, { dx: number; dy: number }>
  >({});
  const [manualEdgeRoutes, setManualEdgeRoutes] = useState<Record<string, ManualEdgeRoute>>({});
  const [radialRootIri, setRadialRootIri] = useState<string | null>(null);
  const [hoveredStratumId, setHoveredStratumId] = useState<string | null>(null);
  const [copiedIri, setCopiedIri] = useState<string | null>(null);
  const [openPopover, setOpenPopover] = useState<CanvasPopoverKind>(null);
  const [exportStatus, setExportStatus] = useState<'idle' | 'copied' | 'copied-md' | 'exporting' | 'error'>('idle');
  const [largeGraphBannerDismissed, setLargeGraphBannerDismissed] = useState(false);

  const cameraPopoverRef = useRef<HTMLDivElement>(null);
  const displayPopoverRef = useRef<HTMLDivElement>(null);
  const exportPopoverRef = useRef<HTMLDivElement>(null);
  const pendingFocusIriRef = useRef<string | null>(null);
  const lastProcessedFocusSeqRef = useRef<number | null>(null);
  const panAnimRafRef = useRef<number | null>(null);
  const touchRef = useRef<TouchGestureState | null>(null);

  // Non-mutating manual visual card positions (2D only)
  const [manualPositions, setManualPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});

  // Stratification & 3D Camera state
  const detectedProfile = useMemo(() => detectBestStratumProfile(ontology), [ontology]);
  const [activeProfileId, setActiveProfileId] = useState<string>(detectedProfile.id);
  const [isolatedStratumId, setIsolatedStratumId] = useState<string | null>(null);
  const [camera3D, setCamera3D] = useState<Camera3DState>({ ...VIEWER_DEFAULT_CAMERA_3D });
  const [dragMode3D, setDragMode3D] = useState<'orbit' | 'pan'>('orbit');
  const [isAutoOrbiting, setIsAutoOrbiting] = useState(false);
  const [edgeVisibility3D, setEdgeVisibility3D] = useState<'smart' | 'cross' | 'all'>('smart');
  const [reliefMode, setReliefMode] = useState<PaperReliefMode>('embossed');

  const activeProfile = useMemo(
    () => resolveStratumProfile(activeProfileId),
    [activeProfileId]
  );

  // Dragging & hover-stabilization refs
  const dragRef = useRef<DragState | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const [isDragging, setIsDragging] = useState(false);
  const hoverEdgeClearRafRef = useRef<number | null>(null);
  const hoverBarrierClearRafRef = useRef<number | null>(null);
  const lastValidNodeIriRef = useRef<string | null>(null);
  const lastRestLabelOffsetsRef = useRef<
    Map<string, { dxFromMid: number; dyFromMid: number; width: number; height: number; displaced: boolean }>
  >(new Map());
  const lastAutoFitKeyRef = useRef<string>('');
  const userAdjustedCameraRef = useRef<boolean>(false);
  const lastFittedViewportRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  const enterEdgeHover = useCallback((edgeId: string) => {
    if (isDraggingRef.current) return;
    if (hoverEdgeClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(hoverEdgeClearRafRef.current);
      hoverEdgeClearRafRef.current = null;
    }
    setHoveredEdgeId((cur) => (cur === edgeId ? cur : edgeId));
  }, []);

  const leaveEdgeHover = useCallback((edgeId: string) => {
    if (isDraggingRef.current) return;
    if (hoverEdgeClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(hoverEdgeClearRafRef.current);
      hoverEdgeClearRafRef.current = null;
    }
    if (typeof requestAnimationFrame === 'function') {
      hoverEdgeClearRafRef.current = requestAnimationFrame(() => {
        hoverEdgeClearRafRef.current = null;
        if (!isDraggingRef.current) {
          setHoveredEdgeId((cur) => (cur === edgeId ? null : cur));
        }
      });
    } else {
      setHoveredEdgeId((cur) => (cur === edgeId ? null : cur));
    }
  }, []);

  const handleBarrierHover = useCallback((barrier: DisjointnessBarrierInfo | null) => {
    if (isDraggingRef.current) return;
    if (hoverBarrierClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(hoverBarrierClearRafRef.current);
      hoverBarrierClearRafRef.current = null;
    }
    if (barrier) {
      setHoveredBarrier((cur) => (cur?.id === barrier.id ? cur : barrier));
      return;
    }
    if (typeof requestAnimationFrame === 'function') {
      hoverBarrierClearRafRef.current = requestAnimationFrame(() => {
        hoverBarrierClearRafRef.current = null;
        if (!isDraggingRef.current) {
          setHoveredBarrier(null);
        }
      });
    } else {
      setHoveredBarrier(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (hoverEdgeClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(hoverEdgeClearRafRef.current);
      }
      if (hoverBarrierClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(hoverBarrierClearRafRef.current);
      }
    };
  }, []);

  // Build full read-only graph model
  const fullGraph = useMemo(
    () =>
      buildOntologyGraph(ontology, {
        showIndividuals,
        showDetails,
        compact: true,
      }),
    [ontology, showIndividuals, showDetails]
  );

  // Reset profile, visual offsets & apply large-ontology Focus guardrail when ontology changes
  const effectiveOntKey = ontologyKey ?? ontology.iri ?? 'default';
  useEffect(() => {
    setActiveProfileId(detectBestStratumProfile(ontology).id);
    setManualPositions({});
    setManualEdgeLabelOffsets({});
    setManualEdgeRoutes({});
    setRadialRootIri(null);
    lastValidNodeIriRef.current = null;
    lastRestLabelOffsetsRef.current.clear();
    setSelectedEdgeId(null);
    setHoveredEdgeId(null);
    setSelectedBarrier(null);
    setHoveredBarrier(null);
    setIsolatedStratumId(null);
    setLargeGraphBannerDismissed(false);
    lastAutoFitKeyRef.current = '';

    if (fullGraph.nodes.length > LARGE_GRAPH_NODE_THRESHOLD) {
      let anchor: string | null =
        selectedEntityIri && fullGraph.nodes.some((n) => n.id === selectedEntityIri)
          ? selectedEntityIri
          : null;
      if (!anchor) {
        const degree = new Map<string, number>();
        for (const e of fullGraph.edges) {
          degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
          degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
        }
        let bestScore = -1;
        for (const n of fullGraph.nodes) {
          if (n.type !== 'Class') continue;
          const d = degree.get(n.id) ?? 0;
          if (d > bestScore) {
            bestScore = d;
            anchor = n.id;
          }
        }
        if (!anchor && fullGraph.nodes.length > 0) {
          anchor = fullGraph.nodes[0].id;
        }
      }
      setScope('subgraph');
      setSubgraphHops(2);
      setGravityRootIri(anchor);
    } else {
      setGravityRootIri(null);
      setScope('full');
    }
  }, [effectiveOntKey]);

  // Measure viewport via ResizeObserver
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        setViewportSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
        setViewportMeasured(true);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Optional 3D turntable spin
  useEffect(() => {
    if (!isAutoOrbiting || layoutMode !== 'cutaway-25d') return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      setCamera3D((prev) => ({
        ...prev,
        yawDeg: ((prev.yawDeg + dt * 14 + 180) % 360) - 180,
      }));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoOrbiting, layoutMode]);

  const tokens = useMemo(
    () => readPrioryThemeTokens(viewportRef.current, theme),
    [theme, viewportSize.width]
  );

  const fullNodeIdSet = useMemo(
    () => new Set(fullGraph.nodes.map((n) => n.id)),
    [fullGraph.nodes]
  );
  if (selectedEntityIri && fullNodeIdSet.has(selectedEntityIri)) {
    lastValidNodeIriRef.current = selectedEntityIri;
  }
  const activeAnchorNodeIri =
    gravityRootIri ??
    (selectedEntityIri && fullNodeIdSet.has(selectedEntityIri)
      ? selectedEntityIri
      : lastValidNodeIriRef.current);

  // Apply scope filter (Full | Subgraph | Gravity)
  const scopedGraph = useMemo(() => {
    const focusCenter = activeAnchorNodeIri;

    if (scope === 'subgraph' && focusCenter) {
      const sub = extractNeighborhood(
        fullGraph.nodes,
        fullGraph.edges,
        focusCenter,
        subgraphHops,
        { fallback: 'all' }
      );
      return {
        nodes: sub.nodes,
        edges: sub.edges,
        gravityMeta: null as ReadonlyMap<string, DependencyNodeMeta> | null,
      };
    }

    if (scope === 'gravity' && focusCenter) {
      const grav = computeGravitationalDependencySubgraph(
        focusCenter,
        fullGraph.nodes,
        fullGraph.edges,
        2
      );
      if (grav.nodes.length > 0) {
        return {
          nodes: grav.nodes,
          edges: grav.edges,
          gravityMeta: grav.metaByIri as ReadonlyMap<string, DependencyNodeMeta>,
        };
      }
    }

    return {
      nodes: fullGraph.nodes,
      edges: fullGraph.edges,
      gravityMeta: null as ReadonlyMap<string, DependencyNodeMeta> | null,
    };
  }, [fullGraph, scope, subgraphHops, activeAnchorNodeIri]);

  // Pin radial layout root when entering Radial mode so clicking cards/arrows never teleports the graph
  useEffect(() => {
    if (layoutMode !== 'radial') return;
    if (radialRootIri && scopedGraph.nodes.some((n) => n.id === radialRootIri)) return;
    const fallback =
      (activeAnchorNodeIri && scopedGraph.nodes.some((n) => n.id === activeAnchorNodeIri)
        ? activeAnchorNodeIri
        : scopedGraph.nodes[0]?.id) ?? null;
    if (fallback !== radialRootIri) {
      setRadialRootIri(fallback);
    }
  }, [layoutMode, radialRootIri, activeAnchorNodeIri, scopedGraph.nodes]);

  const effectiveRadialRootIri =
    (radialRootIri && scopedGraph.nodes.some((n) => n.id === radialRootIri)
      ? radialRootIri
      : activeAnchorNodeIri && scopedGraph.nodes.some((n) => n.id === activeAnchorNodeIri)
      ? activeAnchorNodeIri
      : scopedGraph.nodes[0]?.id) ?? undefined;

  const bypassPhysics =
    scopedGraph.nodes.length > PHYSICS_BYPASS_NODE_THRESHOLD ||
    scopedGraph.edges.length > PHYSICS_BYPASS_EDGE_THRESHOLD;
  const shouldUseEdgePhysics = edgePhysicsEnabled && !bypassPhysics;

  // Compute deterministic layout + bands/decks
  const layoutResult = useMemo(() => {
    const { nodes, edges, gravityMeta } = scopedGraph;
    if (nodes.length === 0) {
      return {
        nodes: [] as GraphNode[],
        bands: [] as StratumBandGeometry[],
        centerZ: 0,
      };
    }

    if (scope === 'gravity' && activeAnchorNodeIri) {
      const centerIri = activeAnchorNodeIri;
      const laidOut = layoutGravitationalFocus(centerIri, nodes, edges, gravityMeta ?? undefined);
      return {
        nodes: shouldUseEdgePhysics ? relaxGraphWithEdgePhysics(laidOut, edges) : laidOut,
        bands: [] as StratumBandGeometry[],
        centerZ: 0,
      };
    }

    if (layoutMode === 'strata-2d') {
      const res = layoutStratifiedReality(nodes, edges, ontology, activeProfile, null, {
        maxNodesPerSubRow: 4,
        compact: true,
      });
      return { nodes: res.nodes, bands: res.bands, centerZ: 0 };
    }

    if (layoutMode === 'cutaway-25d') {
      const res = layoutStratified3D(nodes, edges, ontology, activeProfile, camera3D);
      return { nodes: res.nodes, bands: res.decks, centerZ: res.centerZ };
    }

    if (layoutMode === 'radial') {
      const laidOut = layoutRadial(nodes, edges, effectiveRadialRootIri);
      return {
        nodes: shouldUseEdgePhysics ? relaxGraphWithEdgePhysics(laidOut, edges) : laidOut,
        bands: [] as StratumBandGeometry[],
        centerZ: 0,
      };
    }

    const laidOut = layoutHierarchicalDAG(
      nodes,
      edges,
      layoutMode === 'dag-lr' ? 'LR' : 'TB'
    );
    return {
      nodes: shouldUseEdgePhysics ? relaxGraphWithEdgePhysics(laidOut, edges) : laidOut,
      bands: [] as StratumBandGeometry[],
      centerZ: 0,
    };
  }, [
    scopedGraph,
    scope,
    activeAnchorNodeIri,
    effectiveRadialRootIri,
    layoutMode,
    ontology,
    activeProfile,
    shouldUseEdgePhysics,
    // In 3D mode, base layout depends on zSpread only; camera yaw/pitch/pan are reprojected cheaply below
    layoutMode === 'cutaway-25d' ? camera3D.zSpread : 0,
  ]);

  // Apply cheap 3D reprojection or non-mutating 2D manual drag positions
  const positionedNodes = useMemo<GraphNode[]>(() => {
    if (layoutMode === 'cutaway-25d') {
      return reprojectStratified3DNodes(layoutResult.nodes, layoutResult.bands, camera3D);
    }
    return layoutResult.nodes.map((node) => {
      const override = manualPositions[node.id];
      return override ? { ...node, x: override.x, y: override.y } : node;
    });
  }, [layoutMode, layoutResult.nodes, layoutResult.bands, camera3D, manualPositions]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, GraphNode>();
    for (const n of positionedNodes) map.set(n.id, n);
    return map;
  }, [positionedNodes]);

  // Compute world bounding box
  const worldBounds = useMemo(() => {
    if (positionedNodes.length === 0 && layoutResult.bands.length === 0) {
      return { minX: -200, minY: -150, maxX: 200, maxY: 150, width: 400, height: 300 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of positionedNodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    if (layoutMode === 'strata-2d') {
      for (const b of layoutResult.bands) {
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
      }
    }
    const pad = 28;
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
      width: Math.max(120, maxX - minX + pad * 2),
      height: Math.max(120, maxY - minY + pad * 2),
    };
  }, [positionedNodes, layoutResult.bands, layoutMode]);

  const cancelPanAnimation = useCallback(() => {
    if (panAnimRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(panAnimRafRef.current);
      panAnimRafRef.current = null;
    }
  }, []);

  useEffect(() => cancelPanAnimation, [cancelPanAnimation]);

  const animateToTransform = useCallback(
    (target: TransformState) => {
      cancelPanAnimation();
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced || typeof requestAnimationFrame !== 'function') {
        setTransform(target);
        return;
      }
      const start = { ...transformRef.current };
      const dx = target.x - start.x;
      const dy = target.y - start.y;
      const dz = target.zoom - start.zoom;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(dz) < 0.002) {
        setTransform(target);
        return;
      }
      const durationMs = 200;
      const startTs = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startTs) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        setTransform({
          x: start.x + dx * eased,
          y: start.y + dy * eased,
          zoom: start.zoom + dz * eased,
        });
        if (t < 1) {
          panAnimRafRef.current = requestAnimationFrame(step);
        } else {
          panAnimRafRef.current = null;
        }
      };
      panAnimRafRef.current = requestAnimationFrame(step);
    },
    [cancelPanAnimation]
  );

  // Close popovers on outside click
  useEffect(() => {
    if (openPopover === null) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        cameraPopoverRef.current?.contains(target) ||
        displayPopoverRef.current?.contains(target) ||
        exportPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpenPopover(null);
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [openPopover]);

  const fitBoundsToViewport = useCallback(
    (bounds: { minX: number; minY: number; maxX: number; maxY: number }) => {
      cancelPanAnimation();
      const bw = Math.max(120, bounds.maxX - bounds.minX);
      const bh = Math.max(120, bounds.maxY - bounds.minY);
      const padX = Math.min(28, viewportSize.width * 0.04);
      const padY = Math.min(28, viewportSize.height * 0.04);
      const availW = Math.max(100, viewportSize.width - padX * 2);
      const availH = Math.max(100, viewportSize.height - padY * 2);
      const zoom = clampZoom(Math.min(1.15, availW / bw, availH / bh));
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      lastFittedViewportRef.current = { w: viewportSize.width, h: viewportSize.height };
      setTransform({
        zoom,
        x: viewportSize.width / 2 - cx * zoom,
        y: viewportSize.height / 2 - cy * zoom,
      });
    },
    [cancelPanAnimation, viewportSize.width, viewportSize.height]
  );

  const fitToView = useCallback(() => {
    userAdjustedCameraRef.current = false;
    fitBoundsToViewport(worldBounds);
  }, [fitBoundsToViewport, worldBounds]);

  // Auto-fit when ontology, layout mode, scope, hops, or outer pane/window dimensions change
  const autoFitKey = `${effectiveOntKey}::${layoutMode}::${scope}::${subgraphHops}::${activeProfileId}`;
  useEffect(() => {
    if (positionedNodes.length === 0 || !viewportMeasured) return;
    const keyChanged = lastAutoFitKeyRef.current !== autoFitKey;
    const resizedMeaningfully =
      !userAdjustedCameraRef.current &&
      !isDraggingRef.current &&
      (Math.abs(viewportSize.width - lastFittedViewportRef.current.w) > 48 ||
        Math.abs(viewportSize.height - lastFittedViewportRef.current.h) > 80);
    if (keyChanged || resizedMeaningfully) {
      if (keyChanged) {
        lastAutoFitKeyRef.current = autoFitKey;
        userAdjustedCameraRef.current = false;
      }
      if (!pendingFocusIriRef.current) {
        fitBoundsToViewport(worldBounds);
      }
    }
  }, [
    autoFitKey,
    positionedNodes.length,
    viewportMeasured,
    viewportSize.width,
    viewportSize.height,
    worldBounds,
    fitBoundsToViewport,
  ]);

  // Zoom anchored at screen point
  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      cancelPanAnimation();
      const nextZoom = clampZoom(nextZoomRaw);
      const el = viewportRef.current;
      const rect = el?.getBoundingClientRect();
      const px =
        clientX !== undefined && rect ? clientX - rect.left : viewportSize.width / 2;
      const py =
        clientY !== undefined && rect ? clientY - rect.top : viewportSize.height / 2;

      setTransform((prev) => {
        const worldX = (px - prev.x) / prev.zoom;
        const worldY = (py - prev.y) / prev.zoom;
        return {
          zoom: nextZoom,
          x: px - worldX * nextZoom,
          y: py - worldY * nextZoom,
        };
      });
    },
    [cancelPanAnimation, viewportSize.width, viewportSize.height]
  );

  // Focus & center a specific node (used by double-click & F hotkey)
  const focusNode = useCallback(
    (nodeId: string, minZoom = 0.85, zoomBoostThreshold = 0.7) => {
      const n = nodeMap.get(nodeId);
      if (!n) return;
      const cx = n.x + n.width / 2;
      const cy = n.y + n.height / 2;
      const curZoom = transformRef.current.zoom;
      const nextZoom = clampZoom(curZoom < zoomBoostThreshold ? minZoom : curZoom);
      animateToTransform({
        zoom: nextZoom,
        x: viewportSize.width / 2 - cx * nextZoom,
        y: viewportSize.height / 2 - cy * nextZoom,
      });
    },
    [animateToTransform, nodeMap, viewportSize.width, viewportSize.height]
  );

  // React to explicit external focus requests (e.g. tree / search / inspector navigation)
  useEffect(() => {
    if (!focusRequest) return;
    if (lastProcessedFocusSeqRef.current === focusRequest.seq) return;
    lastProcessedFocusSeqRef.current = focusRequest.seq;

    const { iri } = focusRequest;
    const isIndividual =
      ontology.hasNamedIndividual(iri) || ontology.getEntity(iri)?.type === 'NamedIndividual';
    if (isIndividual && !showIndividuals) {
      setShowIndividuals(true);
    }
    if (scope !== 'full' && !scopedGraph.nodes.some((n) => n.id === iri)) {
      setGravityRootIri(iri);
    }
    pendingFocusIriRef.current = iri;
  }, [focusRequest, ontology, showIndividuals, scope, scopedGraph.nodes]);

  // Execute pending smooth pan once the requested node exists in positionedNodes
  useEffect(() => {
    const pendingIri = pendingFocusIriRef.current;
    if (!pendingIri) return;
    const targetNode = nodeMap.get(pendingIri);
    if (!targetNode) return;

    pendingFocusIriRef.current = null;
    if (
      isolatedStratumId &&
      (layoutMode === 'strata-2d' || layoutMode === 'cutaway-25d') &&
      targetNode.stratumId &&
      targetNode.stratumId !== isolatedStratumId
    ) {
      setIsolatedStratumId(null);
    }
    const cx = targetNode.x + targetNode.width / 2;
    const cy = targetNode.y + targetNode.height / 2;
    const curZoom = transformRef.current.zoom;
    const nextZoom = clampZoom(curZoom < 0.7 ? 0.85 : curZoom);
    animateToTransform({
      zoom: nextZoom,
      x: viewportSize.width / 2 - cx * nextZoom,
      y: viewportSize.height / 2 - cy * nextZoom,
    });
  }, [
    nodeMap,
    positionedNodes,
    focusRequest?.seq,
    isolatedStratumId,
    layoutMode,
    animateToTransform,
    viewportSize.width,
    viewportSize.height,
  ]);

  // Global keyboard navigation & Escape popover close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openPopover !== null) {
        e.preventDefault();
        setOpenPopover(null);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        fitToView();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (selectedEntityIri && nodeMap.has(selectedEntityIri)) {
          focusNode(selectedEntityIri);
        } else {
          fitToView();
        }
        return;
      }

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAtPoint(transformRef.current.zoom * 1.2);
        return;
      }

      if (e.key === '-') {
        e.preventDefault();
        zoomAtPoint(transformRef.current.zoom / 1.2);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openPopover, fitToView, selectedEntityIri, nodeMap, focusNode, zoomAtPoint]);

  // Toggle floor isolation in 2D / 3D strata
  const handleToggleIsolateStratum = useCallback(
    (stratumId: string) => {
      const nextId = !stratumId || isolatedStratumId === stratumId ? null : stratumId;
      setIsolatedStratumId(nextId);
      if (!nextId) {
        fitToView();
        return;
      }
      const deck = layoutResult.bands.find((b) => b.stratum.id === nextId);
      if (!deck) return;
      const onDeck = positionedNodes.filter((n) => n.stratumId === nextId);
      if (layoutMode === 'cutaway-25d') {
        fitBoundsToViewport(computeDeckFocusBounds2D(deck, onDeck, camera3D));
      } else {
        fitBoundsToViewport({
          minX: deck.x - 40,
          minY: deck.y - 40,
          maxX: deck.x + deck.width + 40,
          maxY: deck.y + deck.height + 40,
        });
      }
    },
    [isolatedStratumId, layoutResult.bands, positionedNodes, layoutMode, camera3D, fitBoundsToViewport, fitToView]
  );

  const handleResetView3D = useCallback(() => {
    setIsAutoOrbiting(false);
    setIsolatedStratumId(null);
    setCamera3D({ ...VIEWER_DEFAULT_CAMERA_3D });
    requestAnimationFrame(() => fitToView());
  }, [fitToView]);

  const handleApplyCameraPreset3D = useCallback((presetId: 'iso' | 'side' | 'plan') => {
    setIsAutoOrbiting(false);
    const preset = CAMERA_3D_PRESETS[presetId];
    setCamera3D((prev) => ({ ...prev, yawDeg: preset.yawDeg, pitchDeg: preset.pitchDeg }));
  }, []);

  // Axiom Lenses (read-only OWA evaluation, no SHACL toggle)
  const definedLensSummary = useMemo(() => {
    if (!definedLensClassIri) return null;
    return computeDefinedClassLensEvaluations(ontology, definedLensClassIri, null, false);
  }, [ontology, definedLensClassIri]);

  const definedLensEvalByIri = useMemo(() => {
    const map = new Map<string, (typeof definedLensSummary extends null ? never : NonNullable<typeof definedLensSummary>['evaluations'][number])>();
    if (!definedLensSummary) return map;
    for (const ev of definedLensSummary.evaluations) {
      map.set(ev.individualIri, ev);
    }
    return map;
  }, [definedLensSummary]);

  const disjointBarriers = useMemo(() => {
    if (!showDisjointness) return [];
    return computeDisjointnessBarriers(ontology, positionedNodes, null);
  }, [ontology, positionedNodes, showDisjointness]);

  // Clear manual edge routes & label offsets when switching layout modes
  useEffect(() => {
    setManualEdgeLabelOffsets({});
    setManualEdgeRoutes({});
  }, [layoutMode]);

  // Clear stale barrier / edge selection when user picks a different entity from the tree or search
  useEffect(() => {
    setSelectedBarrier(null);
    setSelectedEdgeId((cur) => {
      if (!cur) return null;
      const match = scopedGraph.edges.find((e) => e.id === cur);
      if (match && match.propertyIri && match.propertyIri === selectedEntityIri) {
        return cur;
      }
      return null;
    });
  }, [selectedEntityIri, scopedGraph.edges]);

  // Visible canvas edges (deduplicate disjointWith since AxiomLensSvgOverlay handles all barriers)
  const visibleEdges = useMemo(() => {
    return scopedGraph.edges.filter((edge) => {
      if (edge.type === 'disjointWith') return false;
      if (!showObjectPropertyEdges && (edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion')) {
        return false;
      }
      if (!showSubClassEdges && (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf')) {
        return false;
      }
      return true;
    });
  }, [scopedGraph.edges, showObjectPropertyEdges, showSubClassEdges]);

  // Active ObjectProperty / DataProperty selection from left tree, search, or edge click
  const activePropertyIri = useMemo(() => {
    if (!selectedEntityIri) return null;
    const ent = ontology.getEntity(selectedEntityIri);
    if (ent && (ent.type === 'ObjectProperty' || ent.type === 'DataProperty')) {
      return selectedEntityIri;
    }
    return null;
  }, [ontology, selectedEntityIri]);

  const activePropertyData = useMemo(() => {
    const edgeIds = new Set<string>();
    const endpoints = new Set<string>();
    if (!activePropertyIri) {
      return { edgeIds, endpoints, matchedEdges: [] as GraphEdge[] };
    }
    const matchedEdges: GraphEdge[] = [];
    for (const edge of visibleEdges) {
      if (edge.propertyIri === activePropertyIri) {
        edgeIds.add(edge.id);
        endpoints.add(edge.source);
        endpoints.add(edge.target);
        matchedEdges.push(edge);
      }
    }
    // Also highlight domain/range classes for properties (especially DataProperties without edges)
    for (const ax of ontology.getAxiomsForEntity(activePropertyIri)) {
      if (
        (ax.type === 'ObjectPropertyDomain' || ax.type === 'DataPropertyDomain') &&
        ax.property === activePropertyIri &&
        ax.domain.type === 'Class' &&
        nodeMap.has(ax.domain.iri)
      ) {
        endpoints.add(ax.domain.iri);
      }
      if (
        ax.type === 'ObjectPropertyRange' &&
        ax.property === activePropertyIri &&
        ax.range.type === 'Class' &&
        nodeMap.has(ax.range.iri)
      ) {
        endpoints.add(ax.range.iri);
      }
    }
    return { edgeIds, endpoints, matchedEdges };
  }, [activePropertyIri, visibleEdges, ontology, nodeMap]);

  // Auto-frame connected classes when selecting a property from the tree / search
  useEffect(() => {
    const pendingIri = pendingFocusIriRef.current;
    if (!pendingIri) return;
    if (nodeMap.has(pendingIri)) return;
    const ent = ontology.getEntity(pendingIri);
    if (!ent || (ent.type !== 'ObjectProperty' && ent.type !== 'DataProperty')) return;
    if (activePropertyIri !== pendingIri) return;
    pendingFocusIriRef.current = null;
    if (activePropertyData.endpoints.size === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const id of activePropertyData.endpoints) {
      const n = nodeMap.get(id);
      if (!n) continue;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    if (Number.isFinite(minX)) {
      fitBoundsToViewport({ minX: minX - 48, minY: minY - 48, maxX: maxX + 48, maxY: maxY + 48 });
    }
  }, [activePropertyIri, activePropertyData.endpoints, focusRequest?.seq, nodeMap, ontology, fitBoundsToViewport]);

  // Stage 1: Automatic physics-routed 2D edges & label solver (strictly independent of hover, selection, and manual route/label tweaks)
  const isActivelyDraggingNode = isDragging && dragRef.current?.kind === 'node';
  const autoRouted2DEdges = useMemo(() => {
    if (layoutMode === 'cutaway-25d') {
      return {
        curves: new Map<string, PhysicsEdgeCurve>(),
        labelPositions: new Map<string, EdgeLabelPlacement>(),
      };
    }

    const fanMap = computeEdgeFanAndBow(visibleEdges, nodeMap);
    const nodeBoxes = positionedNodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
    }));

    const curves = new Map<string, PhysicsEdgeCurve>();
    const labelInputs: Array<{
      id: string;
      source: string;
      target: string;
      label: ReturnType<typeof formatCleanEdgeLabel>;
      curve: PhysicsEdgeCurve;
    }> = [];

    for (const edge of visibleEdges) {
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) continue;

      const curve = computePhysicsEdgeCurve(
        edge,
        src,
        tgt,
        fanMap.get(edge.id),
        shouldUseEdgePhysics ? nodeBoxes : [],
        { straight: layoutMode === 'radial' }
      );
      curves.set(edge.id, curve);

      const clean = formatCleanEdgeLabel(edge);
      if (!clean.hidden) {
        labelInputs.push({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: clean,
          curve,
        });
      }
    }

    let labelPositions: Map<string, EdgeLabelPlacement>;
    if (!shouldUseEdgePhysics) {
      labelPositions = new Map<string, EdgeLabelPlacement>();
    } else if (isActivelyDraggingNode && lastRestLabelOffsetsRef.current.size > 0) {
      // Smoothly glide labels relative to curve midpoint during active card drag (zero discrete candidate jumping)
      labelPositions = new Map<string, EdgeLabelPlacement>();
      for (const item of labelInputs) {
        const cached = lastRestLabelOffsetsRef.current.get(item.id);
        const dxFromMid = cached?.dxFromMid ?? 0;
        const dyFromMid = cached?.dyFromMid ?? 0;
        labelPositions.set(item.id, {
          edgeId: item.id,
          x: item.curve.midX + dxFromMid,
          y: item.curve.midY + dyFromMid,
          width: cached?.width ?? item.label.width,
          height: cached?.height ?? item.label.height,
          anchorX: item.curve.midX,
          anchorY: item.curve.midY,
          displaced: cached?.displaced ?? (Math.hypot(dxFromMid, dyFromMid) > 4),
        });
      }
    } else {
      labelPositions = solveEdgeLabelPositions(labelInputs, nodeBoxes);
      const nextRest = new Map<
        string,
        { dxFromMid: number; dyFromMid: number; width: number; height: number; displaced: boolean }
      >();
      for (const [edgeId, pl] of labelPositions.entries()) {
        const c = curves.get(edgeId);
        if (!c) continue;
        nextRest.set(edgeId, {
          dxFromMid: pl.x - c.midX,
          dyFromMid: pl.y - c.midY,
          width: pl.width,
          height: pl.height,
          displaced: pl.displaced,
        });
      }
      lastRestLabelOffsetsRef.current = nextRest;
    }

    return { curves, labelPositions, fanMap, nodeBoxes };
  }, [layoutMode, visibleEdges, nodeMap, positionedNodes, shouldUseEdgePhysics, isActivelyDraggingNode]);

  // Stage 2: Apply per-edge manual arrow bends in isolation so bending one arrow never shifts any other curve or label
  const routed2DEdges = useMemo(() => {
    const manualIds = Object.keys(manualEdgeRoutes);
    if (layoutMode === 'cutaway-25d' || manualIds.length === 0) {
      return {
        curves: autoRouted2DEdges.curves,
        labelPositions: autoRouted2DEdges.labelPositions,
      };
    }

    const curves = new Map(autoRouted2DEdges.curves);
    const labelPositions = new Map(autoRouted2DEdges.labelPositions);

    for (const edge of visibleEdges) {
      const manualRoute = manualEdgeRoutes[edge.id];
      if (!manualRoute) continue;
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) continue;

      const bentCurve = computePhysicsEdgeCurve(
        edge,
        src,
        tgt,
        autoRouted2DEdges.fanMap?.get(edge.id),
        shouldUseEdgePhysics ? autoRouted2DEdges.nodeBoxes ?? [] : [],
        { straight: layoutMode === 'radial', manualRoute }
      );
      curves.set(edge.id, bentCurve);

      const clean = formatCleanEdgeLabel(edge);
      if (!clean.hidden) {
        const apexX = bentCurve.bendPoint?.x ?? bentCurve.midX;
        const apexY = bentCurve.bendPoint?.y ?? bentCurve.midY;
        labelPositions.set(edge.id, {
          edgeId: edge.id,
          x: apexX,
          y: apexY,
          width: clean.width,
          height: clean.height,
          anchorX: apexX,
          anchorY: apexY,
          displaced: false,
        });
      }
    }

    return { curves, labelPositions };
  }, [
    layoutMode,
    autoRouted2DEdges,
    manualEdgeRoutes,
    visibleEdges,
    nodeMap,
    shouldUseEdgePhysics,
  ]);

  // 3D piercing portals keyed by stratum id
  const portalsByStratumId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeSlabPiercePortals>>();
    if (layoutMode !== 'cutaway-25d') return map;
    for (const edge of scopedGraph.edges) {
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (!src || !tgt) continue;
      const portals = computeSlabPiercePortals(src, tgt, layoutResult.bands, camera3D);
      for (const ring of portals) {
        const list = map.get(ring.stratumId) ?? [];
        list.push(ring);
        map.set(ring.stratumId, list);
      }
    }
    return map;
  }, [layoutMode, scopedGraph.edges, nodeMap, layoutResult.bands, camera3D]);

  // Pointer & wheel interaction handlers
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      cancelPanAnimation();
      userAdjustedCameraRef.current = true;
      if (layoutMode === 'cutaway-25d' && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        // Trackpad / wheel Z-elevation adjustment
        const dz = e.deltaY * 0.9;
        setCamera3D((prev) => panCamera3DByAxes(prev, 0, 0, -dz));
        return;
      }
      // Trackpad pinch-zoom sends ctrlKey or metaKey; standard scroll zooms at cursor
      const factor = Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.0018));
      zoomAtPoint(transform.zoom * factor, e.clientX, e.clientY);
    },
    [cancelPanAnimation, layoutMode, transform.zoom, zoomAtPoint]
  );

  const handleBackgroundMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.button !== 1) return;
      cancelPanAnimation();
      if (layoutMode === 'cutaway-25d') {
        const wantsOrbit =
          dragMode3D === 'orbit'
            ? !e.metaKey && !e.ctrlKey && !e.altKey
            : e.metaKey || e.ctrlKey;
        const wantsPanZ = e.altKey;
        dragRef.current = {
          kind: wantsPanZ ? 'pan-z' : wantsOrbit ? 'orbit' : 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startTransformX: transform.x,
          startTransformY: transform.y,
          startCamera: { ...camera3D },
          hasMoved: false,
        };
      } else {
        dragRef.current = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startTransformX: transform.x,
          startTransformY: transform.y,
          startCamera: { ...camera3D },
          hasMoved: false,
        };
      }
      isDraggingRef.current = true;
      setIsDragging(true);
    },
    [cancelPanAnimation, layoutMode, dragMode3D, transform.x, transform.y, camera3D]
  );

  const handleNodeMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, node: GraphNode) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (layoutMode === 'cutaway-25d') return;
      cancelPanAnimation();
      dragRef.current = {
        kind: 'node',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startTransformX: transform.x,
        startTransformY: transform.y,
        startCamera: { ...camera3D },
        nodeId: node.id,
        startNodeX: node.x,
        startNodeY: node.y,
        hasMoved: false,
      };
      isDraggingRef.current = true;
      setIsDragging(true);
    },
    [cancelPanAnimation, layoutMode, transform.x, transform.y, camera3D]
  );

  const startEdgeBendMouseDown = useCallback(
    (e: React.MouseEvent, edge: GraphEdge, curve: PhysicsEdgeCurve) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      cancelPanAnimation();
      if (hoverEdgeClearRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(hoverEdgeClearRafRef.current);
        hoverEdgeClearRafRef.current = null;
      }
      setHoveredEdgeId(edge.id);
      dragRef.current = {
        kind: 'edge-bend',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startTransformX: transform.x,
        startTransformY: transform.y,
        startCamera: { ...camera3D },
        edgeId: edge.id,
        edgePropertyIri: edge.propertyIri,
        edgeSx: curve.sx,
        edgeSy: curve.sy,
        edgeTx: curve.tx,
        edgeTy: curve.ty,
        hasMoved: false,
      };
      isDraggingRef.current = true;
      setIsDragging(true);
    },
    [cancelPanAnimation, transform.x, transform.y, camera3D]
  );

  useEffect(() => {
    if (!isDragging) return;
    const handleMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      if (!drag.hasMoved && Math.hypot(dx, dy) <= 3) {
        return;
      }
      drag.hasMoved = true;

      if (drag.kind === 'pan') {
        userAdjustedCameraRef.current = true;
        setTransform((prev) => ({
          ...prev,
          x: drag.startTransformX + dx,
          y: drag.startTransformY + dy,
        }));
      } else if (drag.kind === 'orbit') {
        userAdjustedCameraRef.current = true;
        setIsAutoOrbiting(false);
        setCamera3D((prev) => ({
          ...prev,
          yawDeg: ((drag.startCamera.yawDeg + dx * 0.35 + 180) % 360) - 180,
          pitchDeg: Math.max(15, Math.min(80, drag.startCamera.pitchDeg - dy * 0.25)),
        }));
      } else if (drag.kind === 'pan-z') {
        userAdjustedCameraRef.current = true;
        setCamera3D(() => panCamera3DByAxes(drag.startCamera, 0, 0, -dy * 1.4));
      } else if (drag.kind === 'node' && drag.nodeId !== undefined) {
        userAdjustedCameraRef.current = true;
        const nextX = Math.round((drag.startNodeX ?? 0) + dx / transform.zoom);
        const nextY = Math.round((drag.startNodeY ?? 0) + dy / transform.zoom);
        setManualPositions((prev) => ({
          ...prev,
          [drag.nodeId!]: { x: nextX, y: nextY },
        }));
      } else if (drag.kind === 'edge-label' && drag.edgeId !== undefined) {
        userAdjustedCameraRef.current = true;
        const nextDx = Math.round((drag.startOffsetX ?? 0) + dx / transform.zoom);
        const nextDy = Math.round((drag.startOffsetY ?? 0) + dy / transform.zoom);
        setManualEdgeLabelOffsets((prev) => ({
          ...prev,
          [drag.edgeId!]: { dx: nextDx, dy: nextDy },
        }));
      } else if (drag.kind === 'edge-bend' && drag.edgeId !== undefined) {
        userAdjustedCameraRef.current = true;
        const rect = viewportRef.current?.getBoundingClientRect();
        const curTx = transformRef.current;
        const relX = rect ? e.clientX - rect.left : e.clientX;
        const relY = rect ? e.clientY - rect.top : e.clientY;
        const worldX = (relX - curTx.x) / curTx.zoom;
        const worldY = (relY - curTx.y) / curTx.zoom;
        const bend = projectWorldPointToEdgeBend(
          drag.edgeSx ?? 0,
          drag.edgeSy ?? 0,
          drag.edgeTx ?? 0,
          drag.edgeTy ?? 0,
          worldX,
          worldY
        );
        setManualEdgeRoutes((prev) => ({
          ...prev,
          [drag.edgeId!]: {
            alongRatio: bend.alongRatio,
            perpOffset: bend.perpOffset,
          },
        }));
      }
    };

    const handleUp = (e: MouseEvent) => {
      const drag = dragRef.current;
      dragRef.current = null;
      isDraggingRef.current = false;
      setIsDragging(false);
      if (
        drag &&
        !drag.hasMoved &&
        (drag.kind === 'edge-label' || drag.kind === 'edge-bend') &&
        drag.edgeId
      ) {
        setSelectedBarrier(null);
        setSelectedEdgeId(drag.edgeId);
        if (drag.edgePropertyIri) {
          onSelectEntity(drag.edgePropertyIri, 'ObjectProperty');
        }
        return;
      }
      if (
        drag &&
        !drag.hasMoved &&
        drag.kind !== 'node' &&
        drag.kind !== 'edge-label' &&
        drag.kind !== 'edge-bend'
      ) {
        setSelectedEdgeId(null);
        setSelectedBarrier(null);
        // Check if user clicked a stratum band/deck to isolate
        if (
          (layoutMode === 'strata-2d' || layoutMode === 'cutaway-25d') &&
          viewportRef.current
        ) {
          const rect = viewportRef.current.getBoundingClientRect();
          const wx = (e.clientX - rect.left - transform.x) / transform.zoom;
          const wy = (e.clientY - rect.top - transform.y) / transform.zoom;
          const hit = findStratumBandAtPoint(
            wx,
            wy,
            layoutResult.bands,
            layoutMode,
            camera3D.zSpread,
            camera3D
          );
          if (hit) {
            handleToggleIsolateStratum(hit.stratum.id);
            return;
          }
        }
        onSelectEntity(null);
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [
    isDragging,
    transform.zoom,
    transform.x,
    transform.y,
    layoutMode,
    layoutResult.bands,
    camera3D,
    handleToggleIsolateStratum,
    onSelectEntity,
  ]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      cancelPanAnimation();
      const cur = transformRef.current;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        const wantsOrbit = layoutMode === 'cutaway-25d' && dragMode3D === 'orbit';
        touchRef.current = {
          kind: wantsOrbit ? 'orbit' : 'pan',
          startClientX: t.clientX,
          startClientY: t.clientY,
          startTransformX: cur.x,
          startTransformY: cur.y,
          startZoom: cur.zoom,
          startCamera: { ...camera3D },
          startDist: 0,
          startMidX: t.clientX,
          startMidY: t.clientY,
        };
      } else if (e.touches.length >= 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        touchRef.current = {
          kind: 'pinch',
          startClientX: midX,
          startClientY: midY,
          startTransformX: cur.x,
          startTransformY: cur.y,
          startZoom: cur.zoom,
          startCamera: { ...camera3D },
          startDist: Math.max(1, dist),
          startMidX: midX,
          startMidY: midY,
        };
      }
    },
    [cancelPanAnimation, layoutMode, dragMode3D, camera3D]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const gesture = touchRef.current;
      if (!gesture) return;
      if (gesture.kind === 'pinch' && e.touches.length >= 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const curDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const curMidX = (t0.clientX + t1.clientX) / 2;
        const curMidY = (t0.clientY + t1.clientY) / 2;
        const nextZoom = clampZoom(gesture.startZoom * (curDist / Math.max(1, gesture.startDist)));
        const rect = viewportRef.current?.getBoundingClientRect();
        const startPx = rect ? gesture.startMidX - rect.left : gesture.startMidX;
        const startPy = rect ? gesture.startMidY - rect.top : gesture.startMidY;
        const curPx = rect ? curMidX - rect.left : curMidX;
        const curPy = rect ? curMidY - rect.top : curMidY;
        const worldX = (startPx - gesture.startTransformX) / gesture.startZoom;
        const worldY = (startPy - gesture.startTransformY) / gesture.startZoom;
        setTransform({
          zoom: nextZoom,
          x: curPx - worldX * nextZoom,
          y: curPy - worldY * nextZoom,
        });
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - gesture.startClientX;
        const dy = t.clientY - gesture.startClientY;
        if (gesture.kind === 'orbit') {
          setIsAutoOrbiting(false);
          setCamera3D((prev) => ({
            ...prev,
            yawDeg: ((gesture.startCamera.yawDeg + dx * 0.35 + 180) % 360) - 180,
            pitchDeg: Math.max(15, Math.min(80, gesture.startCamera.pitchDeg - dy * 0.25)),
          }));
        } else if (gesture.kind === 'pan') {
          setTransform({
            zoom: gesture.startZoom,
            x: gesture.startTransformX + dx,
            y: gesture.startTransformY + dy,
          });
        }
      }
    },
    []
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 0) {
        touchRef.current = null;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const cur = transformRef.current;
        const wantsOrbit = layoutMode === 'cutaway-25d' && dragMode3D === 'orbit';
        touchRef.current = {
          kind: wantsOrbit ? 'orbit' : 'pan',
          startClientX: t.clientX,
          startClientY: t.clientY,
          startTransformX: cur.x,
          startTransformY: cur.y,
          startZoom: cur.zoom,
          startCamera: { ...camera3D },
          startDist: 0,
          startMidX: t.clientX,
          startMidY: t.clientY,
        };
      }
    },
    [layoutMode, dragMode3D, camera3D]
  );

  const handleCopyCurie = useCallback((iri: string, curie: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(curie).catch(() => {});
    }
    setCopiedIri(iri);
    setTimeout(() => setCopiedIri((cur) => (cur === iri ? null : cur)), 1400);
  }, []);

  // MiniMap geometry helpers
  const miniMapData = useMemo(() => {
    const bw = worldBounds.width;
    const bh = worldBounds.height;
    const scale = Math.min((MINIMAP_W - 16) / bw, (MINIMAP_H - 16) / bh);
    const offsetX = (MINIMAP_W - bw * scale) / 2 - worldBounds.minX * scale;
    const offsetY = (MINIMAP_H - bh * scale) / 2 - worldBounds.minY * scale;

    const viewLeft = -transform.x / transform.zoom;
    const viewTop = -transform.y / transform.zoom;
    const viewW = viewportSize.width / transform.zoom;
    const viewH = viewportSize.height / transform.zoom;

    return {
      scale,
      offsetX,
      offsetY,
      viewRect: {
        x: viewLeft * scale + offsetX,
        y: viewTop * scale + offsetY,
        width: Math.max(8, viewW * scale),
        height: Math.max(8, viewH * scale),
      },
    };
  }, [worldBounds, transform, viewportSize]);

  const handleMiniMapClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - miniMapData.offsetX) / miniMapData.scale;
      const wy = (my - miniMapData.offsetY) / miniMapData.scale;
      setTransform((prev) => ({
        ...prev,
        x: viewportSize.width / 2 - wx * prev.zoom,
        y: viewportSize.height / 2 - wy * prev.zoom,
      }));
    },
    [miniMapData, viewportSize.width, viewportSize.height]
  );

  // Active highlight set for spotlighting connected edges, properties, or disjointness barriers
  const activeFocusIri = hoveredNodeId ?? selectedEntityIri;
  const activeEdge = useMemo(() => {
    const id = hoveredEdgeId ?? selectedEdgeId;
    if (!id) return null;
    return visibleEdges.find((e) => e.id === id) ?? null;
  }, [hoveredEdgeId, selectedEdgeId, visibleEdges]);
  const activeBarrier = hoveredBarrier ?? selectedBarrier;

  const highlightedEndpointIds = useMemo(() => {
    const set = new Set<string>();
    if (activeBarrier) {
      set.add(activeBarrier.classA);
      set.add(activeBarrier.classB);
      return set;
    }
    if (activeEdge) {
      set.add(activeEdge.source);
      set.add(activeEdge.target);
      return set;
    }
    if (activePropertyIri) {
      for (const id of activePropertyData.endpoints) set.add(id);
    }
    return set;
  }, [activeBarrier, activeEdge, activePropertyIri, activePropertyData.endpoints]);

  const hasRelationFocus = Boolean(activeBarrier || activeEdge || activePropertyIri);
  const manualOffsetCount = Object.keys(manualEdgeLabelOffsets).length;
  const manualRouteCount = Object.keys(manualEdgeRoutes).length;
  const manualAdjustmentCount = new Set([
    ...Object.keys(manualEdgeLabelOffsets),
    ...Object.keys(manualEdgeRoutes),
  ]).size;

  // Container-aware sub-toolbar compaction (prevents clipping on 1280px laptops, 768px tablets & 390px phones)
  const isCompactBar = viewportSize.width < 920;
  const isTightBar = viewportSize.width < 700;

  const isEdgeSpotlit = (edge: GraphEdge): boolean => {
    if (hoveredEdgeId === edge.id || selectedEdgeId === edge.id) return true;
    if (activeBarrier) return false;
    if (activePropertyIri) return activePropertyData.edgeIds.has(edge.id);
    return (
      Boolean(activeFocusIri) &&
      (edge.source === activeFocusIri || edge.target === activeFocusIri)
    );
  };

  const renderEdgeStrokeColor = (edge: GraphEdge, isSpotlit: boolean): string => {
    if (isSpotlit) return tokens.accentPrimary;
    if (edge.type === 'disjointWith') return tokens.statusAvoid;
    if (edge.type === 'equivalentTo') return tokens.accentEntail;
    if (edge.type === 'type') return tokens.sigil.ind;
    if (edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion') {
      return tokens.sigil.proc;
    }
    return tokens.borderStrong;
  };

  const renderNodeCard = (node: GraphNode, zIndex?: number) => {
    const isSelected = selectedEntityIri === node.id;
    const isHovered = hoveredNodeId === node.id;
    const isEndpointHighlighted = highlightedEndpointIds.has(node.id);
    const isBarrierEndpoint =
      Boolean(activeBarrier) &&
      (activeBarrier!.classA === node.id || activeBarrier!.classB === node.id);
    const isDimmedByRelation =
      hasRelationFocus &&
      highlightedEndpointIds.size > 0 &&
      !isEndpointHighlighted &&
      !isHovered;
    const isDimmedByStratum =
      Boolean(isolatedStratumId) &&
      (layoutMode === 'strata-2d' || layoutMode === 'cutaway-25d') &&
      node.stratumId !== isolatedStratumId;

    const sigilKind =
      node.type === 'NamedIndividual'
        ? 'ind'
        : node.type === 'ObjectProperty'
        ? 'proc'
        : node.type === 'DataProperty'
        ? 'qual'
        : resolveBfoSigilKind(
            node.bfoCategory && node.bfoCategory !== 'Other' ? node.bfoCategory : node.id
          );

    const styling = getEntityStyling(
      { iri: node.id, type: node.type, bfoCategory: node.bfoCategory },
      theme === 'night',
      Boolean(node.isUnsatisfiable),
      ontology
    );

    const formattedCurie = formatCurie(ontology, node.id);
    const subCount = fullGraph.subClassCountByClassIri.get(node.id) ?? 0;
    const instCount = fullGraph.instanceCountByClassIri.get(node.id) ?? 0;
    const lensEval = definedLensEvalByIri.get(node.id);
    const hasDefinedLens = Boolean(node.isDefined && onChangeDefinedLensClassIri);
    const visibleLimits = showDetails
      ? (node.dataProperties ?? []).filter((d) => Boolean(d.value)).slice(0, 3)
      : [];

    const isMissingDef =
      Boolean(missingDefHighlightIris && missingDefHighlightIris.has(node.id)) &&
      !isSelected;

    const borderColor = isBarrierEndpoint
      ? tokens.statusAvoid
      : isSelected || isEndpointHighlighted
      ? tokens.accentPrimary
      : isMissingDef
      ? tokens.statusWarn
      : lensEval?.status === 'entailed'
      ? tokens.statusClear
      : isHovered
      ? tokens.borderStrong
      : tokens.borderSubtle;

    const hasStrongRing = isBarrierEndpoint || isSelected || isEndpointHighlighted;

    return (
      <div
        key={node.id}
        data-testid={`viewer-node-${node.id}`}
        data-selected={isSelected ? 'true' : undefined}
        onMouseDown={(e) => handleNodeMouseDown(e, node)}
        onMouseEnter={() => {
          if (isDraggingRef.current) return;
          setHoveredNodeId(node.id);
          if (node.stratumId) setHoveredStratumId(node.stratumId);
        }}
        onMouseLeave={() => {
          if (isDraggingRef.current) return;
          setHoveredNodeId((cur) => (cur === node.id ? null : cur));
          setHoveredStratumId((cur) => (cur === node.stratumId ? null : cur));
        }}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedEdgeId(null);
          setSelectedBarrier(null);
          onSelectEntity(node.id, node.type);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (layoutMode === 'radial') {
            setRadialRootIri(node.id);
          }
          focusNode(node.id);
        }}
        style={{
          position: 'absolute',
          left: node.x,
          top: node.y,
          width: node.width,
          minHeight: node.height,
          borderColor,
          outline: hasStrongRing ? `1px solid ${borderColor}` : 'none',
          outlineOffset: '0px',
          ...(isMissingDef ? { borderStyle: 'dashed' } : {}),
          backgroundColor: isBarrierEndpoint
            ? 'var(--status-avoid-bg)'
            : isSelected || isEndpointHighlighted
            ? styling.badgeBg
            : 'var(--bg-surface-1)',
          opacity: isDimmedByStratum ? 0.2 : isDimmedByRelation ? 0.4 : 1,
          zIndex: isSelected || isEndpointHighlighted ? 40 : isHovered ? 35 : zIndex ?? 20,
        }}
        className="group border rounded-[2px] select-none transition-opacity cursor-pointer overflow-hidden"
      >
        {/* Left semantic hairline bar */}
        <div
          style={{ backgroundColor: styling.badge }}
          className="absolute inset-y-0 left-0 w-[2px]"
        />

        {/* Card header */}
        <div className={`pl-2.5 pr-1.5 ${showDetails ? 'py-1.5' : 'py-1'} flex flex-col gap-0.5`}>
          <div className="flex items-start justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <PriorySigil kind={sigilKind} />
              <span
                title={node.label}
                className="text-[12px] font-semibold text-primary leading-tight truncate"
              >
                {node.label}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {lensEval && (
                <span
                  title={
                    lensEval.status === 'entailed'
                      ? 'Entailed member of defined class'
                      : 'Open-world candidate (insufficient asserted facts)'
                  }
                  className={`px-1 py-0 text-[10px] tabular-nums border rounded-[2px] ${
                    lensEval.status === 'entailed'
                      ? 'border-status-clear-border bg-status-clear-bg text-status-clear font-semibold'
                      : 'border-subtle bg-surface-2 text-muted'
                  }`}
                >
                  {lensEval.status === 'entailed' ? '⊢' : 'OWA'}
                </span>
              )}

              {hasDefinedLens && (
                <button
                  type="button"
                  title="Inspect Defined Class Lens (≡)"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeDefinedLensClassIri?.(
                      definedLensClassIri === node.id ? null : node.id
                    );
                  }}
                  className={`w-[18px] h-[18px] rounded-[2px] flex items-center justify-center text-[11px] font-semibold transition-colors ${
                    definedLensClassIri === node.id
                      ? 'bg-accent text-accent-text'
                      : 'text-accent-entail hover:bg-surface-2'
                  }`}
                >
                  ≡
                </button>
              )}

              <button
                type="button"
                title="Focus Deps view around this entity"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setGravityRootIri(node.id);
                  setScope('gravity');
                  onSelectEntity(node.id, node.type);
                }}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-[18px] h-[18px] rounded-[2px] flex items-center justify-center text-muted hover:text-primary hover:bg-surface-2 transition-opacity"
                aria-label={`Focus dependency view around ${node.label}`}
              >
                <Crosshair size={11} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* CURIE row with hover copy */}
          <div className="flex items-center justify-between gap-1 min-w-0">
            <code
              title={node.id}
              className="text-[10.5px] text-muted truncate"
            >
              {formattedCurie.curie}
            </code>
            <button
              type="button"
              title="Copy CURIE"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleCopyCurie(node.id, formattedCurie.curie);
              }}
              className="opacity-0 group-hover:opacity-100 w-[16px] h-[16px] rounded-[2px] flex items-center justify-center text-muted hover:text-primary shrink-0"
              aria-label={`Copy ${formattedCurie.curie}`}
            >
              {copiedIri === node.id ? (
                <Check size={10} strokeWidth={1.5} className="text-status-clear" />
              ) : (
                <Copy size={10} strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        {/* Details richness stripe & facet/attribute limit rows */}
        {showDetails && (
          <div className="border-t border-subtle bg-surface-2/60 divide-y divide-subtle">
            <div className="px-2 py-0.5 flex items-center gap-2.5 text-[10px] tabular-nums text-secondary">
              {node.type === 'Class' && (
                <>
                  <span title="Direct subclasses">⊑ {subCount}</span>
                  <span title="Direct individuals">◆ {instCount}</span>
                </>
              )}
              {(node.restrictions?.length ?? 0) > 0 && (
                <span title="Object property restrictions">
                  R {node.restrictions!.length}
                </span>
              )}
              {(node.dataProperties?.length ?? 0) > 0 && (
                <span title="Data attributes">D {node.dataProperties!.length}</span>
              )}
            </div>
            {visibleLimits.map((prop, idx) => (
              <div
                key={`${node.id}_dp_${idx}`}
                className="px-2 py-0.5 flex items-center justify-between gap-2 text-[10.5px]"
              >
                <span className="text-muted truncate">{prop.name}</span>
                <code
                  title={prop.value}
                  className="text-primary truncate max-w-[140px]"
                >
                  {prop.value}
                </code>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Client-side diagram export handlers
  const buildCurrentSvg = useCallback(() => {
    return generateCleanDiagramSvg(
      positionedNodes,
      scopedGraph.edges,
      layoutResult.bands,
      {
        tokens,
        layoutMode,
        title: ontology.iri || 'Ontology Diagram',
        ontology,
      }
    );
  }, [positionedNodes, scopedGraph.edges, layoutResult.bands, tokens, layoutMode, ontology]);

  const handleExportSvg = useCallback(() => {
    try {
      const svg = buildCurrentSvg();
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      triggerBlobDownload(blob, `${buildExportFileStem(ontology)}.svg`);
      setOpenPopover(null);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 1800);
    }
  }, [buildCurrentSvg, ontology]);

  const handleExportPng = useCallback(async () => {
    setExportStatus('exporting');
    try {
      const svg = buildCurrentSvg();
      const blob = await exportSvgToPngBlob(svg, 2);
      triggerBlobDownload(blob, `${buildExportFileStem(ontology)}.png`);
      setExportStatus('idle');
      setOpenPopover(null);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 1800);
    }
  }, [buildCurrentSvg, ontology]);

  const handleCopyMermaid = useCallback(() => {
    try {
      const mmd = generateMermaidFlowchart(positionedNodes, scopedGraph.edges, ontology);
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(mmd).catch(() => {});
      }
      setExportStatus('copied');
      setTimeout(() => setExportStatus((cur) => (cur === 'copied' ? 'idle' : cur)), 1500);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 1800);
    }
  }, [positionedNodes, scopedGraph.edges, ontology]);

  const handleExportCsv = useCallback(() => {
    try {
      const csv = generateOntologyGlossaryCsv(ontology);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      triggerBlobDownload(blob, `${buildExportFileStem(ontology)}-glossary.csv`);
      setOpenPopover(null);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 1800);
    }
  }, [ontology]);

  const handleCopyMarkdown = useCallback(() => {
    try {
      const md = generateOntologyMarkdownSummary(ontology);
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(md).catch(() => {});
      }
      setExportStatus('copied-md');
      setTimeout(() => setExportStatus((cur) => (cur === 'copied-md' ? 'idle' : cur)), 1500);
    } catch {
      setExportStatus('error');
      setTimeout(() => setExportStatus('idle'), 1800);
    }
  }, [ontology]);

  const individualCount = useMemo(
    () => ontology.getEntities('NamedIndividual').length,
    [ontology]
  );

  const nonDefaultDisplayCount =
    (showIndividuals ? 1 : 0) +
    (showDetails ? 1 : 0) +
    (!showDisjointness ? 1 : 0) +
    (!showObjectPropertyEdges ? 1 : 0) +
    (!showSubClassEdges ? 1 : 0) +
    (showMiniMap ? 1 : 0) +
    (!edgePhysicsEnabled ? 1 : 0);

  const sortedStrataTopDown = useMemo(
    () => [...activeProfile.strata].sort((a, b) => a.order - b.order),
    [activeProfile]
  );

  const isolatedStratumObj = isolatedStratumId
    ? sortedStrataTopDown.find((s) => s.id === isolatedStratumId) ?? null
    : null;
  const showActiveScopeBanner =
    fullGraph.nodes.length > 0 &&
    (scope !== 'full' || isolatedStratumObj !== null);

  // Determine 3D deck ordering by paintIdx (ground to top)
  const decksBottomUp = useMemo(() => {
    if (layoutMode !== 'cutaway-25d') return [];
    return [...layoutResult.bands].sort((a, b) => (a.paintIdx ?? 0) - (b.paintIdx ?? 0));
  }, [layoutMode, layoutResult.bands]);

  return (
    <div
      data-testid="viewer-ontology-canvas"
      className="w-full h-full flex flex-col min-w-0 min-h-0 bg-canvas overflow-hidden"
    >
      {/* Unified Flat Docked 28px Canvas Sub-Toolbar */}
      <div
        data-testid="viewer-canvas-subtoolbar"
        data-tour-target="canvas-subbar"
        className="wb-subtoolbar h-[28px] min-h-[28px] px-2 flex items-center justify-between gap-2 bg-surface-2 border-b border-subtle shrink-0 overflow-visible relative z-30"
      >
        {/* Left Cluster: Scope | Inline Strata Floor Strip (+3D) | Display ▾ | Export ▾ */}
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Scope Segmented Group */}
          <div
            role="group"
            aria-label="Canvas Scope"
            className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
          >
            <button
              type="button"
              data-testid="scope-full"
              aria-pressed={scope === 'full'}
              onClick={() => {
                setScope('full');
                setGravityRootIri(null);
              }}
              className={`h-[22px] px-1.5 text-[11px] font-medium border-r border-subtle flex items-center gap-1 rounded-none ${
                scope === 'full'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
              title="Display entire ontology graph"
            >
              <span>All</span>
              <span className="tabular-nums opacity-80">{fullGraph.nodes.length}</span>
            </button>
            <button
              type="button"
              data-testid="scope-subgraph"
              aria-pressed={scope === 'subgraph'}
              onClick={() => {
                setScope('subgraph');
                setGravityRootIri(activeAnchorNodeIri);
              }}
              disabled={!activeAnchorNodeIri}
              className={`h-[22px] px-1.5 text-[11px] font-medium border-r border-subtle rounded-none disabled:opacity-40 ${
                scope === 'subgraph'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
              title="Focus neighbourhood hops around selected entity"
            >
              Focus
            </button>
            {scope === 'subgraph' &&
              ([1, 2, 3] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  data-testid={`scope-hop-${h}`}
                  aria-pressed={subgraphHops === h}
                  onClick={() => setSubgraphHops(h)}
                  className={`h-[22px] px-1 text-[10.5px] tabular-nums border-r border-subtle rounded-none ${
                    subgraphHops === h
                      ? 'bg-surface-3 text-primary font-semibold'
                      : 'text-muted hover:text-primary hover:bg-surface-2'
                  }`}
                  title={`Expand ${h} hop${h > 1 ? 's' : ''}`}
                >
                  {h}h
                </button>
              ))}
            <button
              type="button"
              data-testid="scope-gravity"
              aria-pressed={scope === 'gravity'}
              onClick={() => {
                setGravityRootIri(activeAnchorNodeIri);
                setScope('gravity');
              }}
              disabled={!activeAnchorNodeIri}
              className={`h-[22px] px-1.5 text-[11px] font-medium rounded-none flex items-center gap-1 disabled:opacity-40 ${
                scope === 'gravity'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
              title="Dependency view: show classes linked to the selected entity"
              aria-label="Dependency focus"
            >
              <Crosshair size={11} strokeWidth={1.5} />
              {!isCompactBar && <span>Deps</span>}
            </button>
          </div>

          {/* Inline Strata Floor Strip (hidden when canvas is tight; accessible via Display popover) */}
          {(layoutMode === 'strata-2d' || layoutMode === 'cutaway-25d') && (
            <>
              {!isTightBar && (
                <>
                  <div className="h-3.5 w-px bg-subtle shrink-0" />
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
                        if (!isolatedStratumId && layoutMode === 'cutaway-25d') {
                          handleResetView3D();
                        } else {
                          handleToggleIsolateStratum('');
                        }
                      }}
                      title="Show & frame all reality layers"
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
                          onClick={() => handleToggleIsolateStratum(s.id)}
                          title={`${s.title} — click to solo this layer`}
                          className={`h-[22px] px-1.5 rounded-none text-[11px] tabular-nums font-medium flex items-center gap-1 transition-colors ${
                            sIdx < sortedStrataTopDown.length - 1 ? 'border-r border-subtle' : ''
                          } ${
                            isSolo
                              ? 'bg-accent text-accent-text font-semibold'
                              : 'text-secondary hover:text-primary hover:bg-surface-2'
                          }`}
                        >
                          <PriorySigil kind={s.sigilKind} />
                          <span>{getStratumFloorBadge(s)}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {layoutMode === 'cutaway-25d' && (
                <>
                  <div
                    role="group"
                    aria-label="3D Canvas Drag Mode"
                    className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
                  >
                    <button
                      type="button"
                      data-testid="strata-3d-pan-toggle"
                      aria-pressed={dragMode3D === 'pan'}
                      onClick={() => setDragMode3D('pan')}
                      title="Drag: Move · Cmd/Ctrl+Drag: Orbit · Option+Drag: Z-elevation"
                      aria-label="Move 3D view"
                      className={`h-[22px] px-1.5 rounded-none border-r border-subtle text-[11px] flex items-center gap-1 transition-colors ${
                        dragMode3D === 'pan'
                          ? 'bg-accent text-accent-text font-semibold'
                          : 'text-secondary hover:text-primary hover:bg-surface-2'
                      }`}
                    >
                      <Hand size={11} strokeWidth={1.5} />
                      {!isCompactBar && <span>Move</span>}
                    </button>
                    <button
                      type="button"
                      data-testid="strata-3d-orbit-toggle"
                      aria-pressed={dragMode3D === 'orbit'}
                      onClick={() => setDragMode3D('orbit')}
                      title="Drag: Orbit · Cmd/Ctrl+Drag: Move · Option+Drag: Z-elevation"
                      aria-label="Orbit 3D view"
                      className={`h-[22px] px-1.5 rounded-none text-[11px] flex items-center gap-1 transition-colors ${
                        dragMode3D === 'orbit'
                          ? 'bg-accent text-accent-text font-semibold'
                          : 'text-secondary hover:text-primary hover:bg-surface-2'
                      }`}
                    >
                      <Orbit size={11} strokeWidth={1.5} />
                      {!isCompactBar && <span>Orbit</span>}
                    </button>
                  </div>

                  {/* 3D Camera Popover */}
                  <div ref={cameraPopoverRef} className="relative shrink-0">
                    <button
                      type="button"
                      data-testid="strata-3d-camera-popover-btn"
                      aria-expanded={openPopover === 'camera3d'}
                      onClick={() =>
                        setOpenPopover((cur) => (cur === 'camera3d' ? null : 'camera3d'))
                      }
                      title="3D camera presets, spin, edges, pitch & Z-gap"
                      className={`h-[22px] px-1.5 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                        openPopover === 'camera3d' || isAutoOrbiting
                          ? 'bg-accent text-accent-text border-accent font-semibold'
                          : 'bg-surface-1 text-secondary hover:text-primary border-subtle hover:border-strong'
                      }`}
                    >
                      <SlidersHorizontal size={11} strokeWidth={1.5} />
                      <span>3D</span>
                      <ChevronDown size={10} strokeWidth={1.5} />
                    </button>

                    {openPopover === 'camera3d' && (
                      <div
                        data-testid="strata-3d-camera-popover"
                        className="absolute left-0 top-full mt-1 w-[268px] wb-popover p-2.5 z-50 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between border-b border-subtle pb-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                            3D Camera
                          </span>
                          <button
                            type="button"
                            onClick={() => setOpenPopover(null)}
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
                                { id: 'iso', label: 'Iso', title: '3/4 Isometric perspective' },
                                { id: 'side', label: 'Side', title: 'Low-angle cross-section' },
                                { id: 'plan', label: 'Top', title: 'High-angle planimetric view' },
                              ] as const
                            ).map((preset, pIdx) => {
                              const p = CAMERA_3D_PRESETS[preset.id];
                              const isMatch =
                                Math.abs(camera3D.yawDeg - p.yawDeg) < 2 &&
                                Math.abs(camera3D.pitchDeg - p.pitchDeg) < 2;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  data-testid={`strata-3d-preset-${preset.id}`}
                                  aria-pressed={isMatch}
                                  onClick={() => handleApplyCameraPreset3D(preset.id)}
                                  title={preset.title}
                                  className={`flex-1 h-[22px] px-1.5 rounded-none text-[11px] font-medium ${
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
                            onClick={() => setIsAutoOrbiting((v) => !v)}
                            title="Toggle turntable spin"
                            className={`h-[22px] px-2 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 shrink-0 ${
                              isAutoOrbiting
                                ? 'bg-accent text-accent-text border-accent font-semibold'
                                : 'bg-surface-1 text-secondary hover:text-primary border-subtle hover:border-strong'
                            }`}
                          >
                            <RotateCw size={11} strokeWidth={1.5} />
                            <span>Spin</span>
                          </button>
                        </div>

                        {/* Edges: Smart | Cross | All */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-secondary">Edges</span>
                          <div
                            role="group"
                            aria-label="3D Edge Clarity"
                            className="flex items-center bg-surface-1 border border-subtle rounded-[2px]"
                          >
                            {(
                              [
                                { id: 'smart', label: 'Smart', title: 'Quiet background; spotlight focus & cross-floor conduits' },
                                { id: 'cross', label: 'Cross', title: 'Show cross-stratum conduits only' },
                                { id: 'all', label: 'All', title: 'Show all edges' },
                              ] as const
                            ).map((modeOpt, mIdx) => {
                              const isActive = edgeVisibility3D === modeOpt.id;
                              return (
                                <button
                                  key={modeOpt.id}
                                  type="button"
                                  data-testid={`strata-3d-edges-${modeOpt.id}`}
                                  aria-pressed={isActive}
                                  onClick={() => setEdgeVisibility3D(modeOpt.id)}
                                  title={modeOpt.title}
                                  className={`h-[22px] px-2 rounded-none text-[11px] font-medium ${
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

                        {/* Pitch Slider */}
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-subtle">
                          <span className="text-[11px] font-medium text-secondary w-11 shrink-0">
                            Pitch
                          </span>
                          <input
                            type="range"
                            min={15}
                            max={80}
                            step={1}
                            value={Math.round(camera3D.pitchDeg)}
                            onChange={(e) =>
                              setCamera3D((prev) => ({
                                ...prev,
                                pitchDeg: Number(e.target.value),
                              }))
                            }
                            aria-label="Camera Pitch"
                            data-testid="strata-3d-pitch-slider"
                            className="flex-1 min-w-0 cursor-pointer"
                          />
                          <span className="text-[11px] tabular-nums font-semibold text-primary w-8 text-right shrink-0">
                            {Math.round(camera3D.pitchDeg)}°
                          </span>
                        </div>

                        {/* Z-Gap Slider */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-secondary w-11 shrink-0">
                            Z-Gap
                          </span>
                          <input
                            type="range"
                            min={160}
                            max={600}
                            step={10}
                            value={camera3D.zSpread}
                            onChange={(e) =>
                              setCamera3D((prev) => ({
                                ...prev,
                                zSpread: Number(e.target.value),
                              }))
                            }
                            aria-label="Z-Gap"
                            data-testid="cutaway-zspread-slider"
                            className="flex-1 min-w-0 cursor-pointer"
                          />
                          <span
                            data-testid="cutaway-zspread-readout"
                            className="text-[11px] tabular-nums font-semibold text-primary w-8 text-right shrink-0"
                          >
                            {camera3D.zSpread}
                          </span>
                        </div>

                        {/* Reset */}
                        <div className="flex items-center justify-end pt-1 border-t border-subtle">
                          <button
                            type="button"
                            data-testid="strata-3d-reset-btn"
                            onClick={handleResetView3D}
                            className="h-[22px] px-2 rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-2 text-[11px] font-medium text-secondary hover:text-primary"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          <div className="h-3.5 w-px bg-subtle shrink-0" />

          {/* Display Popover */}
          <div ref={displayPopoverRef} className="relative shrink-0">
            <button
              type="button"
              data-testid="canvas-display-popover-btn"
              aria-expanded={openPopover === 'display'}
              onClick={() =>
                setOpenPopover((cur) => (cur === 'display' ? null : 'display'))
              }
              title="Display layers, layout shortcut & stratum profile"
              className={`h-[22px] px-1.5 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                openPopover === 'display'
                  ? 'bg-accent text-accent-text border-accent font-semibold'
                  : 'bg-surface-1 border-subtle text-secondary hover:text-primary hover:border-strong'
              }`}
            >
              <SlidersHorizontal size={11} strokeWidth={1.5} />
              {!isCompactBar && <span>Display</span>}
              {nonDefaultDisplayCount > 0 && (
                <span className="tabular-nums opacity-75">{nonDefaultDisplayCount}</span>
              )}
              <ChevronDown size={10} strokeWidth={1.5} />
            </button>

            {openPopover === 'display' && (
              <div
                data-testid="canvas-display-popover"
                className="absolute left-0 top-full mt-1 w-[248px] wb-popover p-1.5 z-50 flex flex-col gap-0.5"
              >
                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center justify-between gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      data-testid="toggle-individuals"
                      checked={showIndividuals}
                      onChange={() => setShowIndividuals((v) => !v)}
                    />
                    <span className="truncate">Show Individuals</span>
                  </span>
                  <span className="text-[10.5px] tabular-nums text-muted shrink-0">
                    {individualCount}
                  </span>
                </label>

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-details"
                    checked={showDetails}
                    onChange={() => setShowDetails((v) => !v)}
                  />
                  <span className="truncate">Card Details &amp; Counts</span>
                </label>

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-disjointness"
                    checked={showDisjointness}
                    onChange={() => setShowDisjointness((v) => !v)}
                  />
                  <span className="truncate">Disjointness Barriers (⊥)</span>
                </label>

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-object-properties"
                    checked={showObjectPropertyEdges}
                    onChange={() => setShowObjectPropertyEdges((v) => !v)}
                  />
                  <span className="truncate">Object Property Edges (∃/→)</span>
                </label>

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-subclass-edges"
                    checked={showSubClassEdges}
                    onChange={() => setShowSubClassEdges((v) => !v)}
                  />
                  <span className="truncate">SubClassOf Hierarchy (⊑)</span>
                </label>

                {manualAdjustmentCount > 0 && (
                  <button
                    type="button"
                    data-testid="reset-edge-labels-btn"
                    onClick={() => {
                      setManualEdgeLabelOffsets({});
                      setManualEdgeRoutes({});
                    }}
                    className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-accent hover:bg-surface-2 flex items-center justify-between text-left"
                  >
                    <span>Reset Moved Arrows &amp; Labels</span>
                    <span className="tabular-nums text-[10.5px] text-muted">
                      {manualAdjustmentCount}
                    </span>
                  </button>
                )}

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="canvas-toggle-minimap"
                    checked={showMiniMap}
                    onChange={() => setShowMiniMap((v) => !v)}
                  />
                  <span className="truncate">MiniMap</span>
                </label>

                <label className="h-[24px] px-1.5 rounded-[2px] hover:bg-surface-2 flex items-center gap-2 text-[11.5px] text-primary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="toggle-physics"
                    checked={edgePhysicsEnabled}
                    onChange={() => setEdgePhysicsEnabled((v) => !v)}
                  />
                  <span className="truncate">Edge Obstacle Routing</span>
                </label>

                <div className="border-t border-subtle my-1" />

                <button
                  type="button"
                  data-testid="layout-shortcut-radial"
                  aria-pressed={layoutMode === 'radial'}
                  onClick={() => {
                    onChangeLayoutMode('radial');
                    setOpenPopover(null);
                  }}
                  className={`h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-left flex items-center justify-between ${
                    layoutMode === 'radial'
                      ? 'bg-surface-3 text-primary font-semibold'
                      : 'text-secondary hover:text-primary hover:bg-surface-2'
                  }`}
                >
                  <span>Radial Layout</span>
                  {layoutMode === 'radial' && <Check size={12} strokeWidth={1.5} />}
                </button>

                {(layoutMode === 'strata-2d' || layoutMode === 'cutaway-25d') && (
                  <>
                    <div className="border-t border-subtle my-1" />
                    <div className="px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                      Stratum Profile
                    </div>
                    {BUILT_IN_STRATUM_PROFILES.map((profile) => {
                      const isActive = activeProfileId === profile.id;
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          data-testid={`stratum-profile-${profile.id}`}
                          aria-pressed={isActive}
                          onClick={() => {
                            setActiveProfileId(profile.id);
                            setIsolatedStratumId(null);
                            setOpenPopover(null);
                          }}
                          title={profile.description}
                          className={`h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-left flex items-center justify-between ${
                            isActive
                              ? 'bg-surface-3 text-primary font-semibold'
                              : 'text-secondary hover:text-primary hover:bg-surface-2'
                          }`}
                        >
                          <span>{getProfileMenuLabel(profile)}</span>
                          {isActive && <Check size={12} strokeWidth={1.5} />}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Export Popover */}
          <div ref={exportPopoverRef} className="relative shrink-0">
            <button
              type="button"
              data-testid="canvas-export-popover-btn"
              aria-expanded={openPopover === 'export'}
              onClick={() =>
                setOpenPopover((cur) => (cur === 'export' ? null : 'export'))
              }
              title="Export diagram (SVG, PNG, Mermaid)"
              className={`h-[22px] px-1.5 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap ${
                openPopover === 'export'
                  ? 'bg-accent text-accent-text border-accent font-semibold'
                  : 'bg-surface-1 border-subtle text-secondary hover:text-primary hover:border-strong'
              }`}
            >
              <Download size={11} strokeWidth={1.5} />
              {!isCompactBar && <span>Export</span>}
              <ChevronDown size={10} strokeWidth={1.5} />
            </button>

            {openPopover === 'export' && (
              <div
                data-testid="canvas-export-popover"
                className="absolute right-0 sm:right-auto sm:left-0 top-full mt-1 w-[204px] wb-popover p-1.5 z-50 flex flex-col gap-0.5"
              >
                <button
                  type="button"
                  data-testid="export-svg-btn"
                  disabled={positionedNodes.length === 0}
                  onClick={handleExportSvg}
                  className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-primary hover:bg-surface-2 disabled:opacity-40 flex items-center justify-between text-left"
                >
                  <span>Download SVG (.svg)</span>
                </button>
                <button
                  type="button"
                  data-testid="export-png-btn"
                  disabled={positionedNodes.length === 0 || exportStatus === 'exporting'}
                  onClick={handleExportPng}
                  className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-primary hover:bg-surface-2 disabled:opacity-40 flex items-center justify-between text-left"
                >
                  <span>
                    {exportStatus === 'exporting' ? 'Exporting PNG…' : 'Download PNG 2× (.png)'}
                  </span>
                </button>
                <div className="border-t border-subtle my-0.5" />
                <button
                  type="button"
                  data-testid="export-mermaid-btn"
                  disabled={positionedNodes.length === 0}
                  onClick={handleCopyMermaid}
                  className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-primary hover:bg-surface-2 disabled:opacity-40 flex items-center justify-between text-left"
                >
                  <span>
                    {exportStatus === 'copied' ? 'Copied' : 'Copy Mermaid (.mmd)'}
                  </span>
                  {exportStatus === 'copied' && (
                    <Check size={12} strokeWidth={1.5} className="text-status-clear shrink-0" />
                  )}
                </button>
                <div className="border-t border-subtle my-0.5" />
                <button
                  type="button"
                  data-testid="export-csv-btn"
                  onClick={handleExportCsv}
                  className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-primary hover:bg-surface-2 flex items-center justify-between text-left"
                >
                  <span>Download Glossary (.csv)</span>
                </button>
                <button
                  type="button"
                  data-testid="export-markdown-btn"
                  onClick={handleCopyMarkdown}
                  className="h-[24px] px-1.5 rounded-[2px] text-[11.5px] text-primary hover:bg-surface-2 flex items-center justify-between text-left"
                >
                  <span>
                    {exportStatus === 'copied-md' ? 'Copied' : 'Copy Markdown (.md)'}
                  </span>
                  {exportStatus === 'copied-md' && (
                    <Check size={12} strokeWidth={1.5} className="text-status-clear shrink-0" />
                  )}
                </button>
                {exportStatus === 'error' && (
                  <div className="px-1.5 py-0.5 text-[10.5px] text-status-avoid">
                    Export failed
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Cluster: Relief Toggle + Compact Zoom & Fit (no range slider) */}
        <div className="flex items-center gap-1 shrink-0 pl-1.5 sm:pl-2 border-l border-subtle">
          <div
            role="group"
            aria-label="Paper relief surface"
            className="flex items-center bg-surface-1 border border-subtle rounded-[2px] shrink-0"
          >
            <button
              type="button"
              data-testid="canvas-relief-embossed"
              aria-pressed={reliefMode === 'embossed'}
              onClick={() => setReliefMode('embossed')}
              title="Blind-embossed Limestone Paper / debossed Charcoal Slate relief"
              className={`h-[22px] px-1.5 text-[11px] font-medium border-r border-subtle rounded-none whitespace-nowrap ${
                reliefMode === 'embossed'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
            >
              {isCompactBar ? 'Emb' : 'Embossed'}
            </button>
            <button
              type="button"
              data-testid="canvas-relief-flat"
              aria-pressed={reliefMode === 'flat'}
              onClick={() => setReliefMode('flat')}
              title="Flat dot-grid architectural surface"
              className={`h-[22px] px-1.5 text-[11px] font-medium rounded-none whitespace-nowrap ${
                reliefMode === 'flat'
                  ? 'bg-accent text-accent-text font-semibold'
                  : 'text-secondary hover:text-primary hover:bg-surface-2'
              }`}
            >
              Flat
            </button>
          </div>
          <button
            type="button"
            data-testid="canvas-zoom-out"
            onClick={() => {
              userAdjustedCameraRef.current = true;
              zoomAtPoint(transform.zoom / 1.2);
            }}
            title="Zoom out (-)"
            aria-label="Zoom out"
            className={`${isTightBar ? 'hidden' : 'flex'} w-[22px] h-[22px] rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-3 text-secondary hover:text-primary items-center justify-center`}
          >
            <Minus size={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            data-testid="canvas-zoom-reset"
            onClick={() => {
              userAdjustedCameraRef.current = true;
              zoomAtPoint(1);
            }}
            title="Reset zoom to 100%"
            className="h-[22px] min-w-[38px] sm:min-w-[40px] px-1 rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-3 text-[11px] tabular-nums text-primary font-medium"
          >
            {Math.round(transform.zoom * 100)}%
          </button>
          <button
            type="button"
            data-testid="canvas-zoom-in"
            onClick={() => {
              userAdjustedCameraRef.current = true;
              zoomAtPoint(transform.zoom * 1.2);
            }}
            title="Zoom in (+)"
            aria-label="Zoom in"
            className={`${isTightBar ? 'hidden' : 'flex'} w-[22px] h-[22px] rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-3 text-secondary hover:text-primary items-center justify-center`}
          >
            <Plus size={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            data-testid="canvas-fit-view"
            onClick={fitToView}
            title="Fit to view (⌘0)"
            aria-label="Fit to view"
            className="w-[22px] h-[22px] rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-3 text-secondary hover:text-primary flex items-center justify-center"
          >
            <Maximize2 size={12} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Slim Active Scope / Isolated Floor Banner */}
      {showActiveScopeBanner && (
        <div
          data-testid="active-scope-banner"
          className="h-[22px] min-h-[22px] px-2.5 flex items-center justify-between gap-2 bg-surface-2 border-b border-subtle text-[11px] text-secondary shrink-0"
        >
          <span className="truncate tabular-nums">
            Showing <strong className="text-primary font-semibold">{positionedNodes.length}</strong> of{' '}
            {fullGraph.nodes.length} entities
            {scope === 'subgraph' ? ` · Focus (${subgraphHops} hop${subgraphHops > 1 ? 's' : ''})` : ''}
            {scope === 'gravity' ? ' · Dependency focus' : ''}
            {isolatedStratumObj ? ` · Isolated layer: ${isolatedStratumObj.title}` : ''}
          </span>
          <button
            type="button"
            data-testid="reset-canvas-scope-btn"
            onClick={() => {
              setScope('full');
              setGravityRootIri(null);
              setIsolatedStratumId(null);
              userAdjustedCameraRef.current = false;
            }}
            className="text-[11px] font-medium text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer bg-transparent border-0 p-0"
          >
            Show all
          </button>
        </div>
      )}

      {/* Docked Large-Ontology Scale Guardrail Banner */}
      {fullGraph.nodes.length > LARGE_GRAPH_NODE_THRESHOLD &&
        scope !== 'full' &&
        !largeGraphBannerDismissed && (
          <div
            data-testid="large-graph-guardrail"
            className="h-[24px] min-h-[24px] px-2 flex items-center justify-between gap-2 bg-surface-2 border-b border-subtle text-[11px] text-secondary shrink-0"
          >
            <span className="truncate tabular-nums">
              {`Large ontology (${fullGraph.nodes.length} nodes) · Showing Focus neighbourhood`}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setScope('full');
                  setGravityRootIri(null);
                }}
                className="h-[18px] px-1.5 rounded-[2px] border border-subtle bg-surface-1 hover:bg-surface-3 text-[10.5px] font-medium text-primary"
              >
                Show All
              </button>
              <button
                type="button"
                aria-label="Dismiss large ontology notice"
                onClick={() => setLargeGraphBannerDismissed(true)}
                className="w-[18px] h-[18px] rounded-[2px] flex items-center justify-center text-muted hover:text-primary hover:bg-surface-3"
              >
                <X size={11} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}

      {/* Docked Defined Class Lens Bar (read-only OWA, no SHACL toggle) */}
      {definedLensSummary && (
        <DefinedLensBar
          summary={definedLensSummary}
          showShaclOverlay={false}
          allowClosedWorldToggle={false}
          onClose={() => onChangeDefinedLensClassIri?.(null)}
        />
      )}

      {/* Central Interactive Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onMouseDown={handleBackgroundMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          touchAction: 'none',
          ...(reliefMode === 'flat' && layoutMode !== 'cutaway-25d'
            ? {
                backgroundImage: `radial-gradient(${tokens.graphDotColor} 1px, transparent 1px)`,
                backgroundSize: `${Math.max(12, Math.round(22 * transform.zoom))}px ${Math.max(
                  12,
                  Math.round(22 * transform.zoom)
                )}px`,
                backgroundPosition: `${Math.round(transform.x)}px ${Math.round(transform.y)}px`,
              }
            : {}),
          cursor: isDragging
            ? layoutMode === 'cutaway-25d'
              ? 'grabbing'
              : 'grabbing'
            : layoutMode === 'cutaway-25d' && dragMode3D === 'orbit'
            ? 'move'
            : 'grab',
        }}
        className={`relative flex-1 w-full min-w-0 min-h-0 overflow-hidden bg-canvas ${
          reliefMode === 'flat' && layoutMode !== 'cutaway-25d' ? 'graph-grid' : ''
        }`}
      >
        <PaperReliefBackdrop theme={theme} relief={reliefMode} markSrc={markSrc} />

        {/* World Transform Layer */}
        <div
          className="relative z-[1]"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transformOrigin: '0 0',
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.zoom})`,
          }}
        >
          {/* 2D MODE: Underlay SVG + Edges + Axiom Lens + HTML Cards */}
          {layoutMode !== 'cutaway-25d' && (
            <>
              <svg
                viewBox={`${-SVG_EXTENT} ${-SVG_EXTENT} ${SVG_EXTENT * 2} ${SVG_EXTENT * 2}`}
                style={{
                  position: 'absolute',
                  left: -SVG_EXTENT,
                  top: -SVG_EXTENT,
                  width: SVG_EXTENT * 2,
                  height: SVG_EXTENT * 2,
                  overflow: 'visible',
                  pointerEvents: 'none',
                  zIndex: 5,
                }}
              >
                <defs>
                  <marker
                    id="vc-arrow-sub"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto"
                  >
                    <path
                      d="M 0 1 L 9 5 L 0 9 z"
                      fill={tokens.bgCanvas}
                      stroke={tokens.borderStrong}
                      strokeWidth="1.2"
                    />
                  </marker>
                  <marker
                    id="vc-arrow-proc"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill={tokens.sigil.proc} />
                  </marker>
                  <marker
                    id="vc-arrow-accent"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill={tokens.accentPrimary} />
                  </marker>
                  <marker
                    id="vc-arrow-ind"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill={tokens.sigil.ind} />
                  </marker>
                </defs>

                {layoutMode === 'strata-2d' && (
                  <StratifiedSvgUnderlay
                    bands={layoutResult.bands}
                    layoutMode="strata-2d"
                    zSpread={camera3D.zSpread}
                    tokens={tokens}
                    hoveredStratumId={hoveredStratumId}
                    isolatedStratumId={isolatedStratumId}
                  />
                )}

                {/* Routed 2D Edges (with interactive hit paths; badges sit in foreground layer zIndex:45) */}
                {visibleEdges.map((edge) => {
                  const curve = routed2DEdges.curves.get(edge.id);
                  if (!curve) return null;
                  const srcLabel = nodeMap.get(edge.source)?.label ?? edge.source;
                  const tgtLabel = nodeMap.get(edge.target)?.label ?? edge.target;
                  const isSpotlit = isEdgeSpotlit(edge);
                  const isDimmed =
                    (Boolean(activeFocusIri) || hasRelationFocus) && !isSpotlit;
                  const strokeColor = renderEdgeStrokeColor(edge, isSpotlit);
                  const isSub =
                    edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf';
                  const isDashed =
                    edge.type === 'type' ||
                    edge.type === 'equivalentTo' ||
                    edge.type === 'inferredSubClassOf';
                  const markerEnd = isSpotlit
                    ? 'url(#vc-arrow-accent)'
                    : isSub
                    ? 'url(#vc-arrow-sub)'
                    : edge.type === 'type'
                    ? 'url(#vc-arrow-ind)'
                    : edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion'
                    ? 'url(#vc-arrow-proc)'
                    : undefined;

                  const isBendingThisEdge =
                    isDragging &&
                    dragRef.current?.kind === 'edge-bend' &&
                    dragRef.current?.edgeId === edge.id;

                  return (
                    <g key={edge.id} data-testid={`viewer-edge-${edge.id}`}>
                      <title>{`${describeEdgePlainEnglish(edge, srcLabel, tgtLabel)} · Drag arrow to bend (double-click to reset)`}</title>
                      <path
                        data-edge-hit-id={edge.id}
                        d={curve.pathData}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        strokeLinecap="round"
                        style={{
                          pointerEvents: 'stroke',
                          cursor: isBendingThisEdge ? 'grabbing' : 'grab',
                        }}
                        onMouseEnter={() => enterEdgeHover(edge.id)}
                        onMouseLeave={() => leaveEdgeHover(edge.id)}
                        onMouseDown={(e) => startEdgeBendMouseDown(e, edge, curve)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (manualEdgeRoutes[edge.id]) {
                            setManualEdgeRoutes((prev) => {
                              const next = { ...prev };
                              delete next[edge.id];
                              return next;
                            });
                          }
                        }}
                      />
                      <path
                        d={curve.pathData}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isSpotlit ? 2.2 : isSub ? 1.35 : 1.35}
                        strokeDasharray={isDashed ? '5,3' : undefined}
                        opacity={isDimmed ? 0.18 : isSpotlit ? 1 : 0.8}
                        markerEnd={markerEnd}
                        pointerEvents="none"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* HTML Node Cards */}
              {positionedNodes.map((node) => renderNodeCard(node))}

              {/* Foreground 2D Overlay SVG (above cards so every badge & ⊥ barrier is 100% clickable/draggable) */}
              <svg
                viewBox={`${-SVG_EXTENT} ${-SVG_EXTENT} ${SVG_EXTENT * 2} ${SVG_EXTENT * 2}`}
                style={{
                  position: 'absolute',
                  left: -SVG_EXTENT,
                  top: -SVG_EXTENT,
                  width: SVG_EXTENT * 2,
                  height: SVG_EXTENT * 2,
                  overflow: 'visible',
                  pointerEvents: 'none',
                  zIndex: 45,
                }}
              >
                {/* Foreground Spotlit Edge Traces, Bend Handles & Draggable Badges */}
                {visibleEdges.map((edge) => {
                  const curve = routed2DEdges.curves.get(edge.id);
                  if (!curve) return null;
                  const isSpotlit = isEdgeSpotlit(edge);
                  const isDirectlyActive =
                    hoveredEdgeId === edge.id ||
                    selectedEdgeId === edge.id ||
                    (isDragging &&
                      (dragRef.current?.kind === 'edge-bend' ||
                        dragRef.current?.kind === 'edge-label') &&
                      dragRef.current?.edgeId === edge.id);
                  const hasManualRoute = Boolean(manualEdgeRoutes[edge.id]);
                  const isDashed =
                    edge.type === 'type' ||
                    edge.type === 'equivalentTo' ||
                    edge.type === 'inferredSubClassOf';

                  const clean = formatCleanEdgeLabel(edge);
                  const hasVisibleBadge = !(clean.hidden && edge.type !== 'equivalentTo');
                  const isObjProp =
                    edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion';
                  const hideMutedNonObjBadge =
                    !isObjProp &&
                    (activeFocusIri || hasRelationFocus) &&
                    !isSpotlit &&
                    visibleEdges.length > 40;
                  const showBadge = hasVisibleBadge && !hideMutedNonObjBadge;

                  if (!showBadge && !isDirectlyActive && !hasManualRoute) {
                    return null;
                  }

                  const srcLabel = nodeMap.get(edge.source)?.label ?? edge.source;
                  const tgtLabel = nodeMap.get(edge.target)?.label ?? edge.target;
                  const placement = routed2DEdges.labelPositions.get(edge.id);
                  const manual = manualEdgeLabelOffsets[edge.id];
                  const baseX = placement?.x ?? curve.midX;
                  const baseY = placement?.y ?? curve.midY;
                  const lx = baseX + (manual?.dx ?? 0);
                  const ly = baseY + (manual?.dy ?? 0);
                  const text = showBadge ? formatEdgeBadgeGlyph(edge) : '';
                  const chipW = Math.max(28, Math.round(text.length * 6.2 + 12));
                  const strokeColor = renderEdgeStrokeColor(edge, isSpotlit);
                  const isBeingDragged =
                    isDragging &&
                    dragRef.current?.kind === 'edge-label' &&
                    dragRef.current?.edgeId === edge.id;
                  const isBendingEdge =
                    isDragging &&
                    dragRef.current?.kind === 'edge-bend' &&
                    dragRef.current?.edgeId === edge.id;
                  const bendPt = curve.bendPoint ?? { x: curve.midX, y: curve.midY };
                  const bendHandleY =
                    showBadge && Math.hypot(lx - bendPt.x, ly - bendPt.y) < 12
                      ? ly - 14
                      : bendPt.y;

                  return (
                    <g key={`fg_${edge.id}`} pointerEvents="none">
                      {isDirectlyActive && (
                        <path
                          d={curve.pathData}
                          fill="none"
                          stroke={tokens.accentPrimary}
                          strokeOpacity={0.38}
                          strokeWidth={2}
                          strokeDasharray={isDashed ? '5,3' : undefined}
                          pointerEvents="none"
                        />
                      )}

                      {showBadge && (
                        <g
                          data-testid={`edge-badge-${edge.id}`}
                          opacity={(activeFocusIri || hasRelationFocus) && !isSpotlit ? 0.22 : 0.98}
                          style={{
                            pointerEvents: 'all',
                            cursor: isBeingDragged ? 'grabbing' : 'grab',
                          }}
                          onMouseEnter={() => enterEdgeHover(edge.id)}
                          onMouseLeave={() => leaveEdgeHover(edge.id)}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            cancelPanAnimation();
                            if (
                              hoverEdgeClearRafRef.current !== null &&
                              typeof cancelAnimationFrame === 'function'
                            ) {
                              cancelAnimationFrame(hoverEdgeClearRafRef.current);
                              hoverEdgeClearRafRef.current = null;
                            }
                            setHoveredEdgeId(edge.id);
                            dragRef.current = {
                              kind: 'edge-label',
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startTransformX: transform.x,
                              startTransformY: transform.y,
                              startCamera: { ...camera3D },
                              edgeId: edge.id,
                              edgePropertyIri: edge.propertyIri,
                              startOffsetX: manual?.dx ?? 0,
                              startOffsetY: manual?.dy ?? 0,
                              hasMoved: false,
                            };
                            isDraggingRef.current = true;
                            setIsDragging(true);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (manual) {
                              setManualEdgeLabelOffsets((prev) => {
                                const next = { ...prev };
                                delete next[edge.id];
                                return next;
                              });
                            }
                          }}
                        >
                          <title>{`${describeEdgePlainEnglish(edge, srcLabel, tgtLabel)} · Drag label to reposition (double-click to reset)`}</title>
                          {(placement?.displaced || manual) && (
                            <line
                              x1={placement?.anchorX ?? curve.midX}
                              y1={placement?.anchorY ?? curve.midY}
                              x2={lx}
                              y2={ly}
                              stroke={isSpotlit ? tokens.accentPrimary : tokens.borderSubtle}
                              strokeWidth={0.9}
                              strokeDasharray="2,2"
                              pointerEvents="none"
                            />
                          )}
                          <rect
                            x={lx - chipW / 2}
                            y={ly - 9}
                            width={chipW}
                            height={18}
                            rx={2}
                            fill={isSpotlit ? tokens.bgSurface2 : tokens.bgSurface1}
                            stroke={
                              isSpotlit
                                ? tokens.accentPrimary
                                : isObjProp
                                ? tokens.sigil.proc
                                : tokens.borderSubtle
                            }
                            strokeWidth={isSpotlit ? 1.4 : 0.95}
                          />
                          <text
                            x={lx}
                            y={ly + 3.5}
                            textAnchor="middle"
                            fill={isSpotlit ? tokens.accentPrimary : strokeColor}
                            fontSize="10.2"
                            fontFamily={FONT_SANS}
                            fontWeight={isSpotlit || isObjProp ? '600' : '500'}
                            pointerEvents="none"
                          >
                            {text}
                          </text>
                        </g>
                      )}

                      {(isDirectlyActive || (!showBadge && hasManualRoute)) && (
                        <circle
                          data-testid={`edge-bend-handle-${edge.id}`}
                          cx={bendPt.x}
                          cy={bendHandleY}
                          r={isBendingEdge ? 5 : 4}
                          fill={hasManualRoute ? tokens.accentPrimary : tokens.bgSurface1}
                          stroke={tokens.accentPrimary}
                          strokeWidth={1.4}
                          style={{
                            pointerEvents: 'all',
                            cursor: isBendingEdge ? 'grabbing' : 'grab',
                          }}
                          onMouseEnter={() => enterEdgeHover(edge.id)}
                          onMouseLeave={() => leaveEdgeHover(edge.id)}
                          onMouseDown={(e) => startEdgeBendMouseDown(e, edge, curve)}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            if (hasManualRoute) {
                              setManualEdgeRoutes((prev) => {
                                const next = { ...prev };
                                delete next[edge.id];
                                return next;
                              });
                            }
                          }}
                        >
                          <title>Drag to bend arrow curve (double-click to reset)</title>
                        </circle>
                      )}
                    </g>
                  );
                })}

                {/* Defined Class Funnel & Contextual Interactive Disjointness Fault Lines */}
                <AxiomLensSvgOverlay
                  definedLensSummary={definedLensSummary}
                  showShaclOverlay={false}
                  showDisjointnessLens={showDisjointness}
                  disjointBarriers={disjointBarriers}
                  nodeMap={nodeMap}
                  tokens={tokens}
                  activeFocusIri={activeFocusIri}
                  hoveredBarrierId={hoveredBarrier?.id ?? null}
                  selectedBarrierId={selectedBarrier?.id ?? null}
                  onHoverBarrier={handleBarrierHover}
                  onSelectBarrier={(barrier) => {
                    setSelectedEdgeId(null);
                    setSelectedBarrier((cur) => (cur?.id === barrier.id ? null : barrier));
                  }}
                  onInspectViolatedDisjointness={(iri) => onSelectEntity(iri)}
                />
              </svg>
            </>
          )}

          {/* 3D CUTAWAY STRATIFIED MODE: Interleaved Foundation -> Decks -> Nodes -> Conduits -> Columns */}
          {layoutMode === 'cutaway-25d' && (
            <>
              <Stratified3DFoundationSvg
                decks={decksBottomUp}
                camera3D={camera3D}
                tokens={tokens}
                zIndex={4}
              />

              {decksBottomUp.map((deck, idx) => {
                const onDeck = positionedNodes.filter(
                  (n) => n.stratumId === deck.stratum.id
                );
                const isSolo = isolatedStratumId === deck.stratum.id;
                const isDimmed = Boolean(isolatedStratumId && !isSolo);
                const baseZ = 10 + idx * 10;

                return (
                  <React.Fragment key={deck.stratum.id}>
                    <Stratified3DDeckSvg
                      deck={deck}
                      nodesOnDeck={onDeck}
                      camera3D={camera3D}
                      tokens={tokens}
                      portals={portalsByStratumId.get(deck.stratum.id) ?? []}
                      isHovered={hoveredStratumId === deck.stratum.id}
                      isSolo={isSolo}
                      isDimmed={isDimmed}
                      isDark={theme === 'night'}
                      viewportZoom={transform.zoom}
                      compactPlaque
                      onToggleSolo={handleToggleIsolateStratum}
                      zIndex={baseZ}
                    />
                    {onDeck.map((node) => renderNodeCard(node, baseZ + 3))}
                  </React.Fragment>
                );
              })}

              {/* 3D Edges & Foreground Columns */}
              <svg
                viewBox="-2800 -2800 5600 5600"
                style={{
                  position: 'absolute',
                  left: -2800,
                  top: -2800,
                  width: 5600,
                  height: 5600,
                  overflow: 'visible',
                  pointerEvents: 'none',
                  zIndex: 60,
                }}
              >
                {visibleEdges.map((edge, idx) => {
                  const src = nodeMap.get(edge.source);
                  const tgt = nodeMap.get(edge.target);
                  if (!src || !tgt) return null;

                  const isCross = src.stratumId !== tgt.stratumId;
                  const isSpotlit = isEdgeSpotlit(edge);
                  if (!isSpotlit && edgeVisibility3D === 'cross' && !isCross) return null;
                  if (!isSpotlit && edgeVisibility3D === 'smart' && !isCross) return null;

                  const bow = ((idx % 5) - 2) * 14;
                  const curve3d = compute3DEdgeCurve(
                    src,
                    tgt,
                    camera3D,
                    layoutResult.centerZ,
                    bow
                  );
                  const color = renderEdgeStrokeColor(edge, isSpotlit);
                  const isObjProp =
                    edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion';
                  const opacity = isSpotlit
                    ? 0.98
                    : isolatedStratumId
                    ? 0.14
                    : edgeVisibility3D === 'all'
                    ? 0.68
                    : 0.48;
                  const showBadge3D = isSpotlit || (isObjProp && isCross);
                  const badgeText = showBadge3D ? formatEdgeBadgeGlyph(edge) : '';
                  const chipW = Math.max(30, Math.round(badgeText.length * 6.1 + 12));

                  return (
                    <g key={`e3d_${edge.id}`} data-testid={`viewer-edge-3d-${edge.id}`}>
                      <title>{describeEdgePlainEnglish(edge, src.label, tgt.label)}</title>
                      <path
                        data-edge-hit-3d-id={edge.id}
                        d={curve3d.d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        strokeLinecap="round"
                        style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                        onMouseEnter={() => enterEdgeHover(edge.id)}
                        onMouseLeave={() => leaveEdgeHover(edge.id)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedBarrier(null);
                          setSelectedEdgeId(edge.id);
                          if (edge.propertyIri) {
                            onSelectEntity(edge.propertyIri, 'ObjectProperty');
                          }
                        }}
                      />
                      <path
                        d={curve3d.d}
                        fill="none"
                        stroke={color}
                        strokeWidth={isSpotlit ? 2.2 : isCross ? 1.5 : 1.15}
                        strokeDasharray={isCross && edge.type !== 'subClassOf' ? '4,3' : undefined}
                        opacity={opacity}
                        pointerEvents="none"
                      />
                      {showBadge3D && (
                        <g
                          style={{ pointerEvents: 'all', cursor: 'pointer' }}
                          opacity={isSpotlit ? 1 : 0.92}
                          onMouseEnter={() => enterEdgeHover(edge.id)}
                          onMouseLeave={() => leaveEdgeHover(edge.id)}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBarrier(null);
                            setSelectedEdgeId(edge.id);
                            if (edge.propertyIri) {
                              onSelectEntity(edge.propertyIri, 'ObjectProperty');
                            }
                          }}
                        >
                          <rect
                            x={curve3d.mid.x - chipW / 2}
                            y={curve3d.mid.y - 9}
                            width={chipW}
                            height={18}
                            rx={2}
                            fill={isSpotlit ? tokens.bgSurface2 : tokens.bgSurface1}
                            stroke={isSpotlit ? tokens.accentPrimary : color}
                            strokeWidth={isSpotlit ? 1.4 : 0.95}
                          />
                          <text
                            x={curve3d.mid.x}
                            y={curve3d.mid.y + 3.5}
                            textAnchor="middle"
                            fill={isSpotlit ? tokens.accentPrimary : color}
                            fontSize="10"
                            fontFamily={FONT_SANS}
                            fontWeight="600"
                            pointerEvents="none"
                          >
                            {badgeText}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                <Stratified3DForegroundColumnsSvg
                  decks={decksBottomUp}
                  camera3D={camera3D}
                  tokens={tokens}
                />
              </svg>
            </>
          )}
        </div>

        {/* Empty State */}
        {positionedNodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="px-3 py-2 bg-surface-1 border border-subtle rounded-[2px] text-[12px] text-muted">
              No entities match the active scope
            </div>
          </div>
        )}

        {/* Docked Bottom-Right MiniMap (flush corner, 1px hairline border, 0px radius, zero shadow) */}
        {showMiniMap && positionedNodes.length > 0 && (
          <div
            data-testid="viewer-minimap"
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute right-0 bottom-0 z-30 border-t border-l border-strong bg-surface-1 rounded-none select-none overflow-hidden"
            style={{ width: MINIMAP_W, height: MINIMAP_H }}
          >
            <svg
              width={MINIMAP_W}
              height={MINIMAP_H}
              onClick={handleMiniMapClick}
              className="block cursor-crosshair"
            >
              {positionedNodes.map((n) => {
                const sigil =
                  n.type === 'NamedIndividual'
                    ? 'ind'
                    : n.type === 'ObjectProperty'
                    ? 'proc'
                    : n.type === 'DataProperty'
                    ? 'qual'
                    : resolveBfoSigilKind(n.bfoCategory !== 'Other' ? n.bfoCategory : n.id);
                const sigilColor =
                  sigil === 'entailed'
                    ? tokens.accentEntail
                    : sigil === 'synthesized'
                    ? tokens.accentOchre
                    : tokens.sigil[sigil];
                const isSelected = selectedEntityIri === n.id;
                return (
                  <rect
                    key={`mm_${n.id}`}
                    x={n.x * miniMapData.scale + miniMapData.offsetX}
                    y={n.y * miniMapData.scale + miniMapData.offsetY}
                    width={Math.max(3, n.width * miniMapData.scale)}
                    height={Math.max(2, n.height * miniMapData.scale)}
                    fill={isSelected ? tokens.accentPrimary : sigilColor}
                    fillOpacity={isSelected ? 1 : 0.65}
                  />
                );
              })}
              <rect
                x={miniMapData.viewRect.x}
                y={miniMapData.viewRect.y}
                width={miniMapData.viewRect.width}
                height={miniMapData.viewRect.height}
                fill={tokens.accentPrimary}
                fillOpacity={0.08}
                stroke={tokens.accentPrimary}
                strokeWidth={1}
              />
            </svg>
          </div>
        )}
      </div>

      {/* Permanently Mounted 24px Bottom Relation / Entity Readout Strip (zero mount/unmount layout shift on hover or click) */}
      <div
        data-testid="relation-readout-bar"
        className="h-[24px] min-h-[24px] px-2.5 flex items-center justify-between gap-2 bg-surface-2 border-t border-subtle text-[11px] text-secondary shrink-0 overflow-hidden select-none"
      >
        {activeBarrier ? (
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-semibold text-status-avoid shrink-0">⊥ Mutually exclusive:</span>
            <button
              type="button"
              onClick={() => {
                setSelectedBarrier(null);
                onSelectEntity(activeBarrier.classA, 'Class');
              }}
              className="text-primary font-medium hover:text-accent hover:underline truncate cursor-pointer bg-transparent border-0 p-0"
            >
              {nodeMap.get(activeBarrier.classA)?.label ?? activeBarrier.classA}
            </button>
            <span className="text-status-avoid font-semibold shrink-0">⊥</span>
            <button
              type="button"
              onClick={() => {
                setSelectedBarrier(null);
                onSelectEntity(activeBarrier.classB, 'Class');
              }}
              className="text-primary font-medium hover:text-accent hover:underline truncate cursor-pointer bg-transparent border-0 p-0"
            >
              {nodeMap.get(activeBarrier.classB)?.label ?? activeBarrier.classB}
            </button>
            <span className="hidden sm:inline text-muted truncate">
              — cannot share any instance
            </span>
          </div>
        ) : activeEdge ? (
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <button
              type="button"
              onClick={() => onSelectEntity(activeEdge.source)}
              className="text-primary font-medium hover:text-accent hover:underline truncate cursor-pointer bg-transparent border-0 p-0"
            >
              {nodeMap.get(activeEdge.source)?.label ?? activeEdge.source}
            </button>
            <span className="text-muted shrink-0">→</span>
            {activeEdge.propertyIri ? (
              <button
                type="button"
                onClick={() => onSelectEntity(activeEdge.propertyIri!, 'ObjectProperty')}
                className="text-accent font-semibold hover:underline shrink-0 cursor-pointer bg-transparent border-0 p-0"
                title="Open this property in the inspector"
              >
                {formatEdgeBadgeGlyph(activeEdge).replace(/^→\s*/, '')}
              </button>
            ) : (
              <span className="text-primary font-semibold shrink-0">
                {formatEdgeBadgeGlyph(activeEdge).replace(/^→\s*/, '')}
              </span>
            )}
            <span className="text-muted shrink-0">→</span>
            <button
              type="button"
              onClick={() => onSelectEntity(activeEdge.target)}
              className="text-primary font-medium hover:text-accent hover:underline truncate cursor-pointer bg-transparent border-0 p-0"
            >
              {nodeMap.get(activeEdge.target)?.label ?? activeEdge.target}
            </button>
            {activeEdge.quantifier === 'some' && (
              <span className="hidden md:inline text-muted truncate">
                · every source has ≥1
              </span>
            )}
            {activeEdge.quantifier === 'only' && (
              <span className="hidden md:inline text-muted truncate">
                · only targets this class
              </span>
            )}
            {activeEdge.quantifier === 'domain->range' && (
              <span className="hidden md:inline text-muted truncate">
                · domain → range
              </span>
            )}
          </div>
        ) : activePropertyIri ? (
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <PriorySigil
              kind={
                ontology.getEntity(activePropertyIri)?.type === 'DataProperty'
                  ? 'qual'
                  : 'proc'
              }
            />
            <span className="text-primary font-semibold truncate">
              {ontology.getEntity(activePropertyIri)?.label ||
                formatCurie(ontology, activePropertyIri).curie}
            </span>
            <span className="text-muted tabular-nums shrink-0">
              · {activePropertyData.matchedEdges.length}{' '}
              {activePropertyData.matchedEdges.length === 1 ? 'link' : 'links'} on canvas
            </span>
            {activePropertyData.matchedEdges[0] && (
              <span className="hidden md:inline text-muted truncate">
                ({nodeMap.get(activePropertyData.matchedEdges[0].source)?.label} →{' '}
                {nodeMap.get(activePropertyData.matchedEdges[0].target)?.label})
              </span>
            )}
          </div>
        ) : activeFocusIri && nodeMap.has(activeFocusIri) ? (
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            {(() => {
              const focusNodeObj = nodeMap.get(activeFocusIri)!;
              const focusSigil =
                focusNodeObj.type === 'NamedIndividual'
                  ? 'ind'
                  : focusNodeObj.type === 'ObjectProperty'
                  ? 'proc'
                  : focusNodeObj.type === 'DataProperty'
                  ? 'qual'
                  : resolveBfoSigilKind(
                      focusNodeObj.bfoCategory && focusNodeObj.bfoCategory !== 'Other'
                        ? focusNodeObj.bfoCategory
                        : focusNodeObj.id
                    );
              return (
                <>
                  <PriorySigil kind={focusSigil} />
                  <span className="text-primary font-medium truncate">{focusNodeObj.label}</span>
                  <code className="text-[10.5px] text-muted truncate">
                    {formatCurie(ontology, focusNodeObj.id).curie}
                  </code>
                </>
              );
            })()}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0 truncate text-muted tabular-nums">
            <span>
              {positionedNodes.length} entities · {visibleEdges.length} relations
            </span>
          </div>
        )}

        <div className="flex items-center gap-2.5 shrink-0">
          {activeEdge && manualEdgeRoutes[activeEdge.id] && (
            <button
              type="button"
              onClick={() =>
                setManualEdgeRoutes((prev) => {
                  const next = { ...prev };
                  delete next[activeEdge.id];
                  return next;
                })
              }
              className="text-[10.5px] text-accent hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              Reset arrow
            </button>
          )}
          {activeEdge && manualEdgeLabelOffsets[activeEdge.id] && (
            <button
              type="button"
              onClick={() =>
                setManualEdgeLabelOffsets((prev) => {
                  const next = { ...prev };
                  delete next[activeEdge.id];
                  return next;
                })
              }
              className="text-[10.5px] text-accent hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              Reset label
            </button>
          )}
          {!activeEdge && (manualRouteCount > 0 || manualOffsetCount > 0) && (
            <button
              type="button"
              onClick={() => {
                setManualEdgeLabelOffsets({});
                setManualEdgeRoutes({});
              }}
              className="text-[10.5px] text-accent hover:underline tabular-nums bg-transparent border-0 p-0 cursor-pointer"
            >
              Reset moved ({manualAdjustmentCount})
            </button>
          )}
          {(selectedEdgeId || selectedBarrier) && (
            <button
              type="button"
              onClick={() => {
                setSelectedEdgeId(null);
                setSelectedBarrier(null);
              }}
              aria-label="Clear relation highlight"
              className="text-muted hover:text-primary bg-transparent border-0 p-0 cursor-pointer"
            >
              <X size={12} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
