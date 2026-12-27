/**
 * Graph Scope and Neighborhood Management for Ontology Canvas.
 * Supports progressive disclosure: neighborhood extraction, expandable relations,
 * and edge filtering by OWL relationship type.
 *
 * Strict zero emojis policy enforced.
 */

import { GraphNode, GraphEdge, EdgeKind } from './layout.js';

export type { EdgeKind };

export type DependencyRole =
  | 'focal'
  | 'superclass'
  | 'equivalent'
  | 'subclass'
  | 'outgoing-relation'
  | 'incoming-relation'
  | 'disjoint'
  | 'instance'
  | 'indirect';

export interface DependencyNodeMeta {
  iri: string;
  hop: number; // 0 for focal center, 1..maxHops for pulled dependencies
  role: DependencyRole;
  sector: 'center' | 'north' | 'south' | 'east' | 'west' | 'southwest';
  viaEdgeKind?: EdgeKind;
  viaLabel?: string; // e.g., "hasDamageType (some)" or "SubClassOf"
  parentHopIri?: string; // node at hop-1 that pulled this node
  unexpandedNeighborCount: number; // connected neighbors in allEdges not currently in pulled subgraph
}

export interface DependencyDirectionFilters {
  superclasses: boolean; // parents & equivalents
  subclasses: boolean;   // children
  outgoing: boolean;     // outgoing restrictions, domain->range, disjoint
  incoming: boolean;     // incoming restrictions / domain->range referencing this class
  instances: boolean;    // NamedIndividuals (rdf:type)
}

export interface DependencySubgraphResult {
  centerIri: string;
  maxHops: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  metaByIri: Map<string, DependencyNodeMeta>;
  counts: {
    superclasses: number;
    subclasses: number;
    outgoing: number;
    incoming: number;
    instances: number;
    totalDependencies: number;
  };
}

export interface ExpandableRelations {
  parents: string[];
  children: string[];
  properties: string[];
  instances: string[];
}

export interface ExpandableRelationsIndex {
  nodeMap: Map<string, GraphNode>;
  byNode: Map<string, ExpandableRelations>;
}

export interface ExtractNeighborhoodOptions {
  fallback?: 'all' | 'empty';
  includeSiblings?: boolean;
  /**
   * Optional cap on the number of NamedIndividual nodes pulled per Class via `type` edges.
   * When omitted (`undefined`), all connected individuals are included.
   */
  maxInstancesPerClass?: number;
}

/**
 * Extracts a neighborhood subgraph centered at `centerIri` up to `hops` distance.
 * Traverses both incoming and outgoing edges to form a complete connected cluster.
 * Cycle-safe using a visited set and distance map.
 * If centerIri is not in nodes, falls back to returning all nodes (default) or empty.
 * Returns only the nodes reached and edges whose endpoints are both in the reached set.
 */
export function extractNeighborhood(
  nodes: GraphNode[],
  edges: GraphEdge[],
  centerIri: string | null | undefined,
  hops: number = 1,
  options?: ExtractNeighborhoodOptions
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  if (!nodes || nodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const fallbackMode = options?.fallback ?? 'all';
  const nodeMap = new Map<string, GraphNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  // Fallback when centerIri is missing or not present in nodes
  if (!centerIri || !nodeMap.has(centerIri)) {
    if (fallbackMode === 'empty') {
      return { nodes: [], edges: [] };
    }
    return { nodes: [...nodes], edges: [...edges] };
  }

  if (hops < 0) {
    return { nodes: [], edges: [] };
  }

  const instanceCap =
    options?.maxInstancesPerClass !== undefined
      ? Math.max(0, Math.floor(options.maxInstancesPerClass))
      : undefined;

  // Build undirected adjacency graph for neighborhood traversal.
  // When maxInstancesPerClass is active, partition `Class -> NamedIndividual` type edges
  // so high-fanout ABox classes do not pull unbounded individuals on hop expansion.
  const adj = new Map<string, Set<string>>();
  const typeInstancesByClass =
    instanceCap !== undefined ? new Map<string, Set<string>>() : null;

  const addUndirected = (a: string, b: string) => {
    let setA = adj.get(a);
    if (!setA) {
      setA = new Set();
      adj.set(a, setA);
    }
    setA.add(b);
  };

  for (const edge of edges) {
    const isTypeEdge = edge.type === 'type' || getEdgeKindValue(edge) === 'rdfType';
    if (typeInstancesByClass && isTypeEdge) {
      const sNode = nodeMap.get(edge.source);
      const tNode = nodeMap.get(edge.target);
      if (sNode?.type === 'Class' && tNode?.type === 'NamedIndividual') {
        let instSet = typeInstancesByClass.get(edge.source);
        if (!instSet) {
          instSet = new Set();
          typeInstancesByClass.set(edge.source, instSet);
        }
        instSet.add(edge.target);
      } else {
        addUndirected(edge.source, edge.target);
      }

      if (tNode?.type === 'Class' && sNode?.type === 'NamedIndividual') {
        let instSet = typeInstancesByClass.get(edge.target);
        if (!instSet) {
          instSet = new Set();
          typeInstancesByClass.set(edge.target, instSet);
        }
        instSet.add(edge.source);
      } else {
        addUndirected(edge.target, edge.source);
      }
    } else {
      addUndirected(edge.source, edge.target);
      addUndirected(edge.target, edge.source);
    }
  }

  const distanceMap = new Map<string, number>();
  const visited = new Set<string>();

  distanceMap.set(centerIri, 0);
  visited.add(centerIri);

  const queue: string[] = [centerIri];
  const maxHops = Math.floor(hops);
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const currentDist = distanceMap.get(current)!;

    if (currentDist < maxHops) {
      const neighbors = adj.get(current);
      if (neighbors) {
        for (const neighbor of neighbors) {
          if (!visited.has(neighbor) && nodeMap.has(neighbor)) {
            visited.add(neighbor);
            distanceMap.set(neighbor, currentDist + 1);
            queue.push(neighbor);
          }
        }
      }

      if (typeInstancesByClass && instanceCap !== undefined && instanceCap > 0) {
        const typeInds = typeInstancesByClass.get(current);
        if (typeInds && typeInds.size > 0) {
          // Account for individuals of this class already in `visited` (e.g. centerIri)
          let pulledCount = 0;
          for (const indId of typeInds) {
            if (visited.has(indId)) {
              pulledCount++;
              if (pulledCount >= instanceCap) break;
            }
          }
          if (pulledCount < instanceCap) {
            for (const indId of typeInds) {
              if (!visited.has(indId) && nodeMap.has(indId)) {
                visited.add(indId);
                distanceMap.set(indId, currentDist + 1);
                queue.push(indId);
                pulledCount++;
                if (pulledCount >= instanceCap) break;
              }
            }
          }
        }
      }
    }
  }

  if (options?.includeSiblings && maxHops >= 1) {
    const parentIds = new Set<string>();
    for (const edge of edges) {
      if (
        (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') &&
        edge.source === centerIri &&
        nodeMap.has(edge.target)
      ) {
        parentIds.add(edge.target);
        visited.add(edge.target);
      }
    }
    if (parentIds.size > 0) {
      for (const edge of edges) {
        if (
          (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') &&
          parentIds.has(edge.target) &&
          nodeMap.has(edge.source)
        ) {
          visited.add(edge.source);
        }
      }
    }
  }

  const reachedNodes = nodes.filter((n) => visited.has(n.id));
  const reachedEdges = edges.filter(
    (e) => visited.has(e.source) && visited.has(e.target)
  );

  return { nodes: reachedNodes, edges: reachedEdges };
}

/**
 * Pre-indexes adjacent expandable relations across all nodes and edges in O(N + E)
 * so per-node relation queries run in O(degree) instead of O(N + E).
 */
export function buildExpandableRelationsIndex(
  allNodes: GraphNode[],
  allEdges: GraphEdge[]
): ExpandableRelationsIndex {
  const nodeMap = new Map<string, GraphNode>();
  for (const node of allNodes) {
    nodeMap.set(node.id, node);
  }
  const hasNodeFilter = nodeMap.size > 0;

  interface RelationSets {
    parents: Set<string>;
    children: Set<string>;
    properties: Set<string>;
    instances: Set<string>;
  }

  const rawByNode = new Map<string, RelationSets>();
  const ensureSets = (id: string): RelationSets => {
    let entry = rawByNode.get(id);
    if (!entry) {
      entry = {
        parents: new Set<string>(),
        children: new Set<string>(),
        properties: new Set<string>(),
        instances: new Set<string>(),
      };
      rawByNode.set(id, entry);
    }
    return entry;
  };

  const addCandidate = (
    ownerId: string,
    bucket: keyof RelationSets,
    candidateId: string
  ) => {
    if (!candidateId || candidateId === ownerId) return;
    if (hasNodeFilter && !nodeMap.has(candidateId)) return;
    ensureSets(ownerId)[bucket].add(candidateId);
  };

  for (const edge of allEdges) {
    if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') {
      addCandidate(edge.source, 'parents', edge.target);
      addCandidate(edge.target, 'children', edge.source);
    } else if (edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion') {
      addCandidate(edge.source, 'properties', edge.target);
      addCandidate(edge.target, 'properties', edge.source);
    } else if (edge.type === 'type') {
      const targetNode = nodeMap.get(edge.target);
      const targetIsClass = targetNode ? targetNode.type === 'Class' : undefined;
      if (targetIsClass === true || targetIsClass === undefined) {
        addCandidate(edge.target, 'instances', edge.source);
      }
      const sourceNode = nodeMap.get(edge.source);
      const sourceIsClass = sourceNode ? sourceNode.type === 'Class' : undefined;
      if (sourceIsClass === false || sourceIsClass === undefined) {
        addCandidate(edge.source, 'instances', edge.target);
      }
    }
  }

  const byNode = new Map<string, ExpandableRelations>();
  rawByNode.forEach((sets, id) => {
    byNode.set(id, {
      parents: Array.from(sets.parents),
      children: Array.from(sets.children),
      properties: Array.from(sets.properties),
      instances: Array.from(sets.instances),
    });
  });

  return { nodeMap, byNode };
}

/**
 * Looks up expandable relations for `nodeId` from a pre-built index in O(degree) time.
 */
export function getExpandableRelationsFromIndex(
  nodeId: string,
  index: ExpandableRelationsIndex,
  currentVisibleIds?: Set<string>
): ExpandableRelations {
  const entry = index.byNode.get(nodeId);
  if (!entry) {
    return { parents: [], children: [], properties: [], instances: [] };
  }
  if (!currentVisibleIds || currentVisibleIds.size === 0) {
    return {
      parents: [...entry.parents],
      children: [...entry.children],
      properties: [...entry.properties],
      instances: [...entry.instances],
    };
  }
  return {
    parents: entry.parents.filter((id) => !currentVisibleIds.has(id)),
    children: entry.children.filter((id) => !currentVisibleIds.has(id)),
    properties: entry.properties.filter((id) => !currentVisibleIds.has(id)),
    instances: entry.instances.filter((id) => !currentVisibleIds.has(id)),
  };
}

/**
 * Identifies connected adjacent entities categorized into Parents, Children,
 * Properties, and Instances for on-demand progressive disclosure on canvas.
 * Excludes entities that are already visible in currentVisibleIds.
 */
export function getExpandableRelations(
  nodeId: string,
  allNodes: GraphNode[],
  allEdges: GraphEdge[],
  currentVisibleIds?: Set<string>
): ExpandableRelations {
  const parents = new Set<string>();
  const children = new Set<string>();
  const properties = new Set<string>();
  const instances = new Set<string>();

  const nodeMap = new Map<string, GraphNode>();
  for (const node of allNodes) {
    nodeMap.set(node.id, node);
  }

  const currentNode = nodeMap.get(nodeId);
  const isClass = currentNode ? currentNode.type === 'Class' : undefined;

  const isExpandable = (candidateId: string): boolean => {
    if (!candidateId || candidateId === nodeId) return false;
    if (currentVisibleIds && currentVisibleIds.has(candidateId)) return false;
    if (nodeMap.size > 0 && !nodeMap.has(candidateId)) return false;
    return true;
  };

  for (const edge of allEdges) {
    // Parents and Children: subClassOf / inferredSubClassOf
    if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') {
      if (edge.source === nodeId && isExpandable(edge.target)) {
        parents.add(edge.target);
      }
      if (edge.target === nodeId && isExpandable(edge.source)) {
        children.add(edge.source);
      }
    }

    // Properties: objectProperty / objectPropertyAssertion
    if (edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion') {
      if (edge.source === nodeId && isExpandable(edge.target)) {
        properties.add(edge.target);
      }
      if (edge.target === nodeId && isExpandable(edge.source)) {
        properties.add(edge.source);
      }
    }

    // Instances: sources of type to nodeId (if class) or class target of type (if individual)
    if (edge.type === 'type') {
      if (isClass === true) {
        if (edge.target === nodeId && isExpandable(edge.source)) {
          instances.add(edge.source);
        }
      } else if (isClass === false) {
        if (edge.source === nodeId && isExpandable(edge.target)) {
          instances.add(edge.target);
        }
      } else {
        // Unknown type in allNodes
        if (edge.target === nodeId && isExpandable(edge.source)) {
          instances.add(edge.source);
        }
        if (edge.source === nodeId && isExpandable(edge.target)) {
          instances.add(edge.target);
        }
      }
    }
  }

  return {
    parents: Array.from(parents),
    children: Array.from(children),
    properties: Array.from(properties),
    instances: Array.from(instances),
  };
}

/**
 * Filters graph edges based on a set of disabled edge type strings or custom labels.
 * Returns edges whose type or label is not in disabledTypes.
 */
export function filterEdgesByType(
  edges: GraphEdge[],
  disabledTypes: Set<string>
): GraphEdge[] {
  if (!edges || edges.length === 0) return [];
  if (!disabledTypes || disabledTypes.size === 0) return [...edges];

  return edges.filter((edge) => {
    if (disabledTypes.has(edge.type)) {
      return false;
    }
    if (edge.label && disabledTypes.has(edge.label)) {
      return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------------------
// Focus + context (ERG-043) and collapsible subtrees: pure graph helpers.
// ---------------------------------------------------------------------------

export type FocusMode = 'hops' | 'subtree' | 'ancestors';

const HIERARCHY_EDGE_TYPES = new Set<string>(['subClassOf', 'inferredSubClassOf', 'type']);

type EdgeLike = Pick<GraphEdge, 'source' | 'target' | 'type'>;

/**
 * BFS hop distance from `centerId` over undirected edges, up to `maxHops`.
 * Cycle-safe. Returns a map of node id -> distance (center = 0).
 */
export function computeHopDistances(
  centerId: string,
  edges: EdgeLike[],
  maxHops: number
): Map<string, number> {
  const dist = new Map<string, number>([[centerId, 0]]);
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }
  let frontier = [centerId];
  for (let d = 1; d <= maxHops && frontier.length > 0; d++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const nb of adj.get(id) ?? []) {
        if (!dist.has(nb)) {
          dist.set(nb, d);
          next.push(nb);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

function walkHierarchy(startId: string, edges: EdgeLike[], direction: 'down' | 'up'): Set<string> {
  // Hierarchy edges point child (source) -> parent (target).
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!HIERARCHY_EDGE_TYPES.has(e.type)) continue;
    const from = direction === 'down' ? e.target : e.source;
    const to = direction === 'down' ? e.source : e.target;
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from)!.push(to);
  }
  const seen = new Set<string>();
  const stack = [startId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const nb of adj.get(id) ?? []) {
      if (nb !== startId && !seen.has(nb)) {
        seen.add(nb);
        stack.push(nb);
      }
    }
  }
  return seen;
}

/** All transitive descendants (excluding the node itself). Cycle-safe. */
export function getSubtreeIds(rootId: string, edges: EdgeLike[]): Set<string> {
  return walkHierarchy(rootId, edges, 'down');
}

/** All transitive ancestors (excluding the node itself). Cycle-safe. */
export function getAncestorIds(nodeId: string, edges: EdgeLike[]): Set<string> {
  return walkHierarchy(nodeId, edges, 'up');
}

/**
 * Node ids that stay fully visible when focusing on `centerId`; everything else is dimmed.
 * Returns null when there is nothing to focus on.
 */
export function computeFocusSet(
  centerId: string | null | undefined,
  edges: EdgeLike[],
  mode: FocusMode,
  hops: number
): Set<string> | null {
  if (!centerId) return null;
  if (mode === 'subtree') return new Set([centerId, ...getSubtreeIds(centerId, edges)]);
  if (mode === 'ancestors') return new Set([centerId, ...getAncestorIds(centerId, edges)]);
  return new Set(computeHopDistances(centerId, edges, Math.max(0, hops)).keys());
}

/**
 * Given collapsed node ids, returns hidden node ids and a per-collapsed-node hidden count.
 * A node reachable only through hidden ancestors stays hidden; nodes also reachable from a
 * visible non-collapsed parent are still hidden only if every hierarchy parent is hidden/collapsed.
 */
export function computeCollapsed(
  collapsedIds: ReadonlySet<string>,
  edges: EdgeLike[]
): { hidden: Set<string>; hiddenCounts: Map<string, number> } {
  const hidden = new Set<string>();
  const hiddenCounts = new Map<string, number>();
  const parents = new Map<string, string[]>();
  for (const e of edges) {
    if (!HIERARCHY_EDGE_TYPES.has(e.type)) continue;
    if (!parents.has(e.source)) parents.set(e.source, []);
    parents.get(e.source)!.push(e.target);
  }
  const candidates = new Map<string, string[]>();
  for (const id of collapsedIds) {
    const sub = getSubtreeIds(id, edges);
    candidates.set(id, Array.from(sub));
  }
  // A descendant is hidden when at least one collapsed ancestor covers it and it is not
  // an ancestor of (or equal to) another collapsed node's visible root.
  for (const [root, sub] of candidates) {
    for (const id of sub) {
      if (!collapsedIds.has(id) || id !== root) hidden.add(id);
    }
  }
  // Collapsed roots hidden by another collapsed root stay hidden (handled above); count per visible root.
  for (const root of collapsedIds) {
    if (hidden.has(root)) continue;
    hiddenCounts.set(root, (candidates.get(root) ?? []).length);
  }
  return { hidden, hiddenCounts };
}

// ---------------------------------------------------------------------------
// OntoGraf-Inspired Gravitational Dependency Subgraph Extraction
// ---------------------------------------------------------------------------

interface ClassifiedEdgeStep {
  neighborIri: string;
  role: DependencyRole;
  sector: 'north' | 'south' | 'east' | 'west' | 'southwest';
  viaEdgeKind: EdgeKind;
  viaLabel: string;
  filterKey: keyof DependencyDirectionFilters;
  priority: number;
}

function getEdgeKindValue(edge: GraphEdge): EdgeKind {
  return ((edge as { kind?: EdgeKind }).kind ?? edge.type) as EdgeKind;
}

const GRAPH_SCOPE_HUMAN_LABELS: Record<string, string> = {
  BFO_0000050: 'part of',
  BFO_0000051: 'has part',
  BFO_0000054: 'realized in',
  BFO_0000055: 'realizes',
  BFO_0000056: 'participates in',
  BFO_0000057: 'has participant',
  BFO_0000058: 'is concretized by',
  BFO_0000059: 'concretizes',
  BFO_0000062: 'preceded by',
  BFO_0000063: 'precedes',
  BFO_0000066: 'occurs in',
  BFO_0000067: 'contains process',
  BFO_0000084: 'generically depends on',
  BFO_0000101: 'is carrier of',
  BFO_0000108: 'exists at',
  BFO_0000115: 'has member part',
  BFO_0000117: 'has occurrent part',
  BFO_0000121: 'has temporal part',
  BFO_0000124: 'location of',
  BFO_0000127: 'material basis of',
  BFO_0000129: 'member part of',
  BFO_0000132: 'occurrent part of',
  BFO_0000139: 'temporal part of',
  BFO_0000153: 'temporally projects onto',
  BFO_0000171: 'located in',
  BFO_0000176: 'continuant part of',
  BFO_0000178: 'has continuant part',
  BFO_0000183: 'environs',
  BFO_0000184: 'history of',
  BFO_0000185: 'has history',
  BFO_0000194: 'specifically depended on by',
  BFO_0000195: 'specifically depends on',
  BFO_0000196: 'bearer of',
  BFO_0000197: 'inheres in',
  BFO_0000199: 'occupies temporal region',
  BFO_0000200: 'occupies spatiotemporal region',
  BFO_0000210: 'occupies spatial region',
  BFO_0000216: 'spatially projects onto',
  BFO_0000218: 'has material basis',
  RO_0000052: 'inheres in',
  RO_0000053: 'bearer of',
  RO_0000056: 'participates in',
  RO_0000057: 'has participant',
  RO_0000058: 'is concretized as',
  RO_0000059: 'concretizes',
  RO_0000079: 'function of',
  RO_0000080: 'quality of',
  RO_0000081: 'role of',
  RO_0000085: 'has function',
  RO_0000086: 'has quality',
  RO_0000087: 'has role',
  RO_0001015: 'location of',
  RO_0001025: 'located in',
  IAO_0000136: 'is about',
};

function humanizeRawEdgeLabel(raw: string): string {
  const codeMatch = raw.match(/\b((?:BFO|RO|IAO)_\d{7})\b/);
  if (codeMatch && GRAPH_SCOPE_HUMAN_LABELS[codeMatch[1]]) {
    return raw.replace(/(?:[a-zA-Z0-9_-]+:)?(?:BFO|RO|IAO)_\d{7}\b/, GRAPH_SCOPE_HUMAN_LABELS[codeMatch[1]]);
  }
  return raw;
}

function formatEdgeViaLabel(edge: GraphEdge, fallback: string): string {
  const rawLabel = edge.label?.trim();
  if (!rawLabel) return fallback;
  const humanized = humanizeRawEdgeLabel(rawLabel);
  if (
    edge.quantifier &&
    edge.quantifier !== 'domain->range' &&
    !humanized.includes('(')
  ) {
    return `${humanized} (${edge.quantifier})`;
  }
  return humanized;
}

function classifyEdgeFromNode(
  fromIri: string,
  edge: GraphEdge,
  nodeMap: ReadonlyMap<string, GraphNode>
): ClassifiedEdgeStep | null {
  if (edge.source === edge.target) return null;
  if (edge.source !== fromIri && edge.target !== fromIri) return null;

  const neighborIri = edge.source === fromIri ? edge.target : edge.source;
  const neighborNode = nodeMap.get(neighborIri);
  if (!neighborNode) return null;

  const kind = getEdgeKindValue(edge);

  if (kind === 'rdfType' || kind === 'type' || neighborNode.type === 'NamedIndividual') {
    return {
      neighborIri,
      role: 'instance',
      sector: 'southwest',
      viaEdgeKind: kind,
      viaLabel: '◆ Instance',
      filterKey: 'instances',
      priority: 4,
    };
  }

  if (kind === 'equivalentTo') {
    return {
      neighborIri,
      role: 'equivalent',
      sector: 'north',
      viaEdgeKind: kind,
      viaLabel: '≡ Equivalent',
      filterKey: 'superclasses',
      priority: 1,
    };
  }

  if (kind === 'subClassOf' || kind === 'inferredSubClassOf') {
    if (edge.source === fromIri) {
      return {
        neighborIri,
        role: 'superclass',
        sector: 'north',
        viaEdgeKind: kind,
        viaLabel: '⊑ Superclass',
        filterKey: 'superclasses',
        priority: edge.isInferred || kind === 'inferredSubClassOf' ? 2 : 1,
      };
    } else {
      return {
        neighborIri,
        role: 'subclass',
        sector: 'south',
        viaEdgeKind: kind,
        viaLabel: '⊑ Subclass',
        filterKey: 'subclasses',
        priority: edge.isInferred || kind === 'inferredSubClassOf' ? 3 : 2,
      };
    }
  }

  if (kind === 'disjointWith') {
    return {
      neighborIri,
      role: 'disjoint',
      sector: 'east',
      viaEdgeKind: kind,
      viaLabel: '⊥ Disjoint',
      filterKey: 'outgoing',
      priority: 6,
    };
  }

  if (
    kind === 'property' ||
    kind === 'restriction' ||
    kind === 'objectProperty' ||
    kind === 'objectPropertyAssertion'
  ) {
    if (edge.source === fromIri) {
      return {
        neighborIri,
        role: 'outgoing-relation',
        sector: 'east',
        viaEdgeKind: kind,
        viaLabel: formatEdgeViaLabel(edge, '→ Relation'),
        filterKey: 'outgoing',
        priority: 5,
      };
    } else {
      return {
        neighborIri,
        role: 'incoming-relation',
        sector: 'west',
        viaEdgeKind: kind,
        viaLabel: formatEdgeViaLabel(edge, '← Referenced by'),
        filterKey: 'incoming',
        priority: 7,
      };
    }
  }

  return {
    neighborIri,
    role: 'indirect',
    sector: edge.source === fromIri ? 'east' : 'west',
    viaEdgeKind: kind,
    viaLabel: formatEdgeViaLabel(edge, edge.source === fromIri ? '→ Relation' : '← Referenced by'),
    filterKey: edge.source === fromIri ? 'outgoing' : 'incoming',
    priority: 8,
  };
}

/**
 * Computes an OntoGraf-inspired gravitational dependency subgraph centered at `centerIri`.
 * Pulls connected dependencies up to `maxHops` (plus 1 extra local hop for any node in `extraExpandedIris`),
 * classifies each pulled node by semantic role and orbital sector, and computes unexpanded neighbor counts.
 */
export function computeGravitationalDependencySubgraph(
  centerIri: string,
  allNodes: GraphNode[],
  allEdges: GraphEdge[],
  maxHops = 1,
  filters?: Partial<DependencyDirectionFilters>,
  extraExpandedIris?: ReadonlySet<string>
): DependencySubgraphResult {
  const resolvedFilters: DependencyDirectionFilters = {
    superclasses: filters?.superclasses ?? true,
    subclasses: filters?.subclasses ?? true,
    outgoing: filters?.outgoing ?? true,
    incoming: filters?.incoming ?? true,
    instances: filters?.instances ?? true,
  };

  const effectiveMaxHops = Math.max(0, Math.floor(maxHops));
  const nodeMap = new Map<string, GraphNode>();
  for (const node of allNodes ?? []) {
    nodeMap.set(node.id, node);
  }

  const metaByIri = new Map<string, DependencyNodeMeta>();
  const emptyCounts = {
    superclasses: 0,
    subclasses: 0,
    outgoing: 0,
    incoming: 0,
    instances: 0,
    totalDependencies: 0,
  };

  if (!centerIri || !nodeMap.has(centerIri)) {
    return {
      centerIri,
      maxHops: effectiveMaxHops,
      nodes: [],
      edges: [],
      metaByIri,
      counts: emptyCounts,
    };
  }

  metaByIri.set(centerIri, {
    iri: centerIri,
    hop: 0,
    role: 'focal',
    sector: 'center',
    unexpandedNeighborCount: 0,
  });

  // Pre-index incident edges per node for fast multi-hop traversal
  const incidentEdges = new Map<string, GraphEdge[]>();
  for (const edge of allEdges ?? []) {
    if (edge.source === edge.target) continue;
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    if (!incidentEdges.has(edge.source)) incidentEdges.set(edge.source, []);
    if (!incidentEdges.has(edge.target)) incidentEdges.set(edge.target, []);
    incidentEdges.get(edge.source)!.push(edge);
    incidentEdges.get(edge.target)!.push(edge);
  }

  const queue: string[] = [centerIri];
  let head = 0;

  while (head < queue.length) {
    const currentIri = queue[head++];
    const currentMeta = metaByIri.get(currentIri)!;

    const canExpand =
      currentMeta.hop < effectiveMaxHops ||
      Boolean(extraExpandedIris && extraExpandedIris.has(currentIri));

    if (!canExpand) continue;

    // Collect and sort candidate steps from currentIri by semantic priority
    const steps: ClassifiedEdgeStep[] = [];
    for (const edge of incidentEdges.get(currentIri) ?? []) {
      const classified = classifyEdgeFromNode(currentIri, edge, nodeMap);
      if (!classified) continue;
      if (!resolvedFilters[classified.filterKey]) continue;
      steps.push(classified);
    }

    steps.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.neighborIri.localeCompare(b.neighborIri);
    });

    for (const step of steps) {
      if (metaByIri.has(step.neighborIri)) continue;

      const nextHop = currentMeta.hop + 1;
      const inheritedSector =
        currentMeta.hop === 0 || currentMeta.sector === 'center'
          ? step.sector
          : currentMeta.sector;

      metaByIri.set(step.neighborIri, {
        iri: step.neighborIri,
        hop: nextHop,
        role: step.role,
        sector: inheritedSector,
        viaEdgeKind: step.viaEdgeKind,
        viaLabel: step.viaLabel,
        parentHopIri: currentIri,
        unexpandedNeighborCount: 0,
      });

      queue.push(step.neighborIri);
    }
  }

  // Compute unexpandedNeighborCount for every pulled node and aggregate dependency counts
  const counts = {
    superclasses: 0,
    subclasses: 0,
    outgoing: 0,
    incoming: 0,
    instances: 0,
    totalDependencies: 0,
  };

  for (const [iri, meta] of metaByIri.entries()) {
    const unexpandedNeighbors = new Set<string>();
    for (const edge of incidentEdges.get(iri) ?? []) {
      const otherIri = edge.source === iri ? edge.target : edge.source;
      if (otherIri !== iri && nodeMap.has(otherIri) && !metaByIri.has(otherIri)) {
        unexpandedNeighbors.add(otherIri);
      }
    }
    meta.unexpandedNeighborCount = unexpandedNeighbors.size;

    if (meta.hop >= 1) {
      counts.totalDependencies++;
      if (meta.role === 'superclass' || meta.role === 'equivalent') {
        counts.superclasses++;
      } else if (meta.role === 'subclass') {
        counts.subclasses++;
      } else if (meta.role === 'outgoing-relation' || meta.role === 'disjoint') {
        counts.outgoing++;
      } else if (meta.role === 'incoming-relation') {
        counts.incoming++;
      } else if (meta.role === 'instance') {
        counts.instances++;
      } else {
        // Fallback by sector for indirect role
        if (meta.sector === 'north') counts.superclasses++;
        else if (meta.sector === 'south') counts.subclasses++;
        else if (meta.sector === 'west') counts.incoming++;
        else if (meta.sector === 'southwest') counts.instances++;
        else counts.outgoing++;
      }
    }
  }

  const pulledNodes = (allNodes ?? []).filter((n) => metaByIri.has(n.id));
  const pulledEdges = (allEdges ?? []).filter(
    (e) => metaByIri.has(e.source) && metaByIri.has(e.target)
  );

  return {
    centerIri,
    maxHops: effectiveMaxHops,
    nodes: pulledNodes,
    edges: pulledEdges,
    metaByIri,
    counts,
  };
}

