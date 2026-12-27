import React from 'react';

export type PriorySigilKind =
  | 'cont'
  | 'proc'
  | 'role'
  | 'gdc'
  | 'qual'
  | 'ind'
  | 'entailed'
  | 'synthesized';

export const PRIORY_SIGIL_COLORS: Record<PriorySigilKind, string> = {
  cont: 'var(--sigil-cont-fg)',
  proc: 'var(--sigil-proc-fg)',
  role: 'var(--sigil-role-fg)',
  gdc: 'var(--sigil-gdc-fg)',
  qual: 'var(--sigil-qual-fg)',
  ind: 'var(--sigil-ind-fg)',
  entailed: 'var(--accent-entail)',
  synthesized: 'var(--accent-ochre)',
};

export const PRIORY_SIGIL_LABELS: Record<PriorySigilKind, string> = {
  cont: 'Continuant',
  proc: 'Process / Occurrent',
  role: 'Realizable Entity / Role',
  gdc: 'Information Entity (GDC/ICE)',
  qual: 'Quality',
  ind: 'Individual',
  entailed: 'Asserted / Entailed',
  synthesized: 'Inferred / Synthesized',
};

export const PRIORY_SIGILS_SVG: Record<PriorySigilKind, string> = {
  cont: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="currentColor"/></svg>',
  proc: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3l3 3-3 3M6.5 3l3 3-3 3"/></svg>',
  role: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M6 1.75L10.25 6 6 10.25 1.75 6z"/></svg>',
  gdc: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" aria-hidden="true"><path d="M6 1.5L10.5 6 6 10.5 1.5 6z"/><circle cx="6" cy="6" r="1.4" fill="currentColor" stroke="none"/></svg>',
  qual: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true"><circle cx="6" cy="6" r="4.25"/><path d="M6 1.75A4.25 4.25 0 0 0 6 10.25z" fill="currentColor" stroke="none"/></svg>',
  ind: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5L10.5 6 6 10.5 1.5 6z" fill="currentColor"/></svg>',
  entailed: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M3 2v8M3 6h6.5"/></svg>',
  synthesized: '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-linejoin="round" aria-hidden="true"><path d="M2 4.5c1.3-1.4 2.7-1.4 4 0s2.7 1.4 4 0M2 7.8c1.3-1.4 2.7-1.4 4 0s2.7 1.4 4 0"/></svg>',
};

export function resolveBfoSigilKind(catOrIri?: string | null): PriorySigilKind {
  const s = String(catOrIri || '').toLowerCase();
  if (
    s === 'ind' ||
    s === 'individual' ||
    s === 'namedindividual' ||
    s.includes('namedindividual') ||
    s.includes('individual') ||
    s.includes('speaker') ||
    s.includes('instance')
  ) {
    return 'ind';
  }
  if (
    s === 'proc' ||
    s === 'occurrent' ||
    s === 'process' ||
    s.includes('0000015') ||
    s.includes('0000003') ||
    s.includes('occurrent') ||
    s.includes('process') ||
    s.includes('temporal') ||
    s.includes('objectproperty')
  ) {
    return 'proc';
  }
  if (
    s === 'gdc' ||
    s === 'ice' ||
    s.includes('0000031') ||
    s.includes('iao') ||
    s.includes('generically') ||
    s.includes('information')
  ) {
    return 'gdc';
  }
  if (
    s === 'qual' ||
    s === 'quality' ||
    s.includes('0000019') ||
    s.includes('quality') ||
    s.includes('dataproperty') ||
    s.includes('datatype')
  ) {
    return 'qual';
  }
  if (
    s === 'role' ||
    s === 'realizable' ||
    s === 'disposition' ||
    s.includes('0000017') ||
    s.includes('0000023') ||
    s.includes('0000016') ||
    s.includes('0000034') ||
    s.includes('role') ||
    s.includes('realizable') ||
    s.includes('disposition') ||
    s.includes('function')
  ) {
    return 'role';
  }
  return 'cont';
}

export interface PrioryThemeTokens {
  bgCanvas: string;
  bgSurface1: string;
  bgSurface2: string;
  bgSurface3: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentPrimary: string;
  accentHover: string;
  accentText: string;
  accentOchre: string;
  accentEntail: string;
  statusClear: string;
  statusWarn: string;
  statusAvoid: string;
  graphDotColor: string;
  sigil: Record<'cont' | 'proc' | 'role' | 'gdc' | 'qual' | 'ind', string>;
}

const DAYLIGHT_FALLBACK_TOKENS: PrioryThemeTokens = {
  bgCanvas: '#f5f2eb',
  bgSurface1: '#fcfaf5',
  bgSurface2: '#f3efe6',
  bgSurface3: '#e9e4d8',
  borderSubtle: '#ded8ca',
  borderStrong: '#c7beae',
  textPrimary: '#252830',
  textSecondary: '#484d59',
  textMuted: '#666259',
  accentPrimary: '#3b6694',
  accentHover: '#2f537a',
  accentText: '#fcfaf5',
  accentOchre: '#b88438',
  accentEntail: '#4a78a8',
  statusClear: '#3d8b66',
  statusWarn: '#b88438',
  statusAvoid: '#942c40',
  graphDotColor: 'rgba(102, 98, 89, 0.22)',
  sigil: {
    cont: '#9e6b22',
    proc: '#336699',
    role: '#7552a3',
    gdc: '#287078',
    qual: '#965562',
    ind: '#347555',
  },
};

const NOCTURNE_FALLBACK_TOKENS: PrioryThemeTokens = {
  bgCanvas: '#171a23',
  bgSurface1: '#1e222e',
  bgSurface2: '#252a38',
  bgSurface3: '#2f3648',
  borderSubtle: '#353c50',
  borderStrong: '#48516b',
  textPrimary: '#ece8e0',
  textSecondary: '#b5bbc9',
  textMuted: '#8d94a6',
  accentPrimary: '#7ea4d4',
  accentHover: '#6891c6',
  accentText: '#141821',
  accentOchre: '#d4a15a',
  accentEntail: '#7ea4d4',
  statusClear: '#6ec297',
  statusWarn: '#d4a15a',
  statusAvoid: '#ee9aa8',
  graphDotColor: 'rgba(141, 148, 166, 0.24)',
  sigil: {
    cont: '#dfb068',
    proc: '#7ea8d8',
    role: '#b298dc',
    gdc: '#6ec1cb',
    qual: '#d9919f',
    ind: '#78ba9a',
  },
};

export function readPrioryThemeTokens(
  el?: Element | null,
  themeHint?: 'day' | 'night',
): PrioryThemeTokens {
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  const target = el || docEl;
  const domIsDark = Boolean(
    docEl?.classList.contains('dark') || docEl?.classList.contains('theme-dark')
  );
  const isDark =
    themeHint === 'night'
      ? true
      : themeHint === 'day'
        ? false
        : domIsDark;
  const fb = isDark ? NOCTURNE_FALLBACK_TOKENS : DAYLIGHT_FALLBACK_TOKENS;

  if (
    !target ||
    typeof getComputedStyle !== 'function' ||
    (themeHint && domIsDark !== (themeHint === 'night'))
  ) {
    return fb;
  }

  const cs = getComputedStyle(target);
  const v = (name: string, fallback: string) => {
    const val = cs.getPropertyValue(name)?.trim();
    return val || fallback;
  };

  return {
    bgCanvas: v('--bg-canvas', fb.bgCanvas),
    bgSurface1: v('--bg-surface-1', fb.bgSurface1),
    bgSurface2: v('--bg-surface-2', fb.bgSurface2),
    bgSurface3: v('--bg-surface-3', fb.bgSurface3),
    borderSubtle: v('--border-subtle', fb.borderSubtle),
    borderStrong: v('--border-strong', fb.borderStrong),
    textPrimary: v('--text-primary', fb.textPrimary),
    textSecondary: v('--text-secondary', fb.textSecondary),
    textMuted: v('--text-muted', fb.textMuted),
    accentPrimary: v('--accent-primary', fb.accentPrimary),
    accentHover: v('--accent-hover', fb.accentHover),
    accentText: v('--accent-text', fb.accentText),
    accentOchre: v('--accent-ochre', fb.accentOchre),
    accentEntail: v('--accent-entail', fb.accentEntail),
    statusClear: v('--status-clear', fb.statusClear),
    statusWarn: v('--status-warn', fb.statusWarn),
    statusAvoid: v('--status-avoid', fb.statusAvoid),
    graphDotColor: v('--graph-dot-color', fb.graphDotColor),
    sigil: {
      cont: v('--sigil-cont-fg', fb.sigil.cont),
      proc: v('--sigil-proc-fg', fb.sigil.proc),
      role: v('--sigil-role-fg', fb.sigil.role),
      gdc: v('--sigil-gdc-fg', fb.sigil.gdc),
      qual: v('--sigil-qual-fg', fb.sigil.qual),
      ind: v('--sigil-ind-fg', fb.sigil.ind),
    },
  };
}

function SigilSvgGeometry({ kind }: { kind: PriorySigilKind }) {
  switch (kind) {
    case 'cont':
      return (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
          <circle cx="6" cy="6" r="4" fill="currentColor" />
        </svg>
      );
    case 'proc':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M2.5 3l3 3-3 3M6.5 3l3 3-3 3" />
        </svg>
      );
    case 'role':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M6 1.75L10.25 6 6 10.25 1.75 6z" />
        </svg>
      );
    case 'gdc':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M6 1.5L10.5 6 6 10.5 1.5 6z" />
          <circle cx="6" cy="6" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'qual':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          aria-hidden="true"
          className="shrink-0"
        >
          <circle cx="6" cy="6" r="4.25" />
          <path d="M6 1.75A4.25 4.25 0 0 0 6 10.25z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'ind':
      return (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
          <path d="M6 1.5L10.5 6 6 10.5 1.5 6z" fill="currentColor" />
        </svg>
      );
    case 'entailed':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M3 2v8M3 6h6.5" />
        </svg>
      );
    case 'synthesized':
      return (
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M2 4.5c1.3-1.4 2.7-1.4 4 0s2.7 1.4 4 0M2 7.8c1.3-1.4 2.7-1.4 4 0s2.7 1.4 4 0" />
        </svg>
      );
  }
}

export interface PriorySigilProps {
  kind: PriorySigilKind;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  srLabel?: string;
  tinted?: boolean;
}

export const PriorySigil: React.FC<PriorySigilProps> = ({
  kind,
  className = '',
  style,
  title,
  srLabel,
  tinted = true,
}) => {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{
        color: tinted ? PRIORY_SIGIL_COLORS[kind] : undefined,
        ...style,
      }}
      title={title ?? PRIORY_SIGIL_LABELS[kind]}
    >
      <SigilSvgGeometry kind={kind} />
      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
    </span>
  );
};

export interface EpistemicGutterProps {
  kind: 'entailed' | 'synthesized';
  className?: string;
  title?: string;
  srLabel?: string;
}

export const EpistemicGutter: React.FC<EpistemicGutterProps> = ({
  kind,
  className = '',
  title,
  srLabel,
}) => {
  return (
    <span
      className={`w-[16px] shrink-0 inline-flex items-center justify-center ${className}`}
      style={{ color: PRIORY_SIGIL_COLORS[kind] }}
      title={title ?? (kind === 'entailed' ? 'Asserted / Entailed axiom (⊢)' : 'Inferred / Synthesized (≈)')}
    >
      <SigilSvgGeometry kind={kind} />
      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
    </span>
  );
};
