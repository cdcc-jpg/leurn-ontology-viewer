import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  X,
} from 'lucide-react';
import type { EntityType, OWLEntity, Ontology } from '@leurn/core';
import {
  PriorySigil,
  buildPropertyHierarchyRows,
  extractDefinedGenusIris,
  formatCurie,
  getBfoCategory,
  getClassesWithDefinition,
  isUpperScaffoldingIri,
  navigateTree,
  resolveBfoSigilKind,
  type FlatTreeItem,
  type PropertyHierarchyRow,
} from '@leurn/viewer-canvas';

export type HierarchyTab = 'classes' | 'properties' | 'individuals';

export interface EntityHierarchyPaneProps {
  ontology: Ontology;
  selectedEntityIri: string | null;
  onSelectEntity: (iri: string | null, type?: EntityType) => void;
  width: number | string;
  onCloseMobile?: () => void;
  onMissingDefFilterChange?: (active: boolean, missingIris: ReadonlySet<string>) => void;
}

const OWL_THING_IRI = 'http://www.w3.org/2002/07/owl#Thing';

interface TreeRow extends FlatTreeItem {
  key: string;
  label: string;
  curie: string;
  entityType: EntityType;
  childCount: number;
  isDefined: boolean;
  isSecondaryPlacement?: boolean;
  isContextAncestor?: boolean;
  hasDefinition: boolean;
  sigilKind: ReturnType<typeof resolveBfoSigilKind>;
}

function displayLabel(ontology: Ontology, entity: OWLEntity): string {
  const lbl = entity.label?.trim();
  if (lbl) return lbl;
  return formatCurie(ontology, entity.iri).curie;
}

function buildClassTree(
  ontology: Ontology,
  filterLower: string,
  collapsed: ReadonlySet<string>,
  domainOnly: boolean,
  missingDefOnly: boolean,
  definedDefIris: ReadonlySet<string>
): { rows: TreeRow[]; expandableIris: string[]; totalVisibleClasses: number } {
  const allClassEntities = ontology
    .getEntities('Class')
    .filter((c) => c.iri !== OWL_THING_IRI);

  const classMap = new Map<string, OWLEntity>();
  for (const c of allClassEntities) {
    if (domainOnly && isUpperScaffoldingIri(c.iri)) continue;
    classMap.set(c.iri, c);
  }
  const classEntities = Array.from(classMap.values());

  // Build full asserted parent map so excluded scaffolding classes transparently promote children
  const rawParents = new Map<string, Set<string>>();
  const ensureRawParent = (sub: string) => {
    let s = rawParents.get(sub);
    if (!s) {
      s = new Set();
      rawParents.set(sub, s);
    }
    return s;
  };

  for (const ax of ontology.getAxioms('SubClassOf')) {
    if (ax.type !== 'SubClassOf') continue;
    if (ax.subClass.type === 'Class' && ax.superClass.type === 'Class') {
      const sub = ax.subClass.iri;
      const sup = ax.superClass.iri;
      if (sub === sup || sup === OWL_THING_IRI) continue;
      ensureRawParent(sub).add(sup);
    }
  }

  const resolveIncludedParents = (startIri: string): string[] => {
    const direct = rawParents.get(startIri);
    if (!direct || direct.size === 0) return [];
    const resolved = new Set<string>();
    const visited = new Set<string>([startIri]);
    const queue = Array.from(direct);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      if (classMap.has(cur)) {
        resolved.add(cur);
      } else if (domainOnly) {
        const up = rawParents.get(cur);
        if (up) {
          for (const p of up) {
            if (!visited.has(p)) queue.push(p);
          }
        }
      }
    }
    return Array.from(resolved);
  };

  const definedIris = new Set<string>();
  const childrenMap = new Map<string, Set<string>>();
  const hasParent = new Set<string>();
  const secondaryChildPairs = new Set<string>();

  const ensureChildren = (parentIri: string) => {
    let s = childrenMap.get(parentIri);
    if (!s) {
      s = new Set();
      childrenMap.set(parentIri, s);
    }
    return s;
  };

  // Direct SubClassOf edges (with scaffolding promotion when domainOnly is active)
  for (const c of classEntities) {
    const parents = resolveIncludedParents(c.iri);
    for (const sup of parents) {
      ensureChildren(sup).add(c.iri);
      hasParent.add(c.iri);
    }
  }

  // Defined-class genus placement from EquivalentClasses axioms
  for (const c of classEntities) {
    const equivs = ontology.getEquivalentClassesAxioms(c.iri);
    if (equivs.length > 0) {
      definedIris.add(c.iri);
      const genera = extractDefinedGenusIris(equivs, c.iri, OWL_THING_IRI);
      for (const g of genera) {
        if (g !== c.iri && classMap.has(g)) {
          const kids = ensureChildren(g);
          if (!kids.has(c.iri)) {
            kids.add(c.iri);
            if (hasParent.has(c.iri)) {
              secondaryChildPairs.add(`${g}::${c.iri}`);
            } else {
              hasParent.add(c.iri);
            }
          }
        }
      }
    }
  }

  const sortByLabel = (a: string, b: string) => {
    const ea = classMap.get(a);
    const eb = classMap.get(b);
    const la = ea ? displayLabel(ontology, ea) : a;
    const lb = eb ? displayLabel(ontology, eb) : b;
    return la.localeCompare(lb);
  };

  const roots = classEntities
    .map((c) => c.iri)
    .filter((iri) => !hasParent.has(iri))
    .sort(sortByLabel);

  const expandableIris: string[] = [];
  for (const [parentIri, kids] of childrenMap.entries()) {
    if (kids.size > 0 && classMap.has(parentIri)) {
      expandableIris.push(parentIri);
    }
  }

  // Filtering: keep matching nodes + their ancestors
  const isFiltering = Boolean(filterLower || missingDefOnly);
  const matchesFilter = new Map<string, boolean>();
  const isSelfMatch = (iri: string) => {
    if (missingDefOnly && definedDefIris.has(iri)) return false;
    if (!filterLower) return true;
    const ent = classMap.get(iri);
    if (!ent) return false;
    const lbl = displayLabel(ontology, ent).toLowerCase();
    const curie = formatCurie(ontology, iri).curie.toLowerCase();
    return lbl.includes(filterLower) || curie.includes(filterLower) || iri.toLowerCase().includes(filterLower);
  };

  const computeMatch = (iri: string, path: Set<string>): boolean => {
    if (matchesFilter.has(iri)) return matchesFilter.get(iri)!;
    if (path.has(iri)) return false;
    let ok = isSelfMatch(iri);
    const nextPath = new Set(path);
    nextPath.add(iri);
    const kids = childrenMap.get(iri);
    if (kids) {
      for (const kid of kids) {
        if (computeMatch(kid, nextPath)) ok = true;
      }
    }
    matchesFilter.set(iri, ok);
    return ok;
  };

  if (isFiltering) {
    for (const r of roots) computeMatch(r, new Set());
  }

  const rows: TreeRow[] = [];
  const visit = (iri: string, depth: number, path: Set<string>, parentIri: string | null) => {
    if (path.has(iri)) return;
    if (isFiltering && !computeMatch(iri, path)) return;

    const ent = classMap.get(iri);
    if (!ent) return;
    const rawKids = Array.from(childrenMap.get(iri) ?? []).filter((k) => classMap.has(k));
    const visibleKids = isFiltering
      ? rawKids.filter((k) => computeMatch(k, new Set([...path, iri])))
      : rawKids;
    visibleKids.sort(sortByLabel);

    const bfoCat = getBfoCategory(iri, false, 'Class', ontology);
    const curie = formatCurie(ontology, iri).curie;
    const hasDefinition = definedDefIris.has(iri);
    const isContextAncestor = missingDefOnly && !isSelfMatch(iri);

    rows.push({
      key: `${parentIri ?? 'root'}::${iri}::${depth}`,
      iri,
      depth,
      hasChildren: rawKids.length > 0,
      label: displayLabel(ontology, ent),
      curie,
      entityType: 'Class',
      childCount: rawKids.length,
      isDefined: definedIris.has(iri),
      isSecondaryPlacement: parentIri ? secondaryChildPairs.has(`${parentIri}::${iri}`) : false,
      isContextAncestor,
      hasDefinition,
      sigilKind: resolveBfoSigilKind(bfoCat !== 'Other' ? bfoCat : iri),
    });

    const isCollapsed = !isFiltering && collapsed.has(iri);
    if (!isCollapsed && visibleKids.length > 0) {
      const nextPath = new Set(path);
      nextPath.add(iri);
      for (const kid of visibleKids) {
        visit(kid, depth + 1, nextPath, iri);
      }
    }
  };

  for (const r of roots) {
    visit(r, 0, new Set(), null);
  }

  // Fallback for pure cycles with zero roots
  if (rows.length === 0 && classEntities.length > 0 && !isFiltering) {
    const sortedAll = classEntities.map((c) => c.iri).sort(sortByLabel);
    for (const iri of sortedAll) {
      const ent = classMap.get(iri)!;
      const bfoCat = getBfoCategory(iri, false, 'Class', ontology);
      rows.push({
        key: `cycle::${iri}`,
        iri,
        depth: 0,
        hasChildren: false,
        label: displayLabel(ontology, ent),
        curie: formatCurie(ontology, iri).curie,
        entityType: 'Class',
        childCount: 0,
        isDefined: definedIris.has(iri),
        hasDefinition: definedDefIris.has(iri),
        sigilKind: resolveBfoSigilKind(bfoCat !== 'Other' ? bfoCat : iri),
      });
    }
  }

  return { rows, expandableIris, totalVisibleClasses: classEntities.length };
}

export const EntityHierarchyPane: React.FC<EntityHierarchyPaneProps> = ({
  ontology,
  selectedEntityIri,
  onSelectEntity,
  width,
  onCloseMobile,
  onMissingDefFilterChange,
}) => {
  const [activeTab, setActiveTab] = useState<HierarchyTab>('classes');
  const [filterText, setFilterText] = useState('');
  const [domainOnly, setDomainOnly] = useState(false);
  const [missingDefOnly, setMissingDefOnly] = useState(false);
  const [collapsedIris, setCollapsedIris] = useState<Set<string>>(() => new Set());
  const [collapsedPropIris, setCollapsedPropIris] = useState<Set<string>>(() => new Set());

  const filterLower = filterText.trim().toLowerCase();

  const definedDefIris = useMemo(() => getClassesWithDefinition(ontology), [ontology]);

  const missingDefIris = useMemo(() => {
    const iris = new Set<string>();
    for (const c of ontology.getEntities('Class')) {
      if (c.iri === OWL_THING_IRI) continue;
      if (domainOnly && isUpperScaffoldingIri(c.iri)) continue;
      if (!definedDefIris.has(c.iri)) iris.add(c.iri);
    }
    return iris;
  }, [ontology, domainOnly, definedDefIris]);

  const missingDefCount = missingDefIris.size;

  useEffect(() => {
    onMissingDefFilterChange?.(missingDefOnly, missingDefIris);
  }, [missingDefOnly, missingDefIris, onMissingDefFilterChange]);

  const {
    rows: classRows,
    expandableIris: classExpandableIris,
    totalVisibleClasses,
  } = useMemo(
    () => buildClassTree(ontology, filterLower, collapsedIris, domainOnly, missingDefOnly, definedDefIris),
    [ontology, filterLower, collapsedIris, domainOnly, missingDefOnly, definedDefIris]
  );

  const objPropTree = useMemo(
    () => buildPropertyHierarchyRows(ontology, 'ObjectProperty', filterLower, domainOnly, collapsedPropIris),
    [ontology, filterLower, domainOnly, collapsedPropIris]
  );

  const dataPropTree = useMemo(
    () => buildPropertyHierarchyRows(ontology, 'DataProperty', filterLower, domainOnly, collapsedPropIris),
    [ontology, filterLower, domainOnly, collapsedPropIris]
  );

  const propertyCount = objPropTree.totalCount + dataPropTree.totalCount;
  const propExpandableIris = useMemo(
    () => [...objPropTree.expandableIris, ...dataPropTree.expandableIris],
    [objPropTree.expandableIris, dataPropTree.expandableIris]
  );

  const individuals = useMemo(() => {
    const classTypesByInd = new Map<string, string>();
    for (const ax of ontology.getAxioms('ClassAssertion')) {
      if (ax.type !== 'ClassAssertion') continue;
      if (ax.classExpression.type === 'Class' && !classTypesByInd.has(ax.individual)) {
        const clsEnt = ontology.getEntity(ax.classExpression.iri);
        const typeLabel = clsEnt?.label?.trim() || formatCurie(ontology, ax.classExpression.iri).localName;
        classTypesByInd.set(ax.individual, typeLabel);
      }
    }
    return ontology
      .getEntities('NamedIndividual')
      .map((ent) => ({
        entity: ent,
        label: displayLabel(ontology, ent),
        curie: formatCurie(ontology, ent.iri).curie,
        typeHint: classTypesByInd.get(ent.iri) ?? '',
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [ontology]);

  const filteredIndividuals = useMemo(() => {
    if (!filterLower) return individuals;
    return individuals.filter(
      (item) =>
        item.label.toLowerCase().includes(filterLower) ||
        item.curie.toLowerCase().includes(filterLower) ||
        item.typeHint.toLowerCase().includes(filterLower)
    );
  }, [individuals, filterLower]);

  const activeExpandableIris = activeTab === 'classes' ? classExpandableIris : propExpandableIris;
  const activeCollapsedSet = activeTab === 'classes' ? collapsedIris : collapsedPropIris;
  const allCollapsed =
    activeExpandableIris.length > 0 &&
    activeExpandableIris.every((iri) => activeCollapsedSet.has(iri));

  const toggleCollapseOne = (iri: string) => {
    setCollapsedIris((prev) => {
      const next = new Set(prev);
      if (next.has(iri)) next.delete(iri);
      else next.add(iri);
      return next;
    });
  };

  const toggleCollapsePropOne = (iri: string) => {
    setCollapsedPropIris((prev) => {
      const next = new Set(prev);
      if (next.has(iri)) next.delete(iri);
      else next.add(iri);
      return next;
    });
  };

  const toggleExpandCollapseAll = () => {
    if (activeTab === 'classes') {
      setCollapsedIris(allCollapsed ? new Set() : new Set(classExpandableIris));
    } else if (activeTab === 'properties') {
      setCollapsedPropIris(allCollapsed ? new Set() : new Set(propExpandableIris));
    }
  };

  const handleClassKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const nav = navigateTree(classRows, selectedEntityIri, e.key, collapsedIris);
    if (!nav) return;
    e.preventDefault();
    if (nav.action === 'select') {
      onSelectEntity(nav.iri, 'Class');
    } else if (nav.action === 'collapse') {
      setCollapsedIris((prev) => {
        const next = new Set(prev);
        next.add(nav.iri);
        return next;
      });
    } else if (nav.action === 'expand') {
      setCollapsedIris((prev) => {
        const next = new Set(prev);
        next.delete(nav.iri);
        return next;
      });
    }
  };

  const renderPropertyRow = (row: PropertyHierarchyRow) => {
    const isSelected = selectedEntityIri === row.iri;
    const isCollapsed = !filterLower && collapsedPropIris.has(row.iri);
    return (
      <div
        key={row.key}
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={row.hasChildren ? !isCollapsed : undefined}
        onClick={() => onSelectEntity(row.iri, row.entityType)}
        title={`${row.label} (${row.curie})`}
        className={`wb-tree-row ${isSelected ? 'active' : ''}`}
        style={{ paddingLeft: `${6 + row.depth * 10}px` }}
      >
        {row.hasChildren ? (
          <button
            type="button"
            aria-label={isCollapsed ? `Expand ${row.label}` : `Collapse ${row.label}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapsePropOne(row.iri);
            }}
            className="w-[14px] h-[14px] inline-flex items-center justify-center text-muted hover:text-primary shrink-0"
          >
            {isCollapsed ? (
              <ChevronRight size={12} strokeWidth={1.5} />
            ) : (
              <ChevronDown size={12} strokeWidth={1.5} />
            )}
          </button>
        ) : (
          <span className="w-[14px] shrink-0" />
        )}

        <PriorySigil kind={row.entityType === 'ObjectProperty' ? 'proc' : 'qual'} />

        <span
          className={`text-[12px] truncate flex-1 min-w-0 ${isSelected ? 'font-medium' : ''}`}
        >
          {row.label}
        </span>

        {row.characteristics.length > 0 && (
          <span className="inline-flex items-center gap-0.5 shrink-0 pl-1">
            {row.characteristics.map((badge) => (
              <span
                key={badge.code}
                title={badge.label}
                className="text-[9.5px] leading-[13px] px-1 border border-subtle bg-surface-2 text-muted rounded-[2px] tabular-nums"
              >
                {badge.code}
              </span>
            ))}
          </span>
        )}

        {row.childCount > 0 && (
          <span className="text-[10.5px] tabular-nums text-muted shrink-0 pl-1">
            {row.childCount}
          </span>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="Entity hierarchy"
      style={{ width }}
      className="h-full shrink-0 flex flex-col bg-surface-1 border-r border-strong overflow-hidden"
    >
      {/* Tabs */}
      <div className="flex items-stretch h-[29px] shrink-0 bg-surface-2 border-b border-strong">
        <div
          role="tablist"
          aria-label="Entity categories"
          className="flex items-stretch flex-1 min-w-0"
        >
          {(
            [
              { id: 'classes', label: 'Classes', count: totalVisibleClasses },
              { id: 'properties', label: 'Properties', count: propertyCount },
              { id: 'individuals', label: 'Individuals', count: individuals.length },
            ] as const
          ).map((tab, idx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-auto min-w-0 px-1.5 flex items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                  idx > 0 ? 'border-l border-l-subtle' : ''
                } ${
                  active
                    ? 'bg-surface-1 text-primary border-b-accent font-semibold'
                    : 'bg-surface-2 text-secondary border-b-transparent hover:bg-surface-3 hover:text-primary'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[10px] tabular-nums text-muted shrink-0">{tab.count}</span>
              </button>
            );
          })}
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close hierarchy pane"
            title="Close hierarchy pane"
            className="btn btn-ghost w-[24px] h-[24px] min-h-[24px] self-center mr-0.5 p-0 shrink-0 text-secondary hover:text-primary"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Filter input + expand/collapse toggle */}
      <div className="flex items-center gap-1 p-1.5 bg-surface-1 border-b border-subtle shrink-0">
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter…"
            aria-label="Filter entities"
            className="w-full h-[24px] min-h-[24px] pl-2 pr-6 text-[11.5px] bg-surface-2 text-primary placeholder:text-muted border border-subtle rounded-[2px]"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Clear filter"
              className="absolute right-1 top-1/2 -translate-y-1/2 text-muted hover:text-primary p-0.5"
            >
              <X size={12} strokeWidth={1.5} />
            </button>
          )}
        </div>
        {(activeTab === 'classes' || activeTab === 'properties') && (
          <button
            type="button"
            onClick={toggleExpandCollapseAll}
            disabled={activeExpandableIris.length === 0}
            title={
              activeTab === 'classes'
                ? allCollapsed
                  ? 'Expand all classes'
                  : 'Collapse all classes'
                : allCollapsed
                  ? 'Expand all properties'
                  : 'Collapse all properties'
            }
            aria-label={
              activeTab === 'classes'
                ? allCollapsed
                  ? 'Expand all classes'
                  : 'Collapse all classes'
                : allCollapsed
                  ? 'Expand all properties'
                  : 'Collapse all properties'
            }
            className="btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 shrink-0"
          >
            {allCollapsed ? (
              <ChevronsUpDown size={13} strokeWidth={1.5} />
            ) : (
              <ChevronsDownUp size={13} strokeWidth={1.5} />
            )}
          </button>
        )}
      </div>

      {/* Slim flat filter sub-row */}
      {(activeTab === 'classes' || activeTab === 'properties') && (
        <div className="h-[24px] px-1.5 flex items-center gap-1 bg-surface-1 border-b border-subtle shrink-0">
          <button
            type="button"
            data-testid="filter-domain-only"
            aria-pressed={domainOnly}
            onClick={() => setDomainOnly((prev) => !prev)}
            title="Hide upper BFO / IAO / OWL scaffolding"
            className={`inline-flex items-center gap-1 h-[18px] px-1.5 text-[10.5px] font-medium border rounded-[2px] whitespace-nowrap cursor-pointer transition-colors ${
              domainOnly
                ? 'bg-accent text-accent-text border-accent'
                : 'bg-surface-2 text-secondary border-subtle hover:border-strong hover:text-primary'
            }`}
          >
            <span>Domain</span>
          </button>
          {activeTab === 'classes' && (
            <button
              type="button"
              data-testid="filter-missing-def"
              aria-pressed={missingDefOnly}
              onClick={() => setMissingDefOnly((prev) => !prev)}
              title="Show only classes missing skos:definition or obo:IAO_0000115"
              className={`inline-flex items-center gap-1.5 h-[18px] px-1.5 text-[10.5px] font-medium border rounded-[2px] whitespace-nowrap cursor-pointer transition-colors ${
                missingDefOnly
                  ? 'bg-accent text-accent-text border-accent'
                  : 'bg-surface-2 text-secondary border-subtle hover:border-strong hover:text-primary'
              }`}
            >
              <span>No def</span>
              <span
                className={`tabular-nums text-[10px] ${
                  missingDefOnly ? 'text-accent-text/90' : 'text-muted'
                }`}
              >
                {missingDefCount}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Scrollable tree / list body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-0.5"
        role="tree"
        tabIndex={activeTab === 'classes' ? 0 : undefined}
        onKeyDown={activeTab === 'classes' ? handleClassKeyDown : undefined}
      >
        {activeTab === 'classes' && (
          <>
            {classRows.length === 0 ? (
              <div className="px-3 py-4 text-[11.5px] text-muted">
                {missingDefOnly && missingDefCount === 0 && !filterLower
                  ? 'All visible classes have definitions'
                  : 'No matching classes'}
              </div>
            ) : (
              classRows.map((row) => {
                const isSelected = selectedEntityIri === row.iri;
                const isCollapsed = !filterLower && !missingDefOnly && collapsedIris.has(row.iri);
                return (
                  <div
                    key={row.key}
                    role="treeitem"
                    aria-selected={isSelected}
                    aria-expanded={row.hasChildren ? !isCollapsed : undefined}
                    onClick={() => onSelectEntity(row.iri, 'Class')}
                    title={`${row.label} (${row.curie})${!row.hasDefinition ? ' · No definition' : ''}`}
                    className={`wb-tree-row ${isSelected ? 'active' : ''}`}
                    style={{ paddingLeft: `${6 + row.depth * 10}px` }}
                  >
                    {row.hasChildren ? (
                      <button
                        type="button"
                        aria-label={isCollapsed ? `Expand ${row.label}` : `Collapse ${row.label}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCollapseOne(row.iri);
                        }}
                        className="w-[14px] h-[14px] inline-flex items-center justify-center text-muted hover:text-primary shrink-0"
                      >
                        {isCollapsed ? (
                          <ChevronRight size={12} strokeWidth={1.5} />
                        ) : (
                          <ChevronDown size={12} strokeWidth={1.5} />
                        )}
                      </button>
                    ) : (
                      <span className="w-[14px] shrink-0" />
                    )}

                    <PriorySigil kind={row.sigilKind} />

                    <span
                      className={`text-[12px] truncate flex-1 min-w-0 ${
                        row.isContextAncestor
                          ? 'text-muted'
                          : row.isSecondaryPlacement
                            ? 'text-secondary italic'
                            : 'text-primary'
                      } ${isSelected ? 'font-medium' : ''}`}
                    >
                      {row.label}
                    </span>

                    {row.isDefined && (
                      <span
                        className="text-[11px] text-accent shrink-0"
                        title="Defined class (EquivalentClasses)"
                      >
                        ≡
                      </span>
                    )}

                    {row.childCount > 0 && (
                      <span className="text-[10.5px] tabular-nums text-muted shrink-0 pl-1">
                        {row.childCount}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === 'properties' && (
          <div>
            <div className="wb-sec-hdr">
              <span>Object Properties</span>
              <span className="tabular-nums text-muted font-normal">{objPropTree.totalCount}</span>
            </div>
            {objPropTree.rows.length === 0 ? (
              <div className="px-3 py-2 text-[11.5px] text-muted">None</div>
            ) : (
              objPropTree.rows.map(renderPropertyRow)
            )}

            <div className="wb-sec-hdr mt-1">
              <span>Data Properties</span>
              <span className="tabular-nums text-muted font-normal">{dataPropTree.totalCount}</span>
            </div>
            {dataPropTree.rows.length === 0 ? (
              <div className="px-3 py-2 text-[11.5px] text-muted">None</div>
            ) : (
              dataPropTree.rows.map(renderPropertyRow)
            )}
          </div>
        )}

        {activeTab === 'individuals' && (
          <>
            {filteredIndividuals.length === 0 ? (
              <div className="px-3 py-4 text-[11.5px] text-muted">No matching individuals</div>
            ) : (
              filteredIndividuals.map((item) => {
                const isSelected = selectedEntityIri === item.entity.iri;
                return (
                  <div
                    key={item.entity.iri}
                    role="treeitem"
                    aria-selected={isSelected}
                    onClick={() => onSelectEntity(item.entity.iri, 'NamedIndividual')}
                    title={`${item.label} (${item.curie})`}
                    className={`wb-tree-row ${isSelected ? 'active' : ''}`}
                  >
                    <PriorySigil kind="ind" />
                    <span className={`text-[12px] truncate flex-1 min-w-0 ${isSelected ? 'font-medium' : ''}`}>
                      {item.label}
                    </span>
                    {item.typeHint && (
                      <span className="text-[10.5px] text-muted truncate max-w-[92px] shrink-0">
                        {item.typeHint}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}
      </div>
    </aside>
  );
};
