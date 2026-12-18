import { CURRENT_SCHEMA_VERSION, createDefaultState, type AppState, withDefaults } from './schema';

/**
 * Schema migration runner.
 *
 * Each migration takes a document at version `from` and returns one at `to = from + 1`.
 * Migrations receive a deep clone, so they can never mutate the caller's original data;
 * if any step throws, the runner throws a MigrationError and the stored data is untouched.
 */
export interface Migration {
  from: number;
  to: number;
  description: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  migrate: (doc: any) => any;
}

export class MigrationError extends Error {
  constructor(
    message: string,
    public readonly fromVersion: number,
    public readonly failedAt: number,
  ) {
    super(message);
    this.name = 'MigrationError';
  }
}

/**
 * v0 = the unversioned prototype shape:
 *   { favorites?: string[], ratings?: Record<id, number 1–10>, notes?: Record<id, string>, theme?: string }
 */
const v0_to_v1: Migration = {
  from: 0,
  to: 1,
  description: 'Prototype (unversioned) → v1: favorites become the "Saved" list; 1–10 ratings rescaled to 0–100.',
  migrate(doc) {
    const now = new Date().toISOString();
    const base = createDefaultState(now);
    const { favorites, ratings, notes, theme, ...rest } = doc ?? {};
    if (Array.isArray(favorites)) {
      base.lists.saved.gameIds = favorites.filter((x: unknown): x is string => typeof x === 'string');
    }
    if (ratings && typeof ratings === 'object') {
      for (const [id, v] of Object.entries(ratings)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          base.ratings[id] = { score: Math.max(0, Math.min(100, Math.round(v * 10))), updatedAt: now };
        }
      }
    }
    if (notes && typeof notes === 'object') {
      for (const [id, v] of Object.entries(notes)) {
        if (typeof v === 'string') base.notes[id] = { text: v, updatedAt: now };
      }
    }
    if (theme === 'light' || theme === 'dark' || theme === 'system') base.preferences.theme = theme;
    // Unknown prototype fields are carried forward untouched.
    return { ...rest, ...base, schemaVersion: 1 };
  },
};

/** Ordered registry. Append new migrations; never edit or remove old ones. */
export const MIGRATIONS: readonly Migration[] = [v0_to_v1];

export type MigrationStatus = 'current' | 'migrated' | 'newer';

export interface MigrationResult {
  status: MigrationStatus;
  fromVersion: number;
  toVersion: number;
  applied: string[];
  /** Current-schema state (for 'newer', the untouched input — callers must not save it). */
  state: AppState;
}

/** Version of a parsed document. Unversioned objects are treated as v0. */
export function detectVersion(doc: unknown): number {
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) {
    throw new TypeError('Saved state is not an object');
  }
  const v = (doc as { schemaVersion?: unknown }).schemaVersion;
  if (v === undefined) return 0;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
    throw new TypeError(`Invalid schemaVersion: ${String(v)}`);
  }
  return v;
}

export function runMigrations(
  doc: unknown,
  migrations: readonly Migration[] = MIGRATIONS,
  target: number = CURRENT_SCHEMA_VERSION,
): MigrationResult {
  const fromVersion = detectVersion(doc);

  if (fromVersion > target) {
    // Written by a newer build (e.g. user opened an old cached tab). Never downgrade.
    return {
      status: 'newer',
      fromVersion,
      toVersion: fromVersion,
      applied: [],
      state: doc as AppState,
    };
  }

  let working: unknown = structuredClone(doc);
  let version = fromVersion;
  const applied: string[] = [];

  while (version < target) {
    const step = migrations.find((m) => m.from === version);
    if (!step) throw new MigrationError(`No migration from schema v${version}`, fromVersion, version);
    if (step.to !== version + 1) {
      throw new MigrationError(`Migration ${step.from}→${step.to} must advance exactly one version`, fromVersion, version);
    }
    try {
      working = step.migrate(structuredClone(working));
    } catch (err) {
      throw new MigrationError(
        `Migration v${step.from}→v${step.to} failed: ${(err as Error).message}`,
        fromVersion,
        version,
      );
    }
    if (typeof working !== 'object' || working === null) {
      throw new MigrationError(`Migration v${step.from}→v${step.to} returned a non-object`, fromVersion, version);
    }
    (working as { schemaVersion: number }).schemaVersion = step.to;
    applied.push(step.description);
    version = step.to;
  }

  return {
    status: applied.length ? 'migrated' : 'current',
    fromVersion,
    toVersion: version,
    applied,
    state: withDefaults(working as Record<string, unknown>),
  };
}
