import { useState, type ReactNode } from 'react';
import type { DeckTier, GameRecord, VerificationStatus } from '../data/types';
import { DECK_TIER_INFO } from '../data/games';

const BASE = import.meta.env.BASE_URL;

/** Resolve a data path: absolute URLs pass through; local paths get the (relative) base prepended. */
export function assetUrl(src: string): string {
  return /^(https?:\/\/|data:)/.test(src) ? src : `${BASE}${src.replace(/^\.?\//, '')}`;
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- image with fallback chain

/**
 * Tries `src`, then `fallback`, then renders a gradient placeholder built from the game palette.
 * Never shows a broken-image icon.
 */
export function SafeImage({
  src,
  fallback,
  alt,
  palette,
  className,
  label,
  fit = 'cover',
}: {
  fit?: 'cover' | 'contain';
  src: string;
  fallback?: string;
  alt: string;
  palette: [string, string];
  className?: string;
  label?: string;
}) {
  const chain = [src, fallback].filter(Boolean).map((s) => assetUrl(s!));
  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failed = idx >= chain.length;
  return (
    <div
      className={cx('relative overflow-hidden', className)}
      style={{ background: `linear-gradient(135deg, ${palette[0]}, ${palette[1]})` }}
    >
      {!failed && (
        <img
          key={chain[idx]}
          src={chain[idx]}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setIdx((i) => i + 1);
          }}
          className={cx('h-full w-full transition-opacity duration-500', fit === 'contain' ? 'object-contain' : 'object-cover', loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
      {failed && (
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-sm font-semibold text-white/90">
          <span>
            {label ?? alt}
            <span className="mt-1 block text-[11px] font-normal text-white/60">Image unavailable</span>
          </span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- score visuals

export function scoreColor(n: number): string {
  if (n >= 90) return '#10b981';
  if (n >= 80) return '#84cc16';
  if (n >= 70) return '#eab308';
  if (n >= 55) return '#f97316';
  return '#ef4444';
}

export function ScoreRing({ value, size = 56, stroke = 6, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} aria-label={label ?? `${value} out of 100`} role="img">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-zinc-200 dark:stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          stroke={scoreColor(value)}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <span className="absolute text-sm font-bold tabular-nums" style={{ fontSize: size * 0.28 }}>
        {value}
      </span>
    </div>
  );
}

export function Meter({ value, label, hint }: { value: number; label: string; hint?: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{value}/100</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${value}%`, background: scoreColor(value) }} />
      </div>
      {hint && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- badges

const TIER_CLASSES: Record<DeckTier, string> = {
  S: 'bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300',
  A: 'bg-lime-500/15 text-lime-700 ring-lime-500/30 dark:text-lime-300',
  B: 'bg-yellow-500/15 text-yellow-700 ring-yellow-500/30 dark:text-yellow-300',
  C: 'bg-orange-500/15 text-orange-700 ring-orange-500/30 dark:text-orange-300',
  D: 'bg-red-500/15 text-red-700 ring-red-500/30 dark:text-red-300',
  F: 'bg-rose-600/15 text-rose-700 ring-rose-600/30 dark:text-rose-300',
};

export function TierBadge({ tier, compact = false }: { tier: DeckTier; compact?: boolean }) {
  return (
    <span
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ring-1', TIER_CLASSES[tier])}
      title={`Steam Deck LCD tier ${tier}: ${DECK_TIER_INFO[tier].blurb}`}
    >
      <DeckIcon className="h-3.5 w-3.5" />
      {tier}
      {!compact && <span className="font-medium opacity-80">· {DECK_TIER_INFO[tier].label}</span>}
    </span>
  );
}

const VER: Record<VerificationStatus, { text: string; cls: string }> = {
  verified: { text: 'Verified', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  'partially-verified': { text: 'Partially verified', cls: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300' },
  'unverified-sample': { text: 'Sample · unverified', cls: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300' },
  'ai-generated': { text: 'AI-generated by Claude', cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300' },
};

export function VerificationBadge({ game }: { game: GameRecord }) {
  const v = VER[game.verification.status];
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold', v.cls)} title={game.verification.notes}>
      <ShieldIcon className="h-3 w-3" /> {v.text}
    </span>
  );
}

export function Section({ title, eyebrow, children, action }: { title: string; eyebrow?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="animate-rise">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          {eyebrow && <div className="label mb-1">{eyebrow}</div>}
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 dark:border-white/15 dark:bg-white/5 dark:text-zinc-300">
      {children}
    </kbd>
  );
}

// ---------------------------------------------------------------- icons (inline, no deps)

type IconProps = { className?: string };
const I = (d: ReactNode) =>
  function Icon({ className = 'h-4 w-4' }: IconProps) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
        {d}
      </svg>
    );
  };

export const SearchIcon = I(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>);
export const DeckIcon = I(<><rect x="2" y="6" width="20" height="12" rx="4" /><rect x="7" y="9" width="10" height="6" rx="1" /></>);
export const ShieldIcon = I(<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />);
export const ExternalIcon = I(<><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></>);
export const BookmarkIcon = I(<path d="M6 3h12v18l-6-4-6 4z" />);
export const ArrowLeftIcon = I(<><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></>);
export const SunIcon = I(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>);
export const MoonIcon = I(<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />);
export const DatabaseIcon = I(<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>);
export const GridIcon = I(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>);
export const AlertIcon = I(<><path d="M12 3 2 21h20z" /><path d="M12 10v4M12 17.5v.5" /></>);
export const CheckIcon = I(<path d="m5 12 5 5L20 7" />);
export const XIcon = I(<path d="M6 6l12 12M18 6 6 18" />);
export const ArrowRightIcon = I(<><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>);
export const ClockIcon = I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const CompassIcon = I(<><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>);
export const SparkIcon = I(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />);
export const RefreshIcon = I(<><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 3v5h5" /><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 21v-5h-5" /></>);
export const TrashIcon = I(<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>);
export const HeartIcon = I(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />);
export const ThumbUpIcon = I(<><path d="M7 10v10H4V10z" /><path d="M7 10l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7" /></>);
export const ThumbDownIcon = I(<><path d="M7 14V4H4v10z" /><path d="M7 14l4 7a2 2 0 0 0 3-2l-1-4h5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7" /></>);
export const MehIcon = I(<><circle cx="12" cy="12" r="9" /><path d="M8.5 15h7M9 9.5v.5M15 9.5v.5" /></>);
export const LibraryIcon = I(<><path d="M4 4h4v16H4zM10 4h4v16h-4z" /><path d="m16 5 3.8-1 2.2 15.6-3.8 1z" /></>);
