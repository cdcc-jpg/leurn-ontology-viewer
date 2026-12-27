/**
 * Browser-safe W3C JSON-LD Parser for OWL 2 Ontologies.
 * Handles compacted @context/@graph documents, single node objects,
 * expanded top-level arrays, blank-node references, recursive OWL 2
 * class expressions, property characteristics, individuals, and annotations.
 */

import {
  Annotation,
  ClassExpression,
  DatatypeFacet,
  DatatypeFacetKind,
  Literal,
  Ontology,
  OWL,
  RDF,
  RDFS,
  XSD,
} from '@leurn/core';

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonObject
  | JsonValue[];

interface JsonObject {
  [key: string]: JsonValue;
}

interface TermDef {
  id: string;
  type?: string;
  language?: string | null;
}

const COMMON_PREFIXES: Record<string, string> = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  owl: 'http://www.w3.org/2002/07/owl#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  obo: 'http://purl.obolibrary.org/obo/',
  dcterms: 'http://purl.org/dc/terms/',
};

const STANDARD_TERM_ALIASES: Record<string, TermDef> = {
  label: { id: RDFS.label },
  subClassOf: { id: RDFS.subClassOf, type: '@id' },
  equivalentClass: { id: 'http://www.w3.org/2002/07/owl#equivalentClass', type: '@id' },
  disjointWith: { id: 'http://www.w3.org/2002/07/owl#disjointWith', type: '@id' },
  domain: { id: RDFS.domain, type: '@id' },
  range: { id: RDFS.range, type: '@id' },
  subPropertyOf: { id: RDFS.subPropertyOf, type: '@id' },
};

const OWL_NS = 'http://www.w3.org/2002/07/owl#';
const RDF_NS = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS_NS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD_NS = 'http://www.w3.org/2001/XMLSchema#';
const SKOS_NS = 'http://www.w3.org/2004/02/skos/core#';
const OBO_NS = 'http://purl.obolibrary.org/obo/';
const DCTERMS_NS = 'http://purl.org/dc/terms/';
const DC_NS = 'http://purl.org/dc/elements/1.1/';

const OWL_IRIS = {
  Ontology: `${OWL_NS}Ontology`,
  Class: `${OWL_NS}Class`,
  Restriction: `${OWL_NS}Restriction`,
  ObjectProperty: `${OWL_NS}ObjectProperty`,
  DatatypeProperty: `${OWL_NS}DatatypeProperty`,
  AnnotationProperty: `${OWL_NS}AnnotationProperty`,
  NamedIndividual: `${OWL_NS}NamedIndividual`,
  AllDisjointClasses: `${OWL_NS}AllDisjointClasses`,
  AllDifferent: `${OWL_NS}AllDifferent`,
  TransitiveProperty: `${OWL_NS}TransitiveProperty`,
  SymmetricProperty: `${OWL_NS}SymmetricProperty`,
  AsymmetricProperty: `${OWL_NS}AsymmetricProperty`,
  ReflexiveProperty: `${OWL_NS}ReflexiveProperty`,
  IrreflexiveProperty: `${OWL_NS}IrreflexiveProperty`,
  FunctionalProperty: `${OWL_NS}FunctionalProperty`,
  InverseFunctionalProperty: `${OWL_NS}InverseFunctionalProperty`,
  versionIRI: `${OWL_NS}versionIRI`,
  versionInfo: `${OWL_NS}versionInfo`,
  imports: `${OWL_NS}imports`,
  deprecated: `${OWL_NS}deprecated`,
  equivalentClass: `${OWL_NS}equivalentClass`,
  disjointWith: `${OWL_NS}disjointWith`,
  members: `${OWL_NS}members`,
  intersectionOf: `${OWL_NS}intersectionOf`,
  unionOf: `${OWL_NS}unionOf`,
  complementOf: `${OWL_NS}complementOf`,
  oneOf: `${OWL_NS}oneOf`,
  onProperty: `${OWL_NS}onProperty`,
  someValuesFrom: `${OWL_NS}someValuesFrom`,
  allValuesFrom: `${OWL_NS}allValuesFrom`,
  hasValue: `${OWL_NS}hasValue`,
  hasSelf: `${OWL_NS}hasSelf`,
  minCardinality: `${OWL_NS}minCardinality`,
  minQualifiedCardinality: `${OWL_NS}minQualifiedCardinality`,
  maxCardinality: `${OWL_NS}maxCardinality`,
  maxQualifiedCardinality: `${OWL_NS}maxQualifiedCardinality`,
  cardinality: `${OWL_NS}cardinality`,
  qualifiedCardinality: `${OWL_NS}qualifiedCardinality`,
  onClass: `${OWL_NS}onClass`,
  onDataRange: `${OWL_NS}onDataRange`,
  onDatatype: `${OWL_NS}onDatatype`,
  withRestrictions: `${OWL_NS}withRestrictions`,
  inverseOf: `${OWL_NS}inverseOf`,
  propertyChainAxiom: `${OWL_NS}propertyChainAxiom`,
  equivalentProperty: `${OWL_NS}equivalentProperty`,
  propertyDisjointWith: `${OWL_NS}propertyDisjointWith`,
  disjointUnionOf: `${OWL_NS}disjointUnionOf`,
} as const;

const RDFS_CLASS = `${RDFS_NS}Class`;
const RDFS_DATATYPE = `${RDFS_NS}Datatype`;
const SKOS_PREF_LABEL = `${SKOS_NS}prefLabel`;

const PROPERTY_CHARACTERISTIC_TYPES = new Set<string>([
  OWL_IRIS.TransitiveProperty,
  OWL_IRIS.SymmetricProperty,
  OWL_IRIS.AsymmetricProperty,
  OWL_IRIS.ReflexiveProperty,
  OWL_IRIS.IrreflexiveProperty,
  OWL_IRIS.FunctionalProperty,
  OWL_IRIS.InverseFunctionalProperty,
]);

const META_TYPES = new Set<string>([
  OWL_IRIS.Ontology,
  OWL_IRIS.Class,
  RDFS_CLASS,
  RDFS_DATATYPE,
  OWL_IRIS.Restriction,
  OWL_IRIS.ObjectProperty,
  OWL_IRIS.DatatypeProperty,
  OWL_IRIS.AnnotationProperty,
  OWL_IRIS.NamedIndividual,
  OWL_IRIS.AllDisjointClasses,
  OWL_IRIS.AllDifferent,
  RDF.Property,
  ...PROPERTY_CHARACTERISTIC_TYPES,
]);

const KNOWN_ANNOTATION_PROPERTIES = new Set<string>([
  RDFS.label,
  RDFS.comment,
  RDFS.seeAlso,
  RDFS.isDefinedBy,
  SKOS_PREF_LABEL,
  `${SKOS_NS}altLabel`,
  `${SKOS_NS}hiddenLabel`,
  `${SKOS_NS}definition`,
  `${SKOS_NS}scopeNote`,
  `${SKOS_NS}note`,
  `${SKOS_NS}example`,
  `${SKOS_NS}editorialNote`,
  `${OBO_NS}IAO_0000111`,
  `${OBO_NS}IAO_0000112`,
  `${OBO_NS}IAO_0000114`,
  `${OBO_NS}IAO_0000115`,
  `${OBO_NS}IAO_0000116`,
  `${OBO_NS}IAO_0000118`,
  `${OBO_NS}IAO_0000119`,
  `${DCTERMS_NS}title`,
  `${DCTERMS_NS}description`,
  `${DCTERMS_NS}creator`,
  `${DCTERMS_NS}license`,
  `${DCTERMS_NS}source`,
  `${DCTERMS_NS}created`,
  `${DCTERMS_NS}modified`,
  `${DC_NS}title`,
  `${DC_NS}description`,
  `${DC_NS}creator`,
  OWL_IRIS.versionInfo,
  OWL_IRIS.deprecated,
]);

const FACET_IRI_MAP: Record<string, DatatypeFacetKind> = {
  [`${XSD_NS}minInclusive`]: 'minInclusive',
  [`${XSD_NS}maxInclusive`]: 'maxInclusive',
  [`${XSD_NS}minExclusive`]: 'minExclusive',
  [`${XSD_NS}maxExclusive`]: 'maxExclusive',
};

const STRUCTURAL_PREDICATES = new Set<string>([
  RDF.type,
  RDFS.subClassOf,
  OWL_IRIS.equivalentClass,
  OWL_IRIS.disjointWith,
  OWL_IRIS.disjointUnionOf,
  OWL_IRIS.members,
  OWL_IRIS.intersectionOf,
  OWL_IRIS.unionOf,
  OWL_IRIS.complementOf,
  OWL_IRIS.oneOf,
  OWL_IRIS.onProperty,
  OWL_IRIS.someValuesFrom,
  OWL_IRIS.allValuesFrom,
  OWL_IRIS.hasValue,
  OWL_IRIS.hasSelf,
  OWL_IRIS.minCardinality,
  OWL_IRIS.minQualifiedCardinality,
  OWL_IRIS.maxCardinality,
  OWL_IRIS.maxQualifiedCardinality,
  OWL_IRIS.cardinality,
  OWL_IRIS.qualifiedCardinality,
  OWL_IRIS.onClass,
  OWL_IRIS.onDataRange,
  OWL_IRIS.onDatatype,
  OWL_IRIS.withRestrictions,
  RDFS.subPropertyOf,
  RDFS.domain,
  RDFS.range,
  OWL_IRIS.inverseOf,
  OWL_IRIS.propertyChainAxiom,
  OWL_IRIS.equivalentProperty,
  OWL_IRIS.propertyDisjointWith,
  OWL_IRIS.versionIRI,
  OWL_IRIS.imports,
]);

const CLASS_EXPRESSION_PREDICATES = new Set<string>([
  OWL_IRIS.intersectionOf,
  OWL_IRIS.unionOf,
  OWL_IRIS.complementOf,
  OWL_IRIS.oneOf,
  OWL_IRIS.onProperty,
  OWL_IRIS.someValuesFrom,
  OWL_IRIS.allValuesFrom,
  OWL_IRIS.hasValue,
  OWL_IRIS.hasSelf,
  OWL_IRIS.minCardinality,
  OWL_IRIS.minQualifiedCardinality,
  OWL_IRIS.maxCardinality,
  OWL_IRIS.maxQualifiedCardinality,
  OWL_IRIS.cardinality,
  OWL_IRIS.qualifiedCardinality,
  OWL_IRIS.onClass,
  OWL_IRIS.onDataRange,
  OWL_IRIS.onDatatype,
  OWL_IRIS.withRestrictions,
]);

function isPlainObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toArray(value: JsonValue | undefined): JsonValue[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function isBlankNodeId(id: string): boolean {
  return id.startsWith('_:');
}

function isAbsoluteIri(value: string): boolean {
  return (
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('urn:') ||
    value.startsWith('mailto:') ||
    value.startsWith('file:')
  );
}

function isNamespaceUri(value: string): boolean {
  return (
    isAbsoluteIri(value) &&
    (value.endsWith('#') || value.endsWith('/') || value.endsWith(':'))
  );
}

function isDatatypeIri(iri: string): boolean {
  return (
    iri.startsWith(XSD_NS) ||
    iri === RDFS.Literal ||
    iri === RDF.PlainLiteral ||
    iri === RDF.langString ||
    iri === `${RDF_NS}HTML` ||
    iri === `${RDF_NS}XMLLiteral`
  );
}

function resolveRelativeIri(ref: string, base: string): string {
  if (!ref) return base;
  if (ref.startsWith('#')) {
    const hashIdx = base.indexOf('#');
    const baseWithoutHash = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
    return `${baseWithoutHash}${ref}`;
  }
  if (base.endsWith('#') || base.endsWith('/')) {
    return `${base}${ref}`;
  }
  try {
    return new URL(ref, base).toString();
  } catch {
    return `${base}${ref}`;
  }
}

export function parseJsonLd(
  content: string,
  defaultBase = 'http://example.org/ontology#'
): Ontology {
  let root: JsonValue;
  try {
    root = JSON.parse(content) as JsonValue;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON-LD syntax: ${msg}`);
  }

  if (root === null || typeof root !== 'object') {
    throw new Error('Invalid JSON-LD syntax: root value must be a JSON object or array.');
  }

  const MAX_DEPTH = 256;
  const ontology = new Ontology(defaultBase);
  const prefixes: Record<string, string> = Object.assign(Object.create(null), COMMON_PREFIXES);
  const termDefs: Record<string, TermDef> = Object.assign(Object.create(null), STANDARD_TERM_ALIASES);
  let base = defaultBase;
  let vocab: string | undefined;

  for (const [pfx, uri] of Object.entries(COMMON_PREFIXES)) {
    ontology.setPrefix(pfx, uri);
  }

  const applyContext = (ctx: JsonValue | undefined): void => {
    if (!ctx) return;
    const entries = Array.isArray(ctx) ? ctx : [ctx];
    for (const entry of entries) {
      if (!isPlainObject(entry)) continue;

      if (typeof entry['@base'] === 'string') {
        base = entry['@base'];
      }
      if (typeof entry['@vocab'] === 'string') {
        vocab = entry['@vocab'];
      }

      for (const [key, val] of Object.entries(entry)) {
        if (key.startsWith('@')) continue;

        if (typeof val === 'string') {
          if (isNamespaceUri(val)) {
            prefixes[key] = val;
            ontology.setPrefix(key, val);
          } else {
            termDefs[key] = { id: val };
          }
        } else if (isPlainObject(val)) {
          const rawId = typeof val['@id'] === 'string' ? val['@id'] : key;
          const def: TermDef = { id: rawId };
          if (typeof val['@type'] === 'string') {
            def.type = val['@type'];
          }
          if (val['@language'] === null || typeof val['@language'] === 'string') {
            def.language = val['@language'];
          }
          termDefs[key] = def;
        }
      }
    }
  };

  const expandTerm = (
    raw: string,
    allowVocab = true,
    seen: Set<string> = new Set()
  ): string => {
    if (!raw || raw.startsWith('@') || isBlankNodeId(raw) || isAbsoluteIri(raw)) {
      return raw;
    }

    if (!seen.has(raw) && Object.prototype.hasOwnProperty.call(termDefs, raw) && termDefs[raw]) {
      seen.add(raw);
      return expandTerm(termDefs[raw].id, allowVocab, seen);
    }

    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0) {
      const pfx = raw.slice(0, colonIdx);
      const local = raw.slice(colonIdx + 1);
      if (pfx === '_') {
        return raw;
      }
      if (!local.startsWith('//') && Object.prototype.hasOwnProperty.call(prefixes, pfx)) {
        return `${prefixes[pfx]}${local}`;
      }
      // Treat unknown schemes like urn: or custom schemes with care
      return raw;
    }

    if (allowVocab && vocab) {
      return `${vocab}${raw}`;
    }
    return resolveRelativeIri(raw, base);
  };

  const expandPredicate = (raw: string): string => {
    if (raw.startsWith('@')) return raw;
    return expandTerm(raw, true);
  };

  const expandIriValue = (raw: string): string => {
    return expandTerm(raw, true);
  };

  // Normalize top-level input into node array
  let rawNodes: JsonObject[] = [];
  if (Array.isArray(root)) {
    rawNodes = root.filter(isPlainObject);
  } else if (isPlainObject(root)) {
    if (root['@context'] !== undefined) {
      applyContext(root['@context']);
    }
    if (Array.isArray(root['@graph'])) {
      rawNodes = root['@graph'].filter(isPlainObject);
    } else if (isPlainObject(root['@graph'])) {
      rawNodes = [root['@graph']];
    } else {
      rawNodes = [root];
    }
  }

  // Apply any inline @context inside top-level nodes before indexing
  for (const node of rawNodes) {
    if (node['@context'] !== undefined) {
      applyContext(node['@context']);
    }
  }

  // Helper to merge properties into an indexed node map
  const nodeIndex = new Map<string, JsonObject>();
  let anonCounter = 0;

  const mergeNodeIntoIndex = (id: string, source: JsonObject): void => {
    const existing = nodeIndex.get(id);
    if (!existing) {
      const copy: JsonObject = Object.create(null);
      for (const [k, v] of Object.entries(source)) {
        copy[k] = Array.isArray(v) ? [...v] : v;
      }
      nodeIndex.set(id, copy);
      return;
    }
    for (const [key, val] of Object.entries(source)) {
      if (key === '@id' || key === '@context') continue;
      const prev = existing[key];
      if (prev === undefined) {
        existing[key] = Array.isArray(val) ? [...val] : val;
      } else if (Array.isArray(prev)) {
        if (Array.isArray(val)) {
          prev.push(...val);
        } else if (val !== null) {
          prev.push(val);
        }
      } else {
        const merged: JsonValue[] = prev === null ? [] : [prev];
        if (Array.isArray(val)) {
          merged.push(...val);
        } else if (val !== null) {
          merged.push(val);
        }
        existing[key] = merged;
      }
    }
  };

  const collectIndexedNodes = (value: JsonValue, isTopLevel = false, depth = 0): void => {
    if (depth > MAX_DEPTH) {
      throw new Error(`Invalid JSON-LD: maximum nesting depth (${MAX_DEPTH}) exceeded.`);
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        collectIndexedNodes(item, false, depth + 1);
      }
      return;
    }
    if (!isPlainObject(value)) return;
    if (value['@value'] !== undefined) return;

    const rawId = typeof value['@id'] === 'string' ? value['@id'] : undefined;
    if (rawId) {
      const expandedId = expandIriValue(rawId);
      const hasBody = Object.keys(value).some((k) => k !== '@id' && k !== '@context');
      if (isTopLevel || (isBlankNodeId(expandedId) && hasBody)) {
        mergeNodeIntoIndex(expandedId, value);
      }
    } else if (isTopLevel) {
      const syntheticId = `_:__top_${anonCounter++}`;
      mergeNodeIntoIndex(syntheticId, value);
    }

    for (const [key, val] of Object.entries(value)) {
      if (key === '@id' || key === '@context' || key === '@type') continue;
      collectIndexedNodes(val, false, depth + 1);
    }
  };

  for (const node of rawNodes) {
    collectIndexedNodes(node, true);
  }

  // Helpers to read expanded properties from a JsonObject
  const getExpandedProps = (node: JsonObject): Map<string, Array<{ rawKey: string; value: JsonValue }>> => {
    const map = new Map<string, Array<{ rawKey: string; value: JsonValue }>>();
    for (const [key, val] of Object.entries(node)) {
      if (key === '@id' || key === '@context' || key === '@type' || key === '@graph') {
        continue;
      }
      const pred = expandPredicate(key);
      const list = map.get(pred) || [];
      for (const item of toArray(val)) {
        list.push({ rawKey: key, value: item });
      }
      map.set(pred, list);
    }
    return map;
  };

  const getNodeTypes = (node: JsonObject): string[] => {
    const types: string[] = [];
    const seen = new Set<string>();
    const addType = (raw: JsonValue): void => {
      if (typeof raw === 'string') {
        const exp = expandIriValue(raw);
        if (!seen.has(exp)) {
          seen.add(exp);
          types.push(exp);
        }
      } else if (isPlainObject(raw) && typeof raw['@id'] === 'string') {
        const exp = expandIriValue(raw['@id']);
        if (!seen.has(exp)) {
          seen.add(exp);
          types.push(exp);
        }
      }
    };

    for (const t of toArray(node['@type'])) {
      addType(t);
    }
    for (const [key, val] of Object.entries(node)) {
      if (key.startsWith('@')) continue;
      if (expandPredicate(key) === RDF.type) {
        for (const t of toArray(val)) {
          addType(t);
        }
      }
    }
    return types;
  };

  const resolveIndexedNode = (nodeOrId: JsonValue): { id?: string; node?: JsonObject } => {
    if (typeof nodeOrId === 'string') {
      const id = expandIriValue(nodeOrId);
      const indexed = nodeIndex.get(id);
      return indexed ? { id, node: indexed } : { id };
    }
    if (isPlainObject(nodeOrId)) {
      const rawId = typeof nodeOrId['@id'] === 'string' ? nodeOrId['@id'] : undefined;
      if (rawId) {
        const id = expandIriValue(rawId);
        const indexed = nodeIndex.get(id);
        if (indexed && isBlankNodeId(id)) {
          return { id, node: { ...indexed, ...nodeOrId } };
        }
        if (indexed) {
          const hasInlineBody = Object.keys(nodeOrId).some((k) => k !== '@id');
          return { id, node: hasInlineBody ? { ...indexed, ...nodeOrId } : indexed };
        }
        return { id, node: nodeOrId };
      }
      return { node: nodeOrId };
    }
    return {};
  };

  const extractListItems = (entries: Array<{ rawKey: string; value: JsonValue }>): JsonValue[] => {
    const items: JsonValue[] = [];
    for (const { value } of entries) {
      if (isPlainObject(value) && value['@list'] !== undefined) {
        for (const listItem of toArray(value['@list'])) {
          items.push(listItem);
        }
      } else if (Array.isArray(value)) {
        for (const arrItem of value) {
          items.push(arrItem);
        }
      } else if (typeof value === 'string' && isBlankNodeId(value)) {
        // Follow rdf:first / rdf:rest chain if present
        items.push(...followRdfList(value));
      } else if (isPlainObject(value) && typeof value['@id'] === 'string' && isBlankNodeId(value['@id'])) {
        const expanded = expandIriValue(value['@id']);
        const listFromChain = followRdfList(expanded);
        if (listFromChain.length > 0) {
          items.push(...listFromChain);
        } else {
          items.push(value);
        }
      } else {
        items.push(value);
      }
    }
    return items;
  };

  const followRdfList = (startId: string): JsonValue[] => {
    const result: JsonValue[] = [];
    const seen = new Set<string>();
    const rdfFirst = `${RDF_NS}first`;
    const rdfRest = `${RDF_NS}rest`;
    const rdfNil = `${RDF_NS}nil`;
    let current: string | undefined = startId;

    while (current && current !== rdfNil && !seen.has(current)) {
      seen.add(current);
      const node = nodeIndex.get(current);
      if (!node) break;
      const props = getExpandedProps(node);
      const firstVals = props.get(rdfFirst);
      if (!firstVals || firstVals.length === 0) break;
      result.push(firstVals[0].value);
      const restVals = props.get(rdfRest);
      if (!restVals || restVals.length === 0) break;
      const next = restVals[0].value;
      if (typeof next === 'string') {
        current = expandIriValue(next);
      } else if (isPlainObject(next) && typeof next['@id'] === 'string') {
        current = expandIriValue(next['@id']);
      } else {
        break;
      }
    }
    return result;
  };

  const parseLiteralValue = (val: JsonValue, rawKey?: string): Literal | null => {
    const termDef = rawKey ? termDefs[rawKey] : undefined;
    if (isPlainObject(val)) {
      if (val['@value'] === undefined) return null;
      const rawV = val['@value'];
      const lit: Literal = {
        value: String(rawV),
      };
      if (typeof val['@language'] === 'string') {
        lit.language = val['@language'];
      } else if (typeof val['@type'] === 'string') {
        lit.datatype = expandIriValue(val['@type']);
      } else if (typeof rawV === 'boolean') {
        lit.datatype = XSD.boolean;
      } else if (typeof rawV === 'number') {
        lit.datatype = Number.isInteger(rawV) ? XSD.integer : XSD.decimal;
      }
      return lit;
    }
    if (typeof val === 'string') {
      const lit: Literal = { value: val };
      if (termDef?.language) {
        lit.language = termDef.language;
      } else if (termDef?.type && termDef.type !== '@id' && termDef.type !== '@vocab') {
        lit.datatype = expandIriValue(termDef.type);
      }
      return lit;
    }
    if (typeof val === 'boolean') {
      return { value: String(val), datatype: XSD.boolean };
    }
    if (typeof val === 'number') {
      return {
        value: String(val),
        datatype: Number.isInteger(val) ? XSD.integer : XSD.decimal,
      };
    }
    return null;
  };

  const parseAnnotationValue = (val: JsonValue, rawKey?: string): string | Literal | null => {
    if (isPlainObject(val)) {
      if (val['@value'] !== undefined) {
        const lit = parseLiteralValue(val, rawKey);
        if (!lit) return null;
        if (!lit.language && !lit.datatype) return lit.value;
        return lit;
      }
      if (typeof val['@id'] === 'string') {
        return expandIriValue(val['@id']);
      }
      return null;
    }
    if (typeof val === 'string') {
      const termDef = rawKey ? termDefs[rawKey] : undefined;
      if (termDef?.type === '@id' || termDef?.type === '@vocab') {
        return expandIriValue(val);
      }
      if (termDef?.language) {
        return { value: val, language: termDef.language };
      }
      if (termDef?.type) {
        return { value: val, datatype: expandIriValue(termDef.type) };
      }
      return val;
    }
    if (typeof val === 'boolean') {
      return { value: String(val), datatype: XSD.boolean };
    }
    if (typeof val === 'number') {
      return {
        value: String(val),
        datatype: Number.isInteger(val) ? XSD.integer : XSD.decimal,
      };
    }
    return null;
  };

  const extractIriFromValue = (val: JsonValue): string | undefined => {
    if (typeof val === 'string') return expandIriValue(val);
    if (isPlainObject(val) && typeof val['@id'] === 'string') {
      return expandIriValue(val['@id']);
    }
    return undefined;
  };

  const parseCardinalityNumber = (val: JsonValue): number | undefined => {
    if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.trunc(val));
    if (typeof val === 'string') {
      const n = Number(val);
      if (Number.isFinite(n)) return Math.max(0, Math.trunc(n));
    }
    if (isPlainObject(val) && val['@value'] !== undefined) {
      const n = Number(val['@value']);
      if (Number.isFinite(n)) return Math.max(0, Math.trunc(n));
    }
    return undefined;
  };

  // Pass 1: Discover declarations & classify top-level nodes so property kinds are known
  const declaredClasses = new Set<string>();
  const declaredObjectProps = new Set<string>();
  const declaredDataProps = new Set<string>();
  const declaredAnnotationProps = new Set<string>();
  const declaredIndividuals = new Set<string>();
  const ontologyNodes: JsonObject[] = [];
  const allDisjointNodes: JsonObject[] = [];

  for (const [id, node] of nodeIndex.entries()) {
    if (isBlankNodeId(id)) {
      const types = getNodeTypes(node);
      if (types.includes(OWL_IRIS.AllDisjointClasses)) {
        allDisjointNodes.push(node);
      }
      continue;
    }

    const types = getNodeTypes(node);
    const props = getExpandedProps(node);

    if (types.includes(OWL_IRIS.Ontology)) {
      ontologyNodes.push(node);
      ontology.iri = id;
      continue;
    }
    if (types.includes(OWL_IRIS.AllDisjointClasses)) {
      allDisjointNodes.push(node);
      continue;
    }
    if (types.includes(OWL_IRIS.AllDifferent)) {
      continue;
    }

    if (types.includes(OWL_IRIS.Class) || types.includes(RDFS_CLASS)) {
      declaredClasses.add(id);
    }
    if (types.includes(OWL_IRIS.ObjectProperty)) {
      declaredObjectProps.add(id);
    }
    if (types.includes(OWL_IRIS.DatatypeProperty)) {
      declaredDataProps.add(id);
    }
    if (types.includes(OWL_IRIS.AnnotationProperty)) {
      declaredAnnotationProps.add(id);
    }
    if (types.includes(OWL_IRIS.NamedIndividual)) {
      declaredIndividuals.add(id);
    }

    // Infer ObjectProperty when only characteristic types are listed
    const hasCharacteristic = types.some(
      (t) => PROPERTY_CHARACTERISTIC_TYPES.has(t) && t !== OWL_IRIS.FunctionalProperty
    );
    if (hasCharacteristic && !declaredDataProps.has(id)) {
      declaredObjectProps.add(id);
    }
    if (
      types.includes(OWL_IRIS.FunctionalProperty) &&
      !declaredDataProps.has(id) &&
      !declaredObjectProps.has(id)
    ) {
      declaredObjectProps.add(id);
    }

    // Infer Class if class-only axioms are present without explicit @type
    if (
      !declaredClasses.has(id) &&
      !declaredObjectProps.has(id) &&
      !declaredDataProps.has(id) &&
      !declaredAnnotationProps.has(id) &&
      (props.has(RDFS.subClassOf) ||
        props.has(OWL_IRIS.equivalentClass) ||
        props.has(OWL_IRIS.disjointWith))
    ) {
      declaredClasses.add(id);
    }

    // Infer NamedIndividual if typed by a domain class
    const domainTypes = types.filter((t) => !META_TYPES.has(t));
    if (
      domainTypes.length > 0 &&
      !declaredClasses.has(id) &&
      !declaredObjectProps.has(id) &&
      !declaredDataProps.has(id) &&
      !declaredAnnotationProps.has(id)
    ) {
      declaredIndividuals.add(id);
    }
  }

  // Also infer annotation properties from known set
  const isAnnotationProp = (propIri: string): boolean => {
    return declaredAnnotationProps.has(propIri) || KNOWN_ANNOTATION_PROPERTIES.has(propIri);
  };

  // Helper to collect preferred label and all label annotation assertions
  const collectLabels = (props: Map<string, Array<{ rawKey: string; value: JsonValue }>>) => {
    const labelEntries: Array<{ property: string; value: string | Literal }> = [];
    for (const prop of [RDFS.label, SKOS_PREF_LABEL]) {
      const entries = props.get(prop);
      if (!entries) continue;
      for (const e of entries) {
        const parsed = parseAnnotationValue(e.value, e.rawKey);
        if (parsed !== null) {
          labelEntries.push({ property: prop, value: parsed });
        }
      }
    }
    const textOf = (v: string | Literal): string => (typeof v === 'string' ? v : v.value);
    const langOf = (v: string | Literal): string | undefined =>
      typeof v === 'string' ? undefined : v.language;

    // Rank preferred label: rdfs:label untagged > rdfs:label en > rdfs:label other > skos:prefLabel untagged > skos:prefLabel en > skos:prefLabel other
    const rank = (entry: { property: string; value: string | Literal }): number => {
      const isRdfs = entry.property === RDFS.label ? 0 : 10;
      const lang = langOf(entry.value)?.toLowerCase();
      const langRank = !lang ? 0 : lang === 'en' || lang.startsWith('en-') ? 1 : 2;
      return isRdfs + langRank;
    };

    const sorted = [...labelEntries].sort((a, b) => rank(a) - rank(b));
    const preferred = sorted.length > 0 ? textOf(sorted[0].value) : undefined;
    // Place preferred rdfs:label last when adding AnnotationAssertion axioms so Ontology preserves it as entity.label
    const orderedForAxioms = [...sorted].reverse();
    return { preferred, orderedForAxioms };
  };

  // Pass 2: Register Ontology header
  for (const ontNode of ontologyNodes) {
    const props = getExpandedProps(ontNode);

    const versionVals = props.get(OWL_IRIS.versionIRI);
    if (versionVals && versionVals.length > 0) {
      const vIri = extractIriFromValue(versionVals[0].value);
      if (vIri) ontology.versionIri = vIri;
    }

    const importVals = props.get(OWL_IRIS.imports);
    if (importVals) {
      for (const imp of importVals) {
        const impIri = extractIriFromValue(imp.value);
        if (impIri) ontology.addImport(impIri);
      }
    }

    for (const [pred, entries] of props.entries()) {
      if (pred === OWL_IRIS.versionIRI || pred === OWL_IRIS.imports || pred === RDF.type) {
        continue;
      }
      for (const entry of entries) {
        const parsed = parseAnnotationValue(entry.value, entry.rawKey);
        if (parsed !== null) {
          const ann: Annotation = { property: pred, value: parsed };
          ontology.addAnnotation(ann);
        }
      }
    }
  }

  // Pass 3: Register all declared entities
  for (const iri of declaredClasses) {
    const node = nodeIndex.get(iri);
    const label = node ? collectLabels(getExpandedProps(node)).preferred : undefined;
    ontology.addClass(iri, label);
  }
  for (const iri of declaredObjectProps) {
    const node = nodeIndex.get(iri);
    const label = node ? collectLabels(getExpandedProps(node)).preferred : undefined;
    ontology.addObjectProperty(iri, label);
  }
  for (const iri of declaredDataProps) {
    const node = nodeIndex.get(iri);
    const label = node ? collectLabels(getExpandedProps(node)).preferred : undefined;
    ontology.addDataProperty(iri, label);
  }
  for (const iri of declaredAnnotationProps) {
    const node = nodeIndex.get(iri);
    const label = node ? collectLabels(getExpandedProps(node)).preferred : undefined;
    ontology.addAnnotationProperty(iri, label);
  }
  for (const iri of declaredIndividuals) {
    const node = nodeIndex.get(iri);
    const label = node ? collectLabels(getExpandedProps(node)).preferred : undefined;
    ontology.addNamedIndividual(iri, label);
  }

  // Recursive OWL 2 Datatype restriction facet parser
  const parseDataRange = (
    value: JsonValue,
    visited: Set<string>
  ): { filler?: string; facets?: DatatypeFacet[] } => {
    const { id, node } = resolveIndexedNode(value);
    if (id && !node) {
      return { filler: id };
    }
    if (id && isBlankNodeId(id) && visited.has(id)) {
      return {};
    }
    if (!node) return {};

    const nextVisited = new Set(visited);
    if (id && isBlankNodeId(id)) nextVisited.add(id);

    const props = getExpandedProps(node);
    const onDatatypeVals = props.get(OWL_IRIS.onDatatype);
    const withRestrictionsVals = props.get(OWL_IRIS.withRestrictions);
    if (onDatatypeVals && onDatatypeVals.length > 0) {
      const filler = extractIriFromValue(onDatatypeVals[0].value);
      const facets: DatatypeFacet[] = [];
      if (withRestrictionsVals) {
        const listItems = extractListItems(withRestrictionsVals);
        for (const item of listItems) {
          const resolved = resolveIndexedNode(item);
          if (!resolved.node) continue;
          const rProps = getExpandedProps(resolved.node);
          for (const [fIri, fVals] of rProps.entries()) {
            const kind = FACET_IRI_MAP[fIri];
            if (!kind || fVals.length === 0) continue;
            const lit = parseLiteralValue(fVals[0].value, fVals[0].rawKey);
            if (lit) {
              facets.push({ facet: kind, value: lit });
            }
          }
        }
      }
      return { filler, facets: facets.length > 0 ? facets : undefined };
    }

    if (id && !isBlankNodeId(id)) {
      return { filler: id };
    }
    return {};
  };

  // Recursive OWL 2 ClassExpression parser
  const parseClassExpression = (
    value: JsonValue,
    visited: Set<string> = new Set()
  ): ClassExpression | null => {
    const { id, node } = resolveIndexedNode(value);

    if (id && isBlankNodeId(id)) {
      if (visited.has(id)) return null;
    }

    if (!node) {
      if (id && !isBlankNodeId(id)) {
        return { type: 'Class', iri: id };
      }
      return null;
    }

    const props = getExpandedProps(node);
    const types = getNodeTypes(node);

    const hasExprProp = Array.from(props.keys()).some((k) => CLASS_EXPRESSION_PREDICATES.has(k));
    const isRestriction = types.includes(OWL_IRIS.Restriction) || props.has(OWL_IRIS.onProperty);

    if (!hasExprProp && !isRestriction) {
      if (id && !isBlankNodeId(id)) {
        return { type: 'Class', iri: id };
      }
      return null;
    }

    const nextVisited = new Set(visited);
    if (id && isBlankNodeId(id)) {
      nextVisited.add(id);
    }

    // Boolean expressions
    const interVals = props.get(OWL_IRIS.intersectionOf);
    if (interVals && interVals.length > 0) {
      const items = extractListItems(interVals);
      const operands = items
        .map((it) => parseClassExpression(it, nextVisited))
        .filter((e): e is ClassExpression => e !== null);
      if (operands.length > 0) {
        return { type: 'ObjectIntersectionOf', operands };
      }
      return null;
    }

    const unionVals = props.get(OWL_IRIS.unionOf);
    if (unionVals && unionVals.length > 0) {
      const items = extractListItems(unionVals);
      const operands = items
        .map((it) => parseClassExpression(it, nextVisited))
        .filter((e): e is ClassExpression => e !== null);
      if (operands.length > 0) {
        return { type: 'ObjectUnionOf', operands };
      }
      return null;
    }

    const compVals = props.get(OWL_IRIS.complementOf);
    if (compVals && compVals.length > 0) {
      const operand = parseClassExpression(compVals[0].value, nextVisited);
      if (operand) {
        return { type: 'ObjectComplementOf', operand };
      }
      return null;
    }

    const oneOfVals = props.get(OWL_IRIS.oneOf);
    if (oneOfVals && oneOfVals.length > 0) {
      const items = extractListItems(oneOfVals);
      const individuals = items
        .map((it) => extractIriFromValue(it))
        .filter((s): s is string => Boolean(s));
      if (individuals.length > 0) {
        return { type: 'ObjectOneOf', individuals };
      }
      return null;
    }

    // OWL Restriction
    if (isRestriction) {
      const onPropVals = props.get(OWL_IRIS.onProperty);
      if (!onPropVals || onPropVals.length === 0) return null;
      const property = extractIriFromValue(onPropVals[0].value);
      if (!property) return null;

      const isKnownDataProp = declaredDataProps.has(property);

      const isDataTarget = (val: JsonValue): boolean => {
        if (isKnownDataProp) return true;
        const resolved = resolveIndexedNode(val);
        if (resolved.id && isDatatypeIri(resolved.id)) return true;
        if (resolved.node) {
          const rProps = getExpandedProps(resolved.node);
          if (rProps.has(OWL_IRIS.onDatatype) || rProps.has(OWL_IRIS.withRestrictions)) {
            return true;
          }
        }
        return false;
      };

      const someVals = props.get(OWL_IRIS.someValuesFrom);
      if (someVals && someVals.length > 0) {
        const target = someVals[0].value;
        if (isDataTarget(target)) {
          const dr = parseDataRange(target, nextVisited);
          return {
            type: 'DataSomeValuesFrom',
            property,
            ...(dr.filler ? { filler: dr.filler } : {}),
            ...(dr.facets ? { facets: dr.facets } : {}),
          };
        }
        const filler = parseClassExpression(target, nextVisited) || { type: 'Class', iri: OWL.Thing };
        return {
          type: 'ObjectSomeValuesFrom',
          property,
          filler,
        };
      }

      const allVals = props.get(OWL_IRIS.allValuesFrom);
      if (allVals && allVals.length > 0) {
        const target = allVals[0].value;
        if (isDataTarget(target)) {
          const dr = parseDataRange(target, nextVisited);
          return {
            type: 'DataAllValuesFrom',
            property,
            ...(dr.filler ? { filler: dr.filler } : {}),
            ...(dr.facets ? { facets: dr.facets } : {}),
          };
        }
        const filler = parseClassExpression(target, nextVisited) || { type: 'Class', iri: OWL.Thing };
        return {
          type: 'ObjectAllValuesFrom',
          property,
          filler,
        };
      }

      const hasVal = props.get(OWL_IRIS.hasValue);
      if (hasVal && hasVal.length > 0) {
        const { value: hv, rawKey } = hasVal[0];
        if (isPlainObject(hv) && typeof hv['@id'] === 'string') {
          return {
            type: 'ObjectHasValue',
            property,
            value: expandIriValue(hv['@id']),
          };
        }
        if (isPlainObject(hv) && hv['@value'] !== undefined) {
          const lit = parseLiteralValue(hv, rawKey);
          if (lit) {
            return { type: 'DataHasValue', property, value: lit };
          }
        }
        if (typeof hv === 'boolean' || typeof hv === 'number') {
          const lit = parseLiteralValue(hv, rawKey);
          if (lit) {
            return { type: 'DataHasValue', property, value: lit };
          }
        }
        if (typeof hv === 'string') {
          if (isKnownDataProp) {
            return { type: 'DataHasValue', property, value: { value: hv } };
          }
          const termDef = termDefs[rawKey];
          if (termDef?.type === '@id' || termDef?.type === '@vocab' || isAbsoluteIri(hv) || hv.includes(':')) {
            return {
              type: 'ObjectHasValue',
              property,
              value: expandIriValue(hv),
            };
          }
          return { type: 'DataHasValue', property, value: { value: hv } };
        }
      }

      const hasSelf = props.get(OWL_IRIS.hasSelf);
      if (hasSelf && hasSelf.length > 0) {
        const sv = hasSelf[0].value;
        const rawFlag = isPlainObject(sv) ? sv['@value'] : sv;
        if (rawFlag === true || rawFlag === 'true') {
          return { type: 'ObjectHasSelf', property };
        }
      }

      const onClassVals = props.get(OWL_IRIS.onClass);
      const onDataRangeVals = props.get(OWL_IRIS.onDataRange);
      const isDataCard = Boolean(onDataRangeVals && onDataRangeVals.length > 0) || isKnownDataProp;

      const buildCardinality = (
        kind: 'Min' | 'Max' | 'Exact',
        cardVal: JsonValue
      ): ClassExpression | null => {
        const cardinality = parseCardinalityNumber(cardVal);
        if (cardinality === undefined) return null;
        if (isDataCard) {
          const drIri =
            onDataRangeVals && onDataRangeVals.length > 0
              ? extractIriFromValue(onDataRangeVals[0].value)
              : undefined;
          return {
            type: `Data${kind}Cardinality`,
            property,
            cardinality,
            ...(drIri ? { filler: drIri } : {}),
          };
        }
        const filler =
          onClassVals && onClassVals.length > 0
            ? parseClassExpression(onClassVals[0].value, nextVisited) || undefined
            : undefined;
        return {
          type: `Object${kind}Cardinality`,
          property,
          cardinality,
          ...(filler ? { filler } : {}),
        };
      };

      const minCard =
        props.get(OWL_IRIS.minQualifiedCardinality) || props.get(OWL_IRIS.minCardinality);
      if (minCard && minCard.length > 0) {
        return buildCardinality('Min', minCard[0].value);
      }

      const maxCard =
        props.get(OWL_IRIS.maxQualifiedCardinality) || props.get(OWL_IRIS.maxCardinality);
      if (maxCard && maxCard.length > 0) {
        return buildCardinality('Max', maxCard[0].value);
      }

      const exactCard =
        props.get(OWL_IRIS.qualifiedCardinality) || props.get(OWL_IRIS.cardinality);
      if (exactCard && exactCard.length > 0) {
        return buildCardinality('Exact', exactCard[0].value);
      }
    }

    return null;
  };

  // Pass 4: Populate axioms and annotations for every named node
  for (const [id, node] of nodeIndex.entries()) {
    if (isBlankNodeId(id)) continue;

    const types = getNodeTypes(node);
    if (types.includes(OWL_IRIS.Ontology) || types.includes(OWL_IRIS.AllDisjointClasses) || types.includes(OWL_IRIS.AllDifferent)) {
      continue;
    }

    const props = getExpandedProps(node);

    // Emit label annotation assertions (with preferred rdfs:label ordered last so entity.label stays preferred)
    const { orderedForAxioms } = collectLabels(props);
    for (const lbl of orderedForAxioms) {
      ontology.addAxiom({
        type: 'AnnotationAssertion',
        property: lbl.property,
        subject: id,
        value: lbl.value,
      });
    }

    // Class axioms
    if (declaredClasses.has(id)) {
      const subClassVals = props.get(RDFS.subClassOf);
      if (subClassVals) {
        for (const entry of subClassVals) {
          const superExpr = parseClassExpression(entry.value);
          if (superExpr) {
            ontology.addAxiom({
              type: 'SubClassOf',
              subClass: { type: 'Class', iri: id },
              superClass: superExpr,
            });
          }
        }
      }

      const equivVals = props.get(OWL_IRIS.equivalentClass);
      if (equivVals) {
        for (const entry of equivVals) {
          const expr = parseClassExpression(entry.value);
          if (expr) {
            ontology.addAxiom({
              type: 'EquivalentClasses',
              classExpressions: [{ type: 'Class', iri: id }, expr],
            });
          }
        }
      }

      const disjVals = props.get(OWL_IRIS.disjointWith);
      if (disjVals) {
        for (const entry of disjVals) {
          const expr = parseClassExpression(entry.value);
          if (expr) {
            ontology.addAxiom({
              type: 'DisjointClasses',
              classExpressions: [{ type: 'Class', iri: id }, expr],
            });
          }
        }
      }
    }

    // Object property axioms
    if (declaredObjectProps.has(id)) {
      if (types.includes(OWL_IRIS.TransitiveProperty)) {
        ontology.addAxiom({ type: 'TransitiveObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.SymmetricProperty)) {
        ontology.addAxiom({ type: 'SymmetricObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.AsymmetricProperty)) {
        ontology.addAxiom({ type: 'AsymmetricObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.ReflexiveProperty)) {
        ontology.addAxiom({ type: 'ReflexiveObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.IrreflexiveProperty)) {
        ontology.addAxiom({ type: 'IrreflexiveObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.FunctionalProperty)) {
        ontology.addAxiom({ type: 'FunctionalObjectProperty', property: id });
      }
      if (types.includes(OWL_IRIS.InverseFunctionalProperty)) {
        ontology.addAxiom({ type: 'InverseFunctionalObjectProperty', property: id });
      }

      const subProps = props.get(RDFS.subPropertyOf);
      if (subProps) {
        for (const entry of subProps) {
          const sup = extractIriFromValue(entry.value);
          if (sup) {
            ontology.addAxiom({ type: 'SubObjectPropertyOf', subProperty: id, superProperty: sup });
          }
        }
      }

      const domains = props.get(RDFS.domain);
      if (domains) {
        for (const entry of domains) {
          const domExpr = parseClassExpression(entry.value);
          if (domExpr) {
            ontology.addAxiom({ type: 'ObjectPropertyDomain', property: id, domain: domExpr });
          }
        }
      }

      const ranges = props.get(RDFS.range);
      if (ranges) {
        for (const entry of ranges) {
          const rngExpr = parseClassExpression(entry.value);
          if (rngExpr) {
            ontology.addAxiom({ type: 'ObjectPropertyRange', property: id, range: rngExpr });
          }
        }
      }

      const inverses = props.get(OWL_IRIS.inverseOf);
      if (inverses) {
        for (const entry of inverses) {
          const inv = extractIriFromValue(entry.value);
          if (inv) {
            ontology.addAxiom({
              type: 'InverseObjectProperties',
              property1: id,
              property2: inv,
            });
          }
        }
      }

      const chains = props.get(OWL_IRIS.propertyChainAxiom);
      if (chains) {
        for (const entry of chains) {
          const chainItems = extractListItems([entry]);
          const chainIris = chainItems
            .map((it) => extractIriFromValue(it))
            .filter((s): s is string => Boolean(s));
          if (chainIris.length > 0) {
            ontology.addAxiom({
              type: 'SubPropertyChainOf',
              chain: chainIris,
              superProperty: id,
            });
          }
        }
      }
    }

    // Data property axioms
    if (declaredDataProps.has(id)) {
      if (types.includes(OWL_IRIS.FunctionalProperty) && !declaredObjectProps.has(id)) {
        ontology.addAxiom({ type: 'FunctionalDataProperty', property: id });
      }

      const subProps = props.get(RDFS.subPropertyOf);
      if (subProps) {
        for (const entry of subProps) {
          const sup = extractIriFromValue(entry.value);
          if (sup) {
            ontology.addAxiom({ type: 'SubDataPropertyOf', subProperty: id, superProperty: sup });
          }
        }
      }

      const domains = props.get(RDFS.domain);
      if (domains) {
        for (const entry of domains) {
          const domExpr = parseClassExpression(entry.value);
          if (domExpr) {
            ontology.addAxiom({ type: 'DataPropertyDomain', property: id, domain: domExpr });
          }
        }
      }

      const ranges = props.get(RDFS.range);
      if (ranges) {
        for (const entry of ranges) {
          const rngIri = extractIriFromValue(entry.value);
          if (rngIri) {
            ontology.addAxiom({ type: 'DataPropertyRange', property: id, range: rngIri });
          }
        }
      }
    }

    // Annotation property axioms
    if (declaredAnnotationProps.has(id) && !declaredObjectProps.has(id) && !declaredDataProps.has(id)) {
      const subProps = props.get(RDFS.subPropertyOf);
      if (subProps) {
        for (const entry of subProps) {
          const sup = extractIriFromValue(entry.value);
          if (sup) {
            ontology.addAxiom({
              type: 'SubAnnotationPropertyOf',
              subProperty: id,
              superProperty: sup,
            });
          }
        }
      }

      const domains = props.get(RDFS.domain);
      if (domains) {
        for (const entry of domains) {
          const domIri = extractIriFromValue(entry.value);
          if (domIri) {
            ontology.addAxiom({ type: 'AnnotationPropertyDomain', property: id, domain: domIri });
          }
        }
      }

      const ranges = props.get(RDFS.range);
      if (ranges) {
        for (const entry of ranges) {
          const rngIri = extractIriFromValue(entry.value);
          if (rngIri) {
            ontology.addAxiom({ type: 'AnnotationPropertyRange', property: id, range: rngIri });
          }
        }
      }
    }

    // Individual class assertions
    if (declaredIndividuals.has(id)) {
      for (const t of types) {
        if (META_TYPES.has(t)) continue;
        ontology.addAxiom({
          type: 'ClassAssertion',
          classExpression: { type: 'Class', iri: t },
          individual: id,
        });
      }
    }

    // Remaining predicates: ObjectPropertyAssertion, DataPropertyAssertion, AnnotationAssertion
    for (const [pred, entries] of props.entries()) {
      if (STRUCTURAL_PREDICATES.has(pred)) continue;
      if (pred === RDFS.label || pred === SKOS_PREF_LABEL) continue;

      for (const entry of entries) {
        const { value, rawKey } = entry;
        const termDef = termDefs[rawKey];

        if (isAnnotationProp(pred)) {
          const parsed = parseAnnotationValue(value, rawKey);
          if (parsed !== null) {
            ontology.addAxiom({
              type: 'AnnotationAssertion',
              property: pred,
              subject: id,
              value: parsed,
            });
          }
          continue;
        }

        const isIndividualSubject = declaredIndividuals.has(id);
        const isObjRef =
          (isPlainObject(value) && typeof value['@id'] === 'string') ||
          (typeof value === 'string' &&
            (termDef?.type === '@id' || termDef?.type === '@vocab'));

        if (declaredObjectProps.has(pred) || (isIndividualSubject && !declaredDataProps.has(pred) && isObjRef)) {
          const objIri = extractIriFromValue(value);
          if (objIri) {
            ontology.addAxiom({
              type: 'ObjectPropertyAssertion',
              property: pred,
              subject: id,
              object: objIri,
            });
          }
          continue;
        }

        if (declaredDataProps.has(pred) || (isIndividualSubject && (!isObjRef || (isPlainObject(value) && value['@value'] !== undefined)))) {
          const lit = parseLiteralValue(value, rawKey);
          if (lit) {
            ontology.addAxiom({
              type: 'DataPropertyAssertion',
              property: pred,
              subject: id,
              value: lit,
            });
            continue;
          }
        }

        // Fallback: AnnotationAssertion for non-structural annotations on entities
        const parsed = parseAnnotationValue(value, rawKey);
        if (parsed !== null) {
          ontology.addAxiom({
            type: 'AnnotationAssertion',
            property: pred,
            subject: id,
            value: parsed,
          });
        }
      }
    }
  }

  // Pass 5: owl:AllDisjointClasses axioms
  for (const node of allDisjointNodes) {
    const props = getExpandedProps(node);
    const memberVals = props.get(OWL_IRIS.members);
    if (!memberVals || memberVals.length === 0) continue;
    const listItems = extractListItems(memberVals);
    const classExpressions = listItems
      .map((it) => parseClassExpression(it))
      .filter((e): e is ClassExpression => e !== null);
    if (classExpressions.length >= 2) {
      ontology.addAxiom({
        type: 'DisjointClasses',
        classExpressions,
      });
    }
  }

  return ontology;
}
