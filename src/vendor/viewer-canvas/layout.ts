/**
 * Graph Layout Algorithms: Hierarchical DAG (Sugiyama-style), Radial Tree,
 * and OntoGraf-Inspired Gravitational Dependency Focus Layout.
 */

import {
  Ontology,
  StratumProfile,
  StratumDefinition,
  StratumHierarchyContext,
  classifyEntityStratum,
} from '@leurn/core';
import {
  computeGravitationalDependencySubgraph,
  type DependencyNodeMeta,
} from './graphScope.js';
import {
  DEFAULT_CAMERA_3D,
  orderNodesTopologicallyInStratum,
  project3DPoint,
  projectDeckSlab3D,
  reprojectStratified3DNodes,
  type Camera3DState,
} from './strata3d.js';
export * from './strata3d.js';

export type EdgeKind =
  | 'subClassOf'
  | 'objectProperty'
  | 'objectPropertyAssertion'
  | 'inferredSubClassOf'
  | 'type'
  | 'rdfType'
  | 'disjointWith'
  | 'equivalentTo'
  | 'property'
  | 'restriction';

export interface GraphNodeDataProperty {
  name: string;
  value?: string;
  type?: string;
}

export interface GraphNodeRestriction {
  type?: string;
  property: string;
  quantifier?: string;
  filler: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'Class' | 'ObjectProperty' | 'DataProperty' | 'NamedIndividual';
  bfoCategory?: 'Continuant' | 'Occurrent' | 'Realizable' | 'ICE' | 'GDC' | 'Independent' | 'Quality' | 'Role' | 'Disposition' | 'Other';
  x: number;
  y: number;
  width: number;
  height: number;
  isUnsatisfiable?: boolean;
  isInferred?: boolean;
  isDefined?: boolean;
  stratumId?: string;
  zElevation?: number;
  worldX?: number;
  worldY?: number;
  worldZ?: number;
  anchorScreenX?: number;
  anchorScreenY?: number;
  depth3d?: number;
  stratumPaintIdx?: number;
  dataProperties?: GraphNodeDataProperty[];
  restrictions?: GraphNodeRestriction[];
}

export type CanvasNode = GraphNode;

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'subClassOf' | 'objectProperty' | 'objectPropertyAssertion' | 'inferredSubClassOf' | 'type' | 'disjointWith' | 'equivalentTo';
  kind?: EdgeKind;
  label?: string;
  quantifier?: 'some' | 'only' | 'min' | 'max' | 'value' | 'exact' | string;
  isInferred?: boolean;
  isShortcut?: boolean;
  ruleKind?: string;
  propertyIri?: string;
  isConstraintViolation?: boolean;
  constraintViolationMessage?: string;
}

export interface StratumBandGeometry {
  stratum: StratumDefinition;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeIds: string[];
  zElevation: number;
  worldZ?: number;
  deckW?: number;
  deckD?: number;
  centerZ?: number;
  paintIdx?: number;
  totalDecks?: number;
}

export interface StratifiedLayoutResult {
  nodes: GraphNode[];
  bands: StratumBandGeometry[];
}

const DEFAULT_NODE_WIDTH = 220;
const DEFAULT_NODE_HEIGHT = 70;

/**
 * Hierarchical DAG Layout (Top-to-Bottom or Left-to-Right Sugiyama style).
 * Vertical/horizontal layering is strictly driven by hierarchical edges
 * (subClassOf, inferredSubClassOf, type) while lateral edges do not distort layers.
 */
export function layoutHierarchicalDAG(
  nodes: GraphNode[],
  edges: GraphEdge[],
  direction: 'TB' | 'LR' = 'TB'
): GraphNode[] {
  if (nodes.length === 0) return [];

  const nodeMap = new Map<string, GraphNode>();
  nodes.forEach((n) => {
    nodeMap.set(n.id, {
      ...n,
      width: typeof n.width === 'number' && n.width > 0 ? n.width : DEFAULT_NODE_WIDTH,
      height: typeof n.height === 'number' && n.height > 0 ? n.height : DEFAULT_NODE_HEIGHT,
    });
  });

  const inDegree = new Map<string, number>();
  const childrenMap = new Map<string, string[]>();
  const parentMap = new Map<string, string[]>();

  nodes.forEach((n) => {
    inDegree.set(n.id, 0);
    childrenMap.set(n.id, []);
    parentMap.set(n.id, []);
  });

  // Only hierarchical edges dictate the DAG layering
  const seenHierarchicalEdges = new Set<string>();
  edges.forEach((e) => {
    if (e.type !== 'subClassOf' && e.type !== 'inferredSubClassOf' && e.type !== 'type') {
      return;
    }
    if (e.source === e.target) return;
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) return;

    // e.target is superclass / class (parent)
    // e.source is subclass / individual (child)
    const edgeKey = `${e.target}->${e.source}`;
    if (seenHierarchicalEdges.has(edgeKey)) return;
    seenHierarchicalEdges.add(edgeKey);

    childrenMap.get(e.target)?.push(e.source);
    parentMap.get(e.source)?.push(e.target);
    inDegree.set(e.source, (inDegree.get(e.source) || 0) + 1);
  });

  // Assign layers via longest path / topological sort
  const layerMap = new Map<string, number>();
  const remainingInDegree = new Map<string, number>(inDegree);
  const queue: string[] = [];

  nodes.forEach((n) => {
    layerMap.set(n.id, 0);
    if ((remainingInDegree.get(n.id) || 0) === 0) {
      queue.push(n.id);
    }
  });

  // Handle potential cycles: if no roots found, pick the first node
  if (queue.length === 0 && nodes.length > 0) {
    queue.push(nodes[0].id);
    remainingInDegree.set(nodes[0].id, 0);
  }

  const processed = new Set<string>();
  const queued = new Set<string>(queue);
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    if (processed.has(currentId)) continue;
    processed.add(currentId);
    const currentLayer = layerMap.get(currentId) || 0;
    const children = childrenMap.get(currentId) || [];

    for (const childId of children) {
      const candidateLayer = currentLayer + 1;
      if (candidateLayer > (layerMap.get(childId) || 0)) {
        layerMap.set(childId, candidateLayer);
      }

      const rem = (remainingInDegree.get(childId) ?? 1) - 1;
      remainingInDegree.set(childId, rem);
      if (rem <= 0 && !queued.has(childId)) {
        queued.add(childId);
        queue.push(childId);
      }
    }

    // If queue is exhausted but some nodes remain unprocessed (e.g., due to cycles), pick an unprocessed node
    if (head >= queue.length && processed.size < nodes.length) {
      for (const n of nodes) {
        if (!queued.has(n.id)) {
          queued.add(n.id);
          queue.push(n.id);
          remainingInDegree.set(n.id, 0);
          break;
        }
      }
    }
  }

  // Ensure every node has an assigned layer
  nodes.forEach((n) => {
    if (!layerMap.has(n.id)) {
      layerMap.set(n.id, 0);
    }
  });

  // Group nodes by layer
  const layers: GraphNode[][] = [];
  nodes.forEach((n) => {
    const layerIndex = layerMap.get(n.id) ?? 0;
    while (layers.length <= layerIndex) {
      layers.push([]);
    }
    const mapped = nodeMap.get(n.id);
    if (mapped) {
      layers[layerIndex].push(mapped);
    }
  });

  // Compact layers to remove any empty intermediate layers
  const activeLayers = layers.filter((layer) => layer.length > 0);

  const hGap = direction === 'TB' ? 80 : 100;
  const vGap = direction === 'TB' ? 120 : 80;

  let currentLayerOffset = 0;

  activeLayers.forEach((layerNodes, layerIdx) => {
    // Order nodes within layer to minimize edge crossings using barycenter heuristic
    if (layerIdx === 0) {
      layerNodes.sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id));
    } else {
      layerNodes.sort((a, b) => {
        const parentsA = parentMap.get(a.id) || [];
        const parentsB = parentMap.get(b.id) || [];

        const getAvgParentPos = (parents: string[]) => {
          if (parents.length === 0) return 0;
          let sum = 0;
          let count = 0;
          for (const pId of parents) {
            const pNode = nodeMap.get(pId);
            if (pNode && (layerMap.get(pId) ?? 0) < layerIdx) {
              sum += direction === 'TB' ? pNode.x + pNode.width / 2 : pNode.y + pNode.height / 2;
              count++;
            }
          }
          return count > 0 ? sum / count : 0;
        };

        const avgA = getAvgParentPos(parentsA);
        const avgB = getAvgParentPos(parentsB);

        if (Math.abs(avgA - avgB) > 0.001) {
          return avgA - avgB;
        }
        return (a.label || a.id).localeCompare(b.label || b.id);
      });
    }

    if (direction === 'TB') {
      const totalWidth =
        layerNodes.reduce((sum, n) => sum + n.width, 0) +
        Math.max(0, layerNodes.length - 1) * hGap;
      let currentX = -totalWidth / 2;

      layerNodes.forEach((node) => {
        node.x = Math.round(currentX);
        node.y = Math.round(currentLayerOffset);
        currentX += node.width + hGap;
      });

      const maxLayerHeight = Math.max(...layerNodes.map((n) => n.height));
      currentLayerOffset += maxLayerHeight + vGap;
    } else {
      const totalHeight =
        layerNodes.reduce((sum, n) => sum + n.height, 0) +
        Math.max(0, layerNodes.length - 1) * vGap;
      let currentY = -totalHeight / 2;

      layerNodes.forEach((node) => {
        node.x = Math.round(currentLayerOffset);
        node.y = Math.round(currentY);
        currentY += node.height + vGap;
      });

      const maxLayerWidth = Math.max(...layerNodes.map((n) => n.width));
      currentLayerOffset += maxLayerWidth + hGap;
    }
  });

  return Array.from(nodeMap.values());
}

/**
 * Radial Layout (Concentric circles around center root).
 * Concentric ring distance is driven by taxonomic edges (with fallback to all edges),
 * and outer rings are angularly grouped and spaced around their parent sector.
 */
export function layoutRadial(
  nodes: GraphNode[],
  edges: GraphEdge[],
  centerIri?: string
): GraphNode[] {
  if (nodes.length === 0) return [];

  const nodeMap = new Map<string, GraphNode>();
  nodes.forEach((n) => {
    nodeMap.set(n.id, {
      ...n,
      width: typeof n.width === 'number' && n.width > 0 ? n.width : DEFAULT_NODE_WIDTH,
      height: typeof n.height === 'number' && n.height > 0 ? n.height : DEFAULT_NODE_HEIGHT,
    });
  });

  const validEdges = edges.filter(
    (e) => e.source !== e.target && nodeMap.has(e.source) && nodeMap.has(e.target)
  );
  const taxonomicEdges = validEdges.filter(
    (e) => e.type === 'subClassOf' || e.type === 'inferredSubClassOf' || e.type === 'type'
  );
  const hierarchyEdges = taxonomicEdges.length > 0 ? taxonomicEdges : validEdges;

  // Choose center root: explicit centerIri if valid, otherwise a taxonomic root, otherwise first node
  let rootId = centerIri && nodeMap.has(centerIri) ? centerIri : '';
  if (!rootId) {
    const hasParent = new Set<string>();
    const hasChild = new Set<string>();
    hierarchyEdges.forEach((e) => {
      hasParent.add(e.source);
      hasChild.add(e.target);
    });
    const rootCandidate = nodes.find((n) => !hasParent.has(n.id) && hasChild.has(n.id));
    rootId = rootCandidate ? rootCandidate.id : nodes[0].id;
  }

  // Build adjacency for taxonomic hierarchy traversal
  const adj = new Map<string, string[]>();
  const allAdj = new Map<string, string[]>();
  nodes.forEach((n) => {
    adj.set(n.id, []);
    allAdj.set(n.id, []);
  });
  hierarchyEdges.forEach((e) => {
    adj.get(e.source)?.push(e.target);
    adj.get(e.target)?.push(e.source);
  });
  validEdges.forEach((e) => {
    allAdj.get(e.source)?.push(e.target);
    allAdj.get(e.target)?.push(e.source);
  });

  // Compute distances from center and record radial parents on depth - 1
  const dist = new Map<string, number>();
  const radialParents = new Map<string, string[]>();
  dist.set(rootId, 0);

  const q: string[] = [rootId];
  let qHead = 0;
  while (qHead < q.length) {
    const curr = q[qHead++];
    const d = dist.get(curr)!;
    for (const neighbor of adj.get(curr) || []) {
      if (!dist.has(neighbor)) {
        dist.set(neighbor, d + 1);
        radialParents.set(neighbor, [curr]);
        q.push(neighbor);
      } else if (dist.get(neighbor) === d + 1) {
        const existing = radialParents.get(neighbor) || [];
        if (!existing.includes(curr)) {
          existing.push(curr);
          radialParents.set(neighbor, existing);
        }
      }
    }
  }

  // Secondary pass over non-taxonomic edges for any nodes not yet reached via taxonomy
  if (dist.size < nodes.length && validEdges.length > hierarchyEdges.length) {
    const secondaryQ = Array.from(dist.keys());
    let secHead = 0;
    while (secHead < secondaryQ.length) {
      const curr = secondaryQ[secHead++];
      const d = dist.get(curr)!;
      for (const neighbor of allAdj.get(curr) || []) {
        if (!dist.has(neighbor)) {
          dist.set(neighbor, d + 1);
          radialParents.set(neighbor, [curr]);
          secondaryQ.push(neighbor);
        }
      }
    }
  }

  // Find maximum reached depth
  let maxDepth = 0;
  dist.forEach((d) => {
    if (d > maxDepth) maxDepth = d;
  });

  // Group by depth
  const depthGroups: GraphNode[][] = [];
  nodes.forEach((n) => {
    const d = dist.has(n.id) ? dist.get(n.id)! : maxDepth + 1;
    while (depthGroups.length <= d) {
      depthGroups.push([]);
    }
    const mapped = nodeMap.get(n.id);
    if (mapped) {
      depthGroups[d].push(mapped);
    }
  });

  const normalizeAngle = (a: number): number => {
    const twoPi = 2 * Math.PI;
    return ((a % twoPi) + twoPi) % twoPi;
  };

  const nodeAngles = new Map<string, number>();

  // Center node at (0, 0)
  if (depthGroups.length > 0 && depthGroups[0].length > 0) {
    depthGroups[0].forEach((node) => {
      node.x = 0;
      node.y = 0;
      nodeAngles.set(node.id, 0);
    });
  }

  // Place outer concentric rings
  for (let depth = 1; depth < depthGroups.length; depth++) {
    const group = depthGroups[depth];
    const nodesAtDepth = group.length;
    if (nodesAtDepth === 0) continue;

    const radius = Math.max(depth * 220, (nodesAtDepth * 240) / (2 * Math.PI));

    const getParentAngle = (nodeId: string): number | null => {
      const parents = radialParents.get(nodeId) || [];
      let sinSum = 0;
      let cosSum = 0;
      let count = 0;
      for (const pId of parents) {
        const pNode = nodeMap.get(pId);
        if (pNode && (dist.get(pId) ?? 0) === depth - 1) {
          const pAngle =
            depth - 1 === 0
              ? null
              : nodeAngles.has(pId)
              ? nodeAngles.get(pId)!
              : Math.atan2(pNode.y, pNode.x);
          if (pAngle !== null) {
            sinSum += Math.sin(pAngle);
            cosSum += Math.cos(pAngle);
            count++;
          }
        }
      }
      if (count === 0) return null;
      return normalizeAngle(Math.atan2(sinSum / count, cosSum / count));
    };

    // Sort by parent angular position on depth - 1 (with alphabetical tie-breaking)
    group.sort((a, b) => {
      const angA = getParentAngle(a.id);
      const angB = getParentAngle(b.id);
      if (angA !== null && angB !== null && Math.abs(angA - angB) > 1e-4) {
        return angA - angB;
      }
      if (angA !== null && angB === null) return -1;
      if (angA === null && angB !== null) return 1;
      const pA = (radialParents.get(a.id) || [])[0] || '';
      const pB = (radialParents.get(b.id) || [])[0] || '';
      if (pA !== pB) return pA.localeCompare(pB);
      return (a.label || a.id).localeCompare(b.label || b.id);
    });

    if (depth === 1 || group.every((n) => getParentAngle(n.id) === null)) {
      const angleStep = (2 * Math.PI) / nodesAtDepth;
      group.forEach((node, i) => {
        const angle = i * angleStep;
        node.x = Math.round(radius * Math.cos(angle));
        node.y = Math.round(radius * Math.sin(angle));
        nodeAngles.set(node.id, angle);
      });
    } else {
      // Group children around their parent's angular sector and apply spacing pass
      const minSep = Math.min((2 * Math.PI) / nodesAtDepth, 240 / radius);
      const desiredAngles: number[] = [];

      // Count siblings sharing the same parent angle bucket
      let idx = 0;
      while (idx < nodesAtDepth) {
        const baseParentAngle = getParentAngle(group[idx].id);
        if (baseParentAngle === null) {
          desiredAngles.push((idx * 2 * Math.PI) / nodesAtDepth);
          idx++;
          continue;
        }
        let endIdx = idx + 1;
        while (endIdx < nodesAtDepth) {
          const nextAng = getParentAngle(group[endIdx].id);
          if (nextAng !== null && Math.abs(nextAng - baseParentAngle) <= 1e-4) {
            endIdx++;
          } else {
            break;
          }
        }
        const siblingCount = endIdx - idx;
        for (let k = 0; k < siblingCount; k++) {
          const offset = (k - (siblingCount - 1) / 2) * minSep;
          desiredAngles.push(baseParentAngle + offset);
        }
        idx = endIdx;
      }

      // Unwrap angles so they are monotonically non-decreasing
      const angles = [...desiredAngles];
      for (let i = 1; i < angles.length; i++) {
        while (angles[i] < angles[i - 1]) {
          angles[i] += 2 * Math.PI;
        }
      }

      // Iterative angular relaxation pass to eliminate any overlaps on the ring
      if (angles.length > 1) {
        for (let iter = 0; iter < 24; iter++) {
          for (let i = 0; i < angles.length - 1; i++) {
            const gap = angles[i + 1] - angles[i];
            if (gap < minSep) {
              const push = (minSep - gap) / 2;
              angles[i] -= push;
              angles[i + 1] += push;
            }
          }
          const wrapGap = angles[0] + 2 * Math.PI - angles[angles.length - 1];
          if (wrapGap < minSep) {
            const push = (minSep - wrapGap) / 2;
            angles[0] += push;
            angles[angles.length - 1] -= push;
          }
        }
      }

      group.forEach((node, i) => {
        const angle = normalizeAngle(angles[i]);
        node.x = Math.round(radius * Math.cos(angle));
        node.y = Math.round(radius * Math.sin(angle));
        nodeAngles.set(node.id, angle);
      });
    }
  }

  return Array.from(nodeMap.values());
}

/**
 * 1D horizontal relaxation pass: keeps nodes near their desired center X positions
 * while guaranteeing at least `gapX` horizontal separation in the row.
 */
function placeHorizontalRowNearDesiredX(
  rowNodes: GraphNode[],
  desiredCentersX: number[],
  gapX: number
): void {
  if (rowNodes.length === 0) return;
  const xs = rowNodes.map((n, idx) => desiredCentersX[idx] - n.width / 2);

  for (let iter = 0; iter < 24; iter++) {
    let changed = false;
    for (let i = 0; i < rowNodes.length - 1; i++) {
      const rightEdge = xs[i] + rowNodes[i].width + gapX;
      if (xs[i + 1] < rightEdge) {
        const push = (rightEdge - xs[i + 1]) / 2;
        xs[i] -= push;
        xs[i + 1] += push;
        changed = true;
      }
    }
    if (!changed) break;
  }

  rowNodes.forEach((n, idx) => {
    n.x = Math.round(xs[idx]);
  });
}

/**
 * 1D vertical relaxation pass: keeps nodes near their desired center Y positions
 * while guaranteeing at least `gapY` vertical separation in the column.
 */
function placeVerticalColNearDesiredY(
  colNodes: GraphNode[],
  desiredCentersY: number[],
  gapY: number
): void {
  if (colNodes.length === 0) return;
  const ys = colNodes.map((n, idx) => desiredCentersY[idx] - n.height / 2);

  for (let iter = 0; iter < 24; iter++) {
    let changed = false;
    for (let i = 0; i < colNodes.length - 1; i++) {
      const bottomEdge = ys[i] + colNodes[i].height + gapY;
      if (ys[i + 1] < bottomEdge) {
        const push = (bottomEdge - ys[i + 1]) / 2;
        ys[i] -= push;
        ys[i + 1] += push;
        changed = true;
      }
    }
    if (!changed) break;
  }

  colNodes.forEach((n, idx) => {
    n.y = Math.round(ys[idx]);
  });
}

/**
 * OntoGraf-Inspired Gravitational Dependency Focus Layout.
 * Places the focal class at center (0, 0) and pulls all connected dependencies
 * into structured semantic sectors by hop distance:
 * - North (y < 0): Superclasses & Equivalents
 * - South (y > 0): Subclasses
 * - East (x > 0): Outgoing Restrictions, Domain->Range Targets & Disjoint Classes
 * - West (x < 0): Incoming Relations / Referencing Classes
 * - Southwest (x <= focalLeft - 80, y >= focalBottom + 90): NamedIndividuals / Instances
 */
export function layoutGravitationalFocus(
  centerIri: string,
  nodes: GraphNode[],
  edges: GraphEdge[],
  metaByIri?: ReadonlyMap<string, DependencyNodeMeta>
): GraphNode[] {
  if (!nodes || nodes.length === 0) return [];

  const nodeMap = new Map<string, GraphNode>();
  nodes.forEach((n) => {
    const rawW = typeof n.width === 'number' && n.width > 0 ? n.width : DEFAULT_NODE_WIDTH;
    const rawH = typeof n.height === 'number' && n.height > 0 ? n.height : DEFAULT_NODE_HEIGHT;
    const minW = Math.max(rawW, 252);
    const minH = rawH > 0 ? rawH : 76;
    const effWidth = minW % 2 === 0 ? minW : minW + 1;
    const effHeight = minH % 2 === 0 ? minH : minH + 1;
    nodeMap.set(n.id, {
      ...n,
      width: effWidth,
      height: effHeight,
    });
  });

  const focalId = nodeMap.has(centerIri) ? centerIri : nodes[0].id;
  const focal = nodeMap.get(focalId)!;
  focal.x = Math.round(-focal.width / 2);
  focal.y = Math.round(-focal.height / 2);

  const focalLeft = focal.x;
  const focalRight = focal.x + focal.width;
  const focalTop = focal.y;
  const focalBottom = focal.y + focal.height;

  const resolvedMeta: ReadonlyMap<string, DependencyNodeMeta> =
    metaByIri && metaByIri.size > 0
      ? metaByIri
      : computeGravitationalDependencySubgraph(focalId, Array.from(nodeMap.values()), edges, 6)
          .metaByIri;

  type SectorName = 'north' | 'south' | 'east' | 'west' | 'southwest';
  const sectorBuckets: Record<SectorName, Map<number, GraphNode[]>> = {
    north: new Map(),
    south: new Map(),
    east: new Map(),
    west: new Map(),
    southwest: new Map(),
  };
  const nodeSectorMap = new Map<string, SectorName>();

  for (const node of nodeMap.values()) {
    if (node.id === focalId) continue;
    const meta = resolvedMeta.get(node.id);
    const sector: SectorName =
      meta && meta.sector !== 'center'
        ? meta.sector
        : node.type === 'NamedIndividual'
        ? 'southwest'
        : 'east';
    const hop = meta && meta.hop >= 1 ? meta.hop : 1;

    nodeSectorMap.set(node.id, sector);
    const hopMap = sectorBuckets[sector];
    if (!hopMap.has(hop)) {
      hopMap.set(hop, []);
    }
    hopMap.get(hop)!.push(node);
  }

  const sortByLabel = (a: GraphNode, b: GraphNode) =>
    (a.label || a.id).localeCompare(b.label || b.id);

  // 1. North Sector (Superclasses & Equivalents) -> y < 0
  {
    const northHops = Array.from(sectorBuckets.north.keys()).sort((a, b) => a - b);
    const gapX = 96;
    let prevTierTop = focalTop - 130;

    northHops.forEach((hop, tierIdx) => {
      const tierNodes = sectorBuckets.north.get(hop)!;
      if (tierNodes.length === 0) return;

      const tierBottomY = tierIdx === 0 ? focalTop - 130 : prevTierTop - 120;

      if (hop === 1 || tierIdx === 0) {
        tierNodes.sort(sortByLabel);
        const totalWidth =
          tierNodes.reduce((sum, n) => sum + n.width, 0) +
          Math.max(0, tierNodes.length - 1) * gapX;
        let curX = -totalWidth / 2;
        tierNodes.forEach((n) => {
          n.x = Math.round(curX);
          n.y = Math.round(tierBottomY - n.height);
          curX += n.width + gapX;
        });
      } else {
        tierNodes.sort((a, b) => {
          const pA = resolvedMeta.get(a.id)?.parentHopIri;
          const pB = resolvedMeta.get(b.id)?.parentHopIri;
          const nA = pA ? nodeMap.get(pA) : undefined;
          const nB = pB ? nodeMap.get(pB) : undefined;
          const cxA = nA ? nA.x + nA.width / 2 : 0;
          const cxB = nB ? nB.x + nB.width / 2 : 0;
          if (Math.abs(cxA - cxB) > 1) return cxA - cxB;
          return sortByLabel(a, b);
        });
        const desiredCentersX = tierNodes.map((n) => {
          const pId = resolvedMeta.get(n.id)?.parentHopIri;
          const pNode = pId ? nodeMap.get(pId) : undefined;
          return pNode ? pNode.x + pNode.width / 2 : 0;
        });
        placeHorizontalRowNearDesiredX(tierNodes, desiredCentersX, gapX);
        tierNodes.forEach((n) => {
          n.y = Math.round(tierBottomY - n.height);
        });
      }

      const maxRowHeight = Math.max(...tierNodes.map((n) => n.height));
      prevTierTop = tierBottomY - maxRowHeight;
    });
  }

  // 2. South Sector (Subclasses) -> y > 0
  {
    const southHops = Array.from(sectorBuckets.south.keys()).sort((a, b) => a - b);
    const gapX = 96;
    let prevTierBottom = focalBottom + 130;

    southHops.forEach((hop, tierIdx) => {
      const tierNodes = sectorBuckets.south.get(hop)!;
      if (tierNodes.length === 0) return;

      const tierTopY = tierIdx === 0 ? focalBottom + 130 : prevTierBottom + 120;

      if (hop === 1 || tierIdx === 0) {
        tierNodes.sort(sortByLabel);
        const totalWidth =
          tierNodes.reduce((sum, n) => sum + n.width, 0) +
          Math.max(0, tierNodes.length - 1) * gapX;
        let curX = -totalWidth / 2;
        tierNodes.forEach((n) => {
          n.x = Math.round(curX);
          n.y = Math.round(tierTopY);
          curX += n.width + gapX;
        });
      } else {
        tierNodes.sort((a, b) => {
          const pA = resolvedMeta.get(a.id)?.parentHopIri;
          const pB = resolvedMeta.get(b.id)?.parentHopIri;
          const nA = pA ? nodeMap.get(pA) : undefined;
          const nB = pB ? nodeMap.get(pB) : undefined;
          const cxA = nA ? nA.x + nA.width / 2 : 0;
          const cxB = nB ? nB.x + nB.width / 2 : 0;
          if (Math.abs(cxA - cxB) > 1) return cxA - cxB;
          return sortByLabel(a, b);
        });
        const desiredCentersX = tierNodes.map((n) => {
          const pId = resolvedMeta.get(n.id)?.parentHopIri;
          const pNode = pId ? nodeMap.get(pId) : undefined;
          return pNode ? pNode.x + pNode.width / 2 : 0;
        });
        placeHorizontalRowNearDesiredX(tierNodes, desiredCentersX, gapX);
        tierNodes.forEach((n) => {
          n.y = Math.round(tierTopY);
        });
      }

      const maxRowHeight = Math.max(...tierNodes.map((n) => n.height));
      prevTierBottom = tierTopY + maxRowHeight;
    });
  }

  // 3. East Sector (Outgoing Restrictions, Domain->Range & Disjoint) -> x > 0
  {
    const eastHops = Array.from(sectorBuckets.east.keys()).sort((a, b) => a - b);
    const gapY = 44;
    const subColGapX = 44;
    const MAX_PER_COL = 5;
    let prevTierRight = focalRight + 150;

    eastHops.forEach((hop, tierIdx) => {
      const tierNodes = sectorBuckets.east.get(hop)!;
      if (tierNodes.length === 0) return;

      let curColLeftX = tierIdx === 0 ? focalRight + 150 : prevTierRight + 140;

      if (hop === 1 || tierIdx === 0) {
        tierNodes.sort(sortByLabel);
      } else {
        tierNodes.sort((a, b) => {
          const pA = resolvedMeta.get(a.id)?.parentHopIri;
          const pB = resolvedMeta.get(b.id)?.parentHopIri;
          const nA = pA ? nodeMap.get(pA) : undefined;
          const nB = pB ? nodeMap.get(pB) : undefined;
          const cyA = nA ? nA.y + nA.height / 2 : 0;
          const cyB = nB ? nB.y + nB.height / 2 : 0;
          if (Math.abs(cyA - cyB) > 1) return cyA - cyB;
          return sortByLabel(a, b);
        });
      }

      for (let i = 0; i < tierNodes.length; i += MAX_PER_COL) {
        const subColNodes = tierNodes.slice(i, i + MAX_PER_COL);
        if (hop === 1 || tierIdx === 0 || tierNodes.length > MAX_PER_COL) {
          const totalHeight =
            subColNodes.reduce((sum, n) => sum + n.height, 0) +
            Math.max(0, subColNodes.length - 1) * gapY;
          let curY = -totalHeight / 2;
          subColNodes.forEach((n) => {
            n.x = Math.round(curColLeftX);
            n.y = Math.round(curY);
            curY += n.height + gapY;
          });
        } else {
          const desiredCentersY = subColNodes.map((n) => {
            const pId = resolvedMeta.get(n.id)?.parentHopIri;
            const pNode = pId ? nodeMap.get(pId) : undefined;
            return pNode ? pNode.y + pNode.height / 2 : 0;
          });
          placeVerticalColNearDesiredY(subColNodes, desiredCentersY, gapY);
          subColNodes.forEach((n) => {
            n.x = Math.round(curColLeftX);
          });
        }
        const subColMaxWidth = Math.max(...subColNodes.map((n) => n.width));
        curColLeftX += subColMaxWidth + subColGapX;
      }

      prevTierRight = curColLeftX - subColGapX;
    });
  }

  // 4. West Sector (Incoming Relations / Referencing Classes) -> x < 0
  {
    const westHops = Array.from(sectorBuckets.west.keys()).sort((a, b) => a - b);
    const gapY = 44;
    const subColGapX = 44;
    const MAX_PER_COL = 5;
    let prevTierLeft = focalLeft - 150;

    westHops.forEach((hop, tierIdx) => {
      const tierNodes = sectorBuckets.west.get(hop)!;
      if (tierNodes.length === 0) return;

      let curColRightX = tierIdx === 0 ? focalLeft - 150 : prevTierLeft - 140;

      if (hop === 1 || tierIdx === 0) {
        tierNodes.sort(sortByLabel);
      } else {
        tierNodes.sort((a, b) => {
          const pA = resolvedMeta.get(a.id)?.parentHopIri;
          const pB = resolvedMeta.get(b.id)?.parentHopIri;
          const nA = pA ? nodeMap.get(pA) : undefined;
          const nB = pB ? nodeMap.get(pB) : undefined;
          const cyA = nA ? nA.y + nA.height / 2 : 0;
          const cyB = nB ? nB.y + nB.height / 2 : 0;
          if (Math.abs(cyA - cyB) > 1) return cyA - cyB;
          return sortByLabel(a, b);
        });
      }

      for (let i = 0; i < tierNodes.length; i += MAX_PER_COL) {
        const subColNodes = tierNodes.slice(i, i + MAX_PER_COL);
        const subColMaxWidth = Math.max(...subColNodes.map((n) => n.width));

        if (hop === 1 || tierIdx === 0 || tierNodes.length > MAX_PER_COL) {
          const totalHeight =
            subColNodes.reduce((sum, n) => sum + n.height, 0) +
            Math.max(0, subColNodes.length - 1) * gapY;
          let curY = -totalHeight / 2;
          subColNodes.forEach((n) => {
            n.x = Math.round(curColRightX - n.width);
            n.y = Math.round(curY);
            curY += n.height + gapY;
          });
        } else {
          const desiredCentersY = subColNodes.map((n) => {
            const pId = resolvedMeta.get(n.id)?.parentHopIri;
            const pNode = pId ? nodeMap.get(pId) : undefined;
            return pNode ? pNode.y + pNode.height / 2 : 0;
          });
          placeVerticalColNearDesiredY(subColNodes, desiredCentersY, gapY);
          subColNodes.forEach((n) => {
            n.x = Math.round(curColRightX - n.width);
          });
        }

        curColRightX -= subColMaxWidth + subColGapX;
      }

      prevTierLeft = curColRightX + subColGapX;
    });
  }

  // 5. Southwest Sector (NamedIndividuals / Instances) -> x <= focalLeft - 80, y >= focalBottom + 90
  {
    const swHops = Array.from(sectorBuckets.southwest.keys()).sort((a, b) => a - b);
    const swNodes: GraphNode[] = [];
    swHops.forEach((hop) => {
      const g = sectorBuckets.southwest.get(hop) || [];
      g.sort(sortByLabel);
      swNodes.push(...g);
    });

    if (swNodes.length > 0) {
      const cols = swNodes.length >= 4 ? 2 : 1;
      const gapX = 44;
      const gapY = 44;
      const anchorRightX = focalLeft - 80;
      let curY = focalBottom + 90;

      for (let i = 0; i < swNodes.length; i += cols) {
        const rowSlice = swNodes.slice(i, i + cols);
        let curRightX = anchorRightX;
        let maxRowH = 0;
        rowSlice.forEach((n) => {
          n.x = Math.round(curRightX - n.width);
          n.y = Math.round(curY);
          curRightX = n.x - gapX;
          if (n.height > maxRowH) maxRowH = n.height;
        });
        curY += maxRowH + gapY;
      }
    }
  }

  // 6. Deterministic AABB Overlap-Resolution Pass (keeping focal fixed at (0,0) and preserving sector bounds)
  const allLaidOut = Array.from(nodeMap.values());
  const minPad = 40;

  const clampToSector = (n: GraphNode) => {
    if (n.id === focalId) {
      n.x = Math.round(-n.width / 2);
      n.y = Math.round(-n.height / 2);
      return;
    }
    const sec = nodeSectorMap.get(n.id);
    if (sec === 'north') {
      n.y = Math.min(n.y, focalTop - 130 - n.height);
    } else if (sec === 'south') {
      n.y = Math.max(n.y, focalBottom + 130);
    } else if (sec === 'east') {
      n.x = Math.max(n.x, focalRight + 150);
    } else if (sec === 'west') {
      n.x = Math.min(n.x, focalLeft - 150 - n.width);
    } else if (sec === 'southwest') {
      n.x = Math.min(n.x, focalLeft - 80 - n.width);
      n.y = Math.max(n.y, focalBottom + 90);
    }
  };

  // Bound O(N^2) AABB passes on very large graphs and exit early when no node moves.
  const maxOverlapIters = allLaidOut.length > 500 ? 0 : allLaidOut.length > 200 ? 6 : 32;

  for (let iter = 0; iter < maxOverlapIters; iter++) {
    let hadOverlap = false;
    let movedAny = false;
    for (let i = 0; i < allLaidOut.length; i++) {
      const a = allLaidOut[i];
      for (let j = i + 1; j < allLaidOut.length; j++) {
        const b = allLaidOut[j];

        const ax1 = a.x;
        const ay1 = a.y;
        const ax2 = a.x + a.width;
        const ay2 = a.y + a.height;

        const bx1 = b.x;
        const by1 = b.y;
        const bx2 = b.x + b.width;
        const by2 = b.y + b.height;

        const overlapX = Math.min(ax2 + minPad, bx2 + minPad) - Math.max(ax1, bx1);
        const overlapY = Math.min(ay2 + minPad, by2 + minPad) - Math.max(ay1, by1);

        if (overlapX > 0 && overlapY > 0) {
          hadOverlap = true;
          const prevAx = a.x;
          const prevAy = a.y;
          const prevBx = b.x;
          const prevBy = b.y;
          const aIsFocal = a.id === focalId;
          const bIsFocal = b.id === focalId;

          const acx = ax1 + a.width / 2;
          const acy = ay1 + a.height / 2;
          const bcx = bx1 + b.width / 2;
          const bcy = by1 + b.height / 2;

          if (overlapX < overlapY) {
            const dir = acx <= bcx ? -1 : 1;
            if (aIsFocal) {
              b.x = Math.round(b.x - dir * overlapX);
            } else if (bIsFocal) {
              a.x = Math.round(a.x + dir * overlapX);
            } else {
              const half = Math.ceil(overlapX / 2);
              a.x = Math.round(a.x + dir * half);
              b.x = Math.round(b.x - dir * half);
            }
          } else {
            const dir = acy <= bcy ? -1 : 1;
            if (aIsFocal) {
              b.y = Math.round(b.y - dir * overlapY);
            } else if (bIsFocal) {
              a.y = Math.round(a.y + dir * overlapY);
            } else {
              const half = Math.ceil(overlapY / 2);
              a.y = Math.round(a.y + dir * half);
              b.y = Math.round(b.y - dir * half);
            }
          }

          clampToSector(a);
          clampToSector(b);
          if (a.x !== prevAx || a.y !== prevAy || b.x !== prevBx || b.y !== prevBy) {
            movedAny = true;
          }
        }
      }
    }
    if (!hadOverlap || !movedAny) break;
  }

  return allLaidOut;
}

/**
 * Optimal O(N) horizontal packing via Pool Adjacent Violators (isotonic regression):
 * keeps each node as close as possible to `desiredCentersX` while strictly guaranteeing
 * at least `gapX` horizontal separation between consecutive nodes.
 */
function packStratumRowNearDesiredX(
  rowNodes: GraphNode[],
  desiredCentersX: number[],
  gapX: number
): void {
  const nCount = rowNodes.length;
  if (nCount === 0) return;

  if (nCount === 1) {
    rowNodes[0].x = Math.round(desiredCentersX[0] - rowNodes[0].width / 2);
    return;
  }

  const offsets = new Array<number>(nCount);
  offsets[0] = 0;
  for (let i = 1; i < nCount; i++) {
    offsets[i] =
      offsets[i - 1] + rowNodes[i - 1].width / 2 + gapX + rowNodes[i].width / 2;
  }

  interface PavaBlock {
    sum: number;
    count: number;
  }

  const blocks: PavaBlock[] = [];
  for (let i = 0; i < nCount; i++) {
    const yVal = desiredCentersX[i] - offsets[i];
    blocks.push({ sum: yVal, count: 1 });
    while (blocks.length >= 2) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.count > last.sum / last.count) {
        prev.sum += last.sum;
        prev.count += last.count;
        blocks.pop();
      } else {
        break;
      }
    }
  }

  let idx = 0;
  for (const block of blocks) {
    const avg = block.sum / block.count;
    for (let k = 0; k < block.count; k++) {
      const targetCenter = avg + offsets[idx];
      rowNodes[idx].x = Math.round(targetCenter - rowNodes[idx].width / 2);
      idx++;
    }
  }

  // Clamp any 1px rounding discrepancy so gapX >= gapX holds strictly
  for (let i = 1; i < nCount; i++) {
    const minLeft = rowNodes[i - 1].x + rowNodes[i - 1].width + gapX;
    if (rowNodes[i].x < minLeft) {
      rowNodes[i].x = minLeft;
    }
  }
}

/**
 * Stratified Reality Layout:
 * Buckets nodes into metaphysical strata via `classifyEntityStratum`,
 * sorts strata ascending by `order` (top -> ground), applies intra-stratum
 * topological sorting + 2-pass cross-stratum barycenter X-alignment,
 * and computes consistent full-width StratumBandGeometry containers.
 */
export function layoutStratifiedReality(
  nodes: GraphNode[],
  edges: GraphEdge[],
  ontology: Ontology,
  profile: StratumProfile,
  hierarchy?: StratumHierarchyContext | null,
  options?: { maxNodesPerSubRow?: number; compact?: boolean }
): StratifiedLayoutResult {
  const sortedStrata = [...profile.strata].sort((a, b) => a.order - b.order);
  if (sortedStrata.length === 0) {
    return { nodes: [], bands: [] };
  }

  const isCompact = options?.compact === true;
  const MAX_NODES_PER_SUBROW = options?.maxNodesPerSubRow ?? 6;
  const gapX = isCompact ? 24 : 36;
  const minWidth = isCompact ? 720 : 920;
  const sidePad = isCompact ? 28 : 68;
  const bandHeaderHeight = 30;
  const bandPadY = isCompact ? 20 : 42;
  const minBandHeight = isCompact ? 104 : 148;
  const bandGapY = isCompact ? 14 : 24;

  const nodeMap = new Map<string, GraphNode>();
  nodes.forEach((n) => {
    nodeMap.set(n.id, {
      ...n,
      width: typeof n.width === 'number' && n.width > 0 ? n.width : DEFAULT_NODE_WIDTH,
      height: typeof n.height === 'number' && n.height > 0 ? n.height : DEFAULT_NODE_HEIGHT,
    });
  });

  const bucketByStratumId = new Map<string, GraphNode[]>();
  const stratumIndexById = new Map<string, number>();
  sortedStrata.forEach((s, idx) => {
    bucketByStratumId.set(s.id, []);
    stratumIndexById.set(s.id, idx);
  });

  const nodeStratumIndex = new Map<string, number>();

  for (const node of nodeMap.values()) {
    const classified = classifyEntityStratum(node.id, ontology, profile, hierarchy);
    const targetStratum = bucketByStratumId.has(classified.id)
      ? classified
      : sortedStrata[sortedStrata.length - 1];

    node.stratumId = targetStratum.id;
    node.zElevation = targetStratum.zElevation;

    bucketByStratumId.get(targetStratum.id)!.push(node);
    nodeStratumIndex.set(node.id, stratumIndexById.get(targetStratum.id)!);
  }

  // Initial intra-stratum topological ordering & centered provisional X placement
  const rows: GraphNode[][] = sortedStrata.map((s) => {
    const topo = orderNodesTopologicallyInStratum(bucketByStratumId.get(s.id)!, edges);
    const totalW =
      topo.reduce((sum, n) => sum + n.width, 0) + Math.max(0, topo.length - 1) * gapX;
    let curX = -totalW / 2;
    topo.forEach((n) => {
      n.x = Math.round(curX);
      curX += n.width + gapX;
    });
    return topo;
  });

  // Build undirected cross-stratum adjacency for barycenter alignment
  const crossAdj = new Map<string, Set<string>>();
  for (const n of nodeMap.values()) {
    crossAdj.set(n.id, new Set());
  }
  for (const e of edges) {
    if (e.source === e.target) continue;
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    if (nodeStratumIndex.get(e.source) === nodeStratumIndex.get(e.target)) continue;
    crossAdj.get(e.source)!.add(e.target);
    crossAdj.get(e.target)!.add(e.source);
  }

  const computeBarycenterX = (nodeId: string, preferredNeighborStratumIdx: number): number | null => {
    const neighbors = crossAdj.get(nodeId);
    if (!neighbors || neighbors.size === 0) return null;

    // Prefer neighbors in the immediate adjacent stratum; fallback to all cross-stratum neighbors
    let adjSum = 0;
    let adjCount = 0;
    let anySum = 0;
    let anyCount = 0;

    for (const nbId of neighbors) {
      const nbNode = nodeMap.get(nbId);
      if (!nbNode) continue;
      const nbCenter = nbNode.x + nbNode.width / 2;
      anySum += nbCenter;
      anyCount++;
      if (nodeStratumIndex.get(nbId) === preferredNeighborStratumIdx) {
        adjSum += nbCenter;
        adjCount++;
      }
    }

    if (adjCount > 0) return adjSum / adjCount;
    if (anyCount > 0) return anySum / anyCount;
    return null;
  };

  const alignStratumRow = (rowIdx: number, refRowIdx: number) => {
    const row = rows[rowIdx];
    if (row.length === 0) return;

    const currentOrder = new Map(row.map((n, i) => [n.id, i]));
    const desiredMap = new Map<string, number>();

    for (const n of row) {
      const bc = computeBarycenterX(n.id, refRowIdx);
      desiredMap.set(n.id, bc !== null ? bc : n.x + n.width / 2);
    }

    row.sort((a, b) => {
      const dA = desiredMap.get(a.id)!;
      const dB = desiredMap.get(b.id)!;
      if (Math.abs(dA - dB) > 0.5) return dA - dB;
      return (currentOrder.get(a.id) ?? 0) - (currentOrder.get(b.id) ?? 0);
    });

    const desiredCenters = row.map((n) => desiredMap.get(n.id)!);
    packStratumRowNearDesiredX(row, desiredCenters, gapX);
  };

  // 2-pass cross-stratum barycenter X-alignment (top-down then bottom-up per pass)
  for (let pass = 0; pass < 2; pass++) {
    for (let sIdx = 1; sIdx < rows.length; sIdx++) {
      alignStratumRow(sIdx, sIdx - 1);
    }
    for (let sIdx = rows.length - 2; sIdx >= 0; sIdx--) {
      alignStratumRow(sIdx, sIdx + 1);
    }
  }

  // Wrap wide strata into balanced compact sub-rows (<= MAX_NODES_PER_SUBROW per sub-row)
  // while preserving barycenter order so Strata 2D and Cutaway 2.5D fit at readable zoom.
  const bandSubRows: GraphNode[][][] = rows.map((row) => {
    if (row.length === 0) return [];
    const numSubRows = Math.max(1, Math.ceil(row.length / MAX_NODES_PER_SUBROW));
    const perRow = Math.ceil(row.length / numSubRows);
    const subRows: GraphNode[][] = [];
    for (let i = 0; i < row.length; i += perRow) {
      const subRow = row.slice(i, i + perRow);
      const subW =
        subRow.reduce((sum, n) => sum + n.width, 0) +
        Math.max(0, subRow.length - 1) * gapX;
      let curX = Math.round(-subW / 2);
      for (const n of subRow) {
        n.x = curX;
        curX += n.width + gapX;
      }
      subRows.push(subRow);
    }
    return subRows;
  });

  // Compute compact bandWidth centered around X = 0
  const allPositionedNodes = rows.flat();
  let bandWidth = minWidth;
  if (allPositionedNodes.length > 0) {
    const minNodeX = Math.min(...allPositionedNodes.map((n) => n.x));
    const maxNodeX = Math.max(...allPositionedNodes.map((n) => n.x + n.width));
    const shiftX = Math.round((minNodeX + maxNodeX) / 2);
    if (shiftX !== 0) {
      for (const n of allPositionedNodes) {
        n.x -= shiftX;
      }
    }
    const contentSpan = maxNodeX - minNodeX;
    bandWidth = Math.max(minWidth, Math.ceil(contentSpan + sidePad * 2));
  }
  const bandX = Math.round(-bandWidth / 2);

  // Stack stratum bands vertically from top (order: 0) to bottom (order: max)
  const bands: StratumBandGeometry[] = [];
  let currentY = 0;

  sortedStrata.forEach((stratum, sIdx) => {
    const row = rows[sIdx];
    const subRows = bandSubRows[sIdx];
    const rowMaxH = row.length > 0 ? Math.max(...row.map((n) => n.height), 52) : 0;
    const defaultSubRowGapY = isCompact ? 24 : 38;
    const subRowGapY =
      rowMaxH > 0
        ? Math.max(defaultSubRowGapY, Math.ceil(rowMaxH * (isCompact ? 0.35 : 0.45)))
        : defaultSubRowGapY;
    const contentBlockH =
      subRows.length > 0
        ? subRows.length * rowMaxH + Math.max(0, subRows.length - 1) * subRowGapY
        : 0;
    const bandHeight = Math.max(
      minBandHeight,
      bandHeaderHeight + bandPadY * 2 + contentBlockH
    );
    const contentTop = currentY + bandHeaderHeight + bandPadY;
    const innerAvailH = bandHeight - bandHeaderHeight - bandPadY * 2;
    const verticalCenterOffset = Math.max(0, Math.round((innerAvailH - contentBlockH) / 2));

    subRows.forEach((subRow, subIdx) => {
      const subRowTop = contentTop + verticalCenterOffset + subIdx * (rowMaxH + subRowGapY);
      for (const n of subRow) {
        n.y = Math.round(subRowTop + (rowMaxH - n.height) / 2);
      }
    });

    bands.push({
      stratum,
      x: bandX,
      y: Math.round(currentY),
      width: bandWidth,
      height: bandHeight,
      nodeIds: row.map((n) => n.id),
      zElevation: stratum.zElevation,
    });

    currentY += bandHeight + bandGapY;
  });

  return {
    nodes: allPositionedNodes,
    bands,
  };
}

/**
 * Deterministic 3D perspective point projection (backed by `project3DPoint`).
 */
export function projectCutawayPoint(
  x: number,
  y: number,
  zElevation: number,
  zSpread: number,
  camera: Camera3DState = DEFAULT_CAMERA_3D
): { x: number; y: number } {
  const effectiveCam = zSpread === camera.zSpread ? camera : { ...camera, zSpread };
  const pt = project3DPoint(x, y, zElevation * zSpread, effectiveCam, 1.5 * zSpread);
  return {
    x: Math.round(pt.x),
    y: Math.round(pt.y),
  };
}

/**
 * Projects a StratumBandGeometry rectangle into a projected 3D plate polygon.
 */
export function projectCutawayBandPolygon(
  band: StratumBandGeometry,
  zSpread: number,
  camera: Camera3DState = DEFAULT_CAMERA_3D
): {
  points: Array<{ x: number; y: number }>;
  pointsAttr: string;
  labelAnchor: { x: number; y: number };
} {
  if (typeof band.paintIdx === 'number' && typeof band.deckW === 'number') {
    const effectiveCam = zSpread === camera.zSpread ? camera : { ...camera, zSpread };
    const slab = projectDeckSlab3D(band, effectiveCam);
    const pts = slab.topCorners.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    return {
      points: pts,
      pointsAttr: slab.topPointsAttr,
      labelAnchor: slab.plaqueAnchor,
    };
  }

  const topLeft = projectCutawayPoint(band.x, band.y, band.zElevation, zSpread, camera);
  const topRight = projectCutawayPoint(band.x + band.width, band.y, band.zElevation, zSpread, camera);
  const bottomRight = projectCutawayPoint(
    band.x + band.width,
    band.y + band.height,
    band.zElevation,
    zSpread,
    camera
  );
  const bottomLeft = projectCutawayPoint(
    band.x,
    band.y + band.height,
    band.zElevation,
    zSpread,
    camera
  );

  const points = [topLeft, topRight, bottomRight, bottomLeft];
  const pointsAttr = points.map((p) => `${p.x},${p.y}`).join(' ');
  const labelAnchor = projectCutawayPoint(
    band.x + 12,
    band.y + 14,
    band.zElevation,
    zSpread,
    camera
  );

  return { points, pointsAttr, labelAnchor };
}

/**
 * Applies the 3D perspective projection to nodes while keeping upright Priory cards anchored.
 */
export function applyCutawayProjection(
  nodes: GraphNode[],
  bands: StratumBandGeometry[],
  zSpread: number,
  camera: Camera3DState = DEFAULT_CAMERA_3D
): GraphNode[] {
  if (bands.length > 0 && typeof bands[0].paintIdx === 'number') {
    const effectiveCam = zSpread === camera.zSpread ? camera : { ...camera, zSpread };
    return reprojectStratified3DNodes(nodes, bands, effectiveCam);
  }

  const bandByNodeId = new Map<string, StratumBandGeometry>();
  const bandByStratumId = new Map<string, StratumBandGeometry>();
  for (const band of bands) {
    bandByStratumId.set(band.stratum.id, band);
    for (const id of band.nodeIds) {
      bandByNodeId.set(id, band);
    }
  }

  return nodes.map((n) => {
    const matchedBand =
      bandByNodeId.get(n.id) ?? (n.stratumId ? bandByStratumId.get(n.stratumId) : undefined);
    const zElev =
      typeof n.zElevation === 'number'
        ? n.zElevation
        : matchedBand
        ? matchedBand.zElevation
        : 0;
    const cx = n.x + n.width / 2;
    const cy = n.y + n.height / 2;
    const projected = projectCutawayPoint(cx, cy, zElev, zSpread, camera);
    return {
      ...n,
      zElevation: zElev,
      x: Math.round(projected.x - n.width / 2),
      y: Math.round(projected.y - n.height / 2),
    };
  });
}



