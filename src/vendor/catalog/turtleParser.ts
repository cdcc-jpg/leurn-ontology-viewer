import {
  Ontology,
  ClassExpression,
  DatatypeFacet,
  DatatypeFacetKind,
  Literal,
  AnnotationAssertionAxiom
} from '@leurn/core';

interface Triple {
  s: string;
  p: string;
  o: string;
  oType: 'uri' | 'bnode' | 'literal';
  lang?: string;
  datatype?: string;
}

export function parseTurtle(content: string, defaultBase = 'http://example.org/ontology#'): Ontology {
  const triples: Triple[] = [];
  const prefixes: Record<string, string> = Object.assign(Object.create(null), {
    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
    owl: 'http://www.w3.org/2002/07/owl#',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    skos: 'http://www.w3.org/2004/02/skos/core#'
  });
  let base = defaultBase;

  let pos = 0;
  let bnodeCounter = 0;
  function getBNode() { return `_:b${bnodeCounter++}`; }

  function skipWs() {
    while (pos < content.length) {
      if (/\s/.test(content[pos])) pos++;
      else if (content[pos] === '#') {
        while (pos < content.length && content[pos] !== '\n' && content[pos] !== '\r') pos++;
      }
      else break;
    }
  }

  function peek(str: string): boolean {
    if (content.startsWith(str, pos)) return true;
    return false;
  }

  function expect(str: string) {
    if (!peek(str)) throw new Error(`Expected ${str} at ${pos}`);
    pos += str.length;
  }

  function readUntil(chars: string): string {
    let start = pos;
    while (pos < content.length && !chars.includes(content[pos])) pos++;
    return content.substring(start, pos);
  }

  function resolveIri(iri: string): string {
    if (iri.startsWith('<') && iri.endsWith('>')) {
      const inner = iri.slice(1, -1);
      if (inner.includes(':')) return inner;
      return base + inner;
    }
    const colon = iri.indexOf(':');
    if (colon >= 0) {
      const pfx = iri.substring(0, colon);
      const loc = iri.substring(colon + 1);
      if (pfx === '_' && loc) return iri; // bnode
      if (Object.prototype.hasOwnProperty.call(prefixes, pfx)) return prefixes[pfx] + loc;
    }
    return base + iri;
  }

  function parseIriOrPName(): string {
    if (pos >= content.length) {
      throw new Error(`Unexpected end of input while parsing IRI or prefixed name at ${pos}`);
    }
    if (content[pos] === '<') {
      const start = pos;
      pos++;
      while (pos < content.length && content[pos] !== '>') pos++;
      if (pos >= content.length || content[pos] !== '>') {
        throw new Error(`Unterminated IRI reference starting at ${start}`);
      }
      pos++;
      return resolveIri(content.substring(start, pos));
    } else {
      const start = pos;
      while (pos < content.length && !/[\s;,\.\[\]\(\)<>{}]/.test(content[pos])) {
        pos++;
      }
      if (pos === start) {
        throw new Error(`Unexpected token '${content[pos] ?? 'EOF'}' at position ${pos}`);
      }
      return resolveIri(content.substring(start, pos));
    }
  }

  function parseLiteral(): { val: string; type: 'literal'; lang?: string; datatype?: string } {
    let quote = content[pos];
    let isLong = false;
    if (content.startsWith('"""', pos) || content.startsWith("'''", pos)) {
      isLong = true;
      quote = content.substring(pos, pos + 3);
      pos += 3;
    } else {
      pos++;
    }

    let val = '';
    while (pos < content.length) {
      if (isLong && content.startsWith(quote, pos)) {
        pos += 3;
        break;
      } else if (!isLong && content[pos] === quote) {
        pos++;
        break;
      }
      if (content[pos] === '\\') {
        pos++;
        if (pos >= content.length) {
          throw new Error(`Unterminated escape sequence in string literal at ${pos}`);
        }
        val += content[pos++];
      } else {
        val += content[pos++];
      }
    }

    let lang, datatype;
    if (pos < content.length && content[pos] === '@') {
      pos++;
      lang = '';
      while (pos < content.length && /[a-zA-Z0-9-]/.test(content[pos])) lang += content[pos++];
    } else if (pos < content.length && content.startsWith('^^', pos)) {
      pos += 2;
      datatype = parseIriOrPName();
    }
    return { val, type: 'literal', lang, datatype };
  }

  function parseNode(): string | { val: string; type: 'literal'; lang?: string; datatype?: string } {
    if (pos >= content.length) {
      throw new Error(`Unexpected end of input while parsing node at ${pos}`);
    }
    const startPos = pos;
    let result: string | { val: string; type: 'literal'; lang?: string; datatype?: string };
    if (content[pos] === '"' || content[pos] === "'") {
      result = parseLiteral();
    } else if (content[pos] === '[') {
      pos++;
      skipWs();
      const bnode = getBNode();
      if (pos < content.length && content[pos] === ']') {
        pos++;
        return bnode;
      }
      parsePredicateObjectList(bnode);
      skipWs();
      expect(']');
      result = bnode;
    } else if (content[pos] === '(') {
      pos++;
      skipWs();
      const elements = [];
      while (pos < content.length && content[pos] !== ')') {
        const before = pos;
        elements.push(parseNode());
        if (pos === before) {
          throw new Error(`Parser failed to advance inside collection at ${pos}`);
        }
        skipWs();
      }
      if (pos >= content.length || content[pos] !== ')') {
        throw new Error(`Unterminated collection starting at ${startPos}`);
      }
      pos++;
      if (elements.length === 0) return resolveIri('rdf:nil');

      const firstBnode = getBNode();
      let curr = firstBnode;
      for (let i = 0; i < elements.length; i++) {
        const el = elements[i];
        addTriple(curr, resolveIri('rdf:first'), el);
        if (i < elements.length - 1) {
          const next = getBNode();
          addTriple(curr, resolveIri('rdf:rest'), next);
          curr = next;
        } else {
          addTriple(curr, resolveIri('rdf:rest'), resolveIri('rdf:nil'));
        }
      }
      result = firstBnode;
    } else if (/[-+0-9]/.test(content[pos])) {
      // number literal
      let str = '';
      while (pos < content.length && /[-+0-9.eE]/.test(content[pos])) {
        str += content[pos++];
      }
      result = { val: str, type: 'literal', datatype: resolveIri('xsd:decimal') };
    } else if (content.startsWith('true', pos) || content.startsWith('false', pos)) {
      const str = content.startsWith('true', pos) ? 'true' : 'false';
      pos += str.length;
      result = { val: str, type: 'literal', datatype: resolveIri('xsd:boolean') };
    } else {
      result = parseIriOrPName();
    }
    if (pos === startPos) {
      throw new Error(`Unexpected token '${content[pos] ?? 'EOF'}' at position ${pos}`);
    }
    return result;
  }

  function addTriple(s: string, p: string, o: string | { val: string; type: 'literal'; lang?: string; datatype?: string }) {
    if (typeof o === 'string') {
      const type = o.startsWith('_:') ? 'bnode' : 'uri';
      triples.push({ s, p, o, oType: type });
    } else {
      triples.push({ s, p, o: o.val, oType: 'literal', lang: o.lang, datatype: o.datatype });
    }
  }

  function parsePredicateObjectList(subject: string) {
    while (pos < content.length) {
      skipWs();
      if (pos >= content.length || content[pos] === '.' || content[pos] === ']' || content[pos] === '}') break;

      const predStart = pos;
      let predicate;
      if (content[pos] === 'a' && pos + 1 < content.length && /\s/.test(content[pos + 1])) {
        predicate = resolveIri('rdf:type');
        pos++;
      } else {
        predicate = parseIriOrPName();
      }

      while (pos < content.length) {
        skipWs();
        const objStart = pos;
        const object = parseNode();
        if (pos === objStart) {
          throw new Error(`Parser failed to advance while parsing object at ${pos}`);
        }
        addTriple(subject, predicate, object);

        skipWs();
        if (pos < content.length && content[pos] === ',') {
          pos++;
          continue;
        } else {
          break;
        }
      }
      skipWs();
      if (pos === predStart) {
        throw new Error(`Parser failed to advance inside predicate-object list at ${pos}`);
      }
      if (pos < content.length && content[pos] === ';') {
        pos++;
        continue;
      } else {
        break;
      }
    }
  }

  // Pre-load common prefixes
  prefixes['rdf'] = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
  prefixes['rdfs'] = 'http://www.w3.org/2000/01/rdf-schema#';
  prefixes['owl'] = 'http://www.w3.org/2002/07/owl#';
  prefixes['xsd'] = 'http://www.w3.org/2001/XMLSchema#';
  prefixes['skos'] = 'http://www.w3.org/2004/02/skos/core#';

  while (pos < content.length) {
    skipWs();
    if (pos >= content.length) break;

    if (peek('@prefix') || peek('PREFIX') || peek('prefix')) {
      const isAt = peek('@');
      if (isAt) pos += 7; else pos += 6;
      skipWs();
      const pfx = readUntil(':');
      if (pos >= content.length || content[pos] !== ':') {
        throw new Error(`Expected ':' in prefix declaration at ${pos}`);
      }
      pos++; // skip ':'
      skipWs();
      let uri = parseIriOrPName();
      if (uri.startsWith('<') && uri.endsWith('>')) uri = uri.slice(1, -1);
      prefixes[pfx] = uri;
      skipWs();
      if (isAt && pos < content.length && content[pos] === '.') pos++;
    } else if (peek('@base') || peek('BASE') || peek('base')) {
      const isAt = peek('@');
      if (isAt) pos += 5; else pos += 4;
      skipWs();
      base = parseIriOrPName();
      if (base.startsWith('<') && base.endsWith('>')) base = base.slice(1, -1);
      skipWs();
      if (isAt && pos < content.length && content[pos] === '.') pos++;
    } else {
      const stmtStart = pos;
      const subject = parseNode() as string;
      parsePredicateObjectList(subject);
      skipWs();
      if (pos < content.length && content[pos] === '.') pos++;
      if (pos === stmtStart) {
        throw new Error(`Unexpected token '${content[pos] ?? 'EOF'}' at position ${pos}`);
      }
    }
  }

  // Index triples by subject once to avoid O(N^2) scans during axiom extraction
  const triplesBySubject = new Map<string, Triple[]>();
  const skosBroaderIri = prefixes.skos + 'broader';
  const skosNarrowerIri = prefixes.skos + 'narrower';
  const skosHierarchyNodes = new Set<string>();
  for (const t of triples) {
    let bucket = triplesBySubject.get(t.s);
    if (!bucket) {
      bucket = [];
      triplesBySubject.set(t.s, bucket);
    }
    bucket.push(t);
    if (t.p === skosBroaderIri || t.p === skosNarrowerIri) {
      skosHierarchyNodes.add(t.s);
      skosHierarchyNodes.add(t.o);
    }
  }
  const getSubjectTriples = (s: string): Triple[] => triplesBySubject.get(s) ?? [];
  const findSubjectTriple = (s: string, p: string): Triple | undefined =>
    triplesBySubject.get(s)?.find((tr) => tr.p === p);

  // Determine ontology IRI from triples (first rdf:type owl:Ontology)
  let ontologyIri = base;
  const ontologyHeaderIris = new Set<string>();
  for (const t of triples) {
    if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'Ontology') {
      ontologyHeaderIris.add(t.s);
      if (ontologyIri === base) {
        ontologyIri = t.s;
      }
    }
  }
  const ontology = new Ontology(ontologyIri);
  if (!prefixes['']) {
    ontology.removePrefix('');
  }
  for (const [pfx, uri] of Object.entries(prefixes)) {
    ontology.setPrefix(pfx, uri);
  }

  function getList(head: string): string[] {
    const list: string[] = [];
    const visited = new Set<string>();
    const rdfFirst = prefixes.rdf + 'first';
    const rdfRest = prefixes.rdf + 'rest';
    const rdfNil = prefixes.rdf + 'nil';
    let curr: string | undefined = head;
    while (curr && curr !== rdfNil && !visited.has(curr)) {
      visited.add(curr);
      const first = findSubjectTriple(curr, rdfFirst);
      if (first) list.push(first.o);
      const rest = findSubjectTriple(curr, rdfRest);
      curr = rest ? rest.o : rdfNil;
    }
    return list;
  }

  // Track all entity types per IRI to support OWL 2 DL punning
  const entityTypes = new Map<string, Set<string>>();
  const recordEntityType = (
    iri: string,
    type: 'Class' | 'ObjectProperty' | 'DataProperty' | 'AnnotationProperty' | 'NamedIndividual' | 'Datatype'
  ) => {
    if (!entityTypes.has(iri)) {
      entityTypes.set(iri, new Set());
    }
    entityTypes.get(iri)!.add(type);
    ontology.addEntity({ type, iri } as any);
  };

  // Pass 1: Convert explicit rdf:type triples to entities
  for (const t of triples) {
    if (t.p === prefixes.rdf + 'type') {
      if ((t.o === prefixes.owl + 'Class' || t.o === prefixes.rdfs + 'Class') && !t.s.startsWith('_:')) {
        recordEntityType(t.s, 'Class');
      } else if (t.o === prefixes.rdfs + 'Datatype' && !t.s.startsWith('_:')) {
        recordEntityType(t.s, 'Datatype');
      } else if (t.o === prefixes.owl + 'ObjectProperty') {
        recordEntityType(t.s, 'ObjectProperty');
      } else if (t.o === prefixes.owl + 'DatatypeProperty') {
        recordEntityType(t.s, 'DataProperty');
      } else if (t.o === prefixes.owl + 'AnnotationProperty') {
        recordEntityType(t.s, 'AnnotationProperty');
      } else if (t.o === prefixes.owl + 'NamedIndividual') {
        recordEntityType(t.s, 'NamedIndividual');
      } else if (t.o === prefixes.skos + 'ConceptScheme') {
        recordEntityType(t.s, 'Class');
      } else if (t.o === prefixes.skos + 'Concept') {
        if (!ontology.hasEntity(prefixes.skos + 'Concept')) {
          recordEntityType(prefixes.skos + 'Concept', 'Class');
        }
        const hasBroaderOrNarrower = skosHierarchyNodes.has(t.s);
        if (hasBroaderOrNarrower || ontology.hasClass(t.s)) {
          recordEntityType(t.s, 'Class');
        } else {
          recordEntityType(t.s, 'NamedIndividual');
        }
      } else if (
        !t.s.startsWith('_:') &&
        !t.o.startsWith(prefixes.owl) &&
        !t.o.startsWith(prefixes.rdfs) &&
        !t.o.startsWith(prefixes.rdf)
      ) {
        recordEntityType(t.s, 'NamedIndividual');
      }
    } else if (t.p === prefixes.owl + 'imports') {
      ontology.addImport(t.o);
    }
  }

  const isBuiltInVocab = (iri: string): boolean =>
    iri.startsWith('_:') ||
    iri.startsWith(prefixes.owl) ||
    iri.startsWith(prefixes.rdf) ||
    iri.startsWith(prefixes.rdfs) ||
    iri.startsWith(prefixes.xsd) ||
    iri.startsWith(prefixes.skos);

  const isAnnotationPredicate = (p: string): boolean =>
    p === prefixes.rdfs + 'label' ||
    p === prefixes.rdfs + 'comment' ||
    p === prefixes.rdfs + 'seeAlso' ||
    p === prefixes.rdfs + 'isDefinedBy' ||
    p === prefixes.owl + 'deprecated' ||
    p === prefixes.owl + 'versionInfo' ||
    p === prefixes.owl + 'priorVersion' ||
    p === prefixes.owl + 'backwardCompatibleWith' ||
    p === prefixes.owl + 'incompatibleWith' ||
    p === prefixes.skos + 'prefLabel' ||
    p === prefixes.skos + 'altLabel' ||
    p === prefixes.skos + 'definition' ||
    p === prefixes.skos + 'notation' ||
    p === prefixes.skos + 'scopeNote' ||
    p === prefixes.skos + 'example' ||
    p === 'http://purl.obolibrary.org/obo/IAO_0000115' ||
    p === 'http://purl.obolibrary.org/obo/IAO_0000600' ||
    p === 'http://purl.obolibrary.org/obo/IAO_0000111' ||
    p === 'http://purl.obolibrary.org/obo/IAO_0000112' ||
    p === 'http://www.w3.org/ns/prov#definition' ||
    p.startsWith('http://purl.org/dc/terms/') ||
    p.startsWith('http://purl.org/dc/elements/1.1/') ||
    p.includes('description') ||
    p.startsWith('http://www.w3.org/ns/shacl#') ||
    Boolean(entityTypes.get(p)?.has('AnnotationProperty')) ||
    ontology.hasAnnotationProperty(p);

  const isDatatypeNode = (node: string): boolean => {
    if (node.startsWith('_:')) {
      return getSubjectTriples(node).some(
        tr =>
          (tr.p === prefixes.rdf + 'type' && tr.o === prefixes.rdfs + 'Datatype') ||
          tr.p === prefixes.owl + 'onDatatype' ||
          tr.p === prefixes.owl + 'withRestrictions'
      );
    }
    return (
      node.startsWith(prefixes.xsd) ||
      node === prefixes.rdfs + 'Literal' ||
      node === prefixes.rdf + 'PlainLiteral' ||
      node === prefixes.rdf + 'langString' ||
      node === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#XMLLiteral' ||
      node === 'http://www.w3.org/2002/07/owl#real' ||
      node === 'http://www.w3.org/2002/07/owl#rational' ||
      Boolean(entityTypes.get(node)?.has('Datatype'))
    );
  };

  // Pre-scan implicit DataProperty cues before Pass 2 so restrictions and domains/ranges classify accurately
  for (const t of triples) {
    if (
      t.p === prefixes.rdfs + 'range' &&
      !isBuiltInVocab(t.s) &&
      !isAnnotationPredicate(t.s) &&
      isDatatypeNode(t.o)
    ) {
      recordEntityType(t.s, 'DataProperty');
    } else if (t.s.startsWith('_:') && t.p === prefixes.owl + 'onProperty' && !isBuiltInVocab(t.o)) {
      const rProps = getSubjectTriples(t.s);
      const hasDataSignature = rProps.some(
        tr =>
          tr.p === prefixes.owl + 'onDataRange' ||
          (tr.p === prefixes.owl + 'hasValue' && tr.oType === 'literal') ||
          ((tr.p === prefixes.owl + 'someValuesFrom' || tr.p === prefixes.owl + 'allValuesFrom') &&
            isDatatypeNode(tr.o))
      );
      if (hasDataSignature && !entityTypes.get(t.o)?.has('AnnotationProperty')) {
        recordEntityType(t.o, 'DataProperty');
      }
    } else if (
      !t.s.startsWith('_:') &&
      !ontologyHeaderIris.has(t.s) &&
      !isBuiltInVocab(t.p) &&
      !isAnnotationPredicate(t.p) &&
      t.oType === 'literal'
    ) {
      recordEntityType(t.p, 'DataProperty');
    }
  }

  // Propagate DataProperty across rdfs:subPropertyOf when unambiguous
  let dpChanged = true;
  while (dpChanged) {
    dpChanged = false;
    for (const t of triples) {
      if (t.p !== prefixes.rdfs + 'subPropertyOf') continue;
      const sIsData = entityTypes.get(t.s)?.has('DataProperty');
      const oIsData = entityTypes.get(t.o)?.has('DataProperty');
      if (sIsData && !oIsData && !isBuiltInVocab(t.o) && !entityTypes.get(t.o)?.has('ObjectProperty')) {
        recordEntityType(t.o, 'DataProperty');
        dpChanged = true;
      } else if (oIsData && !sIsData && !isBuiltInVocab(t.s) && !entityTypes.get(t.s)?.has('ObjectProperty')) {
        recordEntityType(t.s, 'DataProperty');
        dpChanged = true;
      }
    }
  }

  const isDataProperty = (iri: string): boolean =>
    Boolean(entityTypes.get(iri)?.has('DataProperty') || ontology.hasDataProperty(iri));

  const xsdFacetPreds: Record<string, DatatypeFacetKind> = Object.assign(Object.create(null), {
    [prefixes.xsd + 'minInclusive']: 'minInclusive',
    [prefixes.xsd + 'maxInclusive']: 'maxInclusive',
    [prefixes.xsd + 'minExclusive']: 'minExclusive',
    [prefixes.xsd + 'maxExclusive']: 'maxExclusive',
  });

  function parseDataRangeNode(node: string): { datatype: string; facets?: DatatypeFacet[] } | null {
    if (!node.startsWith('_:')) {
      if (isDatatypeNode(node)) {
        return { datatype: node };
      }
      return null;
    }

    const bProps = getSubjectTriples(node);
    const bType = bProps.find(t => t.p === prefixes.rdf + 'type')?.o;
    const onDt = bProps.find(t => t.p === prefixes.owl + 'onDatatype')?.o;
    const withRestr = bProps.find(t => t.p === prefixes.owl + 'withRestrictions')?.o;

    if (bType !== prefixes.rdfs + 'Datatype' && !onDt && !withRestr) {
      return null;
    }

    const facets: DatatypeFacet[] = [];
    if (withRestr) {
      const facetNodes = getList(withRestr);
      for (const fNode of facetNodes) {
        const fTriples = getSubjectTriples(fNode);
        for (const ft of fTriples) {
          const kind = Object.prototype.hasOwnProperty.call(xsdFacetPreds, ft.p)
            ? xsdFacetPreds[ft.p]
            : undefined;
          if (kind) {
            const lit: Literal = {
              value: ft.o,
              ...(ft.datatype ? { datatype: ft.datatype } : {}),
              ...(ft.lang ? { language: ft.lang } : {}),
            };
            facets.push({ facet: kind, value: lit });
          }
        }
      }
    }

    return {
      datatype: onDt || prefixes.rdfs + 'Literal',
      ...(facets.length > 0 ? { facets } : {}),
    };
  }

  // Helper to construct ClassExpressions (runs after Pass 1 so entityTypes & isDataProperty are populated)
  function getClassExpr(node: string): ClassExpression {
    if (!node.startsWith('_:')) {
      return { type: 'Class', iri: node };
    }

    const props = getSubjectTriples(node);
    const type = props.find(t => t.p === prefixes.rdf + 'type')?.o;
    const onProp = props.find(t => t.p === prefixes.owl + 'onProperty')?.o;

    if (type === prefixes.owl + 'Restriction' || onProp) {
      const propIri = onProp || '';
      const propIsData = propIri ? isDataProperty(propIri) : false;

      const someVal = props.find(t => t.p === prefixes.owl + 'someValuesFrom');
      if (someVal) {
        const dr = parseDataRangeNode(someVal.o);
        if (dr || propIsData) {
          if (propIri && !isBuiltInVocab(propIri) && !ontology.hasDataProperty(propIri)) {
            recordEntityType(propIri, 'DataProperty');
          }
          return {
            type: 'DataSomeValuesFrom',
            property: propIri,
            filler: dr ? dr.datatype : someVal.o,
            ...(dr?.facets ? { facets: dr.facets } : {}),
          };
        }
        return { type: 'ObjectSomeValuesFrom', property: propIri, filler: getClassExpr(someVal.o) };
      }

      const allVal = props.find(t => t.p === prefixes.owl + 'allValuesFrom');
      if (allVal) {
        const dr = parseDataRangeNode(allVal.o);
        if (dr || propIsData) {
          if (propIri && !isBuiltInVocab(propIri) && !ontology.hasDataProperty(propIri)) {
            recordEntityType(propIri, 'DataProperty');
          }
          return {
            type: 'DataAllValuesFrom',
            property: propIri,
            filler: dr ? dr.datatype : allVal.o,
            ...(dr?.facets ? { facets: dr.facets } : {}),
          };
        }
        return { type: 'ObjectAllValuesFrom', property: propIri, filler: getClassExpr(allVal.o) };
      }

      const hasVal = props.find(t => t.p === prefixes.owl + 'hasValue');
      if (hasVal) {
        if (hasVal.oType === 'literal') {
          if (propIri && !isBuiltInVocab(propIri) && !ontology.hasDataProperty(propIri)) {
            recordEntityType(propIri, 'DataProperty');
          }
          const lit: Literal = {
            value: hasVal.o,
            ...(hasVal.datatype ? { datatype: hasVal.datatype } : {}),
            ...(hasVal.lang ? { language: hasVal.lang } : {}),
          };
          return { type: 'DataHasValue', property: propIri, value: lit };
        }
        return { type: 'ObjectHasValue', property: propIri, value: hasVal.o };
      }

      const hasSelf = props.find(t => t.p === prefixes.owl + 'hasSelf');
      if (hasSelf && (hasSelf.o === 'true' || hasSelf.o === '1')) {
        return { type: 'ObjectHasSelf', property: propIri };
      }

      const onClassNode = props.find(t => t.p === prefixes.owl + 'onClass')?.o;
      const onDataRangeNode = props.find(t => t.p === prefixes.owl + 'onDataRange')?.o;
      const isDataCard = Boolean(onDataRangeNode || (propIsData && !onClassNode));
      const dataFiller = onDataRangeNode
        ? parseDataRangeNode(onDataRangeNode)?.datatype ?? onDataRangeNode
        : undefined;
      const objFiller = onClassNode ? getClassExpr(onClassNode) : undefined;

      const minCard = props.find(
        t => t.p === prefixes.owl + 'minCardinality' || t.p === prefixes.owl + 'minQualifiedCardinality'
      );
      if (minCard) {
        const cardinality = parseInt(minCard.o, 10);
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

      const maxCard = props.find(
        t => t.p === prefixes.owl + 'maxCardinality' || t.p === prefixes.owl + 'maxQualifiedCardinality'
      );
      if (maxCard) {
        const cardinality = parseInt(maxCard.o, 10);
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

      const exactCard = props.find(
        t => t.p === prefixes.owl + 'cardinality' || t.p === prefixes.owl + 'qualifiedCardinality'
      );
      if (exactCard) {
        const cardinality = parseInt(exactCard.o, 10);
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

    const intersection = props.find(t => t.p === prefixes.owl + 'intersectionOf');
    if (intersection) {
      const list = getList(intersection.o);
      return { type: 'ObjectIntersectionOf', operands: list.map(getClassExpr) };
    }

    const union = props.find(t => t.p === prefixes.owl + 'unionOf');
    if (union) {
      const list = getList(union.o);
      return { type: 'ObjectUnionOf', operands: list.map(getClassExpr) };
    }

    const complement = props.find(t => t.p === prefixes.owl + 'complementOf');
    if (complement) {
      return { type: 'ObjectComplementOf', operand: getClassExpr(complement.o) };
    }

    const oneOf = props.find(t => t.p === prefixes.owl + 'oneOf');
    if (oneOf) {
      const list = getList(oneOf.o);
      return { type: 'ObjectOneOf', individuals: list };
    }

    return { type: 'Class', iri: node };
  }

  // Second pass for axioms
  for (const t of triples) {
    if (ontologyHeaderIris.has(t.s) && !ontology.hasEntity(t.s)) {
      continue;
    }
    if (t.p === prefixes.rdfs + 'subClassOf') {
      if (!t.s.startsWith('_:')) {
        if (!isBuiltInVocab(t.s) && !ontology.hasClass(t.s)) {
          recordEntityType(t.s, 'Class');
        }
        if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
          recordEntityType(t.o, 'Class');
        }
        ontology.addAxiom({
          type: 'SubClassOf',
          subClass: getClassExpr(t.s),
          superClass: getClassExpr(t.o)
        } as any);
      }
    } else if (t.p === prefixes.skos + 'broader') {
      ontology.addAxiom({
        type: 'SubClassOf',
        subClass: { type: 'Class', iri: t.s },
        superClass: { type: 'Class', iri: t.o }
      } as any);
      if (!ontology.hasClass(t.s)) recordEntityType(t.s, 'Class');
      if (!ontology.hasClass(t.o)) recordEntityType(t.o, 'Class');
    } else if (t.p === prefixes.owl + 'equivalentClass') {
      if (!isBuiltInVocab(t.s) && !ontology.hasClass(t.s)) {
        recordEntityType(t.s, 'Class');
      }
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
        recordEntityType(t.o, 'Class');
      }
      ontology.addAxiom({
        type: 'EquivalentClasses',
        classExpressions: [getClassExpr(t.s), getClassExpr(t.o as string)]
      } as any);
    } else if (t.p === prefixes.owl + 'disjointWith') {
      if (!isBuiltInVocab(t.s) && !ontology.hasClass(t.s)) {
        recordEntityType(t.s, 'Class');
      }
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
        recordEntityType(t.o, 'Class');
      }
      ontology.addAxiom({
        type: 'DisjointClasses',
        classExpressions: [getClassExpr(t.s), getClassExpr(t.o as string)]
      } as any);
    } else if (t.p === prefixes.rdfs + 'subPropertyOf') {
      if (isDataProperty(t.s) || isDataProperty(t.o)) {
        if (!isBuiltInVocab(t.s) && !ontology.hasDataProperty(t.s)) recordEntityType(t.s, 'DataProperty');
        if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasDataProperty(t.o)) recordEntityType(t.o, 'DataProperty');
        ontology.addAxiom({
          type: 'SubDataPropertyOf',
          subProperty: t.s,
          superProperty: t.o
        } as any);
      } else {
        if (!isBuiltInVocab(t.s) && !ontology.hasObjectProperty(t.s)) recordEntityType(t.s, 'ObjectProperty');
        if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasObjectProperty(t.o)) recordEntityType(t.o, 'ObjectProperty');
        ontology.addAxiom({
          type: 'SubObjectPropertyOf',
          subProperty: t.s,
          superProperty: t.o
        } as any);
      }
    } else if (t.p === prefixes.rdfs + 'domain') {
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
        recordEntityType(t.o, 'Class');
      }
      if (isDataProperty(t.s)) {
        if (!isBuiltInVocab(t.s) && !ontology.hasDataProperty(t.s)) recordEntityType(t.s, 'DataProperty');
        ontology.addAxiom({
          type: 'DataPropertyDomain',
          property: t.s,
          domain: getClassExpr(t.o as string)
        } as any);
      } else {
        if (!isBuiltInVocab(t.s) && !ontology.hasObjectProperty(t.s)) recordEntityType(t.s, 'ObjectProperty');
        ontology.addAxiom({
          type: 'ObjectPropertyDomain',
          property: t.s,
          domain: getClassExpr(t.o as string)
        } as any);
      }
    } else if (t.p === prefixes.rdfs + 'range') {
      if (isDataProperty(t.s)) {
        if (!isBuiltInVocab(t.s) && !ontology.hasDataProperty(t.s)) recordEntityType(t.s, 'DataProperty');
        ontology.addAxiom({
          type: 'DataPropertyRange',
          property: t.s,
          range: t.o as string
        } as any);
      } else {
        if (!isBuiltInVocab(t.s) && !ontology.hasObjectProperty(t.s)) recordEntityType(t.s, 'ObjectProperty');
        if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
          recordEntityType(t.o, 'Class');
        }
        ontology.addAxiom({
          type: 'ObjectPropertyRange',
          property: t.s,
          range: getClassExpr(t.o as string)
        } as any);
      }
    } else if (t.p === prefixes.owl + 'inverseOf') {
      if (!isBuiltInVocab(t.s) && !ontology.hasObjectProperty(t.s)) recordEntityType(t.s, 'ObjectProperty');
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasObjectProperty(t.o)) recordEntityType(t.o, 'ObjectProperty');
      ontology.addAxiom({
        type: 'InverseObjectProperties',
        property1: t.s,
        property2: t.o
      } as any);
    } else if (t.p === prefixes.owl + 'equivalentProperty') {
      const asData = isDataProperty(t.s) || (typeof t.o === 'string' && isDataProperty(t.o));
      const propKind = asData ? 'DataProperty' : 'ObjectProperty';
      if (!isBuiltInVocab(t.s) && !(asData ? ontology.hasDataProperty(t.s) : ontology.hasObjectProperty(t.s))) {
        recordEntityType(t.s, propKind);
      }
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !(asData ? ontology.hasDataProperty(t.o) : ontology.hasObjectProperty(t.o))) {
        recordEntityType(t.o, propKind);
      }
      ontology.addAxiom({
        type: asData ? 'EquivalentDataProperties' : 'EquivalentObjectProperties',
        properties: [t.s, t.o as string]
      } as any);
    } else if (t.p === prefixes.owl + 'propertyDisjointWith') {
      const asData = isDataProperty(t.s) || (typeof t.o === 'string' && isDataProperty(t.o));
      const propKind = asData ? 'DataProperty' : 'ObjectProperty';
      if (!isBuiltInVocab(t.s) && !(asData ? ontology.hasDataProperty(t.s) : ontology.hasObjectProperty(t.s))) {
        recordEntityType(t.s, propKind);
      }
      if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !(asData ? ontology.hasDataProperty(t.o) : ontology.hasObjectProperty(t.o))) {
        recordEntityType(t.o, propKind);
      }
      ontology.addAxiom({
        type: asData ? 'DisjointDataProperties' : 'DisjointObjectProperties',
        properties: [t.s, t.o as string]
      } as any);
    } else if (t.p === prefixes.owl + 'propertyChainAxiom') {
      if (!isBuiltInVocab(t.s) && !ontology.hasObjectProperty(t.s)) recordEntityType(t.s, 'ObjectProperty');
      const chain = getList(t.o);
      if (chain.length > 0) {
        ontology.addAxiom({
          type: 'SubPropertyChainOf',
          chain,
          superProperty: t.s
        } as any);
      }
    } else if (t.p === prefixes.owl + 'hasKey') {
      if (!isBuiltInVocab(t.s) && !ontology.hasClass(t.s)) recordEntityType(t.s, 'Class');
      const keyProps = getList(t.o);
      if (keyProps.length > 0) {
        const objectProperties = keyProps.filter((p) => ontology.hasObjectProperty(p));
        const dataProperties = keyProps.filter((p) => ontology.hasDataProperty(p));
        ontology.addAxiom({
          type: 'HasKey',
          classExpression: getClassExpr(t.s),
          properties: keyProps,
          ...(objectProperties.length > 0 ? { objectProperties } : {}),
          ...(dataProperties.length > 0 ? { dataProperties } : {}),
        } as any);
      }
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'AllDisjointClasses') {
      const membersNode = findSubjectTriple(t.s, prefixes.owl + 'members')?.o;
      if (membersNode) {
        const members = getList(membersNode);
        if (members.length >= 2) {
          ontology.addAxiom({
            type: 'DisjointClasses',
            classExpressions: members.map(getClassExpr)
          } as any);
        }
      }
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'NegativePropertyAssertion') {
      const source = findSubjectTriple(t.s, prefixes.owl + 'sourceIndividual')?.o;
      const prop = findSubjectTriple(t.s, prefixes.owl + 'assertionProperty')?.o;
      const targetInd = findSubjectTriple(t.s, prefixes.owl + 'targetIndividual')?.o;
      const targetValTriple = findSubjectTriple(t.s, prefixes.owl + 'targetValue');
      if (source && prop && targetValTriple) {
        if (!isBuiltInVocab(source) && !ontology.hasEntity(source)) {
          recordEntityType(source, 'NamedIndividual');
        }
        if (!isBuiltInVocab(prop) && !ontology.hasDataProperty(prop)) {
          recordEntityType(prop, 'DataProperty');
        }
        ontology.addAxiom({
          type: 'NegativeDataPropertyAssertion',
          subject: source,
          property: prop,
          value: {
            value: targetValTriple.o,
            ...(targetValTriple.lang ? { language: targetValTriple.lang } : {}),
            ...(targetValTriple.datatype ? { datatype: targetValTriple.datatype } : {}),
          },
        } as any);
      } else if (source && prop && targetInd) {
        if (!isBuiltInVocab(source) && !ontology.hasEntity(source)) {
          recordEntityType(source, 'NamedIndividual');
        }
        if (!isBuiltInVocab(targetInd) && !ontology.hasEntity(targetInd)) {
          recordEntityType(targetInd, 'NamedIndividual');
        }
        if (!isBuiltInVocab(prop) && !ontology.hasObjectProperty(prop)) {
          recordEntityType(prop, 'ObjectProperty');
        }
        ontology.addAxiom({
          type: 'NegativeObjectPropertyAssertion',
          subject: source,
          property: prop,
          object: targetInd,
        } as any);
      }
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'TransitiveProperty') {
      ontology.addAxiom({ type: 'TransitiveObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'InverseFunctionalProperty') {
      ontology.addAxiom({ type: 'InverseFunctionalObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'FunctionalProperty') {
      if (isDataProperty(t.s)) {
        ontology.addAxiom({ type: 'FunctionalDataProperty', property: t.s } as any);
      } else {
        ontology.addAxiom({ type: 'FunctionalObjectProperty', property: t.s } as any);
      }
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'SymmetricProperty') {
      ontology.addAxiom({ type: 'SymmetricObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'AsymmetricProperty') {
      ontology.addAxiom({ type: 'AsymmetricObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'ReflexiveProperty') {
      ontology.addAxiom({ type: 'ReflexiveObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type' && t.o === prefixes.owl + 'IrreflexiveProperty') {
      ontology.addAxiom({ type: 'IrreflexiveObjectProperty', property: t.s } as any);
    } else if (t.p === prefixes.rdf + 'type') {
      if (typeof t.o === 'string' && !t.o.startsWith(prefixes.owl) && !t.o.startsWith(prefixes.rdfs)) {
        if (!isBuiltInVocab(t.o) && !ontology.hasClass(t.o)) {
          recordEntityType(t.o, 'Class');
        }
        ontology.addAxiom({
          type: 'ClassAssertion',
          classExpression: getClassExpr(t.o),
          individual: t.s
        } as any);
      }
    } else if (isAnnotationPredicate(t.p)) {
      const val = (t.lang || t.datatype) ? { value: t.o, language: t.lang, datatype: t.datatype } : t.o;
      ontology.addAxiom({
        type: 'AnnotationAssertion',
        property: t.p,
        subject: t.s,
        value: val
      } as any);
      
      const bundle = ontology.getEntityBundle(t.s);
      for (const ent of Object.values(bundle.entities)) {
        if (!ent) continue;
        if (t.p === prefixes.rdfs + 'label' || t.p === prefixes.skos + 'prefLabel') {
          const candidate = String(t.o);
          if (!ent.label) {
            ent.label = candidate;
          } else {
            const curHasUpper = /[A-Z]/.test(ent.label);
            const candHasUpper = /[A-Z]/.test(candidate);
            const curIsLower = ent.label === ent.label.toLowerCase();
            const candIsLower = candidate === candidate.toLowerCase();
            if (candHasUpper && curIsLower) {
              ent.label = candidate;
            } else if (!(curHasUpper && candIsLower)) {
              if (t.p === prefixes.skos + 'prefLabel' || !/\s/.test(ent.label) || /\s/.test(candidate)) {
                ent.label = candidate;
              }
            }
          }
        } else if (t.p === prefixes.skos + 'altLabel' && !ent.label) {
          ent.label = t.o as string;
        }
      }
    } else if (!t.s.startsWith('_:') && !t.p.startsWith(prefixes.owl) && !t.p.startsWith(prefixes.rdf) && !t.p.startsWith(prefixes.rdfs)) {
      if (t.oType === 'literal') {
        if (!isBuiltInVocab(t.p) && !ontology.hasDataProperty(t.p)) {
          recordEntityType(t.p, 'DataProperty');
        }
        if (!isBuiltInVocab(t.s) && !ontology.hasEntity(t.s)) {
          recordEntityType(t.s, 'NamedIndividual');
        }
        ontology.addAxiom({
          type: 'DataPropertyAssertion',
          property: t.p,
          subject: t.s,
          value: { value: t.o, language: t.lang, datatype: t.datatype }
        } as any);
      } else {
        if (!isBuiltInVocab(t.p) && !ontology.hasObjectProperty(t.p)) {
          recordEntityType(t.p, 'ObjectProperty');
        }
        if (!isBuiltInVocab(t.s) && !ontology.hasEntity(t.s)) {
          recordEntityType(t.s, 'NamedIndividual');
        }
        if (typeof t.o === 'string' && !isBuiltInVocab(t.o) && !ontology.hasEntity(t.o)) {
          recordEntityType(t.o, 'NamedIndividual');
        }
        ontology.addAxiom({
          type: 'ObjectPropertyAssertion',
          property: t.p,
          subject: t.s,
          object: t.o
        } as any);
      }
    }
  }

  // Re-apply label annotations to entities registered during the second pass
  for (const ax of ontology.getAxioms('AnnotationAssertion') as AnnotationAssertionAxiom[]) {
    const rawVal = typeof ax.value === 'object' && ax.value !== null && 'value' in ax.value
      ? ax.value.value
      : String(ax.value);
    const bundle = ontology.getEntityBundle(ax.subject);
    for (const ent of Object.values(bundle.entities)) {
      if (!ent) continue;
      if (ax.property === prefixes.rdfs + 'label' || ax.property === prefixes.skos + 'prefLabel') {
        if (!ent.label) {
          ent.label = rawVal;
        } else {
          const curHasUpper = /[A-Z]/.test(ent.label);
          const candHasUpper = /[A-Z]/.test(rawVal);
          const curIsLower = ent.label === ent.label.toLowerCase();
          const candIsLower = rawVal === rawVal.toLowerCase();
          if (candHasUpper && curIsLower) {
            ent.label = rawVal;
          } else if (!(curHasUpper && candIsLower)) {
            if (ax.property === prefixes.skos + 'prefLabel' || !/\s/.test(ent.label) || /\s/.test(rawVal)) {
              ent.label = rawVal;
            }
          }
        }
      } else if (ax.property === prefixes.skos + 'altLabel' && !ent.label) {
        ent.label = rawVal;
      }
    }
  }

  
  // Third pass for reified annotations (owl:Axiom and owl:Annotation)
  const reifiedNodes = triples.filter(t => t.p === prefixes.rdf + 'type' && (t.o === prefixes.owl + 'Axiom' || t.o === prefixes.owl + 'Annotation'));
  
  for (const reified of reifiedNodes) {
    const s = findSubjectTriple(reified.s, prefixes.owl + 'annotatedSource')?.o;
    const p = findSubjectTriple(reified.s, prefixes.owl + 'annotatedProperty')?.o;
    const o = findSubjectTriple(reified.s, prefixes.owl + 'annotatedTarget')?.o;
    if (!s || !p || !o) continue;

    // Find matching axiom
    const allAxioms = ontology.getAxioms();
    const matchingAxiom = allAxioms.find(ax => {
      if (ax.type === 'SubClassOf' && p === prefixes.rdfs + 'subClassOf') {
        return (ax.subClass.type === 'Class' && ax.subClass.iri === s) && (ax.superClass.type === 'Class' && ax.superClass.iri === o);
      }
      if (ax.type === 'AnnotationAssertion' && ax.property === p) {
        return ax.subject === s && (ax.value === o || (typeof ax.value === 'object' && ax.value.value === o));
      }
      // Expand matching as needed, for now focus on basic matching
      return false;
    });

    if (matchingAxiom) {
      // Find all annotation properties on this reified node
      const annProps = getSubjectTriples(reified.s).filter(t =>
        t.p !== prefixes.rdf + 'type' &&
        t.p !== prefixes.owl + 'annotatedSource' &&
        t.p !== prefixes.owl + 'annotatedProperty' &&
        t.p !== prefixes.owl + 'annotatedTarget');
        
      for (const ann of annProps) {
        ontology.addAnnotationToAxiom(matchingAxiom.id, {
          property: ann.p,
          value: ann.oType === 'literal' ? { value: ann.o, language: ann.lang, datatype: ann.datatype } : ann.o
        });
      }
    }
  }

  return ontology;
}
