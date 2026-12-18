import { describe, expect, it } from 'vitest';
import {
  LETTER_GRADES,
  criticConsensus,
  explainNormalization,
  formatRaw,
  isRawInRange,
  normalizeCritics,
  normalizeScore,
} from '../src/lib/normalize';
import type { CriticScore } from '../src/data/types';

describe('normalizeScore', () => {
  it('maps /10 scales linearly', () => {
    expect(normalizeScore(9, { kind: 'outOf', max: 10 })).toBe(90);
    expect(normalizeScore(9.4, { kind: 'outOf', max: 10 })).toBe(94);
    expect(normalizeScore(10, { kind: 'outOf', max: 10 })).toBe(100);
    expect(normalizeScore(0, { kind: 'outOf', max: 10 })).toBe(0);
  });

  it('maps /5 and /100 scales', () => {
    expect(normalizeScore(4, { kind: 'outOf', max: 5 })).toBe(80);
    expect(normalizeScore(3.5, { kind: 'outOf', max: 5 })).toBe(70);
    expect(normalizeScore(93, { kind: 'outOf', max: 100 })).toBe(93);
  });

  it('treats percent as identity', () => {
    expect(normalizeScore(93, { kind: 'percent' })).toBe(93);
    expect(normalizeScore('78%', { kind: 'percent' })).toBe(78);
  });

  it('maps stars against the star count', () => {
    expect(normalizeScore(5, { kind: 'stars', max: 5 })).toBe(100);
    expect(normalizeScore(4.5, { kind: 'stars', max: 5 })).toBe(90);
    expect(normalizeScore(3, { kind: 'stars', max: 4 })).toBe(75);
  });

  it('respects a non-zero minimum (e.g. a 1–10 scale)', () => {
    // 100 × (5.5 − 1) / (10 − 1) = 50
    expect(normalizeScore(5.5, { kind: 'outOf', min: 1, max: 10 })).toBe(50);
    expect(normalizeScore(1, { kind: 'outOf', min: 1, max: 10 })).toBe(0);
  });

  it('maps letter grades via the documented table (case/space-insensitive)', () => {
    expect(normalizeScore('A', { kind: 'letter' })).toBe(LETTER_GRADES.A);
    expect(normalizeScore(' b+ ', { kind: 'letter' })).toBe(88);
    expect(normalizeScore('F', { kind: 'letter' })).toBe(40);
    expect(() => normalizeScore('Z', { kind: 'letter' })).toThrow(RangeError);
  });

  it('rounds half up to an integer', () => {
    expect(normalizeScore(8.65, { kind: 'outOf', max: 10 })).toBe(87); // 86.5 → 87
    expect(normalizeScore(2.33, { kind: 'outOf', max: 3 })).toBe(78); // 77.67 → 78
  });

  it('clamps out-of-range values instead of producing >100 or <0', () => {
    expect(normalizeScore(11, { kind: 'outOf', max: 10 })).toBe(100);
    expect(normalizeScore(-1, { kind: 'outOf', max: 10 })).toBe(0);
    expect(isRawInRange(11, { kind: 'outOf', max: 10 })).toBe(false);
    expect(isRawInRange(9, { kind: 'outOf', max: 10 })).toBe(true);
  });

  it('rejects invalid scales and non-numeric input', () => {
    expect(() => normalizeScore(5, { kind: 'outOf', max: 0 })).toThrow(RangeError);
    expect(() => normalizeScore('great', { kind: 'outOf', max: 10 })).toThrow(RangeError);
  });

  it('always returns an integer in [0, 100] for in-range inputs', () => {
    for (let max of [3, 4, 5, 10, 20, 100]) {
      for (let i = 0; i <= 50; i++) {
        const raw = (max * i) / 50;
        const n = normalizeScore(raw, { kind: 'outOf', max });
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe('formatting and explanation', () => {
  it('formats raw scores on their native scale', () => {
    expect(formatRaw(9, { kind: 'outOf', max: 10 })).toBe('9/10');
    expect(formatRaw(93, { kind: 'percent' })).toBe('93%');
    expect(formatRaw(4.5, { kind: 'stars', max: 5 })).toBe('4.5★ / 5');
    expect(formatRaw('a-', { kind: 'letter' })).toBe('A-');
  });

  it('explains the formula used', () => {
    expect(explainNormalization(9, { kind: 'outOf', max: 10 })).toBe('100 × (9 − 0) / (10 − 0) = 90');
    expect(explainNormalization('B', { kind: 'letter' })).toContain('85');
  });
});

describe('consensus', () => {
  const critics: CriticScore[] = [
    { outlet: 'A', raw: 9, scale: { kind: 'outOf', max: 10 }, type: 'review', url: 'https://a', linkKind: 'hub' },
    { outlet: 'B', raw: 80, scale: { kind: 'percent' }, type: 'review', url: 'https://b', linkKind: 'hub' },
    { outlet: 'C', raw: 5, scale: { kind: 'stars', max: 5 }, type: 'review', url: 'https://c', linkKind: 'hub' },
  ];
  it('averages normalized scores', () => {
    expect(criticConsensus(critics)).toBe(90); // (90 + 80 + 100) / 3
    expect(criticConsensus([])).toBeNull();
  });
  it('decorates each critic with normalized + raw labels', () => {
    const rows = normalizeCritics(critics);
    expect(rows.map((r) => r.normalized)).toEqual([90, 80, 100]);
    expect(rows[2].rawLabel).toBe('5★ / 5');
  });
});
