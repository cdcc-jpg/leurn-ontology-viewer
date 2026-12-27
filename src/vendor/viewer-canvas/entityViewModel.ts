/**
 * Pure, read-only, browser-safe view-model builders for ontology inspection,
 * overview summaries, property hierarchy trees, and Manchester Syntax frames.
 */

import {
  classifyEntityStratum,
  computeOntologyMetrics,
  detectBestStratumProfile,
  serializeClassExpression,
  type ClassExpression,
  type DatatypeFacet,
  type DatatypeFacetKind,
  type EntityType,
  type Literal,
  type Ontology,
  type OntologyMetrics,
  type StratumDefinition,
  type StratumProfile,
  RDFS,
  XSD,
} from '@leurn/core';
import { formatCurie, type FormattedCurie } from './curieFormat.js';
import { getBfoCategory, type BfoCategory } from './entityColors.js';
import { resolveBfoSigilKind, type PriorySigilKind } from './PriorySemiotics.js';
import { extractDefinedGenusIris } from './treeLogic.js';

const IAO_DEFINITION_IRI = 'http://purl.obolibrary.org/obo/IAO_0000115';
const IAO_ELUCIDATION_IRI = 'http://purl.obolibrary.org/obo/IAO_0000600';
const SKOS_DEFINITION_IRI = 'http://www.w3.org/2004/02/skos/core#definition';
const PROV_DEFINITION_IRI = 'http://www.w3.org/ns/prov#definition';
const SKOS_SCOPE_NOTE_IRI = 'http://www.w3.org/2004/02/skos/core#scopeNote';
const RDFS_LABEL_IRI = 'http://www.w3.org/2000/01/rdf-schema#label';
const OWL_THING_IRI = 'http://www.w3.org/2002/07/owl#Thing';

function isDefinitionPropertyIri(propIri: string): boolean {
  return (
    propIri === IAO_DEFINITION_IRI ||
    propIri === IAO_ELUCIDATION_IRI ||
    propIri === SKOS_DEFINITION_IRI ||
    propIri === PROV_DEFINITION_IRI
  );
}

const UPPER_SCAFFOLDING_PREFIXES: readonly string[] = [
  'http://purl.obolibrary.org/obo/',
  'http://www.w3.org/2002/07/owl#',
  'http://www.w3.org/2000/01/rdf-schema#',
  'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  'http://www.w3.org/2001/XMLSchema#',
  'http://www.w3.org/2004/02/skos/core#',
  'http://purl.org/dc/terms/',
  'http://purl.org/dc/elements/1.1/',
  'http://ies.data.gov.uk/ontology/ies4#',
];

const STRATIFICATION_ANCHOR_PREFIXES: readonly string[] = [
  'http://purl.obolibrary.org/obo/BFO_',
  'http://purl.obolibrary.org/obo/IAO_',
  'http://ies.data.gov.uk/ontology/ies4#',
];

export interface EntityDefinitionEntry {
  propIri: string;
  propCurie: string;
  text: string;
  lang?: string;
}

export interface ManchesterToken {
  kind: 'entity' | 'keyword' | 'punctuation' | 'literal';
  text: string;
  iri?: string;
  entityType?: EntityType;
  label?: string;
}

export interface ReferencedByEntry {
  sourceIri: string;
  sourceLabel: string;
  sourceType: EntityType;
  axiomKind: 'SubClassOf' | 'EquivalentClasses' | 'Domain' | 'Range' | 'PropertyChain';
  expression: string;
  tokens: ManchesterToken[];
}

export interface EntityInspectorRestriction {
  predicate: string;
  expression: string;
  targetIri?: string;
  tokens: ManchesterToken[];
}

export interface EntityInspectorAnnotation {
  propIri: string;
  propLabel: string;
  value: string;
  lang?: string;
  datatype?: string;
}

export interface EntityInspectorOutgoingAssertion {
  propIri: string;
  propLabel: string;
  targetIri: string;
  targetLabel: string;
}

export interface EntityInspectorIncomingAssertion {
  propIri: string;
  propLabel: string;
  sourceIri: string;
  sourceLabel: string;
}

export interface EntityInspectorDataAssertion {
  propIri: string;
  propLabel: string;
  value: string;
  datatype?: string;
}

export interface EntityInspectorModel {
  iri: string;
  label: string;
  entityType: EntityType;
  curieInfo: FormattedCurie;
  bfoCategory: BfoCategory;
  sigilKind: PriorySigilKind;
  hasStratificationAnchors: boolean;
  stratum: StratumDefinition | null;
  definitions: string[];
  definitionEntries: EntityDefinitionEntry[];
  scopeNotes: string[];
  equivalentExpressions: Array<{ text: string; tokens: ManchesterToken[] }>;
  superClassIris: string[];
  outgoingRestrictions: EntityInspectorRestriction[];
  assertedSubClasses: string[];
  definedSubClasses: string[];
  disjointIris: string[];
  referencedBy: ReferencedByEntry[];
  propDomains: string[];
  propRanges: string[];
  propDomainEntries: Array<{ text: string; tokens: ManchesterToken[] }>;
  propRangeEntries: Array<{ text: string; tokens: ManchesterToken[] }>;
  propCharacteristics: string[];
  propInverses: string[];
  propSuperIris: string[];
  propSubIris: string[];
  classDomainOf: string[];
  classRangeOf: string[];
  classInstances: string[];
  individualTypes: string[];
  outgoingAssertions: EntityInspectorOutgoingAssertion[];
  incomingAssertions: EntityInspectorIncomingAssertion[];
  dataAssertions: EntityInspectorDataAssertion[];
  otherAnnotations: EntityInspectorAnnotation[];
  manchesterFrame: string;
  turtleFrame: string;
}

export interface OntologyOverviewModel {
  iri: string;
  versionIri?: string;
  prefixes: Array<[string, string]>;
  imports: string[];
  metrics: OntologyMetrics;
  definitionCoverage: {
    definedClasses: number;
    totalClasses: number;
    percent: number;
  };
  hasStratificationAnchors: boolean;
  annotationProperties: Array<{ iri: string; label: string; curie: string; usageCount: number }>;
  generalClassAxioms: Array<{
    subClassText: string;
    superClassText: string;
    subTokens: ManchesterToken[];
    superTokens: ManchesterToken[];
  }>;
}

export interface PropertyCharacteristicBadge {
  code: string;
  label: string;
}

export interface PropertyHierarchyRow {
  key: string;
  iri: string;
  label: string;
  curie: string;
  entityType: 'ObjectProperty' | 'DataProperty';
  depth: number;
  hasChildren: boolean;
  childCount: number;
  characteristics: PropertyCharacteristicBadge[];
}

export function isUpperScaffoldingIri(iri: string): boolean {
  for (const prefix of UPPER_SCAFFOLDING_PREFIXES) {
    if (iri.startsWith(prefix)) return true;
  }
  return false;
}

function isStratificationAnchorIri(iri: string): boolean {
  for (const prefix of STRATIFICATION_ANCHOR_PREFIXES) {
    if (iri.startsWith(prefix)) return true;
  }
  return false;
}

function expressionContainsIri(expr: ClassExpression, targetIri: string): boolean {
  switch (expr.type) {
    case 'Class':
      return expr.iri === targetIri;
    case 'ObjectIntersectionOf':
    case 'ObjectUnionOf':
      return expr.operands.some((op) => expressionContainsIri(op, targetIri));
    case 'ObjectComplementOf':
      return expressionContainsIri(expr.operand, targetIri);
    case 'ObjectSomeValuesFrom':
    case 'ObjectAllValuesFrom':
      return expr.property === targetIri || expressionContainsIri(expr.filler, targetIri);
    case 'ObjectHasValue':
      return expr.property === targetIri || expr.value === targetIri;
    case 'ObjectOneOf':
      return expr.individuals.includes(targetIri);
    case 'ObjectHasSelf':
      return expr.property === targetIri;
    case 'ObjectMinCardinality':
    case 'ObjectMaxCardinality':
    case 'ObjectExactCardinality':
      return expr.property === targetIri || (expr.filler ? expressionContainsIri(expr.filler, targetIri) : false);
    case 'DataSomeValuesFrom':
    case 'DataAllValuesFrom':
      return expr.property === targetIri || expr.filler === targetIri;
    case 'DataHasValue':
      return expr.property === targetIri;
    case 'DataMinCardinality':
    case 'DataMaxCardinality':
    case 'DataExactCardinality':
      return expr.property === targetIri || expr.filler === targetIri;
    default:
      return false;
  }
}

function expressionHasAnchor(expr: ClassExpression): boolean {
  switch (expr.type) {
    case 'Class':
      return isStratificationAnchorIri(expr.iri);
    case 'ObjectIntersectionOf':
    case 'ObjectUnionOf':
      return expr.operands.some(expressionHasAnchor);
    case 'ObjectComplementOf':
      return expressionHasAnchor(expr.operand);
    case 'ObjectSomeValuesFrom':
    case 'ObjectAllValuesFrom':
      return isStratificationAnchorIri(expr.property) || expressionHasAnchor(expr.filler);
    case 'ObjectHasValue':
      return isStratificationAnchorIri(expr.property) || isStratificationAnchorIri(expr.value);
    case 'ObjectOneOf':
      return expr.individuals.some(isStratificationAnchorIri);
    case 'ObjectHasSelf':
      return isStratificationAnchorIri(expr.property);
    case 'ObjectMinCardinality':
    case 'ObjectMaxCardinality':
    case 'ObjectExactCardinality':
      return isStratificationAnchorIri(expr.property) || (expr.filler ? expressionHasAnchor(expr.filler) : false);
    case 'DataSomeValuesFrom':
    case 'DataAllValuesFrom':
      return isStratificationAnchorIri(expr.property) || (expr.filler ? isStratificationAnchorIri(expr.filler) : false);
    case 'DataHasValue':
      return isStratificationAnchorIri(expr.property);
    case 'DataMinCardinality':
    case 'DataMaxCardinality':
    case 'DataExactCardinality':
      return isStratificationAnchorIri(expr.property) || (expr.filler ? isStratificationAnchorIri(expr.filler) : false);
    default:
      return false;
  }
}

/**
 * Returns true iff the ontology declares or references any BFO, IAO, or IES4
 * entity in its entities or axioms (ignoring unused default seeded prefixes).
 */
export function hasUpperStratificationAnchors(ontology: Ontology): boolean {
  for (const ent of ontology.getEntities()) {
    if (isStratificationAnchorIri(ent.iri)) return true;
  }

  for (const ax of ontology.getAxioms()) {
    switch (ax.type) {
      case 'Declaration':
        if (isStratificationAnchorIri(ax.entity.iri)) return true;
        break;
      case 'SubClassOf':
        if (expressionHasAnchor(ax.subClass) || expressionHasAnchor(ax.superClass)) return true;
        break;
      case 'EquivalentClasses':
      case 'DisjointClasses':
        if (ax.classExpressions.some(expressionHasAnchor)) return true;
        break;
      case 'DisjointUnion':
        if (expressionHasAnchor(ax.classExpression) || ax.disjointClasses.some(expressionHasAnchor)) return true;
        break;
      case 'ObjectPropertyDomain':
      case 'DataPropertyDomain':
        if (isStratificationAnchorIri(ax.property) || expressionHasAnchor(ax.domain)) return true;
        break;
      case 'ObjectPropertyRange':
        if (isStratificationAnchorIri(ax.property) || expressionHasAnchor(ax.range)) return true;
        break;
      case 'DataPropertyRange':
        if (isStratificationAnchorIri(ax.property) || isStratificationAnchorIri(ax.range)) return true;
        break;
      case 'SubObjectPropertyOf':
      case 'SubDataPropertyOf':
        if (isStratificationAnchorIri(ax.subProperty) || isStratificationAnchorIri(ax.superProperty)) return true;
        break;
      case 'SubPropertyChainOf':
        if (isStratificationAnchorIri(ax.superProperty) || ax.chain.some(isStratificationAnchorIri)) return true;
        break;
      case 'ClassAssertion':
        if (isStratificationAnchorIri(ax.individual) || expressionHasAnchor(ax.classExpression)) return true;
        break;
      case 'ObjectPropertyAssertion':
      case 'NegativeObjectPropertyAssertion':
        if (
          isStratificationAnchorIri(ax.subject) ||
          isStratificationAnchorIri(ax.property) ||
          isStratificationAnchorIri(ax.object)
        ) {
          return true;
        }
        break;
      case 'DataPropertyAssertion':
      case 'NegativeDataPropertyAssertion':
        if (isStratificationAnchorIri(ax.subject) || isStratificationAnchorIri(ax.property)) return true;
        break;
      case 'AnnotationAssertion':
        if (isStratificationAnchorIri(ax.subject) || isStratificationAnchorIri(ax.property)) return true;
        break;
      default:
        break;
    }
  }

  return false;
}

function literalToText(val: string | Literal): string {
  return typeof val === 'string' ? val : val.value;
}

function entityLabel(ontology: Ontology, iri: string): string {
  const ent = ontology.getEntity(iri);
  return ent?.label?.trim() || formatCurie(ontology, iri).curie;
}

function entitySigilKind(ontology: Ontology, iri: string, fallbackType?: EntityType): PriorySigilKind {
  const ent = ontology.getEntity(iri);
  const type = ent?.type ?? fallbackType;
  if (type === 'NamedIndividual') return 'ind';
  if (type === 'ObjectProperty') return 'proc';
  if (type === 'DataProperty') return 'qual';
  const cat = getBfoCategory(iri, false, type, ontology);
  return resolveBfoSigilKind(cat !== 'Other' ? cat : iri);
}

function formatExprPropertyLabel(ontology: Ontology, expr: ClassExpression): string | null {
  if ('property' in expr && typeof expr.property === 'string') {
    const lbl = entityLabel(ontology, expr.property);
    if (expr.type === 'ObjectSomeValuesFrom' || expr.type === 'DataSomeValuesFrom') return `${lbl} (some)`;
    if (expr.type === 'ObjectAllValuesFrom' || expr.type === 'DataAllValuesFrom') return `${lbl} (only)`;
    if (expr.type === 'ObjectHasValue' || expr.type === 'DataHasValue') return `${lbl} (value)`;
    if (expr.type === 'ObjectMinCardinality' || expr.type === 'DataMinCardinality') return `${lbl} (min ${expr.cardinality})`;
    if (expr.type === 'ObjectMaxCardinality' || expr.type === 'DataMaxCardinality') return `${lbl} (max ${expr.cardinality})`;
    if (expr.type === 'ObjectExactCardinality' || expr.type === 'DataExactCardinality') return `${lbl} (exact ${expr.cardinality})`;
    return lbl;
  }
  return null;
}

function escapeManchesterString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
}

const FACET_OPERATOR_MAP: Record<DatatypeFacetKind, string> = {
  minInclusive: '>=',
  maxInclusive: '<=',
  minExclusive: '>',
  maxExclusive: '<',
};

function makeEntityToken(
  ontology: Ontology,
  prefixes: Record<string, string>,
  iri: string
): ManchesterToken {
  const ent = ontology.getEntity(iri);
  return {
    kind: 'entity',
    text: formatCurie(prefixes, iri).curie,
    iri,
    entityType: ent?.type,
    label: entityLabel(ontology, iri),
  };
}

function makeDatatypeToken(
  ontology: Ontology,
  prefixes: Record<string, string>,
  iri: string
): ManchesterToken {
  const curie = formatCurie(prefixes, iri).curie;
  const ent = ontology.getEntity(iri);
  if (ent) {
    return {
      kind: 'entity',
      text: curie,
      iri,
      entityType: ent.type,
      label: entityLabel(ontology, iri),
    };
  }
  return {
    kind: 'entity',
    text: curie,
    iri,
    entityType: 'Datatype',
    label: curie,
  };
}

function tokenizeDatatypeFacets(facets?: DatatypeFacet[]): ManchesterToken[] {
  if (!facets || facets.length === 0) return [];
  const tokens: ManchesterToken[] = [{ kind: 'punctuation', text: '[' }];
  facets.forEach((f, idx) => {
    if (idx > 0) {
      tokens.push({ kind: 'punctuation', text: ', ' });
    }
    const rawVal = String(f.value.value);
    const formattedVal = /^-?\d+(\.\d+)?$/.test(rawVal)
      ? rawVal
      : `"${escapeManchesterString(rawVal)}"`;
    tokens.push({ kind: 'punctuation', text: `${FACET_OPERATOR_MAP[f.facet]} ` });
    tokens.push({ kind: 'literal', text: formattedVal });
  });
  tokens.push({ kind: 'punctuation', text: ']' });
  return tokens;
}

export function tokenizeClassExpression(
  expr: ClassExpression,
  ontology: Ontology,
  prefixes: Record<string, string>
): ManchesterToken[] {
  const wrapIfNotClass = (sub: ClassExpression): ManchesterToken[] => {
    const inner = tokenizeClassExpression(sub, ontology, prefixes);
    if (sub.type !== 'Class') {
      return [
        { kind: 'punctuation', text: '(' },
        ...inner,
        { kind: 'punctuation', text: ')' },
      ];
    }
    return inner;
  };

  switch (expr.type) {
    case 'Class':
      return [makeEntityToken(ontology, prefixes, expr.iri)];

    case 'ObjectIntersectionOf': {
      const tokens: ManchesterToken[] = [];
      expr.operands.forEach((op, idx) => {
        if (idx > 0) {
          tokens.push({ kind: 'punctuation', text: ' ' });
          tokens.push({ kind: 'keyword', text: 'and' });
          tokens.push({ kind: 'punctuation', text: ' ' });
        }
        const inner = tokenizeClassExpression(op, ontology, prefixes);
        if (op.type === 'ObjectUnionOf') {
          tokens.push({ kind: 'punctuation', text: '(' });
          tokens.push(...inner);
          tokens.push({ kind: 'punctuation', text: ')' });
        } else {
          tokens.push(...inner);
        }
      });
      return tokens;
    }

    case 'ObjectUnionOf': {
      const tokens: ManchesterToken[] = [];
      expr.operands.forEach((op, idx) => {
        if (idx > 0) {
          tokens.push({ kind: 'punctuation', text: ' ' });
          tokens.push({ kind: 'keyword', text: 'or' });
          tokens.push({ kind: 'punctuation', text: ' ' });
        }
        tokens.push(...tokenizeClassExpression(op, ontology, prefixes));
      });
      return tokens;
    }

    case 'ObjectComplementOf':
      return [
        { kind: 'keyword', text: 'not' },
        { kind: 'punctuation', text: ' ' },
        ...wrapIfNotClass(expr.operand),
      ];

    case 'ObjectSomeValuesFrom':
      return [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'some' },
        { kind: 'punctuation', text: ' ' },
        ...wrapIfNotClass(expr.filler),
      ];

    case 'ObjectAllValuesFrom':
      return [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'only' },
        { kind: 'punctuation', text: ' ' },
        ...wrapIfNotClass(expr.filler),
      ];

    case 'ObjectHasValue':
      return [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'value' },
        { kind: 'punctuation', text: ' ' },
        makeEntityToken(ontology, prefixes, expr.value),
      ];

    case 'ObjectOneOf': {
      const tokens: ManchesterToken[] = [{ kind: 'punctuation', text: '{' }];
      if (expr.individuals.length > 0) {
        tokens.push({ kind: 'punctuation', text: ' ' });
        expr.individuals.forEach((ind, idx) => {
          if (idx > 0) {
            tokens.push({ kind: 'punctuation', text: ', ' });
          }
          tokens.push(makeEntityToken(ontology, prefixes, ind));
        });
        tokens.push({ kind: 'punctuation', text: ' ' });
      }
      tokens.push({ kind: 'punctuation', text: '}' });
      return tokens;
    }

    case 'ObjectHasSelf':
      return [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'some' },
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'Self' },
      ];

    case 'ObjectMinCardinality':
    case 'ObjectMaxCardinality':
    case 'ObjectExactCardinality': {
      const kw =
        expr.type === 'ObjectMinCardinality'
          ? 'min'
          : expr.type === 'ObjectMaxCardinality'
            ? 'max'
            : 'exactly';
      const tokens: ManchesterToken[] = [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: kw },
        { kind: 'punctuation', text: ' ' },
        { kind: 'literal', text: String(expr.cardinality) },
      ];
      if (expr.filler) {
        tokens.push({ kind: 'punctuation', text: ' ' });
        tokens.push(...wrapIfNotClass(expr.filler));
      }
      return tokens;
    }

    case 'DataSomeValuesFrom':
    case 'DataAllValuesFrom': {
      const kw = expr.type === 'DataSomeValuesFrom' ? 'some' : 'only';
      const dtIri = expr.filler ?? RDFS.Literal;
      return [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: kw },
        { kind: 'punctuation', text: ' ' },
        makeDatatypeToken(ontology, prefixes, dtIri),
        ...tokenizeDatatypeFacets(expr.facets),
      ];
    }

    case 'DataHasValue': {
      const escaped = escapeManchesterString(expr.value.value);
      const tokens: ManchesterToken[] = [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: 'value' },
        { kind: 'punctuation', text: ' ' },
      ];
      if (expr.value.language) {
        tokens.push({ kind: 'literal', text: `"${escaped}"@${expr.value.language}` });
      } else if (expr.value.datatype && expr.value.datatype !== XSD.string) {
        tokens.push({ kind: 'literal', text: `"${escaped}"` });
        tokens.push({ kind: 'punctuation', text: '^^' });
        tokens.push(makeDatatypeToken(ontology, prefixes, expr.value.datatype));
      } else {
        tokens.push({ kind: 'literal', text: `"${escaped}"` });
      }
      return tokens;
    }

    case 'DataMinCardinality':
    case 'DataMaxCardinality':
    case 'DataExactCardinality': {
      const kw =
        expr.type === 'DataMinCardinality'
          ? 'min'
          : expr.type === 'DataMaxCardinality'
            ? 'max'
            : 'exactly';
      const tokens: ManchesterToken[] = [
        makeEntityToken(ontology, prefixes, expr.property),
        { kind: 'punctuation', text: ' ' },
        { kind: 'keyword', text: kw },
        { kind: 'punctuation', text: ' ' },
        { kind: 'literal', text: String(expr.cardinality) },
      ];
      if (expr.filler && expr.filler !== RDFS.Literal) {
        tokens.push({ kind: 'punctuation', text: ' ' });
        tokens.push(makeDatatypeToken(ontology, prefixes, expr.filler));
      }
      return tokens;
    }

    default:
      return [];
  }
}

export function getClassesWithDefinition(ontology: Ontology): Set<string> {
  const classIriSet = new Set(ontology.getEntities('Class').map((c) => c.iri));
  const definedClassIris = new Set<string>();
  for (const ax of ontology.getAxioms('AnnotationAssertion')) {
    if (ax.type !== 'AnnotationAssertion') continue;
    if (!isDefinitionPropertyIri(ax.property)) continue;
    if (classIriSet.has(ax.subject) && literalToText(ax.value).trim().length > 0) {
      definedClassIris.add(ax.subject);
    }
  }
  return definedClassIris;
}

function escapeTurtleString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function isSimpleTurtleTerm(term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  if (/^<[^<>\s]+>$/.test(trimmed)) return true;
  return !/[\s()[\]{},"]/.test(trimmed);
}

function formatTurtleFrame(params: {
  entityType: EntityType;
  curie: string;
  rawLabel?: string;
  ontology: Ontology;
  definitionEntries: EntityDefinitionEntry[];
  scopeNoteEntries: Array<{ text: string; lang?: string }>;
  otherAnnotations: EntityInspectorAnnotation[];
  equivalentExpressions: Array<{ text: string; tokens: ManchesterToken[] }>;
  superClassIris: string[];
  outgoingRestrictions: EntityInspectorRestriction[];
  disjointIris: string[];
  propDomains: string[];
  propRanges: string[];
  propCharacteristics: string[];
  propInverses: string[];
  propSuperIris: string[];
  individualTypes: string[];
  outgoingAssertions: EntityInspectorOutgoingAssertion[];
  dataAssertions: EntityInspectorDataAssertion[];
}): string {
  const {
    entityType,
    curie,
    rawLabel,
    ontology,
    definitionEntries,
    scopeNoteEntries,
    otherAnnotations,
    equivalentExpressions,
    superClassIris,
    outgoingRestrictions,
    disjointIris,
    propDomains,
    propRanges,
    propCharacteristics,
    propInverses,
    propSuperIris,
    individualTypes,
    outgoingAssertions,
    dataAssertions,
  } = params;

  const typeTerm =
    entityType === 'ObjectProperty'
      ? 'owl:ObjectProperty'
      : entityType === 'DataProperty'
        ? 'owl:DataProperty'
        : entityType === 'AnnotationProperty'
          ? 'owl:AnnotationProperty'
          : entityType === 'NamedIndividual'
            ? 'owl:NamedIndividual'
            : entityType === 'Datatype'
              ? 'rdfs:Datatype'
              : 'owl:Class';

  const clauses: string[] = [`a ${typeTerm}`];
  const comments: string[] = [];

  if (entityType === 'ObjectProperty' || entityType === 'DataProperty') {
    for (const ch of propCharacteristics) {
      clauses.push(`a owl:${ch}Property`);
    }
  } else if (entityType === 'NamedIndividual') {
    for (const t of individualTypes) {
      clauses.push(`a ${formatCurie(ontology, t).curie}`);
    }
  }

  if (rawLabel && rawLabel.trim()) {
    clauses.push(`rdfs:label "${escapeTurtleString(rawLabel.trim())}"`);
  }
  for (const entry of definitionEntries) {
    clauses.push(
      `${entry.propCurie} "${escapeTurtleString(entry.text)}"${entry.lang ? `@${entry.lang}` : ''}`
    );
  }
  for (const entry of scopeNoteEntries) {
    clauses.push(
      `skos:scopeNote "${escapeTurtleString(entry.text)}"${entry.lang ? `@${entry.lang}` : ''}`
    );
  }
  for (const ann of otherAnnotations) {
    const pCurie = formatCurie(ontology, ann.propIri).curie;
    const escaped = escapeTurtleString(ann.value);
    if (ann.lang) {
      clauses.push(`${pCurie} "${escaped}"@${ann.lang}`);
    } else if (ann.datatype) {
      clauses.push(`${pCurie} "${escaped}"^^${formatCurie(ontology, ann.datatype).curie}`);
    } else {
      clauses.push(`${pCurie} "${escaped}"`);
    }
  }

  if (entityType === 'Class') {
    for (const s of superClassIris) {
      clauses.push(`rdfs:subClassOf ${formatCurie(ontology, s).curie}`);
    }
    for (const d of disjointIris) {
      clauses.push(`owl:disjointWith ${formatCurie(ontology, d).curie}`);
    }
    for (const eq of equivalentExpressions) {
      comments.push(`# EquivalentTo: ${eq.text.replace(/\r?\n/g, ' ')}`);
    }
    for (const r of outgoingRestrictions) {
      comments.push(`# SubClassOf restriction: ${r.expression.replace(/\r?\n/g, ' ')}`);
    }
  } else if (entityType === 'ObjectProperty' || entityType === 'DataProperty') {
    for (const dom of propDomains) {
      if (isSimpleTurtleTerm(dom)) {
        clauses.push(`rdfs:domain ${dom.trim()}`);
      } else {
        comments.push(`# Domain: ${dom.replace(/\r?\n/g, ' ')}`);
      }
    }
    for (const rng of propRanges) {
      if (isSimpleTurtleTerm(rng)) {
        clauses.push(`rdfs:range ${rng.trim()}`);
      } else {
        comments.push(`# Range: ${rng.replace(/\r?\n/g, ' ')}`);
      }
    }
    for (const inv of propInverses) {
      clauses.push(`owl:inverseOf ${formatCurie(ontology, inv).curie}`);
    }
    for (const sup of propSuperIris) {
      clauses.push(`rdfs:subPropertyOf ${formatCurie(ontology, sup).curie}`);
    }
  } else if (entityType === 'NamedIndividual') {
    for (const a of outgoingAssertions) {
      clauses.push(
        `${formatCurie(ontology, a.propIri).curie} ${formatCurie(ontology, a.targetIri).curie}`
      );
    }
    for (const d of dataAssertions) {
      clauses.push(
        `${formatCurie(ontology, d.propIri).curie} "${escapeTurtleString(d.value)}"${d.datatype ? `^^${d.datatype}` : ''}`
      );
    }
  }

  const lines: string[] = [];
  if (clauses.length === 1) {
    lines.push(`${curie} ${clauses[0]} .`);
  } else {
    lines.push(`${curie} ${clauses[0]} ;`);
    for (let i = 1; i < clauses.length; i++) {
      const suffix = i < clauses.length - 1 ? ' ;' : ' .';
      lines.push(`  ${clauses[i]}${suffix}`);
    }
  }

  if (comments.length > 0) {
    lines.push(...comments);
  }

  return lines.join('\n');
}

function formatManchesterFrame(params: {
  entityType: EntityType;
  curie: string;
  label: string;
  rawLabel?: string;
  ontology: Ontology;
  definitionEntries: EntityDefinitionEntry[];
  scopeNoteEntries: Array<{ text: string; lang?: string }>;
  otherAnnotations: EntityInspectorAnnotation[];
  equivalentExpressions: Array<{ text: string; tokens: ManchesterToken[] }>;
  superClassIris: string[];
  outgoingRestrictions: EntityInspectorRestriction[];
  disjointIris: string[];
  propDomains: string[];
  propRanges: string[];
  propCharacteristics: string[];
  propInverses: string[];
  propSuperIris: string[];
  individualTypes: string[];
  outgoingAssertions: EntityInspectorOutgoingAssertion[];
  dataAssertions: EntityInspectorDataAssertion[];
}): string {
  const {
    entityType,
    curie,
    rawLabel,
    ontology,
    definitionEntries,
    scopeNoteEntries,
    otherAnnotations,
    equivalentExpressions,
    superClassIris,
    outgoingRestrictions,
    disjointIris,
    propDomains,
    propRanges,
    propCharacteristics,
    propInverses,
    propSuperIris,
    individualTypes,
    outgoingAssertions,
    dataAssertions,
  } = params;

  const headerKeyword =
    entityType === 'ObjectProperty'
      ? 'ObjectProperty'
      : entityType === 'DataProperty'
        ? 'DataProperty'
        : entityType === 'AnnotationProperty'
          ? 'AnnotationProperty'
          : entityType === 'NamedIndividual'
            ? 'Individual'
            : entityType === 'Datatype'
              ? 'Datatype'
              : 'Class';

  const lines: string[] = [`${headerKeyword}: ${curie}`];

  const annLines: string[] = [];
  if (rawLabel && rawLabel.trim()) {
    annLines.push(`rdfs:label "${escapeManchesterString(rawLabel.trim())}"`);
  }
  for (const entry of definitionEntries) {
    annLines.push(
      `${entry.propCurie} "${escapeManchesterString(entry.text)}"${entry.lang ? `@${entry.lang}` : ''}`
    );
  }
  for (const entry of scopeNoteEntries) {
    annLines.push(
      `skos:scopeNote "${escapeManchesterString(entry.text)}"${entry.lang ? `@${entry.lang}` : ''}`
    );
  }
  for (const ann of otherAnnotations) {
    const pCurie = formatCurie(ontology, ann.propIri).curie;
    const suffix = ann.lang ? `@${ann.lang}` : '';
    annLines.push(`${pCurie} "${escapeManchesterString(ann.value)}"${suffix}`);
  }
  if (annLines.length > 0) {
    lines.push('  Annotations:');
    annLines.forEach((a, idx) => {
      lines.push(`    ${a}${idx < annLines.length - 1 ? ',' : ''}`);
    });
  }

  if (entityType === 'Class') {
    if (equivalentExpressions.length > 0) {
      lines.push('  EquivalentTo:');
      equivalentExpressions.forEach((eq, idx) => {
        lines.push(`    ${eq.text}${idx < equivalentExpressions.length - 1 ? ',' : ''}`);
      });
    }
    const subItems: string[] = [
      ...superClassIris.map((s) => formatCurie(ontology, s).curie),
      ...outgoingRestrictions.map((r) => r.expression),
    ];
    if (subItems.length > 0) {
      lines.push('  SubClassOf:');
      subItems.forEach((s, idx) => {
        lines.push(`    ${s}${idx < subItems.length - 1 ? ',' : ''}`);
      });
    }
    if (disjointIris.length > 0) {
      lines.push('  DisjointWith:');
      disjointIris.forEach((d, idx) => {
        lines.push(`    ${formatCurie(ontology, d).curie}${idx < disjointIris.length - 1 ? ',' : ''}`);
      });
    }
  } else if (entityType === 'ObjectProperty' || entityType === 'DataProperty') {
    if (propCharacteristics.length > 0) {
      lines.push(`  Characteristics: ${propCharacteristics.join(', ')}`);
    }
    if (propDomains.length > 0) {
      lines.push(`  Domain: ${propDomains.join(', ')}`);
    }
    if (propRanges.length > 0) {
      lines.push(`  Range: ${propRanges.join(', ')}`);
    }
    if (propInverses.length > 0) {
      lines.push(`  InverseOf: ${propInverses.map((i) => formatCurie(ontology, i).curie).join(', ')}`);
    }
    if (propSuperIris.length > 0) {
      lines.push(`  SubPropertyOf: ${propSuperIris.map((s) => formatCurie(ontology, s).curie).join(', ')}`);
    }
  } else if (entityType === 'NamedIndividual') {
    if (individualTypes.length > 0) {
      lines.push(`  Types: ${individualTypes.map((t) => formatCurie(ontology, t).curie).join(', ')}`);
    }
    const facts: string[] = [
      ...outgoingAssertions.map(
        (a) => `${formatCurie(ontology, a.propIri).curie} ${formatCurie(ontology, a.targetIri).curie}`
      ),
      ...dataAssertions.map(
        (d) =>
          `${formatCurie(ontology, d.propIri).curie} "${escapeManchesterString(d.value)}"${d.datatype ? `^^${d.datatype}` : ''}`
      ),
    ];
    if (facts.length > 0) {
      lines.push('  Facts:');
      facts.forEach((f, idx) => {
        lines.push(`    ${f}${idx < facts.length - 1 ? ',' : ''}`);
      });
    }
  }

  return lines.join('\n');
}

function collectReferencedBy(
  ontology: Ontology,
  targetIri: string,
  prefixes: Record<string, string>
): ReferencedByEntry[] {
  const entries: ReferencedByEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (
    sourceIri: string,
    axiomKind: ReferencedByEntry['axiomKind'],
    expression: string,
    tokens: ManchesterToken[]
  ) => {
    if (sourceIri === targetIri) return;
    const dedupKey = `${sourceIri}|${axiomKind}|${expression}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    const sourceEnt = ontology.getEntity(sourceIri);
    entries.push({
      sourceIri,
      sourceLabel: entityLabel(ontology, sourceIri),
      sourceType: sourceEnt?.type ?? 'Class',
      axiomKind,
      expression,
      tokens,
    });
  };

  for (const ax of ontology.getAxioms('SubClassOf')) {
    if (ax.type !== 'SubClassOf') continue;
    if (ax.subClass.type === 'Class' && ax.subClass.iri !== targetIri) {
      if (expressionContainsIri(ax.superClass, targetIri)) {
        pushEntry(
          ax.subClass.iri,
          'SubClassOf',
          serializeClassExpression(ax.superClass, prefixes),
          tokenizeClassExpression(ax.superClass, ontology, prefixes)
        );
      }
    }
  }

  for (const ax of ontology.getAxioms('EquivalentClasses')) {
    if (ax.type !== 'EquivalentClasses') continue;
    const namedMembers = ax.classExpressions
      .filter((e): e is Extract<ClassExpression, { type: 'Class' }> => e.type === 'Class')
      .map((e) => e.iri);
    for (const memberIri of namedMembers) {
      if (memberIri === targetIri) continue;
      for (const expr of ax.classExpressions) {
        if (expr.type === 'Class' && expr.iri === memberIri) continue;
        if (expressionContainsIri(expr, targetIri)) {
          pushEntry(
            memberIri,
            'EquivalentClasses',
            serializeClassExpression(expr, prefixes),
            tokenizeClassExpression(expr, ontology, prefixes)
          );
        }
      }
    }
  }

  for (const ax of ontology.getAxioms('ObjectPropertyDomain')) {
    if (ax.type !== 'ObjectPropertyDomain') continue;
    if (ax.property !== targetIri && expressionContainsIri(ax.domain, targetIri)) {
      pushEntry(
        ax.property,
        'Domain',
        serializeClassExpression(ax.domain, prefixes),
        tokenizeClassExpression(ax.domain, ontology, prefixes)
      );
    }
  }

  for (const ax of ontology.getAxioms('ObjectPropertyRange')) {
    if (ax.type !== 'ObjectPropertyRange') continue;
    if (ax.property !== targetIri && expressionContainsIri(ax.range, targetIri)) {
      pushEntry(
        ax.property,
        'Range',
        serializeClassExpression(ax.range, prefixes),
        tokenizeClassExpression(ax.range, ontology, prefixes)
      );
    }
  }

  for (const ax of ontology.getAxioms('DataPropertyDomain')) {
    if (ax.type !== 'DataPropertyDomain') continue;
    if (ax.property !== targetIri && expressionContainsIri(ax.domain, targetIri)) {
      pushEntry(
        ax.property,
        'Domain',
        serializeClassExpression(ax.domain, prefixes),
        tokenizeClassExpression(ax.domain, ontology, prefixes)
      );
    }
  }

  for (const ax of ontology.getAxioms('SubPropertyChainOf')) {
    if (ax.type !== 'SubPropertyChainOf') continue;
    if (ax.superProperty !== targetIri && ax.chain.includes(targetIri)) {
      const chainText = ax.chain.map((p) => formatCurie(prefixes, p).curie).join(' o ');
      const chainTokens: ManchesterToken[] = [];
      ax.chain.forEach((p, idx) => {
        if (idx > 0) {
          chainTokens.push({ kind: 'punctuation', text: ' ' });
          chainTokens.push({ kind: 'keyword', text: 'o' });
          chainTokens.push({ kind: 'punctuation', text: ' ' });
        }
        chainTokens.push(makeEntityToken(ontology, prefixes, p));
      });
      pushEntry(ax.superProperty, 'PropertyChain', chainText, chainTokens);
    }
  }

  const kindOrder: Record<ReferencedByEntry['axiomKind'], number> = {
    EquivalentClasses: 0,
    SubClassOf: 1,
    Domain: 2,
    Range: 3,
    PropertyChain: 4,
  };

  entries.sort((a, b) => {
    const labelCmp = a.sourceLabel.localeCompare(b.sourceLabel);
    if (labelCmp !== 0) return labelCmp;
    return kindOrder[a.axiomKind] - kindOrder[b.axiomKind];
  });

  return entries;
}

export function buildEntityInspectorModel(
  ontology: Ontology,
  iri: string,
  stratumProfile?: StratumProfile
): EntityInspectorModel {
  const prefixes = ontology.getPrefixes();
  const hasAnchors = hasUpperStratificationAnchors(ontology);
  const resolvedProfile = hasAnchors ? (stratumProfile ?? detectBestStratumProfile(ontology)) : null;

  const entity = ontology.getEntity(iri);
  const entityType: EntityType = entity?.type ?? 'Class';
  const curieInfo = formatCurie(ontology, iri);
  const bfoCategory = getBfoCategory(iri, false, entityType, ontology);
  const stratum = resolvedProfile ? classifyEntityStratum(iri, ontology, resolvedProfile) : null;
  const sigilKind = entitySigilKind(ontology, iri, entityType);

  const definitions: string[] = [];
  const definitionEntries: EntityDefinitionEntry[] = [];
  const seenDefinitionEntries = new Set<string>();
  const scopeNotes: string[] = [];
  const scopeNoteEntries: Array<{ text: string; lang?: string }> = [];
  const otherAnnotations: EntityInspectorAnnotation[] = [];

  for (const ax of ontology.getAxioms('AnnotationAssertion')) {
    if (ax.type !== 'AnnotationAssertion' || ax.subject !== iri) continue;
    const text = literalToText(ax.value);
    const lang = typeof ax.value === 'string' ? undefined : ax.value.language;
    if (ax.property === RDFS_LABEL_IRI) continue;
    if (isDefinitionPropertyIri(ax.property)) {
      const entryKey = `${ax.property}|${text}`;
      if (!seenDefinitionEntries.has(entryKey)) {
        seenDefinitionEntries.add(entryKey);
        definitionEntries.push({
          propIri: ax.property,
          propCurie: formatCurie(ontology, ax.property).curie,
          text,
          lang,
        });
      }
      if (!definitions.includes(text)) definitions.push(text);
      continue;
    }
    if (ax.property === SKOS_SCOPE_NOTE_IRI) {
      if (!scopeNotes.includes(text)) {
        scopeNotes.push(text);
        scopeNoteEntries.push({ text, lang });
      }
      continue;
    }
    const propLabel = entityLabel(ontology, ax.property);
    const datatype = typeof ax.value === 'string' ? undefined : ax.value.datatype;
    otherAnnotations.push({ propIri: ax.property, propLabel, value: text, lang, datatype });
  }

  const equivalentExpressions: Array<{ text: string; tokens: ManchesterToken[] }> = [];
  if (entityType === 'Class') {
    for (const ax of ontology.getEquivalentClassesAxioms(iri)) {
      for (const expr of ax.classExpressions) {
        if (expr.type === 'Class' && expr.iri === iri) continue;
        equivalentExpressions.push({
          text: serializeClassExpression(expr, prefixes),
          tokens: tokenizeClassExpression(expr, ontology, prefixes),
        });
      }
    }
  }

  const superClassIris = new Set<string>();
  const outgoingRestrictions: EntityInspectorRestriction[] = [];
  if (entityType === 'Class') {
    for (const ax of ontology.getSubClassAxioms(iri)) {
      if (ax.superClass.type === 'Class') {
        if (ax.superClass.iri !== OWL_THING_IRI) {
          superClassIris.add(ax.superClass.iri);
        }
      } else {
        const pred = formatExprPropertyLabel(ontology, ax.superClass) ?? 'Restriction';
        let targetIri: string | undefined;
        if (
          'filler' in ax.superClass &&
          ax.superClass.filler &&
          typeof ax.superClass.filler === 'object' &&
          ax.superClass.filler.type === 'Class'
        ) {
          targetIri = ax.superClass.filler.iri;
        } else if (ax.superClass.type === 'ObjectHasValue') {
          targetIri = ax.superClass.value;
        }
        outgoingRestrictions.push({
          predicate: pred,
          expression: serializeClassExpression(ax.superClass, prefixes),
          targetIri,
          tokens: tokenizeClassExpression(ax.superClass, ontology, prefixes),
        });
      }
    }
  }

  const assertedSubClasses = new Set<string>();
  const definedSubClasses = new Set<string>();
  if (entityType === 'Class') {
    for (const ax of ontology.getSuperClassAxioms(iri)) {
      if (ax.subClass.type === 'Class' && ax.subClass.iri !== iri) {
        assertedSubClasses.add(ax.subClass.iri);
      }
    }
    for (const ax of ontology.getAxioms('EquivalentClasses')) {
      if (ax.type !== 'EquivalentClasses') continue;
      for (const expr of ax.classExpressions) {
        if (expr.type === 'Class' && expr.iri !== iri) {
          const genera = extractDefinedGenusIris([ax], expr.iri, OWL_THING_IRI);
          if (genera.includes(iri) && !assertedSubClasses.has(expr.iri)) {
            definedSubClasses.add(expr.iri);
          }
        }
      }
    }
  }

  const disjointIris = new Set<string>();
  if (entityType === 'Class') {
    for (const ax of ontology.getDisjointClassesAxioms(iri)) {
      for (const expr of ax.classExpressions) {
        if (expr.type === 'Class' && expr.iri !== iri) {
          disjointIris.add(expr.iri);
        }
      }
    }
  }

  const propDomains: string[] = [];
  const propRanges: string[] = [];
  const propDomainEntries: Array<{ text: string; tokens: ManchesterToken[] }> = [];
  const propRangeEntries: Array<{ text: string; tokens: ManchesterToken[] }> = [];
  const propCharacteristics: string[] = [];
  const propInverses: string[] = [];
  const propSuperIris: string[] = [];
  const propSubIris: string[] = [];

  if (entityType === 'ObjectProperty' || entityType === 'DataProperty') {
    for (const ax of ontology.getAxiomsForEntity(iri)) {
      switch (ax.type) {
        case 'ObjectPropertyDomain':
          if (ax.property === iri) {
            const text = serializeClassExpression(ax.domain, prefixes);
            propDomains.push(text);
            propDomainEntries.push({
              text,
              tokens: tokenizeClassExpression(ax.domain, ontology, prefixes),
            });
          }
          break;
        case 'ObjectPropertyRange':
          if (ax.property === iri) {
            const text = serializeClassExpression(ax.range, prefixes);
            propRanges.push(text);
            propRangeEntries.push({
              text,
              tokens: tokenizeClassExpression(ax.range, ontology, prefixes),
            });
          }
          break;
        case 'DataPropertyDomain':
          if (ax.property === iri) {
            const text = serializeClassExpression(ax.domain, prefixes);
            propDomains.push(text);
            propDomainEntries.push({
              text,
              tokens: tokenizeClassExpression(ax.domain, ontology, prefixes),
            });
          }
          break;
        case 'DataPropertyRange':
          if (ax.property === iri) {
            const text = formatCurie(ontology, ax.range).curie;
            propRanges.push(text);
            propRangeEntries.push({
              text,
              tokens: [{ kind: 'literal', text }],
            });
          }
          break;
        case 'FunctionalObjectProperty':
        case 'FunctionalDataProperty':
          if (ax.property === iri && !propCharacteristics.includes('Functional')) {
            propCharacteristics.push('Functional');
          }
          break;
        case 'InverseFunctionalObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('InverseFunctional')) {
            propCharacteristics.push('InverseFunctional');
          }
          break;
        case 'TransitiveObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('Transitive')) {
            propCharacteristics.push('Transitive');
          }
          break;
        case 'SymmetricObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('Symmetric')) {
            propCharacteristics.push('Symmetric');
          }
          break;
        case 'AsymmetricObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('Asymmetric')) {
            propCharacteristics.push('Asymmetric');
          }
          break;
        case 'ReflexiveObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('Reflexive')) {
            propCharacteristics.push('Reflexive');
          }
          break;
        case 'IrreflexiveObjectProperty':
          if (ax.property === iri && !propCharacteristics.includes('Irreflexive')) {
            propCharacteristics.push('Irreflexive');
          }
          break;
        case 'InverseObjectProperties':
          if (ax.property1 === iri) propInverses.push(ax.property2);
          else if (ax.property2 === iri) propInverses.push(ax.property1);
          break;
        case 'SubObjectPropertyOf':
          if (ax.subProperty === iri) propSuperIris.push(ax.superProperty);
          if (ax.superProperty === iri) propSubIris.push(ax.subProperty);
          break;
        case 'SubDataPropertyOf':
          if (ax.subProperty === iri) propSuperIris.push(ax.superProperty);
          if (ax.superProperty === iri) propSubIris.push(ax.subProperty);
          break;
        default:
          break;
      }
    }
  }

  const classDomainOf: string[] = [];
  const classRangeOf: string[] = [];
  const classInstances: string[] = [];
  const individualTypes: string[] = [];
  const outgoingAssertions: EntityInspectorOutgoingAssertion[] = [];
  const incomingAssertions: EntityInspectorIncomingAssertion[] = [];
  const dataAssertions: EntityInspectorDataAssertion[] = [];

  for (const ax of ontology.getAxiomsForEntity(iri)) {
    if (ax.type === 'ClassAssertion') {
      if (entityType === 'Class' && ax.classExpression.type === 'Class' && ax.classExpression.iri === iri) {
        classInstances.push(ax.individual);
      }
      if (entityType === 'NamedIndividual' && ax.individual === iri && ax.classExpression.type === 'Class') {
        individualTypes.push(ax.classExpression.iri);
      }
    } else if (
      ax.type === 'ObjectPropertyDomain' &&
      entityType === 'Class' &&
      ax.domain.type === 'Class' &&
      ax.domain.iri === iri
    ) {
      classDomainOf.push(ax.property);
    } else if (
      ax.type === 'ObjectPropertyRange' &&
      entityType === 'Class' &&
      ax.range.type === 'Class' &&
      ax.range.iri === iri
    ) {
      classRangeOf.push(ax.property);
    } else if (
      ax.type === 'DataPropertyDomain' &&
      entityType === 'Class' &&
      ax.domain.type === 'Class' &&
      ax.domain.iri === iri
    ) {
      classDomainOf.push(ax.property);
    } else if (ax.type === 'ObjectPropertyAssertion') {
      if (ax.subject === iri) {
        outgoingAssertions.push({
          propIri: ax.property,
          propLabel: entityLabel(ontology, ax.property),
          targetIri: ax.object,
          targetLabel: entityLabel(ontology, ax.object),
        });
      }
      if (ax.object === iri) {
        incomingAssertions.push({
          propIri: ax.property,
          propLabel: entityLabel(ontology, ax.property),
          sourceIri: ax.subject,
          sourceLabel: entityLabel(ontology, ax.subject),
        });
      }
    } else if (ax.type === 'DataPropertyAssertion' && ax.subject === iri) {
      dataAssertions.push({
        propIri: ax.property,
        propLabel: entityLabel(ontology, ax.property),
        value: ax.value.value,
        datatype: ax.value.datatype ? formatCurie(ontology, ax.value.datatype).curie : undefined,
      });
    }
  }

  const byLabel = (a: string, b: string) => entityLabel(ontology, a).localeCompare(entityLabel(ontology, b));
  const sortedSuperClassIris = Array.from(superClassIris).sort(byLabel);
  const sortedAssertedSubClasses = Array.from(assertedSubClasses).sort(byLabel);
  const sortedDefinedSubClasses = Array.from(definedSubClasses).sort(byLabel);
  const sortedDisjointIris = Array.from(disjointIris).sort(byLabel);
  const sortedClassDomainOf = Array.from(new Set(classDomainOf)).sort(byLabel);
  const sortedClassRangeOf = Array.from(new Set(classRangeOf)).sort(byLabel);
  const sortedClassInstances = Array.from(new Set(classInstances)).sort(byLabel);
  const sortedPropInverses = Array.from(new Set(propInverses)).sort(byLabel);
  const sortedPropSuperIris = Array.from(new Set(propSuperIris)).sort(byLabel);
  const sortedPropSubIris = Array.from(new Set(propSubIris)).sort(byLabel);
  const sortedIndividualTypes = Array.from(new Set(individualTypes)).sort(byLabel);

  const referencedBy = collectReferencedBy(ontology, iri, prefixes);
  const label = entityLabel(ontology, iri);

  const manchesterFrame = formatManchesterFrame({
    entityType,
    curie: curieInfo.curie,
    label,
    rawLabel: entity?.label,
    ontology,
    definitionEntries,
    scopeNoteEntries,
    otherAnnotations,
    equivalentExpressions,
    superClassIris: sortedSuperClassIris,
    outgoingRestrictions,
    disjointIris: sortedDisjointIris,
    propDomains,
    propRanges,
    propCharacteristics,
    propInverses: sortedPropInverses,
    propSuperIris: sortedPropSuperIris,
    individualTypes: sortedIndividualTypes,
    outgoingAssertions,
    dataAssertions,
  });

  const turtleFrame = formatTurtleFrame({
    entityType,
    curie: curieInfo.curie,
    rawLabel: entity?.label,
    ontology,
    definitionEntries,
    scopeNoteEntries,
    otherAnnotations,
    equivalentExpressions,
    superClassIris: sortedSuperClassIris,
    outgoingRestrictions,
    disjointIris: sortedDisjointIris,
    propDomains,
    propRanges,
    propCharacteristics,
    propInverses: sortedPropInverses,
    propSuperIris: sortedPropSuperIris,
    individualTypes: sortedIndividualTypes,
    outgoingAssertions,
    dataAssertions,
  });

  return {
    iri,
    label,
    entityType,
    curieInfo,
    bfoCategory,
    sigilKind,
    hasStratificationAnchors: hasAnchors,
    stratum,
    definitions,
    definitionEntries,
    scopeNotes,
    equivalentExpressions,
    superClassIris: sortedSuperClassIris,
    outgoingRestrictions,
    assertedSubClasses: sortedAssertedSubClasses,
    definedSubClasses: sortedDefinedSubClasses,
    disjointIris: sortedDisjointIris,
    referencedBy,
    propDomains,
    propRanges,
    propDomainEntries,
    propRangeEntries,
    propCharacteristics,
    propInverses: sortedPropInverses,
    propSuperIris: sortedPropSuperIris,
    propSubIris: sortedPropSubIris,
    classDomainOf: sortedClassDomainOf,
    classRangeOf: sortedClassRangeOf,
    classInstances: sortedClassInstances,
    individualTypes: sortedIndividualTypes,
    outgoingAssertions,
    incomingAssertions,
    dataAssertions,
    otherAnnotations,
    manchesterFrame,
    turtleFrame,
  };
}

export function buildOntologyOverviewModel(ontology: Ontology): OntologyOverviewModel {
  const prefixes = ontology.getPrefixes();
  const prefixEntries = Object.entries(prefixes).sort(([a], [b]) => {
    if (a === '' && b !== '') return -1;
    if (a !== '' && b === '') return 1;
    return a.localeCompare(b);
  });

  const classes = ontology.getEntities('Class');
  const definedClassIris = getClassesWithDefinition(ontology);

  const totalClasses = classes.length;
  const definedClasses = definedClassIris.size;
  const percent = totalClasses > 0 ? Math.round((definedClasses / totalClasses) * 100) : 0;

  // Gather declared AnnotationProperty entities AND predicates appearing in AnnotationAssertion axioms
  const annUsage = new Map<string, number>();
  for (const ent of ontology.getEntities('AnnotationProperty')) {
    if (!annUsage.has(ent.iri)) annUsage.set(ent.iri, 0);
  }
  for (const ax of ontology.getAxioms('AnnotationAssertion')) {
    if (ax.type !== 'AnnotationAssertion') continue;
    annUsage.set(ax.property, (annUsage.get(ax.property) ?? 0) + 1);
  }
  const annotationProperties = Array.from(annUsage.entries())
    .map(([propIri, usageCount]) => ({
      iri: propIri,
      label: entityLabel(ontology, propIri),
      curie: formatCurie(prefixes, propIri).curie,
      usageCount,
    }))
    .sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      return a.label.localeCompare(b.label);
    });

  // Gather General Class Axioms (SubClassOf where subClass is anonymous / non-Class expression)
  const generalClassAxioms: OntologyOverviewModel['generalClassAxioms'] = [];
  for (const ax of ontology.getAxioms('SubClassOf')) {
    if (ax.type !== 'SubClassOf') continue;
    if (ax.subClass.type === 'Class') continue;
    generalClassAxioms.push({
      subClassText: serializeClassExpression(ax.subClass, prefixes),
      superClassText: serializeClassExpression(ax.superClass, prefixes),
      subTokens: tokenizeClassExpression(ax.subClass, ontology, prefixes),
      superTokens: tokenizeClassExpression(ax.superClass, ontology, prefixes),
    });
  }

  return {
    iri: ontology.iri,
    versionIri: ontology.versionIri,
    prefixes: prefixEntries,
    imports: ontology.getImports(),
    metrics: computeOntologyMetrics(ontology),
    definitionCoverage: {
      definedClasses,
      totalClasses,
      percent,
    },
    hasStratificationAnchors: hasUpperStratificationAnchors(ontology),
    annotationProperties,
    generalClassAxioms,
  };
}

function collectPropertyCharacteristics(
  ontology: Ontology,
  iri: string,
  propType: 'ObjectProperty' | 'DataProperty'
): PropertyCharacteristicBadge[] {
  const badges: PropertyCharacteristicBadge[] = [];
  const add = (code: string, label: string) => {
    if (!badges.some((b) => b.code === code)) badges.push({ code, label });
  };

  for (const ax of ontology.getAxiomsForEntity(iri)) {
    if (propType === 'ObjectProperty') {
      if (ax.type === 'TransitiveObjectProperty' && ax.property === iri) add('T', 'Transitive');
      else if (ax.type === 'FunctionalObjectProperty' && ax.property === iri) add('F', 'Functional');
      else if (ax.type === 'InverseFunctionalObjectProperty' && ax.property === iri) add('IF', 'InverseFunctional');
      else if (ax.type === 'SymmetricObjectProperty' && ax.property === iri) add('S', 'Symmetric');
      else if (ax.type === 'AsymmetricObjectProperty' && ax.property === iri) add('A', 'Asymmetric');
      else if (ax.type === 'ReflexiveObjectProperty' && ax.property === iri) add('R', 'Reflexive');
      else if (ax.type === 'IrreflexiveObjectProperty' && ax.property === iri) add('IR', 'Irreflexive');
    } else {
      if (ax.type === 'FunctionalDataProperty' && ax.property === iri) add('F', 'Functional');
    }
  }

  return badges;
}

export function buildPropertyHierarchyRows(
  ontology: Ontology,
  propType: 'ObjectProperty' | 'DataProperty',
  filterLower: string,
  domainOnly: boolean,
  collapsedIris?: ReadonlySet<string>
): { rows: PropertyHierarchyRow[]; totalCount: number; expandableIris: string[] } {
  const allProps = ontology.getEntities(propType);
  const includedIris = new Set<string>();
  const labelMap = new Map<string, string>();
  const curieMap = new Map<string, string>();
  const charMap = new Map<string, PropertyCharacteristicBadge[]>();

  for (const p of allProps) {
    if (domainOnly && isUpperScaffoldingIri(p.iri)) continue;
    includedIris.add(p.iri);
    const curie = formatCurie(ontology, p.iri).curie;
    const lbl = p.label?.trim() || curie;
    labelMap.set(p.iri, lbl);
    curieMap.set(p.iri, curie);
    charMap.set(p.iri, collectPropertyCharacteristics(ontology, p.iri, propType));
  }

  const childrenMap = new Map<string, Set<string>>();
  const hasParent = new Set<string>();
  const subAxiomType = propType === 'ObjectProperty' ? 'SubObjectPropertyOf' : 'SubDataPropertyOf';

  for (const ax of ontology.getAxioms(subAxiomType)) {
    if (ax.type !== subAxiomType) continue;
    if (ax.subProperty === ax.superProperty) continue;
    if (!includedIris.has(ax.subProperty) || !includedIris.has(ax.superProperty)) continue;
    let kids = childrenMap.get(ax.superProperty);
    if (!kids) {
      kids = new Set<string>();
      childrenMap.set(ax.superProperty, kids);
    }
    kids.add(ax.subProperty);
    hasParent.add(ax.subProperty);
  }

  const byLabel = (a: string, b: string) =>
    (labelMap.get(a) ?? a).localeCompare(labelMap.get(b) ?? b);

  const normalizedFilter = filterLower.trim().toLowerCase();
  const expandableSet = new Set<string>();

  for (const [parentIri, kids] of childrenMap.entries()) {
    if (kids.size > 0) expandableSet.add(parentIri);
  }

  // Filter matching: keep any node matching the filter OR having a matching descendant
  const visibleByFilter = new Set<string>();
  if (normalizedFilter.length > 0) {
    const matchesSelf = (iri: string) => {
      const lbl = (labelMap.get(iri) ?? '').toLowerCase();
      const cur = (curieMap.get(iri) ?? '').toLowerCase();
      return lbl.includes(normalizedFilter) || cur.includes(normalizedFilter) || iri.toLowerCase().includes(normalizedFilter);
    };

    const dfsMatch = (iri: string, path: Set<string>): boolean => {
      if (path.has(iri)) return false;
      const nextPath = new Set(path);
      nextPath.add(iri);
      let hit = matchesSelf(iri);
      const kids = childrenMap.get(iri);
      if (kids) {
        for (const kid of kids) {
          if (dfsMatch(kid, nextPath)) hit = true;
        }
      }
      if (hit) visibleByFilter.add(iri);
      return hit;
    };

    for (const iri of includedIris) {
      dfsMatch(iri, new Set());
    }
  }

  const roots = Array.from(includedIris)
    .filter((iri) => !hasParent.has(iri))
    .sort(byLabel);

  // Also capture pure cycles that have no root without a parent
  const visitedGlobally = new Set<string>();
  const rows: PropertyHierarchyRow[] = [];

  const emitNode = (iri: string, depth: number, pathKey: string, ancestors: Set<string>) => {
    if (normalizedFilter.length > 0 && !visibleByFilter.has(iri)) return;
    if (ancestors.has(iri)) return;

    visitedGlobally.add(iri);
    const rawKids = Array.from(childrenMap.get(iri) ?? []).filter((k) =>
      normalizedFilter.length > 0 ? visibleByFilter.has(k) : true
    );
    rawKids.sort(byLabel);

    const rowKey = `${pathKey}/${iri}`;
    rows.push({
      key: rowKey,
      iri,
      label: labelMap.get(iri) ?? iri,
      curie: curieMap.get(iri) ?? iri,
      entityType: propType,
      depth,
      hasChildren: rawKids.length > 0,
      childCount: rawKids.length,
      characteristics: charMap.get(iri) ?? [],
    });

    const isCollapsed = collapsedIris?.has(iri) && normalizedFilter.length === 0;
    if (isCollapsed || rawKids.length === 0) return;

    const nextAncestors = new Set(ancestors);
    nextAncestors.add(iri);
    for (const kid of rawKids) {
      emitNode(kid, depth + 1, rowKey, nextAncestors);
    }
  };

  for (const root of roots) {
    emitNode(root, 0, '', new Set());
  }

  // Handle disconnected cyclic components
  const remaining = Array.from(includedIris)
    .filter((iri) => !visitedGlobally.has(iri) && (normalizedFilter.length === 0 || visibleByFilter.has(iri)))
    .sort(byLabel);

  for (const iri of remaining) {
    if (!visitedGlobally.has(iri)) {
      emitNode(iri, 0, '', new Set());
    }
  }

  return {
    rows,
    totalCount: includedIris.size,
    expandableIris: Array.from(expandableSet).sort(byLabel),
  };
}
