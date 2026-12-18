import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameRecord } from '../data/types';
import { aiIdFor } from '../data/aiGames';
import { criticConsensus } from '../lib/normalize';
import { href } from '../lib/router';
import { MIN_RATINGS_FOR_RECS, RATING_LEVELS, levelFor } from '../lib/taste';
import { useAppState } from '../state/AppStateProvider';
import { LEVEL_ICON, LEVEL_STYLE, RatingBadge } from '../components/Rating';
import { ArrowLeftIcon, Kbd, SafeImage, SearchIcon, cx } from '../components/ui';

type Card = { id: string; title: string; game?: GameRecord };
type Action = { id: string; prev: { score: number; updatedAt: string; title?: string } | undefined; skipped: boolean };

/**
 * Fast rating: one game at a time, four big buttons (or keys 1–4), S to skip, Z to undo.
 * Games you've played that aren't in the hub can be typed in and rated by title.
 */
export function RateView({ games, onBack }: { games: GameRecord[]; onBack: () => void }) {
  const { state, update, readOnly } = useAppState();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [manual, setManual] = useState<Card | null>(null);
  const [history, setHistory] = useState<Action[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const queue = useMemo(
    () =>
      games
        .filter((g) => !state.ratings[g.id] && !skipped.includes(g.id))
        .sort((a, b) => (criticConsensus(b.critics) ?? 0) - (criticConsensus(a.critics) ?? 0) || a.title.localeCompare(b.title)),
    [games, state.ratings, skipped],
  );
  const card: Card | null = manual ?? (queue[0] ? { id: queue[0].id, title: queue[0].title, game: queue[0] } : null);
  const count = Object.keys(state.ratings).length;
  const recent = useMemo(
    () =>
      Object.entries(state.ratings)
        .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
        .slice(0, 8)
        .map(([id, r]) => ({ id, score: r.score, title: games.find((g) => g.id === id)?.title ?? r.title ?? id })),
    [state.ratings, games],
  );

  const rate = (score: number) => {
    if (!card || readOnly) return;
    const c = card;
    setHistory((h) => [...h.slice(-30), { id: c.id, prev: state.ratings[c.id], skipped: false }]);
    update((s) => ({ ...s, ratings: { ...s.ratings, [c.id]: { score, updatedAt: new Date().toISOString(), title: c.title } } }));
    setManual(null);
    setFlash(`${c.title}: ${RATING_LEVELS.find((l) => l.id === levelFor(score))!.label}`);
  };
  const skip = () => {
    if (!card) return;
    if (manual) setManual(null);
    else {
      setSkipped((s) => [...s, card.id]);
      setHistory((h) => [...h.slice(-30), { id: card.id, prev: undefined, skipped: true }]);
    }
    setFlash(null);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    if (last.skipped) setSkipped((s) => s.filter((x) => x !== last.id));
    else
      update((s) => {
        const ratings = { ...s.ratings };
        if (last.prev) ratings[last.id] = last.prev;
        else delete ratings[last.id];
        return { ...s, ratings };
      });
    const g = games.find((x) => x.id === last.id);
    if (!g) setManual({ id: last.id, title: state.ratings[last.id]?.title ?? last.id });
    setFlash('Undone');
  };

  // Keyboard: 1–4 rate, S / → skip, Z / Backspace undo, / to add a game.
  const keys = useRef({ rate, skip, undo });
  keys.current = { rate, skip, undo };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const lv = RATING_LEVELS.find((l) => l.key === e.key);
      if (lv) keys.current.rate(lv.score);
      else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowRight') keys.current.skip();
      else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') {
        e.preventDefault();
        keys.current.undo();
      } else if (e.key === '/') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onBack]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(t);
  }, [flash]);

  const suggestions = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (q.length < 2) return [];
    return games.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 5);
  }, [text, games]);

  const pick = (c: Card) => {
    setManual(c);
    setText('');
    inputRef.current?.blur();
  };
  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (t.length < 2) return;
    const exact = games.find((g) => g.title.toLowerCase() === t.toLowerCase()) ?? suggestions[0];
    pick(exact ? { id: exact.id, title: exact.title, game: exact } : { id: aiIdFor(t), title: t });
  };

  const g = card?.game;
  const cover = g ? (g.media.find((m) => m.kind === 'key-art') ?? g.media[0]) : undefined;
  const already = card ? state.ratings[card.id] : undefined;

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
          <ArrowLeftIcon /> Back
        </button>
        <a href={href({ name: 'library' })} className="text-sm font-medium text-violet-700 hover:underline dark:text-violet-300">
          {count >= MIN_RATINGS_FOR_RECS ? `See picks for you (${count} rated) →` : `${count} rated · ${MIN_RATINGS_FOR_RECS - count} more for recommendations`}
        </a>
      </div>

      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Rate games you’ve played</h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">One tap each. Skip anything you haven’t played. Every rating sharpens your recommendations.</p>

      {/* Add any game */}
      <form onSubmit={submitAdd} className="relative mt-5">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
        <input
          id="rate-add"
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (setText(''), inputRef.current?.blur())}
          placeholder="Add any game you’ve played, then press Enter"
          aria-label="Add a game you’ve played"
          autoComplete="off"
          className="w-full rounded-2xl border border-zinc-200 bg-white/90 py-3.5 pl-12 pr-4 text-base outline-none transition placeholder:text-zinc-400 focus:border-violet-400 focus:ring-4 focus:ring-violet-500/15 dark:border-white/10 dark:bg-black/40"
        />
        {suggestions.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-white/10 dark:bg-zinc-900">
            {suggestions.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => pick({ id: s.id, title: s.title, game: s })} className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-zinc-100 dark:hover:bg-white/5">
                  <span>{s.title}</span>
                  {state.ratings[s.id] && <RatingBadge score={state.ratings[s.id].score} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      {/* Card */}
      <div className="mt-6" aria-live="polite">
        {card ? (
          <div key={card.id} className="card animate-rise overflow-hidden">
            <div className="grid sm:grid-cols-[minmax(0,300px)_1fr]">
              {g && cover ? (
                <SafeImage src={cover.src} fallback={cover.fallback} alt="" palette={g.palette} label={g.title} className="aspect-[460/215] w-full sm:aspect-auto sm:h-full" />
              ) : (
                <div className="grid aspect-[460/215] place-items-center bg-gradient-to-br from-violet-600 to-fuchsia-600 p-6 text-center text-xl font-bold text-white sm:aspect-auto">{card.title}</div>
              )}
              <div className="flex flex-col gap-2 p-5">
                <h2 className="text-2xl font-bold tracking-tight">{card.title}</h2>
                {g ? (
                  <>
                    <p className="text-sm text-zinc-500">
                      {g.releaseYear} · {g.classification.genres.slice(0, 3).join(' · ')}
                    </p>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300">{g.gameplay.elevatorPitch}</p>
                  </>
                ) : (
                  <p className="text-sm text-zinc-500">Not in the hub yet. Your rating still counts toward Claude’s picks for you.</p>
                )}
                {already && (
                  <p className="text-xs text-zinc-500">
                    Currently: <RatingBadge score={already.score} />
                  </p>
                )}
              </div>
            </div>
            <div className="border-t border-zinc-200 p-4 dark:border-white/10">
              <div className="flex flex-wrap gap-2 sm:gap-3">
                {RATING_LEVELS.map((l) => {
                  const Icon = LEVEL_ICON[l.id];
                  return (
                    <button
                      key={l.id}
                      disabled={readOnly}
                      onClick={() => rate(l.score)}
                      className={cx(
                        'inline-flex h-14 flex-1 basis-[calc(50%-0.5rem)] items-center justify-center gap-2 rounded-xl border text-base font-semibold transition active:scale-95 sm:basis-0',
                        'border-zinc-200 bg-white hover:border-zinc-400 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/30',
                      )}
                    >
                      <Icon className={cx('h-5 w-5', LEVEL_STYLE[l.id].text)} /> {l.label}
                      <span className="hidden sm:inline">
                        <Kbd>{l.key}</Kbd>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                <button onClick={skip} className="btn-ghost">
                  {manual ? 'Cancel' : 'Haven’t played'} <span className="hidden sm:inline"><Kbd>S</Kbd></span>
                </button>
                <span className="text-xs text-zinc-500">{flash ?? (queue.length ? `${queue.length} unrated in the hub` : '')}</span>
                <button onClick={undo} disabled={!history.length} className="btn-ghost disabled:opacity-40">
                  Undo <span className="hidden sm:inline"><Kbd>Z</Kbd></span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="card p-8 text-center">
            <p className="text-lg font-semibold">You’ve been through every game in the hub.</p>
            <p className="mt-1 text-sm text-zinc-500">Add more games you’ve played with the box above. Every one helps.</p>
            <div className="mt-4 flex justify-center gap-2">
              {skipped.length > 0 && (
                <button className="btn-ghost" onClick={() => setSkipped([])}>
                  Show skipped again
                </button>
              )}
              <a className="btn" href={href({ name: 'library' })}>
                See your picks
              </a>
            </div>
          </div>
        )}
      </div>

      {recent.length > 0 && (
        <div className="mt-6">
          <div className="label mb-2">Recently rated</div>
          <div className="flex flex-wrap gap-2">
            {recent.map((r) => (
              <span key={r.id} className="chip gap-1.5">
                <RatingBadge score={r.score} /> {r.title}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
