/**
 * Personal ratings → taste profile → recommendations. Pure functions, no I/O.
 *
 * Ratings use four quick levels stored on the 0–100 personal scale (PersonalRating.score):
 *   Loved 100 · Liked 75 · Okay 50 · Not for me 15
 * Each rated game contributes its features (tags, genres, descriptors, structure, progression,
 * longevity, loop comparables) with weight (score − 50) / 50, so loves pull hard, "okay" is
 * neutral and dislikes push away. Unrated games are ranked by how well their features line up.
 */
import type { GameRecord } from '../data/types';
import type { PersonalRating } from './storage/schema';

export type RatingLevel = 'loved' | 'liked' | 'okay' | 'disliked';

export const RATING_LEVELS: { id: RatingLevel; label: string; short: string; score: number; key: string }[] = [
  { id: 'loved', label: 'Loved it', short: 'Loved', score: 100, key: '1' },
  { id: 'liked', label: 'Liked it', short: 'Liked', score: 75, key: '2' },
  { id: 'okay', label: 'It was okay', short: 'Okay', score: 50, key: '3' },
  { id: 'disliked', label: 'Not for me', short: 'Not for me', score: 15, key: '4' },
];

export function levelFor(score: number): RatingLevel {
  if (score >= 88) return 'loved';
  if (score >= 63) return 'liked';
  if (score >= 33) return 'okay';
  return 'disliked';
}

export function weightFor(score: number): number {
  const w = (score - 50) / 50;
  return w < 0 ? w * 0.7 : w; // dislikes count a little less than loves
}

export const MIN_RATINGS_FOR_RECS = 3;

// ---------------------------------------------------------------- features

const norm = (s: string) => s.toLowerCase().trim();

/** Feature → weight for one game. Comparables use normalised titles so they can match other games. */
export function featuresOf(g: GameRecord): Map<string, number> {
  const f = new Map<string, number>();
  const add = (k: string, w: number) => f.set(k, Math.max(f.get(k) ?? 0, w));
  for (const t of g.classification.tags) add(`tag:${norm(t)}`, 1);
  for (const t of g.classification.genres) add(`genre:${norm(t)}`, 1.2);
  for (const t of g.classification.descriptors.feel) add(`feel:${norm(t)}`, 0.7);
  for (const t of g.classification.descriptors.mechanics) add(`mech:${norm(t)}`, 0.8);
  for (const t of g.classification.descriptors.framing) add(`frame:${norm(t)}`, 0.5);
  add(`struct:${g.world.structure}`, 0.8);
  if (g.world.isOpenWorld) add(`arch:${g.world.archetype}`, 0.6);
  add(`prog:${g.progression.kind}`, 0.7);
  add(`life:${g.playtime.longevity}`, 0.5);
  for (const l of g.gameplay.loops) for (const c of l.comparables) add(`like:${norm(c.title)}`, 0.9);
  return f;
}

const LABEL: Record<string, string> = { tag: '', genre: '', feel: '', mech: '', frame: '', struct: '', arch: 'open world: ', prog: '', life: '' };
const PROG_LABEL: Record<string, string> = { roguelike: 'roguelike runs', roguelite: 'roguelite runs', standard: 'steady progression' };
const LIFE_LABEL: Record<string, string> = { 'play-once': 'play-once stories', replayable: 'replayable games', forever: 'forever games' };

export function featureLabel(k: string): string | null {
  const [kind, ...rest] = k.split(':');
  const v = rest.join(':');
  if (kind === 'like') return null;
  if (kind === 'prog') return PROG_LABEL[v] ?? v;
  if (kind === 'life') return LIFE_LABEL[v] ?? v;
  if (kind === 'struct') return v.replace('-', ' ');
  return `${LABEL[kind] ?? ''}${v.replace(/-/g, ' ')}`;
}

/** Merge features that read the same ("roguelite" tag and genre, "open-world" vs "open world"). */
function dedupeLabels<T>(items: [string, T][]): [string, T][] {
  const seen = new Set<string>();
  return items.filter(([label]) => {
    const k = label.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------- profile

export interface RatedGame {
  id: string;
  title: string;
  score: number;
  game?: GameRecord;
}

export function ratedGames(ratings: Record<string, PersonalRating>, games: GameRecord[]): RatedGame[] {
  const byId = new Map(games.map((g) => [g.id, g]));
  return Object.entries(ratings)
    .filter(([, r]) => r && typeof r.score === 'number')
    .map(([id, r]) => {
      const game = byId.get(id);
      return { id, title: game?.title ?? r.title ?? id, score: r.score, game, updatedAt: r.updatedAt };
    })
    .sort((a, b) => b.score - a.score || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .map(({ updatedAt: _u, ...r }) => r);
}

export interface TasteProfile {
  weights: Map<string, number>;
  /** Normalised titles of rated games → weight, for comparable matching. */
  titleWeights: Map<string, number>;
  count: number;
}

export function buildProfile(rated: RatedGame[]): TasteProfile {
  const weights = new Map<string, number>();
  const titleWeights = new Map<string, number>();
  for (const r of rated) {
    const w = weightFor(r.score);
    titleWeights.set(norm(r.title), w);
    if (!r.game || w === 0) continue;
    const f = featuresOf(r.game);
    const scale = 1 / Math.sqrt(f.size || 1);
    for (const [k, v] of f) weights.set(k, (weights.get(k) ?? 0) + w * v * scale);
  }
  return { weights, titleWeights, count: rated.length };
}

/** Top liked features, for "Your taste" chips. */
export function topTraits(p: TasteProfile, n = 8): { label: string; weight: number }[] {
  const merged = new Map<string, number>();
  for (const [k, w] of p.weights) {
    const label = featureLabel(k);
    if (w > 0 && label) merged.set(label.toLowerCase(), (merged.get(label.toLowerCase()) ?? 0) + w);
  }
  return dedupeLabels([...merged.entries()])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([label, weight]) => ({ label, weight }));
}

// ---------------------------------------------------------------- recommendations

export interface Recommendation {
  game: GameRecord;
  /** 0–100 match. */
  match: number;
  reasons: string[];
  /** Rated games it most resembles. */
  because: string[];
}

function similarity(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  for (const [k, v] of a) dot += v * (b.get(k) ?? 0);
  return dot / Math.sqrt((a.size || 1) * (b.size || 1));
}

export function recommend(games: GameRecord[], ratings: Record<string, PersonalRating>, limit = 12): Recommendation[] {
  const rated = ratedGames(ratings, games);
  if (rated.length < MIN_RATINGS_FOR_RECS) return [];
  const profile = buildProfile(rated);
  const ratedIds = new Set(rated.map((r) => r.id));
  const ratedTitles = new Set(rated.map((r) => norm(r.title)));
  const positives = rated.filter((r) => r.game && weightFor(r.score) > 0);
  const posFeatures = positives.map((r) => ({ r, f: featuresOf(r.game!) }));

  const scored = games
    .filter((g) => !ratedIds.has(g.id) && !ratedTitles.has(norm(g.title)))
    .map((g) => {
      const f = featuresOf(g);
      const scale = 1 / Math.sqrt(f.size || 1);
      let raw = 0;
      const contrib: [string, number][] = [];
      for (const [k, v] of f) {
        const w = profile.weights.get(k) ?? 0;
        raw += w * v * scale;
        if (w > 0) contrib.push([k, w * v]);
      }
      // Direct links: the candidate names a game you rated as a comparable, or vice versa.
      const because = new Set<string>();
      for (const l of g.gameplay.loops)
        for (const c of l.comparables) {
          const w = profile.titleWeights.get(norm(c.title));
          if (w) {
            raw += 0.6 * w;
            if (w > 0) because.add(c.title);
          }
        }
      for (const { r, f: pf } of posFeatures) if (pf.has(`like:${norm(g.title)}`)) {
        raw += 0.6 * weightFor(r.score);
        because.add(r.title);
      }
      // Fill "because" with the most similar positively rated games.
      posFeatures
        .map(({ r, f: pf }) => ({ t: r.title, s: similarity(f, pf) * weightFor(r.score) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 2)
        .forEach((x) => x.s > 0.08 && because.add(x.t));
      const reasons = contrib
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => featureLabel(k)?.toLowerCase())
        .filter((x): x is string => !!x)
        .filter((x, i, all) => all.indexOf(x) === i)
        .slice(0, 3);
      return { game: g, raw, reasons, because: [...because].slice(0, 3) };
    })
    .filter((x) => x.raw > 0)
    .sort((a, b) => b.raw - a.raw);

  // Map raw scores to a readable 0–100 match: the best fit lands in the 90s.
  const top = scored[0]?.raw ?? 1;
  return scored.slice(0, limit).map((x) => ({
    game: x.game,
    match: Math.max(1, Math.min(99, Math.round(40 + 55 * (x.raw / top) ** 0.8))),
    reasons: x.reasons,
    because: x.because,
  }));
}

/**
 * Games that loved/liked titles point to (their loop comparables) but that aren't in the hub.
 * Free and offline; in Claude each one can be written up on demand.
 */
export function comparableSuggestions(games: GameRecord[], ratings: Record<string, PersonalRating>, limit = 10): { title: string; because: string[]; why: string }[] {
  const rated = ratedGames(ratings, games);
  const known = new Set([...games.map((g) => norm(g.title)), ...rated.map((r) => norm(r.title))]);
  const out = new Map<string, { title: string; because: Set<string>; why: string; score: number }>();
  for (const r of rated) {
    const w = weightFor(r.score);
    if (!r.game || w <= 0) continue;
    for (const l of r.game.gameplay.loops)
      for (const c of l.comparables) {
        const k = norm(c.title);
        if (known.has(k)) continue;
        const e = out.get(k) ?? { title: c.title, because: new Set<string>(), why: c.why, score: 0 };
        e.because.add(r.title);
        e.score += w;
        out.set(k, e);
      }
  }
  return [...out.values()]
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map((e) => ({ title: e.title, because: [...e.because], why: e.why }));
}

/** Stable key for a library, so Claude's picks can be cached until ratings change. */
export function librarySignature(ratings: Record<string, PersonalRating>): string {
  return Object.entries(ratings)
    .map(([id, r]) => `${id}:${levelFor(r.score)}`)
    .sort()
    .join('|');
}
