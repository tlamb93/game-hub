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

export function buildResearchPrompt(title: string, today: string): string {
  return `Research the video game "${title}" on the web. Today is ${today}.

Reply with plain-text research notes (NOT JSON), short lines under these headings:
- Identity: official title, developer, publisher, original release year, Steam app id if on Steam, platforms.
- Critic scores: OpenCritic and Metacritic scores, and 2 to 4 major outlet reviews (IGN, GameSpot, PC Gamer, Eurogamer...) with the exact score as published, its scale, and the review URL.
- Players: the Steam user review summary label and the main praise and complaints; the tone on Reddit, how opinion changed over time, controversies.
- Gameplay: core loops, structure (open world or not), side activities, progression system, comparable games.
- Playtime: HowLongToBeat main story, completionist and long-tail hours.
- Steam Deck: Valve's Deck Verified status; how it runs on the original LCD Steam Deck (fps, settings, battery life, issues); the recommended Proton version or native Linux build, with how recent that advice is.

If "${title}" is not a real video game, reply with exactly: NOT A GAME: <one sentence why>.`;
}

const PART_FIELDS = {
  a: 'id, title, developer, publisher, releaseYear, steamAppId, palette, summary, critics, community, gameplay, classification',
  b: 'world, sideActivities, progression, playtime, steamDeck',
} as const;

export function buildSectionPrompt(title: string, today: string, part: 'a' | 'b', notes: string): string {
  return `You are writing part of a data record for "Game Hub", a reference site about video games.
The game: "${title}". Today's date is ${today}.

${notes ? `Research notes gathered from the web just now (prefer these facts over memory):\n"""\n${notes.slice(0, 20000)}\n"""\n` : 'Answer from your own knowledge.'}
The full record follows this TypeScript model (comments explain each field):

\`\`\`ts
${typesSource}
\`\`\`

Write ONLY these fields of GameRecord: ${PART_FIELDS[part]}.
Reply with ONE JSON object holding exactly those fields, nothing else: no prose, no code fences, no comments. Escape any double quote inside a string as \\".
If "${title}" is not a real video game, reply {"error": "<one sentence why>"} instead.

Rules:
${
  part === 'a'
    ? `- "title" is the game's real official title; "id" its lowercase hyphenated slug.
- critics: 3 to 6 real outlets (prefer OpenCritic, Metacritic, IGN, GameSpot, PC Gamer, Eurogamer) with the scores they actually published, on their own scale. Each "url" must be https: the review itself when known ("linkKind": "review"), otherwise the outlet's page for the game ("hub") or a search URL ("search"). Never invent a score; leave an outlet out instead.
- community: one paragraph each for Reddit and Steam on what players praise and criticise, how opinion moved over time, notable controversies. NO numbers, percentages or scores in these paragraphs.
- gameplay.loops: 2 to 4 core loops, each with 2 to 3 comparable games and why.
- classification: 2 to 4 genres, 5 to 10 lowercase tags, 2 to 4 words per descriptor facet.
- palette: two hex colours (#rrggbb) matching the game's art.`
    : `- world, sideActivities, progression and playtime: specific to this game. Use progression.kind "roguelike"/"roguelite" only for run-based games with meta-progression.
- steamDeck: the ORIGINAL Steam Deck LCD only (1280x800, 7 inch), never the OLED. Honest 0 to 100 sub-metrics. "valveBadge" is Valve's current rating; set "overridesValve" true with a reason when your tier disagrees. Concrete pros, cons and workarounds (settings, frame caps, launch options). proton.asOf is the date your Proton advice reflects (YYYY-MM-DD). If the game is not on Steam or Linux, give your best assessment and say so in cons.`
}`;
}

// ---------------------------------------------------------------- parsing & repair

/**
 * Pull one JSON object out of a model reply, repairing the usual slips: code fences, prose
 * around it, citation tags, raw newlines inside strings, unescaped inner quotes, comments,
 * trailing commas, and a reply cut off before its closing brackets.
 */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<\/?(?:cite|antml:cite)[^>]*>/gi, '').replace(/^\uFEFF/, '').trim();
  const candidates: string[] = [cleaned];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fence) candidates.push(fence[1]);
  const a = cleaned.indexOf('{');
  const b = cleaned.lastIndexOf('}');
  if (a >= 0) candidates.push(b > a ? cleaned.slice(a, b + 1) : cleaned.slice(a));
  if (a >= 0) candidates.push(cleaned.slice(a)); // cut-off reply: no closing brace at all
  for (const c of candidates) {
    for (const attempt of [c, () => repairJson(c)]) {
      try {
        const v = JSON.parse(typeof attempt === 'string' ? attempt : attempt());
        if (v && typeof v === 'object') return v;
      } catch {
        /* next */
      }
    }
  }
  throw new Error('Claude did not return JSON.');
}

const VALUE_START = /^\s*(?:"|\{|\[|-?\d|true\b|false\b|null\b)/;

function skipBlank(src: string, j: number): number {
  for (;;) {
    while (j < src.length && /\s/.test(src[j])) j++;
    if (src.startsWith('//', j)) {
      while (j < src.length && src[j] !== '\n') j++;
    } else if (src.startsWith('/*', j)) {
      const end = src.indexOf('*/', j + 2);
      j = end < 0 ? src.length : end + 2;
    } else return j;
  }
}

function closesString(src: string, i: number): boolean {
  const j = skipBlank(src, i + 1);
  const n = src[j];
  if (n === undefined || n === '}' || n === ']') return true;
  if (n !== ':' && n !== ',') return false;
  const k = skipBlank(src, j + 1);
  const rest = src.slice(k, k + 8);
  return k >= src.length || VALUE_START.test(rest) || (n === ',' && /^[}\]]/.test(rest));
}

/** Best-effort JSON repair with a small scanner that knows when it is inside a string. */
export function repairJson(src: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  const stack: string[] = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) {
        out += ch;
        esc = false;
      } else if (ch === '\\') {
        out += ch;
        esc = true;
      } else if (ch === '"') {
        // A real closing quote is followed by } ] or end, or by , / : and then the start of a value.
        // Anything else (the "Ghost", fights...) is a quote inside the text.
        if (closesString(src, i)) {
          out += ch;
          inStr = false;
        } else out += '\\"';
      } else if (ch === '\n') out += '\\n';
      else if (ch === '\r') continue;
      else if (ch === '\t') out += '\\t';
      else if (ch < ' ') continue;
      else out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
    } else if (ch === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 1;
    } else if (ch === ',') {
      const n = src[skipBlank(src, i + 1)] ?? "";
      if (n !== '}' && n !== ']' && n !== '') out += ch;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch === '{' ? '}' : ']');
      out += ch;
    } else if (ch === '}' || ch === ']') {
      if (stack.length && stack[stack.length - 1] === ch) stack.pop();
      out += ch;
    } else out += ch;
  }
  // Close whatever a cut-off reply left open.
  if (inStr) out += '"';
  out = out.replace(/[,:]\s*$/, '');
  while (stack.length) out += stack.pop();
  return out;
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

export type GenPhase = 'research' | 'writing';

export interface GenerateOptions {
  /** chars: text written so far in the current phase. */
  onProgress?: (chars: number, phase?: GenPhase) => void;
  signal?: AbortSignal;
  sample?: SampleFn | null;
  today?: string;
}

export class AiError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    /** Raw reply, for "show details" when something goes wrong. */
    public readonly raw?: string,
  ) {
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

export function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  const err = e as { code?: string; message?: string; text?: string };
  if (err?.code === 'not_granted') return new AiError('Permission to ask Claude was not given.', 'not_granted');
  if (err?.code === 'rate_limited') return new AiError('Claude is rate-limited for you right now. Wait a few minutes and try again.', 'rate_limited');
  if (err?.code === 'cancelled' || (e as Error)?.name === 'AbortError') return new AiError('Cancelled.', 'cancelled');
  if (err?.code === 'refused') return new AiError('Claude declined to write this one.', 'refused');
  return new AiError(err?.message || 'Claude couldn’t answer.', err?.code, err?.text);
}

/** Ask for one JSON object: the platform's JSON mode when available, our tolerant parser either way. */
async function askJson(sample: SampleFn, prompt: string, opts: { signal?: AbortSignal; onText?: (t: string) => void }): Promise<Record<string, unknown>> {
  const o = { modelTier: 'default' as const, signal: opts.signal, onText: opts.onText ? ({ text }: { text: string }) => opts.onText!(text) : undefined };
  let raw = '';
  try {
    if (sample.json) {
      const v = await sample.json(prompt, o);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      raw = JSON.stringify(v);
    } else {
      const res = await sample(prompt, o);
      raw = res.text;
    }
  } catch (e) {
    const err = e as { code?: string; text?: string };
    if (err?.code !== 'invalid_json' || !err.text) throw toAiError(e);
    raw = err.text; // the platform couldn't parse it; our repairer often can
  }
  try {
    return extractJson(raw) as Record<string, unknown>;
  } catch {
    throw new AiError('Claude’s answer wasn’t valid JSON. Try again.', 'bad_json', raw);
  }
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

  // 1. Research on the web, as plain notes (citations can't break anything here).
  let notes = '';
  let sources: { url: string; title: string }[] = [];
  if (webSearch) {
    opts.onProgress?.(0, 'research');
    try {
      const res = await sample(buildResearchPrompt(title, today), {
        webSearch: true,
        modelTier: 'default',
        signal: opts.signal,
        onText: opts.onProgress ? ({ text }) => opts.onProgress!(text.length, 'research') : undefined,
      });
      notes = res.text.replace(/<\/?(?:cite|antml:cite)[^>]*>/gi, '');
      sources = res.sources ?? [];
    } catch (e) {
      const err = toAiError(e);
      if (['not_granted', 'cancelled', 'rate_limited'].includes(err.code ?? '')) throw err;
      notes = ''; // research failed: write from memory instead
    }
    const nag = /^\s*NOT A GAME:\s*(.*)/i.exec(notes);
    if (nag) throw new AiError(nag[1] || `“${title}” doesn’t look like a video game.`, 'not_a_game');
  }

  // 2. Write the two halves of the record in parallel.
  opts.onProgress?.(0, 'writing');
  const lens = [0, 0];
  const progress = (i: number) => (t: string) => {
    lens[i] = t.length;
    opts.onProgress?.(lens[0] + lens[1], 'writing');
  };
  const [a, b] = await Promise.all([
    askJson(sample, buildSectionPrompt(title, today, 'a', notes), { signal: opts.signal, onText: progress(0) }),
    askJson(sample, buildSectionPrompt(title, today, 'b', notes), { signal: opts.signal, onText: progress(1) }),
  ]);
  if (typeof a.error === 'string' && !a.title) throw new AiError(a.error, 'not_a_game');
  const merged = { ...(a.game && typeof a.game === 'object' ? a.game : a), ...(b.game && typeof b.game === 'object' ? b.game : b) } as Record<string, unknown>;
  delete merged.error;
  try {
    return coerceAiRecord({ game: merged, sources: a.sources ?? [] }, title, today, sources);
  } catch (e) {
    throw new AiError((e as Error).message, 'not_a_game');
  }
}
