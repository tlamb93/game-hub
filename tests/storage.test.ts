import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_KEY_PREFIX,
  CORRUPT_KEY_PREFIX,
  CURRENT_SCHEMA_VERSION,
  LEGACY_KEYS,
  STORAGE_KEY,
  createDefaultState,
} from '../src/lib/storage/schema';
import { MIGRATIONS, MigrationError, detectVersion, runMigrations, type Migration } from '../src/lib/storage/migrations';
import { loadState, localStorageKV, memoryKV, saveState, type KVStore, type StorageContext } from '../src/lib/storage/persistence';
import { buildExport, mergeStates, parseImport } from '../src/lib/storage/transfer';

const NOW = '2026-12-18T12:00:00.000Z';
const now = () => NOW;

function lsCtx(extra: Partial<StorageContext> = {}): StorageContext {
  return { stores: [localStorageKV()!], now, ...extra };
}
const allKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);

beforeEach(() => localStorage.clear());

describe('storage key contract', () => {
  it('uses the versioned namespace key', () => {
    expect(STORAGE_KEY).toBe('gamehub_state_v1');
  });
  it('has a contiguous migration chain up to the current schema', () => {
    for (let v = 0; v < CURRENT_SCHEMA_VERSION; v++) {
      const m = MIGRATIONS.filter((x) => x.from === v);
      expect(m, `exactly one migration from v${v}`).toHaveLength(1);
      expect(m[0].to).toBe(v + 1);
    }
  });
});

describe('runMigrations', () => {
  it('detects versions (unversioned objects are v0)', () => {
    expect(detectVersion({})).toBe(0);
    expect(detectVersion({ schemaVersion: 3 })).toBe(3);
    expect(() => detectVersion(null)).toThrow();
    expect(() => detectVersion({ schemaVersion: 'x' })).toThrow();
  });

  it('migrates the prototype v0 shape without losing user data', () => {
    const v0 = { favorites: ['hades', 'balatro'], ratings: { hades: 9.5 }, notes: { hades: 'great on deck' }, theme: 'light', customField: 42 };
    const r = runMigrations(v0);
    expect(r.status).toBe('migrated');
    expect(r.fromVersion).toBe(0);
    expect(r.state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(r.state.lists.saved.gameIds).toEqual(['hades', 'balatro']);
    expect(r.state.ratings.hades.score).toBe(95);
    expect(r.state.notes.hades.text).toBe('great on deck');
    expect(r.state.preferences.theme).toBe('light');
    expect((r.state as unknown as Record<string, unknown>).customField).toBe(42); // unknown fields survive
  });

  it('never mutates the input document', () => {
    const v0 = { favorites: ['hades'] };
    const snapshot = JSON.stringify(v0);
    runMigrations(v0);
    expect(JSON.stringify(v0)).toBe(snapshot);
  });

  it('is a no-op (status current) for current-version data and keeps unknown fields', () => {
    const s = { ...createDefaultState(NOW), futureThing: { a: 1 } };
    const r = runMigrations(s);
    expect(r.status).toBe('current');
    expect(r.applied).toEqual([]);
    expect((r.state as unknown as Record<string, unknown>).futureThing).toEqual({ a: 1 });
  });

  it('fills defaults for fields missing from older-but-same-version data', () => {
    const partial = { schemaVersion: 1, lists: {}, ratings: { x: { score: 50, updatedAt: NOW } } };
    const r = runMigrations(partial);
    expect(r.state.lists.saved.gameIds).toEqual([]);
    expect(r.state.preferences.theme).toBe('dark');
    expect(r.state.ratings.x.score).toBe(50);
  });

  it('reports newer-schema data as "newer" and returns it untouched', () => {
    const future = { schemaVersion: CURRENT_SCHEMA_VERSION + 5, lists: { saved: { gameIds: ['z'] } } };
    const r = runMigrations(future);
    expect(r.status).toBe('newer');
    expect(r.state).toBe(future);
  });

  it('runs a multi-step chain in order (simulated future versions)', () => {
    const chain: Migration[] = [
      ...MIGRATIONS,
      { from: 1, to: 2, description: 'add tags', migrate: (d) => ({ ...d, tags: [] }) },
      { from: 2, to: 3, description: 'rename', migrate: (d) => ({ ...d, renamed: true }) },
    ];
    const r = runMigrations({ favorites: ['a'] }, chain, 3);
    expect(r.applied).toHaveLength(3);
    expect(r.state.schemaVersion).toBe(3);
    expect((r.state as unknown as Record<string, unknown>).renamed).toBe(true);
    expect(r.state.lists.saved.gameIds).toEqual(['a']);
  });

  it('throws MigrationError on a gap or a failing step', () => {
    expect(() => runMigrations({ schemaVersion: 1 }, MIGRATIONS, 2)).toThrow(MigrationError);
    const bad: Migration[] = [{ from: 0, to: 1, description: 'boom', migrate: () => { throw new Error('boom'); } }];
    expect(() => runMigrations({}, bad, 1)).toThrow(/boom/);
  });
});

describe('loadState / saveState (localStorage)', () => {
  it('starts fresh when nothing is stored, and does not write until saved', async () => {
    const r = await loadState(lsCtx());
    expect(r.readOnly).toBe(false);
    expect(r.notices).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('round-trips state', async () => {
    const s = createDefaultState(NOW);
    s.lists.saved.gameIds.push('hades');
    s.notes.hades = { text: 'hi', updatedAt: NOW };
    await saveState(s, lsCtx(), false);
    const r = await loadState(lsCtx());
    expect(r.state.lists.saved.gameIds).toEqual(['hades']);
    expect(r.state.notes.hades.text).toBe('hi');
    expect(r.notices).toEqual([]);
  });

  it('migrates old data, writes a byte-exact backup first, and persists the upgrade', async () => {
    const raw = JSON.stringify({ favorites: ['elden-ring'], notes: { 'elden-ring': 'Malenia…' } });
    localStorage.setItem(STORAGE_KEY, raw);
    const r = await loadState(lsCtx());
    expect(r.readOnly).toBe(false);
    expect(r.notices[0].kind).toBe('migrated');
    const backupKey = r.notices[0].backupKey!;
    expect(backupKey.startsWith(`${BACKUP_KEY_PREFIX}v0_`)).toBe(true);
    expect(localStorage.getItem(backupKey)).toBe(raw); // exact original bytes
    expect(r.state.meta.backupNoticePending).toBe(true);
    expect(r.state.meta.migratedFrom).toBe(0);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(stored.lists.saved.gameIds).toEqual(['elden-ring']);

    // Second load: no migration, no new backup.
    const before = allKeys().length;
    const r2 = await loadState(lsCtx());
    expect(r2.notices).toEqual([]);
    expect(allKeys().length).toBe(before);
  });

  it('imports prototype data from a legacy key without deleting it', async () => {
    const raw = JSON.stringify({ favorites: ['hades'] });
    localStorage.setItem(LEGACY_KEYS[0], raw);
    const r = await loadState(lsCtx());
    expect(r.notices[0].kind).toBe('legacy-imported');
    expect(r.state.lists.saved.gameIds).toEqual(['hades']);
    expect(localStorage.getItem(LEGACY_KEYS[0])).toBe(raw);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('preserves corrupt JSON under a separate key before starting fresh', async () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    const r = await loadState(lsCtx());
    expect(r.notices[0].kind).toBe('corrupt');
    const key = r.notices[0].backupKey!;
    expect(key.startsWith(CORRUPT_KEY_PREFIX)).toBe(true);
    expect(localStorage.getItem(key)).toBe('{not json');
  });

  it('opens newer-schema data read-only and refuses to overwrite it', async () => {
    const future = JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, lists: { saved: { id: 'saved', name: 'Saved', gameIds: ['x'], createdAt: NOW } }, newField: true });
    localStorage.setItem(STORAGE_KEY, future);
    const r = await loadState(lsCtx());
    expect(r.readOnly).toBe(true);
    expect(r.notices[0].kind).toBe('newer-version');
    expect(r.state.lists.saved.gameIds).toEqual(['x']);
    const res = await saveState(r.state, lsCtx(), r.readOnly);
    expect(res.ok).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(future); // untouched
  });

  it('leaves data untouched and goes read-only when a migration fails', async () => {
    const raw = JSON.stringify({ favorites: ['a'] });
    localStorage.setItem(STORAGE_KEY, raw);
    const bad: Migration[] = [{ from: 0, to: 1, description: 'x', migrate: () => { throw new Error('nope'); } }];
    const r = await loadState(lsCtx({ migrations: bad }));
    expect(r.readOnly).toBe(true);
    expect(r.notices[0].kind).toBe('migration-failed');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it('simulated redeploy with a new schema version keeps all user data', async () => {
    // Deploy A (v1) saves data…
    const s = createDefaultState(NOW);
    s.lists.saved.gameIds = ['hades', 'balatro'];
    s.notes.balatro = { text: 'one more run', updatedAt: NOW };
    await saveState(s, lsCtx(), false);
    const v1raw = localStorage.getItem(STORAGE_KEY)!;
    // …Deploy B ships schema v2.
    const v2: Migration[] = [...MIGRATIONS, { from: 1, to: 2, description: 'v2', migrate: (d) => ({ ...d, wishlistPriority: {} }) }];
    const r = await loadState(lsCtx({ migrations: v2, targetVersion: 2 }));
    expect(r.state.schemaVersion).toBe(2);
    expect(r.state.lists.saved.gameIds).toEqual(['hades', 'balatro']);
    expect(r.state.notes.balatro.text).toBe('one more run');
    expect(localStorage.getItem(r.notices[0].backupKey!)).toBe(v1raw);
  });
});

describe('backend fallback', () => {
  function failingStore(): KVStore {
    return {
      name: 'localStorage',
      get: async () => null,
      set: async () => { throw new DOMException('quota', 'QuotaExceededError'); },
      keys: async () => [],
    };
  }

  it('falls back to the next backend when the primary write fails', async () => {
    const mem = memoryKV();
    const ctx: StorageContext = { stores: [failingStore(), mem], now };
    const res = await saveState(createDefaultState(NOW), ctx, false);
    expect(res.ok).toBe(true);
    expect(res.backend).toBe('memory');
    expect(res.notice?.kind).toBe('storage-fallback');
    expect(await mem.get(STORAGE_KEY)).not.toBeNull();
  });

  it('loads the freshest copy across backends', async () => {
    const older = { ...createDefaultState(NOW), updatedAt: '2026-01-01T00:00:00Z', notes: { a: { text: 'old', updatedAt: NOW } } };
    const newer = { ...createDefaultState(NOW), updatedAt: '2026-06-01T00:00:00Z', notes: { a: { text: 'new', updatedAt: NOW } } };
    const ctx: StorageContext = { stores: [memoryKV({ [STORAGE_KEY]: JSON.stringify(older) }), memoryKV({ [STORAGE_KEY]: JSON.stringify(newer) })], now };
    const r = await loadState(ctx);
    expect(r.state.notes.a.text).toBe('new');
  });
});

describe('export / import', () => {
  it('round-trips through the export envelope', () => {
    const s = createDefaultState(NOW);
    s.lists.saved.gameIds = ['hades'];
    const r = parseImport(JSON.stringify(buildExport(s, NOW)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.lists.saved.gameIds).toEqual(['hades']);
  });

  it('upgrades an old (v0) export on import', () => {
    const r = parseImport(JSON.stringify({ favorites: ['dead-cells'] }));
    expect(r.ok && r.migratedFrom).toBe(0);
  });

  it('rejects invalid JSON and newer-schema backups with a message', () => {
    expect(parseImport('nope').ok).toBe(false);
    const r = parseImport(JSON.stringify({ app: 'game-hub', state: { schemaVersion: 99 } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/newer/);
  });

  it('merges lists by union and keeps the newer note', () => {
    const a = createDefaultState(NOW);
    a.lists.saved.gameIds = ['x', 'y'];
    a.notes.x = { text: 'old', updatedAt: '2026-01-01T00:00:00Z' };
    const b = createDefaultState(NOW);
    b.lists.saved.gameIds = ['y', 'z'];
    b.notes.x = { text: 'new', updatedAt: '2026-06-01T00:00:00Z' };
    const m = mergeStates(a, b);
    expect(m.lists.saved.gameIds).toEqual(['x', 'y', 'z']);
    expect(m.notes.x.text).toBe('new');
  });
});
