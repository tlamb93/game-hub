import {
  BACKUP_KEY_PREFIX,
  CORRUPT_KEY_PREFIX,
  CURRENT_SCHEMA_VERSION,
  LEGACY_KEYS,
  STORAGE_KEY,
  createDefaultState,
  type AppState,
  withDefaults,
} from './schema';
import { MIGRATIONS, MigrationError, runMigrations, type Migration } from './migrations';

/** Minimal async key-value interface so localStorage, IndexedDB and memory are interchangeable. */
export interface KVStore {
  readonly name: 'localStorage' | 'indexedDB' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  keys(): Promise<string[]>;
}

// ---------------------------------------------------------------- backends

export function localStorageKV(ls: Storage | undefined = globalThis.localStorage): KVStore | null {
  try {
    if (!ls) return null;
    const probe = '__gamehub_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
  } catch {
    return null; // disabled, sandboxed iframe, Safari private mode on old versions…
  }
  return {
    name: 'localStorage',
    async get(key) {
      return ls.getItem(key);
    },
    async set(key, value) {
      ls.setItem(key, value); // may throw QuotaExceededError — caller falls back
    },
    async keys() {
      return Array.from({ length: ls.length }, (_, i) => ls.key(i)).filter((k): k is string => k !== null);
    },
  };
}

export function indexedDbKV(idb: IDBFactory | undefined = globalThis.indexedDB): KVStore | null {
  if (!idb) return null;
  const DB = 'gamehub';
  const STORE = 'kv';
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () =>
    (dbp ??= new Promise((resolve, reject) => {
      const req = idb.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const r = fn(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  };
  return {
    name: 'indexedDB',
    async get(key) {
      const v = await tx<unknown>('readonly', (s) => s.get(key));
      return typeof v === 'string' ? v : null;
    },
    async set(key, value) {
      await tx('readwrite', (s) => s.put(value, key));
    },
    async keys() {
      const ks = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
      return ks.map(String);
    },
  };
}

export function memoryKV(seed: Record<string, string> = {}): KVStore {
  const m = new Map(Object.entries(seed));
  return {
    name: 'memory',
    async get(k) {
      return m.has(k) ? m.get(k)! : null;
    },
    async set(k, v) {
      m.set(k, v);
    },
    async keys() {
      return [...m.keys()];
    },
  };
}

// ---------------------------------------------------------------- load / save

export type NoticeKind =
  | 'migrated'
  | 'legacy-imported'
  | 'newer-version'
  | 'corrupt'
  | 'migration-failed'
  | 'storage-fallback'
  | 'no-persistence';

export interface StorageNotice {
  kind: NoticeKind;
  message: string;
  backupKey?: string;
}

export interface StorageContext {
  /** Ordered: first is preferred for writes; later ones are fallbacks. */
  stores: KVStore[];
  migrations?: readonly Migration[];
  targetVersion?: number;
  now?: () => string;
}

export interface LoadResult {
  state: AppState;
  /** Backend the state was read from (or will be written to, for a fresh state). */
  backend: KVStore['name'];
  /** When true, saving is refused so we never clobber data we couldn't safely understand. */
  readOnly: boolean;
  notices: StorageNotice[];
}

function stamp(now: () => string) {
  return now().replace(/[:.]/g, '-');
}

async function safeGet(store: KVStore, key: string): Promise<string | null> {
  try {
    return await store.get(key);
  } catch {
    return null;
  }
}

function updatedAtOf(raw: string): number {
  try {
    const t = Date.parse((JSON.parse(raw) as { updatedAt?: string }).updatedAt ?? '');
    return Number.isNaN(t) ? 0 : t;
  } catch {
    return 0;
  }
}

/** Write a copy of `raw` under a new key in the first store that accepts it. */
async function writeBackup(stores: KVStore[], key: string, raw: string): Promise<string | undefined> {
  for (const s of stores) {
    try {
      await s.set(key, raw);
      return key;
    } catch {
      /* try next */
    }
  }
  return undefined;
}

export async function loadState(ctx: StorageContext): Promise<LoadResult> {
  const now = ctx.now ?? (() => new Date().toISOString());
  const migrations = ctx.migrations ?? MIGRATIONS;
  const target = ctx.targetVersion ?? CURRENT_SCHEMA_VERSION;
  const notices: StorageNotice[] = [];

  if (ctx.stores.length === 0) {
    return {
      state: createDefaultState(now()),
      backend: 'memory',
      readOnly: false,
      notices: [{ kind: 'no-persistence', message: 'Browser storage is unavailable; changes will be lost on reload. Use Export to keep a copy.' }],
    };
  }

  // 1. Find the freshest copy of the primary key across all backends.
  let raw: string | null = null;
  let source: KVStore = ctx.stores[0];
  for (const s of ctx.stores) {
    const v = await safeGet(s, STORAGE_KEY);
    if (v !== null && (raw === null || updatedAtOf(v) > updatedAtOf(raw))) {
      raw = v;
      source = s;
    }
  }

  // 2. Nothing under the primary key? Look for a prototype-era key (read-only; never deleted).
  let fromLegacyKey: string | null = null;
  if (raw === null) {
    outer: for (const key of LEGACY_KEYS) {
      for (const s of ctx.stores) {
        const v = await safeGet(s, key);
        if (v !== null) {
          raw = v;
          source = s;
          fromLegacyKey = key;
          break outer;
        }
      }
    }
  }

  if (raw === null) {
    return { state: createDefaultState(now()), backend: ctx.stores[0].name, readOnly: false, notices };
  }

  // 3. Parse. Corrupt JSON is preserved under a separate key before we start fresh.
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const backupKey = await writeBackup(ctx.stores, `${CORRUPT_KEY_PREFIX}${stamp(now)}`, raw);
    notices.push({
      kind: 'corrupt',
      message: backupKey
        ? `Saved data could not be read. The unreadable copy was preserved under "${backupKey}" and a fresh profile was started.`
        : 'Saved data could not be read and could not be backed up; storage is read-only this session to avoid overwriting it.',
      backupKey,
    });
    return { state: createDefaultState(now()), backend: source.name, readOnly: !backupKey, notices };
  }

  // 4. Migrate.
  let result;
  try {
    result = runMigrations(parsed, migrations, target);
  } catch (err) {
    const msg = err instanceof MigrationError || err instanceof TypeError ? err.message : String(err);
    notices.push({
      kind: 'migration-failed',
      message: `Saved data could not be upgraded (${msg}). It has been left untouched and saving is disabled this session. Export it from the Data view or report the issue.`,
    });
    return { state: createDefaultState(now()), backend: source.name, readOnly: true, notices };
  }

  if (result.status === 'newer') {
    notices.push({
      kind: 'newer-version',
      message: `Your saved data uses schema v${result.fromVersion}, newer than this build (v${target}). Showing it read-only; reload to get the latest version of the site.`,
    });
    return {
      state: withDefaults({ ...(parsed as Record<string, unknown>) }),
      backend: source.name,
      readOnly: true,
      notices,
    };
  }

  let state = result.state;
  if (result.status === 'migrated' || fromLegacyKey) {
    // Keep the exact pre-migration bytes so nothing is ever lost.
    const backupKey = await writeBackup(
      ctx.stores,
      `${BACKUP_KEY_PREFIX}v${result.fromVersion}_${stamp(now)}`,
      raw,
    );
    if (!backupKey) {
      notices.push({
        kind: 'migration-failed',
        message: 'Saved data needs an upgrade but a safety backup could not be written. Saving is disabled this session.',
      });
      return { state, backend: source.name, readOnly: true, notices };
    }
    state = {
      ...state,
      meta: {
        ...state.meta,
        migratedFrom: result.fromVersion,
        migratedAt: now(),
        backupNoticePending: true,
      },
    };
    notices.push({
      kind: fromLegacyKey ? 'legacy-imported' : 'migrated',
      message: `Saved data was upgraded from schema v${result.fromVersion} to v${result.toVersion}. The original was kept under "${backupKey}". Export a fresh backup now.`,
      backupKey,
    });
    // Persist the upgraded document so the migration only runs once.
    const saved = await saveState(state, ctx, false);
    if (saved.notice) notices.push(saved.notice);
    return { state: saved.state, backend: saved.backend, readOnly: false, notices };
  }

  return { state, backend: source.name, readOnly: false, notices };
}

export interface SaveResult {
  ok: boolean;
  state: AppState;
  backend: KVStore['name'];
  notice?: StorageNotice;
}

export async function saveState(state: AppState, ctx: StorageContext, readOnly: boolean): Promise<SaveResult> {
  const now = ctx.now ?? (() => new Date().toISOString());
  if (readOnly) return { ok: false, state, backend: ctx.stores[0]?.name ?? 'memory' };
  const next = { ...state, updatedAt: now() };
  const json = JSON.stringify(next);
  for (let i = 0; i < ctx.stores.length; i++) {
    const s = ctx.stores[i];
    try {
      await s.set(STORAGE_KEY, json);
      return {
        ok: true,
        state: next,
        backend: s.name,
        notice:
          i > 0
            ? { kind: 'storage-fallback', message: `Primary storage refused the write; data saved to ${s.name} instead.` }
            : undefined,
      };
    } catch {
      /* fall through to next backend */
    }
  }
  return {
    ok: false,
    state,
    backend: 'memory',
    notice: { kind: 'no-persistence', message: 'Could not save to any browser storage. Export your data to keep it.' },
  };
}

/** Default backend chain for the browser: localStorage first, IndexedDB as fallback. */
export function browserStores(): KVStore[] {
  return [localStorageKV(), indexedDbKV()].filter((s): s is KVStore => s !== null);
}

export async function listBackupKeys(ctx: StorageContext): Promise<string[]> {
  const all = new Set<string>();
  for (const s of ctx.stores) {
    try {
      for (const k of await s.keys()) if (k.startsWith(BACKUP_KEY_PREFIX) || k.startsWith(CORRUPT_KEY_PREFIX)) all.add(k);
    } catch {
      /* ignore */
    }
  }
  return [...all].sort().reverse();
}
