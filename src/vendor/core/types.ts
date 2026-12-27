/**
 * W3C OWL 2, RDF, and RDFS entity, class expression, and axiom types.
 * Strictly adheres to OWL 2 Web Ontology Language Structural Specification (W3C Recommendation).
 */

export type EntityType =
  | 'Class'
  | 'ObjectProperty'
  | 'DataProperty'
  | 'AnnotationProperty'
  | 'NamedIndividual'
  | 'Datatype';

export interface Literal {
  value: string;
  datatype?: string;
  language?: string;
}

export interface Annotation {
  property: string;
  value: string | Literal;
  annotations?: Annotation[];
}

export interface BaseEntity {
  iri: string;
  type: EntityType;
  label?: string;
  annotations?: Annotation[];
}

export interface OWLClass extends BaseEntity {
  type: 'Class';
}

export interface OWLObjectProperty extends BaseEntity {
  type: 'ObjectProperty';
}

export interface OWLDataProperty extends BaseEntity {
  type: 'DataProperty';
}

export interface OWLAnnotationProperty extends BaseEntity {
  type: 'AnnotationProperty';
}

export interface OWLNamedIndividual extends BaseEntity {
  type: 'NamedIndividual';
}

export interface OWLDatatype extends BaseEntity {
  type: 'Datatype';
}

export type OWLEntity =
  | OWLClass
  | OWLObjectProperty
  | OWLDataProperty
  | OWLAnnotationProperty
  | OWLNamedIndividual
  | OWLDatatype;

// Class Expressions
export interface OWLClassReference {
  type: 'Class';
  iri: string;
}

export interface ObjectIntersectionOf {
  type: 'ObjectIntersectionOf';
  operands: ClassExpression[];
}

export interface ObjectUnionOf {
  type: 'ObjectUnionOf';
  operands: ClassExpression[];
}

export interface ObjectComplementOf {
  type: 'ObjectComplementOf';
  operand: ClassExpression;
}

export interface ObjectSomeValuesFrom {
  type: 'ObjectSomeValuesFrom';
  property: string;
  filler: ClassExpression;
}

export interface ObjectAllValuesFrom {
  type: 'ObjectAllValuesFrom';
  property: string;
  filler: ClassExpression;
}

export interface ObjectHasValue {
  type: 'ObjectHasValue';
  property: string;
  value: string; // Individual IRI
}

export interface ObjectOneOf {
  type: 'ObjectOneOf';
  individuals: string[]; // Individual IRIs
}

export interface ObjectHasSelf {
  type: 'ObjectHasSelf';
  property: string;
}

export interface ObjectMinCardinality {
  type: 'ObjectMinCardinality';
  cardinality: number;
  property: string;
  filler?: ClassExpression;
}

export interface ObjectMaxCardinality {
  type: 'ObjectMaxCardinality';
  cardinality: number;
  property: string;
  filler?: ClassExpression;
}

export interface ObjectExactCardinality {
  type: 'ObjectExactCardinality';
  cardinality: number;
  property: string;
  filler?: ClassExpression;
}

export type DatatypeFacetKind =
  | 'minInclusive'
  | 'maxInclusive'
  | 'minExclusive'
  | 'maxExclusive';

export interface DatatypeFacet {
  facet: DatatypeFacetKind;
  value: Literal;
}

const FACET_OPERATOR_MAP: Record<DatatypeFacetKind, string> = {
  minInclusive: '>=',
  maxInclusive: '<=',
  minExclusive: '>',
  maxExclusive: '<',
};

function normalizeDatatypeDisplayLabel(datatypeLabel?: string): string {
  if (!datatypeLabel) return '';
  const trimmed = datatypeLabel.trim();
  if (!trimmed) return '';
  if (trimmed.includes('#') || trimmed.includes('/')) {
    return trimmed.split(/[#/]/).pop() || trimmed;
  }
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    return trimmed.slice(colonIdx + 1);
  }
  return trimmed;
}

export function formatDatatypeFacetSummary(
  facets?: DatatypeFacet[],
  datatypeLabel?: string
): string {
  const inferredDt = datatypeLabel || facets?.[0]?.value.datatype;
  const baseLabel = normalizeDatatypeDisplayLabel(inferredDt);
  if (!facets || facets.length === 0) {
    return baseLabel;
  }
  const clauses = facets.map((f) => `${FACET_OPERATOR_MAP[f.facet]} ${f.value.value}`);
  const bracketed = `[${clauses.join(', ')}]`;
  return baseLabel ? `${baseLabel} ${bracketed}` : bracketed;
}

export interface DataSomeValuesFrom {
  type: 'DataSomeValuesFrom';
  property: string;
  filler?: string; // Datatype IRI
  facets?: DatatypeFacet[];
}

export interface DataAllValuesFrom {
  type: 'DataAllValuesFrom';
  property: string;
  filler?: string; // Datatype IRI
  facets?: DatatypeFacet[];
}

export interface DataHasValue {
  type: 'DataHasValue';
  property: string;
  value: Literal;
}

export interface DataMinCardinality {
  type: 'DataMinCardinality';
  cardinality: number;
  property: string;
  filler?: string;
}

export interface DataMaxCardinality {
  type: 'DataMaxCardinality';
  cardinality: number;
  property: string;
  filler?: string;
}

export interface DataExactCardinality {
  type: 'DataExactCardinality';
  cardinality: number;
  property: string;
  filler?: string;
}

export type ClassExpression =
  | OWLClassReference
  | ObjectIntersectionOf
  | ObjectUnionOf
  | ObjectComplementOf
  | ObjectSomeValuesFrom
  | ObjectAllValuesFrom
  | ObjectHasValue
  | ObjectOneOf
  | ObjectHasSelf
  | ObjectMinCardinality
  | ObjectMaxCardinality
  | ObjectExactCardinality
  | DataSomeValuesFrom
  | DataAllValuesFrom
  | DataHasValue
  | DataMinCardinality
  | DataMaxCardinality
  | DataExactCardinality;

// Axioms
export type AxiomType =
  | 'Declaration'
  | 'SubClassOf'
  | 'EquivalentClasses'
  | 'DisjointClasses'
  | 'DisjointUnion'
  | 'SubObjectPropertyOf'
  | 'EquivalentObjectProperties'
  | 'DisjointObjectProperties'
  | 'InverseObjectProperties'
  | 'ObjectPropertyDomain'
  | 'ObjectPropertyRange'
  | 'FunctionalObjectProperty'
  | 'InverseFunctionalObjectProperty'
  | 'TransitiveObjectProperty'
  | 'SymmetricObjectProperty'
  | 'AsymmetricObjectProperty'
  | 'ReflexiveObjectProperty'
  | 'IrreflexiveObjectProperty'
  | 'SubPropertyChainOf'
  | 'SubDataPropertyOf'
  | 'EquivalentDataProperties'
  | 'DisjointDataProperties'
  | 'DataPropertyDomain'
  | 'DataPropertyRange'
  | 'FunctionalDataProperty'
  | 'HasKey'
  | 'ClassAssertion'
  | 'ObjectPropertyAssertion'
  | 'NegativeObjectPropertyAssertion'
  | 'DataPropertyAssertion'
  | 'NegativeDataPropertyAssertion'
  | 'SameIndividual'
  | 'DifferentIndividuals'
  | 'AnnotationAssertion'
  | 'SubAnnotationPropertyOf'
  | 'AnnotationPropertyDomain'
  | 'AnnotationPropertyRange';

export interface BaseAxiom {
  id: string;
  type: AxiomType;
  annotations?: Annotation[];
}

export interface DeclarationAxiom extends BaseAxiom {
  type: 'Declaration';
  entity: OWLEntity;
}

export interface SubClassOfAxiom extends BaseAxiom {
  type: 'SubClassOf';
  subClass: ClassExpression;
  superClass: ClassExpression;
}

export interface EquivalentClassesAxiom extends BaseAxiom {
  type: 'EquivalentClasses';
  classExpressions: ClassExpression[];
}

export interface DisjointClassesAxiom extends BaseAxiom {
  type: 'DisjointClasses';
  classExpressions: ClassExpression[];
}

export interface DisjointUnionAxiom extends BaseAxiom {
  type: 'DisjointUnion';
  classExpression: ClassExpression;
  disjointClasses: ClassExpression[];
}

export interface SubObjectPropertyOfAxiom extends BaseAxiom {
  type: 'SubObjectPropertyOf';
  subProperty: string;
  superProperty: string;
}

export interface EquivalentObjectPropertiesAxiom extends BaseAxiom {
  type: 'EquivalentObjectProperties';
  properties: string[];
}

export interface DisjointObjectPropertiesAxiom extends BaseAxiom {
  type: 'DisjointObjectProperties';
  properties: string[];
}

export interface InverseObjectPropertiesAxiom extends BaseAxiom {
  type: 'InverseObjectProperties';
  property1: string;
  property2: string;
}

export interface ObjectPropertyDomainAxiom extends BaseAxiom {
  type: 'ObjectPropertyDomain';
  property: string;
  domain: ClassExpression;
}

export interface ObjectPropertyRangeAxiom extends BaseAxiom {
  type: 'ObjectPropertyRange';
  property: string;
  range: ClassExpression;
}

export interface FunctionalObjectPropertyAxiom extends BaseAxiom {
  type: 'FunctionalObjectProperty';
  property: string;
}

export interface InverseFunctionalObjectPropertyAxiom extends BaseAxiom {
  type: 'InverseFunctionalObjectProperty';
  property: string;
}

export interface TransitiveObjectPropertyAxiom extends BaseAxiom {
  type: 'TransitiveObjectProperty';
  property: string;
}

export interface SymmetricObjectPropertyAxiom extends BaseAxiom {
  type: 'SymmetricObjectProperty';
  property: string;
}

export interface AsymmetricObjectPropertyAxiom extends BaseAxiom {
  type: 'AsymmetricObjectProperty';
  property: string;
}

export interface ReflexiveObjectPropertyAxiom extends BaseAxiom {
  type: 'ReflexiveObjectProperty';
  property: string;
}

export interface IrreflexiveObjectPropertyAxiom extends BaseAxiom {
  type: 'IrreflexiveObjectProperty';
  property: string;
}

export interface SubPropertyChainOfAxiom extends BaseAxiom {
  type: 'SubPropertyChainOf';
  chain: string[];
  superProperty: string;
}

export interface SubDataPropertyOfAxiom extends BaseAxiom {
  type: 'SubDataPropertyOf';
  subProperty: string;
  superProperty: string;
}

export interface DataPropertyDomainAxiom extends BaseAxiom {
  type: 'DataPropertyDomain';
  property: string;
  domain: ClassExpression;
}

export interface DataPropertyRangeAxiom extends BaseAxiom {
  type: 'DataPropertyRange';
  property: string;
  range: string;
}

export interface FunctionalDataPropertyAxiom extends BaseAxiom {
  type: 'FunctionalDataProperty';
  property: string;
}

export interface ClassAssertionAxiom extends BaseAxiom {
  type: 'ClassAssertion';
  classExpression: ClassExpression;
  individual: string;
}

export interface ObjectPropertyAssertionAxiom extends BaseAxiom {
  type: 'ObjectPropertyAssertion';
  property: string;
  subject: string;
  object: string;
}

export interface NegativeObjectPropertyAssertionAxiom extends BaseAxiom {
  type: 'NegativeObjectPropertyAssertion';
  property: string;
  subject: string;
  object: string;
}

export interface DataPropertyAssertionAxiom extends BaseAxiom {
  type: 'DataPropertyAssertion';
  property: string;
  subject: string;
  value: Literal;
}

export interface NegativeDataPropertyAssertionAxiom extends BaseAxiom {
  type: 'NegativeDataPropertyAssertion';
  property: string;
  subject: string;
  value: Literal;
}

export interface EquivalentDataPropertiesAxiom extends BaseAxiom {
  type: 'EquivalentDataProperties';
  properties: string[];
}

export interface DisjointDataPropertiesAxiom extends BaseAxiom {
  type: 'DisjointDataProperties';
  properties: string[];
}

export interface HasKeyAxiom extends BaseAxiom {
  type: 'HasKey';
  classExpression: ClassExpression;
  properties?: string[];
  objectProperties?: string[];
  dataProperties?: string[];
}

export interface SameIndividualAxiom extends BaseAxiom {
  type: 'SameIndividual';
  individuals: string[];
}

export interface DifferentIndividualsAxiom extends BaseAxiom {
  type: 'DifferentIndividuals';
  individuals: string[];
}

export interface AnnotationAssertionAxiom extends BaseAxiom {
  type: 'AnnotationAssertion';
  property: string;
  subject: string;
  value: string | Literal;
}

export interface SubAnnotationPropertyOfAxiom extends BaseAxiom {
  type: 'SubAnnotationPropertyOf';
  subProperty: string;
  superProperty: string;
}

export interface AnnotationPropertyDomainAxiom extends BaseAxiom {
  type: 'AnnotationPropertyDomain';
  property: string;
  domain: string;
}

export interface AnnotationPropertyRangeAxiom extends BaseAxiom {
  type: 'AnnotationPropertyRange';
  property: string;
  range: string;
}

export type OWLAxiom =
  | DeclarationAxiom
  | SubClassOfAxiom
  | EquivalentClassesAxiom
  | DisjointClassesAxiom
  | DisjointUnionAxiom
  | SubObjectPropertyOfAxiom
  | EquivalentObjectPropertiesAxiom
  | DisjointObjectPropertiesAxiom
  | InverseObjectPropertiesAxiom
  | ObjectPropertyDomainAxiom
  | ObjectPropertyRangeAxiom
  | FunctionalObjectPropertyAxiom
  | InverseFunctionalObjectPropertyAxiom
  | TransitiveObjectPropertyAxiom
  | SymmetricObjectPropertyAxiom
  | AsymmetricObjectPropertyAxiom
  | ReflexiveObjectPropertyAxiom
  | IrreflexiveObjectPropertyAxiom
  | SubPropertyChainOfAxiom
  | SubDataPropertyOfAxiom
  | EquivalentDataPropertiesAxiom
  | DisjointDataPropertiesAxiom
  | DataPropertyDomainAxiom
  | DataPropertyRangeAxiom
  | FunctionalDataPropertyAxiom
  | HasKeyAxiom
  | ClassAssertionAxiom
  | ObjectPropertyAssertionAxiom
  | NegativeObjectPropertyAssertionAxiom
  | DataPropertyAssertionAxiom
  | NegativeDataPropertyAssertionAxiom
  | SameIndividualAxiom
  | DifferentIndividualsAxiom
  | AnnotationAssertionAxiom
  | SubAnnotationPropertyOfAxiom
  | AnnotationPropertyDomainAxiom
  | AnnotationPropertyRangeAxiom;

export type DistributiveOmit<T, K extends keyof any> = T extends any
  ? Omit<T, K>
  : never;

export type OWLAxiomInput = DistributiveOmit<OWLAxiom, 'id'> & { id?: string };


export const OWL = {
  Thing: 'http://www.w3.org/2002/07/owl#Thing',
  Nothing: 'http://www.w3.org/2002/07/owl#Nothing',
  topObjectProperty: 'http://www.w3.org/2002/07/owl#topObjectProperty',
  bottomObjectProperty: 'http://www.w3.org/2002/07/owl#bottomObjectProperty',
  topDataProperty: 'http://www.w3.org/2002/07/owl#topDataProperty',
  bottomDataProperty: 'http://www.w3.org/2002/07/owl#bottomDataProperty',
} as const;

export const RDF = {
  type: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
  Property: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#Property',
  PlainLiteral: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#PlainLiteral',
  langString: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#langString',
} as const;

export const RDFS = {
  Literal: 'http://www.w3.org/2000/01/rdf-schema#Literal',
  label: 'http://www.w3.org/2000/01/rdf-schema#label',
  comment: 'http://www.w3.org/2000/01/rdf-schema#comment',
  subClassOf: 'http://www.w3.org/2000/01/rdf-schema#subClassOf',
  subPropertyOf: 'http://www.w3.org/2000/01/rdf-schema#subPropertyOf',
  domain: 'http://www.w3.org/2000/01/rdf-schema#domain',
  range: 'http://www.w3.org/2000/01/rdf-schema#range',
  seeAlso: 'http://www.w3.org/2000/01/rdf-schema#seeAlso',
  isDefinedBy: 'http://www.w3.org/2000/01/rdf-schema#isDefinedBy',
} as const;

export const XSD = {
  string: 'http://www.w3.org/2001/XMLSchema#string',
  integer: 'http://www.w3.org/2001/XMLSchema#integer',
  nonNegativeInteger: 'http://www.w3.org/2001/XMLSchema#nonNegativeInteger',
  positiveInteger: 'http://www.w3.org/2001/XMLSchema#positiveInteger',
  boolean: 'http://www.w3.org/2001/XMLSchema#boolean',
  decimal: 'http://www.w3.org/2001/XMLSchema#decimal',
  float: 'http://www.w3.org/2001/XMLSchema#float',
  double: 'http://www.w3.org/2001/XMLSchema#double',
  dateTime: 'http://www.w3.org/2001/XMLSchema#dateTime',
} as const;
