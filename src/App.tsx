import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GameRecord } from './data/types';
import { loadGames } from './data/games';
import { href, useHashRoute } from './lib/router';
import { sortGames, type SortKey } from './lib/search';
import { useAppState } from './state/AppStateProvider';
import { CatalogView } from './views/CatalogView';
import { GameDetailView, TABS } from './views/GameDetailView';
import { DataView } from './views/DataView';
import { ExploreGameView } from './views/ExploreGameView';
import { AiGenerateView } from './views/AiGenerateView';
import { LibraryView } from './views/LibraryView';
import { RateView } from './views/RateView';
import { aiIdFor, deleteAiGame, loadAiGames, saveAiGame } from './data/aiGames';
import { inClaude } from './lib/claude';
import { AlertIcon, DatabaseIcon, GridIcon, LibraryIcon, MoonIcon, SunIcon, XIcon, cx } from './components/ui';

type Load = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; games: GameRecord[]; disclaimer: string };

export default function App() {
  const { route, navigate } = useHashRoute();
  const { state, update, notices, dismissNotice, ready } = useAppState();
  const [data, setData] = useState<Load>({ status: 'loading' });

  const fetchData = useCallback(() => {
    setData({ status: 'loading' });
    loadGames()
      .then((r) => setData({ status: 'ready', ...r }))
      .catch((e: Error) => setData({ status: 'error', error: e.message }));
  }, []);
  useEffect(fetchData, [fetchData]);

  // Inside Claude, games Claude has written are kept in the artifact's database.
  const aiMode = useMemo(() => inClaude(), []);
  const [aiGames, setAiGames] = useState<GameRecord[]>([]);
  const [rewrite, setRewrite] = useState<string | null>(null);
  useEffect(() => {
    loadAiGames().then(setAiGames).catch(() => {});
  }, []);

  const curated = data.status === 'ready' ? data.games : [];
  const games = useMemo(() => {
    const ids = new Set(curated.map((g) => g.id));
    return [...curated, ...aiGames.filter((g) => !ids.has(g.id))];
  }, [curated, aiGames]);

  const onGenerated = useCallback(
    (g: GameRecord) => {
      setAiGames((list) => [...list.filter((x) => x.id !== g.id), g]);
      setRewrite(null);
      saveAiGame(g);
      navigate({ name: 'game', id: g.id, tab: null }, { replace: true });
    },
    [navigate],
  );
  const ordered = useMemo(() => sortGames(games, state.preferences.sort as SortKey), [games, state.preferences.sort]);

  const theme = state.preferences.theme;
  const dark = theme === 'dark' || (theme === 'system' && !matchMedia('(prefers-color-scheme: light)').matches);
  const toggleTheme = () => update((s) => ({ ...s, preferences: { ...s.preferences, theme: dark ? 'light' : 'dark' } }));

  useEffect(() => {
    const game = route.name === 'game' ? games.find((g) => g.id === route.id) : undefined;
    document.title = game ? `${game.title} · Game Hub` : route.name === 'explore' ? `${route.title} · Game Hub` : route.name === 'data' ? 'Your data · Game Hub' : route.name === 'library' ? 'Your library · Game Hub' : route.name === 'rate' ? 'Rate games · Game Hub' : 'Game Hub';
  }, [route, games]);

  let body: React.ReactNode;
  if (data.status === 'loading' || !ready) body = <Skeleton />;
  else if (data.status === 'error')
    body = (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <AlertIcon className="mx-auto mb-3 h-8 w-8 text-red-500" />
        <p className="font-semibold">Couldn’t load the game catalog.</p>
        <p className="mt-1 text-sm text-zinc-500">{data.error}</p>
        <button className="btn mt-4" onClick={fetchData}>
          Retry
        </button>
      </div>
    );
  else if (route.name === 'game') {
    const i = ordered.findIndex((g) => g.id === route.id);
    body =
      i < 0 ? (
        <div className="card p-8 text-center">
          <p className="font-semibold">Game “{route.id}” not found.</p>
          <a className="btn mt-4" href={href({ name: 'catalog' })}>
            Back to catalog
          </a>
        </div>
      ) : (
        <GameDetailView
          key={route.id}
          game={ordered[i]}
          tab={route.tab}
          onTab={(t) => navigate({ name: 'game', id: route.id, tab: t === TABS[0].id ? null : t }, { replace: true })}
          onBack={() => navigate({ name: 'catalog' })}
          neighbours={{ prev: ordered[i - 1], next: ordered[i + 1] }}
          ai={
            aiMode && ordered[i].verification.status === 'ai-generated'
              ? {
                  onRegenerate: () => {
                    setRewrite(ordered[i].title);
                    navigate({ name: 'explore', title: ordered[i].title });
                  },
                  onRemove: () => {
                    const id = ordered[i].id;
                    setAiGames((list) => list.filter((x) => x.id !== id));
                    deleteAiGame(id);
                    navigate({ name: 'catalog' });
                  },
                }
              : undefined
          }
        />
      );
  } else if (route.name === 'explore') {
    const known = games.find((g) => g.id === aiIdFor(route.title) || g.title.toLowerCase() === route.title.toLowerCase());
    if (known && rewrite !== route.title)
      body = <GameDetailView key={known.id} game={known} tab={null} onTab={(t) => navigate({ name: 'game', id: known.id, tab: t === TABS[0].id ? null : t }, { replace: true })} onBack={() => navigate({ name: 'catalog' })} neighbours={{}} />;
    else if (aiMode) body = <AiGenerateView key={route.title} title={route.title} onDone={onGenerated} onBack={() => navigate({ name: 'catalog' })} />;
    else body = <ExploreGameView title={route.title} onBack={() => navigate({ name: 'catalog' })} />;
  } else if (route.name === 'rate') body = <RateView games={games} onBack={() => history.length > 1 ? history.back() : navigate({ name: 'catalog' })} />;
  else if (route.name === 'library') body = <LibraryView games={games} tab={route.tab ?? 'picks'} aiMode={aiMode} />;
  else if (route.name === 'data') body = <DataView games={games} disclaimer={data.disclaimer} />;
  else body = <CatalogView games={games} onOpen={(id) => navigate({ name: 'game', id, tab: null })} onExplore={(title) => navigate({ name: 'explore', title })} aiMode={aiMode} />;

  const navItem = (name: 'catalog' | 'library' | 'data', label: string, Icon: typeof GridIcon) => {
    const on = route.name === name || (name === 'catalog' && (route.name === 'game' || route.name === 'explore')) || (name === 'library' && route.name === 'rate');
    return (
      <a
        href={href({ name } as never)}
        aria-current={on ? 'page' : undefined}
        className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition', on ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-white/5')}
      >
        <Icon className="h-4 w-4" /> <span className="hidden sm:inline">{label}</span>
      </a>
    );
  };

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-violet-600 focus:px-3 focus:py-1 focus:text-white">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-zinc-50/80 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#0b0b12]/80">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4">
          <a href="#catalog" className="flex items-center gap-2 font-bold tracking-tight">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-7 w-7" /> Game Hub
          </a>
          <nav className="flex items-center gap-1" aria-label="Main">
            {navItem('catalog', 'Search & Catalog', GridIcon)}
            {navItem('library', 'Library', LibraryIcon)}
            {navItem('data', 'Saved / Data', DatabaseIcon)}
            <button onClick={toggleTheme} className="ml-1 rounded-lg p-2 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/5" aria-label="Toggle theme">
              {dark ? <SunIcon /> : <MoonIcon />}
            </button>
          </nav>
        </div>
      </header>

      {notices.length > 0 && (
        <div className="mx-auto max-w-7xl space-y-2 px-4 pt-4" role="region" aria-label="Storage notices">
          {notices.map((n, i) => (
            <div key={i} className={cx('flex items-start gap-3 rounded-xl border p-3 text-sm', n.kind === 'storage-fallback' ? 'border-sky-500/30 bg-sky-500/10' : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200')}>
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">
                {n.message}{' '}
                <a className="font-semibold underline" href={href({ name: 'data' })}>
                  Go to backups
                </a>
              </span>
              <button onClick={() => dismissNotice(i)} aria-label="Dismiss" className="rounded p-0.5 hover:bg-black/10">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
        {body}
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-10 pt-4 text-xs text-zinc-500">
        <p>
          {aiMode
            ? 'Built-in records are sample-grade; games Claude writes are labelled AI-generated and dated. Not affiliated with Valve, Metacritic, OpenCritic or any outlet. Your saved lists and notes stay in this browser.'
            : 'Static, zero-backend build. Data is sample-grade and labelled per record. Not affiliated with Valve, Metacritic, OpenCritic or any outlet. Your data never leaves this browser.'}
        </p>
      </footer>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Loading">
      <div className="h-48 rounded-3xl bg-zinc-200 dark:bg-white/5" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-72 rounded-2xl bg-zinc-200 dark:bg-white/5" />
        ))}
      </div>
    </div>
  );
}
