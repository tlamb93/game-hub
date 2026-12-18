import { useEffect, useRef, useState } from 'react';
import type { GameRecord } from '../data/types';
import { AiError, generateAiGame } from '../data/aiGames';
import { AlertIcon, ArrowLeftIcon, SparkIcon } from '../components/ui';

const STEPS = [
  'Checking critic scores and review links',
  'Reading what Reddit and Steam players say',
  'Mapping the core gameplay loops',
  'Working out world structure and side activities',
  'Judging progression and playtime',
  'Testing it against the Steam Deck LCD',
  'Putting the record together',
];

type St = { s: 'running'; chars: number } | { s: 'error'; message: string; code?: string };

/**
 * Shown when a game isn't in the hub yet. Asks Claude (through the artifact runtime) to write
 * the full 10-section record, then hands it back to App to save and display.
 */
export function AiGenerateView({ title, onDone, onBack }: { title: string; onDone: (g: GameRecord) => void; onBack: () => void }) {
  const [st, setSt] = useState<St>({ s: 'running', chars: 0 });
  const [elapsed, setElapsed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let live = true;
    const ctl = new AbortController();
    setSt({ s: 'running', chars: 0 });
    setElapsed(0);
    const t0 = Date.now();
    const timer = setInterval(() => live && setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    generateAiGame(title, { signal: ctl.signal, onProgress: (chars) => live && setSt({ s: 'running', chars }) })
      .then((r) => live && done.current(r.game))
      .catch((e: AiError) => live && setSt({ s: 'error', message: e.message, code: e.code }))
      .finally(() => clearInterval(timer));
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [title, attempt]);

  const step = st.s === 'running' ? Math.min(STEPS.length - 1, st.chars > 0 ? 3 + Math.floor(st.chars / 2500) : Math.floor(elapsed / 6)) : 0;

  return (
    <div className="mx-auto max-w-2xl animate-fade-in">
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
        <ArrowLeftIcon /> Catalog
      </button>
      <div className="card overflow-hidden">
        <div className="bg-gradient-to-br from-violet-600 to-fuchsia-600 p-6 text-white sm:p-8">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/80">
            <SparkIcon className="h-3.5 w-3.5" /> Written by Claude
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-white/85">This game isn’t in the hub yet, so Claude is writing all 10 sections now. It’s saved to the hub when it’s done, so it only happens once.</p>
        </div>

        {st.s === 'running' ? (
          <div className="p-6 sm:p-8" aria-live="polite">
            <ol className="space-y-2.5">
              {STEPS.map((label, i) => (
                <li key={label} className={i < step ? 'text-zinc-500' : i === step ? 'font-semibold' : 'text-zinc-400 dark:text-zinc-600'}>
                  <span className="mr-2 inline-block w-4 text-center">{i < step ? '✓' : i === step ? <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-violet-500" /> : '·'}</span>
                  {label}
                </li>
              ))}
            </ol>
            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
              <div className="h-full rounded-full bg-violet-500 transition-all duration-700" style={{ width: `${Math.min(96, 6 + (step / (STEPS.length - 1)) * 90)}%` }} />
            </div>
            <p className="mt-3 text-xs text-zinc-500">
              {elapsed}s{st.chars > 0 ? ` · ${(st.chars / 1024).toFixed(1)} KB written` : ' · researching'} · usually 30 to 90 seconds
            </p>
          </div>
        ) : (
          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3 rounded-xl bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">{st.code === 'not_a_game' ? 'Claude couldn’t find this game.' : 'The profile couldn’t be written.'}</p>
                <p className="mt-1">{st.message}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {st.code !== 'unavailable' && st.code !== 'not_granted' && (
                <button className="btn" onClick={() => setAttempt((a) => a + 1)}>
                  Try again
                </button>
              )}
              <button className="btn-ghost" onClick={onBack}>
                Back to catalog
              </button>
            </div>
            {st.code === 'not_a_game' && <p className="mt-3 text-xs text-zinc-500">Check the spelling, or search for the game’s full official title.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
