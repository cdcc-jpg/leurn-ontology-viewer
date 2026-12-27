import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ClipboardPaste,
  Compass,
  FolderOpen,
  HelpCircle,
  Layers,
  Link2,
  Maximize,
  Minimize2,
  Moon,
  Network,
  Sun,
  X,
} from 'lucide-react';
import { parseOntology } from '@leurn/catalog';
import { computeOntologyMetrics, type EntityType, type Ontology } from '@leurn/core';
import {
  ErrorBoundary,
  ReadOnlyCommandPalette,
  ResizeHandle,
  ViewerOntologyCanvas,
  formatCurie,
  hasUpperStratificationAnchors,
  type ReadOnlyPaletteAction,
  type ViewerLayoutMode,
} from '@leurn/viewer-canvas';
import { DEFAULT_SAMPLE_ID, SAMPLE_ONTOLOGIES } from './samples/index.js';
import { ViewerToolbar } from './components/ViewerToolbar.js';
import { EntityHierarchyPane } from './components/EntityHierarchyPane.js';
import { EntityInspector } from './components/EntityInspector.js';
import { ViewerStatusBar } from './components/ViewerStatusBar.js';
import { BlankCanvasGuide } from './components/BlankCanvasGuide.js';
import { PasteOntologyModal } from './components/PasteOntologyModal.js';
import { TOUR_STEPS, WalkthroughTour } from './components/WalkthroughTour.js';

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const PROD_BATCH_IRI = 'http://leurn.co/ontologies/precursor-triage#ProductionBatch';

const DEFAULT_LEFT_W = 264;
const DEFAULT_RIGHT_W = 320;
const MIN_LEFT_W = 180;
const MAX_LEFT_W = 440;
const MIN_RIGHT_W = 240;
const MAX_RIGHT_W = 520;
const MOBILE_BREAKPOINT = 768;
const DESKTOP_BREAKPOINT = 1024;
const getInitialViewportWidth = () =>
  typeof window !== 'undefined' ? window.innerWidth : 1440;
const ACCEPTED_EXT_RE = /\.(ttl|owl|rdf|xml|jsonld|omn)$/i;
const VALID_LAYOUTS: ReadonlySet<ViewerLayoutMode> = new Set([
  'dag-tb',
  'dag-lr',
  'radial',
  'strata-2d',
  'cutaway-25d',
]);

interface ParsedViewerHash {
  sample?: string;
  entity?: string;
  layout?: ViewerLayoutMode;
  theme?: 'day' | 'night';
}

function parseViewerHash(hash: string): ParsedViewerHash {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned) return {};
  const params = new URLSearchParams(cleaned);
  const out: ParsedViewerHash = {};
  const sample = params.get('sample');
  if (sample) out.sample = sample;
  const entity = params.get('entity');
  if (entity) out.entity = entity;
  const layout = params.get('layout') as ViewerLayoutMode | null;
  if (layout && VALID_LAYOUTS.has(layout)) out.layout = layout;
  const themeParam = params.get('theme');
  if (themeParam === 'day' || themeParam === 'night') out.theme = themeParam;
  return out;
}

function resolveEntityParam(ont: Ontology, raw: string): string | null {
  if (!raw) return null;
  if (ont.getEntity(raw)) return raw;

  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
    const pfx = raw.slice(0, colonIdx);
    const local = raw.slice(colonIdx + 1);
    const ns = ont.getPrefixes()[pfx];
    if (ns) {
      const expanded = `${ns}${local}`;
      if (ont.getEntity(expanded)) return expanded;
    }
  }

  const tailAfterSep = (s: string) => {
    const hashIdx = s.lastIndexOf('#');
    const slashIdx = s.lastIndexOf('/');
    const sepIdx = Math.max(hashIdx, slashIdx);
    return sepIdx >= 0 ? s.slice(sepIdx + 1) : s;
  };

  const targetLocal = tailAfterSep(colonIdx >= 0 ? raw.slice(colonIdx + 1) : raw);
  if (targetLocal) {
    for (const type of ['Class', 'ObjectProperty', 'DataProperty', 'NamedIndividual'] as const) {
      for (const ent of ont.getEntities(type)) {
        if (tailAfterSep(ent.iri) === targetLocal) {
          return ent.iri;
        }
      }
    }
  }

  return null;
}

function encodeEntityParam(ont: Ontology, iri: string): string {
  const { curie, isPrefixed } = formatCurie(ont, iri);
  if (isPrefixed && resolveEntityParam(ont, curie) === iri) {
    return curie;
  }
  return iri;
}

function encodeHashValue(val: string): string {
  return encodeURIComponent(val).replace(/%3A/gi, ':');
}

function buildViewerHash(
  sampleId: string,
  ont: Ontology,
  selectedIri: string | null,
  layout: ViewerLayoutMode,
  theme: 'day' | 'night'
): string {
  const parts: string[] = [`sample=${encodeHashValue(sampleId)}`];
  if (selectedIri) {
    parts.push(`entity=${encodeHashValue(encodeEntityParam(ont, selectedIri))}`);
  }
  parts.push(`layout=${encodeHashValue(layout)}`);
  if (theme === 'night') {
    parts.push('theme=night');
  }
  return `#${parts.join('&')}`;
}

function clearUrlHash(): void {
  if (typeof window === 'undefined') return;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}

function initialLayoutForOntology(ont: Ontology): ViewerLayoutMode {
  return hasUpperStratificationAnchors(ont) ? 'strata-2d' : 'dag-lr';
}

function loadSample(sampleId: string): {
  ontology: Ontology;
  fileName: string;
  defaultSelectedIri: string;
  sampleId: string;
} {
  const sample = SAMPLE_ONTOLOGIES.find((s) => s.id === sampleId) ?? SAMPLE_ONTOLOGIES[0];
  const ontology = parseOntology(sample.turtle, sample.fileName);
  return {
    ontology,
    fileName: sample.fileName,
    defaultSelectedIri: sample.defaultSelectedIri,
    sampleId: sample.id,
  };
}

export const App: React.FC = () => {
  const initialBoot = useMemo(() => {
    const parsedHash = typeof window !== 'undefined' ? parseViewerHash(window.location.hash) : {};
    const validSampleId =
      parsedHash.sample && SAMPLE_ONTOLOGIES.some((s) => s.id === parsedHash.sample)
        ? parsedHash.sample
        : null;
    if (!validSampleId) {
      return {
        loaded: null,
        selectedEntityIri: null,
        hasExplicitEntity: false,
        layoutMode: parsedHash.layout ?? ('strata-2d' as ViewerLayoutMode),
        theme: parsedHash.theme ?? ('day' as const),
      };
    }
    const loaded = loadSample(validSampleId);
    const resolvedEntity = parsedHash.entity
      ? resolveEntityParam(loaded.ontology, parsedHash.entity)
      : null;
    return {
      loaded,
      selectedEntityIri: resolvedEntity ?? loaded.defaultSelectedIri,
      hasExplicitEntity: Boolean(resolvedEntity),
      layoutMode: parsedHash.layout ?? initialLayoutForOntology(loaded.ontology),
      theme: parsedHash.theme ?? ('day' as const),
    };
  }, []);

  const [ontology, setOntology] = useState<Ontology | null>(
    initialBoot.loaded ? initialBoot.loaded.ontology : null
  );
  const [activeSampleId, setActiveSampleId] = useState<string | null>(
    initialBoot.loaded ? initialBoot.loaded.sampleId : null
  );
  const [customFileName, setCustomFileName] = useState<string | null>(null);
  const [selectedEntityIri, setSelectedEntityIri] = useState<string | null>(
    initialBoot.selectedEntityIri
  );
  const [focusRequest, setFocusRequest] = useState<{ iri: string; seq: number } | null>(() =>
    initialBoot.hasExplicitEntity && initialBoot.selectedEntityIri
      ? { iri: initialBoot.selectedEntityIri, seq: 1 }
      : null
  );
  const [history, setHistory] = useState<string[]>([]);
  const [definedLensClassIri, setDefinedLensClassIri] = useState<string | null>(null);

  const [viewportWidth, setViewportWidth] = useState<number>(getInitialViewportWidth);
  const isMobile = viewportWidth < MOBILE_BREAKPOINT;
  const isTablet = viewportWidth >= MOBILE_BREAKPOINT && viewportWidth < DESKTOP_BREAKPOINT;

  const [theme, setTheme] = useState<'day' | 'night'>(initialBoot.theme);
  const [layoutMode, setLayoutMode] = useState<ViewerLayoutMode>(initialBoot.layoutMode);
  const [leftOpen, setLeftOpen] = useState<boolean>(() =>
    initialBoot.loaded ? getInitialViewportWidth() >= DESKTOP_BREAKPOINT : false
  );
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    initialBoot.loaded ? getInitialViewportWidth() >= MOBILE_BREAKPOINT : false
  );
  const [leftWidth, setLeftWidth] = useState(DEFAULT_LEFT_W);
  const [rightWidth, setRightWidth] = useState(DEFAULT_RIGHT_W);
  const [missingDefHighlightIris, setMissingDefHighlightIris] =
    useState<ReadonlySet<string> | null>(null);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const dragCounterRef = useRef(0);
  const focusSeqRef = useRef(initialBoot.hasExplicitEntity ? 1 : 0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevViewportWidthRef = useRef<number>(viewportWidth);
  const prePresentationPanesRef = useRef<{ left: boolean; right: boolean }>({
    left: getInitialViewportWidth() >= DESKTOP_BREAKPOINT,
    right: getInitialViewportWidth() >= MOBILE_BREAKPOINT,
  });

  const activeSampleIdRef = useRef(activeSampleId);
  activeSampleIdRef.current = activeSampleId;
  const customFileNameRef = useRef(customFileName);
  customFileNameRef.current = customFileName;
  const ontologyRef = useRef<Ontology | null>(ontology);
  ontologyRef.current = ontology;
  const selectedEntityIriRef = useRef(selectedEntityIri);
  selectedEntityIriRef.current = selectedEntityIri;

  const isPresentationMode = ontology !== null && !leftOpen && !rightOpen;

  const applyDefaultPanesForViewport = useCallback(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : viewportWidth;
    const nextLeft = w >= DESKTOP_BREAKPOINT;
    const nextRight = w >= MOBILE_BREAKPOINT;
    setLeftOpen(nextLeft);
    setRightOpen(nextRight);
    prePresentationPanesRef.current = { left: nextLeft, right: nextRight };
  }, [viewportWidth]);

  // Sync theme class on documentElement (Priory Daylight default)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', theme === 'night');
  }, [theme]);

  // Track viewport width and enforce responsive single-sidebar / collapsed rules
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const nextWidth = window.innerWidth;
      const prevWidth = prevViewportWidthRef.current;
      prevViewportWidthRef.current = nextWidth;
      setViewportWidth(nextWidth);
      if (prevWidth >= MOBILE_BREAKPOINT && nextWidth < MOBILE_BREAKPOINT) {
        setLeftOpen(false);
        setRightOpen(false);
      } else if (prevWidth >= DESKTOP_BREAKPOINT && nextWidth < DESKTOP_BREAKPOINT) {
        // On tablet (768–1023px), keep at most one sidebar open so canvas stays >= 440px
        setLeftOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync state to URL hash for built-in samples only (keep `/` clean on blank canvas)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!ontology || customFileName || !activeSampleId) return;
    const nextHash = buildViewerHash(activeSampleId, ontology, selectedEntityIri, layoutMode, theme);
    if (window.location.hash !== nextHash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${nextHash}`
      );
    }
  }, [ontology, customFileName, activeSampleId, selectedEntityIri, layoutMode, theme]);

  // Live navigation on URL hashchange
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const parsed = parseViewerHash(window.location.hash);
      let targetOnt = ontologyRef.current;
      let targetSampleId = activeSampleIdRef.current;
      let switchedSample = false;

      if (parsed.sample && SAMPLE_ONTOLOGIES.some((s) => s.id === parsed.sample)) {
        if (targetOnt === null || customFileNameRef.current || parsed.sample !== targetSampleId) {
          try {
            const wasBlank = targetOnt === null;
            const loaded = loadSample(parsed.sample);
            targetOnt = loaded.ontology;
            targetSampleId = loaded.sampleId;
            switchedSample = true;
            setOntology(loaded.ontology);
            setActiveSampleId(loaded.sampleId);
            setCustomFileName(null);
            setHistory([]);
            setDefinedLensClassIri(null);
            setMissingDefHighlightIris(null);
            setParseError(null);
            if (wasBlank) {
              applyDefaultPanesForViewport();
            }
            if (!parsed.entity) {
              setSelectedEntityIri(loaded.defaultSelectedIri);
              setFocusRequest(null);
            }
            if (!parsed.layout) {
              setLayoutMode(initialLayoutForOntology(loaded.ontology));
            }
          } catch (err) {
            setParseError(err instanceof Error ? err.message : 'Failed to parse sample ontology.');
            return;
          }
        }
      }

      if (targetOnt && parsed.entity && (switchedSample || !customFileNameRef.current)) {
        const resolved = resolveEntityParam(targetOnt, parsed.entity);
        if (resolved && (switchedSample || resolved !== selectedEntityIriRef.current)) {
          setSelectedEntityIri(resolved);
          focusSeqRef.current += 1;
          setFocusRequest({ iri: resolved, seq: focusSeqRef.current });
        }
      }

      if (parsed.layout) {
        setLayoutMode(parsed.layout);
      }

      if (parsed.theme) {
        setTheme(parsed.theme);
      }
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applyDefaultPanesForViewport]);

  const activeSample = useMemo(
    () => (activeSampleId ? SAMPLE_ONTOLOGIES.find((s) => s.id === activeSampleId) ?? null : null),
    [activeSampleId]
  );
  const activeFileName = ontology ? customFileName ?? activeSample?.fileName ?? 'ontology.ttl' : null;

  const metrics = useMemo(
    () =>
      ontology
        ? computeOntologyMetrics(ontology)
        : {
            classes: 0,
            objectProperties: 0,
            dataProperties: 0,
            namedIndividuals: 0,
            totalAxioms: 0,
          },
    [ontology]
  );

  const handleSelectEntity = useCallback((iri: string | null, _type?: EntityType) => {
    setSelectedEntityIri((prev) => {
      if (prev && iri && prev !== iri) {
        setHistory((h) => [...h.slice(-19), prev]);
      } else if (iri === null) {
        setHistory([]);
      }
      return iri;
    });
  }, []);

  const handleNavigateToEntity = useCallback(
    (iri: string | null, type?: EntityType) => {
      handleSelectEntity(iri, type);
      if (iri) {
        focusSeqRef.current += 1;
        setFocusRequest({ iri, seq: focusSeqRef.current });
      }
    },
    [handleSelectEntity]
  );

  const handleToggleLeft = useCallback(() => {
    if (!ontologyRef.current) return;
    setLeftOpen((prev) => {
      const next = !prev;
      if ((isMobile || isTablet) && next) setRightOpen(false);
      return next;
    });
  }, [isMobile, isTablet]);

  const handleToggleRight = useCallback(() => {
    if (!ontologyRef.current) return;
    setRightOpen((prev) => {
      const next = !prev;
      if ((isMobile || isTablet) && next) setLeftOpen(false);
      return next;
    });
  }, [isMobile, isTablet]);

  const handleSelectFromHierarchy = useCallback(
    (iri: string | null, type?: EntityType) => {
      handleNavigateToEntity(iri, type);
      if (isMobile) {
        setLeftOpen(false);
      }
    },
    [handleNavigateToEntity, isMobile]
  );

  const handleMissingDefFilterChange = useCallback(
    (active: boolean, iris: ReadonlySet<string>) => {
      setMissingDefHighlightIris(active ? iris : null);
    },
    []
  );

  const handleGoBack = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSelectedEntityIri(prev);
    focusSeqRef.current += 1;
    setFocusRequest({ iri: prev, seq: focusSeqRef.current });
  }, [history]);

  const handleToggleDefinedLens = useCallback((classIri: string) => {
    setDefinedLensClassIri((prev) => (prev === classIri ? null : classIri));
  }, []);

  const togglePresentationMode = useCallback(() => {
    if (!ontologyRef.current) return;
    if (leftOpen || rightOpen) {
      prePresentationPanesRef.current = { left: leftOpen, right: rightOpen };
      setLeftOpen(false);
      setRightOpen(false);
    } else {
      const saved = prePresentationPanesRef.current;
      const restoreLeft = saved.left || saved.right ? saved.left : true;
      const restoreRight = saved.left || saved.right ? saved.right : true;
      setLeftOpen(restoreLeft);
      setRightOpen(restoreRight);
    }
  }, [leftOpen, rightOpen]);

  const handleCopyDeepLink = useCallback(() => {
    if (typeof window === 'undefined' || !ontology || customFileName || !activeSampleId) return;
    const nextHash = buildViewerHash(activeSampleId, ontology, selectedEntityIri, layoutMode, theme);
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${nextHash}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
  }, [customFileName, activeSampleId, ontology, selectedEntityIri, layoutMode, theme]);

  const handleResetToBlank = useCallback(() => {
    clearUrlHash();
    setOntology(null);
    setActiveSampleId(null);
    setCustomFileName(null);
    setSelectedEntityIri(null);
    setFocusRequest(null);
    setHistory([]);
    setDefinedLensClassIri(null);
    setMissingDefHighlightIris(null);
    setParseError(null);
    setPaletteOpen(false);
    setLegendOpen(false);
    setTourOpen(false);
    setLeftOpen(false);
    setRightOpen(false);
  }, []);

  const handleSelectSample = useCallback(
    (sampleId: string) => {
      try {
        const wasBlank = ontologyRef.current === null;
        const loaded = loadSample(sampleId);
        setOntology(loaded.ontology);
        setActiveSampleId(loaded.sampleId);
        setCustomFileName(null);
        setSelectedEntityIri(loaded.defaultSelectedIri);
        setFocusRequest(null);
        setLayoutMode(initialLayoutForOntology(loaded.ontology));
        setHistory([]);
        setDefinedLensClassIri(null);
        setMissingDefHighlightIris(null);
        setParseError(null);
        if (wasBlank) {
          applyDefaultPanesForViewport();
        }
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Failed to parse sample ontology.');
      }
    },
    [applyDefaultPanesForViewport]
  );

  const handleTourStepChange = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIndex));
      setTourStepIndex(clamped);
      const step = TOUR_STEPS[clamped];
      const currentOnt = ontologyRef.current;
      if (!currentOnt) return;

      if (step.actionHint === 'open-left') {
        setLeftOpen(true);
        if (isMobile || isTablet) setRightOpen(false);
      } else if (step.actionHint === 'open-right-prod-batch') {
        setRightOpen(true);
        if (isMobile || isTablet) setLeftOpen(false);
        if (currentOnt.getEntity(PROD_BATCH_IRI)) {
          setSelectedEntityIri(PROD_BATCH_IRI);
          focusSeqRef.current += 1;
          setFocusRequest({ iri: PROD_BATCH_IRI, seq: focusSeqRef.current });
        }
      } else if (step.target === 'canvas-subbar' || step.target === 'search-and-controls') {
        if (isMobile) {
          setLeftOpen(false);
          setRightOpen(false);
        }
      }
    },
    [isMobile, isTablet]
  );

  const handleStartWalkthrough = useCallback(() => {
    setLegendOpen(false);
    setPaletteOpen(false);
    if (ontologyRef.current === null) {
      try {
        const loaded = loadSample(DEFAULT_SAMPLE_ID);
        setOntology(loaded.ontology);
        setActiveSampleId(loaded.sampleId);
        setCustomFileName(null);
        setSelectedEntityIri(loaded.defaultSelectedIri);
        setFocusRequest(null);
        setLayoutMode('strata-2d');
        setHistory([]);
        setDefinedLensClassIri(null);
        setMissingDefHighlightIris(null);
        setParseError(null);
        applyDefaultPanesForViewport();
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Failed to load walkthrough sample.');
        return;
      }
    }
    setTourStepIndex(0);
    setTourOpen(true);
  }, [applyDefaultPanesForViewport]);

  const handleParseText = useCallback(
    (text: string, virtualFileName: string): string | null => {
      try {
        if (!text.trim()) {
          return 'Snippet is empty.';
        }
        const byteLen = new TextEncoder().encode(text).length;
        if (byteLen > MAX_FILE_BYTES) {
          return `Snippet exceeds the 25 MB in-browser size guard.`;
        }
        const parsed = parseOntology(text, virtualFileName);
        const parsedMetrics = computeOntologyMetrics(parsed);
        if (
          parsedMetrics.classes === 0 &&
          parsedMetrics.objectProperties === 0 &&
          parsedMetrics.dataProperties === 0 &&
          parsedMetrics.namedIndividuals === 0 &&
          parsedMetrics.totalAxioms === 0
        ) {
          return 'No OWL/RDF classes, properties, individuals, or axioms were recognized. Verify that the text uses Turtle (.ttl), RDF/XML (.owl/.rdf), JSON-LD (.jsonld), or Manchester Syntax (.omn).';
        }
        const wasBlank = ontologyRef.current === null;
        const firstClass = parsed.getEntities('Class')[0]?.iri ?? null;
        clearUrlHash();
        setOntology(parsed);
        setActiveSampleId(null);
        setCustomFileName(virtualFileName);
        setSelectedEntityIri(firstClass);
        setFocusRequest(null);
        setLayoutMode(initialLayoutForOntology(parsed));
        setHistory([]);
        setDefinedLensClassIri(null);
        setMissingDefHighlightIris(null);
        setParseError(null);
        if (wasBlank) {
          applyDefaultPanesForViewport();
        }
        return null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown parse error.';
        return `Could not parse snippet: ${message}`;
      }
    },
    [applyDefaultPanesForViewport]
  );

  // Allow Ctrl/Cmd+V paste directly on the blank canvas to open the paste modal pre-checked
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (pasteModalOpen || ontologyRef.current !== null) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      const pasted = e.clipboardData?.getData('text/plain') ?? '';
      if (!pasted.trim()) return;
      e.preventDefault();
      const lower = pasted.toLowerCase();
      const ext =
        lower.startsWith('<?xml') || lower.includes('<rdf:rdf')
          ? 'owl'
          : pasted.trimStart().startsWith('{')
          ? 'jsonld'
          : /^(prefix:|ontology:|class:)/im.test(pasted)
          ? 'omn'
          : 'ttl';
      const err = handleParseText(pasted, `pasted-snippet.${ext}`);
      if (err) {
        setParseError(err);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pasteModalOpen, handleParseText]);

  const handleOpenFile = useCallback(
    (file: File) => {
      if (!ACCEPTED_EXT_RE.test(file.name)) {
        setParseError(
          `Unsupported file extension for "${file.name}". Use .ttl, .owl, .rdf, .xml, .jsonld, or .omn.`
        );
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        setParseError(
          `"${file.name}" exceeds the 25 MB in-browser size guard (${sizeMb} MB). Split or trim the file before opening it locally.`
        );
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = typeof reader.result === 'string' ? reader.result : '';
          if (!text.trim()) {
            throw new Error(`"${file.name}" is empty.`);
          }
          const parsed = parseOntology(text, file.name);
          const parsedMetrics = computeOntologyMetrics(parsed);
          if (
            parsedMetrics.classes === 0 &&
            parsedMetrics.objectProperties === 0 &&
            parsedMetrics.dataProperties === 0 &&
            parsedMetrics.namedIndividuals === 0 &&
            parsedMetrics.totalAxioms === 0
          ) {
            throw new Error(
              'No OWL/RDF classes, properties, individuals, or axioms were recognized. Verify that the file uses Turtle (.ttl), RDF/XML (.owl/.rdf), JSON-LD (.jsonld), or Manchester Syntax (.omn).'
            );
          }
          const wasBlank = ontologyRef.current === null;
          const firstClass = parsed.getEntities('Class')[0]?.iri ?? null;
          clearUrlHash();
          setOntology(parsed);
          setActiveSampleId(null);
          setCustomFileName(file.name);
          setSelectedEntityIri(firstClass);
          setFocusRequest(null);
          setLayoutMode(initialLayoutForOntology(parsed));
          setHistory([]);
          setDefinedLensClassIri(null);
          setMissingDefHighlightIris(null);
          setParseError(null);
          if (wasBlank) {
            applyDefaultPanesForViewport();
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown parse error.';
          setParseError(`Could not parse "${file.name}": ${message}`);
        }
      };
      reader.onerror = () => {
        setParseError(`Could not read "${file.name}" from disk.`);
      };
      reader.readAsText(file);
    },
    [applyDefaultPanesForViewport]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (ontologyRef.current) setPaletteOpen((prev) => !prev);
      } else if (e.key === '/' && !inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (ontologyRef.current) setPaletteOpen(true);
      } else if (e.key === '?' && !inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setLegendOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleLeft();
      } else if (!inEditable && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        togglePresentationMode();
      } else if (!inEditable && !e.metaKey && !e.ctrlKey && !e.altKey && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setTheme((prev) => (prev === 'day' ? 'night' : 'day'));
      } else if (e.key === 'Escape') {
        if (tourOpen) {
          setTourOpen(false);
        } else if (legendOpen) {
          setLegendOpen(false);
        } else if (paletteOpen) {
          setPaletteOpen(false);
        } else if (parseError) {
          setParseError(null);
        } else if (definedLensClassIri) {
          setDefinedLensClassIri(null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourOpen, legendOpen, paletteOpen, parseError, definedLensClassIri, togglePresentationMode, handleToggleLeft]);

  // Window-level drag & drop for local ontology files
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDraggingFile(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
      if (dragCounterRef.current === 0) {
        setIsDraggingFile(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        handleOpenFile(file);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleOpenFile]);

  const paletteActions = useMemo<ReadOnlyPaletteAction[]>(
    () => [
      {
        id: 'open-file',
        label: 'Open local ontology file…',
        sublabel: '.ttl, .owl, .rdf, .xml, .jsonld, .omn',
        shortcut: '⌘O',
        keywords: 'upload load import open file turtle owl',
        icon: <FolderOpen size={12} strokeWidth={1.5} />,
        onSelect: () => fileInputRef.current?.click(),
      },
      {
        id: 'paste-snippet',
        label: 'Paste ontology snippet…',
        sublabel: 'Turtle, RDF/XML, JSON-LD, Manchester',
        keywords: 'paste clipboard snippet text turtle ttl owl jsonld omn',
        icon: <ClipboardPaste size={12} strokeWidth={1.5} />,
        onSelect: () => setPasteModalOpen(true),
      },
      ...SAMPLE_ONTOLOGIES.map((s) => ({
        id: `sample-${s.id}`,
        label: `Load sample: ${s.title}`,
        sublabel: s.fileName,
        keywords: `sample demo ${s.fileName} ${s.subtitle}`,
        icon: <Layers size={12} strokeWidth={1.5} />,
        onSelect: () => handleSelectSample(s.id),
      })),
      {
        id: 'layout-dag-tb',
        label: 'Switch layout: DAG (top-bottom)',
        keywords: 'layout graph hierarchy dag top bottom',
        icon: <Network size={12} strokeWidth={1.5} />,
        onSelect: () => setLayoutMode('dag-tb'),
      },
      {
        id: 'layout-dag-lr',
        label: 'Switch layout: DAG LR (left-right)',
        keywords: 'layout graph hierarchy dag lr left right horizontal',
        icon: <Network size={12} strokeWidth={1.5} />,
        onSelect: () => setLayoutMode('dag-lr'),
      },
      {
        id: 'layout-radial',
        label: 'Switch layout: Radial',
        keywords: 'layout graph radial',
        icon: <Network size={12} strokeWidth={1.5} />,
        onSelect: () => setLayoutMode('radial'),
      },
      {
        id: 'layout-strata-2d',
        label: 'Switch layout: Strata 2D',
        keywords: 'layout strata bfo 2d',
        icon: <Layers size={12} strokeWidth={1.5} />,
        onSelect: () => setLayoutMode('strata-2d'),
      },
      {
        id: 'layout-strata-3d',
        label: 'Switch layout: Strata 3D',
        keywords: 'layout strata bfo 3d cutaway',
        icon: <Layers size={12} strokeWidth={1.5} />,
        onSelect: () => setLayoutMode('cutaway-25d'),
      },
      {
        id: 'toggle-presentation-mode',
        label: isPresentationMode ? 'Exit presentation mode' : 'Enter presentation mode',
        shortcut: 'H',
        keywords: 'presentation fullscreen hide sidebars focus canvas',
        icon: isPresentationMode ? (
          <Minimize2 size={12} strokeWidth={1.5} />
        ) : (
          <Maximize size={12} strokeWidth={1.5} />
        ),
        onSelect: togglePresentationMode,
      },
      ...(!customFileName
        ? [
            {
              id: 'copy-deep-link',
              label: 'Copy shareable link',
              sublabel: 'Current sample, entity, layout & theme',
              keywords: 'copy share link url hash permalink deep link',
              icon: <Link2 size={12} strokeWidth={1.5} />,
              onSelect: handleCopyDeepLink,
            },
          ]
        : []),
      {
        id: 'start-walkthrough',
        label: 'Start interactive walkthrough (6 steps)',
        keywords: 'guide tour walkthrough onboarding help',
        icon: <Compass size={12} strokeWidth={1.5} />,
        onSelect: handleStartWalkthrough,
      },
      {
        id: 'toggle-legend',
        label: 'Toggle Notation & Shortcuts (?)',
        shortcut: '?',
        keywords: 'help legend notation symbols shortcuts sigils bfo',
        icon: <HelpCircle size={12} strokeWidth={1.5} />,
        onSelect: () => setLegendOpen((prev) => !prev),
      },
      {
        id: 'toggle-theme',
        label: theme === 'day' ? 'Switch theme: Nocturne (Dark)' : 'Switch theme: Daylight (Light)',
        shortcut: '⇧T',
        keywords: 'theme dark light daylight nocturne',
        icon:
          theme === 'day' ? (
            <Moon size={12} strokeWidth={1.5} />
          ) : (
            <Sun size={12} strokeWidth={1.5} />
          ),
        onSelect: () => setTheme((prev) => (prev === 'day' ? 'night' : 'day')),
      },
    ],
    [handleSelectSample, handleStartWalkthrough, theme, isPresentationMode, togglePresentationMode, customFileName, handleCopyDeepLink]
  );

  const ontologyKey = customFileName ? `custom:${customFileName}` : `sample:${activeSampleId ?? 'blank'}`;

  return (
    <div
      className="wb-shell bg-canvas text-primary"
      style={{ gridTemplateRows: '34px 1fr 24px' }}
    >
      {/* Top Toolbar (34px) */}
      <ViewerToolbar
        samples={SAMPLE_ONTOLOGIES}
        activeSampleId={activeSampleId}
        customFileName={customFileName}
        hasOntology={ontology !== null}
        onSelectSample={handleSelectSample}
        onOpenFile={handleOpenFile}
        onResetToBlank={handleResetToBlank}
        onStartWalkthrough={handleStartWalkthrough}
        tourOpen={tourOpen}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        isPresentationMode={isPresentationMode}
        onToggleLeft={handleToggleLeft}
        onToggleRight={handleToggleRight}
        onTogglePresentationMode={togglePresentationMode}
        onOpenPalette={() => {
          if (ontology) setPaletteOpen(true);
        }}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
        theme={theme}
        onToggleTheme={() => setTheme((p) => (p === 'day' ? 'night' : 'day'))}
        legendOpen={legendOpen}
        onToggleLegend={() => setLegendOpen((p) => !p)}
        onCloseLegend={() => setLegendOpen(false)}
        fileInputRef={fileInputRef}
      />

      {/* Central Workspace Row */}
      <main
        className="relative flex min-h-0 min-w-0 overflow-hidden bg-canvas"
        data-breakpoint={isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop'}
      >
        {/* Mobile flat click-to-close backdrop (zero blur, zero shadow) */}
        {ontology && isMobile && (leftOpen || rightOpen) && (
          <div
            aria-hidden="true"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
            className="absolute inset-0 z-30 bg-canvas/55"
          />
        )}

        {/* Left Navigation Pane */}
        {ontology &&
          leftOpen &&
          (isMobile ? (
            <div
              data-tour-target="hierarchy-pane"
              className="absolute inset-y-0 left-0 z-40 w-[min(100%,340px)] flex bg-surface-1"
            >
              <EntityHierarchyPane
                ontology={ontology}
                selectedEntityIri={selectedEntityIri}
                onSelectEntity={handleSelectFromHierarchy}
                width="100%"
                onCloseMobile={() => setLeftOpen(false)}
                onMissingDefFilterChange={handleMissingDefFilterChange}
              />
            </div>
          ) : (
            <>
              <div data-tour-target="hierarchy-pane" className="flex h-full shrink-0 min-h-0">
                <EntityHierarchyPane
                  ontology={ontology}
                  selectedEntityIri={selectedEntityIri}
                  onSelectEntity={handleSelectFromHierarchy}
                  width={leftWidth}
                  onMissingDefFilterChange={handleMissingDefFilterChange}
                />
              </div>
              <ResizeHandle
                direction="horizontal"
                ariaLabel="Resize hierarchy pane"
                currentSizeLabel={`${leftWidth}px`}
                onResize={(delta) =>
                  setLeftWidth((w) => Math.max(MIN_LEFT_W, Math.min(MAX_LEFT_W, w + delta)))
                }
                onReset={() => setLeftWidth(DEFAULT_LEFT_W)}
              />
            </>
          ))}

        {/* Central Graph Canvas or Blank Canvas Guide */}
        <section className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-canvas">
          {parseError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 px-3 py-1.5 bg-status-avoid-bg border-b border-status-avoid-border text-status-avoid text-[12px] shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle size={13} strokeWidth={1.5} className="shrink-0" />
                <span className="truncate">{parseError}</span>
              </div>
              <button
                type="button"
                onClick={() => setParseError(null)}
                aria-label="Dismiss error"
                className="text-status-avoid hover:opacity-80 p-0.5 shrink-0"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            </div>
          )}

          {ontology ? (
            <div className="flex-1 min-h-0 min-w-0 relative overflow-hidden">
              <ErrorBoundary
                fallbackTitle="Canvas render error"
                fallbackMessage="The graph viewport encountered an error while rendering this ontology. Your loaded file remains safe."
                reloadLabel="Reload Viewer"
              >
                <ViewerOntologyCanvas
                  ontology={ontology}
                  selectedEntityIri={selectedEntityIri}
                  onSelectEntity={handleSelectEntity}
                  layoutMode={layoutMode}
                  onChangeLayoutMode={setLayoutMode}
                  theme={theme}
                  definedLensClassIri={definedLensClassIri}
                  onChangeDefinedLensClassIri={setDefinedLensClassIri}
                  missingDefHighlightIris={missingDefHighlightIris}
                  ontologyKey={ontologyKey}
                  focusRequest={focusRequest}
                />
              </ErrorBoundary>
            </div>
          ) : (
            <BlankCanvasGuide
              samples={SAMPLE_ONTOLOGIES}
              onOpenFileClick={() => fileInputRef.current?.click()}
              onOpenPasteModal={() => setPasteModalOpen(true)}
              onStartWalkthrough={handleStartWalkthrough}
              onSelectSample={handleSelectSample}
            />
          )}
        </section>

        {/* Right Inspector Pane */}
        {ontology &&
          rightOpen &&
          (isMobile ? (
            <div
              data-tour-target="inspector-pane"
              className="absolute inset-y-0 right-0 z-40 w-[min(100%,340px)] flex bg-surface-1"
            >
              <EntityInspector
                ontology={ontology}
                selectedEntityIri={selectedEntityIri}
                onSelectEntity={handleNavigateToEntity}
                onGoBack={handleGoBack}
                canGoBack={history.length > 0}
                width="100%"
                activeFileName={activeFileName ?? 'ontology.ttl'}
                activeSample={activeSample}
                definedLensClassIri={definedLensClassIri}
                onToggleDefinedLens={handleToggleDefinedLens}
                onCopyDeepLink={customFileName ? undefined : handleCopyDeepLink}
                onCloseMobile={() => setRightOpen(false)}
              />
            </div>
          ) : (
            <>
              <ResizeHandle
                direction="horizontal"
                ariaLabel="Resize inspector pane"
                currentSizeLabel={`${rightWidth}px`}
                onResize={(delta) =>
                  setRightWidth((w) => Math.max(MIN_RIGHT_W, Math.min(MAX_RIGHT_W, w - delta)))
                }
                onReset={() => setRightWidth(DEFAULT_RIGHT_W)}
              />
              <div data-tour-target="inspector-pane" className="flex h-full shrink-0 min-h-0">
                <EntityInspector
                  ontology={ontology}
                  selectedEntityIri={selectedEntityIri}
                  onSelectEntity={handleNavigateToEntity}
                  onGoBack={handleGoBack}
                  canGoBack={history.length > 0}
                  width={rightWidth}
                  activeFileName={activeFileName ?? 'ontology.ttl'}
                  activeSample={activeSample}
                  definedLensClassIri={definedLensClassIri}
                  onToggleDefinedLens={handleToggleDefinedLens}
                  onCopyDeepLink={customFileName ? undefined : handleCopyDeepLink}
                />
              </div>
            </>
          ))}

        {/* Flat Drag-and-Drop Overlay (zero blur, zero shadow) */}
        {isDraggingFile && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-canvas/90 border-2 border-dashed border-accent pointer-events-none">
            <div className="px-6 py-4 bg-surface-1 border border-strong text-center">
              <div className="text-[13.5px] font-semibold text-primary">
                Drop ontology file to parse locally
              </div>
              <div className="text-[11.5px] text-muted mt-1">
                Supported: <code>.ttl</code>, <code>.owl</code>, <code>.rdf</code>, <code>.xml</code>, <code>.jsonld</code>, <code>.omn</code>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Status Bar (24px) */}
      <ViewerStatusBar
        fileName={activeFileName}
        classCount={metrics.classes}
        propertyCount={metrics.objectProperties + metrics.dataProperties}
        individualCount={metrics.namedIndividuals}
        axiomCount={metrics.totalAxioms}
      />

      {/* Transient Read-Only Command Palette */}
      {ontology && (
        <ReadOnlyCommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          ontology={ontology}
          onSelectEntity={(iri, type) => handleNavigateToEntity(iri, type)}
          actions={paletteActions}
          persistRecents={false}
        />
      )}

      {/* Transient Local-Only Paste Ontology Snippet Modal */}
      <PasteOntologyModal
        isOpen={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        onParseText={handleParseText}
      />

      {/* Transient 6-Step Interactive Feature Spotlight Walkthrough */}
      <WalkthroughTour
        isOpen={tourOpen}
        stepIndex={tourStepIndex}
        onStepChange={handleTourStepChange}
        onClose={() => setTourOpen(false)}
        layoutMode={layoutMode}
        onChangeLayoutMode={setLayoutMode}
      />
    </div>
  );
};

export default App;
