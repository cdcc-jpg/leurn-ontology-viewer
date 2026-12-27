/**
 * Pure read-only ontology graph builder converting an `@leurn/core` Ontology
 * into `GraphNode[]` and `GraphEdge[]` plus hierarchy/instance summary counts.
 */

import {
  Ontology,
  OWL,
  formatDatatypeFacetSummary,
  type ClassAssertionAxiom,
  type ClassExpression,
  type DataPropertyAssertionAxiom,
  type DataPropertyDomainAxiom,
  type DataPropertyRangeAxiom,
  type DisjointClassesAxiom,
  type EquivalentClassesAxiom,
  type ObjectPropertyAssertionAxiom,
  type ObjectPropertyDomainAxiom,
  type ObjectPropertyRangeAxiom,
  type OWLClass,
  type OWLNamedIndividual,
  type SubClassOfAxiom,
} from '@leurn/core';
import { getBfoCategory } from './entityColors.js';
import type {
  GraphEdge,
  GraphNode,
  GraphNodeDataProperty,
  GraphNodeRestriction,
} from './layout.js';

const BFO_HUMAN_LABELS: Record<string, string> = {
  BFO_0000001: 'Entity',
  BFO_0000002: 'Continuant',
  BFO_0000003: 'Occurrent',
  BFO_0000004: 'Independent Continuant',
  BFO_0000008: 'Temporal Region',
  BFO_0000011: 'Spatiotemporal Region',
  BFO_0000015: 'Process',
  BFO_0000016: 'Disposition',
  BFO_0000017: 'Realizable Entity',
  BFO_0000019: 'Quality',
  BFO_0000020: 'Specifically Dependent Continuant',
  BFO_0000023: 'Role',
  BFO_0000024: 'Fiat Object Part',
  BFO_0000027: 'Object Aggregate',
  BFO_0000029: 'Site',
  BFO_0000030: 'Object',
  BFO_0000031: 'Generically Dependent Continuant',
  BFO_0000034: 'Function',
  BFO_0000035: 'Process Boundary',
  BFO_0000040: 'Material Entity',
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
  BFO_0000171: 'located in',
  BFO_0000176: 'continuant part of',
  BFO_0000178: 'has continuant part',
  BFO_0000194: 'specifically depended on by',
  BFO_0000195: 'specifically depends on',
  BFO_0000196: 'bearer of',
  BFO_0000197: 'inheres in',
  BFO_0000199: 'occupies temporal region',
  BFO_0000200: 'occupies spatiotemporal region',
  BFO_0000210: 'occupies spatial region',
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
  IAO_0000030: 'Information Content Entity',
  IAO_0000136: 'is about',
};

/**
 * Produces a readable display label for an entity IRI, decoding common BFO/RO/IAO codes
 * and camelCase / snake_case local names when no explicit annotation label is set.
 */
export function formatEntityDisplayLabel(
  iri: string,
  rawLabel?: string,
  abbreviated?: string
): string {
  for (const [code, label] of Object.entries(BFO_HUMAN_LABELS)) {
    if (iri.endsWith(code) || (rawLabel && rawLabel.endsWith(code))) {
      if (
        !rawLabel ||
        rawLabel.includes(':') ||
        rawLabel === code ||
        rawLabel.toLowerCase() === label.toLowerCase()
      ) {
        return label;
      }
    }
  }
  if (rawLabel && rawLabel.trim()) {
    const trimmed = rawLabel.trim();
    const codeMatch = trimmed.match(/^(?:[a-z0-9_-]+:)?((?:BFO|RO|IAO)_\d{7})$/i);
    if (codeMatch && BFO_HUMAN_LABELS[codeMatch[1].toUpperCase()]) {
      return BFO_HUMAN_LABELS[codeMatch[1].toUpperCase()];
    }
    if (/^[a-z0-9_-]+:[A-Za-z0-9_-]+$/i.test(trimmed)) {
      const local = trimmed.slice(trimmed.indexOf(':') + 1);
      if (BFO_HUMAN_LABELS[local]) return BFO_HUMAN_LABELS[local];
      return local
        .replace(/_/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .trim();
    }
    return rawLabel;
  }
  const source = abbreviated || iri;
  const colonIdx = source.indexOf(':');
  const local =
    colonIdx >= 0 && !source.startsWith('http://') && !source.startsWith('https://')
      ? source.slice(colonIdx + 1)
      : source.split(/[#/:]/).pop() || source;
  if (BFO_HUMAN_LABELS[local]) return BFO_HUMAN_LABELS[local];
  return local
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim();
}

/**
 * Extracts `[definedClassIri, genusClassIri]` pairs from an `EquivalentClasses` axiom
 * where a named class is equated with an intersection containing named genus classes.
 */
export function extractNamedGenusConjuncts(
  ax: EquivalentClassesAxiom
): Array<[string, string]> {
  const namedMembers = ax.classExpressions
    .filter((e): e is OWLClass => e.type === 'Class')
    .map((e) => e.iri)
    .filter((iri) => iri !== OWL.Thing);
  const intersectionIris = new Set<string>();
  for (const expr of ax.classExpressions) {
    if (expr.type === 'ObjectIntersectionOf') {
      for (const op of expr.operands) {
        if (op.type === 'Class' && op.iri !== OWL.Thing) {
          intersectionIris.add(op.iri);
        }
      }
    }
  }
  const pairs: Array<[string, string]> = [];
  for (const left of namedMembers) {
    for (const right of intersectionIris) {
      if (left !== right) {
        pairs.push([left, right]);
      }
    }
  }
  return pairs;
}

export interface BuildOntologyGraphOptions {
  showIndividuals?: boolean;
  showDetails?: boolean;
  compact?: boolean;
}

export interface BuildOntologyGraphResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  subClassCountByClassIri: Map<string, number>;
  instanceCountByClassIri: Map<string, number>;
}

/**
 * Builds the full read-only graph representation (`GraphNode[]` & `GraphEdge[]`)
 * for an `Ontology`, with per-class subclass and instance counts.
 */
export function buildOntologyGraph(
  ontology: Ontology,
  opts?: BuildOntologyGraphOptions
): BuildOntologyGraphResult {
  const showIndividuals = opts?.showIndividuals ?? true;
  const showDetails = opts?.showDetails ?? false;
  const compact = opts?.compact ?? false;

  const humanLabelForIri = (iri: string): string => {
    const ent = ontology.getEntity(iri);
    return formatEntityDisplayLabel(iri, ent?.label, ontology.abbreviateIri(iri));
  };

  const classes = (ontology.getEntities('Class') as OWLClass[]).filter(
    (cls) => cls.iri !== OWL.Thing && cls.iri !== OWL.Nothing
  );
  const subAxioms = ontology.getAxioms('SubClassOf') as SubClassOfAxiom[];
  const equivAxioms = ontology.getAxioms('EquivalentClasses') as EquivalentClassesAxiom[];
  const disjointAxioms = ontology.getAxioms('DisjointClasses') as DisjointClassesAxiom[];
  const classAssertions = ontology.getAxioms('ClassAssertion') as ClassAssertionAxiom[];
  const opAssertions = ontology.getAxioms('ObjectPropertyAssertion') as ObjectPropertyAssertionAxiom[];
  const dpAssertions = ontology.getAxioms('DataPropertyAssertion') as DataPropertyAssertionAxiom[];
  const opDomains = ontology.getAxioms('ObjectPropertyDomain') as ObjectPropertyDomainAxiom[];
  const opRanges = ontology.getAxioms('ObjectPropertyRange') as ObjectPropertyRangeAxiom[];
  const dpDomains = ontology.getAxioms('DataPropertyDomain') as DataPropertyDomainAxiom[];
  const dpRanges = ontology.getAxioms('DataPropertyRange') as DataPropertyRangeAxiom[];

  const subAxiomsByClass = new Map<string, SubClassOfAxiom[]>();
  const subClassCountByClassIri = new Map<string, number>();
  for (const ax of subAxioms) {
    if (ax.subClass.type === 'Class') {
      let list = subAxiomsByClass.get(ax.subClass.iri);
      if (!list) {
        list = [];
        subAxiomsByClass.set(ax.subClass.iri, list);
      }
      list.push(ax);
    }
    if (ax.superClass.type === 'Class' && ax.subClass.type === 'Class') {
      subClassCountByClassIri.set(
        ax.superClass.iri,
        (subClassCountByClassIri.get(ax.superClass.iri) ?? 0) + 1
      );
    }
  }

  const equivByClass = new Map<string, EquivalentClassesAxiom[]>();
  for (const ax of equivAxioms) {
    for (const ce of ax.classExpressions) {
      if (ce.type === 'Class') {
        let list = equivByClass.get(ce.iri);
        if (!list) {
          list = [];
          equivByClass.set(ce.iri, list);
        }
        list.push(ax);
      }
    }
  }

  const instanceCountByClassIri = new Map<string, number>();
  for (const ax of classAssertions) {
    if (ax.classExpression.type === 'Class') {
      instanceCountByClassIri.set(
        ax.classExpression.iri,
        (instanceCountByClassIri.get(ax.classExpression.iri) ?? 0) + 1
      );
    }
  }

  const dpRangeMap = new Map<string, string>();
  for (const ax of dpRanges) {
    if (ax.range) {
      dpRangeMap.set(ax.property, ontology.abbreviateIri(ax.range));
    }
  }

  const dpByDomain = new Map<string, string[]>();
  for (const ax of dpDomains) {
    if (ax.domain.type === 'Class') {
      let list = dpByDomain.get(ax.domain.iri);
      if (!list) {
        list = [];
        dpByDomain.set(ax.domain.iri, list);
      }
      if (!list.includes(ax.property)) list.push(ax.property);
    }
  }

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const classIriSet = new Set(classes.map((c) => c.iri));

  // 1. Class nodes + SubClassOf edges
  for (const cls of classes) {
    const bfoCat = getBfoCategory(cls.iri, false, 'Class', ontology);
    const clsSubAxioms = subAxiomsByClass.get(cls.iri) ?? [];
    const clsEquivAxioms = equivByClass.get(cls.iri) ?? [];
    const isDefined = clsEquivAxioms.length > 0;

    const dataProps: GraphNodeDataProperty[] = [];
    const seenDataProp = new Set<string>();
    for (const propIri of dpByDomain.get(cls.iri) ?? []) {
      const pName = humanLabelForIri(propIri);
      if (!seenDataProp.has(pName)) {
        seenDataProp.add(pName);
        dataProps.push({
          name: pName,
          type: dpRangeMap.get(propIri),
        });
      }
    }

    const restrictions: GraphNodeRestriction[] = [];
    const seenRestr = new Set<string>();
    const pushRestr = (r: GraphNodeRestriction) => {
      const key = `${r.quantifier ?? ''}|${r.property}|${r.filler}`;
      if (!seenRestr.has(key)) {
        seenRestr.add(key);
        restrictions.push(r);
      }
    };

    const collectExprDetails = (expr: ClassExpression) => {
      if (expr.type === 'ObjectIntersectionOf') {
        for (const op of expr.operands) collectExprDetails(op);
        return;
      }
      if (
        expr.type === 'ObjectSomeValuesFrom' ||
        expr.type === 'ObjectAllValuesFrom' ||
        expr.type === 'ObjectMinCardinality' ||
        expr.type === 'ObjectMaxCardinality' ||
        expr.type === 'ObjectExactCardinality'
      ) {
        const q =
          expr.type === 'ObjectSomeValuesFrom'
            ? 'some'
            : expr.type === 'ObjectAllValuesFrom'
            ? 'only'
            : expr.type === 'ObjectMinCardinality'
            ? `min ${expr.cardinality}`
            : expr.type === 'ObjectMaxCardinality'
            ? `max ${expr.cardinality}`
            : `exact ${expr.cardinality}`;
        const filler =
          expr.filler && expr.filler.type === 'Class'
            ? humanLabelForIri(expr.filler.iri)
            : 'Class';
        pushRestr({
          type: 'object',
          quantifier: q,
          property: humanLabelForIri(expr.property),
          filler,
        });
        return;
      }
      if (expr.type === 'ObjectHasValue') {
        pushRestr({
          type: 'object',
          quantifier: 'value',
          property: humanLabelForIri(expr.property),
          filler: humanLabelForIri(expr.value),
        });
        return;
      }
      if (expr.type === 'DataSomeValuesFrom' || expr.type === 'DataAllValuesFrom') {
        const rng = expr.filler
          ? ontology.abbreviateIri(expr.filler)
          : dpRangeMap.get(expr.property) || 'literal';
        const summary =
          expr.facets && expr.facets.length > 0
            ? formatDatatypeFacetSummary(expr.facets, rng)
            : rng;
        const pName = humanLabelForIri(expr.property);
        const existing = dataProps.find((d) => d.name === pName);
        if (existing) {
          existing.value = summary;
        } else {
          dataProps.push({ name: pName, value: summary, type: rng });
        }
        return;
      }
      if (expr.type === 'DataHasValue') {
        const val = typeof expr.value === 'string' ? expr.value : expr.value?.value;
        const pName = humanLabelForIri(expr.property);
        const summary = val !== undefined ? `= ${val}` : undefined;
        const existing = dataProps.find((d) => d.name === pName);
        if (existing) {
          existing.value = summary;
        } else {
          dataProps.push({ name: pName, value: summary, type: dpRangeMap.get(expr.property) });
        }
        return;
      }
      if (
        expr.type === 'DataMinCardinality' ||
        expr.type === 'DataMaxCardinality' ||
        expr.type === 'DataExactCardinality'
      ) {
        const pName = humanLabelForIri(expr.property);
        const q =
          expr.type === 'DataMinCardinality'
            ? `min ${expr.cardinality}`
            : expr.type === 'DataMaxCardinality'
            ? `max ${expr.cardinality}`
            : `exact ${expr.cardinality}`;
        const existing = dataProps.find((d) => d.name === pName);
        if (existing && !existing.value) {
          existing.value = q;
        } else if (!existing) {
          dataProps.push({ name: pName, value: q, type: dpRangeMap.get(expr.property) });
        }
      }
    };

    for (const ax of clsSubAxioms) {
      collectExprDetails(ax.superClass);
    }
    for (const ax of clsEquivAxioms) {
      for (const ce of ax.classExpressions) {
        if (ce.type !== 'Class') collectExprDetails(ce);
      }
    }

    const displayLabel = formatEntityDisplayLabel(
      cls.iri,
      cls.label,
      ontology.abbreviateIri(cls.iri)
    );
    let width: number;
    let height: number;
    if (compact && !showDetails) {
      width = Math.min(248, Math.max(176, Math.round(displayLabel.length * 6.9 + (isDefined ? 68 : 44))));
      height = displayLabel.length > 26 ? 56 : 44;
    } else {
      width = Math.min(312, Math.max(252, Math.round(displayLabel.length * 7.6 + 64)));
      const hasRichness =
        dataProps.length > 0 ||
        restrictions.length > 0 ||
        (subClassCountByClassIri.get(cls.iri) ?? 0) > 0 ||
        (instanceCountByClassIri.get(cls.iri) ?? 0) > 0;
      const visibleLimitRows = showDetails
        ? Math.min(3, dataProps.filter((d) => Boolean(d.value)).length)
        : 0;
      const baseHeight = (showDetails && hasRichness ? 88 : 64) + visibleLimitRows * 22;
      height = displayLabel.length > 26 ? baseHeight + 20 : baseHeight;
    }

    nodes.push({
      id: cls.iri,
      label: displayLabel,
      type: 'Class',
      bfoCategory: bfoCat,
      x: 0,
      y: 0,
      width,
      height,
      isDefined,
      dataProperties: dataProps,
      restrictions,
    });

    clsSubAxioms.forEach((ax, idx) => {
      if (ax.superClass.type === 'Class' && classIriSet.has(ax.superClass.iri)) {
        edges.push({
          id: `edge_${cls.iri}_sub_${ax.superClass.iri}_${idx}`,
          source: cls.iri,
          target: ax.superClass.iri,
          type: 'subClassOf',
          label: 'subClassOf',
        });
      }
    });
  }

  // 2. NamedIndividual nodes
  const individualIris = new Set<string>();
  for (const ind of ontology.getEntities('NamedIndividual') as OWLNamedIndividual[]) {
    individualIris.add(ind.iri);
  }
  for (const ax of classAssertions) {
    individualIris.add(ax.individual);
  }
  for (const ax of opAssertions) {
    individualIris.add(ax.subject);
    if (!ontology.hasClass(ax.object)) individualIris.add(ax.object);
  }
  for (const ax of dpAssertions) {
    individualIris.add(ax.subject);
  }

  const dpAssertionsBySubject = new Map<string, DataPropertyAssertionAxiom[]>();
  for (const ax of dpAssertions) {
    let list = dpAssertionsBySubject.get(ax.subject);
    if (!list) {
      list = [];
      dpAssertionsBySubject.set(ax.subject, list);
    }
    list.push(ax);
  }
  const opAssertionsBySubject = new Map<string, ObjectPropertyAssertionAxiom[]>();
  for (const ax of opAssertions) {
    let list = opAssertionsBySubject.get(ax.subject);
    if (!list) {
      list = [];
      opAssertionsBySubject.set(ax.subject, list);
    }
    list.push(ax);
  }

  if (showIndividuals) {
    for (const indIri of individualIris) {
      if (ontology.hasClass(indIri)) continue;
      const ent = ontology.getEntity(indIri);
      const indDataProps: GraphNodeDataProperty[] = (
        dpAssertionsBySubject.get(indIri) ?? []
      ).map((ax) => ({
        name: humanLabelForIri(ax.property),
        value: typeof ax.value === 'string' ? ax.value : ax.value?.value,
      }));
      const indRestrictions: GraphNodeRestriction[] = (
        opAssertionsBySubject.get(indIri) ?? []
      ).map((ax) => ({
        type: 'object',
        quantifier: 'asserted',
        property: humanLabelForIri(ax.property),
        filler: humanLabelForIri(ax.object),
      }));

      const indLabel = formatEntityDisplayLabel(
        indIri,
        ent?.label,
        ontology.abbreviateIri(indIri)
      );
      let width: number;
      let height: number;
      if (compact && !showDetails) {
        width = Math.min(232, Math.max(176, Math.round(indLabel.length * 6.7 + 44)));
        height = indLabel.length > 26 ? 56 : 44;
      } else {
        width = Math.min(312, Math.max(252, Math.round(indLabel.length * 7.6 + 64)));
        const hasFacets = indDataProps.length > 0 || indRestrictions.length > 0;
        const baseHeight = showDetails && hasFacets ? 88 : 64;
        height = indLabel.length > 26 ? baseHeight + 20 : baseHeight;
      }

      nodes.push({
        id: indIri,
        label: indLabel,
        type: 'NamedIndividual',
        bfoCategory: getBfoCategory(indIri, false, 'NamedIndividual', ontology),
        x: 0,
        y: 0,
        width,
        height,
        dataProperties: indDataProps,
        restrictions: indRestrictions,
      });
    }
  }

  const nodeIdSet = new Set(nodes.map((n) => n.id));

  // 3. ObjectProperty restriction edges & domain->range edges
  const seenOpEdges = new Set<string>();
  const seenSourcePropTarget = new Set<string>();

  const extractRestrEdges = (sourceIri: string, expr: ClassExpression, prefix: string) => {
    if (expr.type === 'ObjectIntersectionOf' || expr.type === 'ObjectUnionOf') {
      expr.operands.forEach((op, i) => extractRestrEdges(sourceIri, op, `${prefix}_${i}`));
      return;
    }

    let prop: string | undefined;
    let fillerIri: string | undefined;
    let quantifier: string | undefined;

    if (expr.type === 'ObjectSomeValuesFrom') {
      prop = expr.property;
      quantifier = 'some';
      if (expr.filler.type === 'Class') fillerIri = expr.filler.iri;
    } else if (expr.type === 'ObjectAllValuesFrom') {
      prop = expr.property;
      quantifier = 'only';
      if (expr.filler.type === 'Class') fillerIri = expr.filler.iri;
    } else if (expr.type === 'ObjectMinCardinality') {
      prop = expr.property;
      quantifier = `min ${expr.cardinality}`;
      if (expr.filler && expr.filler.type === 'Class') fillerIri = expr.filler.iri;
    } else if (expr.type === 'ObjectMaxCardinality') {
      prop = expr.property;
      quantifier = `max ${expr.cardinality}`;
      if (expr.filler && expr.filler.type === 'Class') fillerIri = expr.filler.iri;
    } else if (expr.type === 'ObjectExactCardinality') {
      prop = expr.property;
      quantifier = `exact ${expr.cardinality}`;
      if (expr.filler && expr.filler.type === 'Class') fillerIri = expr.filler.iri;
    } else if (expr.type === 'ObjectHasValue') {
      prop = expr.property;
      quantifier = 'value';
      fillerIri = expr.value;
    }

    if (prop && fillerIri && nodeIdSet.has(sourceIri) && nodeIdSet.has(fillerIri)) {
      const key = `${sourceIri}|${prop}|${fillerIri}|${quantifier}`;
      if (!seenOpEdges.has(key)) {
        seenOpEdges.add(key);
        seenSourcePropTarget.add(`${sourceIri}|${prop}|${fillerIri}`);
        edges.push({
          id: `edge_op_${prefix}_${prop}_${fillerIri}`,
          source: sourceIri,
          target: fillerIri,
          type: 'objectProperty',
          label: humanLabelForIri(prop),
          quantifier,
          propertyIri: prop,
        });
      }
    }
  };

  for (const cls of classes) {
    (subAxiomsByClass.get(cls.iri) ?? []).forEach((ax, i) => {
      extractRestrEdges(cls.iri, ax.superClass, `${cls.iri}_sub_${i}`);
    });
    (equivByClass.get(cls.iri) ?? []).forEach((ax, i) => {
      ax.classExpressions.forEach((ce, j) => {
        if (ce.type !== 'Class') {
          extractRestrEdges(cls.iri, ce, `${cls.iri}_eq_${i}_${j}`);
        }
      });
    });
  }

  const opDomainMap = new Map<string, Set<string>>();
  for (const ax of opDomains) {
    if (ax.domain.type === 'Class') {
      if (!opDomainMap.has(ax.property)) opDomainMap.set(ax.property, new Set());
      opDomainMap.get(ax.property)!.add(ax.domain.iri);
    }
  }
  const opRangeMap = new Map<string, Set<string>>();
  for (const ax of opRanges) {
    if (ax.range.type === 'Class') {
      if (!opRangeMap.has(ax.property)) opRangeMap.set(ax.property, new Set());
      opRangeMap.get(ax.property)!.add(ax.range.iri);
    }
  }
  for (const [propIri, domains] of opDomainMap.entries()) {
    const ranges = opRangeMap.get(propIri);
    if (!ranges) continue;
    for (const domIri of domains) {
      for (const rngIri of ranges) {
        if (!nodeIdSet.has(domIri) || !nodeIdSet.has(rngIri)) continue;
        if (seenSourcePropTarget.has(`${domIri}|${propIri}|${rngIri}`)) continue;
        seenSourcePropTarget.add(`${domIri}|${propIri}|${rngIri}`);
        edges.push({
          id: `edge_domrng_${domIri}_${propIri}_${rngIri}`,
          source: domIri,
          target: rngIri,
          type: 'objectProperty',
          label: humanLabelForIri(propIri),
          quantifier: 'domain->range',
          propertyIri: propIri,
        });
      }
    }
  }

  // 4. ObjectPropertyAssertion edges
  if (showIndividuals) {
    opAssertions.forEach((ax, idx) => {
      if (nodeIdSet.has(ax.subject) && nodeIdSet.has(ax.object)) {
        edges.push({
          id: `edge_opa_${ax.subject}_${ax.property}_${ax.object}_${idx}`,
          source: ax.subject,
          target: ax.object,
          type: 'objectPropertyAssertion',
          label: humanLabelForIri(ax.property),
          propertyIri: ax.property,
        });
      }
    });
  }

  // 5. DisjointClasses edges
  const disjointPairs = new Set<string>();
  disjointAxioms.forEach((ax, axIdx) => {
    const clsIris = ax.classExpressions
      .filter((e): e is OWLClass => e.type === 'Class')
      .map((e) => e.iri);
    for (let i = 0; i < clsIris.length; i++) {
      for (let j = i + 1; j < clsIris.length; j++) {
        if (!nodeIdSet.has(clsIris[i]) || !nodeIdSet.has(clsIris[j])) continue;
        const pairKey = [clsIris[i], clsIris[j]].sort().join('<->');
        if (!disjointPairs.has(pairKey)) {
          disjointPairs.add(pairKey);
          edges.push({
            id: `edge_disjoint_${axIdx}_${i}_${j}`,
            source: clsIris[i],
            target: clsIris[j],
            type: 'disjointWith',
            label: 'disjointWith',
          });
        }
      }
    }
  });

  // 6. EquivalentClasses edges (direct + named genus conjuncts)
  const equivPairs = new Set<string>();
  equivAxioms.forEach((ax, axIdx) => {
    const clsIris = ax.classExpressions
      .filter((e): e is OWLClass => e.type === 'Class')
      .map((e) => e.iri);
    for (let i = 0; i < clsIris.length; i++) {
      for (let j = i + 1; j < clsIris.length; j++) {
        if (!nodeIdSet.has(clsIris[i]) || !nodeIdSet.has(clsIris[j])) continue;
        const pairKey = [clsIris[i], clsIris[j]].sort().join('<->');
        if (!equivPairs.has(pairKey)) {
          equivPairs.add(pairKey);
          edges.push({
            id: `edge_equiv_${axIdx}_${i}_${j}`,
            source: clsIris[i],
            target: clsIris[j],
            type: 'equivalentTo',
            label: 'equivalentTo',
          });
        }
      }
    }
    const genusPairs = extractNamedGenusConjuncts(ax);
    genusPairs.forEach(([subIri, genusIri], gIdx) => {
      if (!nodeIdSet.has(subIri) || !nodeIdSet.has(genusIri)) return;
      const pairKey = [subIri, genusIri].sort().join('<->');
      if (!equivPairs.has(pairKey)) {
        equivPairs.add(pairKey);
        edges.push({
          id: `edge_equiv_genus_${axIdx}_${gIdx}`,
          source: subIri,
          target: genusIri,
          type: 'equivalentTo',
          label: 'equivalentTo',
        });
      }
    });
  });

  // 7. rdf:type edges (ClassAssertion)
  if (showIndividuals) {
    classAssertions.forEach((ax, idx) => {
      if (
        ax.classExpression.type === 'Class' &&
        nodeIdSet.has(ax.individual) &&
        nodeIdSet.has(ax.classExpression.iri)
      ) {
        edges.push({
          id: `edge_type_${ax.individual}_${ax.classExpression.iri}_${idx}`,
          source: ax.individual,
          target: ax.classExpression.iri,
          type: 'type',
          label: 'type',
        });
      }
    });
  }

  return {
    nodes,
    edges,
    subClassCountByClassIri,
    instanceCountByClassIri,
  };
}
