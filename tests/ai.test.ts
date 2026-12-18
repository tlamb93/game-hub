import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CACHE_KEY, buildResearchPrompt, buildSectionPrompt, coerceAiRecord, extractJson, generateAiGame, loadAiGames, repairJson, saveAiGame, stripScores } from '../src/data/aiGames';
import { validateGame } from '../src/data/games';
import { resetClaudeBridge, type SampleFn } from '../src/lib/claude';
import { href, parseHash } from '../src/lib/router';

const TODAY = '2026-12-18';

function claudeGame(over: Record<string, unknown> = {}) {
  return {
    game: {
      id: 'hollow-knight-silksong',
      title: 'Hollow Knight: Silksong',
      developer: 'Team Cherry',
      publisher: 'Team Cherry',
      releaseYear: 2025,
      steamAppId: 1030300,
      palette: ['#3a0d12', '#e8c27a'],
      summary: 'Hornet climbs a haunted kingdom.',
      critics: [
        { outlet: 'OpenCritic', raw: 91, scale: { kind: 'outOf', max: 100 }, type: 'aggregate', url: 'https://opencritic.com/game/x', linkKind: 'hub' },
        { outlet: 'IGN', raw: 9, scale: { kind: 'outOf', max: 10 }, type: 'review', url: 'https://www.ign.com/articles/x', linkKind: 'review' },
        { outlet: 'PC Gamer', raw: 94, scale: { kind: 'outOf', max: 100 }, type: 'review', url: 'http://not-https.example', linkKind: 'review' },
        { outlet: 'Bogus', raw: 15, scale: { kind: 'outOf', max: 10 }, type: 'review', url: 'https://x.example', linkKind: 'review' },
      ],
      community: { reddit: 'Players adore it, rating it 95% in polls.', steam: 'Reviews call it hard (8/10 difficulty) but fair.', redditMood: 'Ecstatic', steamMood: 'Very positive' },
      gameplay: { playsLike: 'Fast metroidvania.', elevatorPitch: 'Hollow Knight, faster.', loops: [{ loop: 'Explore → Fight', description: 'd', comparables: [{ title: 'Hollow Knight', why: 'same studio' }] }] },
      classification: { genres: ['Metroidvania'], tags: ['Hard', 'Metroidvania'], descriptors: { feel: ['tense'], mechanics: ['parry'], framing: ['gothic'] } },
      world: { opennessScore: 140, structure: 'metroidvania', isOpenWorld: false, archetype: 'none', summary: 's', freedomNotes: 'f' },
      sideActivities: { presence: 'moderate', variety: 60, summary: 's', activities: [{ name: 'Quests', rewards: ['currency', 'bogus'] }] },
      progression: { kind: 'standard', models: ['ability-gating', 'nonsense'], summary: 's' },
      playtime: { mainHours: 40, completionistHours: 30, longTailHours: 10, longevity: 'replayable', note: '' },
      steamDeck: {
        model: 'OLED',
        tier: 'a',
        valveBadge: 'Verified',
        overridesValve: false,
        metrics: { framePacing: 95, visualClarity: 80, batteryThermals: 70, controls: 100, lowTinker: 120 },
        targetFps: '60',
        batteryHours: '4 h',
        pros: ['Locked 60'],
        cons: [],
        workarounds: [],
        proton: { recommended: 'Native', asOf: '2026-12' },
      },
      media: [{ src: 'https://evil.example/x.png', caption: 'x', kind: 'key-art', credit: '' }],
      ...over,
    },
    sources: [{ url: 'https://opencritic.com/game/x', title: 'OpenCritic' }, { url: 'javascript:alert(1)', title: 'bad' }],
  };
}

describe('AI record repair', () => {
  it('turns Claude output into a valid, labelled record', () => {
    const { game, issues } = coerceAiRecord(claudeGame(), 'silksong', TODAY);
    expect(game.id).toBe('hollow-knight-silksong');
    expect(game.verification.status).toBe('ai-generated');
    expect(game.dataAsOf).toBe(TODAY);
    expect(game.steamDeck.model).toBe('LCD');
    expect(game.steamDeck.tier).toBe('A');
    expect(game.steamDeck.metrics.lowTinker).toBe(100);
    expect(game.world.opennessScore).toBe(100);
    expect(game.playtime.completionistHours).toBeGreaterThanOrEqual(game.playtime.mainHours);
    expect(game.playtime.longTailHours).toBeGreaterThanOrEqual(game.playtime.completionistHours);
    expect(game.sideActivities.activities[0].rewards).toEqual(['currency']);
    expect(game.progression).toMatchObject({ kind: 'standard', models: ['ability-gating'] });
    expect(game.classification.tags).toEqual(['hard', 'metroidvania']);
    expect(issues).toEqual([]);
    expect(validateGame(game)).toEqual([]);
  });

  it('drops out-of-range critic scores and replaces non-https links with a search link', () => {
    const { game } = coerceAiRecord(claudeGame(), 'x', TODAY);
    expect(game.critics.map((c) => c.outlet)).toEqual(['OpenCritic', 'IGN', 'PC Gamer']);
    const pcg = game.critics[2];
    expect(pcg.url.startsWith('https://')).toBe(true);
    expect(pcg.linkKind).toBe('search');
  });

  it('removes numeric scores from community text', () => {
    const { game } = coerceAiRecord(claudeGame(), 'x', TODAY);
    expect(game.community.reddit).not.toMatch(/\d+\s*%/);
    expect(game.community.steam).not.toMatch(/\d+\s*\/\s*10/);
    expect(stripScores('Loved it (9/10) and 88% agree.')).toBe('Loved it and agree.');
  });

  it('never trusts remote media or unsafe source links', () => {
    const { game } = coerceAiRecord(claudeGame(), 'x', TODAY);
    expect(game.media).toHaveLength(1);
    expect(game.media[0].src.startsWith('data:image/svg+xml')).toBe(true);
    expect(game.sources).toEqual([{ url: 'https://opencritic.com/game/x', title: 'OpenCritic' }]);
  });

  it('fills safe defaults when sections are missing', () => {
    const { game, issues } = coerceAiRecord({ game: { title: 'Tiny Game', summary: 'A small game.' } }, 'Tiny Game', TODAY);
    expect(game.critics).toEqual([]);
    expect(game.steamDeck.metrics.framePacing).toBe(50);
    expect(issues.length).toBeGreaterThan(0); // reported, but still renderable
  });

  it('surfaces "not a game" answers as errors', () => {
    expect(() => coerceAiRecord({ error: 'No such game.' }, 'asdf', TODAY)).toThrow('No such game.');
  });

  it('extracts JSON wrapped in prose or fences', () => {
    expect(extractJson('Here:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! {"a":1} Hope that helps.')).toEqual({ a: 1 });
    expect(() => extractJson('nope')).toThrow();
  });

  it('repairs the JSON slips models make', () => {
    // raw newline inside a string, unescaped inner quotes, trailing commas, comments, citation tags
    const broken = '{"summary": "Jin\nSakai, the "Ghost", fights.", // note\n "tags": ["samurai", "open world",], <cite index="1">"year": 2020</cite>,}';
    expect(extractJson(broken)).toEqual({ summary: 'Jin\nSakai, the "Ghost", fights.', tags: ['samurai', 'open world'], year: 2020 });
  });

  it('salvages a reply that was cut off', () => {
    const v = extractJson('{"title": "Ghost of Tsushima", "critics": [{"outlet": "IGN", "raw": 9}, {"outlet": "Game') as Record<string, unknown>;
    expect(v.title).toBe('Ghost of Tsushima');
    expect((v.critics as unknown[]).length).toBe(2);
    expect(repairJson('{"a": [1, 2')).toBe('{"a": [1, 2]}');
  });

  it('builds research and section prompts', () => {
    const r = buildResearchPrompt('Hades II', TODAY);
    expect(r).toContain('NOT JSON');
    expect(r).toContain('LCD');
    const a = buildSectionPrompt('Hades II', TODAY, 'a', 'notes here');
    expect(a).toContain('interface GameRecord');
    expect(a).toContain('critics');
    expect(a).toContain('notes here');
    expect(a).not.toContain('steamDeck: the ORIGINAL');
    const b = buildSectionPrompt('Hades II', TODAY, 'b', '');
    expect(b).toContain('Steam Deck LCD only');
    expect(b).toContain('own knowledge');
  });
});

function halves() {
  const g = claudeGame().game as Record<string, unknown>;
  const keysA = ['id', 'title', 'developer', 'publisher', 'releaseYear', 'steamAppId', 'palette', 'summary', 'critics', 'community', 'gameplay', 'classification'];
  const A = Object.fromEntries(Object.entries(g).filter(([k]) => keysA.includes(k)));
  const B = Object.fromEntries(Object.entries(g).filter(([k]) => !keysA.includes(k)));
  return { A, B };
}

describe('AI generation', () => {
  beforeEach(() => {
    localStorage.clear();
    resetClaudeBridge();
  });
  afterEach(() => {
    delete (globalThis as { claude?: unknown }).claude;
    resetClaudeBridge();
  });

  it('researches on the web, then writes both halves in parallel and merges them', async () => {
    const { A, B } = halves();
    const calls: { prompt: string; webSearch?: boolean }[] = [];
    const sample = vi.fn(async (prompt: string, opts?: { webSearch?: boolean; onText?: (p: { text: string; delta: string }) => void }) => {
      calls.push({ prompt, webSearch: opts?.webSearch });
      opts?.onText?.({ text: 'notes', delta: 'notes' });
      return { text: 'Identity: Hollow Knight: Silksong by Team Cherry.', sources: [{ url: 'https://www.ign.com/articles/x', title: 'IGN review' }] };
    }) as unknown as SampleFn;
    sample.json = vi.fn(async (prompt: string) => {
      calls.push({ prompt });
      return (prompt.includes('Write ONLY these fields of GameRecord: id,') ? A : B) as never;
    }) as SampleFn['json'];
    sample.limits = async () => ({ webSearch: true });
    const phases: string[] = [];
    const [r1, r2] = await Promise.all([
      generateAiGame('Silksong', { sample, today: TODAY, onProgress: (_n, p) => phases.push(p ?? '') }),
      generateAiGame('Silksong', { sample, today: TODAY }),
    ]);
    expect(r2).toBe(r1);
    expect(calls).toHaveLength(3);
    expect(calls[0].webSearch).toBe(true);
    expect(calls[0].prompt).toContain('NOT JSON');
    expect(calls[1].prompt).toContain('Team Cherry'); // research notes passed on
    expect(phases).toContain('research');
    expect(phases).toContain('writing');
    const g = r1.game;
    expect(g.title).toBe('Hollow Knight: Silksong');
    expect(g.critics.length).toBe(3);
    expect(g.steamDeck.tier).toBe('A');
    expect(g.sources?.map((s) => s.title)).toContain('IGN review');
    expect(r1.issues).toEqual([]);
  });

  it('recovers from invalid_json by repairing the raw reply', async () => {
    const { A, B } = halves();
    const sample = Object.assign(vi.fn(), {
      limits: async () => ({}),
      json: vi.fn(async (prompt: string) => {
        const obj = prompt.includes('Write ONLY these fields of GameRecord: id,') ? A : B;
        // the platform gave up: trailing comma and a raw newline in a string
        return Promise.reject({ code: 'invalid_json', message: 'x', text: 'Here you go:\n' + JSON.stringify(obj).replace('}', ',}').replace('Fast metroidvania.', 'Fast\nmetroidvania.') });
      }),
    }) as unknown as SampleFn;
    const r = await generateAiGame('Silksong 2', { sample, today: TODAY });
    expect(r.game.title).toBe('Hollow Knight: Silksong');
    expect(r.game.gameplay.playsLike).toBe('Fast\nmetroidvania.');
  });

  it('keeps going from memory when web research fails', async () => {
    const { A, B } = halves();
    const sample = Object.assign(vi.fn(async () => Promise.reject({ code: 'upstream_error', message: 'x' })), {
      limits: async () => ({ webSearch: true }),
      json: vi.fn(async (prompt: string) => (prompt.includes('Write ONLY these fields of GameRecord: id,') ? A : B)),
    }) as unknown as SampleFn;
    const r = await generateAiGame('Silksong 3', { sample, today: TODAY });
    expect(r.game.title).toBe('Hollow Knight: Silksong');
    expect((sample.json as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]).toContain('own knowledge');
  });

  it('reports bad JSON with the raw reply, rate limits, not-a-game and no Claude', async () => {
    const mk = (json: () => Promise<unknown>, research = 'notes') =>
      Object.assign(vi.fn(async () => ({ text: research })), { limits: async () => ({ webSearch: true }), json: vi.fn(json) }) as unknown as SampleFn;
    await expect(generateAiGame('A', { sample: mk(async () => Promise.reject({ code: 'invalid_json', text: 'sorry, no' })) })).rejects.toMatchObject({ code: 'bad_json', raw: 'sorry, no' });
    await expect(generateAiGame('C', { sample: mk(async () => Promise.reject({ code: 'rate_limited', message: 'x' })) })).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(generateAiGame('E', { sample: mk(async () => ({}), 'NOT A GAME: That is a breakfast cereal.') })).rejects.toMatchObject({ code: 'not_a_game', message: 'That is a breakfast cereal.' });
    await expect(generateAiGame('F', { sample: mk(async () => ({ error: 'No such game.' }), 'notes') })).rejects.toMatchObject({ code: 'not_a_game' });
    await expect(generateAiGame('D', { sample: null })).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('caches records locally and merges the shared database copy', async () => {
    const { game } = coerceAiRecord(claudeGame(), 'x', TODAY);
    const store = new Map<string, unknown>();
    const db = {
      doc: (path: string) => ({
        get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
        set: async (v: unknown) => void store.set(path, v),
        delete: async () => void store.delete(path),
      }),
      collection: (c: string) => ({
        get: async () => ({ docs: [...store.entries()].filter(([k]) => k.startsWith(`${c}/`)).map(([, v]) => ({ data: () => v })) }),
      }),
    };
    (globalThis as { claude?: unknown }).claude = { use: async (n: string) => (n === 'db' ? db : null) };
    await saveAiGame(game);
    expect(store.has(`aiGames/${game.id}`)).toBe(true);
    expect(JSON.parse(localStorage.getItem(AI_CACHE_KEY)!)[game.id].title).toBe(game.title);

    localStorage.clear(); // a different browser: only the database has it
    const loaded = await loadAiGames();
    expect(loaded.map((g) => g.id)).toEqual([game.id]);
  });

  it('works with localStorage alone outside Claude', async () => {
    const { game } = coerceAiRecord(claudeGame(), 'x', TODAY);
    await saveAiGame(game);
    expect((await loadAiGames()).map((g) => g.id)).toEqual([game.id]);
  });
});

describe('artifact-safe hashes', () => {
  it('uses plain #names and still reads old links', () => {
    expect(href({ name: 'game', id: 'elden-ring', tab: 'deck' })).toBe('#game-elden-ring--deck');
    expect(parseHash('#game-elden-ring--deck')).toEqual({ name: 'game', id: 'elden-ring', tab: 'deck' });
    expect(parseHash('#game-elden-ring')).toEqual({ name: 'game', id: 'elden-ring', tab: null });
    expect(href({ name: 'explore', title: 'Hollow Knight: Silksong' })).toBe('#find-hollow-knight-silksong');
    expect(parseHash('#find-hollow-knight-silksong')).toEqual({ name: 'explore', title: 'Hollow Knight: Silksong' });
    expect(parseHash('#find-hades-ii')).toEqual({ name: 'explore', title: 'Hades Ii' });
    expect(parseHash('#data')).toEqual({ name: 'data' });
    expect(parseHash('')).toEqual({ name: 'catalog' });
    expect(parseHash('#/game/hades/media')).toEqual({ name: 'game', id: 'hades', tab: 'media' });
    for (const h of [href({ name: 'catalog' }), href({ name: 'data' }), href({ name: 'game', id: 'a-b', tab: null })]) expect(h).toMatch(/^#[a-z0-9-]+$/);
  });
});
