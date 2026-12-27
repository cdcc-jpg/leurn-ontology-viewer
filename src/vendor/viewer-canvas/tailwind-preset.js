/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--bg-canvas-rgb) / <alpha-value>)',
        surface: {
          1: 'rgb(var(--bg-surface-1-rgb) / <alpha-value>)',
          2: 'rgb(var(--bg-surface-2-rgb) / <alpha-value>)',
          3: 'rgb(var(--bg-surface-3-rgb) / <alpha-value>)',
        },
        subtle: 'rgb(var(--border-subtle-rgb) / <alpha-value>)',
        strong: 'rgb(var(--border-strong-rgb) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--accent-primary-rgb) / <alpha-value>)',
          hover: 'rgb(var(--accent-hover-rgb) / <alpha-value>)',
          text: 'rgb(var(--accent-text-rgb) / <alpha-value>)',
          ochre: 'rgb(var(--accent-ochre-rgb) / <alpha-value>)',
          entail: 'rgb(var(--accent-entail-rgb) / <alpha-value>)',
        },
        primary: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
        secondary: 'rgb(var(--text-secondary-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        status: {
          clear: {
            DEFAULT: 'rgb(var(--status-clear-rgb) / <alpha-value>)',
            bg: 'var(--status-clear-bg)',
            border: 'var(--status-clear-border)',
          },
          warn: {
            DEFAULT: 'rgb(var(--status-warn-rgb) / <alpha-value>)',
            bg: 'var(--status-warn-bg)',
            border: 'var(--status-warn-border)',
          },
          avoid: {
            DEFAULT: 'rgb(var(--status-avoid-rgb) / <alpha-value>)',
            bg: 'var(--status-avoid-bg)',
            border: 'var(--status-avoid-border)',
          },
        },
        sigil: {
          cont: { fg: 'var(--sigil-cont-fg)', bg: 'var(--sigil-cont-bg)', bd: 'var(--sigil-cont-bd)' },
          proc: { fg: 'var(--sigil-proc-fg)', bg: 'var(--sigil-proc-bg)', bd: 'var(--sigil-proc-bd)' },
          role: { fg: 'var(--sigil-role-fg)', bg: 'var(--sigil-role-bg)', bd: 'var(--sigil-role-bd)' },
          gdc: { fg: 'var(--sigil-gdc-fg)', bg: 'var(--sigil-gdc-bg)', bd: 'var(--sigil-gdc-bd)' },
          qual: { fg: 'var(--sigil-qual-fg)', bg: 'var(--sigil-qual-bg)', bd: 'var(--sigil-qual-bd)' },
          ind: { fg: 'var(--sigil-ind-fg)', bg: 'var(--sigil-ind-bg)', bd: 'var(--sigil-ind-bd)' },
        },
        bfo: {
          continuant: 'var(--sigil-cont-fg)',
          occurrent: 'var(--sigil-proc-fg)',
          realizable: 'var(--sigil-role-fg)',
          ice: 'var(--sigil-gdc-fg)',
          quality: 'var(--sigil-qual-fg)',
          role: 'var(--sigil-role-fg)',
          disposition: 'var(--sigil-role-fg)',
          individual: 'var(--sigil-ind-fg)',
        },
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Inter"', '"SF Pro Text"', 'system-ui', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"Inter"', '"SF Pro Text"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"SF Mono"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      boxShadow: {
        'soft-xs': 'none',
        'soft-sm': 'none',
        'soft-md': 'none',
        'soft-lg': 'none',
        'soft-xl': 'none',
        popover: 'var(--shadow-popover)',
      },
    },
  },
  plugins: [],
};
