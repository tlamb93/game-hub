import { useRef, useState } from 'react';
import type { GameRecord } from '../data/types';
import { useAppState } from '../state/AppStateProvider';
import { CURRENT_SCHEMA_VERSION, STORAGE_KEY, type AppState, type ThemePref } from '../lib/storage/schema';
import { buildExport, downloadJson, exportFilename, parseImport } from '../lib/storage/transfer';
import { href } from '../lib/router';
import { isDiscoverId, titleFromDiscoverId } from '../data/discover';
import { AlertIcon, CheckIcon, DatabaseIcon, Section, cx } from '../components/ui';

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  return `${Math.floor(d / 86400)} days ago`;
}

export function DataView({ games, disclaimer }: { games: GameRecord[]; disclaimer: string }) {
  const { state, readOnly, backend, backups, lastSavedAt, update, applyImport, markExported } = useAppState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ state: AppState; migratedFrom: number | null; name: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const byId = new Map(games.map((g) => [g.id, g]));
  const counts = {
    saved: state.lists.saved?.gameIds.length ?? 0,
    ratings: Object.keys(state.ratings).length,
    notes: Object.keys(state.notes).length,
  };
  const hasData = counts.saved + counts.ratings + counts.notes > 0;
  const stale = hasData && (!state.meta.lastExportAt || Date.now() - Date.parse(state.meta.lastExportAt) > 30 * 86400_000);

  const doExport = () => {
    downloadJson(exportFilename(), buildExport(state));
    markExported();
    setMsg({ ok: true, text: 'Backup downloaded.' });
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const res = parseImport(await f.text());
    if (fileRef.current) fileRef.current.value = '';
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setPending({ state: res.state, migratedFrom: res.migratedFrom, name: f.name });
    setMsg(null);
  };

  const confirmImport = (mode: 'replace' | 'merge') => {
    if (!pending) return;
    if (mode === 'replace' && hasData) {
      // Safety net: give the user a copy of what they're about to replace.
      downloadJson(`gamehub-pre-import-${new Date().toISOString().slice(0, 10)}.json`, buildExport(state));
    }
    applyImport(pending.state, mode);
    setMsg({ ok: true, text: `Imported ${pending.name} (${mode}).${pending.migratedFrom !== null ? ` Upgraded from schema v${pending.migratedFrom}.` : ''}` });
    setPending(null);
  };

  const setTheme = (t: ThemePref) => update((s) => ({ ...s, preferences: { ...s.preferences, theme: t } }));

  return (
    <div className="animate-fade-in space-y-10">
      <div>
        <div className="label mb-1">Saved lists / data</div>
        <h1 className="text-3xl font-bold tracking-tight">Your data, in your browser</h1>
        <p className="mt-2 max-w-2xl text-zinc-600 dark:text-zinc-400">
          No account and no server. Saved games, notes and preferences live in this browser’s storage. Export a backup to move between devices or browsers, or before clearing site data.
        </p>
      </div>

      {(stale || state.meta.backupNoticePending) && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
          <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            {state.meta.backupNoticePending
              ? `Your data was upgraded from schema v${state.meta.migratedFrom} to v${CURRENT_SCHEMA_VERSION}. A pre-upgrade copy is stored locally, but export a fresh backup to be safe.`
              : `You haven't exported a backup ${state.meta.lastExportAt ? 'in over 30 days' : 'yet'}. Browser storage can be cleared by the browser or by "clear site data".`}
          </div>
          <button className="btn shrink-0" onClick={doExport}>
            Export now
          </button>
        </div>
      )}

      {msg && (
        <div className={cx('flex items-center gap-2 rounded-xl p-3 text-sm', msg.ok ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' : 'bg-red-500/10 text-red-800 dark:text-red-300')} role="status">
          {msg.ok ? <CheckIcon /> : <AlertIcon />} {msg.text}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card space-y-4 p-6">
          <h2 className="flex items-center gap-2 font-semibold">
            <DatabaseIcon /> Backup & restore
          </h2>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={doExport}>
              Export JSON
            </button>
            <button className="btn-ghost" onClick={() => fileRef.current?.click()} disabled={readOnly}>
              Import JSON…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          {pending && (
            <div className="rounded-xl border border-violet-500/40 bg-violet-500/5 p-4 text-sm">
              <p className="font-medium">Import “{pending.name}”?</p>
              <p className="mt-1 text-zinc-500">
                {pending.state.lists.saved?.gameIds.length ?? 0} saved · {Object.keys(pending.state.notes).length} notes · {Object.keys(pending.state.ratings).length} ratings
                {pending.migratedFrom !== null && ` · will be upgraded from schema v${pending.migratedFrom}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn" onClick={() => confirmImport('merge')}>
                  Merge (keep both)
                </button>
                <button className="btn-ghost" onClick={() => confirmImport('replace')}>
                  Replace{hasData ? ' (downloads a copy first)' : ''}
                </button>
                <button className="btn-ghost" onClick={() => setPending(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-zinc-500">Last export</dt>
            <dd>{ago(state.meta.lastExportAt)}</dd>
            <dt className="text-zinc-500">Last import</dt>
            <dd>{ago(state.meta.lastImportAt)}</dd>
            <dt className="text-zinc-500">Last saved</dt>
            <dd>{ago(lastSavedAt ?? state.updatedAt)}</dd>
          </dl>
        </div>

        <div className="card space-y-3 p-6">
          <h2 className="font-semibold">Storage status</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-zinc-500">Backend</dt>
            <dd className="font-mono">{backend}</dd>
            <dt className="text-zinc-500">Key</dt>
            <dd className="font-mono text-xs">{STORAGE_KEY}</dd>
            <dt className="text-zinc-500">Schema version</dt>
            <dd className="font-mono">
              v{state.schemaVersion} <span className="text-zinc-500">(app v{CURRENT_SCHEMA_VERSION})</span>
            </dd>
            <dt className="text-zinc-500">Mode</dt>
            <dd>{readOnly ? <span className="font-semibold text-amber-600">Read-only (protecting data)</span> : 'Read / write'}</dd>
            <dt className="text-zinc-500">Created</dt>
            <dd>{new Date(state.createdAt).toLocaleDateString()}</dd>
            <dt className="text-zinc-500">Local safety copies</dt>
            <dd>{backups.length}</dd>
          </dl>
          {backups.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-zinc-500">Show keys</summary>
              <ul className="mt-2 space-y-1 font-mono">
                {backups.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      <Section eyebrow={`${counts.saved} games`} title="Saved list">
        {counts.saved === 0 ? (
          <p className="text-sm text-zinc-500">
            Nothing saved yet. Open a game and press <b>Save</b>.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {state.lists.saved.gameIds.map((id) => {
              const g = byId.get(id);
              const live = isDiscoverId(id);
              return (
                <li key={id}>
                  <a href={live ? href({ name: 'explore', title: titleFromDiscoverId(id) }) : href({ name: 'game', id, tab: null })} className="card flex items-center justify-between p-3 text-sm hover:border-violet-400">
                    <span className="font-medium">{g?.title ?? (live ? titleFromDiscoverId(id) : id)}</span>
                    {state.notes[id] && <span className="chip">note</span>}
                    {!g && <span className="chip">{live ? 'live profile' : 'not in catalog'}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-zinc-500">Coming in v2: multiple lists (Playing, Backlog), personal ratings and recommendations. The storage schema already has room for them.</p>
      </Section>

      <Section title="Preferences">
        <div className="card flex flex-wrap items-center gap-6 p-5 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-zinc-500">Theme</span>
            {(['dark', 'light', 'system'] as ThemePref[]).map((t) => (
              <button key={t} onClick={() => setTheme(t)} aria-pressed={state.preferences.theme === t} className={cx('rounded-lg px-3 py-1 capitalize', state.preferences.theme === t ? 'bg-violet-600 text-white' : 'btn-ghost !py-1')}>
                {t}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={state.preferences.reduceMotion} onChange={(e) => update((s) => ({ ...s, preferences: { ...s.preferences, reduceMotion: e.target.checked } }))} className="h-4 w-4 accent-violet-600" />
            Reduce motion
          </label>
        </div>
      </Section>

      <Section title="About the data">
        <div className="card space-y-2 p-5 text-sm text-zinc-600 dark:text-zinc-400">
          <p>{disclaimer}</p>
          <p>
            Game records are loaded from <code className="font-mono">data/games.json</code>. They are never scraped live, because Metacritic, OpenCritic, Reddit and Steam block cross-origin requests from static sites. Every record shows its <b>Data as of</b> date and verification status.
          </p>
        </div>
      </Section>
    </div>
  );
}
