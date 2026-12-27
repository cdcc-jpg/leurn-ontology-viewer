/**
 * Zero-DOM Canvas Edge Geometry, Obstacle Avoidance, Label Placement,
 * Graph Relaxation, and Drag Spring Physics.
 *
 * Strict zero emojis policy enforced.
 */

import type { GraphNode, GraphEdge } from './layout.js';

export interface RectBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PortFace = 'top' | 'bottom' | 'left' | 'right';

export interface ManualEdgeRoute {
  /** Normalized position along the chord [0.05..0.95] where the user's bend peak sits (default 0.5). */
  alongRatio?: number;
  /** Signed perpendicular offset (world px) from the chord (positive = left normal (-dy, dx), negative = right). */
  perpOffset?: number;
  /** Optional explicit source port face & ratio [0.08..0.92] along that face. */
  srcFace?: PortFace;
  srcFaceRatio?: number;
  /** Optional explicit target port face & ratio [0.08..0.92] along that face. */
  tgtFace?: PortFace;
  tgtFaceRatio?: number;
}

export interface PerimeterAnchor {
  x: number;
  y: number;
  nx: number;
  ny: number;
  face: PortFace;
}

export interface EdgeFanOffset {
  srcOffset: number;
  tgtOffset: number;
  curveBowPx: number;
}

export interface CleanEdgeLabel {
  text: string;
  tooltip: string;
  width: number;
  height: number;
  hidden: boolean;
}

export interface PhysicsEdgeCurve {
  pathData: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  midX: number;
  midY: number;
  srcAnchor: PerimeterAnchor;
  tgtAnchor: PerimeterAnchor;
  hasManualRoute?: boolean;
  bendPoint?: { x: number; y: number };
}

export interface EdgeLabelPlacement {
  edgeId: string;
  /** Center X coordinate of the placed label badge in canvas world space. */
  x: number;
  /** Center Y coordinate of the placed label badge in canvas world space. */
  y: number;
  width: number;
  height: number;
  /** Closest curve anchor X for optional leader lines when displaced. */
  anchorX: number;
  /** Closest curve anchor Y for optional leader lines when displaced. */
  anchorY: number;
  displaced: boolean;
}

export interface EdgeSpringState {
  dx: number;
  dy: number;
  vx: number;
  vy: number;
}

export interface LabeledEdgeInput {
  id: string;
  source: string;
  target: string;
  label: CleanEdgeLabel;
  curve: PhysicsEdgeCurve;
  pinnedToCurve?: boolean;
}

/**
 * Computes an exact perimeter anchor on a card face at normalized ratio `r`
 * clamped to `[0.08, 0.92]` so ports stay cleanly inside the 2px rounded corners.
 */
export function computePerimeterPointAtFaceRatio(
  node: { x: number; y: number; width: number; height: number },
  face: PortFace,
  ratio: number
): PerimeterAnchor {
  const r = Number.isFinite(ratio) ? clamp(ratio, 0.08, 0.92) : 0.5;
  switch (face) {
    case 'top':
      return { x: node.x + node.width * r, y: node.y, nx: 0, ny: -1, face: 'top' };
    case 'bottom':
      return {
        x: node.x + node.width * r,
        y: node.y + node.height,
        nx: 0,
        ny: 1,
        face: 'bottom',
      };
    case 'left':
      return { x: node.x, y: node.y + node.height * r, nx: -1, ny: 0, face: 'left' };
    case 'right':
      return {
        x: node.x + node.width,
        y: node.y + node.height * r,
        nx: 1,
        ny: 0,
        face: 'right',
      };
  }
}

/**
 * Projects any 2D cursor coordinate `(worldX, worldY)` onto the closest valid port
 * across the four sides (`top`, `right`, `bottom`, `left`) of `node`, returning the
 * exact face, clamped `[0.08, 0.92]` ratio, and flush perimeter anchor.
 */
export function projectPointToNearestPerimeterPort(
  node: { x: number; y: number; width: number; height: number },
  worldX: number,
  worldY: number
): { face: PortFace; ratio: number; anchor: PerimeterAnchor } {
  const w = Math.max(1, node.width);
  const h = Math.max(1, node.height);
  const rawRx = (worldX - node.x) / w;
  const rawRy = (worldY - node.y) / h;
  const rx = Number.isFinite(rawRx) ? clamp(rawRx, 0.08, 0.92) : 0.5;
  const ry = Number.isFinite(rawRy) ? clamp(rawRy, 0.08, 0.92) : 0.5;

  const candidates: Array<{ face: PortFace; ratio: number }> = [
    { face: 'top', ratio: rx },
    { face: 'right', ratio: ry },
    { face: 'bottom', ratio: rx },
    { face: 'left', ratio: ry },
  ];

  let bestFace: PortFace = 'top';
  let bestRatio = rx;
  let bestAnchor = computePerimeterPointAtFaceRatio(node, 'top', rx);
  let bestDist = Math.hypot(worldX - bestAnchor.x, worldY - bestAnchor.y);

  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i];
    const anchor = computePerimeterPointAtFaceRatio(node, c.face, c.ratio);
    const dist = Math.hypot(worldX - anchor.x, worldY - anchor.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestFace = c.face;
      bestRatio = c.ratio;
      bestAnchor = anchor;
    }
  }

  return { face: bestFace, ratio: bestRatio, anchor: bestAnchor };
}

/**
 * Projects a 2D world cursor coordinate onto edge chord-relative `(alongRatio, perpOffset)`
 * parameters for interactive manual curve bending.
 */
export function projectWorldPointToEdgeBend(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  worldX: number,
  worldY: number
): { alongRatio: number; perpOffset: number } {
  const chordDx = tx - sx;
  const chordDy = ty - sy;
  const dist = Math.hypot(chordDx, chordDy);
  if (!Number.isFinite(dist) || dist < 1e-3) {
    const rawPerp = worldY - sy;
    const perp = Number.isFinite(rawPerp) ? clamp(rawPerp, -400, 400) : 0;
    return {
      alongRatio: 0.5,
      perpOffset: Math.round(perp * 10) / 10,
    };
  }

  const ux = chordDx / dist;
  const uy = chordDy / dist;
  const perpX = -uy;
  const perpY = ux;

  const rx = worldX - sx;
  const ry = worldY - sy;
  const rawAlong = (rx * ux + ry * uy) / dist;
  const rawPerp = rx * perpX + ry * perpY;

  const alongRatio = Number.isFinite(rawAlong) ? clamp(rawAlong, 0.1, 0.9) : 0.5;
  const perpOffset = Number.isFinite(rawPerp) ? clamp(rawPerp, -600, 600) : 0;

  return {
    alongRatio: Math.round(alongRatio * 1000) / 1000,
    perpOffset: Math.round(perpOffset * 10) / 10,
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function evalCubicAt(curve: Pick<PhysicsEdgeCurve, 'sx' | 'sy' | 'c1x' | 'c1y' | 'c2x' | 'c2y' | 'tx' | 'ty'>, t: number): {
  x: number;
  y: number;
  perpX: number;
  perpY: number;
} {
  const u = 1 - t;
  const x =
    u * u * u * curve.sx +
    3 * u * u * t * curve.c1x +
    3 * u * t * t * curve.c2x +
    t * t * t * curve.tx;
  const y =
    u * u * u * curve.sy +
    3 * u * u * t * curve.c1y +
    3 * u * t * t * curve.c2y +
    t * t * t * curve.ty;
  const dx =
    3 * u * u * (curve.c1x - curve.sx) +
    6 * u * t * (curve.c2x - curve.c1x) +
    3 * t * t * (curve.tx - curve.c2x);
  const dy =
    3 * u * u * (curve.c1y - curve.sy) +
    6 * u * t * (curve.c2y - curve.c1y) +
    3 * t * t * (curve.ty - curve.c2y);
  const len = Math.hypot(dx, dy) || 1;
  return { x, y, perpX: -dy / len, perpY: dx / len };
}

/**
 * Formats an ontology edge label cleanly for canvas badge rendering without
 * redundant quantifier boilerplate, returning full details in `tooltip`.
 */
export function formatCleanEdgeLabel(edge: {
  type?: string;
  label?: string;
  quantifier?: string;
}): CleanEdgeLabel {
  const rawLabel = typeof edge.label === 'string' ? edge.label.trim() : '';
  if (edge.type === 'subClassOf' || !rawLabel) {
    return { text: '', tooltip: '', width: 0, height: 0, hidden: true };
  }

  let raw: string;
  let tooltip: string;

  if (edge.quantifier === 'domain->range') {
    raw = rawLabel;
    tooltip = `${rawLabel} (domain -> range)`;
  } else if (edge.type === 'disjointWith') {
    raw = 'disjoint';
    tooltip = 'owl:disjointWith';
  } else if (edge.type === 'equivalentTo') {
    raw = 'equivalent';
    tooltip = 'owl:equivalentClass';
  } else if (edge.quantifier) {
    raw = `${rawLabel} (${edge.quantifier})`;
    tooltip = raw;
  } else {
    raw = rawLabel;
    tooltip = rawLabel;
  }

  const text = raw.length > 32 ? `${raw.slice(0, 31)}\u2026` : raw;
  const width = Math.max(46, Math.round(text.length * 6.4 + 18));
  return {
    text,
    tooltip,
    width,
    height: 18,
    hidden: false,
  };
}

/**
 * Computes an accurate 360-degree perimeter anchor on a card border, applying
 * `tangentOffset` directly along the hit face tangent axis so multi-edge fan
 * offsets are never attenuated over long edge distances.
 */
export function computeAccuratePerimeterAnchor(
  node: { x: number; y: number; width: number; height: number },
  towardX: number,
  towardY: number,
  tangentOffset = 0
): PerimeterAnchor {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const hw = Math.max(1, node.width / 2);
  const hh = Math.max(1, node.height / 2);

  const dx = towardX - cx;
  const dy = towardY - cy;

  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    return { x: cx + hw, y: cy, nx: 1, ny: 0, face: 'right' };
  }

  const tX = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  const tY = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(tX, tY);

  const bx = dx * t;
  const by = dy * t;
  const cornerPad = Math.min(14, hw * 0.35, hh * 0.35);
  const r = Math.min(2, hw * 0.25, hh * 0.25);

  let face: 'top' | 'bottom' | 'left' | 'right';
  let px: number;
  let py: number;
  let rawNx: number;
  let rawNy: number;

  if (tY < tX) {
    face = dy < 0 ? 'top' : 'bottom';
    py = dy < 0 ? node.y : node.y + node.height;
    px = cx + bx;

    if (Math.abs(tangentOffset) > 1e-6) {
      px = clamp(
        px + tangentOffset,
        node.x + cornerPad,
        node.x + node.width - cornerPad
      );
    } else if (Math.abs(bx) > hw - r && Math.abs(by) > hh - r) {
      const cornerCx = Math.sign(bx) * (hw - r);
      const cornerCy = Math.sign(by) * (hh - r);
      const cdx = bx - cornerCx;
      const cdy = by - cornerCy;
      const cLen = Math.hypot(cdx, cdy) || 1;
      px = cx + cornerCx + (cdx / cLen) * r;
      py = cy + cornerCy + (cdy / cLen) * r;
    }

    rawNx = ((px - cx) / hw) * 0.2;
    rawNy = face === 'top' ? -1 : 1;
  } else {
    face = dx >= 0 ? 'right' : 'left';
    px = dx >= 0 ? node.x + node.width : node.x;
    py = cy + by;

    if (Math.abs(tangentOffset) > 1e-6) {
      py = clamp(
        py + tangentOffset,
        node.y + cornerPad,
        node.y + node.height - cornerPad
      );
    } else if (Math.abs(bx) > hw - r && Math.abs(by) > hh - r) {
      const cornerCx = Math.sign(bx) * (hw - r);
      const cornerCy = Math.sign(by) * (hh - r);
      const cdx = bx - cornerCx;
      const cdy = by - cornerCy;
      const cLen = Math.hypot(cdx, cdy) || 1;
      px = cx + cornerCx + (cdx / cLen) * r;
      py = cy + cornerCy + (cdy / cLen) * r;
    }

    rawNx = face === 'right' ? 1 : -1;
    rawNy = ((py - cy) / hh) * 0.2;
  }

  const nLen = Math.hypot(rawNx, rawNy) || 1;
  return {
    x: px,
    y: py,
    nx: rawNx / nLen,
    ny: rawNy / nLen,
    face,
  };
}

function classifyFaceAndAngle(
  node: { x: number; y: number; width: number; height: number },
  towardX: number,
  towardY: number
): { face: 'top' | 'bottom' | 'left' | 'right'; tangentAngle: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const hw = Math.max(1, node.width / 2);
  const hh = Math.max(1, node.height / 2);
  const dx = towardX - cx;
  const dy = towardY - cy;

  const tX = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity;
  const tY = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity;

  if (tY < tX) {
    if (dy < 0) {
      return { face: 'top', tangentAngle: Math.atan2(dx, -dy) };
    }
    return { face: 'bottom', tangentAngle: Math.atan2(dx, dy) };
  }
  if (dx >= 0) {
    return { face: 'right', tangentAngle: Math.atan2(dy, dx) };
  }
  return { face: 'left', tangentAngle: Math.atan2(dy, -dx) };
}

/**
 * Two-pass perimeter fan and parallel-edge curve bowing assignment:
 * - Pass 1 fans all edges incident to each card face deterministically by face-tangent angle.
 * - Pass 2 assigns symmetric cubic curve bows to multi-edges sharing a node pair without
 *   overwriting Pass 1's perimeter anchor separation.
 */
export function computeEdgeFanAndBow(
  edgesList: ReadonlyArray<{ id: string; source: string; target: string }>,
  nodeById: ReadonlyMap<string, { x: number; y: number; width: number; height: number }>
): Map<string, EdgeFanOffset> {
  const result = new Map<string, EdgeFanOffset>();
  const faceIncident = new Map<
    string,
    Array<{ edgeId: string; role: 'src' | 'tgt'; angle: number }>
  >();
  const pairGroups = new Map<string, Array<{ id: string; source: string; target: string }>>();

  for (const edge of edgesList) {
    const sNode = nodeById.get(edge.source);
    const tNode = nodeById.get(edge.target);
    if (!sNode || !tNode) continue;

    result.set(edge.id, { srcOffset: 0, tgtOffset: 0, curveBowPx: 0 });

    if (edge.source === edge.target) {
      continue;
    }

    const scx = sNode.x + sNode.width / 2;
    const scy = sNode.y + sNode.height / 2;
    const tcx = tNode.x + tNode.width / 2;
    const tcy = tNode.y + tNode.height / 2;

    const sInfo = classifyFaceAndAngle(sNode, tcx, tcy);
    const tInfo = classifyFaceAndAngle(tNode, scx, scy);

    const sKey = `${edge.source}:${sInfo.face}`;
    let sList = faceIncident.get(sKey);
    if (!sList) {
      sList = [];
      faceIncident.set(sKey, sList);
    }
    sList.push({ edgeId: edge.id, role: 'src', angle: sInfo.tangentAngle });

    const tKey = `${edge.target}:${tInfo.face}`;
    let tList = faceIncident.get(tKey);
    if (!tList) {
      tList = [];
      faceIncident.set(tKey, tList);
    }
    tList.push({ edgeId: edge.id, role: 'tgt', angle: tInfo.tangentAngle });

    const pairKey =
      edge.source <= edge.target
        ? `${edge.source}:::${edge.target}`
        : `${edge.target}:::${edge.source}`;
    let pGroup = pairGroups.get(pairKey);
    if (!pGroup) {
      pGroup = [];
      pairGroups.set(pairKey, pGroup);
    }
    pGroup.push(edge);
  }

  for (const list of faceIncident.values()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => {
      const diff = a.angle - b.angle;
      if (Math.abs(diff) > 1e-4) return diff;
      return a.edgeId.localeCompare(b.edgeId);
    });
    const count = list.length;
    list.forEach((item, idx) => {
      const offset = (idx - (count - 1) / 2) * 20;
      const entry = result.get(item.edgeId);
      if (!entry) return;
      if (item.role === 'src') {
        entry.srcOffset = offset;
      } else {
        entry.tgtOffset = offset;
      }
    });
  }

  for (const pGroup of pairGroups.values()) {
    if (pGroup.length <= 1) continue;
    const sorted = [...pGroup].sort((a, b) => a.id.localeCompare(b.id));
    const count = sorted.length;
    sorted.forEach((edge, idx) => {
      const sign = edge.source <= edge.target ? 1 : -1;
      const entry = result.get(edge.id);
      if (!entry) return;
      entry.curveBowPx = (idx - (count - 1) / 2) * 34 * sign;
    });
  }

  return result;
}

/**
 * Computes a smooth cubic Bézier (or straight radial segment when unbowed and unobstructed)
 * with obstacle-card avoidance and spring drag offset support.
 */
export function computePhysicsEdgeCurve(
  edge: { id: string; source: string; target: string },
  sourceNode: { id?: string; x: number; y: number; width: number; height: number },
  targetNode: { id?: string; x: number; y: number; width: number; height: number },
  fan: Partial<EdgeFanOffset> = {},
  obstacleNodes: ReadonlyArray<RectBox> = [],
  opts?: {
    straight?: boolean;
    springOffset?: { dx: number; dy: number };
    manualRoute?: ManualEdgeRoute;
  }
): PhysicsEdgeCurve {
  const srcOffset = fan.srcOffset ?? 0;
  const tgtOffset = fan.tgtOffset ?? 0;
  const curveBowPx = fan.curveBowPx ?? 0;
  const springDx = opts?.springOffset?.dx ?? 0;
  const springDy = opts?.springOffset?.dy ?? 0;
  const manualRoute = opts?.manualRoute;
  const hasManualBend =
    manualRoute?.perpOffset !== undefined || manualRoute?.alongRatio !== undefined;
  const hasManualPort =
    manualRoute?.srcFace !== undefined || manualRoute?.tgtFace !== undefined;
  const hasManualRoute = hasManualBend || hasManualPort;

  // Handle self-loop gracefully without NaN geometry
  if (edge.source === edge.target) {
    const srcAnchor: PerimeterAnchor = manualRoute?.srcFace
      ? computePerimeterPointAtFaceRatio(
          sourceNode,
          manualRoute.srcFace,
          manualRoute.srcFaceRatio ?? 0.5
        )
      : {
          x: sourceNode.x + sourceNode.width,
          y: sourceNode.y + Math.min(28, sourceNode.height * 0.35),
          nx: 1,
          ny: 0,
          face: 'right',
        };
    const tgtAnchor: PerimeterAnchor = manualRoute?.tgtFace
      ? computePerimeterPointAtFaceRatio(
          sourceNode,
          manualRoute.tgtFace,
          manualRoute.tgtFaceRatio ?? 0.5
        )
      : {
          x: sourceNode.x + Math.max(sourceNode.width * 0.65, sourceNode.width - 42),
          y: sourceNode.y,
          nx: 0,
          ny: -1,
          face: 'top',
        };
    const sx = srcAnchor.x;
    const sy = srcAnchor.y;
    const tx = tgtAnchor.x;
    const ty = tgtAnchor.y;
    const loopLift = hasManualBend ? clamp(manualRoute?.perpOffset ?? 0, -240, 240) : 0;
    const c1x = sx + 56 + springDx;
    const c1y = sy - 24 + loopLift + springDy;
    const c2x = tx + 24 + springDx;
    const c2y = ty - 56 + loopLift + springDy;
    const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
    const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
    return {
      pathData: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`,
      sx,
      sy,
      tx,
      ty,
      c1x,
      c1y,
      c2x,
      c2y,
      midX,
      midY,
      srcAnchor,
      tgtAnchor,
      hasManualRoute,
      bendPoint: { x: midX, y: midY },
    };
  }

  const scx = sourceNode.x + sourceNode.width / 2;
  const scy = sourceNode.y + sourceNode.height / 2;
  const tcx = targetNode.x + targetNode.width / 2;
  const tcy = targetNode.y + targetNode.height / 2;

  const srcAnchor = manualRoute?.srcFace
    ? computePerimeterPointAtFaceRatio(
        sourceNode,
        manualRoute.srcFace,
        manualRoute.srcFaceRatio ?? 0.5
      )
    : computeAccuratePerimeterAnchor(sourceNode, tcx, tcy, srcOffset);
  const tgtAnchor = manualRoute?.tgtFace
    ? computePerimeterPointAtFaceRatio(
        targetNode,
        manualRoute.tgtFace,
        manualRoute.tgtFaceRatio ?? 0.5
      )
    : computeAccuratePerimeterAnchor(targetNode, scx, scy, tgtOffset);

  const sx = srcAnchor.x;
  const sy = srcAnchor.y;
  const tx = tgtAnchor.x;
  const ty = tgtAnchor.y;

  const chordDx = tx - sx;
  const chordDy = ty - sy;
  const rawDist = Math.hypot(chordDx, chordDy);
  const dist = rawDist || 1;
  const perpX = rawDist >= 1e-3 ? -chordDy / rawDist : 0;
  const perpY = rawDist >= 1e-3 ? chordDx / rawDist : 1;

  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;
  let wasDeflected = false;

  if (hasManualBend) {
    const aRatio = Number.isFinite(manualRoute?.alongRatio)
      ? clamp(manualRoute!.alongRatio!, 0.1, 0.9)
      : 0.5;
    const pOff = Number.isFinite(manualRoute?.perpOffset)
      ? manualRoute!.perpOffset!
      : 0;
    const bx = sx + chordDx * aRatio + perpX * pOff + springDx;
    const by = sy + chordDy * aRatio + perpY * pOff + springDy;
    const sumX = (8 * bx - sx - tx) / 3;
    const sumY = (8 * by - sy - ty) / 3;
    const diffX = chordDx * 0.35;
    const diffY = chordDy * 0.35;
    c1x = (sumX - diffX) / 2;
    c1y = (sumY - diffY) / 2;
    c2x = (sumX + diffX) / 2;
    c2y = (sumY + diffY) / 2;
  } else if (opts?.straight) {
    c1x = sx + chordDx / 3 + perpX * curveBowPx + springDx;
    c1y = sy + chordDy / 3 + perpY * curveBowPx + springDy;
    c2x = sx + (2 * chordDx) / 3 + perpX * curveBowPx + springDx;
    c2y = sy + (2 * chordDy) / 3 + perpY * curveBowPx + springDy;
  } else {
    const cDist = Math.min(96, Math.max(28, dist * 0.32));
    c1x = sx + srcAnchor.nx * cDist + perpX * curveBowPx + springDx;
    c1y = sy + srcAnchor.ny * cDist + perpY * curveBowPx + springDy;
    c2x = tx + tgtAnchor.nx * cDist + perpX * curveBowPx + springDx;
    c2y = ty + tgtAnchor.ny * cDist + perpY * curveBowPx + springDy;
  }

  if (!hasManualBend) {
    const OBS_PAD = 14;
    const SAMPLE_TS = [0.18, 0.34, 0.5, 0.66, 0.82];

    const relevantObstacles = obstacleNodes.filter(
      (obs) =>
        obs.id !== edge.source &&
        obs.id !== edge.target &&
        obs.id !== sourceNode.id &&
        obs.id !== targetNode.id
    );

    for (const obs of relevantObstacles) {
      const ox1 = obs.x - OBS_PAD;
      const oy1 = obs.y - OBS_PAD;
      const ox2 = obs.x + obs.width + OBS_PAD;
      const oy2 = obs.y + obs.height + OBS_PAD;
      const obsCx = obs.x + obs.width / 2;
      const obsCy = obs.y + obs.height / 2;

      // Determine consistent escape side away from obstacle center relative to chord
      const rel = perpX * (obsCx - sx) + perpY * (obsCy - sy);
      const side = rel >= 0 ? 1 : -1;
      const pushX = -side * perpX;
      const pushY = -side * perpY;

      for (let step = 0; step < 4; step++) {
        let maxNeeded = 0;

        for (const t of SAMPLE_TS) {
          const u = 1 - t;
          const bx =
            u * u * u * sx +
            3 * u * u * t * c1x +
            3 * u * t * t * c2x +
            t * t * t * tx;
          const by =
            u * u * u * sy +
            3 * u * u * t * c1y +
            3 * u * t * t * c2y +
            t * t * t * ty;

          if (bx > ox1 && bx < ox2 && by > oy1 && by < oy2) {
            const exitX =
              Math.abs(pushX) > 1e-4
                ? pushX > 0
                  ? (ox2 - bx) / pushX
                  : (bx - ox1) / -pushX
                : Infinity;
            const exitY =
              Math.abs(pushY) > 1e-4
                ? pushY > 0
                  ? (oy2 - by) / pushY
                  : (by - oy1) / -pushY
                : Infinity;
            const penetration = Math.min(exitX, exitY);
            if (penetration > maxNeeded) {
              maxNeeded = penetration;
            }
          }
        }

        if (maxNeeded <= 0) break;
        wasDeflected = true;
        const shift = Math.min(70, maxNeeded + 22);
        c1x += pushX * shift;
        c1y += pushY * shift;
        c2x += pushX * shift;
        c2y += pushY * shift;
      }
    }
  }

  const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;

  const useStraightLine =
    !hasManualBend &&
    Boolean(opts?.straight) &&
    Math.abs(curveBowPx) < 1e-4 &&
    Math.abs(springDx) < 1e-4 &&
    Math.abs(springDy) < 1e-4 &&
    !wasDeflected;

  const pathData = useStraightLine
    ? `M ${sx} ${sy} L ${tx} ${ty}`
    : `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;

  return {
    pathData,
    sx,
    sy,
    tx,
    ty,
    c1x,
    c1y,
    c2x,
    c2y,
    midX,
    midY,
    srcAnchor,
    tgtAnchor,
    hasManualRoute,
    bendPoint: { x: midX, y: midY },
  };
}

interface WorkingLabel {
  edgeId: string;
  x: number;
  y: number;
  prefX: number;
  prefY: number;
  width: number;
  height: number;
  curve: PhysicsEdgeCurve;
  pinned: boolean;
}

function aabbOverlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): number {
  const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  if (ox <= 0) return 0;
  const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  if (oy <= 0) return 0;
  return ox * oy;
}

/**
 * Solves non-overlapping edge label placements along cubic Bézier curves using
 * multi-candidate scoring followed by iterative label-label and label-card repulsion.
 */
export function solveEdgeLabelPositions(
  labeledEdges: ReadonlyArray<LabeledEdgeInput>,
  nodeBoxes: ReadonlyArray<RectBox>
): Map<string, EdgeLabelPlacement> {
  const result = new Map<string, EdgeLabelPlacement>();
  const visible = labeledEdges.filter(
    (item) => !item.label.hidden && item.label.width > 0 && item.label.height > 0
  );
  if (visible.length === 0) return result;

  const CARD_PAD = 8;
  const LABEL_PAD_X = 8;
  const LABEL_PAD_Y = 6;
  const CANDIDATE_TS = [0.5, 0.42, 0.58, 0.34, 0.66];
  const PERP_OFFSETS = [0, 18, -18, 32, -32];

  const hasAnyPinned = visible.some((item) => Boolean(item.pinnedToCurve));
  const orderedVisible = hasAnyPinned
    ? [...visible].sort((a, b) => Number(Boolean(b.pinnedToCurve)) - Number(Boolean(a.pinnedToCurve)))
    : visible;

  const placed: WorkingLabel[] = [];

  for (const item of orderedVisible) {
    const { width, height } = item.label;
    const { curve } = item;
    const isPinned = Boolean(item.pinnedToCurve);
    const itemCardPad = isPinned ? 2 : CARD_PAD;
    const itemLabelPadX = isPinned ? 2 : LABEL_PAD_X;
    const itemLabelPadY = isPinned ? 2 : LABEL_PAD_Y;
    const distWeight = isPinned ? 10 : 1;

    let bestX = curve.midX;
    let bestY = curve.midY;
    let bestScore = Infinity;

    for (const t of CANDIDATE_TS) {
      const sample = evalCubicAt(curve, t);
      for (const off of PERP_OFFSETS) {
        const cx = sample.x + sample.perpX * off;
        const cy = sample.y + sample.perpY * off;
        const lx = cx - width / 2;
        const ly = cy - height / 2;

        let cardPenalty = 0;
        for (const box of nodeBoxes) {
          const area = aabbOverlapArea(
            lx,
            ly,
            width,
            height,
            box.x - itemCardPad,
            box.y - itemCardPad,
            box.width + itemCardPad * 2,
            box.height + itemCardPad * 2
          );
          if (area > 0) {
            cardPenalty += 1_000_000 + area * 100;
          }
        }

        let labelPenalty = 0;
        for (const other of placed) {
          const area = aabbOverlapArea(
            lx - itemLabelPadX * 0.5,
            ly - itemLabelPadY * 0.5,
            width + itemLabelPadX,
            height + itemLabelPadY,
            other.x - other.width / 2 - itemLabelPadX * 0.5,
            other.y - other.height / 2 - itemLabelPadY * 0.5,
            other.width + itemLabelPadX,
            other.height + itemLabelPadY
          );
          if (area > 0) {
            labelPenalty += 10_000 + area * 50;
          }
        }

        const dist = Math.hypot(cx - curve.midX, cy - curve.midY);
        const score = cardPenalty + labelPenalty + dist * distWeight;
        if (score < bestScore) {
          bestScore = score;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    placed.push({
      edgeId: item.id,
      x: bestX,
      y: bestY,
      prefX: bestX,
      prefY: bestY,
      width,
      height,
      curve,
      pinned: isPinned,
    });
  }

  const separatePair = (
    a: WorkingLabel,
    b: WorkingLabel,
    i: number,
    j: number,
    padX: number,
    padY: number,
    allowMovePinned = false
  ): boolean => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const reqX = (a.width + b.width) / 2 + padX;
    const reqY = (a.height + b.height) / 2 + padY;
    const ox = reqX - Math.abs(dx);
    const oy = reqY - Math.abs(dy);
    if (ox > 0 && oy > 0) {
      // Bias toward vertical separation when horizontal overlap is wide
      if (oy <= ox * 1.15) {
        const dirY = Math.abs(dy) > 1e-4 ? Math.sign(dy) : i < j ? -1 : 1;
        if (!allowMovePinned && a.pinned !== b.pinned) {
          const fullShift = oy + 0.1;
          if (a.pinned) {
            b.y -= dirY * fullShift;
          } else {
            a.y += dirY * fullShift;
          }
        } else {
          const shift = oy / 2 + 0.05;
          a.y += dirY * shift;
          b.y -= dirY * shift;
        }
      } else {
        const dirX = Math.abs(dx) > 1e-4 ? Math.sign(dx) : i < j ? -1 : 1;
        if (!allowMovePinned && a.pinned !== b.pinned) {
          const fullShift = ox + 0.1;
          if (a.pinned) {
            b.x -= dirX * fullShift;
          } else {
            a.x += dirX * fullShift;
          }
        } else {
          const shift = ox / 2 + 0.05;
          a.x += dirX * shift;
          b.x -= dirX * shift;
        }
      }
      return true;
    }
    return false;
  };

  const separateCard = (p: WorkingLabel, pad: number): boolean => {
    let collided = false;
    for (const box of nodeBoxes) {
      const bcx = box.x + box.width / 2;
      const bcy = box.y + box.height / 2;
      const dx = p.x - bcx;
      const dy = p.y - bcy;
      const reqX = p.width / 2 + box.width / 2 + pad;
      const reqY = p.height / 2 + box.height / 2 + pad;
      const ox = reqX - Math.abs(dx);
      const oy = reqY - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        collided = true;
        if (ox < oy) {
          const dirX = Math.abs(dx) > 1e-4 ? Math.sign(dx) : p.curve.midX >= bcx ? 1 : -1;
          p.x += dirX * (ox + 0.05);
        } else {
          const dirY = Math.abs(dy) > 1e-4 ? Math.sign(dy) : p.curve.midY >= bcy ? 1 : -1;
          p.y += dirY * (oy + 0.05);
        }
      }
    }
    return collided;
  };

  // 28 iterative repulsion passes (22 soft + 6 strict hard-separation passes)
  for (let pass = 0; pass < 28; pass++) {
    if (pass < 22) {
      for (const p of placed) {
        const pull = p.pinned ? 0.35 : 0.08;
        p.x += (p.prefX - p.x) * pull;
        p.y += (p.prefY - p.y) * pull;
      }
    }

    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        separatePair(placed[i], placed[j], i, j, LABEL_PAD_X, LABEL_PAD_Y);
      }
    }

    for (const p of placed) {
      separateCard(p, p.pinned ? 2 : CARD_PAD);
    }
  }

  // Fallback conflict-free sweep if dense cards pinched a label between two tight gaps
  for (let extra = 0; extra < 16; extra++) {
    let anyConflict = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        if (separatePair(placed[i], placed[j], i, j, 2, 2, extra >= 8)) {
          anyConflict = true;
        }
      }
    }
    for (const p of placed) {
      if (separateCard(p, 2)) {
        anyConflict = true;
      }
    }
    if (!anyConflict) break;
  }

  const ANCHOR_TS = [0.22, 0.34, 0.42, 0.5, 0.58, 0.66, 0.78];
  for (const p of placed) {
    let anchorX = p.curve.midX;
    let anchorY = p.curve.midY;
    let bestAnchorDist = Math.hypot(p.x - anchorX, p.y - anchorY);

    for (const t of ANCHOR_TS) {
      const pt = evalCubicAt(p.curve, t);
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (d < bestAnchorDist) {
        bestAnchorDist = d;
        anchorX = pt.x;
        anchorY = pt.y;
      }
    }

    result.set(p.edgeId, {
      edgeId: p.edgeId,
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      width: p.width,
      height: p.height,
      anchorX: Math.round(anchorX * 100) / 100,
      anchorY: Math.round(anchorY * 100) / 100,
      displaced: bestAnchorDist > 8,
    });
  }

  return result;
}

/**
 * Post-layout force-relaxation pass that nudges unpinned cards apart to create
 * legible edge-label corridors and strictly eliminates card-card bounding overlaps.
 */
export function relaxGraphWithEdgePhysics(
  nodes: GraphNode[],
  edges: GraphEdge[],
  opts?: {
    pinnedIds?: ReadonlySet<string>;
    iterations?: number;
    anchorStrength?: number;
    minCardGapX?: number;
    minCardGapY?: number;
  }
): GraphNode[] {
  const work = nodes.map((n) => ({ ...n }));
  if (work.length <= 1 || work.length > 160) return work;

  const pinnedIds = opts?.pinnedIds;
  const iterations = opts?.iterations ?? 60;
  const anchorStrength = opts?.anchorStrength ?? 0.05;
  const minCardGapX = opts?.minCardGapX ?? 48;
  const minCardGapY = opts?.minCardGapY ?? 40;

  const initPos = work.map((n) => ({ x: n.x, y: n.y }));
  const indexById = new Map<string, number>();
  work.forEach((n, idx) => indexById.set(n.id, idx));

  const getDim = (n: GraphNode) => ({
    w: typeof n.width === 'number' && n.width > 0 ? n.width : 252,
    h: typeof n.height === 'number' && n.height > 0 ? n.height : 76,
  });

  const labeledEdges: Array<{ srcIdx: number; tgtIdx: number; label: CleanEdgeLabel }> = [];
  for (const e of edges) {
    if (e.source === e.target) continue;
    const srcIdx = indexById.get(e.source);
    const tgtIdx = indexById.get(e.target);
    if (srcIdx === undefined || tgtIdx === undefined) continue;
    const clean = formatCleanEdgeLabel(e);
    if (!clean.hidden) {
      labeledEdges.push({ srcIdx, tgtIdx, label: clean });
    }
  }

  const dxAcc = new Float64Array(work.length);
  const dyAcc = new Float64Array(work.length);

  for (let iter = 0; iter < iterations; iter++) {
    dxAcc.fill(0);
    dyAcc.fill(0);

    // 1. Pairwise card-card repulsion
    for (let i = 0; i < work.length; i++) {
      const a = work[i];
      const aPinned = Boolean(pinnedIds?.has(a.id));
      const aDim = getDim(a);
      const acx = a.x + aDim.w / 2;
      const acy = a.y + aDim.h / 2;

      for (let j = i + 1; j < work.length; j++) {
        const b = work[j];
        const bPinned = Boolean(pinnedIds?.has(b.id));
        if (aPinned && bPinned) continue;

        const bDim = getDim(b);
        const bcx = b.x + bDim.w / 2;
        const bcy = b.y + bDim.h / 2;

        const dx = bcx - acx;
        const dy = bcy - acy;
        const reqX = (aDim.w + bDim.w) / 2 + minCardGapX;
        const reqY = (aDim.h + bDim.h) / 2 + minCardGapY;
        const ox = reqX - Math.abs(dx);
        const oy = reqY - Math.abs(dy);

        if (ox > 0 && oy > 0) {
          if (ox < oy) {
            const dir = Math.abs(dx) > 1e-4 ? Math.sign(dx) : i < j ? 1 : -1;
            const push = ox * 0.45;
            if (aPinned) {
              dxAcc[j] += dir * push;
            } else if (bPinned) {
              dxAcc[i] -= dir * push;
            } else {
              dxAcc[i] -= dir * push * 0.5;
              dxAcc[j] += dir * push * 0.5;
            }
          } else {
            const dir = Math.abs(dy) > 1e-4 ? Math.sign(dy) : i < j ? 1 : -1;
            const push = oy * 0.45;
            if (aPinned) {
              dyAcc[j] += dir * push;
            } else if (bPinned) {
              dyAcc[i] -= dir * push;
            } else {
              dyAcc[i] -= dir * push * 0.5;
              dyAcc[j] += dir * push * 0.5;
            }
          }
        }
      }
    }

    // 2. Edge spacing spring for visible labeled edges
    for (const re of labeledEdges) {
      const a = work[re.srcIdx];
      const b = work[re.tgtIdx];
      const aPinned = Boolean(pinnedIds?.has(a.id));
      const bPinned = Boolean(pinnedIds?.has(b.id));
      if (aPinned && bPinned) continue;

      const aDim = getDim(a);
      const bDim = getDim(b);
      const acx = a.x + aDim.w / 2;
      const acy = a.y + aDim.h / 2;
      const bcx = b.x + bDim.w / 2;
      const bcy = b.y + bDim.h / 2;

      const dx = bcx - acx;
      const dy = bcy - acy;
      const dist = Math.hypot(dx, dy) || 1;

      const gapX = Math.abs(dx) - (aDim.w + bDim.w) / 2;
      const gapY = Math.abs(dy) - (aDim.h + bDim.h) / 2;
      const horizDominant = gapX >= gapY;

      if (horizDominant) {
        const reqGap = Math.max(100, re.label.width + 44);
        if (gapX < reqGap) {
          const push = Math.min(24, (reqGap - gapX) * 0.25);
          const dir = Math.abs(dx) > 1e-4 ? Math.sign(dx) : re.srcIdx < re.tgtIdx ? 1 : -1;
          if (aPinned) {
            dxAcc[re.tgtIdx] += dir * push;
          } else if (bPinned) {
            dxAcc[re.srcIdx] -= dir * push;
          } else {
            dxAcc[re.srcIdx] -= dir * push * 0.5;
            dxAcc[re.tgtIdx] += dir * push * 0.5;
          }
        }
      } else {
        const reqGap = Math.max(64, re.label.height + 44);
        if (gapY < reqGap) {
          const push = Math.min(24, (reqGap - gapY) * 0.25);
          const dir = Math.abs(dy) > 1e-4 ? Math.sign(dy) : re.srcIdx < re.tgtIdx ? 1 : -1;
          if (aPinned) {
            dyAcc[re.tgtIdx] += dir * push;
          } else if (bPinned) {
            dyAcc[re.srcIdx] -= dir * push;
          } else {
            dyAcc[re.srcIdx] -= dir * push * 0.5;
            dyAcc[re.tgtIdx] += dir * push * 0.5;
          }
        }
      }

      if (dist > 460) {
        const pull = Math.min(12, (dist - 460) * 0.06);
        const ux = dx / dist;
        const uy = dy / dist;
        if (aPinned) {
          dxAcc[re.tgtIdx] -= ux * pull;
          dyAcc[re.tgtIdx] -= uy * pull;
        } else if (bPinned) {
          dxAcc[re.srcIdx] += ux * pull;
          dyAcc[re.srcIdx] += uy * pull;
        } else {
          dxAcc[re.srcIdx] += ux * pull * 0.5;
          dyAcc[re.srcIdx] += uy * pull * 0.5;
          dxAcc[re.tgtIdx] -= ux * pull * 0.5;
          dyAcc[re.tgtIdx] -= uy * pull * 0.5;
        }
      }
    }

    // 3. Weak anchor tether toward initial positions
    for (let i = 0; i < work.length; i++) {
      if (pinnedIds?.has(work[i].id)) continue;
      dxAcc[i] += (initPos[i].x - work[i].x) * anchorStrength;
      dyAcc[i] += (initPos[i].y - work[i].y) * anchorStrength;
    }

    let maxDelta = 0;
    for (let i = 0; i < work.length; i++) {
      if (pinnedIds?.has(work[i].id)) continue;
      const sx = clamp(dxAcc[i], -28, 28);
      const sy = clamp(dyAcc[i], -28, 28);
      work[i].x += sx;
      work[i].y += sy;
      const delta = Math.hypot(sx, sy);
      if (delta > maxDelta) maxDelta = delta;
    }

    if (maxDelta < 0.35) break;
  }

  // 4. Final 10 hard AABB overlap sweep passes
  const HARD_GAP_X = 36;
  const HARD_GAP_Y = 32;
  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (let i = 0; i < work.length; i++) {
      const a = work[i];
      const aPinned = Boolean(pinnedIds?.has(a.id));
      const aDim = getDim(a);

      for (let j = i + 1; j < work.length; j++) {
        const b = work[j];
        const bPinned = Boolean(pinnedIds?.has(b.id));
        if (aPinned && bPinned) continue;

        const bDim = getDim(b);
        const dx = b.x + bDim.w / 2 - (a.x + aDim.w / 2);
        const dy = b.y + bDim.h / 2 - (a.y + aDim.h / 2);
        const ox = (aDim.w + bDim.w) / 2 + HARD_GAP_X - Math.abs(dx);
        const oy = (aDim.h + bDim.h) / 2 + HARD_GAP_Y - Math.abs(dy);

        if (ox > 0 && oy > 0) {
          moved = true;
          if (ox < oy) {
            const dir = Math.abs(dx) > 1e-4 ? Math.sign(dx) : i < j ? 1 : -1;
            if (aPinned) {
              b.x += dir * ox;
            } else if (bPinned) {
              a.x -= dir * ox;
            } else {
              a.x -= dir * ox * 0.5;
              b.x += dir * ox * 0.5;
            }
          } else {
            const dir = Math.abs(dy) > 1e-4 ? Math.sign(dy) : i < j ? 1 : -1;
            if (aPinned) {
              b.y += dir * oy;
            } else if (bPinned) {
              a.y -= dir * oy;
            } else {
              a.y -= dir * oy * 0.5;
              b.y += dir * oy * 0.5;
            }
          }
        }
      }
    }
    if (!moved) break;
  }

  for (const n of work) {
    if (pinnedIds?.has(n.id)) continue;
    n.x = Math.round(n.x);
    n.y = Math.round(n.y);
  }

  return work;
}

/**
 * Advances damped spring-mass edge midpoint lag states for responsive elastic
 * curve flex while dragging cards.
 */
export function stepEdgeSpringVelocities(
  springs: Map<string, EdgeSpringState>,
  nodeDeltas: ReadonlyMap<string, { dx: number; dy: number }>,
  edges: ReadonlyArray<{ id: string; source: string; target: string }>,
  dtSeconds: number
): { nextSprings: Map<string, EdgeSpringState>; isSettled: boolean } {
  const dt = Math.min(0.05, Math.max(0.004, dtSeconds));
  const stiffness = 190;
  const damping = 18;
  const nextSprings = new Map<string, EdgeSpringState>();

  for (const edge of edges) {
    const prev = springs.get(edge.id);
    const sDelta = nodeDeltas.get(edge.source);
    const tDelta = edge.source === edge.target ? undefined : nodeDeltas.get(edge.target);

    const moveDx = (sDelta?.dx ?? 0) + (tDelta?.dx ?? 0);
    const moveDy = (sDelta?.dy ?? 0) + (tDelta?.dy ?? 0);

    if (!prev && moveDx === 0 && moveDy === 0) {
      continue;
    }

    let dx = prev?.dx ?? 0;
    let dy = prev?.dy ?? 0;
    let vx = prev?.vx ?? 0;
    let vy = prev?.vy ?? 0;

    if (moveDx !== 0 || moveDy !== 0) {
      vx = clamp(vx - moveDx * 0.45, -600, 600);
      vy = clamp(vy - moveDy * 0.45, -600, 600);
    }

    const ax = -stiffness * dx - damping * vx;
    const ay = -stiffness * dy - damping * vy;

    vx = clamp(vx + ax * dt, -600, 600);
    vy = clamp(vy + ay * dt, -600, 600);
    dx = clamp(dx + vx * dt, -38, 38);
    dy = clamp(dy + vy * dt, -38, 38);

    if (
      Math.abs(dx) < 0.15 &&
      Math.abs(dy) < 0.15 &&
      Math.abs(vx) < 0.5 &&
      Math.abs(vy) < 0.5
    ) {
      continue;
    }

    nextSprings.set(edge.id, { dx, dy, vx, vy });
  }

  return {
    nextSprings,
    isSettled: nextSprings.size === 0,
  };
}
