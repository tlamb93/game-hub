/**
 * "Claude's picks": recommendations from Claude based on the whole library, including games
 * that aren't in the hub. Inside Claude only. Cached per library signature so they're only
 * re-asked when ratings change and the user asks again.
 */
import { getSample, type SampleFn } from '../lib/claude';
import { RATING_LEVELS, levelFor, type RatedGame } from '../lib/taste';
import { AiError, extractJson } from './aiGames';

export const AI_PICKS_KEY = 'gamehub_ai_picks_v1';

export interface ClaudePick {
  title: string;
  why: string;
  similarTo: string[];
}

export interface CachedPicks {
  signature: string;
  at: string;
  picks: ClaudePick[];
}

export function buildPicksPrompt(rated: RatedGame[], exclude: string[]): string {
  const lines = RATING_LEVELS.map((l) => {
    const titles = rated.filter((r) => levelFor(r.score) === l.id).map((r) => r.title);
    return titles.length ? `${l.label}: ${titles.join('; ')}` : '';
  }).filter(Boolean);
  return `You recommend video games. Here is a player's library with their ratings:

${lines.join('\n')}

Recommend 10 video games this player has NOT rated and would most likely love. Weigh "Loved it" most, avoid what they marked "Not for me", and mix well-known picks with a few lesser-known ones. Only real, released games.
Do not recommend any of these titles: ${[...rated.map((r) => r.title), ...exclude].join('; ')}

Reply with ONE JSON object only, no prose or code fences:
{"picks": [{"title": "<official title>", "why": "<one or two sentences tied to their taste>", "similarTo": ["<titles from their library it resembles>"]}]}`;
}

export function parsePicks(raw: unknown, rated: RatedGame[]): ClaudePick[] {
  const list = (raw as { picks?: unknown })?.picks;
  if (!Array.isArray(list)) throw new AiError('Claude didn’t return any picks.', 'bad_json');
  const seen = new Set(rated.map((r) => r.title.toLowerCase()));
  const out: ClaudePick[] = [];
  for (const p of list as Record<string, unknown>[]) {
    const title = typeof p?.title === 'string' ? p.title.trim() : '';
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    out.push({
      title,
      why: typeof p.why === 'string' ? p.why : '',
      similarTo: Array.isArray(p.similarTo) ? p.similarTo.filter((x): x is string => typeof x === 'string').slice(0, 3) : [],
    });
  }
  return out.slice(0, 12);
}

export function readCachedPicks(): CachedPicks | null {
  try {
    const v = JSON.parse(localStorage.getItem(AI_PICKS_KEY) ?? 'null');
    return v && Array.isArray(v.picks) ? v : null;
  } catch {
    return null;
  }
}

export async function askClaudeForPicks(rated: RatedGame[], signature: string, opts: { exclude?: string[]; sample?: SampleFn | null } = {}): Promise<CachedPicks> {
  const sample = opts.sample !== undefined ? opts.sample : await getSample();
  if (!sample) throw new AiError('Claude isn’t available here.', 'unavailable');
  let res;
  try {
    res = await sample(buildPicksPrompt(rated, opts.exclude ?? []), { modelTier: 'default', cache: false });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err?.code === 'rate_limited') throw new AiError('Claude is rate-limited for you right now. Try again in a few minutes.', 'rate_limited');
    if (err?.code === 'not_granted') throw new AiError('Permission to ask Claude was not given.', 'not_granted');
    throw new AiError(err?.message || 'Claude couldn’t answer.', err?.code);
  }
  let parsed: unknown;
  try {
    parsed = extractJson(res.text);
  } catch {
    throw new AiError('Claude’s answer wasn’t valid JSON. Try again.', 'bad_json');
  }
  const cached: CachedPicks = { signature, at: new Date().toISOString(), picks: parsePicks(parsed, rated) };
  try {
    localStorage.setItem(AI_PICKS_KEY, JSON.stringify(cached));
  } catch {
    /* fine: picks just aren't cached */
  }
  return cached;
}
