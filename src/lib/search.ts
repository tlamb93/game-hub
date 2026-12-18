import type { DeckTier, GameRecord } from '../data/types';
import { DECK_TIER_INFO, DECK_TIER_ORDER, deckScore } from '../data/games';
import { criticConsensus } from './normalize';

/**
 * Query syntax (all case-insensitive, combinable):
 *   free text          matches title, developer, genres, tags, descriptors, deck tier label
 *   deck:s  deck:a+    Steam Deck LCD tier exactly / at least ("a+" = S or A)
 *   tag:roguelike      exact tag
 *   open:yes|no        open-world only / not open-world
 *   life:forever       longevity class (once | replayable | forever)
 */
export interface ParsedQuery {
  text: string[];
  deck: DeckTier[] | null;
  tags: string[];
  open: boolean | null;
  longevity: string | null;
}

export function parseQuery(input: string): ParsedQuery {
  const out: ParsedQuery = { text: [], deck: null, tags: [], open: null, longevity: null };
  for (const tok of input.toLowerCase().split(/\s+/).filter(Boolean)) {
    const [k, v] = tok.includes(':') ? (tok.split(/:(.*)/s) as [string, string]) : ['', tok];
    if (k === 'deck' || k === 'tier') {
      const letter = v.replace('+', '').toUpperCase() as DeckTier;
      const idx = DECK_TIER_ORDER.indexOf(letter);
      if (idx >= 0) out.deck = v.endsWith('+') ? DECK_TIER_ORDER.slice(0, idx + 1) : [letter];
    } else if (k === 'tag' && v) out.tags.push(v);
    else if (k === 'open' && v) out.open = ['yes', 'y', 'true', '1'].includes(v);
    else if ((k === 'life' || k === 'longevity') && v) out.longevity = v.startsWith('once') ? 'play-once' : v;
    else if (v) out.text.push(v);
  }
  return out;
}

function haystack(g: GameRecord): string {
  const d = g.classification.descriptors;
  return [
    g.title,
    g.developer,
    ...g.classification.genres,
    ...g.classification.tags,
    ...d.feel,
    ...d.mechanics,
    ...d.framing,
    `deck-${g.steamDeck.tier}`,
    DECK_TIER_INFO[g.steamDeck.tier].label,
    g.steamDeck.valveBadge,
    g.progression.kind,
    g.world.archetype,
  ]
    .join(' ')
    .toLowerCase();
}

const hayCache = new WeakMap<GameRecord, string>();

export interface Filters {
  query: string;
  tiers: DeckTier[];
  tags: string[];
}

export function filterGames(games: GameRecord[], f: Filters): GameRecord[] {
  const q = parseQuery(f.query);
  return games.filter((g) => {
    let h = hayCache.get(g);
    if (!h) hayCache.set(g, (h = haystack(g)));
    if (!q.text.every((t) => h!.includes(t))) return false;
    const tiers = q.deck ?? (f.tiers.length ? f.tiers : null);
    if (tiers && !tiers.includes(g.steamDeck.tier)) return false;
    if (q.deck && f.tiers.length && !f.tiers.includes(g.steamDeck.tier)) return false;
    const tags = [...q.tags, ...f.tags];
    if (!tags.every((t) => g.classification.tags.includes(t))) return false;
    if (q.open !== null && g.world.isOpenWorld !== q.open) return false;
    if (q.longevity && g.playtime.longevity !== q.longevity) return false;
    return true;
  });
}

export type SortKey = 'title' | 'critic' | 'deck' | 'year' | 'playtime';

export function sortGames(games: GameRecord[], key: SortKey): GameRecord[] {
  const arr = [...games];
  const by: Record<SortKey, (a: GameRecord, b: GameRecord) => number> = {
    title: (a, b) => a.title.localeCompare(b.title),
    critic: (a, b) => (criticConsensus(b.critics) ?? 0) - (criticConsensus(a.critics) ?? 0),
    deck: (a, b) => deckScore(b) - deckScore(a),
    year: (a, b) => b.releaseYear - a.releaseYear,
    playtime: (a, b) => b.playtime.mainHours - a.playtime.mainHours,
  };
  return arr.sort(by[key]);
}
