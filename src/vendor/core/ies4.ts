/**
 * UK MoD Information Exchange Standard 4 (IES4 / BORO 4D Extensionalist) seed definitions,
 * IRIs, axioms, and seed ontology factory.
 */

import { Ontology } from './model.js';
import {
  OWLAxiomInput,
  OWLClass,
  OWLDataProperty,
  OWLObjectProperty,
  XSD,
} from './types.js';

export const IES4_NAMESPACE = 'http://ies.data.gov.uk/ontology/ies4#';

export const IES4 = {
  // Ground / 4D Spacetime Worms & Temporal Slices
  ExchangedItem: `${IES4_NAMESPACE}ExchangedItem`,
  Element: `${IES4_NAMESPACE}Element`,
  Entity: `${IES4_NAMESPACE}Entity`,
  Person: `${IES4_NAMESPACE}Person`,
  Device: `${IES4_NAMESPACE}Device`,
  Location: `${IES4_NAMESPACE}Location`,
  GeoPoint: `${IES4_NAMESPACE}GeoPoint`,
  State: `${IES4_NAMESPACE}State`,
  PersonState: `${IES4_NAMESPACE}PersonState`,
  DeviceState: `${IES4_NAMESPACE}DeviceState`,
  BoundingState: `${IES4_NAMESPACE}BoundingState`,
  BirthState: `${IES4_NAMESPACE}BirthState`,
  DeathState: `${IES4_NAMESPACE}DeathState`,
  InLocation: `${IES4_NAMESPACE}InLocation`,

  // 4D Events & Participations
  Event: `${IES4_NAMESPACE}Event`,
  EventParticipant: `${IES4_NAMESPACE}EventParticipant`,
  Communication: `${IES4_NAMESPACE}Communication`,
  Observation: `${IES4_NAMESPACE}Observation`,

  // Powertypes & Classifications
  ClassOfElement: `${IES4_NAMESPACE}ClassOfElement`,
  ClassOfState: `${IES4_NAMESPACE}ClassOfState`,
  UnitOfMeasure: `${IES4_NAMESPACE}UnitOfMeasure`,

  // Epistemic Assessments & Identifiers
  Assess: `${IES4_NAMESPACE}Assess`,
  AssessToBeTrue: `${IES4_NAMESPACE}AssessToBeTrue`,
  AssessToBeFalse: `${IES4_NAMESPACE}AssessToBeFalse`,
  Identifier: `${IES4_NAMESPACE}Identifier`,
  Name: `${IES4_NAMESPACE}Name`,
  NamingScheme: `${IES4_NAMESPACE}NamingScheme`,
  Measure: `${IES4_NAMESPACE}Measure`,
  MeasureValue: `${IES4_NAMESPACE}MeasureValue`,

  // ObjectProperties
  isPartOf: `${IES4_NAMESPACE}isPartOf`,
  isStateOf: `${IES4_NAMESPACE}isStateOf`,
  inLocation: `${IES4_NAMESPACE}inLocation`,
  isStartOf: `${IES4_NAMESPACE}isStartOf`,
  isEndOf: `${IES4_NAMESPACE}isEndOf`,
  isParticipantIn: `${IES4_NAMESPACE}isParticipantIn`,
  hasParticipant: `${IES4_NAMESPACE}hasParticipant`,
  isClassifiedBy: `${IES4_NAMESPACE}isClassifiedBy`,
  assesses: `${IES4_NAMESPACE}assesses`,
  isIdentifiedBy: `${IES4_NAMESPACE}isIdentifiedBy`,
  hasCharacteristic: `${IES4_NAMESPACE}hasCharacteristic`,
  hasValue: `${IES4_NAMESPACE}hasValue`,

  // DataProperties
  representationValue: `${IES4_NAMESPACE}representationValue`,
  iso8601PeriodRepresentation: `${IES4_NAMESPACE}iso8601PeriodRepresentation`,
  hmlConfidence: `${IES4_NAMESPACE}hmlConfidence`,
} as const;

export interface IES4ClassDefinition {
  iri: string;
  label: string;
  definition: string;
  parentIri?: string;
}

export interface IES4PropertyDefinition {
  iri: string;
  label: string;
  definition: string;
  domain?: string;
  range?: string;
  characteristics?: Array<'Transitive' | 'Reflexive' | 'Symmetric' | 'Functional'>;
  inverseOf?: string;
}

export const IES4_CLASS_DEFINITIONS: IES4ClassDefinition[] = [
  // Ground / 4D Spacetime Worms & Temporal Slices
  {
    iri: IES4.ExchangedItem,
    label: 'exchanged item',
    definition: 'Top-level class of all items exchanged under the IES4 standard.',
  },
  {
    iri: IES4.Element,
    label: 'element',
    definition: 'A 4D spatiotemporal individual (entity, state, or event) with physical or temporal extent.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.Entity,
    label: 'entity',
    definition: 'A maximal 4D spacetime worm persisting across its full existence.',
    parentIri: IES4.Element,
  },
  {
    iri: IES4.Person,
    label: 'person',
    definition: 'A human entity tracked as a 4D spacetime worm.',
    parentIri: IES4.Entity,
  },
  {
    iri: IES4.Device,
    label: 'device',
    definition: 'An engineered physical apparatus or equipment entity.',
    parentIri: IES4.Entity,
  },
  {
    iri: IES4.Location,
    label: 'location',
    definition: 'A 4D spatial or geographic entity.',
    parentIri: IES4.Entity,
  },
  {
    iri: IES4.GeoPoint,
    label: 'geo point',
    definition: 'A point location specified by geographic coordinates.',
    parentIri: IES4.Location,
  },
  {
    iri: IES4.State,
    label: 'state',
    definition: 'A temporal slice or stage of an entity during a period of its existence.',
    parentIri: IES4.Element,
  },
  {
    iri: IES4.PersonState,
    label: 'person state',
    definition: 'A temporal state of a Person entity.',
    parentIri: IES4.State,
  },
  {
    iri: IES4.DeviceState,
    label: 'device state',
    definition: 'A temporal state of a Device entity.',
    parentIri: IES4.State,
  },
  {
    iri: IES4.BoundingState,
    label: 'bounding state',
    definition: 'An instantaneous or boundary state marking the start or end of an Element.',
    parentIri: IES4.State,
  },
  {
    iri: IES4.BirthState,
    label: 'birth state',
    definition: 'The bounding state marking the commencement of a Person or living Entity.',
    parentIri: IES4.BoundingState,
  },
  {
    iri: IES4.DeathState,
    label: 'death state',
    definition: 'The bounding state marking the termination of a Person or living Entity.',
    parentIri: IES4.BoundingState,
  },
  {
    iri: IES4.InLocation,
    label: 'in location',
    definition: 'A state of an Element being situated at a Location over a temporal extent.',
    parentIri: IES4.State,
  },

  // 4D Events & Participations
  {
    iri: IES4.Event,
    label: 'event',
    definition: 'A 4D occurrence or interaction unfolding across a bounded spacetime region.',
    parentIri: IES4.Element,
  },
  {
    iri: IES4.EventParticipant,
    label: 'event participant',
    definition: 'A participating state of an Entity during an Event.',
    parentIri: IES4.State,
  },
  {
    iri: IES4.Communication,
    label: 'communication',
    definition: 'An Event in which information is transmitted between participants.',
    parentIri: IES4.Event,
  },
  {
    iri: IES4.Observation,
    label: 'observation',
    definition: 'An Event in which an actor or sensor observes an Element or phenomenon.',
    parentIri: IES4.Event,
  },

  // Powertypes & Classifications
  {
    iri: IES4.ClassOfElement,
    label: 'class of element',
    definition: 'A powertype or extensional classification whose instances are Elements.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.ClassOfState,
    label: 'class of state',
    definition: 'A powertype classifying temporal States of Entities.',
    parentIri: IES4.ClassOfElement,
  },
  {
    iri: IES4.UnitOfMeasure,
    label: 'unit of measure',
    definition: 'A standardized classification of quantitative measurement units.',
    parentIri: IES4.ClassOfElement,
  },

  // Epistemic Assessments & Identifiers
  {
    iri: IES4.Assess,
    label: 'assess',
    definition: 'An epistemic assessment regarding the truth or reliability of an ExchangedItem.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.AssessToBeTrue,
    label: 'assess to be true',
    definition: 'An epistemic assessment asserting that the target item is true.',
    parentIri: IES4.Assess,
  },
  {
    iri: IES4.AssessToBeFalse,
    label: 'assess to be false',
    definition: 'An epistemic assessment asserting that the target item is false.',
    parentIri: IES4.Assess,
  },
  {
    iri: IES4.Identifier,
    label: 'identifier',
    definition: 'An informational designation or token identifying an ExchangedItem.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.Name,
    label: 'name',
    definition: 'A human-readable or governed lexical Identifier.',
    parentIri: IES4.Identifier,
  },
  {
    iri: IES4.NamingScheme,
    label: 'naming scheme',
    definition: 'A governed scheme defining syntax and provenance rules for Identifiers and Names.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.Measure,
    label: 'measure',
    definition: 'A quantitative or qualitative characteristic ascribed to an Element.',
    parentIri: IES4.ExchangedItem,
  },
  {
    iri: IES4.MeasureValue,
    label: 'measure value',
    definition: 'A concrete representational value belonging to a Measure.',
    parentIri: IES4.ExchangedItem,
  },
];

export const IES4_PROPERTY_DEFINITIONS: IES4PropertyDefinition[] = [
  {
    iri: IES4.isPartOf,
    label: 'is part of',
    definition: 'A transitive 4D mereological parthood relation between Elements.',
    domain: IES4.Element,
    range: IES4.Element,
    characteristics: ['Transitive'],
  },
  {
    iri: IES4.isStateOf,
    label: 'is state of',
    definition: 'Links a temporal State slice to the 4D Entity of which it is a stage.',
    domain: IES4.State,
    range: IES4.Entity,
  },
  {
    iri: IES4.inLocation,
    label: 'in location',
    definition: 'Relates an Element to a Location it occupies.',
    domain: IES4.Element,
    range: IES4.Location,
  },
  {
    iri: IES4.isStartOf,
    label: 'is start of',
    definition: 'Relates a BoundingState to the Element whose temporal extent it initiates.',
    domain: IES4.BoundingState,
    range: IES4.Element,
  },
  {
    iri: IES4.isEndOf,
    label: 'is end of',
    definition: 'Relates a BoundingState to the Element whose temporal extent it terminates.',
    domain: IES4.BoundingState,
    range: IES4.Element,
  },
  {
    iri: IES4.isParticipantIn,
    label: 'is participant in',
    definition: 'Relates an EventParticipant state to the Event in which it participates.',
    domain: IES4.EventParticipant,
    range: IES4.Event,
    inverseOf: IES4.hasParticipant,
  },
  {
    iri: IES4.hasParticipant,
    label: 'has participant',
    definition: 'Inverse of isParticipantIn; relates an Event to an EventParticipant.',
    domain: IES4.Event,
    range: IES4.EventParticipant,
    inverseOf: IES4.isParticipantIn,
  },
  {
    iri: IES4.isClassifiedBy,
    label: 'is classified by',
    definition: 'Relates an Element to a ClassOfElement powertype that classifies it.',
    domain: IES4.Element,
    range: IES4.ClassOfElement,
  },
  {
    iri: IES4.assesses,
    label: 'assesses',
    definition: 'Relates an Assess judgment to the ExchangedItem being evaluated.',
    domain: IES4.Assess,
    range: IES4.ExchangedItem,
  },
  {
    iri: IES4.isIdentifiedBy,
    label: 'is identified by',
    definition: 'Relates an ExchangedItem to an Identifier designating it.',
    domain: IES4.ExchangedItem,
    range: IES4.Identifier,
  },
  {
    iri: IES4.hasCharacteristic,
    label: 'has characteristic',
    definition: 'Relates an Element to a Measure representing one of its characteristics.',
    domain: IES4.Element,
    range: IES4.Measure,
  },
  {
    iri: IES4.hasValue,
    label: 'has value',
    definition: 'Relates a Measure to its MeasureValue.',
    domain: IES4.Measure,
    range: IES4.MeasureValue,
  },
];

export const IES4_DATA_PROPERTY_DEFINITIONS: IES4PropertyDefinition[] = [
  {
    iri: IES4.representationValue,
    label: 'representation value',
    definition: 'Literal string or lexical representation of an Identifier, Name, or MeasureValue.',
    domain: IES4.ExchangedItem,
    range: XSD.string,
  },
  {
    iri: IES4.iso8601PeriodRepresentation,
    label: 'ISO 8601 period representation',
    definition: 'ISO 8601 formatted date/time or period literal for a temporal Element or BoundingState.',
    domain: IES4.Element,
    range: XSD.string,
  },
  {
    iri: IES4.hmlConfidence,
    label: 'HML confidence',
    definition: 'High/Medium/Low confidence rating recorded on an epistemic Assess node.',
    domain: IES4.Assess,
    range: XSD.string,
  },
];

/**
 * Standard disjointness groupings for IES4 4D ontology seed.
 */
export const IES4_DISJOINT_GROUPS: string[][] = [
  [IES4.Entity, IES4.Event, IES4.ClassOfElement, IES4.Assess],
  [IES4.AssessToBeTrue, IES4.AssessToBeFalse],
];

/**
 * Generate all seed axioms for the UK MoD IES4 / BORO 4D ontology.
 */
export function getIES4SeedAxioms(): OWLAxiomInput[] {
  const axioms: OWLAxiomInput[] = [];

  for (const c of IES4_CLASS_DEFINITIONS) {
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

  const emittedInversePairs = new Set<string>();
  for (const p of IES4_PROPERTY_DEFINITIONS) {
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
    if (p.characteristics?.includes('Symmetric')) {
      axioms.push({
        type: 'SymmetricObjectProperty',
        property: p.iri,
      });
    }
    if (p.characteristics?.includes('Functional')) {
      axioms.push({
        type: 'FunctionalObjectProperty',
        property: p.iri,
      });
    }
    if (p.inverseOf) {
      const pairKey = [p.iri, p.inverseOf].sort().join('|');
      if (!emittedInversePairs.has(pairKey)) {
        emittedInversePairs.add(pairKey);
        axioms.push({
          type: 'InverseObjectProperties',
          property1: p.iri,
          property2: p.inverseOf,
        });
      }
    }
  }

  for (const dp of IES4_DATA_PROPERTY_DEFINITIONS) {
    const dataProp: OWLDataProperty = {
      type: 'DataProperty',
      iri: dp.iri,
      label: dp.label,
    };
    axioms.push({
      type: 'Declaration',
      entity: dataProp,
    });
    if (dp.domain) {
      axioms.push({
        type: 'DataPropertyDomain',
        property: dp.iri,
        domain: { type: 'Class', iri: dp.domain },
      });
    }
    if (dp.range) {
      axioms.push({
        type: 'DataPropertyRange',
        property: dp.iri,
        range: dp.range,
      });
    }
    if (dp.characteristics?.includes('Functional')) {
      axioms.push({
        type: 'FunctionalDataProperty',
        property: dp.iri,
      });
    }
  }

  for (const group of IES4_DISJOINT_GROUPS) {
    axioms.push({
      type: 'DisjointClasses',
      classExpressions: group.map((iri) => ({ type: 'Class', iri })),
    });
  }

  return axioms;
}

/**
 * Create a new Ontology pre-seeded with the UK MoD IES4 / BORO 4D vocabulary.
 */
export function createIES4SeedOntology(iri = 'http://example.org/ies4-ontology#'): Ontology {
  const ontology = new Ontology(iri);
  ontology.setPrefix('ies', IES4_NAMESPACE);
  ontology.setPrefix('', iri);
  ontology.addAxioms(getIES4SeedAxioms());
  return ontology;
}
