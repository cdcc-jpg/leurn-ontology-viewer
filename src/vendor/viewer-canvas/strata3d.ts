/**
 * 3D Co-Axial Stratified Architecture Engine:
 * True perspective camera (yaw, pitch, zSpread, focalLength),
 * co-axial deck grid layout with cross-stratum shaft alignment,
 * extruded 3D slab faces with camera-facing back-face culling,
 * corner Z-elevation columns, and 3D Bézier slab-piercing conduits.
 */

import {
  Ontology,
  StratumDefinition,
  StratumHierarchyContext,
  StratumProfile,
  classifyEntityStratum,
} from '@leurn/core';
import type { GraphEdge, GraphNode, StratumBandGeometry } from './layout.js';

export interface Camera3DState {
  yawDeg: number;
  pitchDeg: number;
  zSpread: number;
  focalLength: number;
  panWorldX?: number;
  panWorldY?: number;
  panWorldZ?: number;
}

export const DEFAULT_CAMERA_3D: Camera3DState = {
  yawDeg: -28,
  pitchDeg: 36,
  zSpread: 340,
  focalLength: 4800,
};

export const CAMERA_3D_PRESETS: Record<
  'iso' | 'side' | 'plan',
  Pick<Camera3DState, 'yawDeg' | 'pitchDeg'>
> = {
  iso: { yawDeg: -28, pitchDeg: 36 },
  side: { yawDeg: -10, pitchDeg: 17 },
  plan: { yawDeg: -18, pitchDeg: 72 },
};

export const SLAB_THICKNESS_3D = 26;
export const PLINTH_Z_3D = -30;
export const PEDESTAL_STEM_PX = 12;
export const STRATA_3D_CARD_WIDTH = 196;
export const STRATA_3D_CARD_HEIGHT = 50;

export interface Projected3DPoint {
  x: number;
  y: number;
  depth: number;
  scale: number;
}

export interface SlabSideWallQuad {
  points: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint];
  pointsAttr: string;
  tone: 'front' | 'side';
}

export interface ProjectedGridLine3D {
  p0: Projected3DPoint;
  p1: Projected3DPoint;
}

export interface NodeFloorPad3D {
  nodeId: string;
  pointsAttr: string;
  anchor: Projected3DPoint;
  stemTop: { x: number; y: number };
}

export interface ProjectedDeckSlab3D {
  stratum: StratumDefinition;
  paintIdx: number;
  worldZ: number;
  topCorners: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint];
  bottomCorners: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint];
  topPointsAttr: string;
  sideWalls: SlabSideWallQuad[];
  gridLines: ProjectedGridLine3D[];
  nodePads: NodeFloorPad3D[];
  plaqueAnchor: { x: number; y: number };
  leaderStart: { x: number; y: number };
}

export interface FoundationColumn3D {
  cornerIndex: number;
  bottom: Projected3DPoint;
  top: Projected3DPoint;
  isBackColumn: boolean;
  ticks: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    label?: string;
  }>;
}

export interface Foundation3DGeometry {
  plinthPointsAttr: string;
  plinthCorners: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint];
  columns: FoundationColumn3D[];
}

export interface PortalRing3D {
  x: number;
  y: number;
  rx: number;
  ry: number;
  scale: number;
  stratumId: string;
  paintIdx: number;
  worldZ: number;
}

export interface Stratified3DLayoutResult {
  nodes: GraphNode[];
  decks: StratumBandGeometry[];
  centerZ: number;
  deckW: number;
  deckD: number;
}

/**
 * Translates the 3D camera look-target along camera-relative Right (X), Depth (Y),
 * and Vertical Elevation (Z) axes with bounded ranges.
 */
export function panCamera3DByAxes(
  camera: Camera3DState,
  deltaRight: number,
  deltaDepth: number,
  deltaUpZ: number
): Camera3DState {
  const yaw = (camera.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rawX = (camera.panWorldX ?? 0) + deltaRight * cosY - deltaDepth * sinY;
  const rawY = (camera.panWorldY ?? 0) - deltaRight * sinY - deltaDepth * cosY;
  const rawZ = (camera.panWorldZ ?? 0) + deltaUpZ;
  const clamp = (v: number, lim: number) =>
    Math.round(Math.max(-lim, Math.min(lim, v)) * 10) / 10;
  return {
    ...camera,
    panWorldX: clamp(rawX, 2200),
    panWorldY: clamp(rawY, 2200),
    panWorldZ: clamp(rawZ, 1600),
  };
}

/**
 * Projects a 3D world point (wx, wy, wz) through camera yaw, pitch, and perspective focalLength.
 * Smaller/negative depth values are closer to the viewer (`scale > 1`).
 */
export function project3DPoint(
  wx: number,
  wy: number,
  wz: number,
  camera: Camera3DState,
  centerZ = 0
): Projected3DPoint {
  const yaw = (camera.yawDeg * Math.PI) / 180;
  const pitch = (camera.pitchDeg * Math.PI) / 180;
  const px = wx - (camera.panWorldX ?? 0);
  const py = wy - (camera.panWorldY ?? 0);
  const zc = wz - centerZ - (camera.panWorldZ ?? 0);

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);

  const x1 = px * cosY - py * sinY;
  const y1 = px * sinY + py * cosY; // +y1 points toward viewer / screen bottom
  const x2 = x1;
  const y2 = y1 * sinP - zc * cosP;
  const depth = -y1 * cosP - zc * sinP;

  const scale =
    camera.focalLength > 0
      ? camera.focalLength / Math.max(450, camera.focalLength + depth)
      : 1;

  return {
    x: Math.round(x2 * scale * 100) / 100,
    y: Math.round(y2 * scale * 100) / 100,
    depth,
    scale,
  };
}

function pushMinHeap(heap: number[], val: number): void {
  heap.push(val);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent] <= heap[i]) break;
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function popMinHeap(heap: number[]): number {
  const top = heap[0];
  const last = heap.pop()!;
  const len = heap.length;
  if (len > 0) {
    heap[0] = last;
    let i = 0;
    while (true) {
      const left = (i << 1) + 1;
      if (left >= len) break;
      const right = left + 1;
      const smallest = right < len && heap[right] < heap[left] ? right : left;
      if (heap[i] <= heap[smallest]) break;
      const tmp = heap[i];
      heap[i] = heap[smallest];
      heap[smallest] = tmp;
      i = smallest;
    }
  }
  return top;
}

/**
 * Deterministic O((N + E) log N) intra-stratum topological ordering.
 * Orders ancestors / upstream source nodes before descendants / targets,
 * breaking cycles and ties deterministically by (in-degree, label, id).
 */
export function orderNodesTopologicallyInStratum(
  stratumNodes: GraphNode[],
  edges: GraphEdge[]
): GraphNode[] {
  const n = stratumNodes.length;
  if (n <= 1) return [...stratumNodes];

  // Pre-sort once by (label, id) so tie-breaking during Kahn traversal uses O(1) integer rank.
  const sortedNodes = [...stratumNodes].sort((a, b) => {
    const lc = (a.label || a.id).localeCompare(b.label || b.id);
    return lc !== 0 ? lc : a.id.localeCompare(b.id);
  });

  const rankById = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    rankById.set(sortedNodes[i].id, i);
  }

  const inDeg = new Int32Array(n);
  const outAdj: number[][] = Array.from({ length: n }, () => []);
  const seenEdge = new Set<string>();

  for (const e of edges) {
    if (e.source === e.target) continue;
    const isHier =
      e.type === 'subClassOf' || e.type === 'inferredSubClassOf' || e.type === 'type';
    const fromId = isHier ? e.target : e.source;
    const toId = isHier ? e.source : e.target;
    const fromRank = rankById.get(fromId);
    const toRank = rankById.get(toId);
    if (fromRank === undefined || toRank === undefined) continue;

    const edgeKey = `${fromRank}:${toRank}`;
    if (seenEdge.has(edgeKey)) continue;
    seenEdge.add(edgeKey);

    outAdj[fromRank].push(toRank);
    inDeg[toRank]++;
  }

  const readyHeap: number[] = [];
  for (let r = 0; r < n; r++) {
    if (inDeg[r] === 0) {
      // Ascending insertion preserves the min-heap invariant without sifting.
      readyHeap.push(r);
    }
  }

  const processed = new Uint8Array(n);
  const ordered: GraphNode[] = [];

  while (ordered.length < n) {
    let pick: number;
    if (readyHeap.length > 0) {
      pick = popMinHeap(readyHeap);
    } else {
      // Break cycle deterministically: lowest remaining in-degree, then lowest rank (label, id)
      let bestRank = -1;
      let bestDeg = Infinity;
      for (let r = 0; r < n; r++) {
        if (processed[r]) continue;
        const d = inDeg[r];
        if (d < bestDeg) {
          bestDeg = d;
          bestRank = r;
          if (d === 0) break;
        }
      }
      pick = bestRank;
    }

    processed[pick] = 1;
    ordered.push(sortedNodes[pick]);

    const neighbors = outAdj[pick];
    for (let k = 0; k < neighbors.length; k++) {
      const nxt = neighbors[k];
      if (!processed[nxt]) {
        const nextDeg = inDeg[nxt] - 1;
        inDeg[nxt] = nextDeg;
        if (nextDeg <= 0) {
          inDeg[nxt] = 0;
          pushMinHeap(readyHeap, nxt);
        }
      }
    }
  }

  return ordered;
}

/**
 * Co-axial 3D deck layout: places all strata on identical `(worldX, worldY)` floorplates
 * separated along `worldZ = paintIdx * camera.zSpread`, aligns cross-stratum columns via
 * 2-pass 2D grid barycenter assignment, and projects upright pedestal cards.
 */
export function layoutStratified3D(
  nodes: GraphNode[],
  edges: GraphEdge[],
  ontology: Ontology,
  profile: StratumProfile,
  camera: Camera3DState = DEFAULT_CAMERA_3D,
  hierarchy?: StratumHierarchyContext | null
): Stratified3DLayoutResult {
  // Order strata ground-to-top for Z elevation (highest `order` = ground paintIdx 0 -> `order: 0` = top)
  const paintStrata = [...profile.strata].sort((a, b) => b.order - a.order);
  if (paintStrata.length === 0) {
    return { nodes: [], decks: [], centerZ: 0, deckW: 760, deckD: 440 };
  }

  const nodeMap = new Map<string, GraphNode>();
  nodes.forEach((n) => {
    nodeMap.set(n.id, {
      ...n,
      width: STRATA_3D_CARD_WIDTH,
      height: STRATA_3D_CARD_HEIGHT,
    });
  });

  const bucketByStratumId = new Map<string, GraphNode[]>();
  const paintIdxByStratumId = new Map<string, number>();
  paintStrata.forEach((s, pIdx) => {
    bucketByStratumId.set(s.id, []);
    paintIdxByStratumId.set(s.id, pIdx);
  });

  const nodePaintIdx = new Map<string, number>();
  for (const node of nodeMap.values()) {
    const classified = classifyEntityStratum(node.id, ontology, profile, hierarchy);
    const targetStratum = bucketByStratumId.has(classified.id)
      ? classified
      : paintStrata[0];
    const pIdx = paintIdxByStratumId.get(targetStratum.id) ?? 0;

    node.stratumId = targetStratum.id;
    node.zElevation = targetStratum.zElevation;
    node.stratumPaintIdx = pIdx;
    nodePaintIdx.set(node.id, pIdx);
    bucketByStratumId.get(targetStratum.id)!.push(node);
  }

  // Uniform deck grid sizing derived from the busiest stratum
  const maxNodesInAnyStratum = Math.max(
    1,
    ...Array.from(bucketByStratumId.values()).map((b) => b.length)
  );
  const cols = Math.min(
    6,
    Math.max(2, Math.ceil(Math.sqrt(maxNodesInAnyStratum * 1.65)))
  );
  const rows = Math.max(2, Math.ceil(maxNodesInAnyStratum / cols));

  const cellW = 236;
  const cellH = 168;
  const deckPadX = 48;
  const deckPadY = 46;

  const deckW = Math.max(660, (cols - 1) * cellW + STRATA_3D_CARD_WIDTH + deckPadX * 2);
  const deckD = Math.max(360, (rows - 1) * cellH + STRATA_3D_CARD_HEIGHT + deckPadY * 2);

  // Build ordered slot coordinates centered around (0, 0) on the deck
  const slots: Array<{ wx: number; wy: number }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        wx: (c - (cols - 1) / 2) * cellW,
        wy: (r - (rows - 1) / 2) * cellH,
      });
    }
  }

  // Initial topological placement per deck (centering smaller strata on inner grid slots)
  const topoByStratum = new Map<string, GraphNode[]>();
  const centerSortedSlots = [...slots].sort((a, b) => {
    const da = a.wx * a.wx * 0.65 + a.wy * a.wy;
    const db = b.wx * b.wx * 0.65 + b.wy * b.wy;
    if (Math.abs(da - db) > 1e-3) return da - db;
    if (Math.abs(a.wy - b.wy) > 1e-3) return a.wy - b.wy;
    return a.wx - b.wx;
  });

  for (const s of paintStrata) {
    const bucket = bucketByStratumId.get(s.id)!;
    const ordered = orderNodesTopologicallyInStratum(bucket, edges);
    topoByStratum.set(s.id, ordered);

    const chosenSlots =
      ordered.length <= slots.length
        ? centerSortedSlots
            .slice(0, ordered.length)
            .sort((a, b) => (Math.abs(a.wy - b.wy) > 1 ? a.wy - b.wy : a.wx - b.wx))
        : slots;

    ordered.forEach((n, idx) => {
      const slot = chosenSlots[idx % chosenSlots.length];
      n.worldX = Math.round(slot.wx);
      n.worldY = Math.round(slot.wy);
    });
  }

  // Cross-stratum undirected adjacency for 2-pass vertical shaft alignment
  const crossAdj = new Map<string, Set<string>>();
  for (const n of nodeMap.values()) crossAdj.set(n.id, new Set());
  for (const e of edges) {
    if (e.source === e.target) continue;
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    if (nodePaintIdx.get(e.source) === nodePaintIdx.get(e.target)) continue;
    crossAdj.get(e.source)!.add(e.target);
    crossAdj.get(e.target)!.add(e.source);
  }

  const alignStratumSlots = (s: StratumDefinition) => {
    const ordered = topoByStratum.get(s.id) || [];
    if (ordered.length <= 1) return;

    const topoIndex = new Map(ordered.map((n, i) => [n.id, i]));
    const prioritized = [...ordered].sort((a, b) => {
      const degA = crossAdj.get(a.id)?.size ?? 0;
      const degB = crossAdj.get(b.id)?.size ?? 0;
      if (degB !== degA) return degB - degA;
      return (topoIndex.get(a.id) ?? 0) - (topoIndex.get(b.id) ?? 0);
    });

    const usedSlotIndices = new Set<number>();
    const candidateSlots =
      ordered.length <= slots.length
        ? centerSortedSlots.slice(0, Math.min(slots.length, Math.max(ordered.length + 2, ordered.length)))
        : slots;

    for (const n of prioritized) {
      const neighbors = crossAdj.get(n.id);
      let targetWx = n.worldX ?? 0;
      let targetWy = n.worldY ?? 0;
      if (neighbors && neighbors.size > 0) {
        let sx = 0;
        let sy = 0;
        let cnt = 0;
        for (const nbId of neighbors) {
          const nb = nodeMap.get(nbId);
          if (nb && typeof nb.worldX === 'number' && typeof nb.worldY === 'number') {
            sx += nb.worldX;
            sy += nb.worldY;
            cnt++;
          }
        }
        if (cnt > 0) {
          targetWx = sx / cnt;
          targetWy = sy / cnt;
        }
      }

      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < candidateSlots.length; i++) {
        if (usedSlotIndices.has(i)) continue;
        const sl = candidateSlots[i];
        const dist = (sl.wx - targetWx) ** 2 + (sl.wy - targetWy) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) {
        for (let i = 0; i < slots.length; i++) {
          if (!usedSlotIndices.has(i)) {
            bestIdx = i;
            break;
          }
        }
      }
      if (bestIdx >= 0) {
        usedSlotIndices.add(bestIdx);
        const chosen = candidateSlots[bestIdx] ?? slots[bestIdx];
        n.worldX = Math.round(chosen.wx);
        n.worldY = Math.round(chosen.wy);
      }
    }
  };

  // 2 passes alternating ground-to-top and top-to-ground
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < paintStrata.length; i++) {
      alignStratumSlots(paintStrata[i]);
    }
    for (let i = paintStrata.length - 2; i >= 0; i--) {
      alignStratumSlots(paintStrata[i]);
    }
  }

  const centerZ = ((paintStrata.length - 1) * camera.zSpread) / 2;

  const decks: StratumBandGeometry[] = [];
  const allNodes: GraphNode[] = [];

  paintStrata.forEach((stratum, paintIdx) => {
    const wz = paintIdx * camera.zSpread;
    const bucket = bucketByStratumId.get(stratum.id)!;

    for (const n of bucket) {
      n.worldZ = wz;
      const proj = project3DPoint(n.worldX ?? 0, n.worldY ?? 0, wz, camera, centerZ);
      n.x = Math.round(proj.x - n.width / 2);
      n.y = Math.round(proj.y - n.height - PEDESTAL_STEM_PX);
      n.anchorScreenX = Math.round(proj.x);
      n.anchorScreenY = Math.round(proj.y);
      n.depth3d = proj.depth;
      allNodes.push(n);
    }

    decks.push({
      stratum,
      x: Math.round(-deckW / 2),
      y: Math.round(-deckD / 2),
      width: deckW,
      height: deckD,
      nodeIds: bucket.map((n) => n.id),
      zElevation: stratum.zElevation,
      worldZ: wz,
      deckW,
      deckD,
      centerZ,
      paintIdx,
      totalDecks: paintStrata.length,
    });
  });

  // Sort ascending by `order` on decks return so metadata consistency matches 2D order when needed
  const orderedNodes = allNodes;

  return {
    nodes: orderedNodes,
    decks,
    centerZ,
    deckW,
    deckD,
  };
}

/**
 * Re-projects already-placed 3D nodes after interactive camera orbit / Z-Spread changes,
 * preserving manual world displacements and exact pedestal anchoring.
 */
export function reprojectStratified3DNodes(
  nodes: GraphNode[],
  decks: StratumBandGeometry[],
  camera: Camera3DState
): GraphNode[] {
  const deckByStratum = new Map<string, StratumBandGeometry>();
  let centerZ = 0;
  for (const d of decks) {
    deckByStratum.set(d.stratum.id, d);
  }
  const paintCount = Math.max(1, decks.length);
  centerZ = ((paintCount - 1) * camera.zSpread) / 2;

  return nodes.map((n) => {
    const deck = n.stratumId ? deckByStratum.get(n.stratumId) : undefined;
    const paintIdx =
      typeof n.stratumPaintIdx === 'number'
        ? n.stratumPaintIdx
        : deck && typeof deck.paintIdx === 'number'
        ? deck.paintIdx
        : 0;
    const wz = paintIdx * camera.zSpread;
    const wx = typeof n.worldX === 'number' ? n.worldX : 0;
    const wy = typeof n.worldY === 'number' ? n.worldY : 0;
    const proj = project3DPoint(wx, wy, wz, camera, centerZ);
    return {
      ...n,
      worldZ: wz,
      x: Math.round(proj.x - n.width / 2),
      y: Math.round(proj.y - n.height - PEDESTAL_STEM_PX),
      anchorScreenX: Math.round(proj.x),
      anchorScreenY: Math.round(proj.y),
      depth3d: proj.depth,
      stratumPaintIdx: paintIdx,
    };
  });
}

/**
 * Projects a single deck's extruded 3D slab, camera-facing vertical side walls,
 * perspective floor grid, node footprint pads, and left-margin callout plaque anchor.
 */
export function projectDeckSlab3D(
  deck: StratumBandGeometry,
  camera: Camera3DState,
  nodesOnDeck: GraphNode[] = []
): ProjectedDeckSlab3D {
  const w = deck.deckW ?? deck.width ?? 760;
  const d = deck.deckD ?? deck.height ?? 440;
  const hw = w / 2;
  const hd = d / 2;
  const paintIdx = deck.paintIdx ?? 0;
  const totalDecks = deck.totalDecks ?? 4;
  const centerZ = ((totalDecks - 1) * camera.zSpread) / 2;
  const wz = typeof deck.paintIdx === 'number'
    ? deck.paintIdx * camera.zSpread
    : deck.worldZ ?? deck.zElevation * camera.zSpread;

  // Top face vertices: 0:NW, 1:NE, 2:SE, 3:SW
  const topNW = project3DPoint(-hw, -hd, wz, camera, centerZ);
  const topNE = project3DPoint(+hw, -hd, wz, camera, centerZ);
  const topSE = project3DPoint(+hw, +hd, wz, camera, centerZ);
  const topSW = project3DPoint(-hw, +hd, wz, camera, centerZ);
  const topCorners: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint] = [
    topNW,
    topNE,
    topSE,
    topSW,
  ];

  // Bottom face vertices at wz - SLAB_THICKNESS_3D
  const bz = wz - SLAB_THICKNESS_3D;
  const botNW = project3DPoint(-hw, -hd, bz, camera, centerZ);
  const botNE = project3DPoint(+hw, -hd, bz, camera, centerZ);
  const botSE = project3DPoint(+hw, +hd, bz, camera, centerZ);
  const botSW = project3DPoint(-hw, +hd, bz, camera, centerZ);
  const bottomCorners: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint] = [
    botNW,
    botNE,
    botSE,
    botSW,
  ];

  // Camera-facing side wall culling using rotated outward edge normals
  const yaw = (camera.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const wallDefs: Array<{
    i0: 0 | 1 | 2 | 3;
    i1: 0 | 1 | 2 | 3;
    nx: number;
    ny: number;
  }> = [
    { i0: 0, i1: 1, nx: 0, ny: -1 }, // North
    { i0: 1, i1: 2, nx: 1, ny: 0 },  // East
    { i0: 2, i1: 3, nx: 0, ny: 1 },  // South
    { i0: 3, i1: 0, nx: -1, ny: 0 }, // West
  ];

  const sideWalls: SlabSideWallQuad[] = [];
  for (const wall of wallDefs) {
    const nx1 = wall.nx * cosY - wall.ny * sinY;
    const ny1 = wall.nx * sinY + wall.ny * cosY;
    if (ny1 > 0.001) {
      const quad: [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint] = [
        topCorners[wall.i0],
        topCorners[wall.i1],
        bottomCorners[wall.i1],
        bottomCorners[wall.i0],
      ];
      sideWalls.push({
        points: quad,
        pointsAttr: quad.map((p) => `${p.x},${p.y}`).join(' '),
        tone: Math.abs(ny1) >= Math.abs(nx1) ? 'front' : 'side',
      });
    }
  }

  // Perspective interior structural grid lines (4 across X, 3 across Y)
  const gridLines: ProjectedGridLine3D[] = [];
  for (let i = 1; i <= 4; i++) {
    const gx = -hw + (w * i) / 5;
    gridLines.push({
      p0: project3DPoint(gx, -hd, wz, camera, centerZ),
      p1: project3DPoint(gx, +hd, wz, camera, centerZ),
    });
  }
  for (let j = 1; j <= 3; j++) {
    const gy = -hd + (d * j) / 4;
    gridLines.push({
      p0: project3DPoint(-hw, gy, wz, camera, centerZ),
      p1: project3DPoint(+hw, gy, wz, camera, centerZ),
    });
  }

  // Node floor footprints + 12px pedestal stem pins
  const padHW = 48;
  const padHD = 17;
  const nodePads: NodeFloorPad3D[] = nodesOnDeck.map((n) => {
    const wx = typeof n.worldX === 'number' ? n.worldX : 0;
    const wy = typeof n.worldY === 'number' ? n.worldY : 0;
    const c0 = project3DPoint(wx - padHW, wy - padHD, wz, camera, centerZ);
    const c1 = project3DPoint(wx + padHW, wy - padHD, wz, camera, centerZ);
    const c2 = project3DPoint(wx + padHW, wy + padHD, wz, camera, centerZ);
    const c3 = project3DPoint(wx - padHW, wy + padHD, wz, camera, centerZ);
    const anchor = project3DPoint(wx, wy, wz, camera, centerZ);
    const cardBottomY = n.y + n.height;
    return {
      nodeId: n.id,
      pointsAttr: [c0, c1, c2, c3].map((p) => `${p.x},${p.y}`).join(' '),
      anchor,
      stemTop: {
        x: Math.round(anchor.x),
        y: Math.min(anchor.y, cardBottomY),
      },
    };
  });

  // Camera-facing front-left rim corner anchor so badge stays inset inside the slab at any yaw
  const cx = topCorners.reduce((sum, pt) => sum + pt.x, 0) / topCorners.length;
  let frontLeft = topCorners[0];
  let bestFound = false;
  for (const pt of topCorners) {
    if (pt.x <= cx + 1) {
      if (!bestFound || pt.y > frontLeft.y) {
        frontLeft = pt;
        bestFound = true;
      }
    }
  }
  if (!bestFound) {
    for (const pt of topCorners) {
      if (pt.x < frontLeft.x) frontLeft = pt;
    }
  }
  const plaqueAnchor = {
    x: Math.round(frontLeft.x),
    y: Math.round(frontLeft.y),
  };
  const leaderStart = { x: plaqueAnchor.x, y: plaqueAnchor.y };

  return {
    stratum: deck.stratum,
    paintIdx,
    worldZ: wz,
    topCorners,
    bottomCorners,
    topPointsAttr: topCorners.map((p) => `${p.x},${p.y}`).join(' '),
    sideWalls,
    gridLines,
    nodePads,
    plaqueAnchor,
    leaderStart,
  };
}

/**
 * Projects the Z = PLINTH_Z_3D base datum wireframe and the 4 vertical corner Z-columns
 * running from base datum to the highest stratum plate.
 */
export function projectFoundation3D(
  decks: StratumBandGeometry[],
  camera: Camera3DState
): Foundation3DGeometry | null {
  if (decks.length === 0) return null;
  const deck = decks[0];
  const w = deck.deckW ?? deck.width ?? 760;
  const d = deck.deckD ?? deck.height ?? 440;
  const hw = w / 2;
  const hd = d / 2;
  const totalDecks = decks.length;
  const centerZ = ((totalDecks - 1) * camera.zSpread) / 2;
  const topZ = (totalDecks - 1) * camera.zSpread;

  const worldCorners: Array<[number, number]> = [
    [-hw, -hd],
    [+hw, -hd],
    [+hw, +hd],
    [-hw, +hd],
  ];

  const plinthCorners = worldCorners.map(([wx, wy]) =>
    project3DPoint(wx, wy, PLINTH_Z_3D, camera, centerZ)
  ) as [Projected3DPoint, Projected3DPoint, Projected3DPoint, Projected3DPoint];

  const topCornerPts = worldCorners.map(([wx, wy]) =>
    project3DPoint(wx, wy, topZ, camera, centerZ)
  );

  const yaw = (camera.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // Determine leftmost bottom corner to place Z-elevation graduation ticks
  let leftmostIdx = 0;
  for (let i = 1; i < 4; i++) {
    if (plinthCorners[i].x < plinthCorners[leftmostIdx].x) {
      leftmostIdx = i;
    }
  }

  const columns: FoundationColumn3D[] = worldCorners.map(([wx, wy], idx) => {
    const y1 = wx * sinY + wy * cosY;
    const isBackColumn = y1 < -20 && idx !== leftmostIdx;
    const ticks: FoundationColumn3D['ticks'] = [];

    if (idx === leftmostIdx) {
      const stepsPerFloor = 4;
      const maxSteps = (totalDecks - 1) * stepsPerFloor;
      for (let s = 0; s <= maxSteps; s++) {
        const tz = (s / stepsPerFloor) * camera.zSpread;
        const p = project3DPoint(wx, wy, tz, camera, centerZ);
        const isMajor = s % stepsPerFloor === 0;
        ticks.push({
          x1: p.x - (isMajor ? 8 : 4),
          y1: p.y,
          x2: p.x,
          y2: p.y,
          label: isMajor ? `z${Math.round(s / stepsPerFloor)}` : undefined,
        });
      }
    }

    return {
      cornerIndex: idx,
      bottom: plinthCorners[idx],
      top: topCornerPts[idx],
      isBackColumn,
      ticks,
    };
  });

  return {
    plinthPointsAttr: plinthCorners.map((p) => `${p.x},${p.y}`).join(' '),
    plinthCorners,
    columns,
  };
}

/**
 * Computes a vertical Z-tangent 3D cubic Bézier conduit projected onto 2D screen space,
 * suitable for cross-stratum object property & simulation edges.
 */
export function compute3DEdgeCurve(
  src: GraphNode,
  tgt: GraphNode,
  camera: Camera3DState,
  centerZ: number,
  bowOffset = 0
): {
  d: string;
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  mid: { x: number; y: number };
} {
  const swx = src.worldX ?? 0;
  const swy = src.worldY ?? 0;
  const swz = src.worldZ ?? 0;
  const twx = tgt.worldX ?? 0;
  const twy = tgt.worldY ?? 0;
  const twz = tgt.worldZ ?? 0;

  const sAnchorX = src.anchorScreenX ?? src.x + src.width / 2;
  const sAnchorY =
    swz < twz
      ? src.y
      : swz > twz
      ? src.anchorScreenY ?? src.y + src.height
      : src.y + src.height / 2;

  const tAnchorX = tgt.anchorScreenX ?? tgt.x + tgt.width / 2;
  const tAnchorY =
    twz > swz
      ? tgt.anchorScreenY ?? tgt.y + tgt.height
      : twz < swz
      ? tgt.y
      : tgt.y + tgt.height / 2;

  if (Math.abs(swz - twz) < 1e-3) {
    const cpx = (sAnchorX + tAnchorX) / 2;
    const cpy = (sAnchorY + tAnchorY) / 2 - 22 + bowOffset;
    const midX = 0.25 * sAnchorX + 0.5 * cpx + 0.25 * tAnchorX;
    const midY = 0.25 * sAnchorY + 0.5 * cpy + 0.25 * tAnchorY;
    return {
      d: `M ${sAnchorX} ${sAnchorY} Q ${cpx} ${cpy} ${tAnchorX} ${tAnchorY}`,
      p0: { x: sAnchorX, y: sAnchorY },
      p1: { x: tAnchorX, y: tAnchorY },
      mid: { x: midX, y: midY },
    };
  }

  const dz = twz - swz;
  const c1 = project3DPoint(
    swx + (twx - swx) * 0.14 + bowOffset * 0.4,
    swy + (twy - swy) * 0.14,
    swz + dz * 0.46,
    camera,
    centerZ
  );
  const c2 = project3DPoint(
    twx - (twx - swx) * 0.14 + bowOffset * 0.4,
    twy - (twy - swy) * 0.14,
    twz - dz * 0.46,
    camera,
    centerZ
  );

  const midX =
    0.125 * sAnchorX + 0.375 * c1.x + 0.375 * c2.x + 0.125 * tAnchorX;
  const midY =
    0.125 * sAnchorY + 0.375 * c1.y + 0.375 * c2.y + 0.125 * tAnchorY;

  return {
    d: `M ${sAnchorX} ${sAnchorY} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${tAnchorX} ${tAnchorY}`,
    p0: { x: sAnchorX, y: sAnchorY },
    p1: { x: tAnchorX, y: tAnchorY },
    mid: { x: midX, y: midY },
  };
}

/**
 * Computes perspective-foreshortened portal rings where a cross-stratum edge
 * pierces every intermediate deck between `src.worldZ` and `tgt.worldZ`.
 */
export function computeSlabPiercePortals(
  src: GraphNode,
  tgt: GraphNode,
  decks: StratumBandGeometry[],
  camera: Camera3DState
): PortalRing3D[] {
  const swz = src.worldZ;
  const twz = tgt.worldZ;
  if (typeof swz !== 'number' || typeof twz !== 'number') return [];
  const dz = twz - swz;
  if (Math.abs(dz) < 1e-3) return [];

  const minZ = Math.min(swz, twz);
  const maxZ = Math.max(swz, twz);
  const swx = src.worldX ?? 0;
  const swy = src.worldY ?? 0;
  const twx = tgt.worldX ?? 0;
  const twy = tgt.worldY ?? 0;
  const centerZ = ((Math.max(1, decks.length) - 1) * camera.zSpread) / 2;
  const pitchRad = (camera.pitchDeg * Math.PI) / 180;
  const sinP = Math.max(0.22, Math.sin(pitchRad));

  const rings: PortalRing3D[] = [];
  for (const deck of decks) {
    const paintIdx = deck.paintIdx ?? 0;
    const midZ = paintIdx * camera.zSpread;
    if (midZ <= minZ + 1 || midZ >= maxZ - 1) continue;

    const t = (midZ - swz) / dz;
    const ix = swx + (twx - swx) * t;
    const iy = swy + (twy - swy) * t;
    const pt = project3DPoint(ix, iy, midZ, camera, centerZ);
    const rx = Math.round(8 * pt.scale * 100) / 100;
    const ry = Math.max(2.5, Math.round(8 * pt.scale * sinP * 100) / 100);

    rings.push({
      x: pt.x,
      y: pt.y,
      rx,
      ry,
      scale: pt.scale,
      stratumId: deck.stratum.id,
      paintIdx,
      worldZ: midZ,
    });
  }

  return rings;
}

/**
 * Computes tight 2D screen-projection bounding box around a single projected 3D deck
 * (prioritizing populated card clusters when non-empty so sparse upper floors on dense
 * ontologies zoom cleanly to readable inspection scale, or full slab corners if empty).
 */
export function computeDeckFocusBounds2D(
  deck: StratumBandGeometry,
  nodesOnDeck: GraphNode[],
  camera: Camera3DState
): { minX: number; maxX: number; minY: number; maxY: number } {
  const slab = projectDeckSlab3D(deck, camera, nodesOnDeck);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  if (nodesOnDeck.length > 0) {
    for (const n of nodesOnDeck) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x + n.width);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y + n.height);
    }
    return {
      minX: minX - 80,
      maxX: maxX + 80,
      minY: minY - 48,
      maxY: maxY + 48,
    };
  }

  for (const pt of [...slab.topCorners, ...slab.bottomCorners]) {
    minX = Math.min(minX, pt.x);
    maxX = Math.max(maxX, pt.x);
    minY = Math.min(minY, pt.y);
    maxY = Math.max(maxY, pt.y);
  }

  minX = Math.min(minX, slab.plaqueAnchor.x - 24);
  minY = Math.min(minY, slab.plaqueAnchor.y - 28);
  maxY = Math.max(maxY, slab.plaqueAnchor.y + 16);

  return { minX, maxX, minY, maxY };
}
