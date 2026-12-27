/**
 * Zero-dependency, cross-platform W3C RDF/XML Parser for OWL 2 Ontologies.
 * Uses a deterministic recursive-descent XML DOM parser with full namespace,
 * xml:base, DOCTYPE internal entity, and OWL 2 class expression extraction.
 * Identical behavior across browser and Node.js runtimes (no DOMParser, no fs).
 */

import {
  Ontology,
  OWL,
  RDF,
  RDFS,
  XSD,
  type ClassExpression,
  type DatatypeFacet,
  type DatatypeFacetKind,
  type Literal,
  type OWLAxiom,
  type AnnotationAssertionAxiom,
  type SubClassOfAxiom,
  type EquivalentClassesAxiom,
  type DisjointClassesAxiom,
} from '@leurn/core';

// ---------------------------------------------------------------------------
// Standard Vocabulary IRIs
// ---------------------------------------------------------------------------

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const RDF_NS = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS_NS = 'http://www.w3.org/2000/01/rdf-schema#';
const OWL_NS = 'http://www.w3.org/2002/07/owl#';
const XSD_NS = 'http://www.w3.org/2001/XMLSchema#';
const SKOS_NS = 'http://www.w3.org/2004/02/skos/core#';
const PROV_NS = 'http://www.w3.org/ns/prov#';
const DC_NS = 'http://purl.org/dc/elements/1.1/';
const DCTERMS_NS = 'http://purl.org/dc/terms/';

const STANDARD_ANNOTATION_IRIS = new Set<string>([
  RDFS.label,
  RDFS.comment,
  RDFS.seeAlso,
  RDFS.isDefinedBy,
  OWL_NS + 'versionInfo',
  OWL_NS + 'deprecated',
  OWL_NS + 'priorVersion',
  OWL_NS + 'backwardCompatibleWith',
  OWL_NS + 'incompatibleWith',
  'http://purl.obolibrary.org/obo/IAO_0000115',
  'http://purl.obolibrary.org/obo/IAO_0000600',
  'http://purl.obolibrary.org/obo/IAO_0000601',
  'http://purl.obolibrary.org/obo/IAO_0000602',
  'http://purl.obolibrary.org/obo/IAO_0000111',
  'http://purl.obolibrary.org/obo/IAO_0000112',
  'http://purl.obolibrary.org/obo/IAO_0000114',
  'http://purl.obolibrary.org/obo/IAO_0000116',
  'http://purl.obolibrary.org/obo/IAO_0000117',
  'http://purl.obolibrary.org/obo/IAO_0000118',
  'http://purl.obolibrary.org/obo/IAO_0000119',
  'http://purl.obolibrary.org/obo/IAO_0000232',
  'http://purl.obolibrary.org/obo/IAO_0000233',
  'http://purl.obolibrary.org/obo/IAO_0000234',
  'http://purl.obolibrary.org/obo/IAO_0010000',
  SKOS_NS + 'definition',
  SKOS_NS + 'scopeNote',
  SKOS_NS + 'example',
  SKOS_NS + 'prefLabel',
  SKOS_NS + 'altLabel',
  SKOS_NS + 'hiddenLabel',
  SKOS_NS + 'notation',
  SKOS_NS + 'changeNote',
  SKOS_NS + 'editorialNote',
  SKOS_NS + 'historyNote',
  SKOS_NS + 'note',
  PROV_NS + 'definition',
]);

const PROPERTY_CHARACTERISTIC_MAP: ReadonlyMap<string,
  | 'TransitiveObjectProperty'
  | 'InverseFunctionalObjectProperty'
  | 'SymmetricObjectProperty'
  | 'AsymmetricObjectProperty'
  | 'ReflexiveObjectProperty'
  | 'IrreflexiveObjectProperty'
> = new Map([
  [OWL_NS + 'TransitiveProperty', 'TransitiveObjectProperty'],
  [OWL_NS + 'InverseFunctionalProperty', 'InverseFunctionalObjectProperty'],
  [OWL_NS + 'SymmetricProperty', 'SymmetricObjectProperty'],
  [OWL_NS + 'AsymmetricProperty', 'AsymmetricObjectProperty'],
  [OWL_NS + 'ReflexiveProperty', 'ReflexiveObjectProperty'],
  [OWL_NS + 'IrreflexiveProperty', 'IrreflexiveObjectProperty'],
]);

const XSD_FACET_PREDS: Readonly<Record<string, DatatypeFacetKind>> = {
  [XSD_NS + 'minInclusive']: 'minInclusive',
  [XSD_NS + 'maxInclusive']: 'maxInclusive',
  [XSD_NS + 'minExclusive']: 'minExclusive',
  [XSD_NS + 'maxExclusive']: 'maxExclusive',
};

const MAX_DEPTH = 256;
const MAX_ENTITY_DECLS = 256;
const MAX_ENTITY_EXPANSION_DEPTH = 6;
const MAX_ENTITY_EXPANSION_CHARS = 250_000;

interface EntityExpansionBudget {
  remaining: number;
}

function consumeEntityBudget(budget: EntityExpansionBudget, chars: number): void {
  budget.remaining -= chars;
  if (budget.remaining < 0) {
    throw new Error('Malformed XML: entity expansion limit exceeded');
  }
}

// ---------------------------------------------------------------------------
// Pure Recursive-Descent XML DOM Parser
// ---------------------------------------------------------------------------

interface XmlTextNode {
  kind: 'text';
  value: string;
}

interface XmlElementNode {
  kind: 'element';
  rawTag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  nsMap: Map<string, string>;
  defaultNs: string;
  base: string;
  iri: string;
}

type XmlNode = XmlElementNode | XmlTextNode;

const PREDEFINED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeEntities(
  raw: string,
  customEntities: Map<string, string>,
  budget: EntityExpansionBudget,
  depth = 0,
  seen?: Set<string>
): string {
  if (!raw.includes('&')) {
    if (depth > 0 && raw.length > 0) {
      consumeEntityBudget(budget, raw.length);
    }
    return raw;
  }
  let cursor = 0;
  const decoded = raw.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z_][a-zA-Z0-9._-]*);/g,
    (full, ref: string, offset: number) => {
      if (depth > 0 && offset > cursor) {
        consumeEntityBudget(budget, offset - cursor);
      }
      cursor = offset + full.length;

      if (ref.startsWith('#x')) {
        const code = parseInt(ref.slice(2), 16);
        const out =
          Number.isFinite(code) && code >= 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : full;
        if (depth > 0) consumeEntityBudget(budget, out.length);
        return out;
      }
      if (ref.startsWith('#')) {
        const code = parseInt(ref.slice(1), 10);
        const out =
          Number.isFinite(code) && code >= 0 && code <= 0x10ffff
            ? String.fromCodePoint(code)
            : full;
        if (depth > 0) consumeEntityBudget(budget, out.length);
        return out;
      }
      const predefined = Object.prototype.hasOwnProperty.call(PREDEFINED_ENTITIES, ref)
        ? PREDEFINED_ENTITIES[ref]
        : undefined;
      if (predefined !== undefined) {
        if (depth > 0) consumeEntityBudget(budget, predefined.length);
        return predefined;
      }
      const custom = customEntities.get(ref);
      if (custom !== undefined) {
        if (depth >= MAX_ENTITY_EXPANSION_DEPTH) {
          throw new Error(`Malformed XML: entity expansion depth exceeded for "&${ref};"`);
        }
        const nextSeen = seen ? new Set(seen) : new Set<string>();
        if (nextSeen.has(ref)) {
          throw new Error(`Malformed XML: recursive entity reference "&${ref};"`);
        }
        nextSeen.add(ref);
        if (custom.length === 0) {
          consumeEntityBudget(budget, 1);
          return '';
        }
        return decodeEntities(custom, customEntities, budget, depth + 1, nextSeen);
      }
      if (depth > 0) consumeEntityBudget(budget, full.length);
      return full;
    }
  );
  if (depth > 0 && cursor < raw.length) {
    consumeEntityBudget(budget, raw.length - cursor);
  }
  return decoded;
}

function isXmlWs(ch: number): boolean {
  return ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d;
}

function isNameStartChar(ch: string): boolean {
  return /[A-Za-z_:\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]/.test(ch);
}

function isNameChar(ch: string): boolean {
  return /[A-Za-z0-9_.:\\-\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]/.test(ch);
}

interface ParsedXmlDocument {
  root: XmlElementNode;
  entities: Map<string, string>;
}

function parseXmlDocument(input: string): ParsedXmlDocument {
  let src = input;
  if (src.charCodeAt(0) === 0xfeff) {
    src = src.slice(1);
  }

  const len = src.length;
  let pos = 0;
  const entities = new Map<string, string>();
  let entityDeclCount = 0;
  const entityBudget: EntityExpansionBudget = { remaining: MAX_ENTITY_EXPANSION_CHARS };

  function skipWs(): void {
    while (pos < len && isXmlWs(src.charCodeAt(pos))) {
      pos++;
    }
  }

  function skipComment(): void {
    // Assumes positioned at "<!--"
    const end = src.indexOf('-->', pos + 4);
    if (end === -1) {
      throw new Error(`Malformed XML: unterminated comment at offset ${pos}`);
    }
    pos = end + 3;
  }

  function skipPi(): void {
    // Assumes positioned at "<?"
    const end = src.indexOf('?>', pos + 2);
    if (end === -1) {
      throw new Error(`Malformed XML: unterminated processing instruction at offset ${pos}`);
    }
    pos = end + 2;
  }

  function parseEntityDecl(): void {
    // Assumes positioned at "<!ENTITY"
    entityDeclCount++;
    if (entityDeclCount > MAX_ENTITY_DECLS) {
      throw new Error('Malformed XML: entity declaration limit exceeded');
    }
    pos += 8;
    skipWs();
    // Skip parameter entities (<!ENTITY % ...>)
    if (src[pos] === '%') {
      pos++;
      skipWs();
      while (pos < len && src[pos] !== '>') {
        if (src[pos] === '"' || src[pos] === "'") {
          const q = src[pos++];
          const closeQ = src.indexOf(q, pos);
          if (closeQ === -1) {
            throw new Error(`Malformed XML: unterminated string in ENTITY declaration at offset ${pos}`);
          }
          pos = closeQ + 1;
        } else {
          pos++;
        }
      }
      if (pos >= len) {
        throw new Error('Malformed XML: unterminated ENTITY declaration');
      }
      pos++; // skip '>'
      return;
    }

    const nameStart = pos;
    if (pos < len && isNameStartChar(src[pos])) {
      pos++;
      while (pos < len && isNameChar(src[pos])) pos++;
    }
    const name = src.slice(nameStart, pos);
    skipWs();

    if (src[pos] === '"' || src[pos] === "'") {
      const q = src[pos++];
      const valStart = pos;
      const closeQ = src.indexOf(q, pos);
      if (closeQ === -1) {
        throw new Error(`Malformed XML: unterminated value for ENTITY "${name}"`);
      }
      const rawVal = src.slice(valStart, closeQ);
      pos = closeQ + 1;
      if (name && !entities.has(name)) {
        entities.set(name, rawVal);
      }
    }

    while (pos < len && src[pos] !== '>') {
      if (src[pos] === '"' || src[pos] === "'") {
        const q = src[pos++];
        const closeQ = src.indexOf(q, pos);
        if (closeQ === -1) {
          throw new Error(`Malformed XML: unterminated string in ENTITY declaration at offset ${pos}`);
        }
        pos = closeQ + 1;
      } else {
        pos++;
      }
    }
    if (pos >= len) {
      throw new Error('Malformed XML: unterminated ENTITY declaration');
    }
    pos++; // skip '>'
  }

  function skipDoctype(): void {
    // Assumes positioned at "<!DOCTYPE"
    pos += 9;
    let inSubset = false;
    while (pos < len) {
      if (inSubset) {
        skipWs();
        if (pos >= len) break;
        if (src[pos] === ']') {
          inSubset = false;
          pos++;
          continue;
        }
        if (src.startsWith('<!--', pos)) {
          skipComment();
          continue;
        }
        if (src.startsWith('<?', pos)) {
          skipPi();
          continue;
        }
        if (src.startsWith('<!ENTITY', pos) && (pos + 8 >= len || isXmlWs(src.charCodeAt(pos + 8)))) {
          parseEntityDecl();
          continue;
        }
        if (src.startsWith('<!', pos)) {
          // Skip ATTLIST, ELEMENT, NOTATION, etc.
          pos += 2;
          while (pos < len && src[pos] !== '>') {
            if (src[pos] === '"' || src[pos] === "'") {
              const q = src[pos++];
              const closeQ = src.indexOf(q, pos);
              if (closeQ === -1) {
                throw new Error(`Malformed XML: unterminated quote in DOCTYPE declaration at offset ${pos}`);
              }
              pos = closeQ + 1;
            } else {
              pos++;
            }
          }
          if (pos >= len) {
            throw new Error('Malformed XML: unterminated declaration inside DOCTYPE');
          }
          pos++; // '>'
          continue;
        }
        pos++;
      } else {
        const ch = src[pos];
        if (ch === '"' || ch === "'") {
          pos++;
          const closeQ = src.indexOf(ch, pos);
          if (closeQ === -1) {
            throw new Error(`Malformed XML: unterminated quote in DOCTYPE at offset ${pos}`);
          }
          pos = closeQ + 1;
        } else if (ch === '[') {
          inSubset = true;
          pos++;
        } else if (ch === '>') {
          pos++;
          return;
        } else {
          pos++;
        }
      }
    }
    throw new Error('Malformed XML: unterminated DOCTYPE declaration');
  }

  function readName(): string {
    const start = pos;
    if (pos >= len || !isNameStartChar(src[pos])) {
      throw new Error(`Malformed XML: invalid tag or attribute name at offset ${pos}`);
    }
    pos++;
    while (pos < len && isNameChar(src[pos])) {
      pos++;
    }
    return src.slice(start, pos);
  }

  function parseElement(depth = 0): XmlElementNode {
    if (depth > MAX_DEPTH) {
      throw new Error(`Malformed XML: maximum nesting depth (${MAX_DEPTH}) exceeded.`);
    }
    // Assumes src[pos] === '<'
    pos++;
    const rawTag = readName();
    const attrs: Record<string, string> = Object.create(null);

    while (pos < len) {
      skipWs();
      if (pos >= len) {
        throw new Error(`Malformed XML: unexpected end of input inside <${rawTag}>`);
      }
      if (src[pos] === '/' && src[pos + 1] === '>') {
        pos += 2;
        return {
          kind: 'element',
          rawTag,
          attrs,
          children: [],
          nsMap: new Map(),
          defaultNs: '',
          base: '',
          iri: rawTag,
        };
      }
      if (src[pos] === '>') {
        pos++;
        break;
      }

      const attrName = readName();
      skipWs();
      if (src[pos] !== '=') {
        throw new Error(`Malformed XML: expected "=" after attribute "${attrName}" on <${rawTag}> at offset ${pos}`);
      }
      pos++;
      skipWs();
      const quote = src[pos];
      if (quote !== '"' && quote !== "'") {
        throw new Error(`Malformed XML: expected quote for attribute "${attrName}" on <${rawTag}> at offset ${pos}`);
      }
      pos++;
      const valStart = pos;
      const closeQ = src.indexOf(quote, pos);
      if (closeQ === -1) {
        throw new Error(`Malformed XML: unterminated attribute "${attrName}" on <${rawTag}>`);
      }
      const rawAttrVal = src.slice(valStart, closeQ);
      pos = closeQ + 1;
      attrs[attrName] = decodeEntities(rawAttrVal, entities, entityBudget);
    }

    const children: XmlNode[] = [];
    while (pos < len) {
      const nextLt = src.indexOf('<', pos);
      if (nextLt === -1) {
        throw new Error(`Malformed XML: unclosed element <${rawTag}>`);
      }
      if (nextLt > pos) {
        const rawText = src.slice(pos, nextLt);
        children.push({
          kind: 'text',
          value: decodeEntities(rawText, entities, entityBudget),
        });
        pos = nextLt;
      }

      if (src.startsWith('</', pos)) {
        pos += 2;
        const closeTag = readName();
        skipWs();
        if (src[pos] !== '>') {
          throw new Error(`Malformed XML: expected ">" in closing tag </${closeTag}> at offset ${pos}`);
        }
        pos++;
        if (closeTag !== rawTag) {
          throw new Error(`Malformed XML: mismatched closing tag </${closeTag}> for <${rawTag}>`);
        }
        return {
          kind: 'element',
          rawTag,
          attrs,
          children,
          nsMap: new Map(),
          defaultNs: '',
          base: '',
          iri: rawTag,
        };
      }
      if (src.startsWith('<!--', pos)) {
        skipComment();
        continue;
      }
      if (src.startsWith('<![CDATA[', pos)) {
        const cdataEnd = src.indexOf(']]>', pos + 9);
        if (cdataEnd === -1) {
          throw new Error(`Malformed XML: unterminated CDATA section at offset ${pos}`);
        }
        children.push({
          kind: 'text',
          value: src.slice(pos + 9, cdataEnd),
        });
        pos = cdataEnd + 3;
        continue;
      }
      if (src.startsWith('<?', pos)) {
        skipPi();
        continue;
      }
      children.push(parseElement(depth + 1));
    }

    throw new Error(`Malformed XML: unclosed element <${rawTag}>`);
  }

  // Prolog
  let root: XmlElementNode | null = null;
  while (pos < len) {
    skipWs();
    if (pos >= len) break;
    if (src.startsWith('<?', pos)) {
      skipPi();
    } else if (src.startsWith('<!--', pos)) {
      skipComment();
    } else if (src.startsWith('<!DOCTYPE', pos) && (pos + 9 >= len || isXmlWs(src.charCodeAt(pos + 9)))) {
      skipDoctype();
    } else if (src[pos] === '<') {
      root = parseElement();
      break;
    } else {
      throw new Error(`Invalid RDF/XML: unexpected content at offset ${pos}`);
    }
  }

  if (!root) {
    throw new Error('Invalid RDF/XML: empty document or missing root element');
  }

  // Epilog: allow only whitespace, comments, and processing instructions
  while (pos < len) {
    skipWs();
    if (pos >= len) break;
    if (src.startsWith('<!--', pos)) {
      skipComment();
    } else if (src.startsWith('<?', pos)) {
      skipPi();
    } else {
      throw new Error(`Malformed XML: unexpected trailing content after root element at offset ${pos}`);
    }
  }

  return { root, entities };
}

// ---------------------------------------------------------------------------
// Namespace & xml:base Resolution
// ---------------------------------------------------------------------------

function resolveIriRef(ref: string, base: string): string {
  if (ref === '') {
    const hashIdx = base.indexOf('#');
    return hashIdx >= 0 ? base.slice(0, hashIdx) : base;
  }
  if (ref.startsWith('#')) {
    const hashIdx = base.indexOf('#');
    const cleanBase = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
    return cleanBase + ref;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ref)) {
    return ref;
  }
  try {
    return new URL(ref, base).toString();
  } catch {
    const hashIdx = base.indexOf('#');
    const cleanBase = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
    const lastSlash = cleanBase.lastIndexOf('/');
    return lastSlash >= 0 ? cleanBase.slice(0, lastSlash + 1) + ref : cleanBase + ref;
  }
}

function resolveRdfId(id: string, base: string): string {
  const hashIdx = base.indexOf('#');
  const cleanBase = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
  return `${cleanBase}#${id}`;
}

function expandQName(qname: string, nsMap: Map<string, string>, defaultNs: string): string {
  const colon = qname.indexOf(':');
  if (colon >= 0) {
    const pfx = qname.slice(0, colon);
    const local = qname.slice(colon + 1);
    const ns = nsMap.get(pfx);
    if (ns !== undefined) {
      return ns + local;
    }
    if (pfx === 'rdf') {
      return RDF_NS + local;
    }
    return qname;
  }
  return defaultNs ? defaultNs + qname : qname;
}

function resolveNamespacesAndBase(
  node: XmlElementNode,
  parentNs: Map<string, string>,
  parentDefaultNs: string,
  parentBase: string,
  depth = 0
): void {
  if (depth > MAX_DEPTH) {
    throw new Error(`Malformed XML: maximum nesting depth (${MAX_DEPTH}) exceeded.`);
  }
  let nsMap = parentNs;
  let defaultNs = parentDefaultNs;
  let cloned = false;

  for (const [k, v] of Object.entries(node.attrs)) {
    if (k === 'xmlns') {
      defaultNs = v;
    } else if (k.startsWith('xmlns:')) {
      const pfx = k.slice(6);
      if (pfx && pfx !== 'xmlns') {
        if (!cloned) {
          nsMap = new Map(parentNs);
          cloned = true;
        }
        nsMap.set(pfx, v);
      }
    }
  }

  let base = parentBase;
  const xmlBase = node.attrs['xml:base'];
  if (xmlBase !== undefined) {
    base = resolveIriRef(xmlBase, parentBase);
  }

  node.nsMap = nsMap;
  node.defaultNs = defaultNs;
  node.base = base;
  node.iri = expandQName(node.rawTag, nsMap, defaultNs);

  for (const child of node.children) {
    if (child.kind === 'element') {
      resolveNamespacesAndBase(child, nsMap, defaultNs, base, depth + 1);
    }
  }
}

function getAttrByNs(el: XmlElementNode, targetNs: string, localName: string): string | undefined {
  // Fast path for standard rdf: and xml: prefixes
  if (targetNs === RDF_NS) {
    const direct = el.attrs[`rdf:${localName}`];
    if (direct !== undefined) {
      const rdfNs = el.nsMap.get('rdf');
      if (rdfNs === undefined || rdfNs === RDF_NS) return direct;
    }
  } else if (targetNs === XML_NS) {
    const direct = el.attrs[`xml:${localName}`];
    if (direct !== undefined) return direct;
  }

  for (const [k, v] of Object.entries(el.attrs)) {
    if (k === 'xmlns' || k.startsWith('xmlns:')) continue;
    const colon = k.indexOf(':');
    if (colon < 0) continue;
    const pfx = k.slice(0, colon);
    const loc = k.slice(colon + 1);
    if (loc === localName && el.nsMap.get(pfx) === targetNs) {
      return v;
    }
  }
  return undefined;
}

function getRdfAttr(el: XmlElementNode, localName: string): string | undefined {
  return getAttrByNs(el, RDF_NS, localName);
}

function getXmlLang(el: XmlElementNode): string | undefined {
  return getAttrByNs(el, XML_NS, 'lang');
}

function getAboutOrId(el: XmlElementNode): string | undefined {
  const about = getRdfAttr(el, 'about');
  if (about !== undefined) {
    return resolveIriRef(about, el.base);
  }
  const rdfId = getRdfAttr(el, 'ID');
  if (rdfId !== undefined) {
    return resolveRdfId(rdfId, el.base);
  }
  return undefined;
}

function getResourceIri(el: XmlElementNode): string | undefined {
  const res = getRdfAttr(el, 'resource');
  if (res !== undefined) {
    return resolveIriRef(res, el.base);
  }
  return undefined;
}

function elementChildren(el: XmlElementNode): XmlElementNode[] {
  const out: XmlElementNode[] = [];
  for (const c of el.children) {
    if (c.kind === 'element') out.push(c);
  }
  return out;
}

function getTextContent(el: XmlElementNode): string {
  let text = '';
  for (const c of el.children) {
    if (c.kind === 'text') text += c.value;
  }
  return text.trim();
}

function isBuiltInNamespace(iri: string): boolean {
  return iri.startsWith(RDF_NS) || iri.startsWith(RDFS_NS) || iri.startsWith(OWL_NS);
}

function isSkippableClass(iri: string): boolean {
  return iri === OWL.Thing || iri === OWL.Nothing;
}

function extractLiteral(el: XmlElementNode): string | Literal {
  const text = getTextContent(el);
  const lang = getXmlLang(el);
  const rawDt = getRdfAttr(el, 'datatype');
  const datatype = rawDt !== undefined ? resolveIriRef(rawDt, el.base) : undefined;
  if (lang || datatype) {
    return {
      value: text,
      ...(lang ? { language: lang } : {}),
      ...(datatype ? { datatype } : {}),
    };
  }
  return text;
}

function extractAnnotationValue(el: XmlElementNode): string | Literal {
  const res = getResourceIri(el);
  if (res !== undefined) return res;
  const firstChild = elementChildren(el)[0];
  if (firstChild) {
    const childAbout = getAboutOrId(firstChild);
    if (childAbout !== undefined) return childAbout;
  }
  return extractLiteral(el);
}

function asLiteral(val: string | Literal): Literal {
  return typeof val === 'string' ? { value: val } : val;
}

// ---------------------------------------------------------------------------
// Public RDF/XML -> OWL 2 Ontology Parser
// ---------------------------------------------------------------------------

export function parseRdfXml(content: string, defaultIri = 'http://example.org/ontology#'): Ontology {
  const { root } = parseXmlDocument(content);

  // Initial namespace map with XML 1.0 implicit xml: binding
  const initialNs = new Map<string, string>([[ 'xml', XML_NS ]]);

  // Determine initial base IRI: root xml:base -> <owl:Ontology rdf:about/ID> -> defaultIri
  const rootXmlBase = root.attrs['xml:base'];
  let initialBase = rootXmlBase !== undefined ? resolveIriRef(rootXmlBase, defaultIri) : defaultIri;

  resolveNamespacesAndBase(root, initialNs, '', initialBase);

  if (root.iri !== RDF_NS + 'RDF' && root.rawTag !== 'rdf:RDF') {
    throw new Error(`Invalid RDF/XML: root element must be rdf:RDF, got <${root.rawTag}>`);
  }

  const topElements = elementChildren(root);

  // Locate <owl:Ontology> header
  let ontologyEl: XmlElementNode | undefined;
  let declaredOntIri: string | undefined;
  for (const el of topElements) {
    const isOntTag = el.iri === OWL_NS + 'Ontology';
    const hasOntType =
      !isOntTag &&
      el.iri === RDF_NS + 'Description' &&
      elementChildren(el).some(
        (ch) => ch.iri === RDF.type && getResourceIri(ch) === OWL_NS + 'Ontology'
      );
    if (isOntTag || hasOntType) {
      ontologyEl = el;
      declaredOntIri = getAboutOrId(el);
      break;
    }
  }

  // If root lacked xml:base and <owl:Ontology> declares an IRI, re-resolve base using it
  if (rootXmlBase === undefined && declaredOntIri) {
    initialBase = declaredOntIri;
    resolveNamespacesAndBase(root, initialNs, '', initialBase);
  }

  const ontologyIri = declaredOntIri || initialBase;
  const ontology = new Ontology(ontologyIri);

  // Record root element namespaces (excluding xml and xmlns)
  if (root.attrs['xmlns'] !== undefined) {
    ontology.setPrefix('', root.attrs['xmlns']);
  }
  for (const [k, v] of Object.entries(root.attrs)) {
    if (k.startsWith('xmlns:')) {
      const pfx = k.slice(6);
      if (pfx && pfx !== 'xmlns' && pfx !== 'xml') {
        ontology.setPrefix(pfx, v);
      }
    }
  }

  // Index blank-node definitions carrying rdf:nodeID
  const nodeIdMap = new Map<string, XmlElementNode>();
  const indexNodeIds = (el: XmlElementNode, depth = 0): void => {
    if (depth > MAX_DEPTH) {
      throw new Error(`Malformed XML: maximum nesting depth (${MAX_DEPTH}) exceeded.`);
    }
    const nid = getRdfAttr(el, 'nodeID');
    if (nid && !nodeIdMap.has(nid)) {
      nodeIdMap.set(nid, el);
    }
    for (const ch of elementChildren(el)) {
      indexNodeIds(ch, depth + 1);
    }
  };
  for (const el of topElements) {
    indexNodeIds(el);
  }

  // Entity tracking sets (OWL 2 DL punning friendly)
  const classes = new Set<string>();
  const objectProps = new Set<string>();
  const dataProps = new Set<string>();
  const annotationProps = new Set<string>();
  const datatypes = new Set<string>();
  const individuals = new Set<string>();
  const functionalProps = new Set<string>();

  interface LabelCandidate {
    text: string;
    priority: number;
  }
  const labelCandidates = new Map<string, LabelCandidate>();

  const recordLabel = (iri: string, propIri: string, rawText: string, lang?: string): void => {
    if (!rawText) return;
    const isEn = lang ? /^en(-|$)/i.test(lang) : false;
    let priority = 0;
    if (propIri === RDFS.label) {
      priority = isEn ? 40 : !lang ? 30 : 20;
    } else if (propIri === SKOS_NS + 'prefLabel') {
      priority = isEn ? 35 : !lang ? 25 : 15;
    } else if (propIri === SKOS_NS + 'altLabel') {
      priority = isEn ? 10 : !lang ? 8 : 5;
    } else {
      return;
    }
    const existing = labelCandidates.get(iri);
    if (!existing || priority > existing.priority) {
      labelCandidates.set(iri, { text: rawText, priority });
    }
  };

  const isAnnotationProp = (iri: string): boolean => {
    return (
      STANDARD_ANNOTATION_IRIS.has(iri) ||
      iri.startsWith(DC_NS) ||
      iri.startsWith(DCTERMS_NS) ||
      annotationProps.has(iri) ||
      ontology.hasAnnotationProperty(iri)
    );
  };

  const isDatatypeIri = (iri: string): boolean => {
    return (
      iri.startsWith(XSD_NS) ||
      iri === RDFS.Literal ||
      iri === RDF.PlainLiteral ||
      iri === RDF.langString ||
      iri === RDF_NS + 'XMLLiteral' ||
      iri === OWL_NS + 'real' ||
      iri === OWL_NS + 'rational' ||
      datatypes.has(iri)
    );
  };

  // Pre-pass 1a: Collect all explicit <owl:AnnotationProperty> declarations first
  // so custom annotation properties declared later in the file are recognized everywhere.
  for (const el of topElements) {
    const about = getAboutOrId(el);
    if (!about) continue;
    if (el.iri === OWL_NS + 'AnnotationProperty') {
      annotationProps.add(about);
    } else {
      for (const ch of elementChildren(el)) {
        if (ch.iri === RDF.type && getResourceIri(ch) === OWL_NS + 'AnnotationProperty') {
          annotationProps.add(about);
        }
      }
    }
  }

  // Pre-pass 1b: Discover all entities, property types, and preferred labels
  const isSpecialTopElement = (el: XmlElementNode): boolean => {
    if (
      el.iri === OWL_NS + 'Ontology' ||
      el.iri === OWL_NS + 'Axiom' ||
      el.iri === OWL_NS + 'Annotation' ||
      el.iri === OWL_NS + 'AllDisjointClasses' ||
      el.iri === OWL_NS + 'AllDifferent' ||
      el.iri === OWL_NS + 'AllDisjointProperties'
    ) {
      return true;
    }
    return elementChildren(el).some((ch) => {
      if (ch.iri !== RDF.type) return false;
      const t = getResourceIri(ch);
      return (
        t === OWL_NS + 'Ontology' ||
        t === OWL_NS + 'Axiom' ||
        t === OWL_NS + 'Annotation' ||
        t === OWL_NS + 'AllDisjointClasses' ||
        t === OWL_NS + 'AllDifferent' ||
        t === OWL_NS + 'AllDisjointProperties'
      );
    });
  };

  for (const el of topElements) {
    if (isSpecialTopElement(el)) continue;
    const about = getAboutOrId(el);
    if (!about) continue;

    // Element tag classification
    if (el.iri === OWL_NS + 'Class' || el.iri === RDFS_NS + 'Class') {
      if (!isSkippableClass(about)) classes.add(about);
    } else if (el.iri === RDFS_NS + 'Datatype') {
      datatypes.add(about);
    } else if (el.iri === OWL_NS + 'ObjectProperty') {
      objectProps.add(about);
    } else if (el.iri === OWL_NS + 'DatatypeProperty') {
      dataProps.add(about);
    } else if (el.iri === OWL_NS + 'AnnotationProperty') {
      annotationProps.add(about);
    } else if (el.iri === OWL_NS + 'NamedIndividual') {
      individuals.add(about);
    } else if (PROPERTY_CHARACTERISTIC_MAP.has(el.iri)) {
      objectProps.add(about);
    } else if (el.iri === OWL_NS + 'FunctionalProperty') {
      functionalProps.add(about);
    } else if (el.iri !== RDF_NS + 'Description' && !isBuiltInNamespace(el.iri)) {
      // Typed individual element (e.g., <ex:Person rdf:about="..."/>)
      individuals.add(about);
      if (!isSkippableClass(el.iri)) classes.add(el.iri);
    }

    // Child declarations and labels
    for (const ch of elementChildren(el)) {
      if (ch.iri === RDF.type) {
        const t = getResourceIri(ch);
        if (!t) continue;
        if (t === OWL_NS + 'Class' || t === RDFS_NS + 'Class') {
          if (!isSkippableClass(about)) classes.add(about);
        } else if (t === RDFS_NS + 'Datatype') {
          datatypes.add(about);
        } else if (t === OWL_NS + 'ObjectProperty') {
          objectProps.add(about);
        } else if (t === OWL_NS + 'DatatypeProperty') {
          dataProps.add(about);
        } else if (t === OWL_NS + 'AnnotationProperty') {
          annotationProps.add(about);
        } else if (t === OWL_NS + 'NamedIndividual') {
          individuals.add(about);
        } else if (PROPERTY_CHARACTERISTIC_MAP.has(t)) {
          objectProps.add(about);
        } else if (t === OWL_NS + 'FunctionalProperty') {
          functionalProps.add(about);
        } else if (t === RDF.Property) {
          // Ignore plain rdf:Property co-typing (common in W3C vocabularies such as SKOS)
        } else if (!isBuiltInNamespace(t)) {
          individuals.add(about);
          if (!isSkippableClass(t)) classes.add(t);
        }
      } else if (
        ch.iri === RDFS.label ||
        ch.iri === SKOS_NS + 'prefLabel' ||
        ch.iri === SKOS_NS + 'altLabel'
      ) {
        if (getResourceIri(ch) === undefined) {
          recordLabel(about, ch.iri, getTextContent(ch), getXmlLang(ch));
        }
      }
    }
  }

  // Resolve untyped FunctionalProperty declarations
  for (const fp of functionalProps) {
    if (!dataProps.has(fp) && !objectProps.has(fp)) {
      objectProps.add(fp);
    }
  }

  // Register all discovered entities in deterministic order
  const getPreferredLabel = (iri: string): string | undefined => labelCandidates.get(iri)?.text;

  for (const iri of classes) {
    if (!isSkippableClass(iri)) {
      ontology.addClass(iri, getPreferredLabel(iri));
    }
  }
  for (const iri of objectProps) {
    ontology.addObjectProperty(iri, getPreferredLabel(iri));
  }
  for (const iri of dataProps) {
    ontology.addDataProperty(iri, getPreferredLabel(iri));
  }
  for (const iri of annotationProps) {
    ontology.addAnnotationProperty(iri, getPreferredLabel(iri));
  }
  for (const iri of datatypes) {
    const label = getPreferredLabel(iri) || ontology.abbreviateIri(iri);
    ontology.addEntity({ type: 'Datatype', iri, label });
    ontology.addAxiom({ type: 'Declaration', entity: { type: 'Datatype', iri, label } });
  }
  for (const iri of individuals) {
    const label = getPreferredLabel(iri) || ontology.abbreviateIri(iri);
    ontology.addEntity({ type: 'NamedIndividual', iri, label });
    ontology.addAxiom({ type: 'Declaration', entity: { type: 'NamedIndividual', iri, label } });
  }

  // -------------------------------------------------------------------------
  // Collection, DataRange & ClassExpression Recursive Helpers
  // -------------------------------------------------------------------------

  const getCollectionItems = (propEl: XmlElementNode): XmlElementNode[] => {
    const parseType = getRdfAttr(propEl, 'parseType');
    if (parseType === 'Collection') {
      return elementChildren(propEl);
    }
    const items: XmlElementNode[] = [];
    const walkList = (listEl: XmlElementNode, depth: number): void => {
      if (depth > 512) return;
      for (const ch of elementChildren(listEl)) {
        if (ch.iri === RDF_NS + 'first') {
          const firstChild = elementChildren(ch)[0];
          if (firstChild) {
            items.push(firstChild);
          } else {
            const res = getResourceIri(ch);
            if (res) {
              items.push({
                kind: 'element',
                rawTag: 'rdf:Description',
                attrs: { 'rdf:about': res },
                children: [],
                nsMap: ch.nsMap,
                defaultNs: ch.defaultNs,
                base: ch.base,
                iri: RDF_NS + 'Description',
              });
            }
          }
        } else if (ch.iri === RDF_NS + 'rest') {
          const restRes = getResourceIri(ch);
          if (restRes === RDF_NS + 'nil') continue;
          const restChild = elementChildren(ch)[0];
          if (restChild) {
            walkList(restChild, depth + 1);
          }
        }
      }
    };
    const firstChild = elementChildren(propEl)[0];
    if (firstChild && (firstChild.iri === RDF_NS + 'List' || elementChildren(firstChild).some((c) => c.iri === RDF_NS + 'first'))) {
      walkList(firstChild, 0);
    }
    return items;
  };

  const parseDataRangeElement = (el: XmlElementNode): { datatype: string; facets?: DatatypeFacet[] } | null => {
    const about = getAboutOrId(el);
    if (about && isDatatypeIri(about)) {
      return { datatype: about };
    }
    const children = elementChildren(el);
    const onDtChild = children.find((c) => c.iri === OWL_NS + 'onDatatype');
    const withRestrChild = children.find((c) => c.iri === OWL_NS + 'withRestrictions');
    if (el.iri !== RDFS_NS + 'Datatype' && !onDtChild && !withRestrChild) {
      return null;
    }
    const datatype =
      (onDtChild ? getResourceIri(onDtChild) : undefined) ||
      about ||
      RDFS.Literal;
    const facets: DatatypeFacet[] = [];
    if (withRestrChild) {
      for (const item of getCollectionItems(withRestrChild)) {
        for (const fc of elementChildren(item)) {
          const kind = XSD_FACET_PREDS[fc.iri];
          if (kind) {
            facets.push({ facet: kind, value: asLiteral(extractLiteral(fc)) });
          }
        }
      }
    }
    return {
      datatype,
      ...(facets.length > 0 ? { facets } : {}),
    };
  };

  const parseClassExpression = (
    el: XmlElementNode,
    visited = new Set<string>(),
    depth = 0
  ): ClassExpression | null => {
    if (depth > MAX_DEPTH) {
      throw new Error(`Invalid RDF/XML: maximum class expression nesting depth (${MAX_DEPTH}) exceeded.`);
    }
    // Follow rdf:nodeID references safely
    const nodeId = getRdfAttr(el, 'nodeID');
    const children = elementChildren(el);
    if (nodeId && children.length === 0 && nodeIdMap.has(nodeId) && !visited.has(nodeId)) {
      const nextVisited = new Set(visited);
      nextVisited.add(nodeId);
      return parseClassExpression(nodeIdMap.get(nodeId)!, nextVisited, depth + 1);
    }

    const onPropEl = children.find((c) => c.iri === OWL_NS + 'onProperty');
    const isRestriction = el.iri === OWL_NS + 'Restriction' || onPropEl !== undefined;

    if (isRestriction && onPropEl) {
      const propIri =
        getResourceIri(onPropEl) ||
        (elementChildren(onPropEl)[0] ? getAboutOrId(elementChildren(onPropEl)[0]) : undefined) ||
        '';
      const propIsData = propIri ? (dataProps.has(propIri) || ontology.hasDataProperty(propIri)) : false;

      const someEl = children.find((c) => c.iri === OWL_NS + 'someValuesFrom');
      if (someEl) {
        const res = getResourceIri(someEl);
        if (res !== undefined) {
          if (isDatatypeIri(res) || propIsData) {
            return { type: 'DataSomeValuesFrom', property: propIri, filler: res };
          }
          return { type: 'ObjectSomeValuesFrom', property: propIri, filler: { type: 'Class', iri: res } };
        }
        const inner = elementChildren(someEl)[0];
        if (inner) {
          const dr = parseDataRangeElement(inner);
          if (dr || propIsData) {
            return {
              type: 'DataSomeValuesFrom',
              property: propIri,
              filler: dr ? dr.datatype : getAboutOrId(inner),
              ...(dr?.facets ? { facets: dr.facets } : {}),
            };
          }
          const fillerExpr = parseClassExpression(inner, visited, depth + 1);
          if (fillerExpr) {
            return { type: 'ObjectSomeValuesFrom', property: propIri, filler: fillerExpr };
          }
        }
      }

      const allEl = children.find((c) => c.iri === OWL_NS + 'allValuesFrom');
      if (allEl) {
        const res = getResourceIri(allEl);
        if (res !== undefined) {
          if (isDatatypeIri(res) || propIsData) {
            return { type: 'DataAllValuesFrom', property: propIri, filler: res };
          }
          return { type: 'ObjectAllValuesFrom', property: propIri, filler: { type: 'Class', iri: res } };
        }
        const inner = elementChildren(allEl)[0];
        if (inner) {
          const dr = parseDataRangeElement(inner);
          if (dr || propIsData) {
            return {
              type: 'DataAllValuesFrom',
              property: propIri,
              filler: dr ? dr.datatype : getAboutOrId(inner),
              ...(dr?.facets ? { facets: dr.facets } : {}),
            };
          }
          const fillerExpr = parseClassExpression(inner, visited, depth + 1);
          if (fillerExpr) {
            return { type: 'ObjectAllValuesFrom', property: propIri, filler: fillerExpr };
          }
        }
      }

      const hasValEl = children.find((c) => c.iri === OWL_NS + 'hasValue');
      if (hasValEl) {
        const res = getResourceIri(hasValEl);
        if (res !== undefined) {
          return { type: 'ObjectHasValue', property: propIri, value: res };
        }
        const inner = elementChildren(hasValEl)[0];
        const innerAbout = inner ? getAboutOrId(inner) : undefined;
        if (innerAbout) {
          return { type: 'ObjectHasValue', property: propIri, value: innerAbout };
        }
        return {
          type: 'DataHasValue',
          property: propIri,
          value: asLiteral(extractLiteral(hasValEl)),
        };
      }

      const hasSelfEl = children.find((c) => c.iri === OWL_NS + 'hasSelf');
      if (hasSelfEl) {
        const txt = getTextContent(hasSelfEl);
        if (txt === 'true' || txt === '1') {
          return { type: 'ObjectHasSelf', property: propIri };
        }
      }

      const onClassEl = children.find((c) => c.iri === OWL_NS + 'onClass');
      const onDataRangeEl = children.find((c) => c.iri === OWL_NS + 'onDataRange');

      let objFiller: ClassExpression | undefined;
      if (onClassEl) {
        const res = getResourceIri(onClassEl);
        if (res !== undefined) {
          objFiller = { type: 'Class', iri: res };
        } else {
          const inner = elementChildren(onClassEl)[0];
          if (inner) {
            objFiller = parseClassExpression(inner, visited, depth + 1) ?? undefined;
          }
        }
      }

      let dataFiller: string | undefined;
      if (onDataRangeEl) {
        const res = getResourceIri(onDataRangeEl);
        if (res !== undefined) {
          dataFiller = res;
        } else {
          const inner = elementChildren(onDataRangeEl)[0];
          if (inner) {
            const dr = parseDataRangeElement(inner);
            dataFiller = dr?.datatype ?? getAboutOrId(inner);
          }
        }
      }

      const isDataCard = Boolean(onDataRangeEl || (propIsData && !onClassEl));

      const minCardEl = children.find(
        (c) => c.iri === OWL_NS + 'minQualifiedCardinality' || c.iri === OWL_NS + 'minCardinality'
      );
      if (minCardEl) {
        const cardinality = parseInt(getTextContent(minCardEl), 10);
        if (Number.isFinite(cardinality)) {
          if (isDataCard) {
            return {
              type: 'DataMinCardinality',
              property: propIri,
              cardinality,
              ...(dataFiller ? { filler: dataFiller } : {}),
            };
          }
          return {
            type: 'ObjectMinCardinality',
            property: propIri,
            cardinality,
            ...(objFiller ? { filler: objFiller } : {}),
          };
        }
      }

      const maxCardEl = children.find(
        (c) => c.iri === OWL_NS + 'maxQualifiedCardinality' || c.iri === OWL_NS + 'maxCardinality'
      );
      if (maxCardEl) {
        const cardinality = parseInt(getTextContent(maxCardEl), 10);
        if (Number.isFinite(cardinality)) {
          if (isDataCard) {
            return {
              type: 'DataMaxCardinality',
              property: propIri,
              cardinality,
              ...(dataFiller ? { filler: dataFiller } : {}),
            };
          }
          return {
            type: 'ObjectMaxCardinality',
            property: propIri,
            cardinality,
            ...(objFiller ? { filler: objFiller } : {}),
          };
        }
      }

      const exactCardEl = children.find(
        (c) => c.iri === OWL_NS + 'qualifiedCardinality' || c.iri === OWL_NS + 'cardinality'
      );
      if (exactCardEl) {
        const cardinality = parseInt(getTextContent(exactCardEl), 10);
        if (Number.isFinite(cardinality)) {
          if (isDataCard) {
            return {
              type: 'DataExactCardinality',
              property: propIri,
              cardinality,
              ...(dataFiller ? { filler: dataFiller } : {}),
            };
          }
          return {
            type: 'ObjectExactCardinality',
            property: propIri,
            cardinality,
            ...(objFiller ? { filler: objFiller } : {}),
          };
        }
      }

      return null;
    }

    const interEl = children.find((c) => c.iri === OWL_NS + 'intersectionOf');
    if (interEl) {
      const operands = getCollectionItems(interEl)
        .map((item) => parseClassExpression(item, visited, depth + 1))
        .filter((x): x is ClassExpression => x !== null);
      return { type: 'ObjectIntersectionOf', operands };
    }

    const unionEl = children.find((c) => c.iri === OWL_NS + 'unionOf');
    if (unionEl) {
      const operands = getCollectionItems(unionEl)
        .map((item) => parseClassExpression(item, visited, depth + 1))
        .filter((x): x is ClassExpression => x !== null);
      return { type: 'ObjectUnionOf', operands };
    }

    const compEl = children.find((c) => c.iri === OWL_NS + 'complementOf');
    if (compEl) {
      const res = getResourceIri(compEl);
      if (res !== undefined) {
        return { type: 'ObjectComplementOf', operand: { type: 'Class', iri: res } };
      }
      const inner = elementChildren(compEl)[0];
      if (inner) {
        const op = parseClassExpression(inner, visited, depth + 1);
        if (op) return { type: 'ObjectComplementOf', operand: op };
      }
    }

    const oneOfEl = children.find((c) => c.iri === OWL_NS + 'oneOf');
    if (oneOfEl) {
      const individualsList = getCollectionItems(oneOfEl)
        .map((item) => getAboutOrId(item))
        .filter((x): x is string => x !== undefined);
      return { type: 'ObjectOneOf', individuals: individualsList };
    }

    const about = getAboutOrId(el);
    if (about !== undefined) {
      return { type: 'Class', iri: about };
    }

    return null;
  };

  const parsePropertyClassExpr = (propEl: XmlElementNode): ClassExpression | null => {
    const res = getResourceIri(propEl);
    if (res !== undefined) {
      return { type: 'Class', iri: res };
    }
    const inner = elementChildren(propEl)[0];
    if (inner) {
      return parseClassExpression(inner);
    }
    return null;
  };

  // -------------------------------------------------------------------------
  // Pass 2: Extract Ontology Metadata, Axioms, and Annotations
  // -------------------------------------------------------------------------

  const reifiedElements: XmlElementNode[] = [];

  // Process <owl:Ontology> header
  if (ontologyEl) {
    for (const ch of elementChildren(ontologyEl)) {
      if (ch.iri === RDF.type) continue;
      if (ch.iri === OWL_NS + 'versionIRI') {
        const vIri = getResourceIri(ch);
        if (vIri) ontology.versionIri = vIri;
      } else if (ch.iri === OWL_NS + 'imports') {
        const imp = getResourceIri(ch);
        if (imp) ontology.addImport(imp);
      } else {
        ontology.addAnnotation({
          property: ch.iri,
          value: extractAnnotationValue(ch),
        });
      }
    }
  }

  for (const el of topElements) {
    if (el === ontologyEl) continue;
    const children = elementChildren(el);

    const hasType = (typeIri: string): boolean =>
      el.iri === typeIri ||
      children.some((ch) => ch.iri === RDF.type && getResourceIri(ch) === typeIri);

    // Collect reified owl:Axiom / owl:Annotation for Pass 3
    if (hasType(OWL_NS + 'Axiom') || hasType(OWL_NS + 'Annotation')) {
      reifiedElements.push(el);
      continue;
    }

    // <owl:AllDisjointClasses>
    if (hasType(OWL_NS + 'AllDisjointClasses')) {
      const membersEl = children.find((c) => c.iri === OWL_NS + 'members');
      if (membersEl) {
        const exprs = getCollectionItems(membersEl)
          .map((item) => parseClassExpression(item))
          .filter((x): x is ClassExpression => x !== null);
        if (exprs.length >= 2) {
          ontology.addAxiom({
            type: 'DisjointClasses',
            classExpressions: exprs,
          });
        }
      }
      continue;
    }

    // <owl:AllDifferent>
    if (hasType(OWL_NS + 'AllDifferent')) {
      const membersEl =
        children.find((c) => c.iri === OWL_NS + 'distinctMembers') ||
        children.find((c) => c.iri === OWL_NS + 'members');
      if (membersEl) {
        const inds = getCollectionItems(membersEl)
          .map((item) => getAboutOrId(item))
          .filter((x): x is string => x !== undefined);
        if (inds.length >= 2) {
          ontology.addAxiom({
            type: 'DifferentIndividuals',
            individuals: inds,
          });
        }
      }
      continue;
    }

    // <owl:NegativePropertyAssertion>
    if (hasType(OWL_NS + 'NegativePropertyAssertion')) {
      const srcEl = children.find((c) => c.iri === OWL_NS + 'sourceIndividual');
      const propEl = children.find((c) => c.iri === OWL_NS + 'assertionProperty');
      const tgtIndEl = children.find((c) => c.iri === OWL_NS + 'targetIndividual');
      const tgtValEl = children.find((c) => c.iri === OWL_NS + 'targetValue');
      const source = srcEl ? getResourceIri(srcEl) : undefined;
      const property = propEl ? getResourceIri(propEl) : undefined;
      if (source && property && tgtValEl) {
        ontology.addAxiom({
          type: 'NegativeDataPropertyAssertion',
          subject: source,
          property,
          value: asLiteral(extractLiteral(tgtValEl)),
        });
      } else if (source && property && tgtIndEl) {
        const object = getResourceIri(tgtIndEl);
        if (object) {
          ontology.addAxiom({
            type: 'NegativeObjectPropertyAssertion',
            subject: source,
            property,
            object,
          });
        }
      }
      continue;
    }

    const about = getAboutOrId(el);

    // General Class Inclusion (GCI): anonymous <owl:Class> / <rdf:Description> with subClassOf / equivalentClass / disjointWith
    if (!about) {
      const gciExpr = parseClassExpression(el);
      if (!gciExpr) continue;
      for (const ch of children) {
        if (ch.iri === RDFS.subClassOf) {
          const sup = parsePropertyClassExpr(ch);
          if (sup && !(sup.type === 'Class' && sup.iri === OWL.Thing)) {
            ontology.addAxiom({
              type: 'SubClassOf',
              subClass: gciExpr,
              superClass: sup,
            });
          }
        } else if (ch.iri === OWL_NS + 'equivalentClass') {
          const other = parsePropertyClassExpr(ch);
          if (other) {
            ontology.addAxiom({
              type: 'EquivalentClasses',
              classExpressions: [gciExpr, other],
            });
          }
        } else if (ch.iri === OWL_NS + 'disjointWith') {
          const other = parsePropertyClassExpr(ch);
          if (other) {
            ontology.addAxiom({
              type: 'DisjointClasses',
              classExpressions: [gciExpr, other],
            });
          }
        }
      }
      continue;
    }

    // Tag-level property characteristic (e.g., <owl:TransitiveProperty rdf:about="..."/>)
    const tagChar = PROPERTY_CHARACTERISTIC_MAP.get(el.iri);
    if (tagChar) {
      ontology.addAxiom({ type: tagChar, property: about });
    } else if (el.iri === OWL_NS + 'FunctionalProperty') {
      if (dataProps.has(about)) {
        ontology.addAxiom({ type: 'FunctionalDataProperty', property: about });
      } else {
        ontology.addAxiom({ type: 'FunctionalObjectProperty', property: about });
      }
    } else if (el.iri !== RDF_NS + 'Description' && !isBuiltInNamespace(el.iri)) {
      ontology.addAxiom({
        type: 'ClassAssertion',
        individual: about,
        classExpression: { type: 'Class', iri: el.iri },
      });
    }

    // Child axioms & annotations
    for (const ch of children) {
      if (ch.iri === RDF.type) {
        const t = getResourceIri(ch);
        if (!t) continue;
        const propChar = PROPERTY_CHARACTERISTIC_MAP.get(t);
        if (propChar) {
          ontology.addAxiom({ type: propChar, property: about });
        } else if (t === OWL_NS + 'FunctionalProperty') {
          if (dataProps.has(about)) {
            ontology.addAxiom({ type: 'FunctionalDataProperty', property: about });
          } else {
            ontology.addAxiom({ type: 'FunctionalObjectProperty', property: about });
          }
        } else if (!isBuiltInNamespace(t)) {
          ontology.addAxiom({
            type: 'ClassAssertion',
            individual: about,
            classExpression: { type: 'Class', iri: t },
          });
        }
      } else if (ch.iri === RDFS.subClassOf) {
        const sup = parsePropertyClassExpr(ch);
        if (sup && !(sup.type === 'Class' && sup.iri === OWL.Thing)) {
          ontology.addAxiom({
            type: 'SubClassOf',
            subClass: { type: 'Class', iri: about },
            superClass: sup,
          });
        }
      } else if (ch.iri === OWL_NS + 'equivalentClass') {
        const expr = parsePropertyClassExpr(ch);
        if (expr) {
          ontology.addAxiom({
            type: 'EquivalentClasses',
            classExpressions: [{ type: 'Class', iri: about }, expr],
          });
        }
      } else if (ch.iri === OWL_NS + 'disjointWith') {
        const expr = parsePropertyClassExpr(ch);
        if (expr) {
          ontology.addAxiom({
            type: 'DisjointClasses',
            classExpressions: [{ type: 'Class', iri: about }, expr],
          });
        }
      } else if (ch.iri === OWL_NS + 'disjointUnionOf') {
        const items = getCollectionItems(ch)
          .map((item) => parseClassExpression(item))
          .filter((x): x is ClassExpression => x !== null);
        if (items.length >= 2) {
          ontology.addAxiom({
            type: 'DisjointUnion',
            classExpression: { type: 'Class', iri: about },
            disjointClasses: items,
          });
        }
      } else if (ch.iri === RDFS.subPropertyOf) {
        const target =
          getResourceIri(ch) ||
          (elementChildren(ch)[0] ? getAboutOrId(elementChildren(ch)[0]) : undefined);
        if (!target) continue;
        if (annotationProps.has(about) || annotationProps.has(target)) {
          ontology.addAxiom({
            type: 'SubAnnotationPropertyOf',
            subProperty: about,
            superProperty: target,
          });
        } else if (dataProps.has(about) || dataProps.has(target)) {
          ontology.addAxiom({
            type: 'SubDataPropertyOf',
            subProperty: about,
            superProperty: target,
          });
        } else {
          ontology.addAxiom({
            type: 'SubObjectPropertyOf',
            subProperty: about,
            superProperty: target,
          });
        }
      } else if (ch.iri === RDFS.domain) {
        if (annotationProps.has(about)) {
          const domIri = getResourceIri(ch);
          if (domIri) {
            ontology.addAxiom({
              type: 'AnnotationPropertyDomain',
              property: about,
              domain: domIri,
            });
          }
        } else {
          const domExpr = parsePropertyClassExpr(ch);
          if (domExpr) {
            if (dataProps.has(about)) {
              ontology.addAxiom({
                type: 'DataPropertyDomain',
                property: about,
                domain: domExpr,
              });
            } else {
              ontology.addAxiom({
                type: 'ObjectPropertyDomain',
                property: about,
                domain: domExpr,
              });
            }
          }
        }
      } else if (ch.iri === RDFS.range) {
        if (annotationProps.has(about)) {
          const rngIri = getResourceIri(ch);
          if (rngIri) {
            ontology.addAxiom({
              type: 'AnnotationPropertyRange',
              property: about,
              range: rngIri,
            });
          }
        } else if (dataProps.has(about)) {
          const res = getResourceIri(ch);
          if (res) {
            ontology.addAxiom({
              type: 'DataPropertyRange',
              property: about,
              range: res,
            });
          } else {
            const inner = elementChildren(ch)[0];
            if (inner) {
              const dr = parseDataRangeElement(inner);
              if (dr) {
                ontology.addAxiom({
                  type: 'DataPropertyRange',
                  property: about,
                  range: dr.datatype,
                });
              }
            }
          }
        } else {
          const rngExpr = parsePropertyClassExpr(ch);
          if (rngExpr) {
            ontology.addAxiom({
              type: 'ObjectPropertyRange',
              property: about,
              range: rngExpr,
            });
          }
        }
      } else if (ch.iri === OWL_NS + 'inverseOf') {
        const target =
          getResourceIri(ch) ||
          (elementChildren(ch)[0] ? getAboutOrId(elementChildren(ch)[0]) : undefined);
        if (target) {
          ontology.addAxiom({
            type: 'InverseObjectProperties',
            property1: about,
            property2: target,
          });
        }
      } else if (ch.iri === OWL_NS + 'equivalentProperty') {
        const target =
          getResourceIri(ch) ||
          (elementChildren(ch)[0] ? getAboutOrId(elementChildren(ch)[0]) : undefined);
        if (target) {
          const asData = dataProps.has(about) || dataProps.has(target);
          ontology.addAxiom({
            type: asData ? 'EquivalentDataProperties' : 'EquivalentObjectProperties',
            properties: [about, target],
          });
        }
      } else if (ch.iri === OWL_NS + 'propertyDisjointWith') {
        const target =
          getResourceIri(ch) ||
          (elementChildren(ch)[0] ? getAboutOrId(elementChildren(ch)[0]) : undefined);
        if (target) {
          const asData = dataProps.has(about) || dataProps.has(target);
          ontology.addAxiom({
            type: asData ? 'DisjointDataProperties' : 'DisjointObjectProperties',
            properties: [about, target],
          });
        }
      } else if (ch.iri === OWL_NS + 'propertyChainAxiom') {
        const chain = getCollectionItems(ch)
          .map((item) => getAboutOrId(item))
          .filter((x): x is string => x !== undefined);
        if (chain.length > 0) {
          ontology.addAxiom({
            type: 'SubPropertyChainOf',
            chain,
            superProperty: about,
          });
        }
      } else if (ch.iri === OWL_NS + 'hasKey') {
        const keyProps = getCollectionItems(ch)
          .map((item) => getAboutOrId(item))
          .filter((x): x is string => x !== undefined);
        if (keyProps.length > 0) {
          const opKeys = keyProps.filter((p) => objectProps.has(p));
          const dpKeys = keyProps.filter((p) => dataProps.has(p));
          ontology.addAxiom({
            type: 'HasKey',
            classExpression: { type: 'Class', iri: about },
            properties: keyProps,
            ...(opKeys.length > 0 ? { objectProperties: opKeys } : {}),
            ...(dpKeys.length > 0 ? { dataProperties: dpKeys } : {}),
          });
        }
      } else if (ch.iri === OWL_NS + 'sameAs') {
        const target = getResourceIri(ch);
        if (target) {
          ontology.addAxiom({
            type: 'SameIndividual',
            individuals: [about, target],
          });
        }
      } else if (ch.iri === OWL_NS + 'differentFrom') {
        const target = getResourceIri(ch);
        if (target) {
          ontology.addAxiom({
            type: 'DifferentIndividuals',
            individuals: [about, target],
          });
        }
      } else if (isAnnotationProp(ch.iri)) {
        ontology.addAxiom({
          type: 'AnnotationAssertion',
          property: ch.iri,
          subject: about,
          value: extractAnnotationValue(ch),
        });
      } else if (!isBuiltInNamespace(ch.iri)) {
        const res = getResourceIri(ch);
        if (res !== undefined) {
          ontology.addAxiom({
            type: 'ObjectPropertyAssertion',
            property: ch.iri,
            subject: about,
            object: res,
          });
        } else {
          const firstInner = elementChildren(ch)[0];
          const innerAbout = firstInner ? getAboutOrId(firstInner) : undefined;
          if (innerAbout) {
            ontology.addAxiom({
              type: 'ObjectPropertyAssertion',
              property: ch.iri,
              subject: about,
              object: innerAbout,
            });
          } else {
            ontology.addAxiom({
              type: 'DataPropertyAssertion',
              property: ch.iri,
              subject: about,
              value: asLiteral(extractLiteral(ch)),
            });
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Pass 3: Reified <owl:Axiom> and <owl:Annotation> Annotations
  // -------------------------------------------------------------------------

  if (reifiedElements.length > 0) {
    const allAxioms = ontology.getAxioms();
    const matchAxiom = (
      ax: OWLAxiom,
      s: string,
      p: string,
      oVal: string
    ): boolean => {
      if (ax.type === 'SubClassOf' && p === RDFS.subClassOf) {
        const sub = ax as SubClassOfAxiom;
        return (
          sub.subClass.type === 'Class' &&
          sub.subClass.iri === s &&
          sub.superClass.type === 'Class' &&
          sub.superClass.iri === oVal
        );
      }
      if (ax.type === 'EquivalentClasses' && p === OWL_NS + 'equivalentClass') {
        const eq = ax as EquivalentClassesAxiom;
        return eq.classExpressions.some((e) => e.type === 'Class' && e.iri === s) &&
          eq.classExpressions.some((e) => e.type === 'Class' && e.iri === oVal);
      }
      if (ax.type === 'DisjointClasses' && p === OWL_NS + 'disjointWith') {
        const dj = ax as DisjointClassesAxiom;
        return dj.classExpressions.some((e) => e.type === 'Class' && e.iri === s) &&
          dj.classExpressions.some((e) => e.type === 'Class' && e.iri === oVal);
      }
      if (ax.type === 'AnnotationAssertion' && ax.property === p) {
        const aa = ax as AnnotationAssertionAxiom;
        if (aa.subject !== s) return false;
        const valStr = typeof aa.value === 'string' ? aa.value : aa.value.value;
        return valStr === oVal;
      }
      return false;
    };

    for (const rEl of reifiedElements) {
      const chs = elementChildren(rEl);
      const srcEl = chs.find((c) => c.iri === OWL_NS + 'annotatedSource');
      const propEl = chs.find((c) => c.iri === OWL_NS + 'annotatedProperty');
      const tgtEl = chs.find((c) => c.iri === OWL_NS + 'annotatedTarget');
      const s = srcEl ? getResourceIri(srcEl) : undefined;
      const p = propEl ? getResourceIri(propEl) : undefined;
      const tgtVal = tgtEl ? extractAnnotationValue(tgtEl) : undefined;
      if (!s || !p || tgtVal === undefined) continue;
      const oVal = typeof tgtVal === 'string' ? tgtVal : tgtVal.value;

      const matched = allAxioms.find((ax) => matchAxiom(ax, s, p, oVal));
      if (!matched) continue;

      for (const annEl of chs) {
        if (
          annEl.iri === RDF.type ||
          annEl.iri === OWL_NS + 'annotatedSource' ||
          annEl.iri === OWL_NS + 'annotatedProperty' ||
          annEl.iri === OWL_NS + 'annotatedTarget'
        ) {
          continue;
        }
        ontology.addAnnotationToAxiom(matched.id, {
          property: annEl.iri,
          value: extractAnnotationValue(annEl),
        });
      }
    }
  }

  // Re-apply preferred labels (en > no-lang > other) because addAxiom overwrites
  // entity.label on every rdfs:label AnnotationAssertion.
  for (const [iri, candidate] of labelCandidates.entries()) {
    const bundle = ontology.getEntityBundle(iri);
    for (const ent of Object.values(bundle.entities)) {
      if (ent) ent.label = candidate.text;
    }
  }

  return ontology;
}
