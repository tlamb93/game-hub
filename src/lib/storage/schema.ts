/**
 * Persisted user-state schema.
 *
 * RULES FOR FUTURE EDITS (so redeploys never wipe saved data):
 *  1. Never rename STORAGE_KEY. The "_v1" suffix is the storage *namespace*, not the schema
 *     version — the schema version lives inside the document as `schemaVersion`.
 *  2. To change the shape: bump CURRENT_SCHEMA_VERSION, add an `AppStateVn` type, and append a
 *     migration (n-1 → n) in `migrations.ts`. Migrations must be pure and must keep unknown fields.
 *  3. Never remove a migration. Old exports may need the whole chain.
 */
export const STORAGE_KEY = 'gamehub_state_v1';
export const CURRENT_SCHEMA_VERSION = 1;
/** Keys an early prototype may have written. Read once, migrated, never deleted. */
export const LEGACY_KEYS = ['gamehub_state', 'gamehub-state'] as const;
export const BACKUP_KEY_PREFIX = 'gamehub_backup_';
export const CORRUPT_KEY_PREFIX = 'gamehub_corrupt_';

export type ThemePref = 'dark' | 'light' | 'system';

export interface SavedList {
  id: string;
  name: string;
  gameIds: string[];
  createdAt: string;
}

export interface PersonalRating {
  /** 0–100, same scale as normalized critic scores. */
  score: number;
  updatedAt: string;
  /** Game title, kept so games outside the hub can still be listed and recommended from. */
  title?: string;
}

export interface PersonalNote {
  text: string;
  updatedAt: string;
}

export interface Preferences {
  theme: ThemePref;
  reduceMotion: boolean;
  /** Last-used catalog sort. */
  sort: 'title' | 'critic' | 'deck' | 'year' | 'playtime';
}

export interface StateMeta {
  lastExportAt: string | null;
  lastImportAt: string | null;
  /** Schema version the data was migrated from on its most recent upgrade. */
  migratedFrom: number | null;
  migratedAt: string | null;
  /** Set when a migration ran; cleared when the user exports or dismisses the warning. */
  backupNoticePending: boolean;
}

export interface AppStateV1 {
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
  /** Keyed by list id. "saved" always exists. Full list workflows arrive in v2. */
  lists: Record<string, SavedList>;
  ratings: Record<string, PersonalRating>;
  notes: Record<string, PersonalNote>;
  preferences: Preferences;
  meta: StateMeta;
}

/** Alias for whatever the current schema is. */
export type AppState = AppStateV1;

export const DEFAULT_LIST_IDS = ['saved', 'playing', 'backlog'] as const;

export function createDefaultState(now: string = new Date().toISOString()): AppState {
  return {
    schemaVersion: 1,
    createdAt: now,
    updatedAt: now,
    lists: {
      saved: { id: 'saved', name: 'Saved', gameIds: [], createdAt: now },
      playing: { id: 'playing', name: 'Playing', gameIds: [], createdAt: now },
      backlog: { id: 'backlog', name: 'Backlog', gameIds: [], createdAt: now },
    },
    ratings: {},
    notes: {},
    preferences: { theme: 'dark', reduceMotion: false, sort: 'title' },
    meta: {
      lastExportAt: null,
      lastImportAt: null,
      migratedFrom: null,
      migratedAt: null,
      backupNoticePending: false,
    },
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Fill in any missing fields with defaults WITHOUT discarding unknown ones.
 * Used after migrations and on every load, so a field added in a later deploy (with a default)
 * never crashes older saved data, and fields written by a newer build survive a round-trip.
 */
export function withDefaults(input: Record<string, unknown>): AppState {
  const d = createDefaultState(typeof input.createdAt === 'string' ? input.createdAt : undefined);
  const lists = isObj(input.lists) ? (input.lists as Record<string, SavedList>) : {};
  const mergedLists: Record<string, SavedList> = { ...lists };
  for (const id of DEFAULT_LIST_IDS) {
    if (!isObj(mergedLists[id])) mergedLists[id] = d.lists[id];
    else if (!Array.isArray(mergedLists[id].gameIds)) mergedLists[id] = { ...mergedLists[id], gameIds: [] };
  }
  return {
    ...input,
    schemaVersion: typeof input.schemaVersion === 'number' ? input.schemaVersion : d.schemaVersion,
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : d.createdAt,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : d.updatedAt,
    lists: mergedLists,
    ratings: isObj(input.ratings) ? (input.ratings as AppState['ratings']) : {},
    notes: isObj(input.notes) ? (input.notes as AppState['notes']) : {},
    preferences: { ...d.preferences, ...(isObj(input.preferences) ? input.preferences : {}) },
    meta: { ...d.meta, ...(isObj(input.meta) ? input.meta : {}) },
  } as AppState;
}
