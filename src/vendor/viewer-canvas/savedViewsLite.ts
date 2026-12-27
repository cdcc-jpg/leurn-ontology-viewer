/**
 * Minimal browser-local saved view types and JSON-safe localStorage helpers
 * for read-only viewer tab persistence.
 */

export type SavedViewLayoutMode =
  | 'dag-tb'
  | 'dag-lr'
  | 'radial'
  | 'strata-2d'
  | 'cutaway-25d';

export interface SavedViewLiteSnapshot {
  canvasScope: 'full' | 'subgraph' | 'gravity';
  layoutMode: SavedViewLayoutMode;
  selectedEntityIri: string | null;
  hops?: number;
  transform?: { x: number; y: number; zoom: number };
  showIndividuals?: boolean;
  showDetails?: boolean;
  showDisjointness?: boolean;
  edgePhysicsEnabled?: boolean;
}

export interface SavedViewLite {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  snapshot: SavedViewLiteSnapshot;
}

const VALID_SCOPES = new Set<SavedViewLiteSnapshot['canvasScope']>([
  'full',
  'subgraph',
  'gravity',
]);

const VALID_LAYOUTS = new Set<SavedViewLayoutMode>([
  'dag-tb',
  'dag-lr',
  'radial',
  'strata-2d',
  'cutaway-25d',
]);

export function loadSavedViewsLite(storageKey: string): SavedViewLite[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedViewLite[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const snap = obj.snapshot as Record<string, unknown> | undefined;
      if (!id || !name || !snap || typeof snap !== 'object') continue;
      if (
        !VALID_SCOPES.has(snap.canvasScope as SavedViewLiteSnapshot['canvasScope']) ||
        !VALID_LAYOUTS.has(snap.layoutMode as SavedViewLayoutMode)
      ) {
        continue;
      }
      out.push({
        id,
        name,
        ...(typeof obj.description === 'string' && obj.description.trim()
          ? { description: obj.description.trim() }
          : {}),
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : 0,
        updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : 0,
        snapshot: {
          canvasScope: snap.canvasScope as SavedViewLiteSnapshot['canvasScope'],
          layoutMode: snap.layoutMode as SavedViewLayoutMode,
          selectedEntityIri:
            typeof snap.selectedEntityIri === 'string' ? snap.selectedEntityIri : null,
          ...(typeof snap.hops === 'number' ? { hops: snap.hops } : {}),
          ...(typeof snap.showIndividuals === 'boolean'
            ? { showIndividuals: snap.showIndividuals }
            : {}),
          ...(typeof snap.showDetails === 'boolean' ? { showDetails: snap.showDetails } : {}),
          ...(typeof snap.showDisjointness === 'boolean'
            ? { showDisjointness: snap.showDisjointness }
            : {}),
          ...(typeof snap.edgePhysicsEnabled === 'boolean'
            ? { edgePhysicsEnabled: snap.edgePhysicsEnabled }
            : {}),
        },
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function persistSavedViewsLite(storageKey: string, views: SavedViewLite[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(views));
  } catch {
    // Ignore storage quota errors in read-only browser mode.
  }
}

export function createSavedViewLite(
  name: string,
  snapshot: SavedViewLiteSnapshot,
  description?: string
): SavedViewLite {
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 7);
  return {
    id: `view_${now.toString(36)}_${rand}`,
    name: name.trim() || 'Saved View',
    ...(description?.trim() ? { description: description.trim() } : {}),
    createdAt: now,
    updatedAt: now,
    snapshot: { ...snapshot },
  };
}
