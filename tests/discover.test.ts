import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSearchUrl,
  claimValues,
  curationTemplate,
  discoverId,
  earliestDate,
  externalLinks,
  getDiscoveredGame,
  isDiscoverId,
  parseCheapShark,
  parseSearch,
  slugify,
  titleFromDiscoverId,
} from '../src/data/discover';
import { parseHash, href } from '../src/lib/router';

describe('discover helpers', () => {
  it('builds a CORS-enabled Wikipedia search restricted to game articles', () => {
    const u = new URL(buildSearchUrl('silksong'));
    expect(u.searchParams.get('origin')).toBe('*');
    expect(u.searchParams.get('gsrsearch')).toBe('silksong hastemplate:"Infobox video game"');
  });

  it('parses search results in rank order', () => {
    const hits = parseSearch({
      query: {
        pages: [
          { title: 'B', index: 2, description: 'second' },
          { title: 'A', index: 1, description: '2017 video game', pageprops: { wikibase_item: 'Q1' } },
        ],
      },
    });
    expect(hits.map((h) => h.title)).toEqual(['A', 'B']);
    expect(hits[0].wikidataId).toBe('Q1');
    expect(parseSearch({})).toEqual([]);
  });

  it('reads Wikidata claim values (strings, entity ids, times)', () => {
    const claims = {
      P1733: [{ mainsnak: { datavalue: { value: '367520' } } }],
      P136: [{ mainsnak: { datavalue: { value: { id: 'Q343568' } } } }, { mainsnak: {} }],
      P577: [{ mainsnak: { datavalue: { value: { time: '+2018-06-12T00:00:00Z' } } } }, { mainsnak: { datavalue: { value: { time: '+2017-02-24T00:00:00Z' } } } }],
    };
    expect(claimValues(claims, 'P1733')).toEqual(['367520']);
    expect(claimValues(claims, 'P136')).toEqual(['Q343568']);
    expect(earliestDate(claimValues(claims, 'P577'))).toBe('2017-02-24');
    expect(earliestDate(['+2019-00-00T00:00:00Z'])).toBe('2019');
    expect(claimValues(undefined, 'P1')).toEqual([]);
  });

  it('keeps Steam rating as text only and builds the Metacritic URL', () => {
    const r = parseCheapShark([
      { metacriticScore: '0', metacriticLink: null, steamRatingText: null },
      { metacriticScore: '87', metacriticLink: '/game/hollow-knight/', steamRatingText: 'Overwhelmingly Positive' },
    ]);
    expect(r.metacritic).toEqual({ score: 87, url: 'https://www.metacritic.com/game/hollow-knight/' });
    expect(r.steamRatingText).toBe('Overwhelmingly Positive');
    expect(JSON.stringify(r)).not.toMatch(/Percent|Count/);
    expect(parseCheapShark([])).toEqual({ metacritic: undefined, steamRatingText: undefined });
  });

  it('builds direct links when IDs are known and search links otherwise', () => {
    const known = externalLinks({ title: 'Hollow Knight', steamAppId: 367520, openCriticId: '4002', hltbId: '26286' });
    expect(known.openCritic).toEqual({ url: 'https://opencritic.com/game/4002/hollow-knight', kind: 'hub' });
    expect(known.protonDb).toBe('https://www.protondb.com/app/367520');
    expect(known.hltb).toBe('https://howlongtobeat.com/game/26286');
    const unknown = externalLinks({ title: 'Some Game' });
    expect(unknown.openCritic.kind).toBe('search');
    expect(unknown.steamReviews).toBeUndefined();
  });

  it('slugifies titles', () => {
    expect(slugify("Baldur's Gate 3")).toBe('baldurs-gate-3');
    expect(slugify('Pokémon: Legends — Arceus')).toBe('pokemon-legends-arceus');
  });

  it('round-trips discovered-game ids and routes (including slashes)', () => {
    const id = discoverId('Fate/Grand Order');
    expect(isDiscoverId(id)).toBe(true);
    expect(titleFromDiscoverId(id)).toBe('Fate/Grand Order');
    expect(parseHash(href({ name: 'explore', title: 'Fate/Grand Order' }))).toEqual({ name: 'explore', title: 'Fate/Grand Order' });
  });
});

describe('getDiscoveredGame (mocked network)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

  it('combines Wikipedia, Wikidata and CheapShark into one profile', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.includes('rest_v1/page/summary')) return ok({ title: 'Test Game', description: '2020 video game', extract: 'A game.', wikibase_item: 'Q9', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Test_Game' } } });
      if (url.includes('props=claims')) return ok({ entities: { Q9: { claims: { P1733: [{ mainsnak: { datavalue: { value: '42' } } }], P136: [{ mainsnak: { datavalue: { value: { id: 'Q100' } } } }], P178: [{ mainsnak: { datavalue: { value: { id: 'Q200' } } } }], P577: [{ mainsnak: { datavalue: { value: { time: '+2020-05-01T00:00:00Z' } } } }] } } } });
      if (url.includes('props=labels')) return ok({ entities: { Q100: { labels: { en: { value: 'roguelike' } } }, Q200: { labels: { en: { value: 'Studio X' } } } } });
      if (url.includes('cheapshark') && url.includes('/deals')) return ok([{ metacriticScore: '81', metacriticLink: '/game/test-game/', steamRatingText: 'Very Positive', steamRatingPercent: '90' }]);
      return Promise.resolve(new Response('', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const g = await getDiscoveredGame('Test Game');
    expect(g).toMatchObject({ title: 'Test Game', steamAppId: 42, genres: ['roguelike'], developers: ['Studio X'], releaseDate: '2020-05-01', steamRatingText: 'Very Positive', metacritic: { score: 81 } });
    expect(g).not.toHaveProperty('steamRatingPercent');
    const tpl = curationTemplate(g);
    expect(tpl.id).toBe('test-game');
    expect(tpl.critics[0].raw).toBe(81);
  });

  it('finds the Steam ID through CheapShark when Wikidata is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('rest_v1')) return ok({ title: 'Some Game (video game)', extract: 'x', wikibase_item: 'Q5' });
      if (url.includes('wikidata')) return Promise.resolve(new Response('', { status: 429 }));
      if (url.includes('/games?')) {
        expect(url).toContain('title=Some%20Game&');
        return ok([{ external: 'Some Game', steamAppID: '123' }]);
      }
      if (url.includes('/deals?')) return ok([{ metacriticScore: '75', metacriticLink: '/game/some-game/' }]);
      return Promise.reject(new Error('unexpected ' + url));
    }));
    const g = await getDiscoveredGame('Some Game (video game)');
    expect(g.steamAppId).toBe(123);
    expect(g.metacritic?.score).toBe(75);
    expect(g.sources).toEqual(['Wikipedia', 'CheapShark']);
  });

  it('still returns a profile when the optional sources fail', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      url.includes('rest_v1') ? ok({ title: 'Lonely Game', extract: 'Solo.', wikibase_item: 'Q7' }) : Promise.reject(new TypeError('blocked')),
    ));
    const g = await getDiscoveredGame('Lonely Game');
    expect(g.title).toBe('Lonely Game');
    expect(g.steamAppId).toBeUndefined();
    expect(g.metacritic).toBeUndefined();
  });

  it('rejects (and allows retry) when Wikipedia itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 503 }))));
    await expect(getDiscoveredGame('Down Game')).rejects.toThrow(/503/);
  });
});

describe('multi-source search', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

  it('drops soundtracks/DLC from store results', async () => {
    const { parseCheapSharkGames } = await import('../src/data/discover');
    const hits = parseCheapSharkGames([
      { external: 'Hollow Knight: Silksong', steamAppID: '1030300' },
      { external: 'Hollow Knight: Silksong - Official Soundtrack', steamAppID: null },
    ]);
    expect(hits).toEqual([{ title: 'Hollow Knight: Silksong', description: 'PC game · from CheapShark', steamAppId: 1030300, source: 'cheapshark' }]);
  });

  it('merges sources, Wikipedia first, without duplicates', async () => {
    const { mergeHits } = await import('../src/data/discover');
    const m = mergeHits(
      [{ title: 'Hades (video game)', description: '', source: 'wikipedia' }],
      [{ title: 'Hades', description: '', source: 'cheapshark' }, { title: 'Hades II', description: '', source: 'cheapshark' }],
    );
    expect(m.map((h) => h.title)).toEqual(['Hades (video game)', 'Hades II']);
  });

  it('falls back to CheapShark when Wikipedia is rate-limited, and sends Api-User-Agent to Wikimedia', async () => {
    const { searchGames } = await import('../src/data/discover');
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('wikipedia')) {
        expect((init?.headers as Record<string, string>)['Api-User-Agent']).toMatch(/GameHub/);
        return Promise.resolve(new Response('', { status: 429 }));
      }
      return ok([{ external: 'Fallback Game', steamAppID: '5' }]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const r = await searchGames('fallback');
    expect(r.hits.map((h) => h.title)).toEqual(['Fallback Game']);
    expect(r.wikipediaError).toMatch(/429/);
  });

  it('fails only when both sources fail', async () => {
    const { searchGames } = await import('../src/data/discover');
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 429 }))));
    await expect(searchGames('nothing works')).rejects.toThrow(/429/);
  });

  it('builds a store-only profile when there is no Wikipedia article', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.includes('rest_v1')) return Promise.resolve(new Response('', { status: 404 }));
      if (url.includes('/games?')) return ok([{ external: 'Indie Thing', steamAppID: '77' }]);
      if (url.includes('/deals?')) return ok([{ metacriticScore: '0', steamRatingText: 'Mostly Positive' }]);
      return Promise.reject(new Error('unexpected'));
    }));
    const g = await getDiscoveredGame('Indie Thing');
    expect(g).toMatchObject({ title: 'Indie Thing', steamAppId: 77, steamRatingText: 'Mostly Positive', sources: ['CheapShark'] });
  });
});
