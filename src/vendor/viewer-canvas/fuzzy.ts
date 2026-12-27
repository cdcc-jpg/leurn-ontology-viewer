/**
 * Fuzzy matching and recent-item tracking for the command palette.
 */

/** Returns a score >= 0 when `query` fuzzily matches `text`, or -1 when it does not. Higher is better. */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 0;
  const exact = t.indexOf(q);
  if (exact >= 0) {
    const wordStart = exact === 0 || /[\s_\-:#/.]/.test(t[exact - 1]);
    return 100 + (wordStart ? 30 : 0) - exact - (t.length - q.length) * 0.1;
  }
  // Ordered subsequence with bonuses for consecutive and word-start matches.
  let ti = 0;
  let score = 0;
  let streak = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return -1;
    const consecutive = found === ti && streak > 0;
    streak = found === ti ? streak + 1 : 1;
    const boundary = found === 0 || /[\s_\-:#/.]/.test(t[found - 1]) || (text[found] !== text[found].toLowerCase() && found > 0);
    score += 1 + (consecutive ? 2 : 0) + (boundary ? 3 : 0) - (found - ti) * 0.05;
    ti = found + 1;
  }
  return Math.max(score, 0);
}

export interface Searchable {
  id: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

export function rankItems<T extends Searchable>(items: T[], query: string, recents: string[] = []): T[] {
  const q = query.trim();
  if (!q) {
    const byId = new Map(items.map((i) => [i.id, i]));
    const recent = recents.map((id) => byId.get(id)).filter((x): x is T => !!x);
    const rs = new Set(recent.map((r) => r.id));
    return [...recent, ...items.filter((i) => !rs.has(i.id))];
  }
  const scored: Array<{ item: T; s: number; i: number }> = [];
  items.forEach((item, i) => {
    const l = fuzzyScore(q, item.label);
    const sub = Math.max(fuzzyScore(q, item.sublabel ?? ''), fuzzyScore(q, item.keywords ?? '')) - 40;
    const s = Math.max(l >= 0 ? l + 20 : -1, sub >= 0 ? sub : -1);
    if (s < 0) return;
    const r = recents.indexOf(item.id);
    scored.push({ item, s: s + (r >= 0 ? 15 - r : 0), i });
  });
  return scored.sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.item);
}

export function pushRecent(recents: string[], id: string, max = 6): string[] {
  return [id, ...recents.filter((r) => r !== id)].slice(0, max);
}
