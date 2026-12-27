import React from 'react';
import { ArrowRight, ClipboardPaste, Compass, FolderOpen, Layers } from 'lucide-react';
import { PriorySigil } from '@leurn/viewer-canvas';
import type { SampleOntologyDescriptor } from '../samples/index.js';
import { WelcomePreviewGraphic } from './WelcomePreviewGraphic.js';

export interface BlankCanvasGuideProps {
  samples: SampleOntologyDescriptor[];
  onOpenFileClick: () => void;
  onOpenPasteModal: () => void;
  onStartWalkthrough: () => void;
  onSelectSample: (sampleId: string) => void;
}

const SAMPLE_META_TAGS: Record<string, string> = {
  'consignment-fx204': 'Chemistry · 28 classes',
  'bfo-2020-starter': 'Upper Model · BFO 2020',
  'supply-chain-batch': 'Supply Chain · OWL 2',
};

interface GuideStep {
  num: string;
  title: string;
  icon: React.ReactNode;
  description: React.ReactNode;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    num: '01',
    title: 'Open or drop an ontology',
    icon: <FolderOpen size={13} strokeWidth={1.5} />,
    description: (
      <>
        Parses <code className="text-[11px] text-primary">.ttl</code>,{' '}
        <code className="text-[11px] text-primary">.owl</code>,{' '}
        <code className="text-[11px] text-primary">.rdf</code>,{' '}
        <code className="text-[11px] text-primary">.xml</code>,{' '}
        <code className="text-[11px] text-primary">.jsonld</code>, and{' '}
        <code className="text-[11px] text-primary">.omn</code> strictly inside browser memory.
      </>
    ),
  },
  {
    num: '02',
    title: 'Navigate trees & audit definitions',
    icon: <PriorySigil kind="cont" />,
    description: (
      <>
        Browse Classes, Properties, and Individuals with BFO 2020 sigils, jump with{' '}
        <kbd className="text-[10.5px] tabular-nums text-primary border border-subtle bg-surface-2 px-1 leading-[14px] rounded-[2px]">
          ⌘K
        </kbd>
        , and isolate{' '}
        <code className="text-[11px] text-primary">Domain</code> or{' '}
        <code className="text-[11px] text-primary">No def</code> terms.
      </>
    ),
  },
  {
    num: '03',
    title: 'Compare 2D, 3D Strata & Focus views',
    icon: <Layers size={13} strokeWidth={1.5} />,
    description: (
      <>
        Switch between <code className="text-[11px] text-primary">DAG</code>,{' '}
        <code className="text-[11px] text-primary">DAG LR</code>,{' '}
        <code className="text-[11px] text-primary">Strata 2D</code>, and{' '}
        <code className="text-[11px] text-primary">Strata 3D</code> reality decks, or isolate
        neighbourhoods with <code className="text-[11px] text-primary">Focus</code>.
      </>
    ),
  },
  {
    num: '04',
    title: 'Inspect axioms & export diagrams',
    icon: <PriorySigil kind="entailed" />,
    description: (
      <>
        Read definitions, Equivalent Classes (≡), Referenced By (Usages), and{' '}
        <code className="text-[11px] text-primary">[Manchester | Turtle]</code> frames, then
        export <code className="text-[11px] text-primary">.svg</code>,{' '}
        <code className="text-[11px] text-primary">.png</code>, Mermaid,{' '}
        <code className="text-[11px] text-primary">.csv</code>, or{' '}
        <code className="text-[11px] text-primary">.md</code>.
      </>
    ),
  },
];

export const BlankCanvasGuide: React.FC<BlankCanvasGuideProps> = ({
  samples,
  onOpenFileClick,
  onOpenPasteModal,
  onStartWalkthrough,
  onSelectSample,
}) => {
  return (
    <div
      data-testid="blank-canvas-guide"
      className="flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden bg-canvas graph-grid flex flex-col items-center p-3 sm:p-6"
    >
      <div className="w-full max-w-[680px] lg:max-w-[1040px] my-auto bg-surface-1 border border-strong rounded-[2px] overflow-hidden shrink-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px]">
        <div className="min-w-0 flex flex-col">
          {/* Header strip */}
          <div className="border-b border-subtle border-l-2 border-l-accent-ochre bg-surface-2 px-4 py-3">
            <h2 className="text-[15px] font-semibold tracking-tight text-primary m-0 leading-tight">
              Leurn Ontology Viewer
            </h2>
            <p className="mt-1 text-[12px] text-secondary leading-snug m-0">
              Inspect how concepts, roles, processes, and rules connect inside OWL 2, Turtle,
              RDF/XML, JSON-LD, or Manchester files — locally in your browser with zero uploads.
            </p>
          </div>

          {/* Primary CTA strip */}
          <div className="px-4 py-3 border-b border-subtle flex flex-wrap items-center gap-2 bg-surface-1">
            <button
              type="button"
              onClick={onOpenFileClick}
              className="btn btn-primary h-[28px] min-h-[28px] px-3 text-[12px]"
            >
              <FolderOpen size={13} strokeWidth={1.5} />
              <span>Open Local File…</span>
            </button>
            <button
              type="button"
              data-testid="open-paste-modal-btn"
              onClick={onOpenPasteModal}
              className="btn btn-secondary h-[28px] min-h-[28px] px-2.5 text-[12px]"
            >
              <ClipboardPaste size={13} strokeWidth={1.5} />
              <span>Paste Snippet…</span>
            </button>
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="btn btn-secondary h-[28px] min-h-[28px] px-2.5 text-[12px]"
            >
              <Compass size={13} strokeWidth={1.5} />
              <span>Walkthrough (6 Steps)</span>
            </button>
            <span className="text-[11.5px] text-muted leading-snug">
              Drag &amp; drop a file or press ⌘V · Up to 25 MB · Zero uploads
            </span>
          </div>

          {/* Step-by-step guide */}
          <div className="wb-sec-hdr border-t-0">
            <span>How to Use</span>
            <span className="tabular-nums text-muted font-normal">04 steps</span>
          </div>
          <div className="bg-surface-1">
            {GUIDE_STEPS.map((step) => (
              <div
                key={step.num}
                className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-2.5 px-4 py-2.5 border-b border-subtle"
              >
                <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
                  <span className="text-[11px] font-semibold tabular-nums text-muted">
                    {step.num}
                  </span>
                  <span className="inline-flex items-center justify-center w-[14px] h-[14px] text-secondary">
                    {step.icon}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-primary leading-tight">
                    {step.title}
                  </div>
                  <div className="text-[11.5px] text-secondary mt-0.5 leading-snug">
                    {step.description}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Built-in public samples */}
          <div className="wb-sec-hdr border-t-0">
            <span>Or Explore a Built-In Public Sample</span>
            <span className="tabular-nums text-muted font-normal">{samples.length} samples</span>
          </div>
          <div className="bg-surface-1">
            {samples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                data-testid={`blank-sample-${sample.id}`}
                onClick={() => onSelectSample(sample.id)}
                className="w-full text-left flex items-center justify-between gap-3 px-4 py-2.5 border-b border-subtle last:border-b-0 bg-surface-1 hover:bg-surface-2 transition-colors group cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[12px] font-semibold text-primary leading-tight">
                      {sample.title}
                    </span>
                    {SAMPLE_META_TAGS[sample.id] && (
                      <span className="text-[10.5px] tabular-nums text-secondary border border-subtle bg-surface-2 px-1.5 leading-[16px] rounded-[2px]">
                        {SAMPLE_META_TAGS[sample.id]}
                      </span>
                    )}
                    <code className="text-[10.5px] text-muted truncate max-w-full">
                      {sample.fileName}
                    </code>
                  </div>
                  <div className="text-[11.5px] text-secondary mt-0.5 leading-snug">
                    {sample.subtitle}
                  </div>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 h-[22px] px-2 text-[11px] font-medium text-accent border border-subtle bg-surface-1 group-hover:border-accent group-hover:bg-accent group-hover:text-accent-text rounded-[2px] transition-colors">
                  <span>Load</span>
                  <ArrowRight size={11} strokeWidth={1.5} />
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Desktop-only theme-aware vector preview panel */}
        <div className="hidden lg:flex flex-col border-l border-subtle bg-canvas min-w-0">
          <div className="wb-sec-hdr border-t-0">
            <span>Visual Preview</span>
            <span className="tabular-nums text-muted font-normal">BFO 2020 · Strata 3D</span>
          </div>
          <div className="flex-1 flex items-center justify-center p-3 graph-grid min-h-0">
            <WelcomePreviewGraphic />
          </div>
          <div className="border-t border-subtle bg-surface-2 px-3 py-2 text-[11px] text-secondary flex items-center justify-between gap-2">
            <span>Zero uploads · Local browser RAM</span>
            <span
              className="text-[10.5px] font-medium text-status-clear border border-status-clear-border bg-status-clear-bg px-1.5 leading-[16px] rounded-[2px] whitespace-nowrap"
              title="Enforced by browser Content-Security-Policy (connect-src 'none') blocking all outbound network requests"
            >
              Enforced offline
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
