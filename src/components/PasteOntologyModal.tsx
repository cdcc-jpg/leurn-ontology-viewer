import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';

export type PasteFormatHint = 'auto' | 'ttl' | 'owl' | 'jsonld' | 'omn';

export interface PasteOntologyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onParseText: (text: string, virtualFileName: string) => string | null;
}

const FORMAT_OPTIONS: Array<{ id: PasteFormatHint; label: string; ext: string }> = [
  { id: 'auto', label: 'Auto-detect', ext: 'ttl' },
  { id: 'ttl', label: 'Turtle (.ttl)', ext: 'ttl' },
  { id: 'owl', label: 'RDF/XML (.owl)', ext: 'owl' },
  { id: 'jsonld', label: 'JSON-LD (.jsonld)', ext: 'jsonld' },
  { id: 'omn', label: 'Manchester (.omn)', ext: 'omn' },
];

function guessExtension(text: string, hint: PasteFormatHint): string {
  if (hint !== 'auto') return hint;
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<rdf:RDF') || trimmed.includes('<owl:Ontology')) {
    return 'owl';
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return 'jsonld';
  }
  if (/^(Prefix:|Ontology:|Class:|ObjectProperty:)/m.test(trimmed)) {
    return 'omn';
  }
  return 'ttl';
}

export const PasteOntologyModal: React.FC<PasteOntologyModalProps> = ({
  isOpen,
  onClose,
  onParseText,
}) => {
  const [text, setText] = useState('');
  const [formatHint, setFormatHint] = useState<PasteFormatHint>('auto');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const id = requestAnimationFrame(() => textareaRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError('Paste an OWL 2, Turtle, RDF/XML, JSON-LD, or Manchester snippet first.');
      return;
    }
    const ext = guessExtension(text, formatHint);
    const virtualFileName = `pasted-snippet.${ext}`;
    const err = onParseText(text, virtualFileName);
    if (err) {
      setError(err);
    } else {
      setText('');
      setError(null);
      onClose();
    }
  };

  return (
    <div
      data-testid="paste-ontology-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Paste ontology snippet"
      className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-6 bg-canvas/70"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        data-testid="paste-ontology-modal"
        className="wb-popover w-full max-w-[640px] max-h-[85vh] flex flex-col overflow-hidden text-primary"
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface-2 border-b border-strong shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <ClipboardPaste size={13} strokeWidth={1.5} className="text-secondary shrink-0" />
            <span className="text-[12px] font-semibold text-primary truncate">
              Paste Ontology Snippet
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close paste modal"
            title="Close (Esc)"
            className="btn btn-ghost w-[20px] h-[20px] min-h-[20px] p-0 text-muted hover:text-primary"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>

        <div className="px-3 py-2 bg-surface-1 border-b border-subtle flex flex-wrap items-center justify-between gap-2 shrink-0">
          <label className="flex items-center gap-1.5 text-[11.5px] text-secondary">
            <span>Format</span>
            <select
              aria-label="Pasted snippet format"
              value={formatHint}
              onChange={(e) => setFormatHint(e.target.value as PasteFormatHint)}
              className="h-[24px] min-h-[24px] text-[11.5px] px-2 bg-surface-1 text-primary border border-subtle rounded-[2px]"
            >
              {FORMAT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <span className="text-[11px] text-muted">
            Parsed locally in browser memory · Zero uploads
          </span>
        </div>

        <div className="flex-1 min-h-[220px] p-3 bg-surface-1 flex flex-col gap-2 overflow-hidden">
          <textarea
            ref={textareaRef}
            data-testid="paste-ontology-textarea"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            spellCheck={false}
            placeholder={'@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n@prefix ex: <http://example.org/demo#> .\n\nex:Asset a owl:Class ; rdfs:label "Asset" .'}
            aria-label="Ontology source text"
            className="flex-1 min-h-[200px] w-full resize-none p-2.5 text-[11.5px] leading-relaxed bg-surface-2 text-primary border border-subtle rounded-[2px] focus:border-accent focus:outline-none"
            style={{ fontFamily: 'var(--font-mono)' }}
          />
          {error && (
            <div
              role="alert"
              className="px-2.5 py-1.5 bg-status-avoid-bg border border-status-avoid-border text-status-avoid text-[11.5px] rounded-[2px]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-surface-2 border-t border-subtle shrink-0">
          <span className="text-[10.5px] text-muted tabular-nums">
            {text.length > 0 ? `${text.length.toLocaleString()} chars` : 'Up to 25 MB · Esc to close'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary h-[25px] min-h-[25px] px-2.5 text-[11.5px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="paste-ontology-submit"
              className="btn btn-primary h-[25px] min-h-[25px] px-3 text-[11.5px]"
            >
              Parse Locally
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
