/**
 * AI-generated game records. When Game Hub runs as a Claude artifact, any game that is not in
 * the curated `games.json` can be written up by Claude — all 10 detail sections — through the
 * artifact's `sample` capability. Records are labelled `ai-generated`, dated, and cached:
 *   1. in the artifact's database (shared, so a game is generated once for everyone), and
 *   2. in this browser's localStorage (offline / no-db fallback).
 */
import typesSource from './types.ts?raw';
import type { CriticScore, DeckTier, GameRecord, MediaItem, ScoreScale } from './types';
import { validateGame } from './games';
import { isRawInRange } from '../lib/normalize';
import { getDb, getSample, type SampleFn } from '../lib/claude';
import { slugify } from './discover';

export const AI_CACHE_KEY = 'gamehub_ai_games_v1';
export const AI_DB_COLLECTION = 'aiGames';

export function localToday(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function aiIdFor(title: string): string {
  return slugify(title) || 'game';
}

// ---------------------------------------------------------------- prompt

export function buildPrompt(title: string, today: string, webSearch: boolean): string {
  return `You are writing a data record for "Game Hub", a reference site about video games.

Write a complete, accurate record for the video game titled: "${title}"

${webSearch ? 'Search the web to check facts that change over time: critic scores and their review URLs, Steam Deck compatibility, the recommended Proton version, recent patches, and playtime figures.' : 'Answer from your own knowledge.'}
Today's date is ${today}.

The record must follow this TypeScript model (comments explain each field):

\`\`\`ts
${typesSource}
\`\`\`

Rules:
- Reply with ONE JSON object only, no prose and no code fences, shaped as:
  {"game": <GameRecord>, "sources": [{"url": "https://...", "title": "..."}]}
- If "${title}" is not a real video game you know, reply {"error": "<one sentence why>"} instead.
- Use the game's real official title in "title". "id" is its lowercase hyphenated slug.
- Omit "media", "verification" and "dataAsOf": the site fills them in.
- critics: 3 to 6 real outlets (prefer OpenCritic, Metacritic, IGN, GameSpot, PC Gamer, Eurogamer) with the scores they actually published on their own scale. Each "url" must be https: the review itself when you know it ("linkKind": "review"), otherwise the outlet's page for the game ("hub") or a search URL ("search"). Never invent a score; leave an outlet out instead.
- community: one paragraph each for Reddit and Steam describing what players praise and criticise, how opinion moved over time, and notable controversies. NO numbers, percentages or scores in these paragraphs.
- gameplay.loops: 2 to 4 core loops, each with 2 to 3 comparable games and why.
- classification: 2 to 4 genres, 5 to 10 lowercase tags, 2 to 4 words per descriptor facet.
- world, sideActivities, progression and playtime: be specific to this game. Choose progression.kind "roguelike"/"roguelite" only for run-based games with meta-progression.
- steamDeck: judge the ORIGINAL Steam Deck LCD model only (1280x800, 7"), never the OLED. Give honest 0 to 100 sub-metrics. "valveBadge" is Valve's current rating; set "overridesValve" true with a reason when your tier disagrees with it. Give concrete pros, cons and workarounds (settings, frame-rate caps, launch options). proton.asOf is the date your Proton advice reflects.
- If the game is not on Steam or Linux, still fill steamDeck with your best assessment and say so in cons.
- palette: two hex colours (#rrggbb) that match the game's art.
- sources: the pages you relied on${webSearch ? ' (from your web search)' : ' (may be empty)'}.`;
}

// ---------------------------------------------------------------- parsing & repair

export function extractJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Claude did not return JSON.');
  return JSON.parse(t.slice(a, b + 1));
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strs = (v: unknown, max = 20): string[] => arr<unknown>(v).map((x) => str(x)).filter(Boolean).slice(0, max);
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? (v as T) : d);
const https = (u: unknown): string | null => (typeof u === 'string' && /^https:\/\/[^\s"<>]+$/.test(u) ? u : null);

const NUMERIC_SCORE = /\b\d{1,3}(?:\.\d)?\s*(?:%|\/\s*10\b|\/\s*100\b|\s*out of\s*(?:10|100)\b)/gi;
export function stripScores(s: string): string {
  return s.replace(NUMERIC_SCORE, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
}

function hex(v: unknown, d: string): string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d;
}

function coerceScale(v: unknown): ScoreScale {
  const s = (v ?? {}) as Record<string, unknown>;
  if (s.kind === 'percent') return { kind: 'percent' };
  if (s.kind === 'letter') return { kind: 'letter' };
  if (s.kind === 'stars') return { kind: 'stars', max: num(s.max, 5) || 5 };
  const max = num(s.max, 100) || 100;
  return s.min != null ? { kind: 'outOf', max, min: num(s.min, 0) } : { kind: 'outOf', max };
}

function coerceCritics(v: unknown, title: string): CriticScore[] {
  const out: CriticScore[] = [];
  for (const c of arr<Record<string, unknown>>(v)) {
    const outlet = str(c?.outlet).trim();
    if (!outlet) continue;
    const scale = coerceScale(c.scale);
    const raw = scale.kind === 'letter' ? str(c.raw).trim().toUpperCase() : num(c.raw, NaN);
    if (!isRawInRange(raw, scale)) continue;
    const url = https(c.url);
    out.push({
      outlet,
      raw,
      scale,
      type: c.type === 'review' ? 'review' : outlet.match(/critic/i) ? 'aggregate' : c.type === 'aggregate' ? 'aggregate' : 'review',
      url: url ?? `https://duckduckgo.com/?q=${encodeURIComponent(`${outlet} ${title} review`)}`,
      linkKind: url ? oneOf(c.linkKind, ['review', 'hub', 'search'] as const, 'review') : 'search',
      ...(c.platform ? { platform: str(c.platform) } : {}),
    });
    if (out.length === 6) break;
  }
  return out;
}

const TIERS: readonly DeckTier[] = ['S', 'A', 'B', 'C', 'D', 'F'];

/** Placeholder art drawn from the record's palette (remote images are blocked in artifacts). */
export function paletteArt(title: string, palette: [string, string], subtitle: string): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const t = esc(title.length > 34 ? `${title.slice(0, 33)}…` : title);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 430"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette[0]}"/><stop offset="1" stop-color="${palette[1]}"/></linearGradient></defs><rect width="920" height="430" fill="url(#g)"/><circle cx="760" cy="90" r="190" fill="#fff" opacity=".08"/><circle cx="120" cy="420" r="230" fill="#000" opacity=".12"/><text x="48" y="330" font-family="system-ui,sans-serif" font-size="58" font-weight="800" fill="#fff">${t}</text><text x="50" y="380" font-family="system-ui,sans-serif" font-size="24" fill="#fff" opacity=".8">${esc(subtitle)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface CoerceResult {
  game: GameRecord;
  issues: string[];
}

/** Turn whatever Claude returned into a safe, renderable GameRecord. Never throws on shape. */
export function coerceAiRecord(raw: unknown, requestedTitle: string, today: string, extraSources: { url: string; title: string }[] = []): CoerceResult {
  const root = (raw ?? {}) as Record<string, unknown>;
  if (typeof root.error === 'string' && !root.game) throw new Error(root.error);
  const g = ((root.game ?? root) as Record<string, unknown>) || {};
  const title = str(g.title).trim() || requestedTitle;
  const id = aiIdFor(title);
  const palette: [string, string] = [hex(arr(g.palette)[0], '#4c1d95'), hex(arr(g.palette)[1], '#db2777')];

  const community = (g.community ?? {}) as Record<string, unknown>;
  const gameplay = (g.gameplay ?? {}) as Record<string, unknown>;
  const cls = (g.classification ?? {}) as Record<string, unknown>;
  const desc = (cls.descriptors ?? {}) as Record<string, unknown>;
  const world = (g.world ?? {}) as Record<string, unknown>;
  const side = (g.sideActivities ?? {}) as Record<string, unknown>;
  const prog = (g.progression ?? {}) as Record<string, unknown>;
  const pt = (g.playtime ?? {}) as Record<string, unknown>;
  const deck = (g.steamDeck ?? {}) as Record<string, unknown>;
  const metrics = (deck.metrics ?? {}) as Record<string, unknown>;
  const proton = (deck.proton ?? {}) as Record<string, unknown>;

  const mainHours = Math.max(0, num(pt.mainHours, 0));
  const completionistHours = Math.max(mainHours, num(pt.completionistHours, mainHours));
  const longTailHours = Math.max(completionistHours, num(pt.longTailHours, completionistHours));

  const sources = [...arr<Record<string, unknown>>(root.sources), ...extraSources]
    .map((s) => ({ url: https(s?.url), title: str(s?.title).trim() }))
    .filter((s): s is { url: string; title: string } => !!s.url)
    .filter((s, i, all) => all.findIndex((o) => o.url === s.url) === i)
    .slice(0, 12)
    .map((s) => ({ url: s.url, title: s.title || new URL(s.url).hostname }));

  const releaseYear = Math.round(num(g.releaseYear, new Date().getFullYear()));
  const developer = str(g.developer, 'Unknown developer');
  const media: MediaItem[] = [
    { src: paletteArt(title, palette, `${developer} · ${releaseYear}`), caption: `${title}: generated cover`, kind: 'key-art', credit: 'Generated placeholder art in the game’s palette' },
  ];

  const isMeta = prog.kind === 'roguelike' || prog.kind === 'roguelite';
  const game: GameRecord = {
    id,
    title,
    developer,
    publisher: str(g.publisher, developer),
    releaseYear,
    ...(num(g.steamAppId, 0) > 0 ? { steamAppId: Math.round(num(g.steamAppId)) } : {}),
    palette,
    summary: str(g.summary),
    dataAsOf: today,
    verification: {
      status: 'ai-generated',
      checkedOn: today,
      notes: `Written by Claude on ${today}${sources.length ? ` using ${sources.length} web source${sources.length > 1 ? 's' : ''}` : ' from its own knowledge'}. Check important facts before relying on them.`,
    },
    critics: coerceCritics(g.critics, title),
    community: {
      reddit: stripScores(str(community.reddit)),
      steam: stripScores(str(community.steam)),
      redditMood: str(community.redditMood, 'Unknown'),
      steamMood: str(community.steamMood, 'Unknown'),
    },
    gameplay: {
      playsLike: str(gameplay.playsLike),
      elevatorPitch: str(gameplay.elevatorPitch),
      loops: arr<Record<string, unknown>>(gameplay.loops)
        .slice(0, 5)
        .map((l) => ({
          loop: str(l?.loop),
          description: str(l?.description),
          comparables: arr<Record<string, unknown>>(l?.comparables)
            .slice(0, 4)
            .map((c) => ({ title: str(c?.title), why: str(c?.why) }))
            .filter((c) => c.title),
        }))
        .filter((l) => l.loop),
    },
    classification: {
      genres: strs(cls.genres, 6),
      tags: strs(cls.tags, 12).map((t) => t.toLowerCase()),
      descriptors: { feel: strs(desc.feel, 6), mechanics: strs(desc.mechanics, 6), framing: strs(desc.framing, 6) },
    },
    world: {
      opennessScore: clamp(num(world.opennessScore, 50)),
      structure: oneOf(world.structure, ['linear', 'level-based', 'hub-based', 'metroidvania', 'semi-open', 'open-world', 'run-based'] as const, 'semi-open'),
      isOpenWorld: world.isOpenWorld === true,
      archetype: oneOf(world.archetype, ['sandbox', 'checklist', 'systemic', 'hub-based', 'guided-open', 'none'] as const, 'none'),
      summary: str(world.summary),
      freedomNotes: str(world.freedomNotes),
    },
    sideActivities: {
      presence: oneOf(side.presence, ['none', 'light', 'moderate', 'heavy'] as const, 'light'),
      variety: clamp(num(side.variety, 40)),
      summary: str(side.summary),
      activities: arr<Record<string, unknown>>(side.activities)
        .slice(0, 12)
        .map((a) => ({
          name: str(a?.name),
          rewards: arr<unknown>(a?.rewards).filter((r): r is 'mechanical' => ['mechanical', 'stat-gear', 'cosmetic', 'narrative', 'currency', 'none'].includes(r as string)),
          ...(a?.note ? { note: str(a.note) } : {}),
        }))
        .filter((a) => a.name),
    },
    progression: isMeta
      ? {
          kind: prog.kind as 'roguelike' | 'roguelite',
          persistentUnlocks: strs(prog.persistentUnlocks, 12),
          powerCreep: oneOf(prog.powerCreep, ['none', 'low', 'moderate', 'high'] as const, 'moderate'),
          summary: str(prog.summary),
        }
      : {
          kind: 'standard',
          models: arr<unknown>(prog.models).filter((m): m is 'leveling' => ['leveling', 'skill-tree', 'build-crafting', 'gear-scaling', 'ability-gating', 'static', 'none'].includes(m as string)),
          summary: str(prog.summary),
          ...(prog.respec ? { respec: str(prog.respec) } : {}),
        },
    playtime: {
      mainHours,
      completionistHours,
      longTailHours,
      longevity: oneOf(pt.longevity, ['play-once', 'replayable', 'forever'] as const, 'play-once'),
      note: str(pt.note),
    },
    steamDeck: {
      model: 'LCD',
      tier: oneOf(String(deck.tier ?? '').toUpperCase(), TIERS, 'C'),
      valveBadge: oneOf(deck.valveBadge, ['Verified', 'Playable', 'Unsupported', 'Unknown'] as const, 'Unknown'),
      overridesValve: deck.overridesValve === true,
      ...(deck.overrideReason ? { overrideReason: str(deck.overrideReason) } : {}),
      metrics: {
        framePacing: clamp(num(metrics.framePacing, 50)),
        visualClarity: clamp(num(metrics.visualClarity, 50)),
        batteryThermals: clamp(num(metrics.batteryThermals, 50)),
        controls: clamp(num(metrics.controls, 50)),
        lowTinker: clamp(num(metrics.lowTinker, 50)),
      },
      targetFps: str(deck.targetFps, 'Unknown'),
      batteryHours: str(deck.batteryHours, 'Unknown'),
      pros: strs(deck.pros, 8),
      cons: strs(deck.cons, 8),
      workarounds: strs(deck.workarounds, 8),
      proton: {
        recommended: str(proton.recommended, 'Proton Experimental'),
        asOf: /^\d{4}-\d{2}(-\d{2})?$/.test(str(proton.asOf)) ? str(proton.asOf) : today,
        ...(proton.note ? { note: str(proton.note) } : {}),
      },
    },
    media,
    sources,
  };

  if (!game.summary && !game.gameplay.loops.length && !game.critics.length) throw new Error('Claude’s answer was missing almost every section.');
  return { game, issues: validateGame(game) };
}

// ---------------------------------------------------------------- cache

function readLocal(): Record<string, GameRecord> {
  try {
    const v = JSON.parse(localStorage.getItem(AI_CACHE_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function writeLocal(map: Record<string, GameRecord>) {
  try {
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* storage full or blocked: the db copy still works */
  }
}

function isRecord(v: unknown): v is GameRecord {
  const g = v as GameRecord;
  return !!g && typeof g.id === 'string' && typeof g.title === 'string' && Array.isArray(g.critics) && !!g.steamDeck && Array.isArray(g.media);
}

/** All cached AI records: local first, then merged with the shared database. */
export async function loadAiGames(): Promise<GameRecord[]> {
  const map = readLocal();
  const db = await getDb();
  if (db) {
    try {
      const snap = await Promise.race([db.collection(AI_DB_COLLECTION).get(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 10_000))]);
      for (const d of snap.docs) {
        const v = (d.data() as { record?: unknown })?.record;
        if (isRecord(v) && (!map[v.id] || map[v.id].dataAsOf <= v.dataAsOf)) map[v.id] = v;
      }
      writeLocal(map);
    } catch {
      /* offline or no access: use local copies */
    }
  }
  return Object.values(map).filter(isRecord);
}

export async function saveAiGame(game: GameRecord): Promise<void> {
  const map = readLocal();
  map[game.id] = game;
  writeLocal(map);
  const db = await getDb();
  if (db) {
    try {
      await db.doc(`${AI_DB_COLLECTION}/${game.id}`).set({ record: game, savedAt: new Date().toISOString() });
    } catch {
      /* viewers without write access keep the local copy */
    }
  }
}

export async function deleteAiGame(id: string): Promise<void> {
  const map = readLocal();
  delete map[id];
  writeLocal(map);
  const db = await getDb();
  if (db) {
    try {
      await db.doc(`${AI_DB_COLLECTION}/${id}`).delete();
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------- generation

export type AiAvailability = 'available' | 'unavailable';

export async function aiAvailability(): Promise<AiAvailability> {
  return (await getSample()) ? 'available' : 'unavailable';
}

export interface GenerateOptions {
  onProgress?: (chars: number) => void;
  signal?: AbortSignal;
  sample?: SampleFn | null;
  today?: string;
}

export class AiError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message);
    this.name = 'AiError';
  }
}

const inflight = new Map<string, Promise<CoerceResult>>();

export function generateAiGame(title: string, opts: GenerateOptions = {}): Promise<CoerceResult> {
  const key = aiIdFor(title);
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = run(title, opts).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function run(title: string, opts: GenerateOptions): Promise<CoerceResult> {
  const sample = opts.sample !== undefined ? opts.sample : await getSample();
  if (!sample) throw new AiError('Claude isn’t available here. Open Game Hub inside Claude to generate profiles.', 'unavailable');
  const today = opts.today ?? localToday();
  let webSearch = false;
  try {
    webSearch = !!(await sample.limits?.())?.webSearch;
  } catch {
    webSearch = false;
  }
  let res;
  try {
    res = await sample(buildPrompt(title, today, webSearch), {
      webSearch,
      modelTier: 'default',
      signal: opts.signal,
      onText: opts.onProgress ? ({ text }) => opts.onProgress!(text.length) : undefined,
    });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err?.code === 'not_granted') throw new AiError('Permission to ask Claude was not given.', 'not_granted');
    if (err?.code === 'rate_limited') throw new AiError('Claude is rate-limited for you right now. Wait a few minutes and try again.', 'rate_limited');
    if ((e as Error)?.name === 'AbortError') throw new AiError('Cancelled.', 'aborted');
    throw new AiError(err?.message || 'Claude couldn’t answer.', err?.code);
  }
  if (res.truncated) throw new AiError('Claude’s answer was cut off before it finished. Try again.', 'truncated');
  let parsed: unknown;
  try {
    parsed = extractJson(res.text);
  } catch {
    throw new AiError('Claude’s answer wasn’t valid JSON. Try again.', 'bad_json');
  }
  try {
    return coerceAiRecord(parsed, title, today, res.sources ?? []);
  } catch (e) {
    throw new AiError((e as Error).message, 'not_a_game');
  }
}
