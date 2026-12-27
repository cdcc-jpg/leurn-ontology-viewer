/**
 * Shared Entity Color and BFO Category Styling Utility ("Priory Critical Edition" v5).
 * Provides WCAG AA calibrated, theme-adaptive color palettes and canonical 12x12 SVG sigil kinds
 * for graph nodes, inspector sidebars, and authoring widgets.
 * Strict zero-emoji compliance.
 */

import { ClassExpression, EntityType, Ontology } from '@leurn/core';
import {
  PRIORY_SIGILS_SVG,
  resolveBfoSigilKind,
  type PriorySigilKind,
} from './PriorySemiotics.js';

export { PRIORY_SIGILS_SVG, resolveBfoSigilKind };
export type { PriorySigilKind };

export type BfoCategory =
  | 'Continuant'
  | 'Occurrent'
  | 'Realizable'
  | 'ICE'
  | 'GDC'
  | 'Independent'
  | 'Quality'
  | 'Role'
  | 'Disposition'
  | 'Other';

export type ColorByMode = 'bfo' | 'namespace' | 'defined';

export interface EntityStyling {
  bg: string;
  headerBg: string;
  border: string;
  glow: string;
  badge: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  accent: string;
}

function matchDirectBfoCategory(iri: string): BfoCategory {
  if (
    iri.includes('0000002') ||
    iri.includes('0000004') ||
    iri.includes('0000040') ||
    iri.includes('BFO_0000030') ||
    iri.includes('0000024') ||
    iri.includes('0000027') ||
    iri.includes('0000029') ||
    iri.includes('Vessel') ||
    iri.includes('PatrolBoat') ||
    iri.includes('NavalPatrolVessel') ||
    iri.includes('Craft')
  ) {
    return 'Continuant';
  } else if (
    iri.includes('0000003') ||
    iri.includes('0000015') ||
    iri.includes('0000008') ||
    iri.includes('0000011') ||
    iri.includes('0000035') ||
    iri.includes('PatrolMission') ||
    iri.includes('Process')
  ) {
    return 'Occurrent';
  } else if (iri.includes('0000017') || iri.includes('0000034')) {
    return 'Realizable';
  } else if (iri.includes('IAO_0000030') || iri.includes('0000031') || iri.includes('IAO_')) {
    return 'ICE';
  } else if (iri.includes('0000019')) {
    return 'Quality';
  } else if (iri.includes('0000023')) {
    return 'Role';
  } else if (iri.includes('0000016')) {
    return 'Disposition';
  }
  return 'Other';
}

function matchLabelBfoCategory(label: string): BfoCategory {
  const norm = label.toLowerCase().trim();
  if (!norm) return 'Other';
  if (
    norm.includes('information content entity') ||
    norm.includes('generically dependent continuant') ||
    norm === 'ice' ||
    norm === 'gdc'
  ) {
    return 'ICE';
  }
  if (norm.includes('quality')) {
    return 'Quality';
  }
  if (norm.includes('role')) {
    return 'Role';
  }
  if (norm.includes('disposition')) {
    return 'Disposition';
  }
  if (norm.includes('realizable') || norm === 'function') {
    return 'Realizable';
  }
  if (
    norm.includes('occurrent') ||
    norm.includes('process') ||
    norm.includes('temporal region') ||
    norm.includes('spatiotemporal region')
  ) {
    return 'Occurrent';
  }
  if (
    norm.includes('continuant') ||
    norm.includes('material entity') ||
    norm.includes('independent continuant') ||
    norm === 'object' ||
    norm === 'site' ||
    norm.includes('fiat object part') ||
    norm.includes('object aggregate')
  ) {
    return 'Continuant';
  }
  return 'Other';
}

function collectSuperClassIris(expr: ClassExpression, target: string[]): void {
  if (expr.type === 'Class') {
    if (expr.iri !== 'http://www.w3.org/2002/07/owl#Thing') {
      target.push(expr.iri);
    }
  } else if (expr.type === 'ObjectIntersectionOf') {
    for (const op of expr.operands) {
      collectSuperClassIris(op, target);
    }
  }
}

export function getBfoCategory(
  iri: string,
  isUnsatOrOntology?: boolean | Ontology,
  _entityType?: EntityType,
  ontology?: Ontology
): BfoCategory {
  if (!iri) return 'Other';

  const direct = matchDirectBfoCategory(iri);
  if (direct !== 'Other') {
    return direct;
  }

  const resolvedOntology =
    typeof isUnsatOrOntology === 'object' &&
    isUnsatOrOntology !== null &&
    'getSubClassAxioms' in isUnsatOrOntology
      ? isUnsatOrOntology
      : ontology;

  if (!resolvedOntology) {
    return 'Other';
  }

  const visited = new Set<string>([iri]);
  const queue: Array<{ curIri: string; depth: number }> = [{ curIri: iri, depth: 0 }];

  while (queue.length > 0) {
    const { curIri, depth } = queue.shift()!;

    const iriMatch = matchDirectBfoCategory(curIri);
    if (iriMatch !== 'Other') {
      return iriMatch;
    }

    const entity = resolvedOntology.getEntity(curIri);
    if (entity?.label) {
      const labelMatch = matchLabelBfoCategory(entity.label);
      if (labelMatch !== 'Other') {
        return labelMatch;
      }
    }

    if (depth >= 12) continue;

    const parentIris: string[] = [];

    const subAxioms = resolvedOntology.getSubClassAxioms(curIri);
    for (const ax of subAxioms) {
      collectSuperClassIris(ax.superClass, parentIris);
    }

    const eqAxioms = resolvedOntology.getEquivalentClassesAxioms(curIri);
    for (const ax of eqAxioms) {
      for (const expr of ax.classExpressions) {
        if (expr.type === 'Class' && expr.iri === curIri) continue;
        collectSuperClassIris(expr, parentIris);
      }
    }

    if (depth === 0 && parentIris.length === 0) {
      const entityAxioms = resolvedOntology.getAxiomsForEntity(curIri);
      for (const ax of entityAxioms) {
        if (ax.type === 'ClassAssertion' && ax.individual === curIri) {
          collectSuperClassIris(ax.classExpression, parentIris);
        }
      }
    }

    for (const pIri of parentIris) {
      if (!visited.has(pIri)) {
        visited.add(pIri);
        queue.push({ curIri: pIri, depth: depth + 1 });
      }
    }
  }

  return 'Other';
}

function buildSigilStyling(
  sigil: 'cont' | 'proc' | 'role' | 'gdc' | 'qual' | 'ind',
  isDark: boolean,
  badgeText: string,
): EntityStyling {
  const accentMap: Record<'cont' | 'proc' | 'role' | 'gdc' | 'qual' | 'ind', [string, string]> = {
    cont: ['#9e6b22', '#dfb068'],
    proc: ['#336699', '#7ea8d8'],
    role: ['#7552a3', '#b298dc'],
    gdc: ['#287078', '#6ec1cb'],
    qual: ['#965562', '#d9919f'],
    ind: ['#347555', '#78ba9a'],
  };
  return {
    bg: 'var(--bg-surface-1)',
    headerBg: 'var(--bg-surface-2)',
    border: `var(--sigil-${sigil}-bd)`,
    glow: 'none',
    badge: `var(--sigil-${sigil}-fg)`,
    badgeBg: `var(--sigil-${sigil}-bg)`,
    badgeBorder: `var(--sigil-${sigil}-bd)`,
    badgeText,
    accent: isDark ? accentMap[sigil][1] : accentMap[sigil][0],
  };
}

export function getEntityStyling(
  entityInput: { iri?: string; id?: string; type?: EntityType; bfoCategory?: BfoCategory } | string | null | undefined,
  isDarkInput: boolean | 'day' | 'night',
  isUnsatisfiable: boolean = false,
  ontologyOrType?: Ontology | EntityType,
  maybeOntology?: Ontology
): EntityStyling {
  const isDark = typeof isDarkInput === 'string' ? isDarkInput === 'night' : Boolean(isDarkInput);
  const ontology =
    typeof ontologyOrType === 'object' && ontologyOrType !== null
      ? ontologyOrType
      : maybeOntology;
  const fallbackType = typeof ontologyOrType === 'string' ? ontologyOrType : undefined;
  const entity =
    typeof entityInput === 'string'
      ? { iri: entityInput, type: fallbackType }
      : entityInput;

  if (!entity) {
    return {
      bg: 'var(--bg-surface-1)',
      headerBg: 'var(--bg-surface-2)',
      border: 'var(--border-strong)',
      glow: 'none',
      badge: 'var(--text-secondary)',
      badgeBg: 'var(--bg-surface-2)',
      badgeBorder: 'var(--border-subtle)',
      badgeText: 'None',
      accent: isDark ? '#8d94a6' : '#666259',
    };
  }

  if (isUnsatisfiable) {
    return {
      bg: 'var(--status-avoid-bg)',
      headerBg: 'var(--status-avoid-bg)',
      border: 'var(--status-avoid)',
      glow: 'none',
      badge: 'var(--status-avoid)',
      badgeBg: 'var(--status-avoid-bg)',
      badgeBorder: 'var(--status-avoid-border)',
      badgeText: 'owl:Nothing',
      accent: isDark ? '#ee9aa8' : '#942c40',
    };
  }

  if (entity.type === 'NamedIndividual') {
    return buildSigilStyling('ind', isDark, 'Individual');
  }
  if (entity.type === 'ObjectProperty') {
    return buildSigilStyling('proc', isDark, 'Object Property');
  }
  if (entity.type === 'DataProperty') {
    return buildSigilStyling('qual', isDark, 'Data Property');
  }

  const iri = entity.iri || entity.id || '';
  const category =
    entity.bfoCategory && entity.bfoCategory !== 'Other'
      ? entity.bfoCategory
      : getBfoCategory(iri, isUnsatisfiable, entity.type, ontology);

  const resolvedBadgeText =
    category === 'Continuant' || category === 'Independent'
      ? 'Continuant'
      : category === 'Occurrent'
        ? 'Occurrent'
        : category === 'Realizable'
          ? 'Realizable'
          : category === 'ICE'
            ? 'ICE'
            : category === 'GDC'
              ? 'GDC'
              : category === 'Quality'
                ? 'Quality'
                : category === 'Role'
                  ? 'Role'
                  : category === 'Disposition'
                    ? 'Disposition'
                    : 'Class';

  if (category === 'Occurrent') {
    return buildSigilStyling('proc', isDark, resolvedBadgeText);
  }
  if (category === 'Realizable' || category === 'Role' || category === 'Disposition') {
    return buildSigilStyling('role', isDark, resolvedBadgeText);
  }
  if (category === 'ICE' || category === 'GDC') {
    return buildSigilStyling('gdc', isDark, resolvedBadgeText);
  }
  if (category === 'Quality') {
    return buildSigilStyling('qual', isDark, resolvedBadgeText);
  }
  return buildSigilStyling('cont', isDark, resolvedBadgeText);
}

export function getEntityColorPalette(
  iri: string,
  theme: 'day' | 'night',
  isUnsat?: boolean,
  entityType?: EntityType,
  ontology?: Ontology
): EntityStyling {
  const isDark = theme === 'night';
  const bfoCategory = getBfoCategory(iri, isUnsat, entityType, ontology);
  return getEntityStyling({ iri, type: entityType, bfoCategory }, isDark, Boolean(isUnsat), ontology);
}

const NAMESPACE_CATEGORIES: BfoCategory[] = [
  'Occurrent',
  'Continuant',
  'ICE',
  'Realizable',
  'Quality',
  'Role',
  'Disposition',
];

export function extractNamespacePrefix(abbreviatedIri: string): string {
  if (!abbreviatedIri) return 'base';
  if (abbreviatedIri.startsWith('http://') || abbreviatedIri.startsWith('https://')) {
    return 'base';
  }
  const colonIdx = abbreviatedIri.indexOf(':');
  if (colonIdx <= 0) {
    return 'base';
  }
  return abbreviatedIri.slice(0, colonIdx);
}

export function getNamespaceStyling(
  prefix: string,
  isDark: boolean,
  isUnsatisfiable: boolean = false
): EntityStyling {
  if (isUnsatisfiable) {
    return getEntityStyling({ iri: '' }, isDark, true);
  }
  const cleanPrefix = prefix || 'base';
  let hash = 0;
  for (let i = 0; i < cleanPrefix.length; i++) {
    hash = (hash * 31 + cleanPrefix.charCodeAt(i)) >>> 0;
  }
  const cat = NAMESPACE_CATEGORIES[hash % NAMESPACE_CATEGORIES.length];
  const base = getEntityStyling({ iri: '', type: 'Class', bfoCategory: cat }, isDark, false);
  return {
    ...base,
    badgeText: cleanPrefix === 'base' ? ':base' : `${cleanPrefix}:`,
  };
}

export function getDefinedStatusStyling(
  isDefined: boolean,
  entityType: EntityType | undefined,
  isDark: boolean,
  isUnsatisfiable: boolean = false
): EntityStyling {
  if (isUnsatisfiable) {
    return getEntityStyling({ iri: '' }, isDark, true);
  }
  if (entityType === 'NamedIndividual') {
    return getEntityStyling({ iri: '', type: 'NamedIndividual' }, isDark, false);
  }
  if (isDefined) {
    return {
      bg: 'var(--bg-surface-1)',
      headerBg: 'var(--bg-surface-2)',
      border: 'var(--accent-primary)',
      glow: 'none',
      badge: 'var(--accent-primary)',
      badgeBg: 'rgb(var(--accent-primary-rgb) / 0.12)',
      badgeBorder: 'rgb(var(--accent-primary-rgb) / 0.30)',
      badgeText: 'Defined',
      accent: isDark ? '#7ea4d4' : '#3b6694',
    };
  }
  const base = getEntityStyling({ iri: '', type: 'Class', bfoCategory: 'Other' }, isDark, false);
  return {
    ...base,
    badgeText: 'Primitive',
  };
}
