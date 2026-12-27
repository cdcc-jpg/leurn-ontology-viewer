import React from 'react';

export interface ViewerStatusBarProps {
  fileName: string | null;
  classCount: number;
  propertyCount: number;
  individualCount: number;
  axiomCount: number;
}

export const ViewerStatusBar: React.FC<ViewerStatusBarProps> = ({
  fileName,
  classCount,
  propertyCount,
  individualCount,
  axiomCount,
}) => {
  return (
    <footer className="h-[24px] min-h-[24px] px-2 sm:px-2.5 flex items-center justify-between gap-2 sm:gap-4 bg-surface-2 border-t border-strong text-[11px] text-secondary select-none overflow-hidden">
      <div className="flex items-center gap-2 min-w-0 truncate">
        {fileName ? (
          <>
            <code
              className="text-[10.5px] text-primary truncate max-w-[140px] sm:max-w-[260px]"
              title={fileName}
            >
              {fileName}
            </code>
            <span className="hidden sm:inline text-muted">·</span>
            <span className="hidden sm:inline tabular-nums whitespace-nowrap">
              {classCount} classes · {propertyCount} properties · {individualCount} individuals ·{' '}
              {axiomCount} axioms
            </span>
            <span className="hidden md:inline text-muted">·</span>
            <span className="hidden md:inline text-muted whitespace-nowrap">
              Local-only · Parsed in browser
            </span>
          </>
        ) : (
          <>
            <span className="text-secondary whitespace-nowrap">No file loaded</span>
            <span className="hidden sm:inline text-muted">·</span>
            <span className="hidden sm:inline text-muted whitespace-nowrap">
              Local-only · Parsed in browser
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-1 whitespace-nowrap shrink-0">
        <span className="hidden md:inline text-muted">Built by Leurn Ltd (UK) ·</span>
        <a
          href="https://www.leurn.co/ontology-workbench"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:text-accent-hover font-medium"
        >
          <span className="hidden sm:inline">Full Workbench (Reasoner, SHACL, SPARQL)</span>
          <span className="sm:hidden">Full Workbench</span>
        </a>
      </div>
    </footer>
  );
};
