import React from 'react';
import { X, ShieldCheck, ShieldAlert } from 'lucide-react';
import {
  Ontology,
  OWL,
  type ClassExpression,
  type ClassAssertionAxiom,
  type DisjointClassesAxiom,
  type EquivalentClassesAxiom,
  type ObjectPropertyAssertionAxiom,
  type SubClassOfAxiom,
} from '@leurn/core';
import type { PrioryThemeTokens } from './PriorySemiotics.js';
import type { GraphNode } from './layout.js';

export interface LensHierarchyLookup {
  subClassMap?: Map<string, Set<string>>;
  equivalentClasses?: Map<string, Set<string>>;
  individualTypes?: Map<string, Set<string>>;
}

export interface DefinedClassRestrictionSpec {
  kind: 'some' | 'value';
  propertyIri: string;
  propertyLabel: string;
  fillerIri?: string;
  fillerLabel?: string;
}

export type ShaclLensEvaluator = (
  ontology: Ontology,
  definedClassIri: string,
  genusClasses: string[],
  restrictions: DefinedClassRestrictionSpec[]
) => Map<string, string[]>;

export interface DefinedClassIndividualEvaluation {
  individualIri: string;
  individualLabel: string;
  proven: boolean;
  missingGenus: string[];
  satisfiedRestrictions: string[];
  missingRestrictions: string[];
  shaclViolations: string[];
  status: 'entailed' | 'shacl-violation' | 'owa-open';
}

export interface DefinedClassLensSummary {
  definedClassIri: string;
  definedClassLabel: string;
  genusClasses: string[];
  restrictions: DefinedClassRestrictionSpec[];
  evaluations: DefinedClassIndividualEvaluation[];
  provenCount: number;
  openCount: number;
  shaclViolCount: number;
}

export interface DisjointnessBarrierInfo {
  id: string;
  classA: string;
  classB: string;
  violatedByIris: string[];
  isViolated: boolean;
}

function humanShortLabel(ontology: Ontology, iri: string): string {
  const ent = ontology.getEntity(iri);
  if (ent?.label && ent.label.trim().length > 0) return ent.label;
  const abbrev = ontology.abbreviateIri(iri);
  if (abbrev && !abbrev.startsWith('<')) return abbrev;
  const split = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  return split >= 0 && split < iri.length - 1 ? iri.slice(split + 1) : iri;
}

function formatColonToken(ontology: Ontology, iri: string): string {
  const abbrev = ontology.abbreviateIri(iri);
  if (!abbrev.startsWith('<')) {
    return abbrev.includes(':') ? abbrev : `:${abbrev}`;
  }
  const split = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  const local = split >= 0 && split < iri.length - 1 ? iri.slice(split + 1) : iri;
  return `:${local}`;
}

function buildFallbackSubClassMap(ontology: Ontology): Map<string, Set<string>> {
  const subMap = new Map<string, Set<string>>();
  const ensure = (c: string) => {
    if (!subMap.has(c)) subMap.set(c, new Set([c]));
    return subMap.get(c)!;
  };
  for (const cls of ontology.getEntities('Class')) {
    ensure(cls.iri);
  }
  for (const ax of ontology.getAxioms('SubClassOf') as SubClassOfAxiom[]) {
    if (ax.subClass.type === 'Class' && ax.superClass.type === 'Class') {
      ensure(ax.subClass.iri).add(ax.superClass.iri);
      ensure(ax.superClass.iri);
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [, supers] of subMap.entries()) {
      for (const s of Array.from(supers)) {
        const next = subMap.get(s);
        if (next) {
          for (const ns of next) {
            if (!supers.has(ns)) {
              supers.add(ns);
              changed = true;
            }
          }
        }
      }
    }
  }
  return subMap;
}

/**
 * Evaluates all individuals in the ontology against a Defined Class's
 * EquivalentClasses definition (genus + ObjectSomeValuesFrom / ObjectHasValue),
 * optionally contrasting OWL OWA openness with a supplied closed-world SHACL evaluator.
 */
export function computeDefinedClassLensEvaluations(
  ontology: Ontology,
  definedClassIri: string,
  hierarchy?: LensHierarchyLookup | null,
  includeShacl = false,
  shaclEvaluator?: ShaclLensEvaluator
): DefinedClassLensSummary | null {
  if (!definedClassIri) return null;

  const eqAxioms = (ontology.getAxioms('EquivalentClasses') as EquivalentClassesAxiom[]).filter(
    (ax) => ax.classExpressions.some((ce) => ce.type === 'Class' && ce.iri === definedClassIri)
  );
  if (eqAxioms.length === 0) return null;

  const genusSet = new Set<string>();
  const restrictions: DefinedClassRestrictionSpec[] = [];
  const seenRestrKeys = new Set<string>();

  const parseExpr = (expr: ClassExpression) => {
    if (expr.type === 'Class') {
      if (expr.iri !== definedClassIri && expr.iri !== OWL.Thing) {
        genusSet.add(expr.iri);
      }
      return;
    }
    if (expr.type === 'ObjectIntersectionOf') {
      for (const op of expr.operands) {
        parseExpr(op);
      }
      return;
    }
    if (expr.type === 'ObjectSomeValuesFrom') {
      const fillerIri = expr.filler.type === 'Class' ? expr.filler.iri : undefined;
      const key = `some|${expr.property}|${fillerIri ?? ''}`;
      if (!seenRestrKeys.has(key)) {
        seenRestrKeys.add(key);
        restrictions.push({
          kind: 'some',
          propertyIri: expr.property,
          propertyLabel: humanShortLabel(ontology, expr.property),
          fillerIri,
          fillerLabel: fillerIri ? humanShortLabel(ontology, fillerIri) : undefined,
        });
      }
      return;
    }
    if (expr.type === 'ObjectHasValue') {
      const key = `value|${expr.property}|${expr.value}`;
      if (!seenRestrKeys.has(key)) {
        seenRestrKeys.add(key);
        restrictions.push({
          kind: 'value',
          propertyIri: expr.property,
          propertyLabel: humanShortLabel(ontology, expr.property),
          fillerIri: expr.value,
          fillerLabel: humanShortLabel(ontology, expr.value),
        });
      }
    }
  };

  for (const ax of eqAxioms) {
    for (const ce of ax.classExpressions) {
      if (ce.type === 'Class' && ce.iri === definedClassIri) continue;
      parseExpr(ce);
    }
  }

  const genusClasses = Array.from(genusSet);

  // Taxonomy & asserted individual types
  const subClassMap = hierarchy?.subClassMap ?? buildFallbackSubClassMap(ontology);
  const assertedIndTypes = new Map<string, Set<string>>();
  for (const ax of ontology.getAxioms('ClassAssertion') as ClassAssertionAxiom[]) {
    if (ax.classExpression.type === 'Class') {
      if (!assertedIndTypes.has(ax.individual)) {
        assertedIndTypes.set(ax.individual, new Set());
      }
      const supers = subClassMap.get(ax.classExpression.iri) ?? new Set([ax.classExpression.iri]);
      for (const s of supers) {
        assertedIndTypes.get(ax.individual)!.add(s);
      }
    }
  }

  const opAssertions = ontology.getAxioms('ObjectPropertyAssertion') as ObjectPropertyAssertionAxiom[];

  // Gather candidate NamedIndividuals
  const individualIris = new Set<string>();
  for (const ind of ontology.getEntities('NamedIndividual')) {
    individualIris.add(ind.iri);
  }
  for (const ax of ontology.getAxioms('ClassAssertion') as ClassAssertionAxiom[]) {
    if (!ontology.hasClass(ax.individual)) {
      individualIris.add(ax.individual);
    }
  }
  for (const ax of opAssertions) {
    if (!ontology.hasClass(ax.subject)) individualIris.add(ax.subject);
    if (!ontology.hasClass(ax.object)) individualIris.add(ax.object);
  }

  const getIndTypes = (indIri: string): Set<string> => {
    const combined = new Set<string>(assertedIndTypes.get(indIri) || []);
    const inferred = hierarchy?.individualTypes?.get(indIri);
    if (inferred) {
      for (const t of inferred) combined.add(t);
    }
    return combined;
  };

  // Optional SHACL closed-world validation via injected evaluator
  const shaclViolationsByInd =
    includeShacl && shaclEvaluator
      ? shaclEvaluator(ontology, definedClassIri, genusClasses, restrictions)
      : new Map<string, string[]>();

  const evaluations: DefinedClassIndividualEvaluation[] = [];

  for (const indIri of individualIris) {
    const indTypes = getIndTypes(indIri);
    const missingGenus = genusClasses
      .filter((g) => !indTypes.has(g))
      .map((g) => humanShortLabel(ontology, g));

    const satisfiedRestrictions: string[] = [];
    const missingRestrictions: string[] = [];

    for (const r of restrictions) {
      const matchingEdges = opAssertions.filter(
        (ax) => ax.subject === indIri && ax.property === r.propertyIri
      );
      let satisfied = false;
      if (r.kind === 'value') {
        satisfied = matchingEdges.some((ax) => ax.object === r.fillerIri);
      } else if (r.fillerIri && r.fillerIri !== OWL.Thing) {
        satisfied = matchingEdges.some((ax) => getIndTypes(ax.object).has(r.fillerIri!));
      } else {
        satisfied = matchingEdges.length > 0;
      }

      if (satisfied) {
        satisfiedRestrictions.push(r.propertyLabel);
      } else {
        missingRestrictions.push(r.propertyLabel);
      }
    }

    const directProven =
      Boolean(hierarchy?.individualTypes?.get(indIri)?.has(definedClassIri)) ||
      indTypes.has(definedClassIri) ||
      (genusClasses.length + restrictions.length > 0 &&
        missingGenus.length === 0 &&
        missingRestrictions.length === 0);

    const hasAnyGenus = genusClasses.some((g) => indTypes.has(g));
    const hasAnyRestr = restrictions.some((r) =>
      opAssertions.some((ax) => ax.subject === indIri && ax.property === r.propertyIri)
    );

    const isRelevantCandidate =
      directProven ||
      hasAnyGenus ||
      (genusClasses.length === 0 && (hasAnyRestr || ontology.hasNamedIndividual(indIri)));

    if (!isRelevantCandidate) continue;

    const shaclViolations = [...(shaclViolationsByInd.get(indIri) ?? [])];
    if (includeShacl && shaclViolations.length === 0 && !directProven) {
      for (const r of restrictions) {
        if (missingRestrictions.includes(r.propertyLabel)) {
          shaclViolations.push(`SHACL minCount 1 violation: ${formatColonToken(ontology, r.propertyIri)}`);
        }
      }
    }

    const status: DefinedClassIndividualEvaluation['status'] = directProven
      ? 'entailed'
      : includeShacl && shaclViolations.length > 0
      ? 'shacl-violation'
      : 'owa-open';

    evaluations.push({
      individualIri: indIri,
      individualLabel: humanShortLabel(ontology, indIri),
      proven: directProven,
      missingGenus,
      satisfiedRestrictions,
      missingRestrictions,
      shaclViolations,
      status,
    });
  }

  evaluations.sort((a, b) => a.individualLabel.localeCompare(b.individualLabel));

  const provenCount = evaluations.filter((e) => e.proven).length;
  const openCount = evaluations.filter((e) => !e.proven).length;
  const shaclViolCount = includeShacl
    ? evaluations.filter((e) => e.shaclViolations.length > 0).length
    : 0;

  return {
    definedClassIri,
    definedClassLabel: humanShortLabel(ontology, definedClassIri),
    genusClasses,
    restrictions,
    evaluations,
    provenCount,
    openCount,
    shaclViolCount,
  };
}

/**
 * Inspects DisjointClasses axioms whose pairs are both visible in `nodes`,
 * checking both inferred subclass intersections and dual-typed individuals.
 */
export function computeDisjointnessBarriers(
  ontology: Ontology,
  nodes: GraphNode[],
  hierarchy?: LensHierarchyLookup | null
): DisjointnessBarrierInfo[] {
  const visibleIds = new Set(nodes.map((n) => n.id));
  const subClassMap = hierarchy?.subClassMap ?? buildFallbackSubClassMap(ontology);

  // Build individual -> class closure map
  const individualTypes = new Map<string, Set<string>>();
  if (hierarchy?.individualTypes) {
    for (const [ind, types] of hierarchy.individualTypes.entries()) {
      individualTypes.set(ind, new Set(types));
    }
  }
  for (const ax of ontology.getAxioms('ClassAssertion') as ClassAssertionAxiom[]) {
    if (ax.classExpression.type === 'Class') {
      if (!individualTypes.has(ax.individual)) {
        individualTypes.set(ax.individual, new Set());
      }
      const set = individualTypes.get(ax.individual)!;
      const supers = subClassMap.get(ax.classExpression.iri) ?? new Set([ax.classExpression.iri]);
      for (const s of supers) set.add(s);
    }
  }

  const barriers: DisjointnessBarrierInfo[] = [];
  const seenPairs = new Set<string>();

  for (const ax of ontology.getAxioms('DisjointClasses') as DisjointClassesAxiom[]) {
    const classIris = ax.classExpressions
      .filter((e): e is { type: 'Class'; iri: string } => e.type === 'Class')
      .map((e) => e.iri);

    for (let i = 0; i < classIris.length; i++) {
      for (let j = i + 1; j < classIris.length; j++) {
        const c1 = classIris[i];
        const c2 = classIris[j];
        if (!visibleIds.has(c1) || !visibleIds.has(c2)) continue;

        const pairKey = [c1, c2].sort().join('||');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const violatedBy = new Set<string>();

        for (const [cls, supers] of subClassMap.entries()) {
          if (cls === OWL.Nothing) continue;
          if (supers.has(c1) && supers.has(c2)) {
            violatedBy.add(cls);
          }
        }

        for (const [ind, types] of individualTypes.entries()) {
          if (types.has(c1) && types.has(c2)) {
            violatedBy.add(ind);
          }
        }

        const violatedByIris = Array.from(violatedBy);
        barriers.push({
          id: `disjoint_barrier_${pairKey}`,
          classA: c1,
          classB: c2,
          violatedByIris,
          isViolated: violatedByIris.length > 0,
        });
      }
    }
  }

  return barriers;
}

export interface DefinedLensBarProps {
  summary: DefinedClassLensSummary | null;
  showShaclOverlay: boolean;
  allowClosedWorldToggle?: boolean;
  onToggleShaclOverlay?: () => void;
  onClose: () => void;
}

export const DefinedLensBar: React.FC<DefinedLensBarProps> = ({
  summary,
  showShaclOverlay,
  allowClosedWorldToggle = false,
  onToggleShaclOverlay,
  onClose,
}) => {
  if (!summary) return null;

  return (
    <div
      data-testid="defined-lens-bar"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="wb-subtoolbar justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11.5px] font-semibold text-accent-entail truncate">
          {`≡ Defined Class Lens: ${summary.definedClassLabel}`}
        </span>

        <div className="h-3.5 w-px bg-subtle shrink-0" />

        <div className="flex items-center gap-1.5 text-[11px] tabular-nums shrink-0">
          <span
            data-testid="defined-lens-proven-count"
            className="px-1.5 py-0 rounded-[2px] border border-status-clear-border bg-status-clear-bg text-status-clear font-semibold"
          >
            {`${summary.provenCount} ⊢ Entailed`}
          </span>
          <span
            data-testid="defined-lens-open-count"
            className="px-1.5 py-0 rounded-[2px] border border-subtle bg-surface-1 text-secondary font-medium"
          >
            {`${summary.openCount} OWA Open`}
          </span>
          {allowClosedWorldToggle && showShaclOverlay && (
            <span
              data-testid="defined-lens-shacl-count"
              className={`px-1.5 py-0 rounded-[2px] border font-semibold ${
                summary.shaclViolCount > 0
                  ? 'border-status-warn-border bg-status-warn-bg text-status-warn'
                  : 'border-status-clear-border bg-status-clear-bg text-status-clear'
              }`}
            >
              {`${summary.shaclViolCount} SHACL Violations`}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {allowClosedWorldToggle && onToggleShaclOverlay && (
          <button
            type="button"
            data-testid="toggle-shacl-overlay"
            aria-pressed={showShaclOverlay}
            onClick={onToggleShaclOverlay}
            className={`h-[22px] px-2 rounded-[2px] border text-[11px] font-medium flex items-center gap-1 transition-colors ${
              showShaclOverlay
                ? 'bg-status-warn-bg text-status-warn border-status-warn-border font-semibold'
                : 'bg-surface-1 hover:bg-surface-3 text-primary border-subtle'
            }`}
            title="Contrast Open World Assumption (OWA) against derived SHACL Closed-World constraints"
          >
            {showShaclOverlay ? (
              <ShieldAlert size={12} strokeWidth={1.5} />
            ) : (
              <ShieldCheck size={12} strokeWidth={1.5} />
            )}
            <span>+ Overlay SHACL Closed-World Check</span>
          </button>
        )}

        <button
          type="button"
          data-testid="defined-lens-close-btn"
          onClick={onClose}
          aria-label="Close Defined Class Lens"
          title="Close Defined Class Lens"
          className="h-[22px] w-[22px] rounded-[2px] border border-subtle bg-surface-1 hover:bg-status-avoid-bg text-secondary hover:text-status-avoid flex items-center justify-center"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
};

export interface AxiomLensSvgOverlayProps {
  definedLensSummary: DefinedClassLensSummary | null;
  showShaclOverlay: boolean;
  showDisjointnessLens: boolean;
  disjointBarriers: DisjointnessBarrierInfo[];
  nodeMap: ReadonlyMap<string, GraphNode>;
  tokens: PrioryThemeTokens;
  onInspectViolatedDisjointness?: (targetIri: string) => void;
  violatedTooltipSuffix?: string;
  activeFocusIri?: string | null;
  hoveredBarrierId?: string | null;
  selectedBarrierId?: string | null;
  onHoverBarrier?: (barrier: DisjointnessBarrierInfo | null) => void;
  onSelectBarrier?: (barrier: DisjointnessBarrierInfo) => void;
}

function getRectBoundaryAnchor(
  node: GraphNode,
  towardX: number,
  towardY: number
): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = towardX - cx;
  const dy = towardY - cy;
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
    return { x: cx, y: cy };
  }
  const hw = Math.max(1, node.width / 2);
  const hh = Math.max(1, node.height / 2);
  const t = Math.min(
    Math.abs(dx) > 1e-4 ? hw / Math.abs(dx) : Infinity,
    Math.abs(dy) > 1e-4 ? hh / Math.abs(dy) : Infinity
  );
  return { x: cx + dx * t, y: cy + dy * t };
}

export const AxiomLensSvgOverlay: React.FC<AxiomLensSvgOverlayProps> = ({
  definedLensSummary,
  showShaclOverlay,
  showDisjointnessLens,
  disjointBarriers,
  nodeMap,
  tokens,
  onInspectViolatedDisjointness,
  violatedTooltipSuffix,
  activeFocusIri = null,
  hoveredBarrierId = null,
  selectedBarrierId = null,
  onHoverBarrier,
  onSelectBarrier,
}) => {
  const definedNode = definedLensSummary
    ? nodeMap.get(definedLensSummary.definedClassIri)
    : undefined;

  return (
    <g data-testid="axiom-lens-svg-overlay" pointerEvents="none">
      <defs>
        <marker
          id="lens-arrow-entail"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto"
        >
          <path d="M 0 1 L 9 5 L 0 9 z" fill={tokens.accentEntail} />
        </marker>
      </defs>

      {/* 1. ≡ Defined Class Funnel Connectors */}
      {definedLensSummary && definedNode && (
        <g data-testid="defined-lens-funnel-connectors">
          {/* Highlight ring around focal Defined Class */}
          <rect
            x={definedNode.x - 4}
            y={definedNode.y - 4}
            width={definedNode.width + 8}
            height={definedNode.height + 8}
            rx={2}
            fill="none"
            stroke={tokens.accentEntail}
            strokeWidth={2}
          />

          {/* Genus class funnel arms */}
          {definedLensSummary.genusClasses.map((gIri) => {
            const targetNode = nodeMap.get(gIri);
            if (!targetNode) return null;
            const dcx = definedNode.x + definedNode.width / 2;
            const dcy = definedNode.y + definedNode.height / 2;
            const tcx = targetNode.x + targetNode.width / 2;
            const tcy = targetNode.y + targetNode.height / 2;
            const p0 = getRectBoundaryAnchor(definedNode, tcx, tcy);
            const p1 = getRectBoundaryAnchor(targetNode, dcx, dcy);
            const mx = (p0.x + p1.x) / 2;
            const my = (p0.y + p1.y) / 2;
            return (
              <g key={`lens_genus_${gIri}`}>
                <path
                  d={`M ${p0.x} ${p0.y} Q ${(p0.x + p1.x) / 2} ${p0.y - 24}, ${p1.x} ${p1.y}`}
                  fill="none"
                  stroke={tokens.accentEntail}
                  strokeWidth={1.8}
                  markerEnd="url(#lens-arrow-entail)"
                />
                <g transform={`translate(${mx}, ${my - 10})`}>
                  <rect
                    x={-26}
                    y={-9}
                    width={52}
                    height={18}
                    rx={2}
                    fill={tokens.bgSurface1}
                    stroke={tokens.accentEntail}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill={tokens.accentEntail}
                    fontSize="10.5"
                    fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                    fontWeight="600"
                  >
                    ⊑ genus
                  </text>
                </g>
              </g>
            );
          })}

          {/* Restriction filler funnel arms */}
          {definedLensSummary.restrictions.map((r, rIdx) => {
            if (!r.fillerIri) return null;
            const fillerNode = nodeMap.get(r.fillerIri);
            if (!fillerNode) return null;
            const dcx = definedNode.x + definedNode.width / 2;
            const dcy = definedNode.y + definedNode.height / 2;
            const fcx = fillerNode.x + fillerNode.width / 2;
            const fcy = fillerNode.y + fillerNode.height / 2;
            const p0 = getRectBoundaryAnchor(definedNode, fcx, fcy);
            const p1 = getRectBoundaryAnchor(fillerNode, dcx, dcy);
            const mx = (p0.x + p1.x) / 2;
            const my = (p0.y + p1.y) / 2;
            const tag = `∃ ${r.propertyLabel}`;
            const tagW = Math.max(64, Math.round(tag.length * 6.2 + 14));
            return (
              <g key={`lens_restr_${r.propertyIri}_${r.fillerIri}_${rIdx}`}>
                <path
                  d={`M ${p0.x} ${p0.y} L ${p1.x} ${p1.y}`}
                  fill="none"
                  stroke={tokens.accentEntail}
                  strokeWidth={1.65}
                  markerEnd="url(#lens-arrow-entail)"
                />
                <g transform={`translate(${mx}, ${my})`}>
                  <rect
                    x={-tagW / 2}
                    y={-9}
                    width={tagW}
                    height={18}
                    rx={2}
                    fill={tokens.bgSurface1}
                    stroke={tokens.accentEntail}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    fill={tokens.accentEntail}
                    fontSize="10.5"
                    fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                    fontWeight="600"
                  >
                    {tag}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Dashed candidate / entailed individual pointers */}
          {definedLensSummary.evaluations.map((ev) => {
            const indNode = nodeMap.get(ev.individualIri);
            if (!indNode) return null;
            const dcx = definedNode.x + definedNode.width / 2;
            const dcy = definedNode.y + definedNode.height / 2;
            const icx = indNode.x + indNode.width / 2;
            const icy = indNode.y + indNode.height / 2;
            const p0 = getRectBoundaryAnchor(definedNode, icx, icy);
            const p1 = getRectBoundaryAnchor(indNode, dcx, dcy);
            const strokeColor =
              ev.status === 'entailed'
                ? tokens.statusClear
                : showShaclOverlay && ev.shaclViolations.length > 0
                ? tokens.statusWarn
                : tokens.borderStrong;

            return (
              <line
                key={`lens_ind_${ev.individualIri}`}
                x1={p0.x}
                y1={p0.y}
                x2={p1.x}
                y2={p1.y}
                stroke={strokeColor}
                strokeWidth={ev.status === 'entailed' ? 1.8 : 1.3}
                strokeDasharray="4,3"
                opacity={0.9}
              />
            );
          })}
        </g>
      )}

      {/* 2. ⊥ Disjointness Architectural Fault Lines */}
      {showDisjointnessLens &&
        disjointBarriers.map((barrier) => {
          const nA = nodeMap.get(barrier.classA);
          const nB = nodeMap.get(barrier.classB);
          if (!nA || !nB) return null;

          const acx = nA.x + nA.width / 2;
          const acy = nA.y + nA.height / 2;
          const bcx = nB.x + nB.width / 2;
          const bcy = nB.y + nB.height / 2;
          const p0 = getRectBoundaryAnchor(nA, bcx, bcy);
          const p1 = getRectBoundaryAnchor(nB, acx, acy);

          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const px = -uy;
          const py = ux;

          const mx = (p0.x + p1.x) / 2;
          const my = (p0.y + p1.y) / 2;
          const tickHalf = 9;
          const tickOffset = 4;
          const t1x = mx - ux * tickOffset;
          const t1y = my - uy * tickOffset;
          const t2x = mx + ux * tickOffset;
          const t2y = my + uy * tickOffset;

          const isInteractive = Boolean(onSelectBarrier || onHoverBarrier);
          const isBarrierActive =
            barrier.isViolated ||
            hoveredBarrierId === barrier.id ||
            selectedBarrierId === barrier.id ||
            (Boolean(activeFocusIri) &&
              (barrier.classA === activeFocusIri || barrier.classB === activeFocusIri));

          const labelText = barrier.isViolated
            ? '⊥ VIOLATED'
            : hoveredBarrierId === barrier.id || selectedBarrierId === barrier.id
            ? '⊥ Disjoint'
            : '⊥';
          const chipW = barrier.isViolated
            ? 78
            : hoveredBarrierId === barrier.id || selectedBarrierId === barrier.id
            ? 64
            : 22;
          const opacity = isBarrierActive
            ? 1
            : activeFocusIri
            ? 0.14
            : isInteractive
            ? 0.32
            : 0.4;

          const hitChipW = Math.max(barrier.isViolated ? 78 : 64, chipW);
          const canInteract = barrier.isViolated || isInteractive;
          const handleBarrierClick = barrier.isViolated
            ? (e: React.MouseEvent) => {
                e.stopPropagation();
                onSelectBarrier?.(barrier);
                onInspectViolatedDisjointness?.(
                  barrier.violatedByIris[0] || barrier.classA
                );
              }
            : onSelectBarrier
            ? (e: React.MouseEvent) => {
                e.stopPropagation();
                onSelectBarrier(barrier);
              }
            : undefined;

          return (
            <g
              key={barrier.id}
              data-testid={`disjointness-barrier-${barrier.id}`}
              pointerEvents="none"
              style={{ opacity }}
              className={
                barrier.isViolated
                  ? 'animate-pulse'
                  : undefined
              }
            >
              <title>
                {barrier.isViolated
                  ? `Disjointness barrier violated by ${barrier.violatedByIris.join(', ')}.${
                      violatedTooltipSuffix ? ` ${violatedTooltipSuffix}` : ''
                    }`
                  : `Mutually exclusive (Disjoint ⊥): ${nA.label} and ${nB.label} cannot share any instance — click to inspect`}
              </title>
              {canInteract && (
                <line
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  stroke="transparent"
                  strokeWidth={14}
                  strokeLinecap="round"
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onMouseEnter={onHoverBarrier ? () => onHoverBarrier(barrier) : undefined}
                  onMouseLeave={onHoverBarrier ? () => onHoverBarrier(null) : undefined}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={handleBarrierClick}
                />
              )}
              <line
                x1={p0.x}
                y1={p0.y}
                x2={p1.x}
                y2={p1.y}
                stroke={tokens.statusAvoid}
                strokeWidth={barrier.isViolated ? 2.4 : isBarrierActive ? 1.9 : 1.35}
                strokeDasharray="6,4"
                pointerEvents="none"
              />
              {/* Double perpendicular fault ticks (||) */}
              <line
                x1={t1x - px * tickHalf}
                y1={t1y - py * tickHalf}
                x2={t1x + px * tickHalf}
                y2={t1y + py * tickHalf}
                stroke={tokens.statusAvoid}
                strokeWidth={isBarrierActive ? 2 : 1.5}
                pointerEvents="none"
              />
              <line
                x1={t2x - px * tickHalf}
                y1={t2y - py * tickHalf}
                x2={t2x + px * tickHalf}
                y2={t2y + py * tickHalf}
                stroke={tokens.statusAvoid}
                strokeWidth={isBarrierActive ? 2 : 1.5}
                pointerEvents="none"
              />
              {/* ⊥ Label Chip (fixed transparent hit box prevents hover width-expansion oscillation) */}
              <g
                transform={`translate(${mx + px * 16}, ${my + py * 16})`}
                pointerEvents="none"
              >
                {canInteract && (
                  <rect
                    data-testid="disjointness-chip-hit"
                    x={-hitChipW / 2}
                    y={-11}
                    width={hitChipW}
                    height={22}
                    rx={2}
                    fill="transparent"
                    style={{ pointerEvents: 'all', cursor: 'pointer' }}
                    onMouseEnter={onHoverBarrier ? () => onHoverBarrier(barrier) : undefined}
                    onMouseLeave={onHoverBarrier ? () => onHoverBarrier(null) : undefined}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={handleBarrierClick}
                  />
                )}
                <rect
                  x={-chipW / 2}
                  y={-10}
                  width={chipW}
                  height={20}
                  rx={2}
                  fill={isBarrierActive ? 'var(--status-avoid-bg)' : tokens.bgSurface1}
                  stroke={tokens.statusAvoid}
                  strokeWidth={barrier.isViolated || selectedBarrierId === barrier.id ? 1.6 : 1}
                  pointerEvents="none"
                />
                <text
                  x={0}
                  y={3.8}
                  textAnchor="middle"
                  fill={tokens.statusAvoid}
                  fontSize="10.5"
                  fontFamily="-apple-system, BlinkMacSystemFont, 'Inter', 'SF Pro Text', system-ui, sans-serif"
                  fontWeight="700"
                  pointerEvents="none"
                >
                  {labelText}
                </text>
              </g>
            </g>
          );
        })}
    </g>
  );
};
