/**
 * Canonical CURIE formatting utility.
 * Ranks non-empty named prefixes ahead of the default empty prefix ("")
 * so cards, graph nodes, code headers, and result cells display
 * valid prefixed identifiers (e.g. `ex:Vessel`) rather than bare local names.
 */

export const STANDARD_PREFIX_FALLBACKS: Record<string, string> = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  owl: 'http://www.w3.org/2002/07/owl#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  dcterms: 'http://purl.org/dc/terms/',
  bfo: 'http://purl.obolibrary.org/obo/',
  cco: 'http://www.ontologyrepository.com/CommonCoreOntologies/',
};

export interface FormattedCurie {
  /** Prefix WITH trailing colon, e.g. 'ex:', ':' (if only default empty prefix matches), or '' (if unprefixed <iri>). */
  prefix: string;
  /** Prefix name WITHOUT colon, e.g. 'ex' or ''. */
  prefixName: string;
  /** Matched namespace URI, or '' if unprefixed. */
  namespaceUri: string;
  /** Local identifier name, e.g. 'Vessel', or full IRI if unprefixed. */
  localName: string;
  /** Valid prefixed CURIE or <IRI>, e.g. 'ex:Vessel', ':Vessel', or '<https://...>'. */
  curie: string;
  /** Original full IRI. */
  fullIri: string;
  /** True when matched a prefix (named or ':'), false when falling back to <iri>. */
  isPrefixed: boolean;
}

const OWL_NS = 'http://www.w3.org/2002/07/owl#';
const LOCAL_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

export function formatCurie(
  ontologyOrPrefixes:
    | { getPrefixes(): Record<string, string> }
    | Record<string, string>
    | null
    | undefined,
  iri: string
): FormattedCurie {
  if (iri === `${OWL_NS}Thing`) {
    return {
      prefix: 'owl:',
      prefixName: 'owl',
      namespaceUri: OWL_NS,
      localName: 'Thing',
      curie: 'owl:Thing',
      fullIri: iri,
      isPrefixed: true,
    };
  }
  if (iri === `${OWL_NS}Nothing`) {
    return {
      prefix: 'owl:',
      prefixName: 'owl',
      namespaceUri: OWL_NS,
      localName: 'Nothing',
      curie: 'owl:Nothing',
      fullIri: iri,
      isPrefixed: true,
    };
  }

  const ontologyPrefixes: Record<string, string> = ontologyOrPrefixes
    ? typeof (ontologyOrPrefixes as { getPrefixes?: unknown }).getPrefixes === 'function'
      ? (ontologyOrPrefixes as { getPrefixes(): Record<string, string> }).getPrefixes()
      : (ontologyOrPrefixes as Record<string, string>)
    : {};

  interface Candidate {
    pfx: string;
    nsUri: string;
    local: string;
    fromOntology: boolean;
  }

  const namedCandidates: Candidate[] = [];
  let defaultCandidate: Candidate | null = null;

  const consider = (pfx: string, nsUri: string, fromOntology: boolean) => {
    if (!nsUri || !iri.startsWith(nsUri)) return;
    const local = iri.slice(nsUri.length);
    if (!LOCAL_NAME_RE.test(local)) return;
    if (pfx === '') {
      if (!defaultCandidate || nsUri.length > defaultCandidate.nsUri.length) {
        defaultCandidate = { pfx: '', nsUri, local, fromOntology };
      }
      return;
    }
    namedCandidates.push({ pfx, nsUri, local, fromOntology });
  };

  for (const [pfx, nsUri] of Object.entries(ontologyPrefixes)) {
    consider(pfx, nsUri, true);
  }
  for (const [pfx, nsUri] of Object.entries(STANDARD_PREFIX_FALLBACKS)) {
    if (Object.prototype.hasOwnProperty.call(ontologyPrefixes, pfx)) continue;
    consider(pfx, nsUri, false);
  }

  if (namedCandidates.length > 0) {
    const OBO_NS = 'http://purl.obolibrary.org/obo/';
    namedCandidates.sort((a, b) => {
      if (b.nsUri.length !== a.nsUri.length) return b.nsUri.length - a.nsUri.length;
      if (a.fromOntology !== b.fromOntology) return a.fromOntology ? -1 : 1;
      if (a.nsUri === OBO_NS && b.nsUri === OBO_NS) {
        const preferred = a.local.startsWith('IAO_') ? 'obo' : a.local.startsWith('BFO_') ? 'bfo' : null;
        if (preferred) {
          if (a.pfx === preferred && b.pfx !== preferred) return -1;
          if (b.pfx === preferred && a.pfx !== preferred) return 1;
        }
      }
      if (a.pfx.length !== b.pfx.length) return a.pfx.length - b.pfx.length;
      return a.pfx.localeCompare(b.pfx);
    });
    const best = namedCandidates[0];
    return {
      prefix: `${best.pfx}:`,
      prefixName: best.pfx,
      namespaceUri: best.nsUri,
      localName: best.local,
      curie: `${best.pfx}:${best.local}`,
      fullIri: iri,
      isPrefixed: true,
    };
  }

  if (defaultCandidate !== null) {
    const dc = defaultCandidate as Candidate;
    return {
      prefix: ':',
      prefixName: '',
      namespaceUri: dc.nsUri,
      localName: dc.local,
      curie: `:${dc.local}`,
      fullIri: iri,
      isPrefixed: true,
    };
  }

  return {
    prefix: '',
    prefixName: '',
    namespaceUri: '',
    localName: iri,
    curie: `<${iri}>`,
    fullIri: iri,
    isPrefixed: false,
  };
}
