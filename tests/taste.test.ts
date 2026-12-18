import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GameDataFile, GameRecord } from '../src/data/types';
import { buildPicksPrompt, parsePicks, askClaudeForPicks, readCachedPicks } from '../src/data/aiPicks';
import type { SampleFn } from '../src/lib/claude';
import { comparableSuggestions, levelFor, librarySignature, ratedGames, recommend, topTraits, buildProfile, RATING_LEVELS, weightFor } from '../src/lib/taste';
import type { PersonalRating } from '../src/lib/storage/schema';
import { mergeStates } from '../src/lib/storage/transfer';
import { createDefaultState } from '../src/lib/storage/schema';

const games = (JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/games.json'), 'utf8')) as GameDataFile).games as GameRecord[];
const r = (score: number, title?: string): PersonalRating => ({ score, updatedAt: '2026-12-18T00:00:00Z', ...(title ? { title } : {}) });

describe('rating levels', () => {
  it('round-trips each level and maps old 0–100 scores sensibly', () => {
    for (const l of RATING_LEVELS) expect(levelFor(l.score)).toBe(l.id);
    expect(levelFor(95)).toBe('loved');
    expect(levelFor(70)).toBe('liked');
    expect(levelFor(40)).toBe('okay');
    expect(levelFor(0)).toBe('disliked');
    expect(weightFor(100)).toBe(1);
    expect(weightFor(50)).toBe(0);
    expect(weightFor(15)).toBeLessThan(0);
  });
});

describe('recommendations', () => {
  it('need at least three ratings', () => {
    expect(recommend(games, { hades: r(100), 'dead-cells': r(100) })).toEqual([]);
  });

  it('roguelite fans get roguelites first, never already-rated games', () => {
    const ratings = { hades: r(100), 'dead-cells': r(100), 'cyberpunk-2077': r(15) };
    const recs = recommend(games, ratings);
    expect(recs.length).toBeGreaterThan(3);
    const ids = recs.map((x) => x.game.id);
    expect(ids).not.toContain('hades');
    expect(ids).not.toContain('cyberpunk-2077');
    const top3 = recs.slice(0, 3).map((x) => x.game.progression.kind);
    expect(top3.filter((k) => k !== 'standard').length).toBeGreaterThanOrEqual(2);
    expect(recs[0].match).toBeGreaterThan(recs[recs.length - 1].match - 1);
    expect(recs[0].reasons.length).toBeGreaterThan(0);
    for (const x of recs) expect(x.match).toBeGreaterThan(0);
  });

  it('open-world RPG fans get open-world RPGs over roguelites', () => {
    const ratings = { 'elden-ring': r(100), 'witcher-3': r(100), 'balatro': r(15), 'vampire-survivors': r(15) };
    const recs = recommend(games, ratings);
    const top3 = recs.slice(0, 3).map((x) => x.game);
    expect(top3.some((g) => g.world.isOpenWorld)).toBe(true);
    expect(top3.filter((g) => g.classification.genres.some((x) => /rpg/i.test(x))).length).toBeGreaterThanOrEqual(2);
    expect(top3.map((g) => g.progression.kind)).not.toContain('roguelite');
  });

  it('explains matches with liked games', () => {
    const recs = recommend(games, { hades: r(100), 'hollow-knight': r(100), 'stardew-valley': r(75) });
    expect(recs.some((x) => x.because.length > 0)).toBe(true);
  });

  it('keeps titles for games outside the hub', () => {
    const list = ratedGames({ 'outer-wilds': r(100, 'Outer Wilds'), hades: r(75) }, games);
    expect(list[0]).toMatchObject({ id: 'outer-wilds', title: 'Outer Wilds', game: undefined });
    expect(list[1].game?.id).toBe('hades');
  });

  it('suggests comparables outside the hub, not ones already rated or in it', () => {
    const ratings = { hades: r(100), 'slay-the-spire': r(100), balatro: r(75) };
    const s = comparableSuggestions(games, ratings);
    const hubTitles = new Set(games.map((g) => g.title.toLowerCase()));
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) expect(hubTitles.has(x.title.toLowerCase())).toBe(false);
    expect(s[0].because.length).toBeGreaterThan(0);
  });

  it('builds readable taste traits', () => {
    const traits = topTraits(buildProfile(ratedGames({ hades: r(100), 'dead-cells': r(100) }, games)));
    expect(traits.length).toBeGreaterThan(0);
    expect(traits.every((t) => !t.label.includes(':'))).toBe(true);
  });

  it('library signature changes only when a level changes', () => {
    expect(librarySignature({ a: r(100) })).toBe(librarySignature({ a: r(96) }));
    expect(librarySignature({ a: r(100) })).not.toBe(librarySignature({ a: r(75) }));
  });
});

describe('ratings in saved data', () => {
  it('merge keeps the newer rating and its title', () => {
    const a = { ...createDefaultState(), ratings: { x: { score: 15, updatedAt: '2026-01-01T00:00:00Z', title: 'X' } } };
    const b = { ...createDefaultState(), ratings: { x: { score: 100, updatedAt: '2026-06-01T00:00:00Z', title: 'X' }, y: r(75, 'Y') } };
    const m = mergeStates(a, b);
    expect(m.ratings.x.score).toBe(100);
    expect(m.ratings.y.title).toBe('Y');
  });
});

describe("Claude's picks", () => {
  const rated = ratedGames({ hades: r(100), 'outer-wilds': r(100, 'Outer Wilds'), starfield: r(15) }, games);

  it('prompt lists the library by level and excludes rated games', () => {
    const p = buildPicksPrompt(rated, ['Balatro']);
    expect(p).toMatch(/Loved it: .*Hades.*Outer Wilds/);
    expect(p).toMatch(/Not for me: Starfield/);
    expect(p).toContain('Do not recommend any of these titles: Hades; Outer Wilds; Starfield; Balatro');
  });

  it('drops already-rated and duplicate picks', () => {
    const picks = parsePicks({ picks: [{ title: 'Hades', why: 'x' }, { title: 'Tunic', why: 'Zelda-like secrets', similarTo: ['Outer Wilds'] }, { title: 'tunic' }, { nope: 1 }] }, rated);
    expect(picks).toEqual([{ title: 'Tunic', why: 'Zelda-like secrets', similarTo: ['Outer Wilds'] }]);
    expect(() => parsePicks({}, rated)).toThrow();
  });

  it('asks Claude and caches by library signature', async () => {
    localStorage.clear();
    const sample = vi.fn(async () => ({ text: '{"picks":[{"title":"Tunic","why":"w","similarTo":[]}]}' })) as unknown as SampleFn;
    const res = await askClaudeForPicks(rated, 'sig1', { sample });
    expect(res.picks[0].title).toBe('Tunic');
    expect(readCachedPicks()?.signature).toBe('sig1');
    await expect(askClaudeForPicks(rated, 's', { sample: null })).rejects.toMatchObject({ code: 'unavailable' });
  });
});

describe('trait labels', () => {
  it('never repeat', () => {
    const traits = topTraits(buildProfile(ratedGames({ hades: r(100), 'dead-cells': r(100), 'elden-ring': r(100), 'cyberpunk-2077': r(100) }, games)), 20);
    const labels = traits.map((t) => t.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const x of recommend(games, { hades: r(100), 'elden-ring': r(100), 'witcher-3': r(100) })) expect(new Set(x.reasons).size).toBe(x.reasons.length);
  });
});
