/**
 * Metaphysical Stratification Engine:
 * Pluggable StratumProfile registry, ontology entity stratum classifier,
 * and cross-stratum ontological guardrail validator.
 */

import { BFO, BFO_NAMESPACE } from './bfo.js';
import { IES4, IES4_NAMESPACE } from './ies4.js';
import { Ontology } from './model.js';
import {
  ClassExpression,
  RDF,
  RDFS,
} from './types.js';

export const LEURN_STRATUM_ANNOTATION_IRI = 'https://leurn.app/ontology#stratum';

export type StratumSigilKind = 'cont' | 'proc' | 'role' | 'gdc' | 'qual' | 'ind';

export type MetaphysicalParadigm = '3d-realist' | '4d-extensional' | 'custom';

export interface StratumMatchRule {
  anchorIris: string[];
  namespacePrefixes?: string[];
  localNamePatterns?: string[];
}

export interface StratumDefinition {
  id: string;
  order: number;
  zElevation: number;
  title: string;
  shortTag: string;
  subtitle?: string;
  sigilKind: StratumSigilKind;
  defaultSuperClassIri?: string;
  matchRule: StratumMatchRule;
  isCustom?: boolean;
}

export interface CrossStratumConstraint {
  id: string;
  predicateIris: string[];
  allowedSourceStrata?: string[];
  allowedTargetStrata?: string[];
  forbidCrossStrataPairs?: Array<[string, string]>;
  message: string;
}

export interface StratumProfile {
  id: string;
  label: string;
  paradigm: MetaphysicalParadigm;
  description: string;
  strata: StratumDefinition[];
  constraints: CrossStratumConstraint[];
}

export interface StratumHierarchyContext {
  subClassMap?: Map<string, Set<string>>;
  individualTypes?: Map<string, Set<string>>;
}

export interface CrossStratumValidationResult {
  valid: boolean;
  violation?: string;
  constraintId?: string;
}

const IAO_NAMESPACE = 'http://purl.obolibrary.org/obo/IAO_';
const SKOS_NAMESPACE = 'http://www.w3.org/2004/02/skos/core#';

export const BFO_3D_PROFILE: StratumProfile = {
  id: 'bfo-2020-3d',
  label: 'BFO 2020 + IAO + SKOS (3D Realist)',
  paradigm: '3d-realist',
  description:
    'Four-stratum 3D realist stratification separating material ground, dependent realizables/qualities, occurrents in time, and generically dependent information artifacts.',
  strata: [
    {
      id: 'stratum-iv-info',
      order: 0,
      zElevation: 3,
      title: 'Information & Controlled Vocabularies',
      shortTag: 'IV · ICE / SKOS',
      subtitle: 'Generically dependent continuants, IAO information artifacts, and SKOS concepts',
      sigilKind: 'gdc',
      defaultSuperClassIri: BFO.GenericallyDependentContinuant,
      matchRule: {
        anchorIris: [
          BFO.GenericallyDependentContinuant,
          `${IAO_NAMESPACE}0000030`,
          `${SKOS_NAMESPACE}Concept`,
          `${SKOS_NAMESPACE}ConceptScheme`,
          `${SKOS_NAMESPACE}Collection`,
        ],
        namespacePrefixes: [IAO_NAMESPACE, SKOS_NAMESPACE],
        localNamePatterns: [
          'InformationContentEntity',
          'DirectiveInformationContentEntity',
          'PlanSpecification',
          'Result',
          'AnalyticalResult',
          'MeasuredValue',
          'TestMethod',
          'Document',
          'Datum',
          'Concept',
          'ConceptScheme',
        ],
      },
    },
    {
      id: 'stratum-iii-occurrent',
      order: 1,
      zElevation: 2,
      title: 'Occurrents & Processes in Time',
      shortTag: 'III · OCCURRENT',
      subtitle: 'Processes, process boundaries, temporal and spatiotemporal regions',
      sigilKind: 'proc',
      defaultSuperClassIri: BFO.Process,
      matchRule: {
        anchorIris: [
          BFO.Occurrent,
          BFO.Process,
          BFO.ProcessBoundary,
          BFO.TemporalRegion,
          BFO.SpatiotemporalRegion,
        ],
        localNamePatterns: [
          'Process',
          'Experiment',
          'Stage',
          'Operation',
          'Activity',
          'Act',
          'Mission',
        ],
      },
    },
    {
      id: 'stratum-ii-dependent',
      order: 2,
      zElevation: 1,
      title: 'Dependent Realizables & Qualities',
      shortTag: 'II · REALIZABLE / SDC',
      subtitle: 'Specifically dependent continuants: roles, dispositions, functions, and qualities',
      sigilKind: 'role',
      defaultSuperClassIri: BFO.RealizableEntity,
      matchRule: {
        anchorIris: [
          BFO.SpecificallyDependentContinuant,
          BFO.RealizableEntity,
          BFO.Role,
          BFO.Disposition,
          BFO.Function,
          BFO.Quality,
        ],
        localNamePatterns: [
          'Realizable',
          'Role',
          'Disposition',
          'Function',
          'Task',
          'Quality',
        ],
      },
    },
    {
      id: 'stratum-i-material',
      order: 3,
      zElevation: 0,
      title: 'Material & Spatial Reality',
      shortTag: 'I · MATERIAL GROUND',
      subtitle: 'Independent continuants, material entities, sites, and spatial regions',
      sigilKind: 'cont',
      defaultSuperClassIri: BFO.MaterialEntity,
      matchRule: {
        anchorIris: [
          BFO.IndependentContinuant,
          BFO.MaterialEntity,
          BFO.Site,
          BFO.SpatialRegion,
          BFO.ImmaterialEntity,
          BFO.ContinuantFiatBoundary,
        ],
        localNamePatterns: [
          'Material',
          'Lot',
          'Batch',
          'Sample',
          'Vessel',
          'Site',
          'Facility',
          'Agent',
          'Person',
          'Artifact',
        ],
      },
    },
  ],
  constraints: [
    {
      id: 'bfo-parthood-segregation',
      predicateIris: [BFO.partOf, BFO.hasPart, 'partOf', 'hasPart'],
      forbidCrossStrataPairs: [
        ['stratum-iii-occurrent', 'stratum-i-material'],
        ['stratum-i-material', 'stratum-iii-occurrent'],
        ['stratum-iii-occurrent', 'stratum-ii-dependent'],
        ['stratum-ii-dependent', 'stratum-iii-occurrent'],
        ['stratum-iii-occurrent', 'stratum-iv-info'],
        ['stratum-iv-info', 'stratum-iii-occurrent'],
      ],
      message:
        'BFO 2020 parthood segregation violation: Occurrents (Stratum III) cannot stand in partOf/hasPart relations with Continuants (Strata I, II, IV).',
    },
    {
      id: 'bfo-realizes',
      predicateIris: [`${BFO_NAMESPACE}BFO_0000055`, 'realizes'],
      allowedSourceStrata: ['stratum-iii-occurrent'],
      allowedTargetStrata: ['stratum-ii-dependent'],
      message:
        'BFO 2020 realization violation: realizes must link an Occurrent/Process (Stratum III) to a Dependent Realizable (Stratum II).',
    },
    {
      id: 'bfo-realized-by',
      predicateIris: [`${BFO_NAMESPACE}BFO_0000054`, 'realizedIn', 'realizedBy'],
      allowedSourceStrata: ['stratum-ii-dependent'],
      allowedTargetStrata: ['stratum-iii-occurrent'],
      message:
        'BFO 2020 realization violation: realizedIn/realizedBy must link a Dependent Realizable (Stratum II) to an Occurrent/Process (Stratum III).',
    },
    {
      id: 'ro-inherence',
      predicateIris: [
        BFO.hasRole,
        BFO.hasQuality,
        BFO.hasFunction,
        'hasRole',
        'hasQuality',
        'hasFunction',
      ],
      allowedSourceStrata: ['stratum-i-material'],
      allowedTargetStrata: ['stratum-ii-dependent'],
      message:
        'RO inherence violation: hasRole/hasQuality/hasFunction must relate an Independent Material bearer (Stratum I) to a Dependent Realizable or Quality (Stratum II).',
    },
  ],
};

export const IES4_4D_PROFILE: StratumProfile = {
  id: 'ies4-boro-4d',
  label: 'UK MoD IES4 / BORO (4D Extensionalist)',
  paradigm: '4d-extensional',
  description:
    'Four-stratum 4D extensionalist stratification separating spacetime worms/states, 4D events/participations, powertype classifications, and epistemic assessments/identifiers.',
  strata: [
    {
      id: 'ies-iv-epistemic',
      order: 0,
      zElevation: 3,
      title: 'Epistemic Assessments & Identifiers',
      shortTag: 'IV · EPISTEMIC / ID',
      subtitle: 'Truth assessments, identifiers, naming schemes, and characteristic measures',
      sigilKind: 'gdc',
      defaultSuperClassIri: IES4.Assess,
      matchRule: {
        anchorIris: [
          IES4.Assess,
          IES4.AssessToBeTrue,
          IES4.AssessToBeFalse,
          IES4.Identifier,
          IES4.Name,
          IES4.NamingScheme,
          IES4.Measure,
          IES4.MeasureValue,
        ],
        localNamePatterns: [
          'Assess',
          'AssessToBeTrue',
          'AssessToBeFalse',
          'Identifier',
          'Name',
          'NamingScheme',
          'Measure',
          'MeasureValue',
        ],
      },
    },
    {
      id: 'ies-iii-powertype',
      order: 1,
      zElevation: 2,
      title: 'Powertypes & Classifications',
      shortTag: 'III · POWERTYPES',
      subtitle: 'Extensional classes of elements, classes of states, and units of measure',
      sigilKind: 'role',
      defaultSuperClassIri: IES4.ClassOfElement,
      matchRule: {
        anchorIris: [
          IES4.ClassOfElement,
          IES4.ClassOfState,
          IES4.UnitOfMeasure,
        ],
        localNamePatterns: [
          'ClassOfElement',
          'ClassOfState',
          'UnitOfMeasure',
          'Role',
        ],
      },
    },
    {
      id: 'ies-ii-events',
      order: 2,
      zElevation: 1,
      title: '4D Events & Participations',
      shortTag: 'II · 4D EVENTS',
      subtitle: '4D events, communications, observations, and event participant states',
      sigilKind: 'proc',
      defaultSuperClassIri: IES4.Event,
      matchRule: {
        anchorIris: [
          IES4.Event,
          IES4.EventParticipant,
          IES4.Communication,
          IES4.Observation,
        ],
        localNamePatterns: [
          'Event',
          'EventParticipant',
          'Communication',
          'Observation',
        ],
      },
    },
    {
      id: 'ies-i-worms',
      order: 3,
      zElevation: 0,
      title: '4D Spacetime Worms & Temporal Slices',
      shortTag: 'I · 4D SPACETIME WORMS',
      subtitle: 'Enduring 4D entities, locations, temporal states, and bounding states',
      sigilKind: 'cont',
      defaultSuperClassIri: IES4.Entity,
      matchRule: {
        anchorIris: [
          IES4.Entity,
          IES4.Element,
          IES4.ExchangedItem,
          IES4.Person,
          IES4.Device,
          IES4.Location,
          IES4.GeoPoint,
          IES4.State,
          IES4.PersonState,
          IES4.DeviceState,
          IES4.BoundingState,
          IES4.BirthState,
          IES4.DeathState,
          IES4.InLocation,
        ],
        localNamePatterns: [
          'Entity',
          'Element',
          'ExchangedItem',
          'Person',
          'Device',
          'Location',
          'GeoPoint',
          'State',
          'PersonState',
          'DeviceState',
          'BoundingState',
          'BirthState',
          'DeathState',
          'InLocation',
        ],
      },
    },
  ],
  constraints: [
    {
      id: 'ies4-state-of',
      predicateIris: [IES4.isStateOf, 'isStateOf'],
      allowedSourceStrata: ['ies-i-worms'],
      allowedTargetStrata: ['ies-i-worms'],
      message:
        'IES4 state slice violation: isStateOf must connect a temporal State slice to a 4D Entity within Stratum I.',
    },
    {
      id: 'ies4-participant-in',
      predicateIris: [IES4.isParticipantIn, 'isParticipantIn'],
      allowedTargetStrata: ['ies-ii-events'],
      message:
        'IES4 event participation violation: isParticipantIn target must reside in 4D Events & Participations (Stratum II).',
    },
    {
      id: 'ies4-classified-by',
      predicateIris: [IES4.isClassifiedBy, 'isClassifiedBy'],
      allowedTargetStrata: ['ies-iii-powertype'],
      message:
        'IES4 powertype classification violation: isClassifiedBy target must reside in Powertypes & Classifications (Stratum III).',
    },
  ],
};

export const BUILT_IN_STRATUM_PROFILES: StratumProfile[] = [
  BFO_3D_PROFILE,
  IES4_4D_PROFILE,
];

const BFO_SPECIFICITY_ORDER = [
  'stratum-iv-info',
  'stratum-ii-dependent',
  'stratum-iii-occurrent',
  'stratum-i-material',
];

const IES4_SPECIFICITY_ORDER = [
  'ies-iv-epistemic',
  'ies-iii-powertype',
  'ies-ii-events',
  'ies-i-worms',
];

const TAXONOMIC_PREDICATES = new Set([
  'subClassOf',
  'inferredSubClassOf',
  'type',
  'disjointWith',
  'equivalentTo',
  RDFS.subClassOf,
  RDF.type,
  'http://www.w3.org/2002/07/owl#disjointWith',
  'http://www.w3.org/2002/07/owl#equivalentClass',
  'http://www.w3.org/2002/07/owl#sameAs',
  'http://www.w3.org/2002/07/owl#differentFrom',
]);

export function getStratumProfileById(id: string): StratumProfile {
  return BUILT_IN_STRATUM_PROFILES.find((p) => p.id === id) ?? BFO_3D_PROFILE;
}

export function detectBestStratumProfile(ontology: Ontology): StratumProfile {
  let iesScore = 0;
  let bfoScore = 0;

  const prefixes = ontology.getPrefixes();
  for (const uri of Object.values(prefixes)) {
    if (uri === IES4_NAMESPACE || uri.startsWith(IES4_NAMESPACE)) {
      iesScore += 3;
    } else if (
      uri === BFO_NAMESPACE ||
      uri.startsWith(IAO_NAMESPACE) ||
      uri.startsWith('http://purl.obolibrary.org/obo/BFO_')
    ) {
      bfoScore += 2;
    }
  }

  if (ontology.iri.includes('ies4')) {
    iesScore += 2;
  }

  for (const ent of ontology.getEntities()) {
    if (ent.iri.startsWith(IES4_NAMESPACE)) {
      iesScore += 2;
    } else if (
      ent.iri.startsWith(`${BFO_NAMESPACE}BFO_`) ||
      ent.iri.startsWith(`${BFO_NAMESPACE}RO_`) ||
      ent.iri.startsWith(IAO_NAMESPACE) ||
      ent.iri.startsWith(SKOS_NAMESPACE)
    ) {
      bfoScore += 2;
    }
  }

  for (const ax of ontology.getAxioms()) {
    if (ax.type === 'SubClassOf') {
      if (
        (ax.subClass.type === 'Class' && ax.subClass.iri.startsWith(IES4_NAMESPACE)) ||
        (ax.superClass.type === 'Class' && ax.superClass.iri.startsWith(IES4_NAMESPACE))
      ) {
        iesScore += 1;
      } else if (
        (ax.subClass.type === 'Class' && ax.subClass.iri.startsWith(BFO_NAMESPACE)) ||
        (ax.superClass.type === 'Class' && ax.superClass.iri.startsWith(BFO_NAMESPACE))
      ) {
        bfoScore += 1;
      }
    } else if (ax.type === 'ClassAssertion' && ax.classExpression.type === 'Class') {
      if (ax.classExpression.iri.startsWith(IES4_NAMESPACE)) {
        iesScore += 1;
      } else if (ax.classExpression.iri.startsWith(BFO_NAMESPACE)) {
        bfoScore += 1;
      }
    }
  }

  if (iesScore > 0 && iesScore >= bfoScore) {
    return IES4_4D_PROFILE;
  }
  return BFO_3D_PROFILE;
}

function resolveCurieIfNeeded(iri: string, ontology: Ontology): string {
  if (
    !ontology.hasEntity(iri) &&
    iri.includes(':') &&
    !iri.startsWith('http://') &&
    !iri.startsWith('https://') &&
    !iri.startsWith('urn:')
  ) {
    return ontology.resolveIri(iri);
  }
  return iri;
}

function extractLocalName(iri: string): string {
  const hashIdx = iri.lastIndexOf('#');
  const slashIdx = iri.lastIndexOf('/');
  const splitIdx = Math.max(hashIdx, slashIdx);
  if (splitIdx !== -1 && splitIdx < iri.length - 1) {
    return iri.slice(splitIdx + 1);
  }
  const colonIdx = iri.lastIndexOf(':');
  if (colonIdx !== -1 && colonIdx < iri.length - 1) {
    return iri.slice(colonIdx + 1);
  }
  return iri;
}

function tokenizeWords(input: string): string[] {
  const spaced = input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return spaced
    .split(/[^a-zA-Z0-9]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0);
}

function hasContiguousSubsequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let allMatch = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }
  return false;
}

function endsWithWordSequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  const offset = haystack.length - needle.length;
  for (let j = 0; j < needle.length; j++) {
    if (haystack[offset + j] !== needle[j]) return false;
  }
  return true;
}

function collectDirectSuperClassIris(expr: ClassExpression, out: string[]): void {
  if (expr.type === 'Class') {
    out.push(expr.iri);
  } else if (expr.type === 'ObjectIntersectionOf') {
    for (const op of expr.operands) {
      collectDirectSuperClassIris(op, out);
    }
  }
}

function gatherClosureIris(
  startIri: string,
  ontology: Ontology,
  hierarchy?: StratumHierarchyContext | null
): string[] {
  const ordered: string[] = [];
  const visited = new Set<string>();
  const queue: string[] = [startIri];

  const enqueue = (iri: string | undefined) => {
    if (!iri) return;
    const resolved = resolveCurieIfNeeded(iri, ontology);
    if (!visited.has(resolved)) {
      queue.push(resolved);
    }
  };

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    ordered.push(current);

    const hSupers = hierarchy?.subClassMap?.get(current);
    if (hSupers) {
      for (const s of hSupers) enqueue(s);
    }
    const hTypes = hierarchy?.individualTypes?.get(current);
    if (hTypes) {
      for (const t of hTypes) enqueue(t);
    }

    for (const ax of ontology.getAxiomsForEntity(current)) {
      if (ax.type === 'SubClassOf') {
        if (ax.subClass.type === 'Class' && ax.subClass.iri === current) {
          const direct: string[] = [];
          collectDirectSuperClassIris(ax.superClass, direct);
          for (const d of direct) enqueue(d);
        }
      } else if (ax.type === 'EquivalentClasses') {
        if (ax.classExpressions.some((ce) => ce.type === 'Class' && ce.iri === current)) {
          const direct: string[] = [];
          for (const ce of ax.classExpressions) {
            collectDirectSuperClassIris(ce, direct);
          }
          for (const d of direct) enqueue(d);
        }
      } else if (ax.type === 'ClassAssertion' && ax.individual === current) {
        const direct: string[] = [];
        collectDirectSuperClassIris(ax.classExpression, direct);
        for (const d of direct) enqueue(d);
      } else if (
        ax.type === 'ObjectPropertyAssertion' &&
        ax.subject === current &&
        ax.property === RDF.type
      ) {
        enqueue(ax.object);
      } else if (
        ax.type === 'AnnotationAssertion' &&
        ax.subject === current &&
        ax.property === RDF.type &&
        typeof ax.value === 'string'
      ) {
        enqueue(ax.value);
      }
    }
  }

  return ordered;
}

function getExplicitStratumOverride(
  iri: string,
  ontology: Ontology,
  profile: StratumProfile
): StratumDefinition | undefined {
  for (const ax of ontology.getAxiomsForEntity(iri)) {
    if (
      ax.type === 'AnnotationAssertion' &&
      ax.subject === iri &&
      ax.property === LEURN_STRATUM_ANNOTATION_IRI
    ) {
      const val = typeof ax.value === 'string' ? ax.value : ax.value.value;
      const trimmed = val.trim();
      const exact = profile.strata.find((s) => s.id === trimmed);
      if (exact) return exact;
      const lower = trimmed.toLowerCase();
      const fuzzy = profile.strata.find(
        (s) =>
          s.id.toLowerCase() === lower ||
          s.shortTag.toLowerCase() === lower ||
          s.title.toLowerCase() === lower
      );
      if (fuzzy) return fuzzy;
    }
  }
  return undefined;
}

function orderStrataBySpecificity(
  strata: StratumDefinition[],
  profile: StratumProfile
): StratumDefinition[] {
  const rankList =
    profile.id === BFO_3D_PROFILE.id || profile.paradigm === '3d-realist'
      ? BFO_SPECIFICITY_ORDER
      : profile.id === IES4_4D_PROFILE.id || profile.paradigm === '4d-extensional'
        ? IES4_SPECIFICITY_ORDER
        : [];

  return [...strata].sort((a, b) => {
    const idxA = rankList.indexOf(a.id);
    const idxB = rankList.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.order - b.order;
  });
}

function getEntityLabels(iri: string, ontology: Ontology): string[] {
  const labels: string[] = [];
  const ent = ontology.getEntity(iri);
  if (ent?.label) {
    labels.push(ent.label);
  }
  for (const ax of ontology.getAxiomsForEntity(iri)) {
    if (
      ax.type === 'AnnotationAssertion' &&
      ax.subject === iri &&
      ax.property === RDFS.label
    ) {
      const val = typeof ax.value === 'string' ? ax.value : ax.value.value;
      if (val && !labels.includes(val)) {
        labels.push(val);
      }
    }
  }
  return labels;
}

function matchStrataByAnchorsAndNamespaces(
  closureIris: string[],
  strata: StratumDefinition[]
): StratumDefinition | undefined {
  for (const stratum of strata) {
    const anchorSet = new Set(stratum.matchRule.anchorIris);
    for (const iri of closureIris) {
      if (anchorSet.has(iri)) {
        return stratum;
      }
    }
  }

  for (const stratum of strata) {
    const prefixes = stratum.matchRule.namespacePrefixes;
    if (!prefixes || prefixes.length === 0) continue;
    for (const iri of closureIris) {
      if (prefixes.some((pfx) => iri.startsWith(pfx))) {
        return stratum;
      }
    }
  }

  return undefined;
}

function matchStrataByLocalNamePatterns(
  candidates: string[],
  strata: StratumDefinition[]
): StratumDefinition | undefined {
  const candidateRecords = candidates
    .map((c) => c.trim())
    .filter((c) => c.length > 0)
    .map((c) => ({
      raw: c,
      lower: c.toLowerCase(),
      words: tokenizeWords(c),
    }));

  if (candidateRecords.length === 0) return undefined;

  // Tier 1: Exact local name / label match (in specificity order)
  for (const stratum of strata) {
    const patterns = stratum.matchRule.localNamePatterns;
    if (!patterns || patterns.length === 0) continue;
    for (const pattern of patterns) {
      const pLower = pattern.toLowerCase();
      if (candidateRecords.some((c) => c.lower === pLower)) {
        return stratum;
      }
    }
  }

  // Tier 2: Longest word-boundary suffix match (tie-broken by specificity order)
  let bestSuffixStratum: StratumDefinition | undefined;
  let bestSuffixLen = -1;
  for (const stratum of strata) {
    const patterns = stratum.matchRule.localNamePatterns;
    if (!patterns || patterns.length === 0) continue;
    for (const pattern of patterns) {
      const pWords = tokenizeWords(pattern);
      if (pWords.length === 0) continue;
      for (const c of candidateRecords) {
        if (endsWithWordSequence(c.words, pWords)) {
          if (pattern.length > bestSuffixLen) {
            bestSuffixLen = pattern.length;
            bestSuffixStratum = stratum;
          }
        }
      }
    }
  }
  if (bestSuffixStratum) {
    return bestSuffixStratum;
  }

  // Tier 3: Word-token subsequence match or explicit regex/prefix pattern (in specificity order)
  for (const stratum of strata) {
    const patterns = stratum.matchRule.localNamePatterns;
    if (!patterns || patterns.length === 0) continue;
    for (const pattern of patterns) {
      if (pattern.startsWith('^') || pattern.endsWith('$')) {
        try {
          const rx = new RegExp(pattern, 'i');
          if (candidateRecords.some((c) => rx.test(c.raw))) {
            return stratum;
          }
        } catch {
          // Ignore malformed regex pattern
        }
        continue;
      }
      if (pattern.endsWith('_') || pattern.endsWith('-')) {
        const pLower = pattern.toLowerCase();
        if (candidateRecords.some((c) => c.lower.startsWith(pLower))) {
          return stratum;
        }
        continue;
      }
      const pWords = tokenizeWords(pattern);
      if (pWords.length > 0 && candidateRecords.some((c) => hasContiguousSubsequence(c.words, pWords))) {
        return stratum;
      }
    }
  }

  return undefined;
}

function getGroundStratum(profile: StratumProfile): StratumDefinition {
  const zeroElev = profile.strata.find((s) => s.zElevation === 0);
  if (zeroElev) return zeroElev;
  const sorted = [...profile.strata].sort((a, b) => b.order - a.order);
  return sorted[0];
}

export function classifyEntityStratum(
  entityIri: string,
  ontology: Ontology,
  profile: StratumProfile,
  hierarchy?: StratumHierarchyContext | null
): StratumDefinition {
  const resolvedIri = resolveCurieIfNeeded(entityIri, ontology);

  // 1. Explicit AnnotationAssertion on entityIri with LEURN_STRATUM_ANNOTATION_IRI
  const directOverride = getExplicitStratumOverride(resolvedIri, ontology, profile);
  if (directOverride) {
    return directOverride;
  }

  // 3. Gather closure IRIs (computed once so custom strata and built-in strata both benefit)
  const closureIris = gatherClosureIris(resolvedIri, ontology, hierarchy);

  // Inherit explicit stratum annotation from closest ancestor/type if present
  for (let i = 1; i < closureIris.length; i++) {
    const inheritedOverride = getExplicitStratumOverride(closureIris[i], ontology, profile);
    if (inheritedOverride) {
      return inheritedOverride;
    }
  }

  const localName = extractLocalName(resolvedIri);
  const labels = getEntityLabels(resolvedIri, ontology);
  const nameCandidates = [localName, ...labels];

  // 2. Check custom strata (isCustom: true) first
  const customStrata = [...profile.strata]
    .filter((s) => s.isCustom)
    .sort((a, b) => a.order - b.order);

  if (customStrata.length > 0) {
    const customAnchorOrNs = matchStrataByAnchorsAndNamespaces(closureIris, customStrata);
    if (customAnchorOrNs) return customAnchorOrNs;

    const customPatternMatch = matchStrataByLocalNamePatterns(nameCandidates, customStrata);
    if (customPatternMatch) return customPatternMatch;
  }

  // 4. Match against built-in strata in specificity order using anchors & namespace prefixes
  const builtInOrdered = orderStrataBySpecificity(
    profile.strata.filter((s) => !s.isCustom),
    profile
  );

  const builtInAnchorOrNs = matchStrataByAnchorsAndNamespaces(closureIris, builtInOrdered);
  if (builtInAnchorOrNs) {
    return builtInAnchorOrNs;
  }

  // 5. Check localNamePatterns on entityIri and entity label
  const patternMatch = matchStrataByLocalNamePatterns(nameCandidates, builtInOrdered);
  if (patternMatch) {
    return patternMatch;
  }

  // 6. Fallback to the ground stratum (order max / zElevation === 0)
  return getGroundStratum(profile);
}

function normalizePredicateToken(token: string): string {
  return extractLocalName(token).replace(/[_-]/g, '').toLowerCase();
}

function predicateMatches(
  predicateIri: string,
  constraintPredicateIris: string[],
  ontology: Ontology
): boolean {
  const resolved = resolveCurieIfNeeded(predicateIri, ontology);
  const normRaw = normalizePredicateToken(predicateIri);
  const normResolved = normalizePredicateToken(resolved);

  for (const target of constraintPredicateIris) {
    if (predicateIri === target || resolved === target) {
      return true;
    }
    const normTarget = normalizePredicateToken(target);
    if (normTarget.length > 0 && (normRaw === normTarget || normResolved === normTarget)) {
      return true;
    }
  }
  return false;
}

export function validateCrossStratumEdge(
  sourceIri: string,
  targetIri: string,
  predicateIri: string,
  ontology: Ontology,
  profile: StratumProfile,
  hierarchy?: StratumHierarchyContext | null
): CrossStratumValidationResult {
  const resolvedPred = resolveCurieIfNeeded(predicateIri, ontology);
  const localPred = extractLocalName(predicateIri);
  const isTaxonomic =
    TAXONOMIC_PREDICATES.has(predicateIri) ||
    TAXONOMIC_PREDICATES.has(resolvedPred) ||
    TAXONOMIC_PREDICATES.has(localPred);

  const matchingConstraints = profile.constraints.filter((c) => {
    if (isTaxonomic) {
      return c.predicateIris.includes(predicateIri) || c.predicateIris.includes(resolvedPred);
    }
    return predicateMatches(predicateIri, c.predicateIris, ontology);
  });

  if (matchingConstraints.length === 0) {
    return { valid: true };
  }

  const sourceStratum = classifyEntityStratum(sourceIri, ontology, profile, hierarchy);
  const targetStratum = classifyEntityStratum(targetIri, ontology, profile, hierarchy);

  for (const constraint of matchingConstraints) {
    if (
      constraint.allowedSourceStrata &&
      constraint.allowedSourceStrata.length > 0 &&
      !constraint.allowedSourceStrata.includes(sourceStratum.id)
    ) {
      return {
        valid: false,
        violation: constraint.message,
        constraintId: constraint.id,
      };
    }

    if (
      constraint.allowedTargetStrata &&
      constraint.allowedTargetStrata.length > 0 &&
      !constraint.allowedTargetStrata.includes(targetStratum.id)
    ) {
      return {
        valid: false,
        violation: constraint.message,
        constraintId: constraint.id,
      };
    }

    if (
      constraint.forbidCrossStrataPairs?.some(
        ([s, t]) => s === sourceStratum.id && t === targetStratum.id
      )
    ) {
      return {
        valid: false,
        violation: constraint.message,
        constraintId: constraint.id,
      };
    }
  }

  return { valid: true };
}

function cloneStratum(stratum: StratumDefinition): StratumDefinition {
  return {
    ...stratum,
    matchRule: {
      anchorIris: [...stratum.matchRule.anchorIris],
      namespacePrefixes: stratum.matchRule.namespacePrefixes
        ? [...stratum.matchRule.namespacePrefixes]
        : undefined,
      localNamePatterns: stratum.matchRule.localNamePatterns
        ? [...stratum.matchRule.localNamePatterns]
        : undefined,
    },
  };
}

export function addCustomStratumToProfile(
  profile: StratumProfile,
  custom: Omit<StratumDefinition, 'isCustom'>
): StratumProfile {
  const existing = [...profile.strata]
    .filter((s) => s.id !== custom.id)
    .sort((a, b) => a.order - b.order)
    .map(cloneStratum);

  const customEntry: StratumDefinition = {
    ...cloneStratum({ ...custom, isCustom: true }),
    isCustom: true,
  };

  const insertIndex = Math.max(0, Math.min(existing.length, Math.round(custom.order)));
  existing.splice(insertIndex, 0, customEntry);

  const total = existing.length;
  const normalizedStrata = existing.map((s, idx) => ({
    ...s,
    order: idx,
    zElevation: total - 1 - idx,
  }));

  return {
    ...profile,
    strata: normalizedStrata,
    constraints: profile.constraints.map((c) => ({
      ...c,
      predicateIris: [...c.predicateIris],
      allowedSourceStrata: c.allowedSourceStrata ? [...c.allowedSourceStrata] : undefined,
      allowedTargetStrata: c.allowedTargetStrata ? [...c.allowedTargetStrata] : undefined,
      forbidCrossStrataPairs: c.forbidCrossStrataPairs
        ? c.forbidCrossStrataPairs.map(([a, b]) => [a, b] as [string, string])
        : undefined,
    })),
  };
}
