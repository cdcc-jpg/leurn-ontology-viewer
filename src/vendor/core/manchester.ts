/**
 * Manchester Syntax Tokenizer, Parser, and Serializer for OWL 2.
 * Adheres to the W3C OWL 2 Manchester Syntax Specification.
 */

import {
  Annotation,
  ClassExpression,
  DatatypeFacet,
  DatatypeFacetKind,
  OWLAxiom,
  OWLAxiomInput,
  EntityType,
  Literal,
  OWL,
  RDF,
  RDFS,
  XSD,
} from './types.js';

// --- Tokenizer ---

export type TokenType =
  | 'KEYWORD'
  | 'IDENT'
  | 'STRING'
  | 'NUMBER'
  | 'PUNCT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  col: number;
}

const KEYWORDS = new Set([
  'Ontology:',
  'Prefix:',
  'Import:',
  'Class:',
  'ObjectProperty:',
  'DataProperty:',
  'AnnotationProperty:',
  'NamedIndividual:',
  'Individual:',
  'Datatype:',
  'SubClassOf:',
  'EquivalentTo:',
  'DisjointWith:',
  'DisjointUnionOf:',
  'SubPropertyOf:',
  'Domain:',
  'Range:',
  'InverseOf:',
  'Characteristics:',
  'SubPropertyChain:',
  'Types:',
  'Facts:',
  'SameAs:',
  'DifferentFrom:',
  'Annotations:',
  'HasKey:',
  'and',
  'or',
  'not',
  'some',
  'only',
  'value',
  'min',
  'max',
  'exactly',
  'that',
  'Functional',
  'InverseFunctional',
  'Transitive',
  'Symmetric',
  'Asymmetric',
  'Reflexive',
  'Irreflexive',
  'o',
]);

export function tokenizeManchester(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  while (i < input.length) {
    const ch = input[i];

    // Skip whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      col++;
      continue;
    }
    if (ch === '\n') {
      i++;
      line++;
      col = 1;
      continue;
    }

    // Skip comments (# or //)
    if (ch === '#' || (ch === '/' && input[i + 1] === '/')) {
      while (i < input.length && input[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Punctuation
    if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === '{' || ch === '}' || ch === ',') {
      tokens.push({ type: 'PUNCT', value: ch, line, col });
      i++;
      col++;
      continue;
    }

    // Quoted string
    if (ch === '"' || ch === "'") {
      const startCol = col;
      const quote = ch;
      i++;
      col++;
      let str = '';
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i++;
          col++;
          const esc = input[i];
          if (esc === 'n') str += '\n';
          else if (esc === 'r') str += '\r';
          else if (esc === 't') str += '\t';
          else str += esc;
        } else {
          if (input[i] === '\n') {
            line++;
            col = 0;
          }
          str += input[i];
        }
        i++;
        col++;
      }
      if (i < input.length && input[i] === quote) {
        i++;
        col++;
      }
      tokens.push({ type: 'STRING', value: quote + str + quote, line, col: startCol });
      continue;
    }

    // Datatype lexical separator ^^
    if (ch === '^' && input[i + 1] === '^') {
      tokens.push({ type: 'PUNCT', value: '^^', line, col });
      i += 2;
      col += 2;
      continue;
    }

    // Relational facet operators or Full IRI: <http://...>
    if (ch === '<') {
      if (input[i + 1] === '=') {
        tokens.push({ type: 'PUNCT', value: '<=', line, col });
        i += 2;
        col += 2;
        continue;
      }
      // Scan ahead to see if this is a valid <IRI> (no whitespace or brackets before '>')
      let j = i + 1;
      while (j < input.length && input[j] !== '>' && !/[\s[\](),"'<]/.test(input[j])) {
        j++;
      }
      if (j > i + 1 && j < input.length && input[j] === '>') {
        const startCol = col;
        const iri = input.slice(i + 1, j);
        col += j - i + 1;
        i = j + 1;
        tokens.push({ type: 'IDENT', value: `<${iri}>`, line, col: startCol });
        continue;
      }
      tokens.push({ type: 'PUNCT', value: '<', line, col });
      i++;
      col++;
      continue;
    }

    if (ch === '>') {
      if (input[i + 1] === '=') {
        tokens.push({ type: 'PUNCT', value: '>=', line, col });
        i += 2;
        col += 2;
        continue;
      }
      tokens.push({ type: 'PUNCT', value: '>', line, col });
      i++;
      col++;
      continue;
    }

    // Number (integer or decimal, optional leading sign)
    const isUnsignedNumStart =
      ch >= '0' && ch <= '9' && (i === 0 || !/[a-zA-Z0-9_:#-]/.test(input[i - 1]));
    const isSignedNumStart =
      (ch === '-' || ch === '+') &&
      i + 1 < input.length &&
      /[0-9]/.test(input[i + 1]) &&
      (i === 0 || /[\s,([<>=]/.test(input[i - 1]));

    if (isUnsignedNumStart || isSignedNumStart) {
      const startCol = col;
      let numStr = '';
      const hasSign = ch === '-' || ch === '+';
      if (hasSign) {
        numStr += ch;
        i++;
        col++;
      }
      while (i < input.length && /[0-9]/.test(input[i])) {
        numStr += input[i];
        i++;
        col++;
      }
      // Check if this was just the start of an identifier (e.g. 0000001a)
      if (!hasSign && i < input.length && /[a-zA-Z_]/.test(input[i])) {
        while (i < input.length && /[a-zA-Z0-9_:#.-]/.test(input[i])) {
          numStr += input[i];
          i++;
          col++;
        }
        tokens.push({ type: 'IDENT', value: numStr, line, col: startCol });
      } else {
        if (input[i] === '.' && i + 1 < input.length && /[0-9]/.test(input[i + 1])) {
          numStr += '.';
          i++;
          col++;
          while (i < input.length && /[0-9]/.test(input[i])) {
            numStr += input[i];
            i++;
            col++;
          }
        }
        tokens.push({ type: 'NUMBER', value: numStr, line, col: startCol });
      }
      continue;
    }

    // Identifier or Keyword
    const startCol = col;
    let ident = '';
    while (
      i < input.length &&
      !/[\s,()[\]{}#"<>]/.test(input[i])
    ) {
      ident += input[i];
      i++;
      col++;
    }

    if (ident.length > 0) {
      if (KEYWORDS.has(ident)) {
        tokens.push({ type: 'KEYWORD', value: ident, line, col: startCol });
      } else {
        tokens.push({ type: 'IDENT', value: ident, line, col: startCol });
      }
      continue;
    }

    // Unknown single char fallback
    tokens.push({ type: 'PUNCT', value: ch, line, col });
    i++;
    col++;
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}

// --- Prefix Resolvers ---

export type EntityLookupFn = (token: string) => string | undefined;

export interface PrefixMap {
  [prefix: string]: string;
}

export const DEFAULT_PREFIXES: PrefixMap = {
  owl: 'http://www.w3.org/2002/07/owl#',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  bfo: 'http://purl.obolibrary.org/obo/',
  ro: 'http://purl.obolibrary.org/obo/RO_',
  obo: 'http://purl.obolibrary.org/obo/',
  '': 'http://example.org/ontology#',
};

export function resolveIri(
  token: string,
  prefixes: PrefixMap = DEFAULT_PREFIXES,
  entityLookup?: EntityLookupFn
): string {
  if (token.startsWith('<') && token.endsWith('>')) {
    return token.slice(1, -1);
  }

  if (
    token.startsWith('http://') ||
    token.startsWith('https://') ||
    token.startsWith('urn:')
  ) {
    return token;
  }

  const colonIdx = token.indexOf(':');
  if (colonIdx !== -1) {
    const pfx = token.substring(0, colonIdx);
    const local = token.substring(colonIdx + 1);
    const base = Object.prototype.hasOwnProperty.call(prefixes, pfx) ? prefixes[pfx] : undefined;
    if (base) {
      return base + local;
    }
  }

  let lookupToken = token;
  let isQuoted = false;
  if (
    (lookupToken.startsWith("'") && lookupToken.endsWith("'")) ||
    (lookupToken.startsWith('"') && lookupToken.endsWith('"'))
  ) {
    lookupToken = lookupToken.slice(1, -1);
    isQuoted = true;
  }

  if (entityLookup) {
    const directMatch = entityLookup(token);
    if (directMatch) return directMatch;
    
    if (isQuoted) {
      const unquotedMatch = entityLookup(lookupToken);
      if (unquotedMatch) return unquotedMatch;
    }
  }

  if (Object.prototype.hasOwnProperty.call(prefixes, '') && prefixes['']) {
    return prefixes[''] + lookupToken;
  }
  return lookupToken;
}

export function sortPrefixEntries(
  prefixes: PrefixMap | Iterable<readonly [string, string]>
): Array<[string, string]> {
  const entries: Array<[string, string]> =
    Symbol.iterator in prefixes
      ? Array.from(prefixes as Iterable<readonly [string, string]>).map(([k, v]) => [k, v])
      : Object.entries(prefixes as PrefixMap);
  return entries.sort(([pfxA, baseA], [pfxB, baseB]) => {
    if (baseB.length !== baseA.length) return baseB.length - baseA.length;
    if (!pfxA && pfxB) return -1;
    if (pfxA && !pfxB) return 1;
    return 0;
  });
}

export function abbreviateIriWithSortedEntries(
  iri: string,
  sortedEntries: ReadonlyArray<readonly [string, string]>
): string {
  // Check exact standard matches
  if (iri === OWL.Thing) return 'owl:Thing';
  if (iri === OWL.Nothing) return 'owl:Nothing';

  for (const [pfx, base] of sortedEntries) {
    if (iri.startsWith(base)) {
      const local = iri.slice(base.length);
      // Valid local name
      if (/^[a-zA-Z0-9_.-]+$/.test(local)) {
        return pfx ? `${pfx}:${local}` : local;
      }
    }
  }
  return `<${iri}>`;
}

export function abbreviateIri(iri: string, prefixes: PrefixMap = DEFAULT_PREFIXES): string {
  // Check exact standard matches
  if (iri === OWL.Thing) return 'owl:Thing';
  if (iri === OWL.Nothing) return 'owl:Nothing';

  return abbreviateIriWithSortedEntries(iri, sortPrefixEntries(prefixes));
}

function isBuiltinDatatypeIri(iri: string): boolean {
  return (
    iri.startsWith('http://www.w3.org/2001/XMLSchema#') ||
    iri === RDFS.Literal ||
    iri === RDF.PlainLiteral ||
    iri === RDF.langString ||
    iri === 'http://www.w3.org/1999/02/22-rdf-syntax-ns#XMLLiteral' ||
    iri === 'http://www.w3.org/2002/07/owl#real' ||
    iri === 'http://www.w3.org/2002/07/owl#rational'
  );
}

function escapeManchesterString(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

function serializeDataCardinality(
  op: 'min' | 'max' | 'exactly',
  expr: { property: string; cardinality: number; filler?: string },
  prefixes: PrefixMap
): string {
  const prop = abbreviateIri(expr.property, prefixes);
  const filler =
    expr.filler && expr.filler !== RDFS.Literal
      ? ` ${abbreviateIri(expr.filler, prefixes)}`
      : '';
  return `${prop} ${op} ${expr.cardinality}${filler}`;
}

function serializeDatatypeFacets(facets?: DatatypeFacet[]): string {
  if (!facets || facets.length === 0) return '';
  const opMap: Record<DatatypeFacetKind, string> = {
    minInclusive: '>=',
    maxInclusive: '<=',
    minExclusive: '>',
    maxExclusive: '<',
  };
  const clauses = facets.map((f) => {
    const rawVal = String(f.value.value);
    const formattedVal = /^-?\d+(\.\d+)?$/.test(rawVal)
      ? rawVal
      : `"${escapeManchesterString(rawVal)}"`;
    return `${opMap[f.facet]} ${formattedVal}`;
  });
  return `[${clauses.join(', ')}]`;
}

// --- Expression Parser ---

export class ManchesterParser {
  private tokens: Token[];
  private pos = 0;
  private prefixes: PrefixMap;
  private entityLookup?: EntityLookupFn;

  constructor(
    tokens: Token[],
    prefixes: PrefixMap = DEFAULT_PREFIXES,
    entityLookup?: EntityLookupFn,
    startPos = 0
  ) {
    this.tokens = tokens;
    this.pos = startPos;
    this.prefixes = Object.assign(Object.create(null), DEFAULT_PREFIXES, prefixes);
    this.entityLookup = entityLookup;
  }

  public getPos(): number {
    return this.pos;
  }

  private peek(): Token {
    return this.tokens[this.pos] || { type: 'EOF', value: '', line: 0, col: 0 };
  }

  private next(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  private match(type: TokenType, val?: string): boolean {
    const tok = this.peek();
    if (tok.type === type && (val === undefined || tok.value === val)) {
      this.pos++;
      return true;
    }
    return false;
  }

  private expect(type: TokenType, val?: string): Token {
    const tok = this.peek();
    if (tok.type !== type || (val !== undefined && tok.value !== val)) {
      throw new Error(
        `Parse error at line ${tok.line}, col ${tok.col}: expected ${val || type}, got '${tok.value}'`
      );
    }
    return this.next();
  }

  public parseClassExpression(): ClassExpression {
    return this.parseOr();
  }

  private parseOr(): ClassExpression {
    const operands: ClassExpression[] = [this.parseAnd()];
    while (this.match('KEYWORD', 'or')) {
      operands.push(this.parseAnd());
    }
    return operands.length === 1
      ? operands[0]
      : { type: 'ObjectUnionOf', operands };
  }

  private parseAnd(): ClassExpression {
    const operands: ClassExpression[] = [this.parseUnaryOrRestriction()];
    while (this.match('KEYWORD', 'and') || this.match('KEYWORD', 'that')) {
      operands.push(this.parseUnaryOrRestriction());
    }
    return operands.length === 1
      ? operands[0]
      : { type: 'ObjectIntersectionOf', operands };
  }

  private parseUnaryOrRestriction(): ClassExpression {
    // Negation: not <expr>
    if (this.match('KEYWORD', 'not')) {
      const operand = this.parsePrimary();
      return { type: 'ObjectComplementOf', operand };
    }

    // Check if next is IDENT followed by restriction keyword: some, only, value, min, max, exactly
    const tok = this.peek();
    const nextTok = this.tokens[this.pos + 1];
    if (
      (tok.type === 'IDENT' || tok.type === 'STRING') &&
      nextTok &&
      nextTok.type === 'KEYWORD' &&
      ['some', 'only', 'value', 'min', 'max', 'exactly'].includes(nextTok.value)
    ) {
      const propToken = this.next();
      const property = resolveIri(propToken.value, this.prefixes, this.entityLookup);
      const quant = this.next().value;

      if (quant === 'some') {
        if (this.peek().type === 'IDENT' && this.peek().value === 'Self') {
          this.next();
          return { type: 'ObjectHasSelf', property };
        }
        const dr = this.tryParseDataRange();
        if (dr) {
          return {
            type: 'DataSomeValuesFrom',
            property,
            filler: dr.datatypeIri,
            ...(dr.facets && dr.facets.length > 0 ? { facets: dr.facets } : {}),
          };
        }
        const filler = this.parsePrimary();
        return { type: 'ObjectSomeValuesFrom', property, filler };
      }
      if (quant === 'only') {
        const dr = this.tryParseDataRange();
        if (dr) {
          return {
            type: 'DataAllValuesFrom',
            property,
            filler: dr.datatypeIri,
            ...(dr.facets && dr.facets.length > 0 ? { facets: dr.facets } : {}),
          };
        }
        const filler = this.parsePrimary();
        return { type: 'ObjectAllValuesFrom', property, filler };
      }
      if (quant === 'value') {
        const valTok = this.next();
        if (valTok.type === 'STRING') {
          const strVal = valTok.value.slice(1, -1);
          if (this.match('PUNCT', '^^')) {
            const dtTok = this.expect('IDENT');
            const datatype = resolveIri(dtTok.value, this.prefixes, this.entityLookup);
            return {
              type: 'DataHasValue',
              property,
              value: { value: strVal, datatype },
            };
          }
          if (this.peek().type === 'IDENT' && this.peek().value.startsWith('@')) {
            const langTok = this.next();
            const language = langTok.value.slice(1);
            if (!language) {
              throw new Error(
                `Parse error at line ${langTok.line}, col ${langTok.col}: empty language tag after '@'`
              );
            }
            return {
              type: 'DataHasValue',
              property,
              value: { value: strVal, language },
            };
          }
          return {
            type: 'DataHasValue',
            property,
            value: { value: strVal, datatype: XSD.string },
          };
        }
        if (valTok.type === 'NUMBER') {
          const datatype = valTok.value.includes('.') ? XSD.decimal : XSD.integer;
          return {
            type: 'DataHasValue',
            property,
            value: { value: valTok.value, datatype },
          };
        }
        const value = resolveIri(valTok.value, this.prefixes, this.entityLookup);
        return { type: 'ObjectHasValue', property, value };
      }
      if (quant === 'min' || quant === 'max' || quant === 'exactly') {
        const numTok = this.expect('NUMBER');
        const cardinality = parseInt(numTok.value, 10);
        const afterNum = this.peek();
        if (afterNum.type === 'IDENT') {
          const candIri = resolveIri(afterNum.value, this.prefixes, this.entityLookup);
          if (isBuiltinDatatypeIri(candIri)) {
            this.next();
            if (quant === 'min') {
              return { type: 'DataMinCardinality', cardinality, property, filler: candIri };
            }
            if (quant === 'max') {
              return { type: 'DataMaxCardinality', cardinality, property, filler: candIri };
            }
            return { type: 'DataExactCardinality', cardinality, property, filler: candIri };
          }
        }
        let filler: ClassExpression | undefined;
        // Optional filler
        if (
          afterNum.type === 'IDENT' ||
          (afterNum.type === 'PUNCT' && afterNum.value === '(')
        ) {
          filler = this.parsePrimary();
        }
        if (quant === 'min') {
          return { type: 'ObjectMinCardinality', cardinality, property, filler };
        }
        if (quant === 'max') {
          return { type: 'ObjectMaxCardinality', cardinality, property, filler };
        }
        return { type: 'ObjectExactCardinality', cardinality, property, filler };
      }
    }

    return this.parsePrimary();
  }

  private tryParseDataRange(): { datatypeIri: string; facets?: DatatypeFacet[] } | null {
    const tok = this.peek();
    if (tok.type !== 'IDENT') return null;

    const candIri = resolveIri(tok.value, this.prefixes, this.entityLookup);
    const nextTok = this.tokens[this.pos + 1];
    const hasFacetBracket = nextTok?.type === 'PUNCT' && nextTok.value === '[';

    if (!hasFacetBracket && !isBuiltinDatatypeIri(candIri)) {
      return null;
    }

    this.next();
    let facets: DatatypeFacet[] | undefined;
    if (this.match('PUNCT', '[')) {
      facets = this.parseFacetList(candIri);
      this.expect('PUNCT', ']');
    }
    return { datatypeIri: candIri, facets };
  }

  private parseFacetList(defaultDatatypeIri: string): DatatypeFacet[] {
    const facets: DatatypeFacet[] = [];
    while (
      this.peek().type !== 'EOF' &&
      !(this.peek().type === 'PUNCT' && this.peek().value === ']')
    ) {
      const opTok = this.next();
      let kind: DatatypeFacetKind;
      if (opTok.value === '>=') kind = 'minInclusive';
      else if (opTok.value === '<=') kind = 'maxInclusive';
      else if (opTok.value === '>') kind = 'minExclusive';
      else if (opTok.value === '<') kind = 'maxExclusive';
      else if (
        opTok.value === 'minInclusive' ||
        opTok.value === 'maxInclusive' ||
        opTok.value === 'minExclusive' ||
        opTok.value === 'maxExclusive'
      ) {
        kind = opTok.value;
      } else {
        throw new Error(
          `Unexpected facet operator '${opTok.value}' at line ${opTok.line}, col ${opTok.col}`
        );
      }

      const valTok = this.next();
      let litValue = valTok.value;
      let litDatatype: string | undefined = defaultDatatypeIri;

      if (valTok.type === 'STRING') {
        litValue = litValue.slice(1, -1);
        if (this.match('PUNCT', '^^')) {
          const dtTok = this.next();
          litDatatype = resolveIri(dtTok.value, this.prefixes, this.entityLookup);
        }
      } else if (valTok.type !== 'NUMBER' && valTok.type !== 'IDENT') {
        throw new Error(
          `Unexpected facet value '${valTok.value}' at line ${valTok.line}, col ${valTok.col}`
        );
      }

      facets.push({
        facet: kind,
        value: {
          value: litValue,
          ...(litDatatype ? { datatype: litDatatype } : {}),
        },
      });

      if (!this.match('PUNCT', ',')) {
        break;
      }
    }
    return facets;
  }

  private parsePrimary(): ClassExpression {
    const tok = this.peek();

    // Parenthesized expression: ( expr )
    if (this.match('PUNCT', '(')) {
      const expr = this.parseClassExpression();
      this.expect('PUNCT', ')');
      return expr;
    }

    // Nominal enumeration: { ind1, ind2 }
    if (this.match('PUNCT', '{')) {
      const individuals: string[] = [];
      while (
        this.peek().type !== 'EOF' &&
        !(this.peek().type === 'PUNCT' && this.peek().value === '}')
      ) {
        const indTok = this.next();
        individuals.push(resolveIri(indTok.value, this.prefixes, this.entityLookup));
        if (!this.match('PUNCT', ',')) break;
      }
      this.expect('PUNCT', '}');
      return { type: 'ObjectOneOf', individuals };
    }

    // Named class
    if (tok.type === 'IDENT' || tok.type === 'STRING') {
      this.next();
      const iri = resolveIri(tok.value, this.prefixes, this.entityLookup);
      return { type: 'Class', iri };
    }

    throw new Error(
      `Unexpected token '${tok.value}' (type ${tok.type}) at line ${tok.line}, col ${tok.col} when parsing class expression`
    );
  }
}

export function parseClassExpression(
  expressionText: string,
  prefixes: PrefixMap = DEFAULT_PREFIXES,
  entityLookup?: EntityLookupFn
): ClassExpression {
  const tokens = tokenizeManchester(expressionText);
  const parser = new ManchesterParser(tokens, prefixes, entityLookup);
  const expr = parser.parseClassExpression();
  // Ensure all tokens consumed
  if ((parser as any).pos < tokens.length - 1) {
    const nextTok = tokens[(parser as any).pos];
    if (nextTok.type !== 'EOF') {
      throw new Error(`Unexpected token '${nextTok.value}' after expression`);
    }
  }
  return expr;
}

// --- Serializer ---

export function serializeClassExpression(
  expr: ClassExpression,
  prefixes: PrefixMap = DEFAULT_PREFIXES
): string {
  switch (expr.type) {
    case 'Class':
      return abbreviateIri(expr.iri, prefixes);

    case 'ObjectIntersectionOf':
      return expr.operands
        .map((op) => {
          const str = serializeClassExpression(op, prefixes);
          if (op.type === 'ObjectUnionOf') {
            return `(${str})`;
          }
          return str;
        })
        .join(' and ');

    case 'ObjectUnionOf':
      return expr.operands
        .map((op) => serializeClassExpression(op, prefixes))
        .join(' or ');

    case 'ObjectComplementOf': {
      const inner = serializeClassExpression(expr.operand, prefixes);
      if (expr.operand.type !== 'Class') {
        return `not (${inner})`;
      }
      return `not ${inner}`;
    }

    case 'ObjectSomeValuesFrom': {
      const prop = abbreviateIri(expr.property, prefixes);
      const filler = serializeClassExpression(expr.filler, prefixes);
      if (expr.filler.type !== 'Class') {
        return `${prop} some (${filler})`;
      }
      return `${prop} some ${filler}`;
    }

    case 'ObjectAllValuesFrom': {
      const prop = abbreviateIri(expr.property, prefixes);
      const filler = serializeClassExpression(expr.filler, prefixes);
      if (expr.filler.type !== 'Class') {
        return `${prop} only (${filler})`;
      }
      return `${prop} only ${filler}`;
    }

    case 'ObjectHasValue': {
      const prop = abbreviateIri(expr.property, prefixes);
      const val = abbreviateIri(expr.value, prefixes);
      return `${prop} value ${val}`;
    }

    case 'ObjectOneOf': {
      const ids = expr.individuals.map((ind) => abbreviateIri(ind, prefixes)).join(', ');
      return `{ ${ids} }`;
    }

    case 'ObjectHasSelf': {
      const prop = abbreviateIri(expr.property, prefixes);
      return `${prop} some Self`;
    }

    case 'ObjectMinCardinality': {
      const prop = abbreviateIri(expr.property, prefixes);
      let filler = '';
      if (expr.filler) {
        const fStr = serializeClassExpression(expr.filler, prefixes);
        filler = expr.filler.type !== 'Class' ? ` (${fStr})` : ` ${fStr}`;
      }
      return `${prop} min ${expr.cardinality}${filler}`;
    }

    case 'ObjectMaxCardinality': {
      const prop = abbreviateIri(expr.property, prefixes);
      let filler = '';
      if (expr.filler) {
        const fStr = serializeClassExpression(expr.filler, prefixes);
        filler = expr.filler.type !== 'Class' ? ` (${fStr})` : ` ${fStr}`;
      }
      return `${prop} max ${expr.cardinality}${filler}`;
    }

    case 'ObjectExactCardinality': {
      const prop = abbreviateIri(expr.property, prefixes);
      let filler = '';
      if (expr.filler) {
        const fStr = serializeClassExpression(expr.filler, prefixes);
        filler = expr.filler.type !== 'Class' ? ` (${fStr})` : ` ${fStr}`;
      }
      return `${prop} exactly ${expr.cardinality}${filler}`;
    }

    case 'DataSomeValuesFrom': {
      const dt = expr.filler ? abbreviateIri(expr.filler, prefixes) : 'rdfs:Literal';
      return `${abbreviateIri(expr.property, prefixes)} some ${dt}${serializeDatatypeFacets(expr.facets)}`;
    }

    case 'DataAllValuesFrom': {
      const dt = expr.filler ? abbreviateIri(expr.filler, prefixes) : 'rdfs:Literal';
      return `${abbreviateIri(expr.property, prefixes)} only ${dt}${serializeDatatypeFacets(expr.facets)}`;
    }

    case 'DataHasValue': {
      const prop = abbreviateIri(expr.property, prefixes);
      const escaped = escapeManchesterString(expr.value.value);
      if (expr.value.language) {
        return `${prop} value "${escaped}"@${expr.value.language}`;
      }
      if (expr.value.datatype && expr.value.datatype !== XSD.string) {
        return `${prop} value "${escaped}"^^${abbreviateIri(expr.value.datatype, prefixes)}`;
      }
      return `${prop} value "${escaped}"`;
    }

    case 'DataMinCardinality':
      return serializeDataCardinality('min', expr, prefixes);

    case 'DataMaxCardinality':
      return serializeDataCardinality('max', expr, prefixes);

    case 'DataExactCardinality':
      return serializeDataCardinality('exactly', expr, prefixes);

    default:
      throw new Error(`Unsupported class expression type: ${(expr as any).type}`);
  }
}

// --- Frame Parser ---

export interface ParsedOntologyData {
  ontologyIri?: string;
  prefixes: PrefixMap;
  axioms: OWLAxiomInput[];
}

export function parseManchesterDocument(documentText: string): ParsedOntologyData {
  const tokens = tokenizeManchester(documentText);
  const prefixes: PrefixMap = Object.assign(Object.create(null), DEFAULT_PREFIXES);
  const axioms: OWLAxiomInput[] = [];
  let ontologyIri: string | undefined;

  let pos = 0;
  const peek = () => tokens[pos] || { type: 'EOF', value: '', line: 0, col: 0 };
  const next = () => {
    const t = peek();
    pos++;
    return t;
  };
  const match = (type: TokenType, val?: string) => {
    const t = peek();
    if (t.type === type && (val === undefined || t.value === val)) {
      pos++;
      return true;
    }
    return false;
  };

  while (pos < tokens.length && peek().type !== 'EOF') {
    const tok = peek();

    // Prefix: <name>: <iri>
    if (tok.type === 'KEYWORD' && tok.value === 'Prefix:') {
      next();
      const pfxTok = next();
      let pfxName = pfxTok.value;
      if (pfxName.endsWith(':')) {
        pfxName = pfxName.slice(0, -1);
      }
      const iriTok = next();
      const iri = iriTok.value.startsWith('<') && iriTok.value.endsWith('>')
        ? iriTok.value.slice(1, -1)
        : iriTok.value;
      prefixes[pfxName] = iri;
      continue;
    }

    // Ontology: <iri>
    if (tok.type === 'KEYWORD' && tok.value === 'Ontology:') {
      next();
      const iriTok = next();
      ontologyIri = iriTok.value.startsWith('<') && iriTok.value.endsWith('>')
        ? iriTok.value.slice(1, -1)
        : iriTok.value;
      continue;
    }

    // Class frame: Class: <iri>
    if (tok.type === 'KEYWORD' && tok.value === 'Class:') {
      next();
      const classTok = next();
      const classIri = resolveIri(classTok.value, prefixes);
      axioms.push({
        type: 'Declaration',
        entity: { type: 'Class', iri: classIri },
      });

      // Parse frame sections: SubClassOf:, EquivalentTo:, DisjointWith:, Annotations:
      while (
        peek().type === 'KEYWORD' &&
        ['SubClassOf:', 'EquivalentTo:', 'DisjointWith:', 'Annotations:'].includes(
          peek().value
        )
      ) {
        const sec = next().value;
        if (sec === 'SubClassOf:') {
          const list = parseExpressionList();
          for (const expr of list) {
            axioms.push({
              type: 'SubClassOf',
              subClass: { type: 'Class', iri: classIri },
              superClass: expr,
            });
          }
        } else if (sec === 'EquivalentTo:') {
          const list = parseExpressionList();
          for (const expr of list) {
            axioms.push({
              type: 'EquivalentClasses',
              classExpressions: [{ type: 'Class', iri: classIri }, expr],
            });
          }
        } else if (sec === 'DisjointWith:') {
          const list = parseExpressionList();
          for (const expr of list) {
            axioms.push({
              type: 'DisjointClasses',
              classExpressions: [{ type: 'Class', iri: classIri }, expr],
            });
          }
        } else if (sec === 'Annotations:') {
          parseAnnotations(classIri);
        }
      }
      continue;
    }

    // ObjectProperty: <iri>
    if (tok.type === 'KEYWORD' && tok.value === 'ObjectProperty:') {
      next();
      const propTok = next();
      const propIri = resolveIri(propTok.value, prefixes);
      axioms.push({
        type: 'Declaration',
        entity: { type: 'ObjectProperty', iri: propIri },
      });

      while (
        peek().type === 'KEYWORD' &&
        [
          'SubPropertyOf:',
          'Domain:',
          'Range:',
          'Characteristics:',
          'InverseOf:',
          'Annotations:',
        ].includes(peek().value)
      ) {
        const sec = next().value;
        if (sec === 'SubPropertyOf:') {
          const supTok = next();
          axioms.push({
            type: 'SubObjectPropertyOf',
            subProperty: propIri,
            superProperty: resolveIri(supTok.value, prefixes),
          });
        } else if (sec === 'Domain:') {
          const domExpr = parseSingleClassExpr();
          axioms.push({
            type: 'ObjectPropertyDomain',
            property: propIri,
            domain: domExpr,
          });
        } else if (sec === 'Range:') {
          const rngExpr = parseSingleClassExpr();
          axioms.push({
            type: 'ObjectPropertyRange',
            property: propIri,
            range: rngExpr,
          });
        } else if (sec === 'Characteristics:') {
          parseCharacteristics(propIri);
        } else if (sec === 'InverseOf:') {
          const invTok = next();
          axioms.push({
            type: 'InverseObjectProperties',
            property1: propIri,
            property2: resolveIri(invTok.value, prefixes),
          });
        } else if (sec === 'Annotations:') {
          parseAnnotations(propIri);
        }
      }
      continue;
    }

    // DataProperty: <iri>
    if (tok.type === 'KEYWORD' && tok.value === 'DataProperty:') {
      next();
      const propTok = next();
      const propIri = resolveIri(propTok.value, prefixes);
      axioms.push({
        type: 'Declaration',
        entity: { type: 'DataProperty', iri: propIri },
      });

      while (
        peek().type === 'KEYWORD' &&
        [
          'SubPropertyOf:',
          'Domain:',
          'Range:',
          'Characteristics:',
          'Annotations:',
        ].includes(peek().value)
      ) {
        const sec = next().value;
        if (sec === 'SubPropertyOf:') {
          const supTok = next();
          axioms.push({
            type: 'SubDataPropertyOf',
            subProperty: propIri,
            superProperty: resolveIri(supTok.value, prefixes),
          });
        } else if (sec === 'Domain:') {
          const domExpr = parseSingleClassExpr();
          axioms.push({
            type: 'DataPropertyDomain',
            property: propIri,
            domain: domExpr,
          });
        } else if (sec === 'Range:') {
          const rngTok = next();
          const rngIri = resolveIri(rngTok.value, prefixes);
          axioms.push({
            type: 'DataPropertyRange',
            property: propIri,
            range: rngIri,
          });
        } else if (sec === 'Characteristics:') {
          while (pos < tokens.length) {
            const cTok = peek();
            if (cTok.type !== 'KEYWORD' || cTok.value !== 'Functional') {
              break;
            }
            next();
            axioms.push({ type: 'FunctionalDataProperty', property: propIri });
            if (!match('PUNCT', ',')) break;
          }
        } else if (sec === 'Annotations:') {
          parseAnnotations(propIri);
        }
      }
      continue;
    }

    // Individual: <iri>
    if (tok.type === 'KEYWORD' && (tok.value === 'Individual:' || tok.value === 'NamedIndividual:')) {
      next();
      const indTok = next();
      const indIri = resolveIri(indTok.value, prefixes);
      axioms.push({
        type: 'Declaration',
        entity: { type: 'NamedIndividual', iri: indIri },
      });

      while (
        peek().type === 'KEYWORD' &&
        ['Types:', 'Facts:', 'SameAs:', 'DifferentFrom:', 'Annotations:'].includes(
          peek().value
        )
      ) {
        const sec = next().value;
        if (sec === 'Types:') {
          const list = parseExpressionList();
          for (const expr of list) {
            axioms.push({
              type: 'ClassAssertion',
              classExpression: expr,
              individual: indIri,
            });
          }
        } else if (sec === 'Facts:') {
          // Parse facts: prop val, not prop val
          while (peek().type === 'IDENT' || (peek().type === 'KEYWORD' && peek().value === 'not')) {
            const isNeg = match('KEYWORD', 'not');
            const prop = resolveIri(next().value, prefixes);
            const val = resolveIri(next().value, prefixes);
            if (isNeg) {
              axioms.push({
                type: 'NegativeObjectPropertyAssertion',
                property: prop,
                subject: indIri,
                object: val,
              });
            } else {
              axioms.push({
                type: 'ObjectPropertyAssertion',
                property: prop,
                subject: indIri,
                object: val,
              });
            }
            if (!match('PUNCT', ',')) break;
          }
        } else if (sec === 'Annotations:') {
          parseAnnotations(indIri);
        }
      }
      continue;
    }

    // If unexpected token, advance to avoid infinite loop
    next();
  }

  function parseSingleClassExpr(): ClassExpression {
    const parser = new ManchesterParser(tokens, prefixes, undefined, pos);
    const expr = parser.parseClassExpression();
    pos = parser.getPos();
    return expr;
  }

  function parseExpressionList(): ClassExpression[] {
    const list: ClassExpression[] = [];
    while (pos < tokens.length) {
      // Collect tokens until comma or frame keyword
      const exprTokens: Token[] = [];
      let depth = 0;
      while (pos < tokens.length) {
        const t = peek();
        if (t.type === 'PUNCT' && (t.value === '(' || t.value === '[' || t.value === '{')) depth++;
        if (t.type === 'PUNCT' && (t.value === ')' || t.value === ']' || t.value === '}')) depth--;
        if (depth === 0 && t.type === 'PUNCT' && t.value === ',') {
          pos++; // skip comma
          break;
        }
        if (
          depth === 0 &&
          t.type === 'KEYWORD' &&
          [
            'Ontology:',
            'Prefix:',
            'Class:',
            'ObjectProperty:',
            'DataProperty:',
            'Individual:',
            'NamedIndividual:',
            'SubClassOf:',
            'EquivalentTo:',
            'DisjointWith:',
            'Domain:',
            'Range:',
            'Characteristics:',
            'Annotations:',
            'Types:',
            'Facts:',
          ].includes(t.value)
        ) {
          break;
        }
        exprTokens.push(next());
      }
      if (exprTokens.length === 0) break;
      exprTokens.push({ type: 'EOF', value: '', line: 0, col: 0 });
      const parser = new ManchesterParser(exprTokens, prefixes);
      list.push(parser.parseClassExpression());

      if (
        peek().type === 'KEYWORD' &&
        [
          'Ontology:',
          'Prefix:',
          'Class:',
          'ObjectProperty:',
          'DataProperty:',
          'Individual:',
          'NamedIndividual:',
          'SubClassOf:',
          'EquivalentTo:',
          'DisjointWith:',
          'Domain:',
          'Range:',
          'Characteristics:',
          'Annotations:',
          'Types:',
          'Facts:',
        ].includes(peek().value)
      ) {
        break;
      }
    }
    return list;
  }

  function parseAnnotations(subjectIri: string) {
    while (pos < tokens.length) {
      const p = peek();
      if (
        p.type === 'KEYWORD' &&
        [
          'Class:',
          'ObjectProperty:',
          'DataProperty:',
          'AnnotationProperty:',
          'Individual:',
          'NamedIndividual:',
          'Datatype:',
          'SubClassOf:',
          'EquivalentTo:',
          'DisjointWith:',
          'SubPropertyOf:',
          'Domain:',
          'Range:',
          'Characteristics:',
          'InverseOf:',
          'Types:',
          'Facts:',
        ].includes(p.value)
      ) {
        break;
      }
      const propTok = next();
      const propIri = resolveIri(propTok.value, prefixes);
      let val: string | Literal = '';
      const valTok = next();
      if (valTok.type === 'STRING') {
        val = valTok.value;
        if (
          (val.startsWith("'") && val.endsWith("'")) ||
          (val.startsWith('"') && val.endsWith('"'))
        ) {
          val = val.slice(1, -1);
        }
      } else {
        val = resolveIri(valTok.value, prefixes);
      }
      axioms.push({
        type: 'AnnotationAssertion',
        property: propIri,
        subject: subjectIri,
        value: val,
      });
      if (!match('PUNCT', ',')) break;
    }
  }

  function parseCharacteristics(propIri: string) {
    while (pos < tokens.length) {
      const cTok = peek();
      if (
        cTok.type !== 'KEYWORD' ||
        ![
          'Functional',
          'InverseFunctional',
          'Transitive',
          'Symmetric',
          'Asymmetric',
          'Reflexive',
          'Irreflexive',
        ].includes(cTok.value)
      ) {
        break;
      }
      const c = next().value;
      if (c === 'Functional') {
        axioms.push({ type: 'FunctionalObjectProperty', property: propIri });
      } else if (c === 'InverseFunctional') {
        axioms.push({ type: 'InverseFunctionalObjectProperty', property: propIri });
      } else if (c === 'Transitive') {
        axioms.push({ type: 'TransitiveObjectProperty', property: propIri });
      } else if (c === 'Symmetric') {
        axioms.push({ type: 'SymmetricObjectProperty', property: propIri });
      } else if (c === 'Asymmetric') {
        axioms.push({ type: 'AsymmetricObjectProperty', property: propIri });
      } else if (c === 'Reflexive') {
        axioms.push({ type: 'ReflexiveObjectProperty', property: propIri });
      } else if (c === 'Irreflexive') {
        axioms.push({ type: 'IrreflexiveObjectProperty', property: propIri });
      }
      if (!match('PUNCT', ',')) break;
    }
  }

  return { ontologyIri, prefixes, axioms };
}

// --- Serializing Axiom & Document ---

export function serializeAxiom(
  axiom: OWLAxiom,
  prefixes: PrefixMap = DEFAULT_PREFIXES
): string {
  switch (axiom.type) {
    case 'Declaration':
      return `${axiom.entity.type}: ${abbreviateIri(axiom.entity.iri, prefixes)}`;
    case 'SubClassOf':
      return `SubClassOf(${serializeClassExpression(axiom.subClass, prefixes)}, ${serializeClassExpression(axiom.superClass, prefixes)})`;
    case 'EquivalentClasses':
      return `EquivalentClasses(${axiom.classExpressions.map((e) => serializeClassExpression(e, prefixes)).join(', ')})`;
    case 'DisjointClasses':
      return `DisjointClasses(${axiom.classExpressions.map((e) => serializeClassExpression(e, prefixes)).join(', ')})`;
    case 'SubObjectPropertyOf':
      return `SubPropertyOf(${abbreviateIri(axiom.subProperty, prefixes)}, ${abbreviateIri(axiom.superProperty, prefixes)})`;
    case 'ObjectPropertyDomain':
      return `Domain(${abbreviateIri(axiom.property, prefixes)}, ${serializeClassExpression(axiom.domain, prefixes)})`;
    case 'ObjectPropertyRange':
      return `Range(${abbreviateIri(axiom.property, prefixes)}, ${serializeClassExpression(axiom.range, prefixes)})`;
    case 'TransitiveObjectProperty':
      return `Transitive(${abbreviateIri(axiom.property, prefixes)})`;
    case 'FunctionalObjectProperty':
      return `Functional(${abbreviateIri(axiom.property, prefixes)})`;
    case 'SymmetricObjectProperty':
      return `Symmetric(${abbreviateIri(axiom.property, prefixes)})`;
    case 'SubDataPropertyOf':
      return `SubPropertyOf(${abbreviateIri(axiom.subProperty, prefixes)}, ${abbreviateIri(axiom.superProperty, prefixes)})`;
    case 'DataPropertyDomain':
      return `Domain(${abbreviateIri(axiom.property, prefixes)}, ${serializeClassExpression(axiom.domain, prefixes)})`;
    case 'DataPropertyRange':
      return `Range(${abbreviateIri(axiom.property, prefixes)}, ${abbreviateIri(axiom.range, prefixes)})`;
    case 'FunctionalDataProperty':
      return `Functional(${abbreviateIri(axiom.property, prefixes)})`;
    case 'ClassAssertion':
      return `ClassAssertion(${serializeClassExpression(axiom.classExpression, prefixes)}, ${abbreviateIri(axiom.individual, prefixes)})`;
    case 'ObjectPropertyAssertion':
      return `ObjectPropertyAssertion(${abbreviateIri(axiom.property, prefixes)}, ${abbreviateIri(axiom.subject, prefixes)}, ${abbreviateIri(axiom.object, prefixes)})`;
    default:
      return `${axiom.type}(...)`;
  }
}


export interface OmniParseResult {
  kind: 'frame' | 'declaration' | 'expression' | 'name';
  name?: string;
  iri?: string;
  superClassIri?: string;
  expression?: ClassExpression;
  axioms?: OWLAxiomInput[];
}

export function parseOmniClassInput(
  text: string,
  prefixes: PrefixMap = DEFAULT_PREFIXES,
  entityLookup?: EntityLookupFn
): OmniParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { kind: 'name', name: '' };
  }

  // 1. Frame Check
  if (trimmed.startsWith('Class:')) {
    try {
      // Use standard manchester document parser for it, but we need to pass entityLookup if we had one
      // Unfortunately parseManchesterDocument doesn't take entityLookup, wait. We can just parse it directly here 
      // or pass entityLookup to parseManchesterDocument (we can add it if needed).
      const doc = parseManchesterDocument(trimmed);
      return {
        kind: 'frame',
        axioms: doc.axioms,
      };
    } catch (e) {
      // Fallback
    }
  }

  // 2. Simple Declaration Check (Name SubClassOf SuperName or Name : SuperName)
  // We can look for 'SubClassOf' or ':' in the middle
  const tokens = tokenizeManchester(trimmed);
  // tokens always ends with EOF
  const validTokens = tokens.filter(t => t.type !== 'EOF');
  
  const subClassOfIdx = validTokens.findIndex(t => 
    (t.type === 'KEYWORD' && t.value === 'SubClassOf:') || 
    (t.type === 'IDENT' && t.value === 'SubClassOf') ||
    ((t.type === 'IDENT' && t.value === ':') || t.type === 'PUNCT' && t.value === ':')
  );

  if (subClassOfIdx > 0 && subClassOfIdx < validTokens.length - 1) {
    const leftTokens = validTokens.slice(0, subClassOfIdx);
    const rightTokens = validTokens.slice(subClassOfIdx + 1);
    
    // Check if right is a valid expression
    try {
      const rightParser = new ManchesterParser(rightTokens, prefixes, entityLookup);
      const rightExpr = rightParser.parseClassExpression();
      // Ensure all consumed
      
      const leftStr = leftTokens.map(t => t.value).join(' ').replace(/['"]/g, '');
      const iri = resolveIri(leftTokens[0].value, prefixes, entityLookup);
      return {
        kind: 'declaration',
        name: leftStr,
        iri: iri,
        expression: rightExpr
      };
    } catch (e) {
      // ignore
    }
  }

  // 3. Expression Check
  try {
    const expr = parseClassExpression(trimmed, prefixes, entityLookup);
    
    // Check if it's a simple named class vs complex expression
    if (expr.type === 'Class' && validTokens.length === 1) {
      // It's just a single word -> name
      let nm = validTokens[0].value;
      if (
        (nm.startsWith("'") && nm.endsWith("'")) ||
        (nm.startsWith('"') && nm.endsWith('"'))
      ) {
        nm = nm.slice(1, -1);
      }
      return {
        kind: 'name',
        name: nm,
        iri: expr.iri
      };
    }
    
    // Ensure all tokens consumed
    // ManchesterParser doesn't expose pos, but if we parsed successfully and there's more tokens, it might not be a valid full expression.
    // Let's just wrap it:
    return {
      kind: 'expression',
      expression: expr
    };
  } catch (e) {
    // If it fails to parse as expression, it's a name
  }

  // 4. Fallback: Name
  let nm = trimmed;
  if (
    (nm.startsWith("'") && nm.endsWith("'")) ||
    (nm.startsWith('"') && nm.endsWith('"'))
  ) {
    nm = nm.slice(1, -1);
  }
  return {
    kind: 'name',
    name: nm,
    iri: resolveIri(trimmed, prefixes, entityLookup)
  };
}


export function formatManchesterAnnotations(annotations: Annotation[] | undefined, prefixes: PrefixMap, includeKeyword = true): string {
  if (!annotations || annotations.length === 0) return '';
  const parts = annotations.map(ann => {
    let nested = '';
    if (ann.annotations && ann.annotations.length > 0) {
      nested = formatManchesterAnnotations(ann.annotations, prefixes, true) + ' ';
    }
    const prop = abbreviateIri(ann.property, prefixes);
    const valStr = typeof ann.value === 'string' ? '"' + ann.value + '"' : '"' + ann.value.value + '"';
    return `${nested}${prop} ${valStr}`;
  });
  const joined = parts.join(', ');
  if (includeKeyword) return `Annotations: ${joined}`;
  return joined;
}
