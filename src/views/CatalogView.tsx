import { useEffect, useMemo, useRef, useState } from 'react';
import type { DeckTier, GameRecord } from '../data/types';
import { DECK_TIER_INFO, DECK_TIER_ORDER, allTags, deckScore } from '../data/games';
import { criticConsensus } from '../lib/normalize';
import { filterGames, parseQuery, sortGames, type SortKey } from '../lib/search';
import { searchGames, type DiscoverHit } from '../data/discover';
import { href } from '../lib/router';
import { useAppState } from '../state/AppStateProvider';
import { RatingBadge } from '../components/Rating';
import { MIN_RATINGS_FOR_RECS } from '../lib/taste';
import { BookmarkIcon, HeartIcon, CompassIcon, ExternalIcon, Kbd, SafeImage, ScoreRing, SearchIcon, SparkIcon, TierBadge, XIcon, cx } from '../components/ui';

const LONGEVITY_LABEL = { 'play-once': 'Play once & beat', replayable: 'Replayable', forever: 'Forever game' } as const;

export function CatalogView({
  games,
  onOpen,
  onExplore,
  aiMode = false,
}: {
  games: GameRecord[];
  onOpen: (id: string) => void;
  onExplore: (title: string) => void;
  /** Inside Claude: unknown games are written by Claude instead of looked up on Wikipedia. */
  aiMode?: boolean;
}) {
  const { state, update } = useAppState();
  const [query, setQuery] = useState(() => sessionStorage.getItem('gh_q') ?? '');
  const [tiers, setTiers] = useState<DeckTier[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const sort = state.preferences.sort as SortKey;

  useEffect(() => sessionStorage.setItem('gh_q', query), [query]);

  const results = useMemo(() => sortGames(filterGames(games, { query, tiers, tags }), sort), [games, query, tiers, tags, sort]);
  const topTags = useMemo(() => allTags(games).slice(0, 14), [games]);
  const savedIds = state.lists.saved?.gameIds ?? [];
  const ratedCount = Object.keys(state.ratings).length;

  useEffect(() => setActive(-1), [query, tiers, tags]);

  // Live "any game" lookup for the free-text part of the query.
  const discoverText = useMemo(() => parseQuery(query).text.join(' '), [query]);
  const discover = useDiscover(aiMode ? '' : discoverText);
  const curatedTitles = useMemo(() => new Map(games.map((g) => [g.title.toLowerCase(), g.id])), [games]);
  const extraHits = discover.hits.filter((h) => !curatedTitles.has(h.title.toLowerCase()));

  // Global shortcuts: "/" or Ctrl/Cmd+K focuses search.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const columns = () => {
    const el = gridRef.current;
    if (!el) return 1;
    return getComputedStyle(el).gridTemplateColumns.split(' ').length;
  };

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (query) setQuery('');
      else inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === 'Enter' && results.length) {
      onOpen(results[Math.max(0, active)].id);
    } else if (e.key === 'Enter' && aiMode && discoverText.length >= 2) {
      onExplore(discoverText);
    } else if (e.key === 'Enter' && extraHits.length) {
      onExplore(extraHits[0].title);
    }
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    const cols = columns();
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
    if (e.key in moves) {
      e.preventDefault();
      const next = Math.max(0, Math.min(results.length - 1, (active < 0 ? 0 : active) + moves[e.key]));
      setActive(next);
      (gridRef.current?.querySelectorAll('a[data-card]')[next] as HTMLElement | undefined)?.focus();
    }
  };

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const hasFilters = query || tiers.length || tags.length;

  return (
    <div className="animate-fade-in">
      {/* Hero / search */}
      <div className="relative mb-8 overflow-hidden rounded-3xl border border-zinc-200 bg-gradient-to-br from-violet-100 via-white to-cyan-100 p-6 sm:p-10 dark:border-white/[0.07] dark:from-violet-950/60 dark:via-[#0d0d18] dark:to-cyan-950/40">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="relative max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Find your next game,{' '}
            <span className="bg-gradient-to-r from-violet-600 to-cyan-500 bg-clip-text text-transparent">the honest way.</span>
          </h1>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            Critic scores normalized to 0–100, community sentiment without the numbers, loop-by-loop comparisons, and Steam Deck <strong>LCD</strong> reality checks.
          </p>
          <div className="relative mt-6">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search any game, or filter: deck:a+  tag:roguelike  open:yes"
              aria-label="Search games"
              aria-controls="results"
              className="w-full rounded-2xl border border-zinc-200 bg-white/90 py-4 pl-12 pr-24 text-base shadow-lg shadow-violet-500/5 outline-none transition placeholder:text-zinc-400 focus:border-violet-400 focus:ring-4 focus:ring-violet-500/15 dark:border-white/10 dark:bg-black/40 dark:placeholder:text-zinc-500"
            />
            <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
              {query ? (
                <button className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/10" onClick={() => setQuery('')} aria-label="Clear search">
                  <XIcon />
                </button>
              ) : (
                <span className="hidden gap-1 sm:flex">
                  <Kbd>/</Kbd>
                </span>
              )}
            </div>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move, <Kbd>Enter</Kbd> to open, <Kbd>Esc</Kbd> to clear. Arrow keys also move around the grid.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <a href={href({ name: 'rate' })} className="btn inline-flex items-center gap-1.5">
              <HeartIcon className="h-4 w-4" /> Rate games
            </a>
            <a href={href({ name: 'library' })} className="text-sm font-medium text-violet-700 hover:underline dark:text-violet-300">
              {ratedCount >= MIN_RATINGS_FOR_RECS ? `Your library (${ratedCount}) and picks for you →` : `Rate ${MIN_RATINGS_FOR_RECS - ratedCount} more to unlock recommendations →`}
            </a>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1 w-28 shrink-0">Deck LCD tier</span>
          {DECK_TIER_ORDER.filter((t) => games.some((g) => g.steamDeck.tier === t)).map((t) => (
            <button
              key={t}
              onClick={() => setTiers((x) => toggle(x, t))}
              aria-pressed={tiers.includes(t)}
              className={cx(
                'rounded-full border px-3 py-1 text-xs font-semibold transition',
                tiers.includes(t)
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : 'border-zinc-200 hover:border-zinc-300 dark:border-white/10 dark:hover:border-white/25',
              )}
              title={DECK_TIER_INFO[t].blurb}
            >
              {t} · {DECK_TIER_INFO[t].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1 w-28 shrink-0">Tags</span>
          {topTags.map((t) => (
            <button
              key={t}
              onClick={() => setTags((x) => toggle(x, t))}
              aria-pressed={tags.includes(t)}
              className={cx(
                'rounded-full border px-2.5 py-1 text-xs transition',
                tags.includes(t)
                  ? 'border-cyan-500 bg-cyan-500/15 font-semibold text-cyan-700 dark:text-cyan-300'
                  : 'border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-white/10 dark:text-zinc-400 dark:hover:border-white/25',
              )}
            >
              #{t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-sm text-zinc-500" aria-live="polite">
            <strong className="text-zinc-900 dark:text-zinc-100">{results.length}</strong> of {games.length} games
            {hasFilters ? (
              <button
                className="ml-3 text-violet-600 hover:underline dark:text-violet-400"
                onClick={() => {
                  setQuery('');
                  setTiers([]);
                  setTags([]);
                }}
              >
                Reset filters
              </button>
            ) : null}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-zinc-500">Sort</span>
            <select
              value={sort}
              onChange={(e) => update((s) => ({ ...s, preferences: { ...s.preferences, sort: e.target.value as SortKey } }))}
              className="rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-zinc-900"
            >
              <option value="title">Title</option>
              <option value="critic">Critic consensus</option>
              <option value="deck">Deck LCD score</option>
              <option value="year">Newest</option>
              <option value="playtime">Longest main story</option>
            </select>
          </label>
        </div>
      </div>

      {/* Grid */}
      {results.length === 0 ? (
        discoverText.length >= 2 ? (
          <p className="mb-2 text-sm text-zinc-500">{aiMode ? 'No game in the hub matches yet. Claude can write one up for you below.' : 'No curated games match. Showing every game found on Wikipedia below.'}</p>
        ) : (
          <div className="card grid place-items-center p-12 text-center">
            <p className="text-lg font-semibold">No games match.</p>
            <p className="mt-1 text-sm text-zinc-500">Try removing a filter, or search a tag like “cozy” or “deck:b+”.</p>
          </div>
        )
      ) : (
        <div id="results" ref={gridRef} onKeyDown={onGridKey} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {results.map((g, i) => (
            <GameCard key={g.id} game={g} active={i === active} saved={savedIds.includes(g.id)} rating={state.ratings[g.id]?.score ?? null} onFocus={() => setActive(i)} />
          ))}
        </div>
      )}

      {aiMode && discoverText.length >= 2 && !results.some((g) => g.title.toLowerCase() === discoverText.toLowerCase()) && (
        <section className="mt-8 animate-fade-in" aria-live="polite">
          <a
            href={href({ name: 'explore', title: discoverText })}
            className="card group flex flex-wrap items-center justify-between gap-4 border-violet-400/40 bg-gradient-to-r from-violet-500/10 to-fuchsia-500/10 p-5 transition hover:-translate-y-0.5 hover:border-violet-400"
          >
            <span className="min-w-0">
              <span className="label mb-1 flex items-center gap-1.5">
                <SparkIcon className="h-3.5 w-3.5" /> Any game · written by Claude
              </span>
              <span className="block text-lg font-semibold tracking-tight group-hover:text-violet-700 dark:group-hover:text-violet-300">
                Get the full profile for “{discoverText}”
              </span>
              <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                All 10 sections: critic scores, community, loops, world, progression, playtime, Steam Deck LCD and more. Saved to the hub once it’s written.
              </span>
            </span>
            <span className="btn shrink-0">
              Open <Kbd>Enter</Kbd>
            </span>
          </a>
        </section>
      )}

      {!aiMode && discoverText.length >= 2 && (
        <section className="mt-10 animate-fade-in" aria-live="polite">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="label mb-1 flex items-center gap-1.5">
                <CompassIcon className="h-3.5 w-3.5" /> Any game · live from Wikipedia
              </div>
              <h2 className="text-lg font-semibold tracking-tight">More games matching “{discoverText}”</h2>
            </div>
            <span className="text-xs text-zinc-500">Not curated: facts, links and Metacritic where available</span>
          </div>
          {discover.status === 'loading' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-zinc-200 dark:bg-white/5" />
              ))}
            </div>
          )}
          {discover.status === 'error' && (
            <p className="card p-4 text-sm text-zinc-500">Couldn’t reach Wikipedia right now. Curated games above still work offline.</p>
          )}
          {discover.status === 'ready' && discover.wikipediaError && (
            <p className="mb-3 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
              {/429/.test(discover.wikipediaError)
                ? 'Wikipedia is rate-limiting your network right now, so only PC store results are shown. Try again in a minute for console games too.'
                : 'Wikipedia didn’t respond, so only PC store results are shown.'}
            </p>
          )}
          {discover.status === 'ready' && extraHits.length === 0 && <p className="text-sm text-zinc-500">No other games found.</p>}
          {discover.status === 'ready' && extraHits.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {extraHits.map((h) => (
                <li key={h.title}>
                  <a
                    href={href({ name: 'explore', title: h.title })}
                    className="card group flex h-full items-start justify-between gap-3 p-4 transition hover:-translate-y-0.5 hover:border-violet-400"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:text-violet-600 dark:group-hover:text-violet-300">{h.title}</span>
                      <span className="block truncate text-xs text-zinc-500">{h.description || 'Video game'}</span>
                    </span>
                    <ExternalIcon className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

type DiscoverState = { status: 'idle' | 'loading' | 'error' | 'ready'; hits: DiscoverHit[]; wikipediaError?: string };

/** Debounced, abortable Wikipedia game search. */
function useDiscover(text: string): DiscoverState {
  const [st, setSt] = useState<DiscoverState>({ status: 'idle', hits: [] });
  useEffect(() => {
    if (text.trim().length < 2) {
      setSt({ status: 'idle', hits: [] });
      return;
    }
    const ctl = new AbortController();
    setSt((s) => ({ status: 'loading', hits: s.hits }));
    const t = setTimeout(() => {
      searchGames(text, ctl.signal)
        .then((r) => !ctl.signal.aborted && setSt({ status: 'ready', ...r }))
        .catch(() => !ctl.signal.aborted && setSt({ status: 'error', hits: [] }));
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [text]);
  return st;
}

function GameCard({ game: g, active, saved, rating, onFocus }: { game: GameRecord; active: boolean; saved: boolean; rating: number | null; onFocus: () => void }) {
  const consensus = criticConsensus(g.critics) ?? 0;
  const cover = g.media.find((m) => m.kind === 'key-art') ?? g.media[0];
  return (
    <a
      data-card
      href={href({ name: 'game', id: g.id, tab: null })}
      onFocus={onFocus}
      className={cx(
        'card group flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-violet-500/10 dark:hover:border-white/20',
        active && 'ring-2 ring-violet-500',
      )}
    >
      <div className="relative">
        <SafeImage src={cover.src} fallback={cover.fallback} alt="" palette={g.palette} label={g.title} className="aspect-[460/215] w-full" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
        <div className="absolute left-3 top-3">
          <TierBadge tier={g.steamDeck.tier} compact />
        </div>
        {g.verification.status === 'ai-generated' && (
          <span className="absolute bottom-2 left-3 inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200" title="Written by Claude">
            <SparkIcon className="h-3 w-3" /> AI
          </span>
        )}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {rating !== null && <RatingBadge score={rating} />}
          {saved && (
            <span className="rounded-md bg-black/50 p-1 text-amber-300" title="Saved">
              <BookmarkIcon className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-semibold tracking-tight group-hover:text-violet-600 dark:group-hover:text-violet-300">{g.title}</h3>
            <p className="truncate text-xs text-zinc-500">
              {g.releaseYear} · {g.classification.genres.slice(0, 2).join(' · ')}
            </p>
          </div>
          <ScoreRing value={consensus} size={44} stroke={5} label={`Critic consensus ${consensus} of 100`} />
        </div>
        <p className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{g.gameplay.elevatorPitch}</p>
        <div className="mt-auto flex flex-wrap gap-1.5">
          {g.classification.descriptors.feel.slice(0, 3).map((d) => (
            <span key={d} className="chip">
              {d}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-white/5">
          <span>{LONGEVITY_LABEL[g.playtime.longevity]}</span>
          <span className="font-mono">Deck {deckScore(g)}</span>
        </div>
      </div>
    </a>
  );
}
