import type { RatingLevel } from '../lib/taste';
import { RATING_LEVELS, levelFor } from '../lib/taste';
import { useRating } from '../state/AppStateProvider';
import { HeartIcon, MehIcon, ThumbDownIcon, ThumbUpIcon, cx } from './ui';

export const LEVEL_ICON: Record<RatingLevel, typeof HeartIcon> = { loved: HeartIcon, liked: ThumbUpIcon, okay: MehIcon, disliked: ThumbDownIcon };

export const LEVEL_STYLE: Record<RatingLevel, { on: string; text: string }> = {
  loved: { on: 'border-rose-500 bg-rose-500 text-white', text: 'text-rose-500' },
  liked: { on: 'border-emerald-500 bg-emerald-500 text-white', text: 'text-emerald-500' },
  okay: { on: 'border-amber-400 bg-amber-400 text-zinc-900', text: 'text-amber-500' },
  disliked: { on: 'border-zinc-500 bg-zinc-600 text-white', text: 'text-zinc-400' },
};

/** Four one-tap buttons. Tapping the current choice clears it. */
export function RatingButtons({
  id,
  title,
  size = 'md',
  showKeys = false,
  onRated,
}: {
  id: string;
  title: string;
  size?: 'sm' | 'md' | 'lg';
  showKeys?: boolean;
  onRated?: (score: number | null) => void;
}) {
  const { score, set, readOnly } = useRating(id, title);
  const current = score === null ? null : levelFor(score);
  return (
    <div role="group" aria-label={`Rate ${title}`} className={cx('flex flex-wrap', size === 'lg' ? 'gap-2 sm:gap-3' : 'gap-1.5')}>
      {RATING_LEVELS.map((l) => {
        const Icon = LEVEL_ICON[l.id];
        const on = current === l.id;
        return (
          <button
            key={l.id}
            type="button"
            disabled={readOnly}
            aria-pressed={on}
            title={l.label}
            onClick={() => {
              const next = on ? null : l.score;
              set(next);
              onRated?.(next);
            }}
            className={cx(
              'inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition active:scale-95 disabled:opacity-50',
              size === 'sm' && 'h-9 min-w-9 px-2 text-xs',
              size === 'md' && 'h-11 px-3 text-sm',
              size === 'lg' && 'h-14 flex-1 basis-[calc(50%-0.5rem)] px-4 text-base sm:basis-0',
              on ? LEVEL_STYLE[l.id].on : 'border-zinc-200 bg-white/70 text-zinc-700 hover:border-zinc-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:border-white/30',
            )}
          >
            <Icon className={cx(size === 'lg' ? 'h-5 w-5' : 'h-4 w-4', !on && LEVEL_STYLE[l.id].text)} />
            <span className={size === 'sm' ? 'sr-only' : ''}>{size === 'lg' ? l.label : l.short}</span>
            {showKeys && <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-[10px] opacity-60 sm:inline">{l.key}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

/** Small read-only badge for cards and lists. */
export function RatingBadge({ score, className }: { score: number; className?: string }) {
  const lv = levelFor(score);
  const Icon = LEVEL_ICON[lv];
  const l = RATING_LEVELS.find((x) => x.id === lv)!;
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold', LEVEL_STYLE[lv].on, className)} title={`You: ${l.label}`}>
      <Icon className="h-3 w-3" /> {l.short}
    </span>
  );
}
