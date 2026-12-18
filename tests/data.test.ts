import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deckScore, parseGameData, validateGame } from '../src/data/games';
import { filterGames, parseQuery } from '../src/lib/search';
import type { GameDataFile } from '../src/data/types';

const file = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/games.json'), 'utf8')) as GameDataFile;

describe('shipped dataset', () => {
  it('has 8–12+ games that all pass validation', () => {
    expect(file.games.length).toBeGreaterThanOrEqual(8);
    for (const g of file.games) expect(validateGame(g)).toEqual([]);
    expect(parseGameData(file)).toHaveLength(file.games.length);
  });

  it('covers roguelikes, open worlds and several Deck tiers', () => {
    expect(file.games.some((g) => g.progression.kind !== 'standard')).toBe(true);
    expect(file.games.some((g) => g.world.isOpenWorld)).toBe(true);
    expect(new Set(file.games.map((g) => g.steamDeck.tier)).size).toBeGreaterThanOrEqual(4);
  });

  it('labels every game with dataAsOf and verification status', () => {
    for (const g of file.games) {
      expect(g.dataAsOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(g.verification.status).toBeTruthy();
    }
  });

  it('flags a community paragraph that sneaks in a numeric score', () => {
    const g = structuredClone(file.games[0]);
    g.community.steam = 'Steam users rate it 92% positive.';
    expect(validateGame(g).join()).toMatch(/numeric score/);
  });
});

describe('search', () => {
  it('parses deck tier operators', () => {
    expect(parseQuery('deck:a+').deck).toEqual(['S', 'A']);
    expect(parseQuery('tier:c').deck).toEqual(['C']);
  });
  it('filters by text, tag and tier', () => {
    const g = file.games;
    expect(filterGames(g, { query: 'hades', tiers: [], tags: [] }).map((x) => x.id)).toContain('hades');
    expect(filterGames(g, { query: 'tag:roguelike', tiers: [], tags: [] }).every((x) => x.classification.tags.includes('roguelike'))).toBe(true);
    expect(filterGames(g, { query: 'deck:s', tiers: [], tags: [] }).every((x) => x.steamDeck.tier === 'S')).toBe(true);
    expect(filterGames(g, { query: 'open:yes', tiers: [], tags: [] }).every((x) => x.world.isOpenWorld)).toBe(true);
  });
  it('computes a weighted deck score in range', () => {
    for (const x of file.games) expect(deckScore(x)).toBeGreaterThanOrEqual(0);
  });
});
