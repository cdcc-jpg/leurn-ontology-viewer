import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  Link2,
  X,
} from 'lucide-react';
import type { EntityType, Literal, Ontology } from '@leurn/core';
import {
  EpistemicGutter,
  PriorySigil,
  buildEntityInspectorModel,
  buildOntologyOverviewModel,
  formatCurie,
  getBfoCategory,
  resolveBfoSigilKind,
  type ManchesterToken,
} from '@leurn/viewer-canvas';
import type { SampleOntologyDescriptor } from '../samples/index.js';

const RDFS_LABEL_IRI = 'http://www.w3.org/2000/01/rdf-schema#label';

export interface EntityInspectorProps {
  ontology: Ontology;
  selectedEntityIri: string | null;
  onSelectEntity: (iri: string | null, type?: EntityType) => void;
  onGoBack?: () => void;
  canGoBack?: boolean;
  width: number | string;
  activeFileName: string;
  activeSample?: SampleOntologyDescriptor | null;
  definedLensClassIri?: string | null;
  onToggleDefinedLens?: (classIri: string) => void;
  onCopyDeepLink?: () => void;
  onCloseMobile?: () => void;
}

const AXIOM_KIND_LABELS: Record<string, string> = {
  EquivalentClasses: '≡ Equiv',
  SubClassOf: '⊑ SubClass',
  Domain: 'Domain',
  Range: 'Range',
  PropertyChain: 'Chain',
};

interface ManchesterTokensProps {
  tokens: ManchesterToken[];
  currentIri: string;
  onSelectEntity: (iri: string | null, type?: EntityType) => void;
}

const ManchesterTokens: React.FC<ManchesterTokensProps> = ({
  tokens,
  currentIri,
  onSelectEntity,
}) => (
  <>
    {tokens.map((tok, idx) => {
      if (tok.kind === 'entity') {
        if (tok.iri && tok.iri !== currentIri) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectEntity(tok.iri!, tok.entityType)}
              title={`${tok.label ?? tok.text} (${tok.iri})`}
              className="text-accent hover:underline cursor-pointer p-0 border-0 bg-transparent inline"
              style={{ font: 'inherit' }}
            >
              {tok.text}
            </button>
          );
        }
        return (
          <span key={idx} className="font-semibold text-primary">
            {tok.text}
          </span>
        );
      }
      if (tok.kind === 'keyword') {
        return (
          <span key={idx} className="text-muted">
            {tok.text}
          </span>
        );
      }
      return (
        <span key={idx} className="text-primary">
          {tok.text}
        </span>
      );
    })}
  </>
);

function literalToText(val: string | Literal): string {
  return typeof val === 'string' ? val : val.value;
}

function entityLabel(ontology: Ontology, iri: string): string {
  const ent = ontology.getEntity(iri);
  return ent?.label?.trim() || formatCurie(ontology, iri).curie;
}

function entitySigilKind(ontology: Ontology, iri: string, fallbackType?: EntityType) {
  const ent = ontology.getEntity(iri);
  const type = ent?.type ?? fallbackType;
  if (type === 'NamedIndividual') return 'ind' as const;
  if (type === 'ObjectProperty') return 'proc' as const;
  if (type === 'DataProperty') return 'qual' as const;
  const cat = getBfoCategory(iri, false, type, ontology);
  return resolveBfoSigilKind(cat !== 'Other' ? cat : iri);
}

export const EntityInspector: React.FC<EntityInspectorProps> = ({
  ontology,
  selectedEntityIri,
  onSelectEntity,
  onGoBack,
  canGoBack = false,
  width,
  activeFileName,
  activeSample = null,
  definedLensClassIri = null,
  onToggleDefinedLens,
  onCopyDeepLink,
  onCloseMobile,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [manchesterOpen, setManchesterOpen] = useState(false);
  const [idMode, setIdMode] = useState<'label' | 'curie'>('label');
  const [frameSyntax, setFrameSyntax] = useState<'manchester' | 'turtle'>('manchester');

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1400);
    }
  };

  const overview = useMemo(() => buildOntologyOverviewModel(ontology), [ontology]);

  const details = useMemo(() => {
    if (!selectedEntityIri) return null;
    return buildEntityInspectorModel(ontology, selectedEntityIri);
  }, [ontology, selectedEntityIri]);

  const renderEntityRef = (
    sigilKind: ReturnType<typeof entitySigilKind>,
    label: string,
    curie: string
  ) => (
    <span className="flex items-center gap-1.5 min-w-0">
      <PriorySigil kind={sigilKind} />
      {idMode === 'curie' ? (
        <code className="flex-1 min-w-0 truncate text-[11px] text-accent">{curie}</code>
      ) : (
        <span className="flex-1 min-w-0 truncate text-[12px] text-primary">{label}</span>
      )}
    </span>
  );

  // Empty selection: flat two-column Ontology Overview
  if (!selectedEntityIri || !details) {
    const ontologyTitle = ontology
      .getAnnotations()
      .find((a) => a.property === RDFS_LABEL_IRI)?.value;
    const titleText = ontologyTitle ? literalToText(ontologyTitle) : activeSample?.title ?? activeFileName;

    return (
      <aside
        aria-label="Ontology inspector"
        style={{ width }}
        className="h-full shrink-0 flex flex-col bg-surface-1 border-l border-strong overflow-hidden"
      >
        <div className="h-[29px] px-2.5 flex items-center justify-between gap-1 bg-surface-2 border-b border-strong shrink-0">
          <span className="text-[11px] font-semibold text-primary truncate">Ontology Overview</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10.5px] tabular-nums text-muted">Read-only</span>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close inspector pane"
                title="Close inspector pane"
                className="btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 shrink-0 text-secondary hover:text-primary"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          <div className="px-2.5 py-2.5 border-b border-subtle bg-surface-1">
            <div className="text-[13px] font-semibold text-primary leading-snug">{titleText}</div>
            {activeSample?.subtitle && (
              <p className="text-[11.5px] text-secondary mt-1 mb-0 leading-relaxed">
                {activeSample.subtitle}
              </p>
            )}
          </div>

          <div className="wb-sec-hdr border-t-0">
            <span>Metadata</span>
          </div>
          <div>
            <div className="wb-prop-row">
              <span className="text-[11px] text-muted">Ontology IRI</span>
              <div className="flex items-center justify-between gap-1 min-w-0">
                <code className="text-[11px] text-primary truncate block" title={overview.iri}>
                  {overview.iri}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy('ov-iri', overview.iri)}
                  title="Copy ontology IRI"
                  aria-label="Copy ontology IRI"
                  className="text-muted hover:text-primary p-0.5 shrink-0"
                >
                  {copiedKey === 'ov-iri' ? (
                    <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                  ) : (
                    <Copy size={12} strokeWidth={1.5} />
                  )}
                </button>
              </div>
            </div>

            {overview.versionIri && (
              <div className="wb-prop-row">
                <span className="text-[11px] text-muted">Version IRI</span>
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <code className="text-[11px] text-secondary truncate block" title={overview.versionIri}>
                    {overview.versionIri}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy('ov-ver', overview.versionIri!)}
                    title="Copy version IRI"
                    aria-label="Copy version IRI"
                    className="text-muted hover:text-primary p-0.5 shrink-0"
                  >
                    {copiedKey === 'ov-ver' ? (
                      <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                    ) : (
                      <Copy size={12} strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="wb-prop-row">
              <span className="text-[11px] text-muted">Source</span>
              <code className="text-[11px] text-primary truncate block" title={activeFileName}>
                {activeFileName}
              </code>
            </div>

            {activeSample?.articleUrl && (
              <div className="wb-prop-row">
                <span className="text-[11px] text-muted">Case Study</span>
                <a
                  href={activeSample.articleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[11.5px] text-accent hover:text-accent-hover truncate"
                >
                  <span>{activeSample.articleLabel ?? 'Read article'}</span>
                  <ArrowUpRight size={12} strokeWidth={1.5} />
                </a>
              </div>
            )}

            {activeSample?.repoUrl && (
              <div className="wb-prop-row">
                <span className="text-[11px] text-muted">Source Repo</span>
                <a
                  href={activeSample.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[11.5px] text-accent hover:text-accent-hover truncate"
                >
                  <span>GitHub repository</span>
                  <ArrowUpRight size={12} strokeWidth={1.5} />
                </a>
              </div>
            )}

            <div className="wb-prop-row">
              <span className="text-[11px] text-muted">DL Expressivity</span>
              <code className="text-[11px] text-accent font-medium">{overview.metrics.expressivity}</code>
            </div>

            <div className="wb-prop-row">
              <span className="text-[11px] text-muted">Definition Coverage</span>
              <span className="text-[11.5px] tabular-nums text-primary">
                {overview.definitionCoverage.definedClasses} / {overview.definitionCoverage.totalClasses} classes ({overview.definitionCoverage.percent}%)
              </span>
            </div>
          </div>

          <div className="wb-sec-hdr mt-1">
            <span>Metrics</span>
            <span className="tabular-nums text-muted font-normal">Counts</span>
          </div>
          <div>
            {[
              ['Classes', overview.metrics.classes],
              ['Object Properties', overview.metrics.objectProperties],
              ['Data Properties', overview.metrics.dataProperties],
              ['Annotation Props', overview.metrics.annotationProperties],
              ['Named Individuals', overview.metrics.namedIndividuals],
              ['Total Axioms', overview.metrics.totalAxioms],
            ].map(([label, count]) => (
              <div key={String(label)} className="wb-prop-row">
                <span className="text-[11px] text-muted">{label}</span>
                <span className="text-[12px] tabular-nums text-primary font-medium text-right">
                  {count}
                </span>
              </div>
            ))}
          </div>

          {overview.prefixes.length > 0 && (
            <div>
              <div className="wb-sec-hdr mt-1">
                <span>Prefixes</span>
                <span className="tabular-nums text-muted font-normal">
                  {overview.prefixes.length}
                </span>
              </div>
              {overview.prefixes.map(([prefix, nsIri]) => (
                <div key={prefix || '__default__'} className="wb-prop-row">
                  <code className="text-[11px] text-accent truncate" title={prefix || '(default)'}>
                    {prefix ? `${prefix}:` : ':'}
                  </code>
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <code className="text-[10.5px] text-secondary truncate block" title={nsIri}>
                      {nsIri}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(`pfx-${prefix}`, nsIri)}
                      title={`Copy namespace for ${prefix ? `${prefix}:` : ':'}`}
                      aria-label={`Copy namespace for ${prefix || 'default prefix'}`}
                      className="text-muted hover:text-primary p-0.5 shrink-0"
                    >
                      {copiedKey === `pfx-${prefix}` ? (
                        <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                      ) : (
                        <Copy size={12} strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {overview.imports.length > 0 && (
            <div>
              <div className="wb-sec-hdr mt-1">
                <span>Imports</span>
                <span className="tabular-nums text-muted font-normal">
                  {overview.imports.length}
                </span>
              </div>
              {overview.imports.map((impIri) => (
                <div key={impIri} className="wb-prop-row">
                  <span className="text-[11px] text-muted">owl:imports</span>
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <code className="text-[10.5px] text-primary truncate block" title={impIri}>
                      {impIri}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(`imp-${impIri}`, impIri)}
                      title="Copy import IRI"
                      aria-label="Copy import IRI"
                      className="text-muted hover:text-primary p-0.5 shrink-0"
                    >
                      {copiedKey === `imp-${impIri}` ? (
                        <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                      ) : (
                        <Copy size={12} strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>
              ))}
              <div className="text-[10.5px] text-muted px-2 py-1 border-b border-subtle">
                External imports are not fetched in local-only mode.
              </div>
            </div>
          )}

          {overview.annotationProperties.length > 0 && (
            <div>
              <div className="wb-sec-hdr mt-1">
                <span>Annotation Properties</span>
                <span className="tabular-nums text-muted font-normal">
                  {overview.annotationProperties.length}
                </span>
              </div>
              {overview.annotationProperties.map((ap) => (
                <div
                  key={ap.iri}
                  className="wb-prop-row"
                  title={`${ap.label} (${ap.curie}) — ${ap.iri}`}
                >
                  <span className="text-[11px] text-primary truncate">{ap.label}</span>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <code className="text-[10.5px] text-muted truncate">{ap.curie}</code>
                    <span className="text-[11.5px] tabular-nums text-primary shrink-0">
                      {ap.usageCount}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {overview.generalClassAxioms.length > 0 && (
            <div>
              <div className="wb-sec-hdr mt-1">
                <span>General Class Axioms</span>
                <span className="tabular-nums text-muted font-normal">
                  {overview.generalClassAxioms.length}
                </span>
              </div>
              {overview.generalClassAxioms.map((gci, idx) => (
                <div key={`gci-${idx}`} className="wb-prop-row">
                  <span className="text-[11px] text-muted">⊑ GCI</span>
                  <code className="text-[10.5px] leading-snug break-words text-primary min-w-0">
                    {gci.subTokens.length > 0 ? (
                      <ManchesterTokens
                        tokens={gci.subTokens}
                        currentIri=""
                        onSelectEntity={onSelectEntity}
                      />
                    ) : (
                      gci.subClassText
                    )}{' '}
                    <span className="text-muted">SubClassOf</span>{' '}
                    {gci.superTokens.length > 0 ? (
                      <ManchesterTokens
                        tokens={gci.superTokens}
                        currentIri=""
                        onSelectEntity={onSelectEntity}
                      />
                    ) : (
                      gci.superClassText
                    )}
                  </code>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  const isLensActive = definedLensClassIri === selectedEntityIri;
  const activeFrameText =
    frameSyntax === 'turtle' ? details.turtleFrame : details.manchesterFrame;
  const hasRelations =
    details.outgoingRestrictions.length > 0 ||
    details.classDomainOf.length > 0 ||
    details.classRangeOf.length > 0 ||
    details.classInstances.length > 0 ||
    details.propDomains.length > 0 ||
    details.propRanges.length > 0 ||
    details.propCharacteristics.length > 0 ||
    details.propInverses.length > 0 ||
    details.propSuperIris.length > 0 ||
    details.propSubIris.length > 0 ||
    details.individualTypes.length > 0 ||
    details.outgoingAssertions.length > 0 ||
    details.incomingAssertions.length > 0 ||
    details.dataAssertions.length > 0;

  return (
    <aside
      aria-label="Entity inspector"
      style={{ width }}
      className="h-full shrink-0 flex flex-col bg-surface-1 border-l border-strong overflow-hidden"
    >
      {/* Inspector Top Header */}
      <div className="h-[29px] px-2 flex items-center justify-between gap-2 bg-surface-2 border-b border-strong shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {canGoBack && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              title="Back to previous entity"
              aria-label="Back to previous entity"
              className="btn btn-ghost w-[22px] h-[22px] min-h-[22px] p-0 shrink-0"
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
            </button>
          )}
          <span className="text-[11px] font-semibold text-secondary truncate">
            {details.entityType === 'NamedIndividual'
              ? 'Individual'
              : details.entityType === 'ObjectProperty'
                ? 'Object Property'
                : details.entityType === 'DataProperty'
                  ? 'Data Property'
                  : 'Class'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <div
            role="group"
            aria-label="Identifier display mode"
            data-testid="inspector-id-mode"
            className="inline-flex items-center h-[20px] border border-subtle bg-surface-1 rounded-[2px] overflow-hidden shrink-0"
          >
            <button
              type="button"
              onClick={() => setIdMode('label')}
              aria-pressed={idMode === 'label'}
              className={`h-full px-1.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                idMode === 'label'
                  ? 'bg-accent text-accent-text'
                  : 'bg-surface-1 text-secondary hover:bg-surface-2 hover:text-primary'
              }`}
              title="Show human-readable labels"
            >
              Label
            </button>
            <button
              type="button"
              onClick={() => setIdMode('curie')}
              aria-pressed={idMode === 'curie'}
              className={`h-full px-1.5 text-[10px] font-medium whitespace-nowrap border-l border-subtle transition-colors ${
                idMode === 'curie'
                  ? 'bg-accent text-accent-text'
                  : 'bg-surface-1 text-secondary hover:bg-surface-2 hover:text-primary'
              }`}
              title="Show prefixed CURIE identifiers"
            >
              CURIE
            </button>
          </div>
          {onCopyDeepLink && (
            <button
              type="button"
              onClick={() => {
                onCopyDeepLink();
                setCopiedKey('deeplink');
                if (typeof window !== 'undefined') {
                  window.setTimeout(() => {
                    setCopiedKey((prev) => (prev === 'deeplink' ? null : prev));
                  }, 1400);
                }
              }}
              title={copiedKey === 'deeplink' ? 'Link copied' : 'Copy shareable link to this entity'}
              aria-label={copiedKey === 'deeplink' ? 'Link copied' : 'Copy shareable link'}
              className="btn btn-ghost w-[22px] h-[22px] min-h-[22px] p-0 shrink-0 text-muted hover:text-primary"
            >
              {copiedKey === 'deeplink' ? (
                <Check size={12} strokeWidth={1.5} className="text-status-clear" />
              ) : (
                <Link2 size={12} strokeWidth={1.5} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectEntity(null)}
            className="text-[10.5px] text-muted hover:text-primary px-1 shrink-0"
            title="Clear selection and view ontology overview"
          >
            Overview
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close inspector pane"
              title="Close inspector pane"
              className="btn btn-ghost w-[24px] h-[24px] min-h-[24px] p-0 shrink-0 text-secondary hover:text-primary"
            >
              <X size={13} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable flat vertical sections */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Active entity heading */}
        <div className="px-2.5 py-2 border-b border-subtle bg-surface-1">
          <div className="flex items-center gap-2 min-w-0">
            <PriorySigil kind={details.sigilKind} />
            <h2
              className="text-[13.5px] font-semibold text-primary truncate m-0 flex-1 min-w-0"
              title={details.label}
            >
              {details.label}
            </h2>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted pl-[20px]">
            <span>{details.bfoCategory !== 'Other' ? details.bfoCategory : details.entityType}</span>
          </div>
        </div>

        {/* Identity & Semantics */}
        <div>
          <div className="wb-prop-row">
            <span className="text-[11px] text-muted" title="Compact prefixed identifier (short form of the full web URI)">
              CURIE
            </span>
            <div className="flex items-center justify-between gap-1 min-w-0">
              <code className="text-[11px] text-accent truncate" title={details.curieInfo.curie}>
                {details.curieInfo.curie}
              </code>
              <button
                type="button"
                onClick={() => handleCopy('curie', details.curieInfo.curie)}
                title="Copy CURIE"
                aria-label="Copy CURIE"
                className="text-muted hover:text-primary p-0.5 shrink-0"
              >
                {copiedKey === 'curie' ? (
                  <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                ) : (
                  <Copy size={12} strokeWidth={1.5} />
                )}
              </button>
            </div>
          </div>

          <div className="wb-prop-row">
            <span className="text-[11px] text-muted">IRI</span>
            <div className="flex items-center justify-between gap-1 min-w-0">
              <code className="text-[11px] text-secondary truncate" title={selectedEntityIri}>
                {selectedEntityIri}
              </code>
              <button
                type="button"
                onClick={() => handleCopy('iri', selectedEntityIri)}
                title="Copy full IRI"
                aria-label="Copy full IRI"
                className="text-muted hover:text-primary p-0.5 shrink-0"
              >
                {copiedKey === 'iri' ? (
                  <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                ) : (
                  <Copy size={12} strokeWidth={1.5} />
                )}
              </button>
            </div>
          </div>

          {details.stratum && (
            <div className="wb-prop-row">
              <span className="text-[11px] text-muted" title="Ontological reality layer in BFO 2020 (material, role, process, or information)">
                BFO Stratum
              </span>
              <span className="text-[11.5px] text-primary truncate" title={details.stratum.shortTag}>
                {details.stratum.title}
              </span>
            </div>
          )}

          {details.definitions.map((def, idx) => (
            <div key={`def-${idx}`} className="wb-prop-row">
              <span className="text-[11px] text-muted">Definition</span>
              <span className="text-[12px] text-primary leading-snug">{def}</span>
            </div>
          ))}

          {details.scopeNotes.map((note, idx) => (
            <div key={`scope-${idx}`} className="wb-prop-row">
              <span className="text-[11px] text-muted">Scope Note</span>
              <span className="text-[11.5px] text-secondary leading-snug">{note}</span>
            </div>
          ))}
        </div>

        {/* Equivalent Classes (≡) */}
        {details.equivalentExpressions.length > 0 && (
          <div>
            <div className="wb-sec-hdr">
              <span title="Necessary and sufficient logical conditions defining this class">
                Equivalent Classes (≡)
              </span>
              <div className="flex items-center gap-1.5">
                {onToggleDefinedLens && (
                  <button
                    type="button"
                    onClick={() => onToggleDefinedLens(selectedEntityIri)}
                    aria-pressed={isLensActive}
                    className={`inline-flex items-center gap-1 px-1.5 h-[18px] text-[10.5px] font-medium border rounded-[2px] ${
                      isLensActive
                        ? 'bg-accent text-accent-text border-accent'
                        : 'bg-surface-1 text-secondary border-subtle hover:border-strong hover:text-primary'
                    }`}
                    title="Highlight matching entities for this defined class on the canvas"
                  >
                    <Layers size={11} strokeWidth={1.5} />
                    <span>{isLensActive ? 'Lens On' : 'Funnel Lens'}</span>
                  </button>
                )}
                <span className="tabular-nums text-muted font-normal">
                  {details.equivalentExpressions.length}
                </span>
              </div>
            </div>
            {details.equivalentExpressions.map((expr, i) => (
              <div key={i} className="wb-epistemic-row">
                <EpistemicGutter kind="entailed" title="Asserted EquivalentClasses axiom (⊢)" />
                <div className="flex items-start justify-between gap-1 min-w-0">
                  <code className="text-[11px] text-primary leading-snug break-words min-w-0 flex-1">
                    {expr.tokens.length > 0 ? (
                      <ManchesterTokens
                        tokens={expr.tokens}
                        currentIri={selectedEntityIri}
                        onSelectEntity={onSelectEntity}
                      />
                    ) : (
                      expr.text
                    )}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(`equiv-${i}`, expr.text)}
                    title="Copy equivalent class expression"
                    aria-label="Copy equivalent class expression"
                    className="text-muted hover:text-primary p-0.5 shrink-0"
                  >
                    {copiedKey === `equiv-${i}` ? (
                      <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                    ) : (
                      <Copy size={12} strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Superclasses (⊑) */}
        {details.superClassIris.length > 0 && (
          <div>
            <div className="wb-sec-hdr">
              <span title="Broader parent classes this concept inherits from">
                Superclasses (⊑)
              </span>
              <span className="tabular-nums text-muted font-normal">
                {details.superClassIris.length}
              </span>
            </div>
            {details.superClassIris.map((supIri) => {
              const label = entityLabel(ontology, supIri);
              const curie = formatCurie(ontology, supIri).curie;
              return (
                <button
                  key={supIri}
                  type="button"
                  onClick={() => onSelectEntity(supIri, 'Class')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${supIri}`}
                >
                  <span className="text-[11px] text-muted">subClassOf</span>
                  {renderEntityRef(entitySigilKind(ontology, supIri, 'Class'), label, curie)}
                </button>
              );
            })}
          </div>
        )}

        {/* Subclasses */}
        {(details.assertedSubClasses.length > 0 || details.definedSubClasses.length > 0) && (
          <div>
            <div className="wb-sec-hdr">
              <span>Subclasses</span>
              <span className="tabular-nums text-muted font-normal">
                {details.assertedSubClasses.length + details.definedSubClasses.length}
              </span>
            </div>
            {details.assertedSubClasses.map((subIri) => {
              const label = entityLabel(ontology, subIri);
              const curie = formatCurie(ontology, subIri).curie;
              return (
                <button
                  key={`sub-${subIri}`}
                  type="button"
                  onClick={() => onSelectEntity(subIri, 'Class')}
                  className="wb-epistemic-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${subIri}`}
                >
                  <EpistemicGutter kind="entailed" title="Asserted SubClassOf (⊢)" />
                  {renderEntityRef(entitySigilKind(ontology, subIri, 'Class'), label, curie)}
                </button>
              );
            })}
            {details.definedSubClasses.map((subIri) => {
              const label = entityLabel(ontology, subIri);
              const curie = formatCurie(ontology, subIri).curie;
              return (
                <button
                  key={`dsub-${subIri}`}
                  type="button"
                  onClick={() => onSelectEntity(subIri, 'Class')}
                  className="wb-epistemic-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${subIri} (via EquivalentClasses genus)`}
                >
                  <EpistemicGutter kind="synthesized" title="Defined-class genus placement (≈)" />
                  {renderEntityRef(entitySigilKind(ontology, subIri, 'Class'), label, curie)}
                </button>
              );
            })}
          </div>
        )}

        {/* Disjoint Classes (⊥) */}
        {details.disjointIris.length > 0 && (
          <div>
            <div className="wb-sec-hdr">
              <span title="Mutually exclusive sibling classes — an instance cannot belong to both">
                Disjoint Classes (⊥)
              </span>
              <span className="tabular-nums text-muted font-normal">
                {details.disjointIris.length}
              </span>
            </div>
            {details.disjointIris.map((dIri) => {
              const label = entityLabel(ontology, dIri);
              const curie = formatCurie(ontology, dIri).curie;
              return (
                <button
                  key={dIri}
                  type="button"
                  onClick={() => onSelectEntity(dIri, 'Class')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${dIri}`}
                >
                  <span className="text-[11px] text-muted">disjointWith</span>
                  {renderEntityRef(entitySigilKind(ontology, dIri, 'Class'), label, curie)}
                </button>
              );
            })}
          </div>
        )}

        {/* Referenced By (Usages) */}
        {details.referencedBy.length > 0 && (
          <div>
            <div className="wb-sec-hdr">
              <span title="Other classes and axioms in this file that mention this entity">
                Referenced By (Usages)
              </span>
              <span className="tabular-nums text-muted font-normal">
                {details.referencedBy.length}
              </span>
            </div>
            {details.referencedBy.map((ref, idx) => {
              const sourceCurie = formatCurie(ontology, ref.sourceIri).curie;
              const kindLabel = AXIOM_KIND_LABELS[ref.axiomKind] ?? ref.axiomKind;
              return (
                <div
                  key={`ref-${ref.sourceIri}-${ref.axiomKind}-${idx}`}
                  className="wb-prop-row"
                >
                  <span className="text-[11px] text-muted truncate" title={ref.axiomKind}>
                    {kindLabel}
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectEntity(ref.sourceIri, ref.sourceType)}
                      className="flex items-center gap-1.5 min-w-0 w-full text-left cursor-pointer p-0 border-0 bg-transparent hover:text-accent"
                      title={`${ref.sourceLabel} (${sourceCurie}) — ${ref.sourceIri}`}
                    >
                      <PriorySigil kind={entitySigilKind(ontology, ref.sourceIri, ref.sourceType)} />
                      {idMode === 'curie' ? (
                        <code className="flex-1 min-w-0 truncate text-[11px] text-accent">
                          {sourceCurie}
                        </code>
                      ) : (
                        <span className="flex-1 min-w-0 truncate text-[12px] text-primary">
                          {ref.sourceLabel}
                        </span>
                      )}
                    </button>
                    <code className="text-[10.5px] leading-snug break-words block mt-0.5 text-primary">
                      {ref.tokens.length > 0 ? (
                        <ManchesterTokens
                          tokens={ref.tokens}
                          currentIri={selectedEntityIri}
                          onSelectEntity={onSelectEntity}
                        />
                      ) : (
                        ref.expression
                      )}
                    </code>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Outgoing & Incoming Relations */}
        {hasRelations && (
          <div>
            <div className="wb-sec-hdr">
              <span>Outgoing &amp; Incoming Relations</span>
              <span className="tabular-nums text-muted font-normal">
                {details.outgoingRestrictions.length +
                  details.classDomainOf.length +
                  details.classRangeOf.length +
                  details.classInstances.length +
                  details.propDomains.length +
                  details.propRanges.length +
                  details.propCharacteristics.length +
                  details.propInverses.length +
                  details.propSuperIris.length +
                  details.propSubIris.length +
                  details.individualTypes.length +
                  details.outgoingAssertions.length +
                  details.incomingAssertions.length +
                  details.dataAssertions.length}
              </span>
            </div>

            {details.outgoingRestrictions.map((r, i) => (
              <div key={`res-${i}`} className="wb-prop-row">
                <span className="text-[11px] text-muted truncate" title={r.predicate}>
                  {r.predicate}
                </span>
                <div className="min-w-0">
                  {r.tokens.length > 0 ? (
                    <code className="text-[11px] text-primary leading-snug break-words block">
                      <ManchesterTokens
                        tokens={r.tokens}
                        currentIri={selectedEntityIri}
                        onSelectEntity={onSelectEntity}
                      />
                    </code>
                  ) : r.targetIri ? (
                    <button
                      type="button"
                      onClick={() => onSelectEntity(r.targetIri!)}
                      className="text-left text-accent hover:text-accent-hover truncate block w-full"
                      title={r.expression}
                    >
                      <code>{r.expression}</code>
                    </button>
                  ) : (
                    <code className="text-[11px] text-primary break-words">{r.expression}</code>
                  )}
                </div>
              </div>
            ))}

            {details.propCharacteristics.length > 0 && (
              <div className="wb-prop-row">
                <span className="text-[11px] text-muted">Characteristics</span>
                <span className="text-[11.5px] text-primary">
                  {details.propCharacteristics.join(', ')}
                </span>
              </div>
            )}

            {details.propDomainEntries.map((d, i) => (
              <div key={`dom-${i}`} className="wb-prop-row">
                <span
                  className="text-[11px] text-muted"
                  title="Subject class(es) this property originates from"
                >
                  domain
                </span>
                <code className="text-[11px] text-primary leading-snug break-words block">
                  {d.tokens.length > 0 ? (
                    <ManchesterTokens
                      tokens={d.tokens}
                      currentIri={selectedEntityIri}
                      onSelectEntity={onSelectEntity}
                    />
                  ) : (
                    d.text
                  )}
                </code>
              </div>
            ))}

            {details.propRangeEntries.map((r, i) => (
              <div key={`rng-${i}`} className="wb-prop-row">
                <span
                  className="text-[11px] text-muted"
                  title="Target class(es) or datatype this property points to"
                >
                  range
                </span>
                <code className="text-[11px] text-primary leading-snug break-words block">
                  {r.tokens.length > 0 ? (
                    <ManchesterTokens
                      tokens={r.tokens}
                      currentIri={selectedEntityIri}
                      onSelectEntity={onSelectEntity}
                    />
                  ) : (
                    r.text
                  )}
                </code>
              </div>
            ))}

            {details.propInverses.map((inv) => {
              const label = entityLabel(ontology, inv);
              const curie = formatCurie(ontology, inv).curie;
              return (
                <button
                  key={`inv-${inv}`}
                  type="button"
                  onClick={() => onSelectEntity(inv, 'ObjectProperty')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${inv}`}
                >
                  <span className="text-[11px] text-muted">inverseOf</span>
                  {renderEntityRef('proc', label, curie)}
                </button>
              );
            })}

            {details.propSuperIris.map((sp) => {
              const label = entityLabel(ontology, sp);
              const curie = formatCurie(ontology, sp).curie;
              return (
                <button
                  key={`sp-${sp}`}
                  type="button"
                  onClick={() => onSelectEntity(sp, details.entityType)}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${sp}`}
                >
                  <span className="text-[11px] text-muted">subPropertyOf</span>
                  {renderEntityRef(details.entityType === 'DataProperty' ? 'qual' : 'proc', label, curie)}
                </button>
              );
            })}

            {details.propSubIris.map((sp) => {
              const label = entityLabel(ontology, sp);
              const curie = formatCurie(ontology, sp).curie;
              return (
                <button
                  key={`subp-${sp}`}
                  type="button"
                  onClick={() => onSelectEntity(sp, details.entityType)}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${sp}`}
                >
                  <span className="text-[11px] text-muted">superPropertyOf</span>
                  {renderEntityRef(details.entityType === 'DataProperty' ? 'qual' : 'proc', label, curie)}
                </button>
              );
            })}

            {details.classDomainOf.map((pIri) => {
              const label = entityLabel(ontology, pIri);
              const curie = formatCurie(ontology, pIri).curie;
              return (
                <button
                  key={`domof-${pIri}`}
                  type="button"
                  onClick={() => onSelectEntity(pIri)}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${pIri}`}
                >
                  <span className="text-[11px] text-muted">domain of</span>
                  {renderEntityRef(entitySigilKind(ontology, pIri), label, curie)}
                </button>
              );
            })}

            {details.classRangeOf.map((pIri) => {
              const label = entityLabel(ontology, pIri);
              const curie = formatCurie(ontology, pIri).curie;
              return (
                <button
                  key={`rngof-${pIri}`}
                  type="button"
                  onClick={() => onSelectEntity(pIri)}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${pIri}`}
                >
                  <span className="text-[11px] text-muted">range of</span>
                  {renderEntityRef(entitySigilKind(ontology, pIri), label, curie)}
                </button>
              );
            })}

            {details.classInstances.map((indIri) => {
              const label = entityLabel(ontology, indIri);
              const curie = formatCurie(ontology, indIri).curie;
              return (
                <button
                  key={`inst-${indIri}`}
                  type="button"
                  onClick={() => onSelectEntity(indIri, 'NamedIndividual')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${indIri}`}
                >
                  <span className="text-[11px] text-muted">instance</span>
                  {renderEntityRef('ind', label, curie)}
                </button>
              );
            })}

            {details.individualTypes.map((clsIri) => {
              const label = entityLabel(ontology, clsIri);
              const curie = formatCurie(ontology, clsIri).curie;
              return (
                <button
                  key={`type-${clsIri}`}
                  type="button"
                  onClick={() => onSelectEntity(clsIri, 'Class')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${label} (${curie}) — ${clsIri}`}
                >
                  <span className="text-[11px] text-muted">rdf:type</span>
                  {renderEntityRef(entitySigilKind(ontology, clsIri, 'Class'), label, curie)}
                </button>
              );
            })}

            {details.outgoingAssertions.map((a, i) => {
              const curie = formatCurie(ontology, a.targetIri).curie;
              return (
                <button
                  key={`out-${i}`}
                  type="button"
                  onClick={() => onSelectEntity(a.targetIri, 'NamedIndividual')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${a.targetLabel} (${curie}) — ${a.targetIri}`}
                >
                  <span className="text-[11px] text-muted truncate" title={a.propLabel}>
                    {a.propLabel}
                  </span>
                  {renderEntityRef('ind', a.targetLabel, curie)}
                </button>
              );
            })}

            {details.incomingAssertions.map((a, i) => {
              const curie = formatCurie(ontology, a.sourceIri).curie;
              return (
                <button
                  key={`in-${i}`}
                  type="button"
                  onClick={() => onSelectEntity(a.sourceIri, 'NamedIndividual')}
                  className="wb-prop-row w-full text-left cursor-pointer"
                  title={`${a.sourceLabel} (${curie}) — ${a.sourceIri}`}
                >
                  <span className="text-[11px] text-muted truncate" title={`inverse ${a.propLabel}`}>
                    ← {a.propLabel}
                  </span>
                  {renderEntityRef('ind', a.sourceLabel, curie)}
                </button>
              );
            })}

            {details.dataAssertions.map((da, i) => (
              <div key={`da-${i}`} className="wb-prop-row">
                <span className="text-[11px] text-muted truncate" title={da.propLabel}>
                  {da.propLabel}
                </span>
                <span
                  className="min-w-0 truncate"
                  title={da.datatype ? `${da.value} (${da.datatype})` : da.value}
                >
                  <code className="text-[11px] text-primary">{da.value}</code>
                  {da.datatype && <span className="text-[10.5px] text-muted ml-1">({da.datatype})</span>}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Remaining Annotations */}
        {details.otherAnnotations.length > 0 && (
          <div>
            <div className="wb-sec-hdr">
              <span>Annotations</span>
              <span className="tabular-nums text-muted font-normal">
                {details.otherAnnotations.length}
              </span>
            </div>
            {details.otherAnnotations.map((ann, idx) => (
              <div key={`ann-${idx}`} className="wb-prop-row">
                <span className="text-[11px] text-muted truncate" title={ann.propIri}>
                  {ann.propLabel}
                </span>
                <span className="text-[11.5px] text-secondary leading-snug break-words">
                  {ann.value}
                  {ann.lang && <span className="text-[10.5px] text-muted ml-1">@{ann.lang}</span>}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Collapsible Entity Frame (Manchester | Turtle) */}
        <div>
          <div className="wb-sec-hdr">
            <button
              type="button"
              data-testid="inspector-frame-toggle"
              data-tour-cursor="inspector-frame-toggle"
              onClick={() => setManchesterOpen((prev) => !prev)}
              aria-expanded={manchesterOpen}
              className="flex items-center gap-1 min-w-0 text-left text-secondary hover:text-primary"
            >
              {manchesterOpen ? (
                <ChevronDown size={12} strokeWidth={1.5} className="shrink-0" />
              ) : (
                <ChevronRight size={12} strokeWidth={1.5} className="shrink-0" />
              )}
              <span className="truncate">
                {frameSyntax === 'turtle' ? 'Turtle Frame' : 'Manchester Frame'}
              </span>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <div
                role="group"
                aria-label="Frame syntax"
                data-testid="frame-syntax-toggle"
                className="inline-flex items-center h-[18px] border border-subtle bg-surface-1 rounded-[2px] overflow-hidden shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setFrameSyntax('manchester')}
                  aria-pressed={frameSyntax === 'manchester'}
                  className={`h-full px-1.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    frameSyntax === 'manchester'
                      ? 'bg-accent text-accent-text'
                      : 'bg-surface-1 text-secondary hover:bg-surface-2 hover:text-primary'
                  }`}
                >
                  Manchester
                </button>
                <button
                  type="button"
                  onClick={() => setFrameSyntax('turtle')}
                  aria-pressed={frameSyntax === 'turtle'}
                  className={`h-full px-1.5 text-[10px] font-medium whitespace-nowrap border-l border-subtle transition-colors ${
                    frameSyntax === 'turtle'
                      ? 'bg-accent text-accent-text'
                      : 'bg-surface-1 text-secondary hover:bg-surface-2 hover:text-primary'
                  }`}
                >
                  Turtle
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('manchester', activeFrameText)}
                title={
                  frameSyntax === 'turtle'
                    ? 'Copy Turtle frame'
                    : 'Copy Manchester Syntax frame'
                }
                aria-label={
                  frameSyntax === 'turtle'
                    ? 'Copy Turtle frame'
                    : 'Copy Manchester Syntax frame'
                }
                className="text-muted hover:text-primary p-0.5 shrink-0"
              >
                {copiedKey === 'manchester' ? (
                  <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                ) : (
                  <Copy size={12} strokeWidth={1.5} />
                )}
              </button>
            </div>
          </div>
          {manchesterOpen && (
            <pre className="p-2 text-[11px] leading-snug whitespace-pre-wrap break-words overflow-x-hidden bg-surface-2 text-primary border-b border-subtle m-0">
              <code>{activeFrameText}</code>
            </pre>
          )}
        </div>
      </div>
    </aside>
  );
};
