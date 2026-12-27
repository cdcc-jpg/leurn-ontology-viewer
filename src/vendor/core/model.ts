/**
 * Core Ontology Model.
 * Represents an in-memory OWL 2 ontology with indexed axioms, entity lookups,
 * prefix management, and Manchester Syntax import/export.
 */

import {
  Annotation,
  AxiomType,
  ClassExpression,
  DisjointClassesAxiom,
  EntityType,
  EquivalentClassesAxiom,
  OWLAnnotationProperty,
  OWLAxiom,
  OWLAxiomInput,
  OWLClass,
  OWLDataProperty,
  OWLEntity,
  OWLNamedIndividual,
  OWLObjectProperty,
  SubClassOfAxiom,
  SubDataPropertyOfAxiom,
  DataPropertyDomainAxiom,
  DataPropertyRangeAxiom,
  FunctionalDataPropertyAxiom,
  AnnotationAssertionAxiom,
  RDFS,
} from './types.js';
import {
  formatManchesterAnnotations,
  abbreviateIriWithSortedEntries,
  sortPrefixEntries,
  DEFAULT_PREFIXES,
  parseManchesterDocument,
  PrefixMap,
  resolveIri,
  serializeAxiom,
  serializeClassExpression,
} from './manchester.js';
import { getBFOSeedAxioms } from './bfo.js';

let axiomCounter = 0;
function generateAxiomId(): string {
  axiomCounter++;
  return `ax_${Date.now()}_${axiomCounter}`;
}

export class Ontology {
  public iri: string;
  public versionIri?: string;
  public revision = 0;
  private prefixes: Map<string, string>;
  private imports: Set<string>;
  private annotations: Annotation[];
  private entities: Map<string, OWLEntity>;
  private entitiesByType: Map<string, Map<EntityType, OWLEntity>>;
  private axioms: Map<string, OWLAxiom>;

  // Indexes for high-performance querying
  private axiomsByType: Map<AxiomType, Set<string>>;
  private axiomsByEntity: Map<string, Set<string>>;
  private subClassIndex: Map<string, Set<string>>; // subClass IRI -> set of axiomIds
  private superClassIndex: Map<string, Set<string>>; // superClass IRI -> set of axiomIds
  private sortedPrefixEntriesCache: Array<[string, string]> | null = null;
  private equivClassesIndexCache: Map<string, EquivalentClassesAxiom[]> | null = null;
  private equivClassesIndexRevision = -1;

  constructor(iri = 'http://example.org/ontology#') {
    this.iri = iri;
    this.prefixes = new Map(Object.entries(DEFAULT_PREFIXES));
    this.prefixes.set('', iri.endsWith('#') || iri.endsWith('/') ? iri : iri + '#');
    this.imports = new Set();
    this.annotations = [];
    this.entities = new Map();
    this.entitiesByType = new Map();
    this.axioms = new Map();

    this.axiomsByType = new Map();
    this.axiomsByEntity = new Map();
    this.subClassIndex = new Map();
    this.superClassIndex = new Map();
  }

  // --- Prefix Management ---

  public setPrefix(prefix: string, uri: string): void {
    const cleanPrefix = prefix.endsWith(':') ? prefix.slice(0, -1) : prefix;
    this.prefixes.set(cleanPrefix, uri);
    this.sortedPrefixEntriesCache = null;
    this.revision++;
  }

  public getPrefix(prefix: string): string | undefined {
    const cleanPrefix = prefix.endsWith(':') ? prefix.slice(0, -1) : prefix;
    return this.prefixes.get(cleanPrefix);
  }

  public removePrefix(prefix: string): void {
    const cleanPrefix = prefix.endsWith(':') ? prefix.slice(0, -1) : prefix;
    if (this.prefixes.delete(cleanPrefix)) {
      this.sortedPrefixEntriesCache = null;
      this.revision++;
    }
  }

  public getPrefixes(): Record<string, string> {
    const res: Record<string, string> = {};
    for (const [k, v] of this.prefixes.entries()) {
      res[k] = v;
    }
    return res;
  }

  public resolveIri(token: string): string {
    return resolveIri(token, this.getPrefixes());
  }

  public abbreviateIri(iri: string): string {
    if (!this.sortedPrefixEntriesCache) {
      this.sortedPrefixEntriesCache = sortPrefixEntries(this.prefixes.entries());
    }
    return abbreviateIriWithSortedEntries(iri, this.sortedPrefixEntriesCache);
  }

  // --- Imports & Annotations ---

  public addImport(importIri: string): void {
    this.imports.add(importIri);
    this.revision++;
  }

  public getImports(): string[] {
    return Array.from(this.imports);
  }

  public addAnnotation(ann: Annotation): void {
    this.annotations.push(ann);
    this.revision++;
  }

  public getAnnotations(): Annotation[] {
    return [...this.annotations];
  }

  // --- Entity Management ---

  public addEntity(entity: OWLEntity): void {
    this.revision++;
    if (!this.entitiesByType.has(entity.iri)) {
      this.entitiesByType.set(entity.iri, new Map());
    }
    const byType = this.entitiesByType.get(entity.iri)!;
    const prevSameType = byType.get(entity.type);
    if (prevSameType && prevSameType.label && (!entity.label || entity.label === this.abbreviateIri(entity.iri))) {
      entity.label = prevSameType.label;
    }
    byType.set(entity.type, entity);

    const existingPrimary = this.entities.get(entity.iri);
    if (existingPrimary && existingPrimary.type === 'Class' && entity.type !== 'Class') {
      if (entity.label && (!existingPrimary.label || existingPrimary.label === this.abbreviateIri(existingPrimary.iri))) {
        existingPrimary.label = entity.label;
      }
      return;
    }
    if (existingPrimary && existingPrimary.label && (!entity.label || entity.label === this.abbreviateIri(entity.iri))) {
      entity.label = existingPrimary.label;
    }
    this.entities.set(entity.iri, entity);
  }

  public getEntity(iri: string): OWLEntity | undefined {
    return this.entities.get(iri);
  }

  public getEntityByType(iri: string, type: EntityType): OWLEntity | undefined {
    const byType = this.entitiesByType.get(iri)?.get(type);
    if (byType) return byType;
    const primary = this.entities.get(iri);
    return primary?.type === type ? primary : undefined;
  }

  public getEntityBundle(iri: string): {
    iri: string;
    types: EntityType[];
    entities: Partial<Record<EntityType, OWLEntity>>;
  } {
    const entities: Partial<Record<EntityType, OWLEntity>> = {};
    const byType = this.entitiesByType.get(iri);
    if (byType) {
      for (const [t, ent] of byType.entries()) {
        entities[t] = ent;
      }
    }
    const primary = this.entities.get(iri);
    if (primary && !entities[primary.type]) {
      entities[primary.type] = primary;
    }
    const types = Object.keys(entities) as EntityType[];
    return { iri, types, entities };
  }

  public removeEntity(iri: string): boolean {
    const existedPrimary = this.entities.delete(iri);
    const existedByType = this.entitiesByType.delete(iri);
    const referencingAxiomIds = this.axiomsByEntity.get(iri);
    if (referencingAxiomIds) {
      for (const axId of Array.from(referencingAxiomIds)) {
        this.removeAxiom(axId);
      }
    }
    if (existedPrimary || existedByType) {
      this.revision++;
    }
    return existedPrimary || existedByType;
  }

  public renameEntity(oldIri: string, newIri: string): boolean {
    const targetOldIri =
      this.entities.has(oldIri) || this.entitiesByType.has(oldIri) || this.axiomsByEntity.has(oldIri)
        ? oldIri
        : this.resolveIri(oldIri);
    const targetNewIri =
      newIri.includes(':') && !newIri.startsWith('http://') && !newIri.startsWith('https://') && !newIri.startsWith('urn:')
        ? this.resolveIri(newIri)
        : newIri;

    if (targetOldIri === targetNewIri) return false;

    let changed = false;
    const oldAbbrev = this.abbreviateIri(targetOldIri);
    const newAbbrev = this.abbreviateIri(targetNewIri);

    const primary = this.entities.get(targetOldIri);
    if (primary) {
      this.entities.delete(targetOldIri);
      primary.iri = targetNewIri;
      if (primary.label === oldAbbrev) {
        primary.label = newAbbrev;
      }
      this.entities.set(targetNewIri, primary);
      changed = true;
    }

    const byType = this.entitiesByType.get(targetOldIri);
    if (byType) {
      this.entitiesByType.delete(targetOldIri);
      if (!this.entitiesByType.has(targetNewIri)) {
        this.entitiesByType.set(targetNewIri, new Map());
      }
      const targetMap = this.entitiesByType.get(targetNewIri)!;
      for (const [t, ent] of byType.entries()) {
        ent.iri = targetNewIri;
        if (ent.label === oldAbbrev) {
          ent.label = newAbbrev;
        }
        targetMap.set(t, ent);
      }
      changed = true;
    }

    const referencingAxiomIds = this.axiomsByEntity.get(targetOldIri);
    if (referencingAxiomIds) {
      for (const axId of Array.from(referencingAxiomIds)) {
        const ax = this.axioms.get(axId);
        if (!ax) continue;
        this.removeAxiom(axId);
        const rewritten = this.rewriteIriInAxiom(ax, targetOldIri, targetNewIri);
        this.addAxiom(rewritten);
        changed = true;
      }
    }

    if (changed) {
      this.revision++;
    }
    return changed;
  }

  public hasEntity(iri: string): boolean {
    return this.entities.has(iri) || (this.entitiesByType.get(iri)?.size ?? 0) > 0;
  }

  public getEntities(type?: EntityType): OWLEntity[] {
    if (!type) {
      return Array.from(this.entities.values());
    }
    const res = new Map<string, OWLEntity>();
    for (const [iri, byType] of this.entitiesByType.entries()) {
      const ent = byType.get(type);
      if (ent) {
        res.set(iri, ent);
      }
    }
    for (const [iri, ent] of this.entities.entries()) {
      if (ent.type === type && !res.has(iri)) {
        res.set(iri, ent);
      }
    }
    return Array.from(res.values());
  }

  public hasClass(iri: string): boolean {
    return Boolean(this.entitiesByType.get(iri)?.has('Class') || this.entities.get(iri)?.type === 'Class');
  }

  public hasObjectProperty(iri: string): boolean {
    return Boolean(this.entitiesByType.get(iri)?.has('ObjectProperty') || this.entities.get(iri)?.type === 'ObjectProperty');
  }

  public hasDataProperty(iri: string): boolean {
    return Boolean(this.entitiesByType.get(iri)?.has('DataProperty') || this.entities.get(iri)?.type === 'DataProperty');
  }

  public hasAnnotationProperty(iri: string): boolean {
    return Boolean(this.entitiesByType.get(iri)?.has('AnnotationProperty') || this.entities.get(iri)?.type === 'AnnotationProperty');
  }

  public hasNamedIndividual(iri: string): boolean {
    return Boolean(this.entitiesByType.get(iri)?.has('NamedIndividual') || this.entities.get(iri)?.type === 'NamedIndividual');
  }

  public addClass(iri: string, label?: string): OWLClass {
    const cls: OWLClass = {
      type: 'Class',
      iri,
      label: label || this.abbreviateIri(iri),
    };
    this.addEntity(cls);
    this.addAxiom({
      type: 'Declaration',
      entity: cls,
    });
    return cls;
  }

  public addObjectProperty(iri: string, label?: string): OWLObjectProperty {
    const prop: OWLObjectProperty = {
      type: 'ObjectProperty',
      iri,
      label: label || this.abbreviateIri(iri),
    };
    this.addEntity(prop);
    this.addAxiom({
      type: 'Declaration',
      entity: prop,
    });
    return prop;
  }

  public addDataProperty(iri: string, label?: string): OWLDataProperty {
    const prop: OWLDataProperty = {
      type: 'DataProperty',
      iri,
      label: label || this.abbreviateIri(iri),
    };
    this.addEntity(prop);
    this.addAxiom({
      type: 'Declaration',
      entity: prop,
    });
    return prop;
  }

  public addAnnotationProperty(iri: string, label?: string): OWLAnnotationProperty {
    const prop: OWLAnnotationProperty = {
      type: 'AnnotationProperty',
      iri,
      label: label || this.abbreviateIri(iri),
    };
    this.addEntity(prop);
    this.addAxiom({
      type: 'Declaration',
      entity: prop,
    });
    return prop;
  }

  public addNamedIndividual(iri: string, label?: string): OWLNamedIndividual {
    const ind: OWLNamedIndividual = {
      type: 'NamedIndividual',
      iri,
      label: label || this.abbreviateIri(iri),
    };
    this.addEntity(ind);
    this.addAxiom({
      type: 'Declaration',
      entity: ind,
    });
    return ind;
  }

  // --- Axiom Management ---

  public addAxiom(input: OWLAxiomInput): OWLAxiom {
    const id = input.id || generateAxiomId();
    const axiom: OWLAxiom = { ...input, id } as OWLAxiom;

    this.axioms.set(id, axiom);
    this.revision++;

    // Index by type
    if (!this.axiomsByType.has(axiom.type)) {
      this.axiomsByType.set(axiom.type, new Set());
    }
    this.axiomsByType.get(axiom.type)!.add(id);

    // Index entities referenced in axiom
    const referencedIris = this.extractReferencedIris(axiom);
    for (const iri of referencedIris) {
      if (!this.axiomsByEntity.has(iri)) {
        this.axiomsByEntity.set(iri, new Set());
      }
      this.axiomsByEntity.get(iri)!.add(id);
    }

    // Special indexing for SubClassOf
    if (axiom.type === 'SubClassOf') {
      if (axiom.subClass.type === 'Class') {
        if (!this.subClassIndex.has(axiom.subClass.iri)) {
          this.subClassIndex.set(axiom.subClass.iri, new Set());
        }
        this.subClassIndex.get(axiom.subClass.iri)!.add(id);
      }
      if (axiom.superClass.type === 'Class') {
        if (!this.superClassIndex.has(axiom.superClass.iri)) {
          this.superClassIndex.set(axiom.superClass.iri, new Set());
        }
        this.superClassIndex.get(axiom.superClass.iri)!.add(id);
      }
    }

    // Auto-register declaration entities (including punned declarations)
    if (axiom.type === 'Declaration') {
      if (!this.entitiesByType.get(axiom.entity.iri)?.has(axiom.entity.type)) {
        this.addEntity(axiom.entity);
      } else if (!this.entities.has(axiom.entity.iri)) {
        this.entities.set(axiom.entity.iri, axiom.entity);
      }
    }

    if (axiom.type === 'AnnotationAssertion' && axiom.property === RDFS.label) {
      const labelVal = typeof axiom.value === 'string' ? axiom.value : axiom.value.value;
      const ent = this.entities.get(axiom.subject);
      if (ent) {
        ent.label = labelVal;
      }
      const byType = this.entitiesByType.get(axiom.subject);
      if (byType) {
        for (const e of byType.values()) {
          e.label = labelVal;
        }
      }
    }

    return axiom;
  }

  public addAxioms(inputs: OWLAxiomInput[]): OWLAxiom[] {
    return inputs.map((input) => this.addAxiom(input));
  }

  // --- Nested Annotation Management ---

  public addAnnotationToAxiom(axiomId: string, annotation: Annotation): boolean {
    const axiom = this.axioms.get(axiomId);
    if (!axiom) return false;
    if (!axiom.annotations) axiom.annotations = [];
    axiom.annotations.push(annotation);
    this.revision++;
    return true;
  }

  public getAxiomAnnotations(axiomId: string): Annotation[] {
    const axiom = this.axioms.get(axiomId);
    return axiom?.annotations || [];
  }

  public removeAnnotationFromAxiom(axiomId: string, annotation: Annotation): boolean {
    const axiom = this.axioms.get(axiomId);
    if (!axiom || !axiom.annotations) return false;
    const idx = axiom.annotations.indexOf(annotation);
    if (idx > -1) {
      axiom.annotations.splice(idx, 1);
      this.revision++;
      return true;
    }
    return false;
  }

  public addAnnotationToAnnotation(parent: Annotation, child: Annotation): void {
    if (!parent.annotations) parent.annotations = [];
    parent.annotations.push(child);
  }

  public getAnnotationAnnotations(parent: Annotation): Annotation[] {
    return parent.annotations || [];
  }

  public removeAnnotationFromAnnotation(parent: Annotation, child: Annotation): boolean {
    if (!parent.annotations) return false;
    const idx = parent.annotations.indexOf(child);
    if (idx > -1) {
      parent.annotations.splice(idx, 1);
      return true;
    }
    return false;
  }

  public removeAxiom(axiomOrId: string | OWLAxiom): boolean {
    const id = typeof axiomOrId === 'string' ? axiomOrId : axiomOrId.id;
    const axiom = this.axioms.get(id);
    if (!axiom) return false;

    this.axioms.delete(id);
    this.revision++;

    // Remove from type index
    this.axiomsByType.get(axiom.type)?.delete(id);

    // Remove from entity index
    const referencedIris = this.extractReferencedIris(axiom);
    for (const iri of referencedIris) {
      this.axiomsByEntity.get(iri)?.delete(id);
    }

    // Remove from SubClassOf indexes
    if (axiom.type === 'SubClassOf') {
      if (axiom.subClass.type === 'Class') {
        this.subClassIndex.get(axiom.subClass.iri)?.delete(id);
      }
      if (axiom.superClass.type === 'Class') {
        this.superClassIndex.get(axiom.superClass.iri)?.delete(id);
      }
    }

    return true;
  }

  public getAxiom(id: string): OWLAxiom | undefined {
    return this.axioms.get(id);
  }

  public getAxioms(type?: AxiomType): OWLAxiom[] {
    if (!type) {
      return Array.from(this.axioms.values());
    }
    const ids = this.axiomsByType.get(type);
    if (!ids) return [];
    const res: OWLAxiom[] = [];
    for (const id of ids) {
      const ax = this.axioms.get(id);
      if (ax) res.push(ax);
    }
    return res;
  }

  public getAxiomsForEntity(iri: string): OWLAxiom[] {
    const ids = this.axiomsByEntity.get(iri);
    if (!ids) return [];
    const res: OWLAxiom[] = [];
    for (const id of ids) {
      const ax = this.axioms.get(id);
      if (ax) res.push(ax);
    }
    return res;
  }

  public getSubClassAxioms(subClassIri: string): SubClassOfAxiom[] {
    const ids = this.subClassIndex.get(subClassIri);
    if (!ids) return [];
    const res: SubClassOfAxiom[] = [];
    for (const id of ids) {
      const ax = this.axioms.get(id);
      if (ax && ax.type === 'SubClassOf') res.push(ax);
    }
    return res;
  }

  public getSuperClassAxioms(superClassIri: string): SubClassOfAxiom[] {
    const ids = this.superClassIndex.get(superClassIri);
    if (!ids) return [];
    const res: SubClassOfAxiom[] = [];
    for (const id of ids) {
      const ax = this.axioms.get(id);
      if (ax && ax.type === 'SubClassOf') res.push(ax);
    }
    return res;
  }

  public getEquivalentClassesAxioms(classIri?: string): EquivalentClassesAxiom[] {
    if (!classIri) {
      return this.getAxioms('EquivalentClasses') as EquivalentClassesAxiom[];
    }
    if (!this.equivClassesIndexCache || this.equivClassesIndexRevision !== this.revision) {
      const index = new Map<string, EquivalentClassesAxiom[]>();
      const all = this.getAxioms('EquivalentClasses') as EquivalentClassesAxiom[];
      for (const ax of all) {
        const seen = new Set<string>();
        for (const e of ax.classExpressions) {
          if (e.type === 'Class' && !seen.has(e.iri)) {
            seen.add(e.iri);
            let list = index.get(e.iri);
            if (!list) {
              list = [];
              index.set(e.iri, list);
            }
            list.push(ax);
          }
        }
      }
      this.equivClassesIndexCache = index;
      this.equivClassesIndexRevision = this.revision;
    }
    const matches = this.equivClassesIndexCache.get(classIri);
    return matches ? [...matches] : [];
  }

  public getDisjointClassesAxioms(classIri?: string): DisjointClassesAxiom[] {
    const all = this.getAxioms('DisjointClasses') as DisjointClassesAxiom[];
    if (!classIri) return all;
    return all.filter((ax) =>
      ax.classExpressions.some(
        (e) => e.type === 'Class' && e.iri === classIri
      )
    );
  }

  // --- Entity Reference Extraction & Rewriting ---

  private extractReferencedIris(axiom: OWLAxiom): string[] {
    const iris = new Set<string>();

    switch (axiom.type) {
      case 'Declaration':
        iris.add(axiom.entity.iri);
        break;

      case 'SubClassOf':
        this.collectIrisFromExpr(axiom.subClass, iris);
        this.collectIrisFromExpr(axiom.superClass, iris);
        break;

      case 'EquivalentClasses':
      case 'DisjointClasses':
        for (const expr of axiom.classExpressions) {
          this.collectIrisFromExpr(expr, iris);
        }
        break;

      case 'DisjointUnion':
        this.collectIrisFromExpr(axiom.classExpression, iris);
        for (const expr of axiom.disjointClasses) {
          this.collectIrisFromExpr(expr, iris);
        }
        break;

      case 'SubObjectPropertyOf':
      case 'SubDataPropertyOf':
      case 'SubAnnotationPropertyOf':
        iris.add(axiom.subProperty);
        iris.add(axiom.superProperty);
        break;

      case 'EquivalentObjectProperties':
      case 'DisjointObjectProperties':
      case 'EquivalentDataProperties':
      case 'DisjointDataProperties':
        for (const p of axiom.properties) {
          iris.add(p);
        }
        break;

      case 'SubPropertyChainOf':
        for (const p of axiom.chain) {
          iris.add(p);
        }
        iris.add(axiom.superProperty);
        break;

      case 'ObjectPropertyDomain':
      case 'DataPropertyDomain':
        iris.add(axiom.property);
        this.collectIrisFromExpr(axiom.domain, iris);
        break;

      case 'ObjectPropertyRange':
        iris.add(axiom.property);
        this.collectIrisFromExpr(axiom.range, iris);
        break;

      case 'DataPropertyRange':
      case 'AnnotationPropertyRange':
        iris.add(axiom.property);
        iris.add(axiom.range);
        break;

      case 'AnnotationPropertyDomain':
        iris.add(axiom.property);
        iris.add(axiom.domain);
        break;

      case 'TransitiveObjectProperty':
      case 'FunctionalObjectProperty':
      case 'InverseFunctionalObjectProperty':
      case 'SymmetricObjectProperty':
      case 'AsymmetricObjectProperty':
      case 'ReflexiveObjectProperty':
      case 'IrreflexiveObjectProperty':
      case 'FunctionalDataProperty':
        iris.add(axiom.property);
        break;

      case 'InverseObjectProperties':
        iris.add(axiom.property1);
        iris.add(axiom.property2);
        break;

      case 'ClassAssertion':
        this.collectIrisFromExpr(axiom.classExpression, iris);
        iris.add(axiom.individual);
        break;

      case 'ObjectPropertyAssertion':
      case 'NegativeObjectPropertyAssertion':
        iris.add(axiom.property);
        iris.add(axiom.subject);
        iris.add(axiom.object);
        break;

      case 'HasKey':
        this.collectIrisFromExpr(axiom.classExpression, iris);
        for (const p of axiom.properties || []) iris.add(p);
        for (const p of axiom.objectProperties || []) iris.add(p);
        for (const p of axiom.dataProperties || []) iris.add(p);
        break;

      case 'DataPropertyAssertion':
      case 'NegativeDataPropertyAssertion':
        iris.add(axiom.property);
        iris.add(axiom.subject);
        break;

      case 'SameIndividual':
      case 'DifferentIndividuals':
        for (const ind of axiom.individuals) {
          iris.add(ind);
        }
        break;

      case 'AnnotationAssertion':
        iris.add(axiom.property);
        iris.add(axiom.subject);
        if (typeof axiom.value === 'string' && axiom.value.startsWith('http')) {
          iris.add(axiom.value);
        }
        break;
    }

    return Array.from(iris);
  }

  public rewriteIriInAxiom(axiom: OWLAxiom, oldIri: string, newIri: string): OWLAxiom {
    const copy: OWLAxiom = JSON.parse(JSON.stringify(axiom));
    const swap = (val: string) => (val === oldIri ? newIri : val);

    switch (copy.type) {
      case 'Declaration':
        copy.entity.iri = swap(copy.entity.iri);
        break;
      case 'SubClassOf':
        copy.subClass = this.rewriteIriInExpr(copy.subClass, oldIri, newIri);
        copy.superClass = this.rewriteIriInExpr(copy.superClass, oldIri, newIri);
        break;
      case 'EquivalentClasses':
      case 'DisjointClasses':
        copy.classExpressions = copy.classExpressions.map((e) =>
          this.rewriteIriInExpr(e, oldIri, newIri)
        );
        break;
      case 'DisjointUnion':
        copy.classExpression = this.rewriteIriInExpr(copy.classExpression, oldIri, newIri);
        copy.disjointClasses = copy.disjointClasses.map((e) =>
          this.rewriteIriInExpr(e, oldIri, newIri)
        );
        break;
      case 'SubObjectPropertyOf':
      case 'SubDataPropertyOf':
      case 'SubAnnotationPropertyOf':
        copy.subProperty = swap(copy.subProperty);
        copy.superProperty = swap(copy.superProperty);
        break;
      case 'EquivalentObjectProperties':
      case 'DisjointObjectProperties':
      case 'EquivalentDataProperties':
      case 'DisjointDataProperties':
        copy.properties = copy.properties.map(swap);
        break;
      case 'SubPropertyChainOf':
        copy.chain = copy.chain.map(swap);
        copy.superProperty = swap(copy.superProperty);
        break;
      case 'ObjectPropertyDomain':
      case 'DataPropertyDomain':
        copy.property = swap(copy.property);
        copy.domain = this.rewriteIriInExpr(copy.domain, oldIri, newIri);
        break;
      case 'ObjectPropertyRange':
        copy.property = swap(copy.property);
        copy.range = this.rewriteIriInExpr(copy.range, oldIri, newIri);
        break;
      case 'DataPropertyRange':
      case 'AnnotationPropertyRange':
        copy.property = swap(copy.property);
        copy.range = swap(copy.range);
        break;
      case 'AnnotationPropertyDomain':
        copy.property = swap(copy.property);
        copy.domain = swap(copy.domain);
        break;
      case 'TransitiveObjectProperty':
      case 'FunctionalObjectProperty':
      case 'InverseFunctionalObjectProperty':
      case 'SymmetricObjectProperty':
      case 'AsymmetricObjectProperty':
      case 'ReflexiveObjectProperty':
      case 'IrreflexiveObjectProperty':
      case 'FunctionalDataProperty':
        copy.property = swap(copy.property);
        break;
      case 'InverseObjectProperties':
        copy.property1 = swap(copy.property1);
        copy.property2 = swap(copy.property2);
        break;
      case 'ClassAssertion':
        copy.classExpression = this.rewriteIriInExpr(copy.classExpression, oldIri, newIri);
        copy.individual = swap(copy.individual);
        break;
      case 'ObjectPropertyAssertion':
      case 'NegativeObjectPropertyAssertion':
        copy.property = swap(copy.property);
        copy.subject = swap(copy.subject);
        copy.object = swap(copy.object);
        break;
      case 'HasKey':
        copy.classExpression = this.rewriteIriInExpr(copy.classExpression, oldIri, newIri);
        if (copy.properties) copy.properties = copy.properties.map(swap);
        if (copy.objectProperties) copy.objectProperties = copy.objectProperties.map(swap);
        if (copy.dataProperties) copy.dataProperties = copy.dataProperties.map(swap);
        break;
      case 'DataPropertyAssertion':
      case 'NegativeDataPropertyAssertion':
        copy.property = swap(copy.property);
        copy.subject = swap(copy.subject);
        break;
      case 'SameIndividual':
      case 'DifferentIndividuals':
        copy.individuals = copy.individuals.map(swap);
        break;
      case 'AnnotationAssertion':
        copy.property = swap(copy.property);
        copy.subject = swap(copy.subject);
        if (typeof copy.value === 'string') {
          copy.value = swap(copy.value);
        }
        break;
    }

    return copy;
  }

  public rewriteIriInExpr(expr: ClassExpression, oldIri: string, newIri: string): ClassExpression {
    const swap = (val: string) => (val === oldIri ? newIri : val);
    switch (expr.type) {
      case 'Class':
        return { ...expr, iri: swap(expr.iri) };
      case 'ObjectIntersectionOf':
      case 'ObjectUnionOf':
        return {
          ...expr,
          operands: expr.operands.map((op) => this.rewriteIriInExpr(op, oldIri, newIri)),
        };
      case 'ObjectComplementOf':
        return {
          ...expr,
          operand: this.rewriteIriInExpr(expr.operand, oldIri, newIri),
        };
      case 'ObjectSomeValuesFrom':
      case 'ObjectAllValuesFrom':
        return {
          ...expr,
          property: swap(expr.property),
          filler: this.rewriteIriInExpr(expr.filler, oldIri, newIri),
        };
      case 'ObjectHasValue':
        return {
          ...expr,
          property: swap(expr.property),
          value: swap(expr.value),
        };
      case 'ObjectOneOf':
        return {
          ...expr,
          individuals: expr.individuals.map(swap),
        };
      case 'ObjectHasSelf':
        return {
          ...expr,
          property: swap(expr.property),
        };
      case 'ObjectMinCardinality':
      case 'ObjectMaxCardinality':
      case 'ObjectExactCardinality':
        return {
          ...expr,
          property: swap(expr.property),
          filler: expr.filler ? this.rewriteIriInExpr(expr.filler, oldIri, newIri) : undefined,
        };
      case 'DataSomeValuesFrom':
      case 'DataAllValuesFrom':
        return {
          ...expr,
          property: swap(expr.property),
          filler: expr.filler ? swap(expr.filler) : undefined,
          ...(expr.facets
            ? {
                facets: expr.facets.map((f) => ({
                  facet: f.facet,
                  value: {
                    ...f.value,
                    ...(f.value.datatype ? { datatype: swap(f.value.datatype) } : {}),
                  },
                })),
              }
            : {}),
        };
      case 'DataMinCardinality':
      case 'DataMaxCardinality':
      case 'DataExactCardinality':
        return {
          ...expr,
          property: swap(expr.property),
          filler: expr.filler ? swap(expr.filler) : undefined,
        };
      case 'DataHasValue':
        return {
          ...expr,
          property: swap(expr.property),
        };
    }
  }

  private collectIrisFromExpr(expr: ClassExpression, iris: Set<string>): void {
    switch (expr.type) {
      case 'Class':
        iris.add(expr.iri);
        break;
      case 'ObjectIntersectionOf':
      case 'ObjectUnionOf':
        for (const op of expr.operands) {
          this.collectIrisFromExpr(op, iris);
        }
        break;
      case 'ObjectComplementOf':
        this.collectIrisFromExpr(expr.operand, iris);
        break;
      case 'ObjectSomeValuesFrom':
      case 'ObjectAllValuesFrom':
        iris.add(expr.property);
        this.collectIrisFromExpr(expr.filler, iris);
        break;
      case 'ObjectHasValue':
        iris.add(expr.property);
        iris.add(expr.value);
        break;
      case 'ObjectOneOf':
        for (const ind of expr.individuals) {
          iris.add(ind);
        }
        break;
      case 'ObjectHasSelf':
        iris.add(expr.property);
        break;
      case 'ObjectMinCardinality':
      case 'ObjectMaxCardinality':
      case 'ObjectExactCardinality':
        iris.add(expr.property);
        if (expr.filler) {
          this.collectIrisFromExpr(expr.filler, iris);
        }
        break;
      case 'DataSomeValuesFrom':
      case 'DataAllValuesFrom':
        iris.add(expr.property);
        if (expr.filler) iris.add(expr.filler);
        if (expr.facets) {
          for (const f of expr.facets) {
            if (f.value.datatype) iris.add(f.value.datatype);
          }
        }
        break;
      case 'DataMinCardinality':
      case 'DataMaxCardinality':
      case 'DataExactCardinality':
        iris.add(expr.property);
        if (expr.filler) iris.add(expr.filler);
        break;
      case 'DataHasValue':
        iris.add(expr.property);
        break;
    }
  }

  // --- Lossless deep clone (ERG-032) ---

  /**
   * Lossless structural deep copy: ontology IRI/version IRI, every prefix,
   * imports, ontology annotations, entities (with annotations) and all axioms
   * with their original ids. Declaration axioms keep sharing the entity object.
   */
  public clone(): Ontology {
    const deep = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    const copy = new Ontology(this.iri);
    copy.versionIri = this.versionIri;
    copy.prefixes = new Map(this.prefixes);
    copy.imports = new Set(this.imports);
    copy.annotations = deep(this.annotations);
    for (const [iri, byType] of this.entitiesByType.entries()) {
      const mapCopy = new Map<EntityType, OWLEntity>();
      for (const [t, ent] of byType.entries()) {
        mapCopy.set(t, deep(ent));
      }
      copy.entitiesByType.set(iri, mapCopy);
    }
    for (const [iri, ent] of this.entities) {
      const fromByType = copy.entitiesByType.get(iri)?.get(ent.type);
      copy.entities.set(iri, fromByType || deep(ent));
    }
    for (const ax of this.axioms.values()) {
      const added = copy.addAxiom(deep(ax) as OWLAxiomInput);
      if (added.type === 'Declaration') {
        const shared =
          copy.entitiesByType.get(added.entity.iri)?.get(added.entity.type) ||
          copy.entities.get(added.entity.iri);
        if (shared) added.entity = shared;
      }
    }
    return copy;
  }

  // --- Manchester Serialization & Deserialization ---

  public toManchester(): string {
    const prefixes = this.getPrefixes();
    const lines: string[] = [];

    // Prefixes
    for (const [pfx, uri] of Object.entries(prefixes)) {
      if (pfx) {
        lines.push(`Prefix: ${pfx}: <${uri}>`);
      } else {
        lines.push(`Prefix: : <${uri}>`);
      }
    }
    lines.push('');

    // Ontology header
    lines.push(`Ontology: <${this.iri}>`);
    for (const imp of this.imports) {
      lines.push(`Import: <${imp}>`);
    }
    lines.push('');

    // Classes
    const classes = this.getEntities('Class') as OWLClass[];
    for (const cls of classes) {
      lines.push(`Class: ${this.abbreviateIri(cls.iri)}`);

      // Label annotation
      if (cls.label) {
        lines.push(`    Annotations: rdfs:label "${cls.label}"`);
      }

      // SubClassOf
      const subAxioms = this.getSubClassAxioms(cls.iri);
      if (subAxioms.length > 0) {
        const supers = subAxioms.map((ax) => {
          const ann = formatManchesterAnnotations(ax.annotations, prefixes, true);
          const expr = serializeClassExpression(ax.superClass, prefixes);
          return ann ? ann + ' ' + expr : expr;
        });
        lines.push(`    SubClassOf: ${supers.join(', ')}`);
      }

      // EquivalentTo
      const equivAxioms = this.getEquivalentClassesAxioms(cls.iri);
      for (const eq of equivAxioms) {
        const others = eq.classExpressions.filter(
          (e) => !(e.type === 'Class' && e.iri === cls.iri)
        );
        if (others.length > 0) {
          const serialized = others.map((e) => {
            const ann = formatManchesterAnnotations(eq.annotations, prefixes, true);
            const expr = serializeClassExpression(e, prefixes);
            return ann ? ann + ' ' + expr : expr;
          }).join(', ');
          lines.push(`    EquivalentTo: ${serialized}`);
        }
      }

      // DisjointWith
      const disjAxioms = this.getDisjointClassesAxioms(cls.iri);
      for (const disj of disjAxioms) {
        const others = disj.classExpressions.filter(
          (e) => !(e.type === 'Class' && e.iri === cls.iri)
        );
        if (others.length > 0) {
          const serialized = others.map((e) => {
            const ann = formatManchesterAnnotations(disj.annotations, prefixes, true);
            const expr = serializeClassExpression(e, prefixes);
            return ann ? ann + ' ' + expr : expr;
          }).join(', ');
          lines.push(`    DisjointWith: ${serialized}`);
        }
      }

      lines.push('');
    }

    // Object Properties
    const objProps = this.getEntities('ObjectProperty') as OWLObjectProperty[];
    for (const prop of objProps) {
      lines.push(`ObjectProperty: ${this.abbreviateIri(prop.iri)}`);
      if (prop.label) {
        lines.push(`    Annotations: rdfs:label "${prop.label}"`);
      }
      lines.push('');
    }

    // Data Properties
    const dataProps = this.getEntities('DataProperty') as OWLDataProperty[];
    for (const prop of dataProps) {
      lines.push(`DataProperty: ${this.abbreviateIri(prop.iri)}`);
      if (prop.label) {
        lines.push(`    Annotations: rdfs:label "${prop.label}"`);
      }
      const subProps = (this.getAxioms('SubDataPropertyOf') as SubDataPropertyOfAxiom[])
        .filter((ax) => ax.subProperty === prop.iri);
      for (const ax of subProps) {
        lines.push(`    SubPropertyOf: ${this.abbreviateIri(ax.superProperty)}`);
      }
      const domains = (this.getAxioms('DataPropertyDomain') as DataPropertyDomainAxiom[])
        .filter((ax) => ax.property === prop.iri);
      for (const ax of domains) {
        lines.push(`    Domain: ${serializeClassExpression(ax.domain, prefixes)}`);
      }
      const ranges = (this.getAxioms('DataPropertyRange') as DataPropertyRangeAxiom[])
        .filter((ax) => ax.property === prop.iri);
      for (const ax of ranges) {
        lines.push(`    Range: ${this.abbreviateIri(ax.range)}`);
      }
      const functionals = (this.getAxioms('FunctionalDataProperty') as FunctionalDataPropertyAxiom[])
        .filter((ax) => ax.property === prop.iri);
      for (const _ax of functionals) {
        lines.push(`    Characteristics: Functional`);
      }
      lines.push('');
    }

    // Individuals
    const individuals = this.getEntities('NamedIndividual') as OWLNamedIndividual[];
    for (const ind of individuals) {
      lines.push(`Individual: ${this.abbreviateIri(ind.iri)}`);
      if (ind.label) {
        lines.push(`    Annotations: rdfs:label "${ind.label}"`);
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  public static fromManchester(text: string): Ontology {
    const data = parseManchesterDocument(text);
    const ontology = new Ontology(data.ontologyIri || 'http://example.org/ontology#');

    for (const [pfx, uri] of Object.entries(data.prefixes)) {
      ontology.setPrefix(pfx, uri);
    }

    for (const ax of data.axioms) {
      ontology.addAxiom(ax);
    }

    for (const ax of ontology.getAxioms('AnnotationAssertion') as AnnotationAssertionAxiom[]) {
      if (ax.property === RDFS.label) {
        const labelVal = typeof ax.value === 'string' ? ax.value : ax.value.value;
        const ent = ontology.getEntity(ax.subject);
        if (ent) {
          ent.label = labelVal;
        }
        const bundle = ontology.getEntityBundle(ax.subject);
        for (const e of Object.values(bundle.entities)) {
          if (e) e.label = labelVal;
        }
      }
    }

    return ontology;
  }

  public static createWithBFO(ontologyIri = 'http://example.org/bfo-ontology#'): Ontology {
    const ontology = new Ontology(ontologyIri);
    const bfoAxioms = getBFOSeedAxioms();
    ontology.addAxioms(bfoAxioms);
    return ontology;
  }
}
