import React from 'react';

export const WelcomePreviewGraphic: React.FC = () => {
  return (
    <svg
      data-testid="welcome-preview-graphic"
      viewBox="0 0 320 416"
      role="img"
      aria-label="Animated preview of BFO 2020 stratified 3D decks and OWL 2 axiom inspection"
      className="w-full max-w-[320px] h-auto block select-none"
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      {/* Outer flat workbench preview frame */}
      <rect
        x="1"
        y="1"
        width="318"
        height="414"
        rx="2"
        fill="var(--bg-surface-1)"
        stroke="var(--border-strong)"
        strokeWidth="1"
      />

      {/* Miniature top mode strip */}
      <rect
        x="1"
        y="1"
        width="318"
        height="34"
        fill="var(--bg-surface-2)"
      />
      <line x1="1" y1="35" x2="319" y2="35" stroke="var(--border-subtle)" strokeWidth="1" />

      {/* Left label in top strip */}
      <text
        x="12"
        y="22"
        fontSize="9.5"
        fontWeight="600"
        fill="var(--text-secondary)"
        style={{ letterSpacing: '0.02em' }}
      >
        CONS. FX-204
      </text>

      {/* Miniature mode tabs: DAG | Strata 2D | Strata 3D */}
      <g className="wp-beat-1">
        <rect
          x="130"
          y="9"
          width="42"
          height="18"
          rx="1"
          fill="var(--bg-surface-1)"
          stroke="var(--border-subtle)"
          strokeWidth="1"
        />
        <text
          x="151"
          y="21"
          fontSize="8.5"
          fontWeight="500"
          textAnchor="middle"
          fill="var(--text-secondary)"
        >
          DAG
        </text>

        <rect
          className="wp-tab-2d"
          x="175"
          y="9"
          width="58"
          height="18"
          rx="1"
          fill="var(--bg-surface-1)"
          stroke="var(--border-subtle)"
          strokeWidth="1"
        />
        <text
          className="wp-tab-2d-text"
          x="204"
          y="21"
          fontSize="8.5"
          fontWeight="500"
          textAnchor="middle"
          fill="var(--text-secondary)"
        >
          Strata 2D
        </text>

        <rect
          className="wp-tab-3d"
          x="236"
          y="9"
          width="60"
          height="18"
          rx="1"
          fill="var(--accent-primary)"
          stroke="var(--accent-primary)"
          strokeWidth="1"
        />
        <text
          className="wp-tab-3d-text"
          x="266"
          y="21"
          fontSize="8.5"
          fontWeight="600"
          textAnchor="middle"
          fill="var(--accent-text)"
        >
          Strata 3D
        </text>
      </g>

      {/* Subtle phase dots inside preview header */}
      <g aria-hidden="true">
        <rect x="303" y="13" width="6" height="6" rx="1" fill="var(--accent-ochre)" opacity="0.75" />
      </g>

      {/* Isometric 4-deck BFO 2020 cutaway stack */}
      {/* Deck IV — ICE / GDC */}
      <g className="wp-beat-1">
        <polygon
          points="26,96 244,58 298,84 80,122"
          fill="var(--bg-surface-2)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        <text
          x="42"
          y="98"
          fontSize="7.5"
          fontWeight="600"
          fill="var(--text-muted)"
          style={{ letterSpacing: '0.04em' }}
        >
          IV · ICE
        </text>
        {/* Inspection Record card */}
        <rect
          x="130"
          y="74"
          width="118"
          height="24"
          rx="2"
          fill="var(--bg-surface-1)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        {/* GDC diamond + dot sigil */}
        <path
          d="M 143 81.4 L 147.6 86 L 143 90.6 L 138.4 86 Z"
          fill="none"
          stroke="var(--sigil-gdc-fg)"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <circle cx="143" cy="86" r="1.4" fill="var(--sigil-gdc-fg)" />
        <text x="153" y="88.5" fontSize="9" fontWeight="600" fill="var(--text-primary)">
          Inspection Record
        </text>
      </g>

      {/* Deck III — OCCURRENT */}
      <g className="wp-beat-2">
        <polygon
          points="26,162 244,124 298,150 80,188"
          fill="var(--bg-surface-2)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        <text
          x="42"
          y="164"
          fontSize="7.5"
          fontWeight="600"
          fill="var(--text-muted)"
          style={{ letterSpacing: '0.04em' }}
        >
          III · OCCURRENT
        </text>
        {/* Chemical Synthesis card */}
        <rect
          x="122"
          y="140"
          width="126"
          height="24"
          rx="2"
          fill="var(--bg-surface-1)"
          stroke="var(--sigil-proc-fg)"
          strokeWidth="1.15"
        />
        {/* Process chevrons sigil */}
        <path
          d="M 131.5 148.8 L 135 152 L 131.5 155.2 M 135.3 148.8 L 138.8 152 L 135.3 155.2"
          fill="none"
          stroke="var(--sigil-proc-fg)"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x="145" y="154.5" fontSize="9" fontWeight="600" fill="var(--text-primary)">
          Chemical Synthesis
        </text>
      </g>

      {/* Deck II — ROLE */}
      <g className="wp-beat-2">
        <polygon
          points="26,228 244,190 298,216 80,254"
          fill="var(--bg-surface-2)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        <text
          x="42"
          y="230"
          fontSize="7.5"
          fontWeight="600"
          fill="var(--text-muted)"
          style={{ letterSpacing: '0.04em' }}
        >
          II · ROLE
        </text>
        {/* Manufacturer Role card */}
        <rect
          x="116"
          y="206"
          width="124"
          height="24"
          rx="2"
          fill="var(--bg-surface-1)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        {/* Role hollow diamond sigil */}
        <path
          d="M 129 213.5 L 133.5 218 L 129 222.5 L 124.5 218 Z"
          fill="none"
          stroke="var(--sigil-role-fg)"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <text x="139" y="220.5" fontSize="9" fontWeight="600" fill="var(--text-primary)">
          Manufacturer Role
        </text>
      </g>

      {/* Deck I — MATERIAL */}
      <g className="wp-beat-2">
        <polygon
          points="26,294 244,256 298,282 80,320"
          fill="var(--bg-surface-2)"
          stroke="var(--border-strong)"
          strokeWidth="1"
        />
        <text
          x="42"
          y="296"
          fontSize="7.5"
          fontWeight="600"
          fill="var(--text-muted)"
          style={{ letterSpacing: '0.04em' }}
        >
          I · MATERIAL
        </text>
        {/* Production Batch card (highlighted in beat 2) */}
        <rect
          className="wp-node-sel"
          x="130"
          y="262"
          width="126"
          height="26"
          rx="2"
          fill="var(--sigil-cont-bg)"
          stroke="var(--accent-primary)"
          strokeWidth="1.5"
        />
        {/* Continuant circle sigil */}
        <circle cx="143" cy="275" r="3.6" fill="var(--sigil-cont-fg)" />
        <text x="153" y="274" fontSize="9.2" fontWeight="600" fill="var(--text-primary)">
          Production Batch
        </text>
        <text
          x="153"
          y="283.5"
          fontSize="7.2"
          fill="var(--text-muted)"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          :ProductionBatch
        </text>
      </g>

      {/* Cross-stratum relation connectors (drawn above slabs for clarity) */}
      <g aria-hidden="true">
        {/* IV -> III: isAbout */}
        <line
          x1="186"
          y1="98"
          x2="186"
          y2="138"
          stroke="var(--sigil-gdc-fg)"
          strokeWidth="1.2"
          className="wp-edge-pulse"
        />
        <path
          d="M 183 134 L 186 139 L 189 134"
          fill="none"
          stroke="var(--sigil-gdc-fg)"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="192" y="111" width="38" height="12" rx="1" fill="var(--bg-surface-1)" stroke="var(--border-subtle)" strokeWidth="0.75" />
        <text x="211" y="119.5" fontSize="7" textAnchor="middle" fill="var(--sigil-gdc-fg)" style={{ fontFamily: 'var(--font-mono)' }}>
          isAbout
        </text>

        {/* II -> III: realizedIn */}
        <line
          x1="154"
          y1="206"
          x2="154"
          y2="166"
          stroke="var(--sigil-role-fg)"
          strokeWidth="1.2"
          className="wp-edge-pulse"
        />
        <path
          d="M 151 170 L 154 165 L 157 170"
          fill="none"
          stroke="var(--sigil-role-fg)"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="103" y="180" width="46" height="12" rx="1" fill="var(--bg-surface-1)" stroke="var(--border-subtle)" strokeWidth="0.75" />
        <text x="126" y="188.5" fontSize="7" textAnchor="middle" fill="var(--sigil-role-fg)" style={{ fontFamily: 'var(--font-mono)' }}>
          realizedIn
        </text>

        {/* I -> III: outputOf (sweeps cleanly along right edge) */}
        <path
          d="M 244 262 L 266 262 L 266 152 L 250 152"
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="1.3"
          className="wp-edge-pulse"
        />
        <path
          d="M 254 149 L 249 152 L 254 155"
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="245" y="198" width="42" height="12" rx="1" fill="var(--bg-surface-1)" stroke="var(--border-subtle)" strokeWidth="0.75" />
        <text x="266" y="206.5" fontSize="7" textAnchor="middle" fill="var(--accent-primary)" style={{ fontFamily: 'var(--font-mono)' }}>
          outputOf
        </text>
      </g>

      {/* Bottom miniature flat inspector panel */}
      <g className="wp-beat-3">
        <line x1="1" y1="330" x2="319" y2="330" stroke="var(--border-strong)" strokeWidth="1" />
        <rect x="1" y="331" width="318" height="22" fill="var(--bg-surface-2)" />
        <line x1="1" y1="353" x2="319" y2="353" stroke="var(--border-subtle)" strokeWidth="1" />
        <circle cx="14" cy="342" r="3" fill="var(--sigil-cont-fg)" />
        <text x="23" y="345" fontSize="9" fontWeight="600" fill="var(--text-primary)">
          Production Batch
        </text>
        <text
          x="306"
          y="345"
          fontSize="7.5"
          textAnchor="end"
          fill="var(--text-muted)"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          EquivalentClasses
        </text>

        {/* Flat two-column axiom row */}
        <rect
          className="wp-axiom-row"
          x="10"
          y="361"
          width="300"
          height="42"
          rx="2"
          fill="var(--sigil-proc-bg)"
          stroke="var(--accent-primary)"
          strokeWidth="1"
        />
        <text
          x="20"
          y="378"
          fontSize="10"
          fontWeight="600"
          fill="var(--accent-primary)"
        >
          ≡
        </text>
        <text
          x="34"
          y="377"
          fontSize="8.3"
          fill="var(--text-primary)"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          :InspectedMaterial and
        </text>
        <text
          x="34"
          y="391"
          fontSize="8.3"
          fill="var(--text-primary)"
          style={{ fontFamily: 'var(--font-mono)' }}
        >
          :outputOf some :ChemicalSynthesis
        </text>
      </g>

      {/* Miniature synthetic ghost pointer animating across the 3 beats */}
      <g className="wp-cursor-glide" aria-hidden="true">
        <rect
          className="wp-pulse-ring"
          x="-8"
          y="-8"
          width="16"
          height="16"
          rx="2"
          fill="none"
          stroke="var(--accent-ochre)"
          strokeWidth="1.5"
        />
        <path
          d="M 0 0 L 0 13.5 L 3.4 10.6 L 5.8 15.2 L 7.8 14.2 L 5.4 9.7 L 9.6 9.5 Z"
          fill="var(--text-primary)"
          stroke="var(--bg-surface-1)"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};
