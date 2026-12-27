import { Ontology } from '@leurn/core';
import { parseTurtle } from './turtleParser.js';
import { parseRdfXml } from './rdfXmlParser.js';
import { parseJsonLd } from './jsonLdParser.js';

const OWL_FUNCTIONAL_RE =
  /(?:^|\n)\s*Prefix\s*\(\s*[\w-]*:=\s*<[^>]+>\s*\)|(?:^|\n)\s*Ontology\s*\(\s*(?:<[^>]+>\s*)?(?:\n|\s)*(?:Import|Annotation|Declaration|SubClassOf|EquivalentClasses|DisjointClasses)\s*\(/i;

function stripLeadingXmlComments(raw: string): string {
  let s = raw.trimStart();
  if (s.startsWith('\uFEFF')) s = s.slice(1).trimStart();
  if (s.startsWith('<?xml')) {
    const closeIdx = s.indexOf('?>');
    if (closeIdx >= 0) {
      s = s.slice(closeIdx + 2).trimStart();
    }
  }
  while (s.startsWith('<!--')) {
    const endComment = s.indexOf('-->');
    if (endComment < 0) break;
    s = s.slice(endComment + 3).trimStart();
  }
  return s;
}

export function isOwlFunctionalSyntax(content: string, filenameOrFormat?: string): boolean {
  const head = content.slice(0, 16384);
  if (OWL_FUNCTIONAL_RE.test(head)) return true;
  if (filenameOrFormat && filenameOrFormat.toLowerCase().endsWith('.ofn')) return true;
  return false;
}

export function detectFormat(content: string, filenameOrFormat?: string): 'turtle' | 'manchester' | 'rdfxml' | 'jsonld' {
  const rawHead = content.slice(0, 65536).trim();
  const strippedXmlHead = stripLeadingXmlComments(rawHead);
  const contentLower = strippedXmlHead.slice(0, 16384).toLowerCase();
  const rawLower = rawHead.slice(0, 512).toLowerCase();

  // Content-first checks for unambiguous markers (handles >4 KB leading XML comments & DOCTYPE blocks)
  if (
    rawLower.startsWith('<?xml') ||
    contentLower.startsWith('<!doctype rdf:rdf') ||
    contentLower.includes('<rdf:rdf') ||
    contentLower.includes('<owl:ontology') ||
    contentLower.includes('<ontology ') ||
    contentLower.includes('xmlns:owl=') ||
    contentLower.includes('xmlns="http://www.w3.org/2002/07/owl#"')
  ) {
    return 'rdfxml';
  }
  if (
    contentLower.includes('"@context"') ||
    contentLower.includes('"@graph"') ||
    contentLower.includes('"@id"') ||
    contentLower.includes('"@type"') ||
    rawHead.startsWith('{') ||
    (rawHead.startsWith('[') && contentLower.includes('"@id"'))
  ) {
    return 'jsonld';
  }
  if (contentLower.includes('@prefix') || contentLower.includes('@base') || /\bprefix\s+[\w_-]*:\s*</i.test(contentLower)) {
    return 'turtle';
  }
  if (contentLower.includes('prefix:') || contentLower.includes('ontology:') || contentLower.includes('class:')) {
    return 'manchester';
  }

  // Fallback to filename extension
  if (filenameOrFormat) {
    const lower = filenameOrFormat.toLowerCase();
    if (lower.endsWith('.ttl') || lower === 'turtle') return 'turtle';
    if (lower.endsWith('.omn') || lower === 'manchester') return 'manchester';
    if (lower.endsWith('.rdf') || lower.endsWith('.xml') || lower === 'rdfxml') return 'rdfxml';
    if (lower.endsWith('.jsonld') || lower.endsWith('.json') || lower === 'jsonld') return 'jsonld';
    if (lower.endsWith('.owl')) return 'turtle';
  }

  return 'turtle';
}

export function parseOntology(content: string, filenameOrFormat?: string): Ontology {
  if (isOwlFunctionalSyntax(content, filenameOrFormat)) {
    throw new Error(
      'OWL Functional-Style Syntax (.ofn) is not supported directly. Convert or export the ontology to Turtle (.ttl), RDF/XML (.owl), JSON-LD (.jsonld), or Manchester Syntax (.omn).'
    );
  }

  const format = detectFormat(content, filenameOrFormat);

  if (format === 'turtle') {
    return parseTurtle(content);
  } else if (format === 'manchester') {
    return Ontology.fromManchester(content);
  } else if (format === 'rdfxml') {
    return parseRdfXml(content);
  } else if (format === 'jsonld') {
    return parseJsonLd(content);
  } else {
    throw new Error(`Parsing for format ${format} is not yet fully supported.`);
  }
}

