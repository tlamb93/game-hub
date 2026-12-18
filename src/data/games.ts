import { GAME_DATA_SCHEMA, type DeckTier, type GameDataFile, type GameRecord } from './types';
import { isRawInRange } from '../lib/normalize';

/**
 * Game data repository. The UI talks only to this module — never to the JSON directly —
 * so the source can later be swapped (a build-time fetch script, a different file, a CMS export)
 * without touching components.
 */

export const DATA_URL = `${import.meta.env.BASE_URL}data/games.json`;

export class GameDataError extends Error {
  constructor(message: string, public readonly issues: string[] = []) {
    super(message);
    this.name = 'GameDataError';
  }
}

/** Structural validation. Returns a list of human-readable problems (empty = valid). */
export function validateGame(g: GameRecord): string[] {
  const issues: string[] = [];
  const p = (msg: string) => issues.push(`${g.id ?? '<no id>'}: ${msg}`);
  if (!g.id || !/^[a-z0-9-]+$/.test(g.id)) p('id must be a lowercase slug');
  if (!g.title) p('missing title');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(g.dataAsOf ?? '')) p('dataAsOf must be YYYY-MM-DD');
  if (!g.verification?.status) p('missing verification.status');
  if (!Array.isArray(g.critics) || g.critics.length < 3 || g.critics.length > 6) p('critics must list 3–6 outlets');
  g.critics?.forEach((c) => {
    if (!isRawInRange(c.raw, c.scale)) p(`critic ${c.outlet} raw score ${c.raw} outside its scale`);
    if (!/^https:\/\//.test(c.url)) p(`critic ${c.outlet} url must be https`);
  });
  if (!g.community?.reddit || !g.community?.steam) p('community needs reddit and steam paragraphs');
  // Community paragraphs must not smuggle in numeric scores (e.g. "92%" or "8/10").
  for (const k of ['reddit', 'steam'] as const) {
    if (/\b\d{1,3}\s*(%|\/\s*10\b|\/\s*100\b)/.test(g.community?.[k] ?? '')) p(`community.${k} contains a numeric score`);
  }
  if (!g.gameplay?.loops?.length) p('gameplay.loops is empty');
  const m = g.steamDeck?.metrics;
  if (g.steamDeck?.model !== 'LCD') p('steamDeck.model must be LCD');
  if (m) for (const [k, v] of Object.entries(m)) if (!(v >= 0 && v <= 100)) p(`steamDeck.metrics.${k} out of 0–100`);
  if (!g.steamDeck?.proton?.asOf) p('steamDeck.proton.asOf required');
  if (g.progression?.kind !== 'standard' && !('persistentUnlocks' in (g.progression ?? {}))) p('roguelike progression needs persistentUnlocks');
  if (!(g.playtime?.mainHours <= g.playtime?.completionistHours)) p('mainHours should be ≤ completionistHours');
  return issues;
}

export function parseGameData(json: unknown): GameRecord[] {
  const file = json as GameDataFile;
  if (!file || !Array.isArray(file.games)) throw new GameDataError('games.json has no "games" array');
  if (file.schema !== GAME_DATA_SCHEMA) {
    throw new GameDataError(`games.json schema ${file.schema} does not match app schema ${GAME_DATA_SCHEMA}`);
  }
  const ids = new Set<string>();
  const issues: string[] = [];
  for (const g of file.games) {
    if (ids.has(g.id)) issues.push(`duplicate id ${g.id}`);
    ids.add(g.id);
    issues.push(...validateGame(g));
  }
  if (issues.length) {
    // Don't take the whole site down for one bad record in production: log and drop it.
    console.warn('[games] data issues:', issues);
    const bad = new Set(issues.map((i) => i.split(':')[0]));
    return file.games.filter((g) => !bad.has(g.id));
  }
  return file.games;
}

let cache: Promise<{ games: GameRecord[]; disclaimer: string }> | null = null;

export function loadGames(fetcher: typeof fetch = fetch): Promise<{ games: GameRecord[]; disclaimer: string }> {
  cache ??= fetcher(DATA_URL, { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new GameDataError(`Failed to load ${DATA_URL}: HTTP ${r.status}`);
      return r.json();
    })
    .then((json: GameDataFile) => ({ games: parseGameData(json), disclaimer: json.disclaimer }))
    .catch((e) => {
      cache = null; // allow retry
      throw e;
    });
  return cache;
}

// ---------------------------------------------------------------- derived helpers

export const DECK_TIER_ORDER: DeckTier[] = ['S', 'A', 'B', 'C', 'D', 'F'];

export const DECK_TIER_INFO: Record<DeckTier, { label: string; blurb: string; color: string }> = {
  S: { label: 'Flawless', blurb: 'Locked target fps, long battery, zero tinkering', color: 'emerald' },
  A: { label: 'Great', blurb: 'Excellent with minor caveats', color: 'lime' },
  B: { label: 'Good w/ tweaks', blurb: 'Solid at 30–40 fps after a few settings', color: 'yellow' },
  C: { label: 'Compromised', blurb: 'Playable, but with visible compromises', color: 'orange' },
  D: { label: 'Poor', blurb: 'Struggles; only for the determined', color: 'red' },
  F: { label: 'Broken', blurb: 'Does not run acceptably', color: 'rose' },
};

/** Weighted Deck LCD score (0–100). Weights are documented in the README. */
export const DECK_WEIGHTS = { framePacing: 0.3, visualClarity: 0.2, batteryThermals: 0.15, controls: 0.15, lowTinker: 0.2 } as const;

export function deckScore(g: GameRecord): number {
  const m = g.steamDeck.metrics;
  return Math.round(
    (Object.keys(DECK_WEIGHTS) as (keyof typeof DECK_WEIGHTS)[]).reduce((s, k) => s + m[k] * DECK_WEIGHTS[k], 0),
  );
}

export function allTags(games: GameRecord[]): string[] {
  const counts = new Map<string, number>();
  for (const g of games) for (const t of g.classification.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}
