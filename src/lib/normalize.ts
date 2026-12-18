import type { CriticScore, ScoreScale } from '../data/types';

/**
 * Score normalization — maps any outlet's native scale onto 0–100.
 *
 * FORMULA (linear min–max rescale, then round + clamp):
 *
 *     normalized = clamp( round( 100 × (raw − min) / (max − min) ), 0, 100 )
 *
 * Scale parameters:
 *   outOf   min = scale.min ?? 0, max = scale.max     9/10 → 90, 4/5 → 80, 93/100 → 93
 *   percent min = 0,  max = 100                         93% → 93
 *   stars   min = 0,  max = scale.max                   4.5★ of 5 → 90
 *   letter  looked up in LETTER_GRADES (below), then the same 0–100 rescale (identity)
 *
 * Rounding is "half away from zero" to one integer (Math.round on positives).
 * Values outside [min, max] are clamped rather than rejected so a typo can't break the UI,
 * but `isRawInRange` lets the data validator flag them.
 */

/** Letter grade → 0–100. Based on the common US grading bands (A = 95, B = 85 …). */
export const LETTER_GRADES: Readonly<Record<string, number>> = Object.freeze({
  'A+': 100,
  A: 95,
  'A-': 91,
  'B+': 88,
  B: 85,
  'B-': 81,
  'C+': 78,
  C: 75,
  'C-': 71,
  'D+': 68,
  D: 65,
  'D-': 61,
  F: 40,
});

export function scaleBounds(scale: ScoreScale): { min: number; max: number } {
  switch (scale.kind) {
    case 'outOf':
      return { min: scale.min ?? 0, max: scale.max };
    case 'percent':
      return { min: 0, max: 100 };
    case 'stars':
      return { min: 0, max: scale.max };
    case 'letter':
      return { min: 0, max: 100 };
  }
}

function toNumeric(raw: number | string, scale: ScoreScale): number {
  if (scale.kind === 'letter') {
    const key = String(raw).trim().toUpperCase();
    const v = LETTER_GRADES[key];
    if (v === undefined) throw new RangeError(`Unknown letter grade: ${raw}`);
    return v;
  }
  const n = typeof raw === 'number' ? raw : Number.parseFloat(String(raw).replace('%', ''));
  if (!Number.isFinite(n)) throw new RangeError(`Non-numeric score: ${raw}`);
  return n;
}

export function isRawInRange(raw: number | string, scale: ScoreScale): boolean {
  try {
    const n = toNumeric(raw, scale);
    const { min, max } = scaleBounds(scale);
    return n >= min && n <= max;
  } catch {
    return false;
  }
}

/** Normalize a raw score on `scale` to an integer 0–100. Throws on unparseable input. */
export function normalizeScore(raw: number | string, scale: ScoreScale): number {
  const { min, max } = scaleBounds(scale);
  if (!(max > min)) throw new RangeError(`Invalid scale: max (${max}) must exceed min (${min})`);
  const n = toNumeric(raw, scale);
  const scaled = (100 * (n - min)) / (max - min);
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

/** Human-readable raw score, e.g. "9/10", "93%", "4.5★ / 5", "A-". */
export function formatRaw(raw: number | string, scale: ScoreScale): string {
  switch (scale.kind) {
    case 'outOf':
      return `${raw}/${scale.max}`;
    case 'percent':
      return `${raw}%`;
    case 'stars':
      return `${raw}★ / ${scale.max}`;
    case 'letter':
      return String(raw).toUpperCase();
  }
}

/** Human-readable formula for a single score, shown in the UI's "how was this computed" tooltip. */
export function explainNormalization(raw: number | string, scale: ScoreScale): string {
  const { min, max } = scaleBounds(scale);
  const result = normalizeScore(raw, scale);
  if (scale.kind === 'letter') {
    return `${String(raw).toUpperCase()} → ${LETTER_GRADES[String(raw).trim().toUpperCase()]} (letter table) → ${result}`;
  }
  const n = toNumeric(raw, scale);
  return `100 × (${n} − ${min}) / (${max} − ${min}) = ${result}`;
}

export interface NormalizedCriticScore extends CriticScore {
  normalized: number;
  rawLabel: string;
  formula: string;
}

export function normalizeCritics(critics: CriticScore[]): NormalizedCriticScore[] {
  return critics.map((c) => ({
    ...c,
    normalized: normalizeScore(c.raw, c.scale),
    rawLabel: formatRaw(c.raw, c.scale),
    formula: explainNormalization(c.raw, c.scale),
  }));
}

/** Simple unweighted mean of normalized scores (rounded). Returns null for an empty list. */
export function criticConsensus(critics: CriticScore[]): number | null {
  if (critics.length === 0) return null;
  const sum = critics.reduce((acc, c) => acc + normalizeScore(c.raw, c.scale), 0);
  return Math.round(sum / critics.length);
}
