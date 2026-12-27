/**
 * Basic Formal Ontology (BFO 2020 / ISO/IEC 21838-2) seed definitions, IRIs, and axioms.
 */

import { OWLAxiomInput, OWLClass, OWLObjectProperty } from './types.js';

export const BFO_NAMESPACE = 'http://purl.obolibrary.org/obo/';

export const BFO = {
  // Classes
  Entity: `${BFO_NAMESPACE}BFO_0000001`,
  Continuant: `${BFO_NAMESPACE}BFO_0000002`,
  Occurrent: `${BFO_NAMESPACE}BFO_0000003`,
  IndependentContinuant: `${BFO_NAMESPACE}BFO_0000004`,
  SpatialRegion: `${BFO_NAMESPACE}BFO_0000006`,
  TemporalRegion: `${BFO_NAMESPACE}BFO_0000008`,
  SpatiotemporalRegion: `${BFO_NAMESPACE}BFO_0000011`,
  Process: `${BFO_NAMESPACE}BFO_0000015`,
  Disposition: `${BFO_NAMESPACE}BFO_0000016`,
  RealizableEntity: `${BFO_NAMESPACE}BFO_0000017`,
  Quality: `${BFO_NAMESPACE}BFO_0000019`,
  SpecificallyDependentContinuant: `${BFO_NAMESPACE}BFO_0000020`,
  Role: `${BFO_NAMESPACE}BFO_0000023`,
  GenericallyDependentContinuant: `${BFO_NAMESPACE}BFO_0000031`,
  Function: `${BFO_NAMESPACE}BFO_0000034`,
  ProcessBoundary: `${BFO_NAMESPACE}BFO_0000035`,
  MaterialEntity: `${BFO_NAMESPACE}BFO_0000040`,
  ImmaterialEntity: `${BFO_NAMESPACE}BFO_0000141`,
  Site: `${BFO_NAMESPACE}BFO_0000029`,
  ContinuantFiatBoundary: `${BFO_NAMESPACE}BFO_0000140`,

  // Properties (BFO & RO)
  partOf: `${BFO_NAMESPACE}BFO_0000050`,
  hasPart: `${BFO_NAMESPACE}BFO_0000051`,
  participatesIn: `${BFO_NAMESPACE}RO_0000056`,
  hasParticipant: `${BFO_NAMESPACE}RO_0000057`,
  hasRole: `${BFO_NAMESPACE}RO_0000087`,
  roleOf: `${BFO_NAMESPACE}RO_0000081`,
  hasFunction: `${BFO_NAMESPACE}RO_0000085`,
  functionOf: `${BFO_NAMESPACE}RO_0000079`,
  hasQuality: `${BFO_NAMESPACE}RO_0000086`,
  qualityOf: `${BFO_NAMESPACE}RO_0000080`,
  occursIn: `${BFO_NAMESPACE}BFO_0000066`,
} as const;

export interface BFOClassDefinition {
  iri: string;
  label: string;
  definition: string;
  parentIri?: string;
}

export interface BFOPropertyDefinition {
  iri: string;
  label: string;
  definition: string;
  domain?: string;
  range?: string;
  characteristics?: Array<'Transitive' | 'Reflexive' | 'Symmetric' | 'Functional'>;
  inverseOf?: string;
}

export const BFO_CLASS_DEFINITIONS: BFOClassDefinition[] = [
  {
    iri: BFO.Entity,
    label: 'entity',
    definition: 'An entity is anything that exists or has existed or will exist.',
  },
  {
    iri: BFO.Continuant,
    label: 'continuant',
    definition: 'An entity that persists, endures, or continues to exist through time while maintaining its identity.',
    parentIri: BFO.Entity,
  },
  {
    iri: BFO.Occurrent,
    label: 'occurrent',
    definition: 'An entity that unfolds itself through time or is the instantaneous boundary of such an entity.',
    parentIri: BFO.Entity,
  },
  {
    iri: BFO.IndependentContinuant,
    label: 'independent continuant',
    definition: 'A continuant that is a bearer of quality and realizable entities, in which other entities inhere and which itself cannot inhere in anything.',
    parentIri: BFO.Continuant,
  },
  {
    iri: BFO.MaterialEntity,
    label: 'material entity',
    definition: 'An independent continuant that has some portion of matter as proper or improper continuant part.',
    parentIri: BFO.IndependentContinuant,
  },
  {
    iri: BFO.ImmaterialEntity,
    label: 'immaterial entity',
    definition: 'An independent continuant that contains no portions of matter as continuant parts.',
    parentIri: BFO.IndependentContinuant,
  },
  {
    iri: BFO.SpecificallyDependentContinuant,
    label: 'specifically dependent continuant',
    definition: 'A continuant that inheres in or is borne by other entities and does not exist in the absence of those entities.',
    parentIri: BFO.Continuant,
  },
  {
    iri: BFO.RealizableEntity,
    label: 'realizable entity',
    definition: 'A specifically dependent continuant that is exhibited or manifested in occurrents of certain types.',
    parentIri: BFO.SpecificallyDependentContinuant,
  },
  {
    iri: BFO.Role,
    label: 'role',
    definition: 'A realizable entity which exists because the bearer is in some special physical, social, or legal condition.',
    parentIri: BFO.RealizableEntity,
  },
  {
    iri: BFO.Disposition,
    label: 'disposition',
    definition: 'A realizable entity that is a tendency of a bearer to exhibit certain behavior under specific conditions.',
    parentIri: BFO.RealizableEntity,
  },
  {
    iri: BFO.Function,
    label: 'function',
    definition: 'A disposition that exists in virtue of the bearer’s physical make-up and being selected, designed, or evolved.',
    parentIri: BFO.Disposition,
  },
  {
    iri: BFO.Quality,
    label: 'quality',
    definition: 'A specifically dependent continuant that in any of its aspects cannot exist without some independent continuant.',
    parentIri: BFO.SpecificallyDependentContinuant,
  },
  {
    iri: BFO.GenericallyDependentContinuant,
    label: 'generically dependent continuant',
    definition: 'A continuant that is dependent on one or other independent continuants, and can migrate from bearer to bearer.',
    parentIri: BFO.Continuant,
  },
  {
    iri: BFO.Process,
    label: 'process',
    definition: 'An occurrent that has temporal proper parts and for some time t, p s-depends_on some material entity at t.',
    parentIri: BFO.Occurrent,
  },
  {
    iri: BFO.ProcessBoundary,
    label: 'process boundary',
    definition: 'A temporal part of a process that is instantaneous.',
    parentIri: BFO.Occurrent,
  },
  {
    iri: BFO.TemporalRegion,
    label: 'temporal region',
    definition: 'An occurrent that is part of time.',
    parentIri: BFO.Occurrent,
  },
  {
    iri: BFO.SpatiotemporalRegion,
    label: 'spatiotemporal region',
    definition: 'An occurrent at which a process occurs.',
    parentIri: BFO.Occurrent,
  },
];

export const BFO_PROPERTY_DEFINITIONS: BFOPropertyDefinition[] = [
  {
    iri: BFO.partOf,
    label: 'part of',
    definition: 'A primitive transitive and reflexive relation holding between two continuants or two occurrents.',
    characteristics: ['Transitive', 'Reflexive'],
    inverseOf: BFO.hasPart,
  },
  {
    iri: BFO.hasPart,
    label: 'has part',
    definition: 'The inverse of part of.',
    characteristics: ['Transitive', 'Reflexive'],
    inverseOf: BFO.partOf,
  },
  {
    iri: BFO.hasRole,
    label: 'has role',
    definition: 'A relation holding between an independent continuant and a role inhering in it.',
    domain: BFO.IndependentContinuant,
    range: BFO.Role,
    inverseOf: BFO.roleOf,
  },
  {
    iri: BFO.roleOf,
    label: 'role of',
    definition: 'A relation holding between a role and the independent continuant bearer.',
    domain: BFO.Role,
    range: BFO.IndependentContinuant,
    inverseOf: BFO.hasRole,
  },
  {
    iri: BFO.hasQuality,
    label: 'has quality',
    definition: 'A relation holding between an independent continuant and a quality that inheres in it.',
    domain: BFO.IndependentContinuant,
    range: BFO.Quality,
    inverseOf: BFO.qualityOf,
  },
  {
    iri: BFO.participatesIn,
    label: 'participates in',
    definition: 'A relation between a continuant and a process, in which the continuant participates.',
    domain: BFO.Continuant,
    range: BFO.Process,
    inverseOf: BFO.hasParticipant,
  },
  {
    iri: BFO.hasParticipant,
    label: 'has participant',
    definition: 'The inverse of participates in.',
    domain: BFO.Process,
    range: BFO.Continuant,
    inverseOf: BFO.participatesIn,
  },
];

/**
 * Standard disjointness groupings in BFO ISO/IEC 21838-2.
 */
export const BFO_DISJOINT_GROUPS: string[][] = [
  // Continuant vs Occurrent
  [BFO.Continuant, BFO.Occurrent],
  // Independent vs Specifically Dependent vs Generically Dependent
  [
    BFO.IndependentContinuant,
    BFO.SpecificallyDependentContinuant,
    BFO.GenericallyDependentContinuant,
  ],
  // Material vs Immaterial
  [BFO.MaterialEntity, BFO.ImmaterialEntity],
  // Realizable Entity vs Quality
  [BFO.RealizableEntity, BFO.Quality],
  // Disposition vs Role
  [BFO.Disposition, BFO.Role],
];

/**
 * Generate all seed axioms for BFO 2020.
 */
export function getBFOSeedAxioms(): OWLAxiomInput[] {
  const axioms: OWLAxiomInput[] = [];

  // Declarations & SubClassOf for classes
  for (const c of BFO_CLASS_DEFINITIONS) {
    const owlClass: OWLClass = {
      type: 'Class',
      iri: c.iri,
      label: c.label,
    };
    axioms.push({
      type: 'Declaration',
      entity: owlClass,
    });
    if (c.parentIri) {
      axioms.push({
        type: 'SubClassOf',
        subClass: { type: 'Class', iri: c.iri },
        superClass: { type: 'Class', iri: c.parentIri },
      });
    }
  }

  // Declarations, domain, range, characteristics for properties
  for (const p of BFO_PROPERTY_DEFINITIONS) {
    const prop: OWLObjectProperty = {
      type: 'ObjectProperty',
      iri: p.iri,
      label: p.label,
    };
    axioms.push({
      type: 'Declaration',
      entity: prop,
    });
    if (p.domain) {
      axioms.push({
        type: 'ObjectPropertyDomain',
        property: p.iri,
        domain: { type: 'Class', iri: p.domain },
      });
    }
    if (p.range) {
      axioms.push({
        type: 'ObjectPropertyRange',
        property: p.iri,
        range: { type: 'Class', iri: p.range },
      });
    }
    if (p.characteristics?.includes('Transitive')) {
      axioms.push({
        type: 'TransitiveObjectProperty',
        property: p.iri,
      });
    }
    if (p.characteristics?.includes('Reflexive')) {
      axioms.push({
        type: 'ReflexiveObjectProperty',
        property: p.iri,
      });
    }
    if (p.inverseOf) {
      axioms.push({
        type: 'InverseObjectProperties',
        property1: p.iri,
        property2: p.inverseOf,
      });
    }
  }

  // DisjointClasses axioms
  for (const group of BFO_DISJOINT_GROUPS) {
    axioms.push({
      type: 'DisjointClasses',
      classExpressions: group.map((iri) => ({ type: 'Class', iri })),
    });
  }

  return axioms;
}
