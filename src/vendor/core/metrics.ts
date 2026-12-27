/**
 * Ontology Metrics and Description Logic (DL) Expressivity Calculator.
 * Accurately calculates entity counts, partitioned axiom counts,
 * and standard DL expressivity acronyms (e.g. ALC, SHOIQ, SROIQ(D)).
 */

import { Ontology } from './model.js';
import {
  AxiomType,
  ClassExpression,
  OWLAxiom,
  OWL,
} from './types.js';

export interface EntityCounts {
  classes: number;
  objectProperties: number;
  dataProperties: number;
  annotationProperties: number;
  namedIndividuals: number;
  datatypes: number;
  total: number;
}

export interface AxiomCounts {
  total: number;
  byType: Record<string, number>;
}

export interface OntologyMetrics {
  entityCounts: EntityCounts;
  axiomCounts: AxiomCounts;
  classes: number;
  objectProperties: number;
  dataProperties: number;
  annotationProperties: number;
  namedIndividuals: number;
  datatypes: number;
  totalAxioms: number;
  axiomsByType: Record<string, number>;
  expressivity: string;
}

function isOwlThing(iri?: string): boolean {
  return (
    iri === OWL.Thing ||
    iri === 'owl:Thing' ||
    iri === 'http://www.w3.org/2002/07/owl#Thing'
  );
}

function isOwlNothing(iri?: string): boolean {
  return (
    iri === OWL.Nothing ||
    iri === 'owl:Nothing' ||
    iri === 'http://www.w3.org/2002/07/owl#Nothing'
  );
}

function isBuiltinClass(iri?: string): boolean {
  return isOwlThing(iri) || isOwlNothing(iri);
}

function isBuiltinObjectProperty(iri?: string): boolean {
  return (
    iri === OWL.topObjectProperty ||
    iri === OWL.bottomObjectProperty ||
    iri === 'owl:topObjectProperty' ||
    iri === 'owl:bottomObjectProperty'
  );
}

function isBuiltinDataProperty(iri?: string): boolean {
  return (
    iri === OWL.topDataProperty ||
    iri === OWL.bottomDataProperty ||
    iri === 'owl:topDataProperty' ||
    iri === 'owl:bottomDataProperty'
  );
}

// ----------------------------------------------------------------------
// DL Expressivity Analysis
// ----------------------------------------------------------------------

interface ExpressivityFlags {
  hasComplement: boolean;
  hasUnion: boolean;
  hasFullExistential: boolean;
  hasUniversal: boolean;
  hasTransitiveRoles: boolean;
  hasComplexRoles: boolean;
  hasRoleHierarchy: boolean;
  hasNominals: boolean;
  hasInverseRoles: boolean;
  hasQualifiedCardinality: boolean;
  hasUnqualifiedCardinality: boolean;
  hasFunctionalRoles: boolean;
  hasDatatypes: boolean;
}

function inspectClassExpressionForDL(
  expr: ClassExpression,
  flags: ExpressivityFlags
): void {
  if (!expr) return;

  switch (expr.type) {
    case 'Class':
      break;

    case 'ObjectIntersectionOf':
      for (const op of expr.operands) {
        inspectClassExpressionForDL(op, flags);
      }
      break;

    case 'ObjectUnionOf':
      flags.hasUnion = true;
      for (const op of expr.operands) {
        inspectClassExpressionForDL(op, flags);
      }
      break;

    case 'ObjectComplementOf':
      flags.hasComplement = true;
      inspectClassExpressionForDL(expr.operand, flags);
      break;

    case 'ObjectSomeValuesFrom':
      if (expr.filler && !(expr.filler.type === 'Class' && isOwlThing(expr.filler.iri))) {
        flags.hasFullExistential = true;
      }
      inspectClassExpressionForDL(expr.filler, flags);
      break;

    case 'ObjectAllValuesFrom':
      flags.hasUniversal = true;
      inspectClassExpressionForDL(expr.filler, flags);
      break;

    case 'ObjectHasValue':
      flags.hasNominals = true;
      break;

    case 'ObjectOneOf':
      flags.hasNominals = true;
      break;

    case 'ObjectHasSelf':
      flags.hasComplexRoles = true;
      break;

    case 'ObjectMinCardinality':
    case 'ObjectMaxCardinality':
    case 'ObjectExactCardinality':
      if (expr.filler && !(expr.filler.type === 'Class' && isOwlThing(expr.filler.iri))) {
        flags.hasQualifiedCardinality = true;
        inspectClassExpressionForDL(expr.filler, flags);
      } else {
        if (expr.cardinality > 1) {
          flags.hasUnqualifiedCardinality = true;
        } else if (expr.type === 'ObjectMaxCardinality' && expr.cardinality === 1) {
          flags.hasFunctionalRoles = true;
        } else if (expr.cardinality > 0) {
          flags.hasUnqualifiedCardinality = true;
        }
      }
      break;

    case 'DataSomeValuesFrom':
    case 'DataAllValuesFrom':
    case 'DataHasValue':
    case 'DataMinCardinality':
    case 'DataMaxCardinality':
    case 'DataExactCardinality':
      flags.hasDatatypes = true;
      break;

    default:
      break;
  }
}

export function computeDLExpressivity(ontology: Ontology): string {
  const flags: ExpressivityFlags = {
    hasComplement: false,
    hasUnion: false,
    hasFullExistential: false,
    hasUniversal: false,
    hasTransitiveRoles: false,
    hasComplexRoles: false,
    hasRoleHierarchy: false,
    hasNominals: false,
    hasInverseRoles: false,
    hasQualifiedCardinality: false,
    hasUnqualifiedCardinality: false,
    hasFunctionalRoles: false,
    hasDatatypes: false,
  };

  // Check declared entities
  if (ontology.getEntities('DataProperty').length > 0) {
    flags.hasDatatypes = true;
  }
  if (ontology.getEntities('Datatype').length > 0) {
    flags.hasDatatypes = true;
  }

  // Inspect all axioms
  for (const ax of ontology.getAxioms()) {
    switch (ax.type) {
      case 'Declaration':
        if (ax.entity.type === 'DataProperty' || ax.entity.type === 'Datatype') {
          flags.hasDatatypes = true;
        }
        break;

      case 'SubClassOf':
        inspectClassExpressionForDL(ax.subClass, flags);
        inspectClassExpressionForDL(ax.superClass, flags);
        break;

      case 'EquivalentClasses':
      case 'DisjointClasses':
        for (const ce of ax.classExpressions) {
          inspectClassExpressionForDL(ce, flags);
        }
        break;

      case 'DisjointUnion':
        flags.hasUnion = true;
        inspectClassExpressionForDL(ax.classExpression, flags);
        for (const ce of ax.disjointClasses) {
          inspectClassExpressionForDL(ce, flags);
        }
        break;

      case 'SubObjectPropertyOf':
        flags.hasRoleHierarchy = true;
        break;

      case 'SubPropertyChainOf':
        flags.hasComplexRoles = true;
        break;

      case 'TransitiveObjectProperty':
        flags.hasTransitiveRoles = true;
        break;

      case 'ReflexiveObjectProperty':
      case 'IrreflexiveObjectProperty':
      case 'AsymmetricObjectProperty':
      case 'DisjointObjectProperties':
        flags.hasComplexRoles = true;
        break;

      case 'InverseObjectProperties':
      case 'InverseFunctionalObjectProperty':
        flags.hasInverseRoles = true;
        break;

      case 'FunctionalObjectProperty':
        flags.hasFunctionalRoles = true;
        break;

      case 'ObjectPropertyDomain':
        inspectClassExpressionForDL(ax.domain, flags);
        break;

      case 'ObjectPropertyRange':
        inspectClassExpressionForDL(ax.range, flags);
        break;

      case 'SubDataPropertyOf':
        flags.hasRoleHierarchy = true;
        flags.hasDatatypes = true;
        break;

      case 'DataPropertyDomain':
        flags.hasDatatypes = true;
        inspectClassExpressionForDL(ax.domain, flags);
        break;

      case 'DataPropertyRange':
      case 'FunctionalDataProperty':
      case 'DataPropertyAssertion':
        flags.hasDatatypes = true;
        break;

      case 'ClassAssertion':
        inspectClassExpressionForDL(ax.classExpression, flags);
        break;

      case 'SameIndividual':
      case 'DifferentIndividuals':
        flags.hasNominals = true;
        break;

      default:
        break;
    }
  }

  // Assemble DL signature
  let base: string;

  if (flags.hasTransitiveRoles || flags.hasComplexRoles) {
    if (flags.hasComplexRoles) {
      base = 'SR';
    } else {
      base = flags.hasRoleHierarchy ? 'SH' : 'S';
    }
  } else {
    let alBase: string;
    if (flags.hasComplement || (flags.hasUnion && flags.hasFullExistential)) {
      alBase = 'ALC';
    } else if (flags.hasUnion) {
      alBase = 'ALU';
    } else if (flags.hasFullExistential) {
      alBase = 'ALE';
    } else {
      alBase = 'AL';
    }

    if (flags.hasRoleHierarchy) {
      base = alBase + 'H';
    } else {
      base = alBase;
    }
  }

  let result = base;

  if (flags.hasNominals) {
    result += 'O';
  }

  if (flags.hasInverseRoles) {
    result += 'I';
  }

  if (flags.hasQualifiedCardinality) {
    result += 'Q';
  } else if (flags.hasUnqualifiedCardinality) {
    result += 'N';
  } else if (flags.hasFunctionalRoles) {
    result += 'F';
  }

  if (flags.hasDatatypes) {
    result += '(D)';
  }

  return result;
}

export const getDLExpressivity = computeDLExpressivity;

// ----------------------------------------------------------------------
// Metrics Calculation
// ----------------------------------------------------------------------

function collectEntitiesFromClassExpr(
  expr: ClassExpression,
  classes: Set<string>,
  objectProperties: Set<string>,
  dataProperties: Set<string>,
  individuals: Set<string>,
  datatypes: Set<string>
): void {
  if (!expr) return;

  switch (expr.type) {
    case 'Class':
      if (!isBuiltinClass(expr.iri)) {
        classes.add(expr.iri);
      }
      break;

    case 'ObjectIntersectionOf':
    case 'ObjectUnionOf':
      for (const op of expr.operands) {
        collectEntitiesFromClassExpr(op, classes, objectProperties, dataProperties, individuals, datatypes);
      }
      break;

    case 'ObjectComplementOf':
      collectEntitiesFromClassExpr(expr.operand, classes, objectProperties, dataProperties, individuals, datatypes);
      break;

    case 'ObjectSomeValuesFrom':
    case 'ObjectAllValuesFrom':
      if (!isBuiltinObjectProperty(expr.property)) {
        objectProperties.add(expr.property);
      }
      collectEntitiesFromClassExpr(expr.filler, classes, objectProperties, dataProperties, individuals, datatypes);
      break;

    case 'ObjectHasValue':
      if (!isBuiltinObjectProperty(expr.property)) {
        objectProperties.add(expr.property);
      }
      individuals.add(expr.value);
      break;

    case 'ObjectOneOf':
      for (const ind of expr.individuals) {
        individuals.add(ind);
      }
      break;

    case 'ObjectHasSelf':
      if (!isBuiltinObjectProperty(expr.property)) {
        objectProperties.add(expr.property);
      }
      break;

    case 'ObjectMinCardinality':
    case 'ObjectMaxCardinality':
    case 'ObjectExactCardinality':
      if (!isBuiltinObjectProperty(expr.property)) {
        objectProperties.add(expr.property);
      }
      if (expr.filler) {
        collectEntitiesFromClassExpr(expr.filler, classes, objectProperties, dataProperties, individuals, datatypes);
      }
      break;

    case 'DataSomeValuesFrom':
    case 'DataAllValuesFrom':
    case 'DataMinCardinality':
    case 'DataMaxCardinality':
    case 'DataExactCardinality':
      if (!isBuiltinDataProperty(expr.property)) {
        dataProperties.add(expr.property);
      }
      if (expr.filler) {
        datatypes.add(expr.filler);
      }
      break;

    case 'DataHasValue':
      if (!isBuiltinDataProperty(expr.property)) {
        dataProperties.add(expr.property);
      }
      if (expr.value.datatype) {
        datatypes.add(expr.value.datatype);
      }
      break;

    default:
      break;
  }
}

export function computeOntologyMetrics(ontology: Ontology): OntologyMetrics {
  const classes = new Set<string>();
  const objectProperties = new Set<string>();
  const dataProperties = new Set<string>();
  const annotationProperties = new Set<string>();
  const namedIndividuals = new Set<string>();
  const datatypes = new Set<string>();

  // Add explicitly registered entities
  for (const ent of ontology.getEntities()) {
    switch (ent.type) {
      case 'Class':
        if (!isBuiltinClass(ent.iri)) classes.add(ent.iri);
        break;
      case 'ObjectProperty':
        if (!isBuiltinObjectProperty(ent.iri)) objectProperties.add(ent.iri);
        break;
      case 'DataProperty':
        if (!isBuiltinDataProperty(ent.iri)) dataProperties.add(ent.iri);
        break;
      case 'AnnotationProperty':
        annotationProperties.add(ent.iri);
        break;
      case 'NamedIndividual':
        namedIndividuals.add(ent.iri);
        break;
      case 'Datatype':
        datatypes.add(ent.iri);
        break;
    }
  }

  // Count axioms and extract references from axioms
  const axiomsByType: Record<string, number> = {};
  const allAxioms = ontology.getAxioms();

  for (const ax of allAxioms) {
    axiomsByType[ax.type] = (axiomsByType[ax.type] || 0) + 1;

    switch (ax.type) {
      case 'Declaration':
        switch (ax.entity.type) {
          case 'Class':
            if (!isBuiltinClass(ax.entity.iri)) classes.add(ax.entity.iri);
            break;
          case 'ObjectProperty':
            if (!isBuiltinObjectProperty(ax.entity.iri)) objectProperties.add(ax.entity.iri);
            break;
          case 'DataProperty':
            if (!isBuiltinDataProperty(ax.entity.iri)) dataProperties.add(ax.entity.iri);
            break;
          case 'AnnotationProperty':
            annotationProperties.add(ax.entity.iri);
            break;
          case 'NamedIndividual':
            namedIndividuals.add(ax.entity.iri);
            break;
          case 'Datatype':
            datatypes.add(ax.entity.iri);
            break;
        }
        break;

      case 'SubClassOf':
        collectEntitiesFromClassExpr(ax.subClass, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        collectEntitiesFromClassExpr(ax.superClass, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        break;

      case 'EquivalentClasses':
      case 'DisjointClasses':
        for (const ce of ax.classExpressions) {
          collectEntitiesFromClassExpr(ce, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        }
        break;

      case 'DisjointUnion':
        collectEntitiesFromClassExpr(ax.classExpression, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        for (const ce of ax.disjointClasses) {
          collectEntitiesFromClassExpr(ce, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        }
        break;

      case 'SubObjectPropertyOf':
        if (!isBuiltinObjectProperty(ax.subProperty)) objectProperties.add(ax.subProperty);
        if (!isBuiltinObjectProperty(ax.superProperty)) objectProperties.add(ax.superProperty);
        break;

      case 'EquivalentObjectProperties':
      case 'DisjointObjectProperties':
        for (const p of ax.properties) {
          if (!isBuiltinObjectProperty(p)) objectProperties.add(p);
        }
        break;

      case 'InverseObjectProperties':
        if (!isBuiltinObjectProperty(ax.property1)) objectProperties.add(ax.property1);
        if (!isBuiltinObjectProperty(ax.property2)) objectProperties.add(ax.property2);
        break;

      case 'ObjectPropertyDomain':
        if (!isBuiltinObjectProperty(ax.property)) objectProperties.add(ax.property);
        collectEntitiesFromClassExpr(ax.domain, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        break;

      case 'ObjectPropertyRange':
        if (!isBuiltinObjectProperty(ax.property)) objectProperties.add(ax.property);
        collectEntitiesFromClassExpr(ax.range, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        break;

      case 'FunctionalObjectProperty':
      case 'InverseFunctionalObjectProperty':
      case 'TransitiveObjectProperty':
      case 'SymmetricObjectProperty':
      case 'AsymmetricObjectProperty':
      case 'ReflexiveObjectProperty':
      case 'IrreflexiveObjectProperty':
        if (!isBuiltinObjectProperty(ax.property)) objectProperties.add(ax.property);
        break;

      case 'SubPropertyChainOf':
        for (const p of ax.chain) {
          if (!isBuiltinObjectProperty(p)) objectProperties.add(p);
        }
        if (!isBuiltinObjectProperty(ax.superProperty)) objectProperties.add(ax.superProperty);
        break;

      case 'SubDataPropertyOf':
        if (!isBuiltinDataProperty(ax.subProperty)) dataProperties.add(ax.subProperty);
        if (!isBuiltinDataProperty(ax.superProperty)) dataProperties.add(ax.superProperty);
        break;

      case 'DataPropertyDomain':
        if (!isBuiltinDataProperty(ax.property)) dataProperties.add(ax.property);
        collectEntitiesFromClassExpr(ax.domain, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        break;

      case 'DataPropertyRange':
        if (!isBuiltinDataProperty(ax.property)) dataProperties.add(ax.property);
        datatypes.add(ax.range);
        break;

      case 'FunctionalDataProperty':
        if (!isBuiltinDataProperty(ax.property)) dataProperties.add(ax.property);
        break;

      case 'ClassAssertion':
        namedIndividuals.add(ax.individual);
        collectEntitiesFromClassExpr(ax.classExpression, classes, objectProperties, dataProperties, namedIndividuals, datatypes);
        break;

      case 'ObjectPropertyAssertion':
      case 'NegativeObjectPropertyAssertion':
        if (!isBuiltinObjectProperty(ax.property)) objectProperties.add(ax.property);
        namedIndividuals.add(ax.subject);
        namedIndividuals.add(ax.object);
        break;

      case 'DataPropertyAssertion':
        if (!isBuiltinDataProperty(ax.property)) dataProperties.add(ax.property);
        namedIndividuals.add(ax.subject);
        if (ax.value.datatype) datatypes.add(ax.value.datatype);
        break;

      case 'SameIndividual':
      case 'DifferentIndividuals':
        for (const ind of ax.individuals) {
          namedIndividuals.add(ind);
        }
        break;

      case 'AnnotationAssertion':
        annotationProperties.add(ax.property);
        if (typeof ax.value !== 'string' && ax.value.datatype) {
          datatypes.add(ax.value.datatype);
        }
        break;

      case 'SubAnnotationPropertyOf':
        annotationProperties.add(ax.subProperty);
        annotationProperties.add(ax.superProperty);
        break;

      case 'AnnotationPropertyDomain':
      case 'AnnotationPropertyRange':
        annotationProperties.add(ax.property);
        break;

      default:
        break;
    }
  }

  // Count ontology and entity annotations
  for (const ann of ontology.getAnnotations()) {
    annotationProperties.add(ann.property);
  }

  const expressivity = computeDLExpressivity(ontology);

  const entityCounts: EntityCounts = {
    classes: classes.size,
    objectProperties: objectProperties.size,
    dataProperties: dataProperties.size,
    annotationProperties: annotationProperties.size,
    namedIndividuals: namedIndividuals.size,
    datatypes: datatypes.size,
    total:
      classes.size +
      objectProperties.size +
      dataProperties.size +
      annotationProperties.size +
      namedIndividuals.size +
      datatypes.size,
  };

  const axiomCounts: AxiomCounts = {
    total: allAxioms.length,
    byType: axiomsByType,
  };

  return {
    entityCounts,
    axiomCounts,
    classes: entityCounts.classes,
    objectProperties: entityCounts.objectProperties,
    dataProperties: entityCounts.dataProperties,
    annotationProperties: entityCounts.annotationProperties,
    namedIndividuals: entityCounts.namedIndividuals,
    datatypes: entityCounts.datatypes,
    totalAxioms: axiomCounts.total,
    axiomsByType,
    expressivity,
  };
}

export const getOntologyMetrics = computeOntologyMetrics;
