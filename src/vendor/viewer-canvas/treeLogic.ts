/**
 * Pure logic for the class tree (ERG-035 inline creation, keyboard navigation,
 * ERG-039 indented-list paste, defined-class genus extraction). No React or ontology dependencies so it is unit-testable.
 */
import type { ClassExpression } from '@leurn/core';

// ---------------------------------------------------------------------------
// Local names
// ---------------------------------------------------------------------------

/** Turn a free-text class name into an IRI-safe local name. */
export function sanitizeLocalName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\p{L}\p{N}_\-.]/gu, '');
  return cleaned || 'NewClass';
}

/** Return `base`, or `base_1`, `base_2`, ... until `exists` says it is free. */
export function uniqueLocalName(base: string, exists: (candidate: string) => boolean): string {
  if (!exists(base)) return base;
  let n = 1;
  while (exists(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

// ---------------------------------------------------------------------------
// Indented list parsing (ERG-039)
// ---------------------------------------------------------------------------

export interface IndentedNode {
  name: string;
  depth: number;
  /** Index of the parent node in the returned array, or -1 for roots. */
  parentIndex: number;
}

const TAB_WIDTH = 2;

/**
 * Parse an indented list (tabs or spaces, optional `-`/`*` bullets) into a forest.
 * A line indented deeper than the previous one becomes its child (one level at a time,
 * however many spaces are used); a shallower line pops back to the matching ancestor.
 */
export function parseIndentedList(text: string): IndentedNode[] {
  const nodes: IndentedNode[] = [];
  // stack of { width, index }
  const stack: { width: number; index: number }[] = [];

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (!rawLine.trim()) continue;
    const m = /^([ \t]*)(.*)$/.exec(rawLine)!;
    let width = 0;
    for (const ch of m[1]) width += ch === '\t' ? TAB_WIDTH : 1;
    const name = m[2].replace(/^[-*+]\s+/, '').trim();
    if (!name) continue;

    while (stack.length > 0 && stack[stack.length - 1].width >= width) stack.pop();
    const parentIndex = stack.length > 0 ? stack[stack.length - 1].index : -1;
    const depth = stack.length;
    nodes.push({ name, depth, parentIndex });
    stack.push({ width, index: nodes.length - 1 });
  }
  return nodes;
}

export interface PastePlanItem {
  name: string;
  localName: string;
  parentIndex: number;
}

/** Assign unique local names to a parsed list, avoiding existing entities and each other. */
export function buildPastePlan(
  nodes: IndentedNode[],
  localNameTaken: (localName: string) => boolean
): PastePlanItem[] {
  const used = new Set<string>();
  return nodes.map((n) => {
    const localName = uniqueLocalName(sanitizeLocalName(n.name), (c) => used.has(c) || localNameTaken(c));
    used.add(localName);
    return { name: n.name, localName, parentIndex: n.parentIndex };
  });
}

// ---------------------------------------------------------------------------
// Inline creation state machine (ERG-035)
// ---------------------------------------------------------------------------

export interface InlineCreateState {
  /** Row after which the input is rendered; null means end of tree (root level). */
  anchorIri: string | null;
  /** Ancestor chain of the row being created; the last entry is the parent. */
  chain: string[];
  depth: number;
}

export type InlineKey = 'Enter' | 'Tab' | 'ShiftTab';

/**
 * Compute the next input position after the user confirms a key.
 * `createdIri` is the class created by this key press (null if the input was empty).
 */
export function advanceInline(
  state: InlineCreateState,
  key: InlineKey,
  createdIri: string | null
): InlineCreateState {
  const anchorIri = createdIri ?? state.anchorIri;
  if (key === 'Enter') {
    return { anchorIri, chain: state.chain, depth: state.depth };
  }
  if (key === 'Tab') {
    // Indent: new row becomes a child of the row just created, or of the previous anchor if empty.
    const parent = createdIri ?? state.anchorIri;
    if (!parent) return state;
    return { anchorIri: parent, chain: [...state.chain, parent], depth: state.depth + 1 };
  }
  // Shift+Tab: outdent one level (sibling of the current parent).
  if (state.chain.length === 0) return { anchorIri, chain: [], depth: 0 };
  return { anchorIri, chain: state.chain.slice(0, -1), depth: Math.max(0, state.depth - 1) };
}

// ---------------------------------------------------------------------------
// Tree keyboard navigation
// ---------------------------------------------------------------------------

export interface FlatTreeItem {
  iri: string;
  depth: number;
  hasChildren: boolean;
}

export type TreeNavResult =
  | { action: 'select'; iri: string }
  | { action: 'collapse'; iri: string }
  | { action: 'expand'; iri: string }
  | null;

/** Resolve an arrow/Home/End key against the visible (flattened) tree. */
export function navigateTree(
  items: FlatTreeItem[],
  selectedIri: string | null,
  key: string,
  collapsed: ReadonlySet<string>
): TreeNavResult {
  if (items.length === 0) return null;
  const idx = items.findIndex((i) => i.iri === selectedIri);
  switch (key) {
    case 'ArrowDown':
      return { action: 'select', iri: items[idx < 0 ? 0 : Math.min(idx + 1, items.length - 1)].iri };
    case 'ArrowUp':
      return { action: 'select', iri: items[idx < 0 ? 0 : Math.max(idx - 1, 0)].iri };
    case 'Home':
      return { action: 'select', iri: items[0].iri };
    case 'End':
      return { action: 'select', iri: items[items.length - 1].iri };
    case 'ArrowRight': {
      if (idx < 0) return null;
      const item = items[idx];
      if (!item.hasChildren) return null;
      if (collapsed.has(item.iri)) return { action: 'expand', iri: item.iri };
      const next = items[idx + 1];
      return next && next.depth > item.depth ? { action: 'select', iri: next.iri } : null;
    }
    case 'ArrowLeft': {
      if (idx < 0) return null;
      const item = items[idx];
      if (item.hasChildren && !collapsed.has(item.iri)) return { action: 'collapse', iri: item.iri };
      for (let i = idx - 1; i >= 0; i--) {
        if (items[i].depth < item.depth) return { action: 'select', iri: items[i].iri };
      }
      return null;
    }
    default:
      return null;
  }
}

/** Index in `items` after which an inline input anchored to `anchorIri` should render (after its visible subtree). */
export function inlineInsertIndex(items: FlatTreeItem[], anchorIri: string | null): number {
  if (anchorIri === null) return items.length - 1;
  const idx = items.findIndex((i) => i.iri === anchorIri);
  if (idx < 0) return items.length - 1;
  let end = idx;
  while (end + 1 < items.length && items[end + 1].depth > items[idx].depth) end++;
  return end;
}

// ---------------------------------------------------------------------------
// Defined-class genus extraction for EquivalentClasses tree placement
// ---------------------------------------------------------------------------

/**
 * Extract distinct named genus class IRIs from `EquivalentClasses` axioms for `selfIri`
 * (covering both direct `Class` expressions and `ObjectIntersectionOf` conjuncts).
 */
export function extractDefinedGenusIris(
  equivAxioms: ReadonlyArray<{ classExpressions: ClassExpression[] }>,
  selfIri: string,
  owlThingIri = 'http://www.w3.org/2002/07/owl#Thing'
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const collect = (expr: ClassExpression) => {
    if (expr.type === 'Class') {
      if (expr.iri !== selfIri && expr.iri !== owlThingIri && !seen.has(expr.iri)) {
        seen.add(expr.iri);
        result.push(expr.iri);
      }
      return;
    }
    if (expr.type === 'ObjectIntersectionOf') {
      for (const op of expr.operands) {
        collect(op);
      }
    }
  };

  for (const ax of equivAxioms) {
    const involvesSelf = ax.classExpressions.some(
      (e) => e.type === 'Class' && e.iri === selfIri
    );
    if (!involvesSelf) continue;
    for (const expr of ax.classExpressions) {
      if (expr.type === 'Class' && expr.iri === selfIri) continue;
      collect(expr);
    }
  }

  return result;
}
