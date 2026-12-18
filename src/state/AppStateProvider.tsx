import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  browserStores,
  listBackupKeys,
  loadState,
  saveState,
  type KVStore,
  type StorageContext,
  type StorageNotice,
} from '../lib/storage/persistence';
import { createDefaultState, type AppState } from '../lib/storage/schema';
import { mergeStates } from '../lib/storage/transfer';

interface AppStateApi {
  ready: boolean;
  state: AppState;
  readOnly: boolean;
  backend: KVStore['name'];
  notices: StorageNotice[];
  backups: string[];
  lastSavedAt: string | null;
  update: (fn: (s: AppState) => AppState) => void;
  dismissNotice: (i: number) => void;
  applyImport: (incoming: AppState, mode: 'replace' | 'merge') => void;
  markExported: () => void;
  refreshBackups: () => void;
}

const Ctx = createContext<AppStateApi | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const ctxRef = useRef<StorageContext>({ stores: browserStores() });
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AppState>(() => createDefaultState());
  const [readOnly, setReadOnly] = useState(false);
  const [backend, setBackend] = useState<KVStore['name']>('localStorage');
  const [notices, setNotices] = useState<StorageNotice[]>([]);
  const [backups, setBackups] = useState<string[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const dirty = useRef(false);

  const refreshBackups = useCallback(() => {
    listBackupKeys(ctxRef.current).then(setBackups);
  }, []);

  useEffect(() => {
    loadState(ctxRef.current).then((r) => {
      setState(r.state);
      setReadOnly(r.readOnly);
      setBackend(r.backend);
      setNotices(r.notices);
      setReady(true);
      refreshBackups();
    });
  }, [refreshBackups]);

  // Debounced persistence.
  useEffect(() => {
    if (!ready || !dirty.current) return;
    const t = setTimeout(async () => {
      dirty.current = false;
      const res = await saveState(state, ctxRef.current, readOnly);
      if (res.ok) {
        setBackend(res.backend);
        setLastSavedAt(res.state.updatedAt);
      }
      if (res.notice) setNotices((n) => (n.some((x) => x.kind === res.notice!.kind) ? n : [...n, res.notice!]));
    }, 250);
    return () => clearTimeout(t);
  }, [state, ready, readOnly]);

  // Cross-tab sync: if another tab saved, pick it up (only if we have no pending edits).
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== 'gamehub_state_v1' || !e.newValue || dirty.current) return;
      loadState(ctxRef.current).then((r) => !r.readOnly && setState(r.state));
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  // Theme + motion side effects.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const t = state.preferences.theme;
      const dark = t === 'dark' || (t === 'system' && !matchMedia('(prefers-color-scheme: light)').matches);
      root.classList.toggle('dark', dark);
      root.classList.toggle('reduce-motion', state.preferences.reduceMotion);
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.preferences.theme, state.preferences.reduceMotion]);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    dirty.current = true;
    setState((s) => fn(s));
  }, []);

  const api = useMemo<AppStateApi>(
    () => ({
      ready,
      state,
      readOnly,
      backend,
      notices,
      backups,
      lastSavedAt,
      update,
      refreshBackups,
      dismissNotice: (i) => {
        setNotices((n) => n.filter((_, j) => j !== i));
        update((s) => ({ ...s, meta: { ...s.meta, backupNoticePending: false } }));
      },
      applyImport: (incoming, mode) =>
        update((s) => {
          const base = mode === 'merge' ? mergeStates(s, incoming) : incoming;
          return { ...base, meta: { ...base.meta, lastImportAt: new Date().toISOString() } };
        }),
      markExported: () =>
        update((s) => ({ ...s, meta: { ...s.meta, lastExportAt: new Date().toISOString(), backupNoticePending: false } })),
    }),
    [ready, state, readOnly, backend, notices, backups, lastSavedAt, update, refreshBackups],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAppState(): AppStateApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppState must be used inside <AppStateProvider>');
  return v;
}

/** Convenience helpers for the "Saved" list. */
export function useSaved(gameId: string) {
  const { state, update } = useAppState();
  const saved = state.lists.saved?.gameIds.includes(gameId) ?? false;
  const toggle = () =>
    update((s) => {
      const list = s.lists.saved;
      const ids = list.gameIds.includes(gameId) ? list.gameIds.filter((x) => x !== gameId) : [...list.gameIds, gameId];
      return { ...s, lists: { ...s.lists, saved: { ...list, gameIds: ids } } };
    });
  return { saved, toggle };
}

/** Quick personal rating for one game. `set(null)` clears it. */
export function useRating(gameId: string, title?: string) {
  const { state, update, readOnly } = useAppState();
  const r = state.ratings[gameId];
  const set = (score: number | null) =>
    update((s) => {
      const ratings = { ...s.ratings };
      if (score === null) delete ratings[gameId];
      else ratings[gameId] = { score, updatedAt: new Date().toISOString(), ...(title ? { title } : {}) };
      return { ...s, ratings };
    });
  return { score: r?.score ?? null, set, readOnly };
}
