import { useMemo, useState } from 'react';
import type { GameRecord } from '../data/types';
import { askClaudeForPicks, readCachedPicks, type CachedPicks } from '../data/aiPicks';
import type { AiError } from '../data/aiGames';
import { href } from '../lib/router';
import {
  MIN_RATINGS_FOR_RECS,
  RATING_LEVELS,
  buildProfile,
  comparableSuggestions,
  levelFor,
  librarySignature,
  ratedGames,
  recommend,
  topTraits,
  type RatingLevel,
} from '../lib/taste';
import { useAppState } from '../state/AppStateProvider';
import { LEVEL_ICON, LEVEL_STYLE, RatingButtons } from '../components/Rating';
import { AlertIcon, CompassIcon, HeartIcon, LibraryIcon, RefreshIcon, SafeImage, ScoreRing, SparkIcon, cx } from '../components/ui';

export function LibraryView({ games, tab, aiMode }: { games: GameRecord[]; tab: 'picks' | 'ratings'; aiMode: boolean }) {
  const { state } = useAppState();
  const rated = useMemo(() => ratedGames(state.ratings, games), [state.ratings, games]);
  const count = rated.length;

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="label mb-1 flex items-center gap-1.5">
            <LibraryIcon className="h-3.5 w-3.5" /> Your library
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{count ? `${count} game${count === 1 ? '' : 's'} rated` : 'Start your library'}</h1>
          <LevelCounts rated={rated} />
        </div>
        <a href={href({ name: 'rate' })} className="btn inline-flex items-center gap-1.5">
          <HeartIcon className="h-4 w-4" /> Rate games
        </a>
      </div>

      <div role="tablist" className="mb-6 flex gap-1 border-b border-zinc-200 dark:border-white/10">
        {(
          [
            ['picks', 'Picks for you'],
            ['ratings', 'My ratings'],
          ] as const
        ).map(([id, label]) => (
          <a
            key={id}
            role="tab"
            aria-selected={tab === id}
            href={href({ name: 'library', tab: id })}
            className={cx('-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition', tab === id ? 'border-violet-500 text-zinc-900 dark:text-white' : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200')}
          >
            {label}
          </a>
        ))}
      </div>

      {tab === 'picks' ? <Picks games={games} aiMode={aiMode} /> : <MyRatings games={games} aiMode={aiMode} />}
    </div>
  );
}

function LevelCounts({ rated }: { rated: { score: number }[] }) {
  if (!rated.length) return <p className="mt-1 text-zinc-600 dark:text-zinc-400">Rate a few games you’ve played and recommendations appear here.</p>;
  return (
    <p className="mt-2 flex flex-wrap gap-3 text-sm text-zinc-600 dark:text-zinc-400">
      {RATING_LEVELS.map((l) => {
        const n = rated.filter((r) => levelFor(r.score) === l.id).length;
        const Icon = LEVEL_ICON[l.id];
        return (
          <span key={l.id} className="inline-flex items-center gap-1">
            <Icon className={cx('h-4 w-4', LEVEL_STYLE[l.id].text)} /> {n} {l.short.toLowerCase()}
          </span>
        );
      })}
    </p>
  );
}

// ---------------------------------------------------------------- picks

function Picks({ games, aiMode }: { games: GameRecord[]; aiMode: boolean }) {
  const { state } = useAppState();
  const rated = useMemo(() => ratedGames(state.ratings, games), [state.ratings, games]);
  const recs = useMemo(() => recommend(games, state.ratings, 12), [games, state.ratings]);
  const traits = useMemo(() => topTraits(buildProfile(rated), 10), [rated]);
  const more = useMemo(() => comparableSuggestions(games, state.ratings, 9), [games, state.ratings]);

  if (rated.length < MIN_RATINGS_FOR_RECS) {
    const left = MIN_RATINGS_FOR_RECS - rated.length;
    return (
      <div className="card grid place-items-center gap-3 p-10 text-center">
        <div className="flex gap-2" aria-hidden>
          {Array.from({ length: MIN_RATINGS_FOR_RECS }, (_, i) => (
            <span key={i} className={cx('h-3 w-10 rounded-full', i < rated.length ? 'bg-violet-500' : 'bg-zinc-200 dark:bg-white/10')} />
          ))}
        </div>
        <p className="text-lg font-semibold">
          Rate {left} more game{left === 1 ? '' : 's'} to unlock recommendations
        </p>
        <p className="max-w-md text-sm text-zinc-500">It takes a few seconds: one tap per game, and you can skip anything you haven’t played.</p>
        <a href={href({ name: 'rate' })} className="btn mt-1">
          Start rating
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {traits.length > 0 && (
        <section>
          <div className="label mb-2">Your taste so far</div>
          <div className="flex flex-wrap gap-2">
            {traits.map((t) => (
              <span key={t.label} className="chip capitalize">
                {t.label}
              </span>
            ))}
          </div>
        </section>
      )}

      {aiMode && <ClaudePicks games={games} />}

      <section>
        <div className="mb-3">
          <div className="label mb-1">From the hub</div>
          <h2 className="text-lg font-semibold tracking-tight">Best matches you haven’t rated</h2>
        </div>
        {recs.length === 0 ? (
          <p className="card p-5 text-sm text-zinc-500">No unrated hub games match your taste yet.{aiMode ? ' Ask Claude for picks above, or search for more games to add them to the hub.' : ''}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recs.map((r) => {
              const cover = r.game.media.find((m) => m.kind === 'key-art') ?? r.game.media[0];
              return (
                <article key={r.game.id} className="card flex flex-col overflow-hidden">
                  <a href={href({ name: 'game', id: r.game.id, tab: null })} className="group block">
                    <SafeImage src={cover.src} fallback={cover.fallback} alt="" palette={r.game.palette} label={r.game.title} className="aspect-[460/215] w-full" />
                    <div className="flex items-start justify-between gap-3 p-4 pb-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-semibold group-hover:text-violet-600 dark:group-hover:text-violet-300">{r.game.title}</h3>
                        <p className="truncate text-xs text-zinc-500">
                          {r.game.releaseYear} · {r.game.classification.genres.slice(0, 2).join(' · ')}
                        </p>
                      </div>
                      <ScoreRing value={r.match} size={44} stroke={5} label={`${r.match}% match`} />
                    </div>
                  </a>
                  <div className="flex flex-1 flex-col gap-2 px-4 pb-4 text-sm">
                    {r.because.length > 0 && <p className="text-zinc-600 dark:text-zinc-400">Because you liked {joinTitles(r.because)}.</p>}
                    {r.reasons.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {r.reasons.map((x) => (
                          <span key={x} className="chip capitalize">
                            {x}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-auto pt-2">
                      <div className="label mb-1.5">Played it?</div>
                      <RatingButtons id={r.game.id} title={r.game.title} size="sm" />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {more.length > 0 && (
        <section>
          <div className="mb-3">
            <div className="label mb-1 flex items-center gap-1.5">
              <CompassIcon className="h-3.5 w-3.5" /> Beyond the hub
            </div>
            <h2 className="text-lg font-semibold tracking-tight">Games your favourites are compared to</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {more.map((m) => (
              <li key={m.title}>
                <a href={href({ name: 'explore', title: m.title })} className="card group flex h-full flex-col gap-1 p-4 transition hover:-translate-y-0.5 hover:border-violet-400">
                  <span className="font-semibold group-hover:text-violet-600 dark:group-hover:text-violet-300">{m.title}</span>
                  <span className="text-xs text-zinc-500">Like {joinTitles(m.because)}</span>
                  {m.why && <span className="text-sm text-zinc-600 dark:text-zinc-400">{m.why}</span>}
                  <span className="mt-1 text-xs font-medium text-violet-700 dark:text-violet-300">{aiMode ? 'Get the full profile →' : 'Look it up →'}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ClaudePicks({ games }: { games: GameRecord[] }) {
  const { state } = useAppState();
  const rated = useMemo(() => ratedGames(state.ratings, games), [state.ratings, games]);
  const signature = useMemo(() => librarySignature(state.ratings), [state.ratings]);
  const [cached, setCached] = useState<CachedPicks | null>(() => readCachedPicks());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stale = cached && cached.signature !== signature;
  const ratedTitles = new Set(rated.map((r) => r.title.toLowerCase()));
  const picks = (cached?.picks ?? []).filter((p) => !ratedTitles.has(p.title.toLowerCase()));

  const ask = () => {
    setBusy(true);
    setError(null);
    askClaudeForPicks(rated, signature)
      .then(setCached)
      .catch((e: AiError) => setError(e.message))
      .finally(() => setBusy(false));
  };

  return (
    <section className="rounded-3xl border border-violet-400/40 bg-gradient-to-br from-violet-500/10 to-fuchsia-500/10 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label mb-1 flex items-center gap-1.5">
            <SparkIcon className="h-3.5 w-3.5" /> Claude’s picks
          </div>
          <h2 className="text-lg font-semibold tracking-tight">Any game, chosen from your whole library</h2>
          {cached && <p className="text-xs text-zinc-500">{stale ? 'Your ratings changed since these were picked.' : `Picked ${new Date(cached.at).toLocaleDateString()}.`}</p>}
        </div>
        <button className="btn inline-flex items-center gap-1.5" onClick={ask} disabled={busy}>
          {busy ? (
            <>
              <span className="h-2 w-2 animate-pulse rounded-full bg-current" /> Claude is choosing…
            </>
          ) : cached ? (
            <>
              <RefreshIcon className="h-4 w-4" /> {stale ? 'Update picks' : 'New picks'}
            </>
          ) : (
            <>
              <SparkIcon className="h-4 w-4" /> Ask Claude for picks
            </>
          )}
        </button>
      </div>
      {error && (
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-800 dark:text-red-200">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      )}
      {!cached && !busy && !error && <p className="text-sm text-zinc-600 dark:text-zinc-400">Claude reads every rating, including games that aren’t in the hub, and suggests ten games to try next. Open one to get its full profile.</p>}
      {picks.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {picks.map((p) => {
            const inHub = games.find((g) => g.title.toLowerCase() === p.title.toLowerCase());
            return (
              <li key={p.title}>
                <a
                  href={inHub ? href({ name: 'game', id: inHub.id, tab: null }) : href({ name: 'explore', title: p.title })}
                  className="card group flex h-full flex-col gap-1 p-4 transition hover:-translate-y-0.5 hover:border-violet-400"
                >
                  <span className="font-semibold group-hover:text-violet-600 dark:group-hover:text-violet-300">{p.title}</span>
                  {p.similarTo.length > 0 && <span className="text-xs text-zinc-500">Like {joinTitles(p.similarTo)}</span>}
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">{p.why}</span>
                  <span className="mt-1 text-xs font-medium text-violet-700 dark:text-violet-300">{inHub ? 'Open in the hub →' : 'Get the full profile →'}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- my ratings

function MyRatings({ games, aiMode }: { games: GameRecord[]; aiMode: boolean }) {
  const { state } = useAppState();
  const [filter, setFilter] = useState<RatingLevel | 'all'>('all');
  const rated = useMemo(() => ratedGames(state.ratings, games), [state.ratings, games]);
  const shown = rated.filter((r) => filter === 'all' || levelFor(r.score) === filter);

  if (!rated.length)
    return (
      <div className="card p-10 text-center">
        <p className="text-lg font-semibold">No ratings yet.</p>
        <a href={href({ name: 'rate' })} className="btn mt-4">
          Start rating
        </a>
      </div>
    );

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(['all', ...RATING_LEVELS.map((l) => l.id)] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className={cx('chip cursor-pointer', filter === f && 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-200')}>
            {f === 'all' ? `All ${rated.length}` : RATING_LEVELS.find((l) => l.id === f)!.short}
          </button>
        ))}
      </div>
      <ul className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 dark:divide-white/10 dark:border-white/10">
        {shown.map((r) => {
          const cover = r.game ? (r.game.media.find((m) => m.kind === 'key-art') ?? r.game.media[0]) : undefined;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 bg-white/60 p-3 dark:bg-white/[0.02]">
              {r.game && cover ? (
                <SafeImage src={cover.src} fallback={cover.fallback} alt="" palette={r.game.palette} label=" " className="h-10 w-16 shrink-0 rounded-lg sm:h-12 sm:w-24" />
              ) : (
                <div className="grid h-10 w-16 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-600 to-fuchsia-600 text-center text-[10px] font-semibold leading-tight text-white sm:h-12 sm:w-24">Not in hub</div>
              )}
              <div className="min-w-0 flex-1">
                <a className="block truncate font-semibold hover:text-violet-600 dark:hover:text-violet-300" href={r.game ? href({ name: 'game', id: r.game.id, tab: null }) : href({ name: 'explore', title: r.title })}>
                  {r.title}
                </a>
                <span className="text-xs text-zinc-500">{r.game ? `${r.game.releaseYear} · ${r.game.classification.genres.slice(0, 2).join(' · ')}` : aiMode ? 'Open to get its full profile' : 'Not in the hub'}</span>
              </div>
              <div className="w-full sm:w-auto">
                <RatingButtons id={r.id} title={r.title} size="sm" />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">Tap your current rating again to remove it. Ratings are included in Export on the Saved / Data page.</p>
    </div>
  );
}

function joinTitles(t: string[]): string {
  if (t.length <= 1) return t[0] ?? '';
  return `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`;
}
