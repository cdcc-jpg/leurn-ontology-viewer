/**
 * Pure standalone diagram export utilities:
 * - Crisp XML/SVG serialization honoring PrioryThemeTokens
 * - Browser SVG -> high-DPI PNG Blob rasterizer
 * - Clean Mermaid flowchart TD serializer
 */

import {
  OWL,
  computeOntologyMetrics,
  serializeClassExpression,
  type Literal,
  type Ontology,
} from '@leurn/core';
import { formatCurie } from './curieFormat.js';
import { getBfoCategory } from './entityColors.js';
import type { GraphEdge, GraphNode, StratumBandGeometry } from './layout.js';
import { resolveBfoSigilKind, type PriorySigilKind, type PrioryThemeTokens } from './PriorySemiotics.js';

const IAO_DEFINITION_IRI = 'http://purl.obolibrary.org/obo/IAO_0000115';
const IAO_ELUCIDATION_IRI = 'http://purl.obolibrary.org/obo/IAO_0000600';
const SKOS_DEFINITION_IRI = 'http://www.w3.org/2004/02/skos/core#definition';
const PROV_DEFINITION_IRI = 'http://www.w3.org/ns/prov#definition';
const SKOS_SCOPE_NOTE_IRI = 'http://www.w3.org/2004/02/skos/core#scopeNote';

function isExportDefinitionProp(propIri: string): boolean {
  return (
    propIri === IAO_DEFINITION_IRI ||
    propIri === IAO_ELUCIDATION_IRI ||
    propIri === SKOS_DEFINITION_IRI ||
    propIri === PROV_DEFINITION_IRI
  );
}

function exportLiteralText(val: string | Literal): string {
  return typeof val === 'string' ? val : val.value;
}

export function escapeCsvField(raw: string): string {
  const safe = /^\s*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeMarkdownText(raw: string): string {
  return raw
    .replace(/\r?\n/g, ' ')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, '&#96;')
    .trim();
}

function escapeMarkdownCell(raw: string): string {
  return escapeMarkdownText(raw).replace(/\|/g, '\\|');
}

export interface CleanDiagramSvgOptions {
  tokens: PrioryThemeTokens;
  layoutMode: string;
  title?: string;
  ontology: Ontology;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(raw: string, maxChars: number): string {
  if (raw.length <= maxChars) return raw;
  return `${raw.slice(0, Math.max(1, maxChars - 1))}…`;
}

function escapeMermaidLabel(raw: string): string {
  return raw
    .replace(/"/g, "'")
    .replace(/\r?\n/g, ' ')
    .replace(/[<>\[\](){}|%;]/g, '')
    .trim();
}

function nodeSigilKind(node: GraphNode): PriorySigilKind {
  if (node.type === 'NamedIndividual') return 'ind';
  if (node.type === 'ObjectProperty') return 'proc';
  if (node.type === 'DataProperty') return 'qual';
  return resolveBfoSigilKind(node.bfoCategory && node.bfoCategory !== 'Other' ? node.bfoCategory : node.id);
}

function sigilColorFromTokens(tokens: PrioryThemeTokens, kind: PriorySigilKind): string {
  switch (kind) {
    case 'proc':
      return tokens.sigil.proc;
    case 'role':
      return tokens.sigil.role;
    case 'gdc':
      return tokens.sigil.gdc;
    case 'qual':
      return tokens.sigil.qual;
    case 'ind':
      return tokens.sigil.ind;
    case 'entailed':
      return tokens.accentEntail;
    case 'synthesized':
      return tokens.accentOchre;
    case 'cont':
    default:
      return tokens.sigil.cont;
  }
}

function renderSigilMarkup(kind: PriorySigilKind, x: number, y: number, color: string): string {
  const tx = `translate(${x.toFixed(1)}, ${y.toFixed(1)})`;
  switch (kind) {
    case 'proc':
      return `<g transform="${tx}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3l3 3-3 3M6.5 3l3 3-3 3"/></g>`;
    case 'role':
      return `<g transform="${tx}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"><path d="M6 1.75L10.25 6 6 10.25 1.75 6z"/></g>`;
    case 'gdc':
      return `<g transform="${tx}" fill="none" stroke="${color}" stroke-width="1.35" stroke-linejoin="round"><path d="M6 1.5L10.5 6 6 10.5 1.5 6z"/><circle cx="6" cy="6" r="1.4" fill="${color}" stroke="none"/></g>`;
    case 'qual':
      return `<g transform="${tx}" fill="none" stroke="${color}" stroke-width="1.35"><circle cx="6" cy="6" r="4.25"/><path d="M6 1.75A4.25 4.25 0 0 0 6 10.25z" fill="${color}" stroke="none"/></g>`;
    case 'ind':
      return `<g transform="${tx}"><path d="M6 1.5L10.5 6 6 10.5 1.5 6z" fill="${color}"/></g>`;
    case 'cont':
    default:
      return `<g transform="${tx}"><circle cx="6" cy="6" r="4" fill="${color}"/></g>`;
  }
}

function quantifierSymbol(quantifier?: string): string {
  switch (quantifier) {
    case 'some':
      return '∃';
    case 'only':
      return '∀';
    case 'min':
      return '≥';
    case 'max':
      return '≤';
    case 'exact':
      return '=';
    case 'value':
      return '∋';
    default:
      return '';
  }
}

function edgeBadgeText(edge: GraphEdge): string {
  if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') return '⊑';
  if (edge.type === 'equivalentTo') return '≡';
  if (edge.type === 'disjointWith') return '⊥';
  if (edge.type === 'type') return '∈';
  const q = quantifierSymbol(edge.quantifier);
  if (edge.label && q) return `${q} ${edge.label}`;
  if (edge.label) return edge.label;
  return q;
}

interface Point {
  x: number;
  y: number;
}

function rectAnchorPoint(node: GraphNode, targetCenter: Point): Point {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = targetCenter.x - cx;
  const dy = targetCenter.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };

  const halfW = node.width / 2;
  const halfH = node.height / 2;
  const scaleX = dx !== 0 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const scaleY = dy !== 0 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(scaleX, scaleY);
  return {
    x: cx + dx * t,
    y: cy + dy * t,
  };
}

export function generateCleanDiagramSvg(
  nodes: GraphNode[],
  edges: GraphEdge[],
  bands: StratumBandGeometry[],
  opts: CleanDiagramSvgOptions
): string {
  const { tokens, layoutMode, title, ontology } = opts;
  const pad = 40;
  const titleHeight = title && title.trim() ? 36 : 0;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }

  const showBands = layoutMode === 'strata-2d' && bands.length > 0;
  if (showBands) {
    for (const b of bands) {
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 480;
    maxY = 240;
  }

  const contentW = Math.max(320, maxX - minX);
  const contentH = Math.max(160, maxY - minY);
  const svgW = Math.ceil(contentW + pad * 2);
  const svgH = Math.ceil(contentH + pad * 2 + titleHeight);
  const offsetX = pad - minX;
  const offsetY = pad + titleHeight - minY;

  const nodeMap = new Map<string, GraphNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif">`
  );

  // Defs for arrowheads
  parts.push('<defs>');
  parts.push(
    `<marker id="priory-arrow-sub" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9 z" fill="${tokens.bgSurface1}" stroke="${tokens.borderStrong}" stroke-width="1.2"/></marker>`
  );
  parts.push(
    `<marker id="priory-arrow-prop" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${tokens.accentPrimary}"/></marker>`
  );
  parts.push(
    `<marker id="priory-arrow-entail" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${tokens.accentEntail}"/></marker>`
  );
  parts.push('</defs>');

  // Canvas background
  parts.push(`<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="${tokens.bgCanvas}"/>`);

  // Optional title bar
  if (title && title.trim()) {
    parts.push(
      `<text x="${pad}" y="28" fill="${tokens.textPrimary}" font-size="14" font-weight="600">${escapeXml(title.trim())}</text>`
    );
    parts.push(
      `<line x1="${pad}" y1="38" x2="${svgW - pad}" y2="38" stroke="${tokens.borderSubtle}" stroke-width="1"/>`
    );
  }

  parts.push(`<g transform="translate(${offsetX.toFixed(1)}, ${offsetY.toFixed(1)})">`);

  // Stratum 2D swimlane bands
  if (showBands) {
    const sortedBands = [...bands].sort((a, b) => a.y - b.y);
    for (const band of sortedBands) {
      const bandColor = sigilColorFromTokens(tokens, band.stratum.sigilKind);
      parts.push('<g>');
      parts.push(
        `<rect x="${band.x.toFixed(1)}" y="${band.y.toFixed(1)}" width="${band.width.toFixed(1)}" height="${band.height.toFixed(1)}" rx="2" fill="${bandColor}" fill-opacity="0.06" stroke="${bandColor}" stroke-opacity="0.32" stroke-width="1"/>`
      );
      parts.push(
        `<rect x="${band.x.toFixed(1)}" y="${band.y.toFixed(1)}" width="3" height="${band.height.toFixed(1)}" fill="${bandColor}" fill-opacity="0.72"/>`
      );
      parts.push(
        `<text x="${(band.x + 12).toFixed(1)}" y="${(band.y + 18).toFixed(1)}" fill="${tokens.textPrimary}" font-size="11" font-weight="600">${escapeXml(band.stratum.title)}</text>`
      );
      parts.push(
        `<text x="${(band.x + 12).toFixed(1)}" y="${(band.y + 31).toFixed(1)}" fill="${tokens.textMuted}" font-size="9.5">${escapeXml(band.stratum.shortTag)}</text>`
      );
      parts.push('</g>');
    }
  }

  // Edges layer
  parts.push('<g>');
  for (const edge of edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    const srcCenter: Point = { x: src.x + src.width / 2, y: src.y + src.height / 2 };
    const tgtCenter: Point = { x: tgt.x + tgt.width / 2, y: tgt.y + tgt.height / 2 };

    const start = rectAnchorPoint(src, tgtCenter);
    const end = rectAnchorPoint(tgt, srcCenter);
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    const dx = end.x - start.x;
    const dy = end.y - start.y;

    let d: string;
    if (edge.source === edge.target) {
      const rx = src.x + src.width;
      const ry = src.y + src.height / 2;
      d = `M ${rx.toFixed(1)} ${(ry - 10).toFixed(1)} C ${(rx + 42).toFixed(1)} ${(ry - 34).toFixed(1)}, ${(rx + 42).toFixed(1)} ${(ry + 34).toFixed(1)}, ${rx.toFixed(1)} ${(ry + 10).toFixed(1)}`;
    } else if (Math.abs(dy) >= Math.abs(dx)) {
      const cY1 = start.y + dy * 0.45;
      const cY2 = end.y - dy * 0.45;
      d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${start.x.toFixed(1)} ${cY1.toFixed(1)}, ${end.x.toFixed(1)} ${cY2.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    } else {
      const cX1 = start.x + dx * 0.45;
      const cX2 = end.x - dx * 0.45;
      d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${cX1.toFixed(1)} ${start.y.toFixed(1)}, ${cX2.toFixed(1)} ${end.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    }

    let stroke = tokens.borderStrong;
    let dash = '';
    let markerEnd = 'marker-end="url(#priory-arrow-sub)"';
    let strokeWidth = 1.25;

    if (edge.type === 'disjointWith') {
      stroke = tokens.statusAvoid;
      dash = 'stroke-dasharray="4 3"';
      markerEnd = '';
    } else if (edge.type === 'equivalentTo') {
      stroke = tokens.accentOchre;
      dash = 'stroke-dasharray="5 3"';
      markerEnd = '';
    } else if (edge.type === 'inferredSubClassOf' || edge.isInferred) {
      stroke = tokens.accentEntail;
      dash = 'stroke-dasharray="4 3"';
      markerEnd = 'marker-end="url(#priory-arrow-entail)"';
    } else if (edge.type === 'objectProperty' || edge.type === 'objectPropertyAssertion') {
      stroke = tokens.accentPrimary;
      markerEnd = 'marker-end="url(#priory-arrow-prop)"';
    } else if (edge.type === 'type') {
      stroke = tokens.sigil.ind;
      dash = 'stroke-dasharray="3 2"';
      markerEnd = 'marker-end="url(#priory-arrow-prop)"';
    }

    if (edge.isConstraintViolation) {
      stroke = tokens.statusAvoid;
      strokeWidth = 1.6;
    }

    parts.push(
      `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" ${dash} ${markerEnd}/>`
    );

    const badge = edgeBadgeText(edge);
    if (badge) {
      const labelText = truncateText(badge, 28);
      const labelW = Math.max(18, labelText.length * 5.6 + 8);
      const lx = edge.source === edge.target ? src.x + src.width + 32 : midX;
      const ly = edge.source === edge.target ? src.y + src.height / 2 : midY;
      parts.push(
        `<rect x="${(lx - labelW / 2).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="${labelW.toFixed(1)}" height="16" rx="2" fill="${tokens.bgSurface1}" stroke="${tokens.borderSubtle}" stroke-width="0.75"/>`
      );
      parts.push(
        `<text x="${lx.toFixed(1)}" y="${(ly + 3.2).toFixed(1)}" text-anchor="middle" fill="${edge.isConstraintViolation ? tokens.statusAvoid : tokens.textSecondary}" font-size="9.5" font-weight="500">${escapeXml(labelText)}</text>`
      );
    }
  }
  parts.push('</g>');

  // Nodes layer
  parts.push('<g>');
  for (const node of nodes) {
    const kind = nodeSigilKind(node);
    const sigilColor = sigilColorFromTokens(tokens, kind);
    const curie = formatCurie(ontology, node.id).curie;
    const borderColor = node.isUnsatisfiable
      ? tokens.statusAvoid
      : node.isInferred
        ? tokens.accentEntail
        : tokens.borderStrong;
    const borderDash = node.isDefined ? 'stroke-dasharray="4 2"' : '';

    parts.push(`<g transform="translate(${node.x.toFixed(1)}, ${node.y.toFixed(1)})">`);
    parts.push(
      `<rect x="0" y="0" width="${node.width.toFixed(1)}" height="${node.height.toFixed(1)}" rx="2" fill="${tokens.bgSurface1}" stroke="${borderColor}" stroke-width="1" ${borderDash}/>`
    );
    parts.push(
      `<rect x="0" y="0" width="3" height="${node.height.toFixed(1)}" fill="${sigilColor}"/>`
    );
    parts.push(renderSigilMarkup(kind, 10, 12, sigilColor));

    const maxLabelChars = Math.max(12, Math.floor((node.width - 34) / 6.6));
    const displayLabel = truncateText(node.label || curie, maxLabelChars);
    parts.push(
      `<text x="27" y="22" fill="${tokens.textPrimary}" font-size="12" font-weight="600">${escapeXml(displayLabel)}</text>`
    );

    const maxCurieChars = Math.max(14, Math.floor((node.width - 34) / 5.7));
    const displayCurie = truncateText(curie, maxCurieChars);
    parts.push(
      `<text x="27" y="38" fill="${tokens.textMuted}" font-size="9.5" font-family="ui-monospace, Menlo, monospace">${escapeXml(displayCurie)}</text>`
    );

    if (node.restrictions && node.restrictions.length > 0 && node.height >= 64) {
      const r = node.restrictions[0];
      const q = quantifierSymbol(r.quantifier);
      const summary = truncateText(
        `${r.property}${q ? ` ${q}` : ''} ${r.filler}`.trim(),
        Math.max(14, Math.floor((node.width - 24) / 5.4))
      );
      parts.push(
        `<line x1="8" y1="47" x2="${(node.width - 8).toFixed(1)}" y2="47" stroke="${tokens.borderSubtle}" stroke-width="0.75"/>`
      );
      parts.push(
        `<text x="12" y="60" fill="${tokens.textSecondary}" font-size="9.5">${escapeXml(summary)}</text>`
      );
    }

    parts.push('</g>');
  }
  parts.push('</g>');

  parts.push('</g>');
  parts.push('</svg>');

  return parts.join('\n');
}

export async function exportSvgToPngBlob(svgMarkup: string, scale = 2): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof Blob === 'undefined'
  ) {
    throw new Error('exportSvgToPngBlob requires a browser DOM environment.');
  }

  const MAX_DIM = 8192;
  const MAX_PIXELS = 33_554_432;
  const widthMatch = /width="(\d+(?:\.\d+)?)"/.exec(svgMarkup);
  const heightMatch = /height="(\d+(?:\.\d+)?)"/.exec(svgMarkup);
  const baseWidth = Math.max(1, widthMatch ? Math.ceil(Number(widthMatch[1])) : 1200);
  const baseHeight = Math.max(1, heightMatch ? Math.ceil(Number(heightMatch[1])) : 800);
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 2;
  let effectiveScale = safeScale * Math.min(1, MAX_DIM / (baseWidth * safeScale), MAX_DIM / (baseHeight * safeScale));
  const projectedPixels = baseWidth * effectiveScale * (baseHeight * effectiveScale);
  if (projectedPixels > MAX_PIXELS) {
    effectiveScale *= Math.sqrt(MAX_PIXELS / projectedPixels);
  }
  const canvasWidth = Math.max(1, Math.min(MAX_DIM, Math.floor(baseWidth * effectiveScale)));
  const canvasHeight = Math.max(1, Math.min(MAX_DIM, Math.floor(baseHeight * effectiveScale)));

  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode SVG markup into image.'));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D canvas rendering context.');
    }

    ctx.scale(effectiveScale, effectiveScale);
    ctx.drawImage(img, 0, 0, baseWidth, baseHeight);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to encode canvas to PNG blob.'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function generateMermaidFlowchart(
  nodes: GraphNode[],
  edges: GraphEdge[],
  ontology: Ontology
): string {
  const lines: string[] = ['flowchart TD'];
  const idMap = new Map<string, string>();

  nodes.forEach((node, index) => {
    const safeId = `n${index}`;
    idMap.set(node.id, safeId);
    const curie = formatCurie(ontology, node.id).curie;
    const label = escapeMermaidLabel(node.label || curie);
    if (node.type === 'NamedIndividual') {
      lines.push(`  ${safeId}(["${label}"])`);
    } else if (node.type === 'ObjectProperty' || node.type === 'DataProperty') {
      lines.push(`  ${safeId}{{"${label}"}}`);
    } else {
      lines.push(`  ${safeId}["${label}"]`);
    }
  });

  for (const edge of edges) {
    const srcId = idMap.get(edge.source);
    const tgtId = idMap.get(edge.target);
    if (!srcId || !tgtId) continue;

    if (edge.type === 'subClassOf' || edge.type === 'inferredSubClassOf') {
      lines.push(`  ${srcId} -->|subClassOf| ${tgtId}`);
    } else if (edge.type === 'equivalentTo') {
      lines.push(`  ${srcId} -.->|equivalentTo| ${tgtId}`);
    } else if (edge.type === 'disjointWith') {
      lines.push(`  ${srcId} ---|disjointWith| ${tgtId}`);
    } else if (edge.type === 'type') {
      lines.push(`  ${srcId} -.->|rdf:type| ${tgtId}`);
    } else {
      const rawLabel = edge.label
        ? edge.quantifier
          ? `${quantifierSymbol(edge.quantifier)} ${edge.label}`.trim()
          : edge.label
        : 'rel';
      const safeLabel = escapeMermaidLabel(rawLabel).replace(/\|/g, '/');
      lines.push(`  ${srcId} -->|${safeLabel}| ${tgtId}`);
    }
  }

  return lines.join('\n');
}

interface ExportEntityAnnotations {
  definitions: Map<string, string[]>;
  scopeNotes: Map<string, string[]>;
}

function collectExportAnnotations(ontology: Ontology): ExportEntityAnnotations {
  const definitions = new Map<string, string[]>();
  const scopeNotes = new Map<string, string[]>();
  for (const ax of ontology.getAxioms('AnnotationAssertion')) {
    if (ax.type !== 'AnnotationAssertion') continue;
    const text = exportLiteralText(ax.value).trim();
    if (!text) continue;
    if (isExportDefinitionProp(ax.property)) {
      let list = definitions.get(ax.subject);
      if (!list) {
        list = [];
        definitions.set(ax.subject, list);
      }
      if (!list.includes(text)) list.push(text);
    } else if (ax.property === SKOS_SCOPE_NOTE_IRI) {
      let list = scopeNotes.get(ax.subject);
      if (!list) {
        list = [];
        scopeNotes.set(ax.subject, list);
      }
      if (!list.includes(text)) list.push(text);
    }
  }
  return { definitions, scopeNotes };
}

function exportEntityLabel(ontology: Ontology, iri: string): string {
  const ent = ontology.getEntity(iri);
  return ent?.label?.trim() || formatCurie(ontology, iri).curie;
}

/**
 * Generates an RFC 4180 CSV glossary covering Class, ObjectProperty, DataProperty,
 * and NamedIndividual entities (excluding owl:Thing and owl:Nothing).
 */
export function generateOntologyGlossaryCsv(ontology: Ontology): string {
  const { definitions, scopeNotes } = collectExportAnnotations(ontology);
  const entityTypes = ['Class', 'ObjectProperty', 'DataProperty', 'NamedIndividual'] as const;

  const rows: string[] = [
    'EntityType,Label,CURIE,IRI,BFO_Category,Superclasses,Definition,ScopeNote',
  ];

  const entries: Array<{
    entityType: (typeof entityTypes)[number];
    iri: string;
    label: string;
  }> = [];

  for (const entityType of entityTypes) {
    for (const ent of ontology.getEntities(entityType)) {
      if (ent.iri === OWL.Thing || ent.iri === OWL.Nothing) continue;
      entries.push({
        entityType,
        iri: ent.iri,
        label: exportEntityLabel(ontology, ent.iri),
      });
    }
  }

  entries.sort((a, b) => {
    const typeCmp = a.entityType.localeCompare(b.entityType);
    if (typeCmp !== 0) return typeCmp;
    return a.label.localeCompare(b.label);
  });

  for (const entry of entries) {
    const curie = formatCurie(ontology, entry.iri).curie;
    const bfoCategory = getBfoCategory(entry.iri, false, entry.entityType, ontology);
    const superLabels: string[] = [];
    if (entry.entityType === 'Class') {
      for (const ax of ontology.getSubClassAxioms(entry.iri)) {
        if (ax.superClass.type === 'Class' && ax.superClass.iri !== OWL.Thing) {
          const sLbl = exportEntityLabel(ontology, ax.superClass.iri);
          if (!superLabels.includes(sLbl)) superLabels.push(sLbl);
        }
      }
      superLabels.sort((a, b) => a.localeCompare(b));
    } else if (entry.entityType === 'NamedIndividual') {
      for (const ax of ontology.getAxiomsForEntity(entry.iri)) {
        if (
          ax.type === 'ClassAssertion' &&
          ax.individual === entry.iri &&
          ax.classExpression.type === 'Class' &&
          ax.classExpression.iri !== OWL.Thing
        ) {
          const tLbl = exportEntityLabel(ontology, ax.classExpression.iri);
          if (!superLabels.includes(tLbl)) superLabels.push(tLbl);
        }
      }
      superLabels.sort((a, b) => a.localeCompare(b));
    }

    const defText = (definitions.get(entry.iri) ?? []).join(' | ');
    const noteText = (scopeNotes.get(entry.iri) ?? []).join(' | ');

    rows.push(
      [
        entry.entityType,
        entry.label,
        curie,
        entry.iri,
        bfoCategory,
        superLabels.join('; '),
        defText,
        noteText,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }

  return rows.join('\n');
}

/**
 * Generates a readable Markdown summary of the ontology including metadata,
 * DL expressivity, definition coverage, prefixes, classes glossary, and properties.
 */
export function generateOntologyMarkdownSummary(
  ontology: Ontology,
  title?: string
): string {
  const prefixes = ontology.getPrefixes();
  const { definitions } = collectExportAnnotations(ontology);
  const metrics = computeOntologyMetrics(ontology);

  const classes = ontology
    .getEntities('Class')
    .filter((c) => c.iri !== OWL.Thing && c.iri !== OWL.Nothing)
    .sort((a, b) =>
      exportEntityLabel(ontology, a.iri).localeCompare(exportEntityLabel(ontology, b.iri))
    );

  const definedCount = classes.filter((c) => (definitions.get(c.iri)?.length ?? 0) > 0).length;
  const totalCount = classes.length;
  const coveragePct = totalCount > 0 ? Math.round((definedCount / totalCount) * 100) : 0;

  const heading =
    title && title.trim()
      ? title.trim()
      : ontology.iri
        ? ontology.iri.split(/[#/]/).filter(Boolean).pop() || 'Ontology Summary'
        : 'Ontology Summary';

  const lines: string[] = [];
  lines.push(`# ${escapeMarkdownText(heading)}`);
  lines.push('');
  lines.push(`- **Ontology IRI:** \`${escapeMarkdownText(ontology.iri || 'urn:unnamed')}\``);
  lines.push(`- **DL Expressivity:** \`${escapeMarkdownText(metrics.expressivity)}\``);
  lines.push(
    `- **Definition Coverage:** ${definedCount} / ${totalCount} (${coveragePct}%)`
  );
  lines.push('');

  // Prefixes table
  const prefixEntries = Object.entries(prefixes).sort(([a], [b]) => {
    if (a === '' && b !== '') return -1;
    if (a !== '' && b === '') return 1;
    return a.localeCompare(b);
  });
  if (prefixEntries.length > 0) {
    lines.push('## Prefixes');
    lines.push('');
    lines.push('| Prefix | Namespace IRI |');
    lines.push('| --- | --- |');
    for (const [pfx, ns] of prefixEntries) {
      lines.push(`| \`${escapeMarkdownCell(pfx || ':')}\` | \`${escapeMarkdownCell(ns)}\` |`);
    }
    lines.push('');
  }

  // Classes glossary table
  lines.push('## Classes');
  lines.push('');
  lines.push('| Class | CURIE | Category | Definition |');
  lines.push('| --- | --- | --- | --- |');
  if (classes.length === 0) {
    lines.push('| — | — | — | — |');
  } else {
    for (const cls of classes) {
      const label = escapeMarkdownCell(exportEntityLabel(ontology, cls.iri));
      const curie = escapeMarkdownCell(formatCurie(prefixes, cls.iri).curie);
      const category = escapeMarkdownCell(getBfoCategory(cls.iri, false, 'Class', ontology));
      const def = escapeMarkdownCell((definitions.get(cls.iri) ?? []).join(' / ')) || '—';
      lines.push(`| ${label} | \`${curie}\` | ${category} | ${def} |`);
    }
  }
  lines.push('');

  // Properties table
  const objProps = ontology.getEntities('ObjectProperty').map((p) => ({
    entity: p,
    kind: 'ObjectProperty' as const,
  }));
  const dataProps = ontology.getEntities('DataProperty').map((p) => ({
    entity: p,
    kind: 'DataProperty' as const,
  }));
  const allProps = [...objProps, ...dataProps].sort((a, b) => {
    const typeCmp = a.kind.localeCompare(b.kind);
    if (typeCmp !== 0) return typeCmp;
    return exportEntityLabel(ontology, a.entity.iri).localeCompare(
      exportEntityLabel(ontology, b.entity.iri)
    );
  });

  lines.push('## Properties');
  lines.push('');
  lines.push('| Property | Type | CURIE | Domain | Range |');
  lines.push('| --- | --- | --- | --- | --- |');
  if (allProps.length === 0) {
    lines.push('| — | — | — | — | — |');
  } else {
    for (const { entity, kind } of allProps) {
      const label = escapeMarkdownCell(exportEntityLabel(ontology, entity.iri));
      const curie = escapeMarkdownCell(formatCurie(prefixes, entity.iri).curie);
      const domains: string[] = [];
      const ranges: string[] = [];
      for (const ax of ontology.getAxiomsForEntity(entity.iri)) {
        if (ax.type === 'ObjectPropertyDomain' && ax.property === entity.iri) {
          domains.push(serializeClassExpression(ax.domain, prefixes));
        } else if (ax.type === 'ObjectPropertyRange' && ax.property === entity.iri) {
          ranges.push(serializeClassExpression(ax.range, prefixes));
        } else if (ax.type === 'DataPropertyDomain' && ax.property === entity.iri) {
          domains.push(serializeClassExpression(ax.domain, prefixes));
        } else if (ax.type === 'DataPropertyRange' && ax.property === entity.iri) {
          ranges.push(formatCurie(prefixes, ax.range).curie);
        }
      }
      const domText = domains.length > 0 ? escapeMarkdownCell(domains.join(', ')) : '—';
      const rngText = ranges.length > 0 ? escapeMarkdownCell(ranges.join(', ')) : '—';
      lines.push(`| ${label} | ${kind} | \`${curie}\` | ${domText} | ${rngText} |`);
    }
  }
  lines.push('');

  return lines.join('\n');
}
