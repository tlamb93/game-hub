import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GameRecord, OpenWorldArchetype, RewardType, StandardProgression } from '../data/types';
import { DECK_TIER_INFO, DECK_WEIGHTS, deckScore } from '../data/games';
import { LETTER_GRADES, criticConsensus, normalizeCritics } from '../lib/normalize';
import { href } from '../lib/router';
import { useAppState, useSaved } from '../state/AppStateProvider';
import { RatingButtons } from '../components/Rating';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  BookmarkIcon,
  CheckIcon,
  ClockIcon,
  CompassIcon,
  ExternalIcon,
  Kbd,
  Meter,
  SafeImage,
  ScoreRing,
  Section,
  TierBadge,
  VerificationBadge,
  RefreshIcon,
  SparkIcon,
  TrashIcon,
  XIcon,
  assetUrl,
  cx,
  scoreColor,
} from '../components/ui';

export const TABS = [
  { id: 'critics', label: 'Critic Scores' },
  { id: 'community', label: 'Community' },
  { id: 'gameplay', label: 'Gameplay & Loops' },
  { id: 'tags', label: 'Tags' },
  { id: 'world', label: 'World' },
  { id: 'side', label: 'Side Activities' },
  { id: 'progression', label: 'Progression' },
  { id: 'playtime', label: 'Playtime' },
  { id: 'deck', label: 'Steam Deck LCD' },
  { id: 'media', label: 'Media' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const LONGEVITY = {
  'play-once': { label: 'Play once & beat', blurb: 'A complete experience; most players finish and move on.' },
  replayable: { label: 'Replayable', blurb: 'Rewards repeat runs, builds or choices.' },
  forever: { label: 'Forever game', blurb: 'No real end; a game you keep installed for years.' },
} as const;

export function GameDetailView({
  game: g,
  tab,
  onTab,
  onBack,
  neighbours,
  ai,
}: {
  game: GameRecord;
  tab: string | null;
  onTab: (t: TabId) => void;
  onBack: () => void;
  neighbours: { prev?: GameRecord; next?: GameRecord };
  /** Actions for records written by Claude. */
  ai?: { onRegenerate: () => void; onRemove: () => void };
}) {
  const active: TabId = (TABS.find((t) => t.id === tab)?.id ?? 'critics') as TabId;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const consensus = criticConsensus(g.critics) ?? 0;
  const hero = g.media.find((m) => m.kind === 'key-art') ?? g.media[0];

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [g.id]);

  // Number keys 1–9,0 jump to tabs; Backspace/Escape go back.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
      if (document.querySelector('[data-lightbox]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = '1234567890'.indexOf(e.key);
      if (n >= 0 && TABS[n]) {
        onTab(TABS[n].id);
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onTab, onBack]);

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = TABS.length - 1;
    if (n >= 0) {
      e.preventDefault();
      onTab(TABS[n].id);
      tabRefs.current[n]?.focus();
    }
  };

  return (
    <article className="animate-fade-in">
      {/* Hero */}
      <div className="relative -mx-4 mb-6 overflow-hidden sm:mx-0 sm:rounded-3xl">
        <div className="absolute inset-0" aria-hidden>
          <SafeImage src={hero.src} fallback={hero.fallback} alt="" palette={g.palette} label=" " className="h-full w-full scale-110 opacity-60 blur-2xl" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-50/30 via-zinc-50/80 to-zinc-50 dark:from-black/30 dark:via-[#0b0b12]/80 dark:to-[#0b0b12]" />
        <div className="relative grid gap-6 p-4 sm:p-8 md:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            <button onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
              <ArrowLeftIcon /> Catalog <span className="hidden sm:inline"><Kbd>Esc</Kbd></span>
            </button>
            <SafeImage src={hero.src} fallback={hero.fallback} alt={`${g.title} key art`} palette={g.palette} label={g.title} className="aspect-[460/215] w-full rounded-2xl shadow-2xl ring-1 ring-black/10 dark:ring-white/10" />
          </div>
          <div className="flex flex-col justify-end gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <VerificationBadge game={g} />
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-500/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300" title="Date the record's facts reflect">
                <ClockIcon className="h-3 w-3" /> Data as of {g.dataAsOf}
              </span>
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{g.title}</h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {g.developer}
                {g.publisher !== g.developer && <> · {g.publisher}</>} · {g.releaseYear}
                {g.steamAppId && (
                  <>
                    {' · '}
                    <a className="inline-flex items-center gap-1 text-violet-600 hover:underline dark:text-violet-400" href={`https://store.steampowered.com/app/${g.steamAppId}/`} target="_blank" rel="noreferrer">
                      Steam <ExternalIcon className="h-3 w-3" />
                    </a>
                  </>
                )}
              </p>
            </div>
            <p className="max-w-2xl text-zinc-700 dark:text-zinc-300">{g.summary}</p>
            <div className="flex flex-wrap items-stretch gap-3">
              <Stat label="Critic consensus">
                <ScoreRing value={consensus} size={48} stroke={5} />
              </Stat>
              <Stat label="Deck LCD">
                <div className="flex flex-col items-start gap-1">
                  <TierBadge tier={g.steamDeck.tier} />
                  <span className="font-mono text-xs text-zinc-500">score {deckScore(g)}</span>
                </div>
              </Stat>
              <Stat label="Longevity">
                <span className="text-sm font-semibold">{LONGEVITY[g.playtime.longevity].label}</span>
                <span className="text-xs text-zinc-500">~{g.playtime.mainHours} h main</span>
              </Stat>
              <Stat label="Openness">
                <span className="text-sm font-semibold capitalize">{g.world.structure.replace('-', ' ')}</span>
                <span className="text-xs text-zinc-500">{g.world.opennessScore}/100</span>
              </Stat>
              <SaveButton id={g.id} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="label">Your rating</span>
              <RatingButtons id={g.id} title={g.title} />
            </div>
          </div>
        </div>
      </div>

      {g.verification.status === 'ai-generated' && <AiPanel g={g} ai={ai} />}

      {/* Tabs */}
      <div className="sticky top-[57px] z-20 -mx-4 mb-6 border-b border-zinc-200 bg-zinc-50/85 px-4 backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border dark:border-white/10 dark:bg-[#0b0b12]/85">
        <div role="tablist" aria-label="Game details" className="scrollbar-none flex gap-1 overflow-x-auto py-1.5">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={active === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={active === t.id ? 0 : -1}
              onClick={() => onTab(t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={cx(
                'group relative shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition',
                active === t.id
                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                  : 'text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:bg-white/5',
              )}
            >
              <span className="mr-1.5 font-mono text-[10px] opacity-50">{(i + 1) % 10}</span>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`panel-${active}`} aria-labelledby={`tab-${active}`} key={active} className="min-h-[50vh]">
        {active === 'critics' && <CriticsTab g={g} />}
        {active === 'community' && <CommunityTab g={g} />}
        {active === 'gameplay' && <GameplayTab g={g} />}
        {active === 'tags' && <TagsTab g={g} />}
        {active === 'world' && <WorldTab g={g} />}
        {active === 'side' && <SideTab g={g} />}
        {active === 'progression' && <ProgressionTab g={g} />}
        {active === 'playtime' && <PlaytimeTab g={g} />}
        {active === 'deck' && <DeckTab g={g} />}
        {active === 'media' && <MediaTab g={g} />}
      </div>

      <NotesBox id={g.id} />

      {/* Prev / next */}
      <nav className="mt-10 grid gap-3 sm:grid-cols-2" aria-label="Other games">
        {neighbours.prev ? (
          <a href={href({ name: 'game', id: neighbours.prev.id, tab: active })} className="card flex items-center gap-3 p-4 hover:border-violet-400">
            <ArrowLeftIcon /> <span className="truncate">{neighbours.prev.title}</span>
          </a>
        ) : (
          <span />
        )}
        {neighbours.next && (
          <a href={href({ name: 'game', id: neighbours.next.id, tab: active })} className="card flex items-center justify-end gap-3 p-4 text-right hover:border-violet-400">
            <span className="truncate">{neighbours.next.title}</span> <ArrowRightIcon />
          </a>
        )}
      </nav>
    </article>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="card flex min-w-[120px] flex-col justify-between gap-1.5 px-4 py-3">
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

export function SaveButton({ id }: { id: string }) {
  const { saved, toggle } = useSaved(id);
  const { readOnly } = useAppState();
  return (
    <button
      onClick={toggle}
      disabled={readOnly}
      aria-pressed={saved}
      className={cx(
        'card flex min-w-[110px] flex-col items-start justify-between gap-1.5 px-4 py-3 text-left transition hover:border-amber-400',
        saved && 'border-amber-400/60 bg-amber-400/10',
      )}
    >
      <span className="label">Saved list</span>
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        <BookmarkIcon className={cx('h-4 w-4', saved && 'fill-amber-400 text-amber-400')} />
        {saved ? 'Saved' : 'Save'}
      </span>
    </button>
  );
}

export function NotesBox({ id }: { id: string }) {
  const { state, update, readOnly } = useAppState();
  const note = state.notes[id]?.text ?? '';
  return (
    <details className="card mt-10 p-4" open={!!note}>
      <summary className="cursor-pointer select-none text-sm font-semibold">
        Personal notes <span className="font-normal text-zinc-500">(stored only in this browser)</span>
      </summary>
      <textarea
        value={note}
        disabled={readOnly}
        onChange={(e) =>
          update((s) => {
            const notes = { ...s.notes };
            if (e.target.value) notes[id] = { text: e.target.value, updatedAt: new Date().toISOString() };
            else delete notes[id];
            return { ...s, notes };
          })
        }
        placeholder="Thoughts, settings that worked on your Deck, friends who recommended it…"
        className="mt-3 h-28 w-full resize-y rounded-xl border border-zinc-200 bg-white/60 p-3 text-sm outline-none focus:border-violet-400 dark:border-white/10 dark:bg-black/30"
      />
    </details>
  );
}

// ======================================================================= 1. Critics

function CriticsTab({ g }: { g: GameRecord }) {
  const rows = useMemo(() => normalizeCritics(g.critics), [g]);
  const consensus = criticConsensus(g.critics) ?? 0;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <Section eyebrow="Normalized to 0–100" title="Critic scores">
        <div className="space-y-3">
          {rows.map((c) => (
            <div key={c.outlet} className="card grid grid-cols-[1fr_auto] items-center gap-4 p-4 sm:grid-cols-[180px_1fr_auto]">
              <div>
                <div className="font-semibold">{c.outlet}</div>
                <div className="text-xs text-zinc-500">
                  {c.type === 'aggregate' ? 'Aggregate' : 'Single review'}
                  {c.platform && ` · ${c.platform}`}
                </div>
              </div>
              <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 rounded-lg bg-zinc-100 px-2 py-1 text-center font-mono text-sm font-semibold dark:bg-white/5" title="Raw score, native scale">
                    {c.rawLabel}
                  </span>
                  <ArrowRightIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                    <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${c.normalized}%`, background: scoreColor(c.normalized) }} />
                  </div>
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-zinc-500">{c.formula}</div>
              </div>
              <div className="flex items-center gap-3">
                <ScoreRing value={c.normalized} size={46} stroke={5} label={`${c.outlet} normalized ${c.normalized}`} />
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost px-2.5 py-1.5 text-xs"
                  title={c.linkKind === 'review' ? 'Open review' : c.linkKind === 'hub' ? 'Open outlet hub page' : 'Search outlet for this review'}
                >
                  {c.linkKind === 'review' ? 'Review' : c.linkKind === 'hub' ? 'Hub' : 'Find'} <ExternalIcon className="h-3 w-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </Section>
      <aside className="space-y-4">
        <div className="card flex items-center gap-4 p-5">
          <ScoreRing value={consensus} size={76} stroke={7} />
          <div>
            <div className="label">Consensus</div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Unweighted mean of the {rows.length} normalized scores, rounded.</p>
          </div>
        </div>
        <details className="card p-5 text-sm" open>
          <summary className="cursor-pointer font-semibold">How normalization works</summary>
          <div className="mt-3 space-y-3 text-zinc-600 dark:text-zinc-400">
            <code className="block rounded-lg bg-zinc-100 p-3 font-mono text-xs text-zinc-800 dark:bg-black/40 dark:text-zinc-200">
              N = clamp(round(100 × (raw − min) / (max − min)), 0, 100)
            </code>
            <ul className="space-y-1 text-xs">
              <li><b>/10, /5, /100</b>: min 0, max = scale (9/10 → 90)</li>
              <li><b>%</b>: min 0, max 100 (identity)</li>
              <li><b>Stars</b>: min 0, max = star count (4.5★/5 → 90)</li>
              <li><b>Letter</b>: table lookup, e.g. A = {LETTER_GRADES.A}, B+ = {LETTER_GRADES['B+']}, C = {LETTER_GRADES.C}</li>
            </ul>
            <p className="text-xs">Links marked <b>Hub</b> open the outlet’s game page, and <b>Find</b> opens the outlet’s own search, so a changed review URL can’t produce a dead link.</p>
          </div>
        </details>
      </aside>
    </div>
  );
}

// ======================================================================= 2. Community

function CommunityTab({ g }: { g: GameRecord }) {
  const cards = [
    { key: 'reddit', name: 'Reddit', mood: g.community.redditMood, text: g.community.reddit, accent: 'from-orange-500 to-red-500', dot: 'bg-orange-500' },
    { key: 'steam', name: 'Steam reviews', mood: g.community.steamMood, text: g.community.steam, accent: 'from-sky-500 to-indigo-600', dot: 'bg-sky-500' },
  ];
  return (
    <Section eyebrow="Aggregated sentiment" title="What players say">
      <p className="mb-4 flex items-center gap-2 text-sm text-zinc-500">
        <AlertIcon className="h-4 w-4" /> Numeric scores are deliberately left out for Reddit and Steam. These are qualitative summaries.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        {cards.map((c) => (
          <div key={c.key} className="card relative overflow-hidden p-6">
            <div className={cx('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', c.accent)} />
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 font-semibold">
                <span className={cx('h-2.5 w-2.5 rounded-full', c.dot)} /> {c.name}
              </h3>
              <span className="chip">{c.mood}</span>
            </div>
            <p className="leading-relaxed text-zinc-700 dark:text-zinc-300">{c.text}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ======================================================================= 3. Gameplay

function GameplayTab({ g }: { g: GameRecord }) {
  const titles = useMemo(() => {
    const m = new Map<string, number>();
    g.gameplay.loops.forEach((l) => l.comparables.forEach((c) => m.set(c.title, (m.get(c.title) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [g]);
  return (
    <div className="space-y-10">
      <Section eyebrow="Plays like" title="The short version">
        <blockquote className="mb-4 border-l-4 border-violet-500 pl-4 text-xl font-medium italic tracking-tight">“{g.gameplay.elevatorPitch}”</blockquote>
        <p className="max-w-3xl leading-relaxed text-zinc-700 dark:text-zinc-300">{g.gameplay.playsLike}</p>
      </Section>

      <Section eyebrow="Loop-by-loop" title="Systems and comparable games">
        <ol className="relative space-y-4 border-l-2 border-dashed border-zinc-300 pl-6 dark:border-white/10">
          {g.gameplay.loops.map((l, i) => (
            <li key={l.loop} className="relative">
              <span className="absolute -left-[37px] top-4 grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: g.palette[0] }}>
                {i + 1}
              </span>
              <div className="card p-5">
                <h3 className="font-semibold">{l.loop}</h3>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{l.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {l.comparables.map((c) => (
                    <span key={c.title} className="group relative rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm dark:border-white/10 dark:bg-white/5">
                      <span className="font-medium">{c.title}</span>
                      <span className="ml-2 text-xs text-zinc-500">{c.why}</span>
                    </span>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="At a glance" title="Comparison matrix">
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th className="p-3 text-left font-semibold">Loop / system</th>
                {titles.map((t) => (
                  <th key={t} className="p-3 text-center align-bottom text-xs font-medium text-zinc-500">
                    <span className="inline-block max-w-[90px]">{t}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.gameplay.loops.map((l) => (
                <tr key={l.loop} className="border-b border-zinc-100 last:border-0 dark:border-white/5">
                  <td className="p-3 font-medium">{l.loop}</td>
                  {titles.map((t) => {
                    const hit = l.comparables.find((c) => c.title === t);
                    return (
                      <td key={t} className="p-3 text-center" title={hit?.why}>
                        {hit ? <span className="inline-block h-3 w-3 rounded-full" style={{ background: g.palette[0] }} /> : <span className="text-zinc-300 dark:text-zinc-700">·</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

// ======================================================================= 4. Tags

function TagsTab({ g }: { g: GameRecord }) {
  const d = g.classification.descriptors;
  const facets: { name: string; words: string[]; cls: string }[] = [
    { name: 'Feel', words: d.feel, cls: 'from-pink-500/20 to-rose-500/5 text-rose-700 dark:text-rose-300' },
    { name: 'Mechanics', words: d.mechanics, cls: 'from-cyan-500/20 to-sky-500/5 text-sky-700 dark:text-sky-300' },
    { name: 'Framing', words: d.framing, cls: 'from-violet-500/20 to-indigo-500/5 text-violet-700 dark:text-violet-300' },
  ];
  return (
    <div className="space-y-10">
      <Section eyebrow="Taxonomy" title="Genres & tags">
        <div className="mb-4 flex flex-wrap gap-2">
          {g.classification.genres.map((x) => (
            <span key={x} className="rounded-xl bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900">
              {x}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {g.classification.tags.map((t) => (
            <a key={t} href={href({ name: 'catalog' })} onClick={() => sessionStorage.setItem('gh_q', `tag:${t}`)} className="chip hover:border-violet-400" title={`Find other games tagged ${t}`}>
              #{t}
            </a>
          ))}
        </div>
      </Section>
      <Section eyebrow="One-word descriptors" title="Feel · Mechanics · Framing">
        <div className="grid gap-4 md:grid-cols-3">
          {facets.map((f) => (
            <div key={f.name} className={cx('rounded-2xl bg-gradient-to-br p-5', f.cls)}>
              <div className="label mb-3 !text-current opacity-80">{f.name}</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {f.words.map((w) => (
                  <span key={w} className="text-2xl font-bold capitalize tracking-tight">
                    {w}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ======================================================================= 5. World

const ARCHETYPES: { id: Exclude<OpenWorldArchetype, 'none'>; label: string; blurb: string }[] = [
  { id: 'sandbox', label: 'Sandbox', blurb: 'Player-driven discovery; few markers' },
  { id: 'checklist', label: 'Checklist / icons', blurb: 'Map full of activity icons to clear' },
  { id: 'systemic', label: 'Systemic', blurb: 'Interacting simulations create stories' },
  { id: 'hub-based', label: 'Hub-based', blurb: 'Open zones around central hubs' },
  { id: 'guided-open', label: 'Guided open', blurb: 'Open map with strong main-path pull' },
];

function WorldTab({ g }: { g: GameRecord }) {
  const w = g.world;
  return (
    <div className="space-y-10">
      <Section eyebrow="Freedom vs. linearity" title="Openness">
        <div className="card p-6">
          <div className="mb-2 flex justify-between text-xs font-medium text-zinc-500">
            <span>Strictly linear</span>
            <span>Go anywhere</span>
          </div>
          <div className="relative h-3 rounded-full bg-gradient-to-r from-zinc-300 via-violet-400 to-cyan-400 dark:from-zinc-700">
            <div className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-zinc-900 shadow-lg transition-[left] duration-700 dark:border-zinc-900 dark:bg-white" style={{ left: `${w.opennessScore}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="font-mono text-2xl font-bold">{w.opennessScore}</span>
            <span className="text-sm text-zinc-500">/ 100 openness</span>
            <span className="chip capitalize">
              <CompassIcon className="h-3 w-3" /> {w.structure.replace('-', ' ')}
            </span>
            <span className="chip">{w.isOpenWorld ? 'Open world' : 'Not open world'}</span>
          </div>
          <p className="mt-4 leading-relaxed text-zinc-700 dark:text-zinc-300">{w.summary}</p>
          <p className="mt-2 text-sm text-zinc-500">{w.freedomNotes}</p>
        </div>
      </Section>
      <Section eyebrow={w.isOpenWorld ? 'Open-world archetype' : 'Archetype (n/a: not open world)'} title="What kind of open?">
        <div className={cx('grid gap-3 sm:grid-cols-2 lg:grid-cols-5', !w.isOpenWorld && w.archetype === 'none' && 'opacity-50')}>
          {ARCHETYPES.map((a) => {
            const on = a.id === w.archetype;
            return (
              <div key={a.id} className={cx('card p-4 transition', on && 'border-violet-500 ring-2 ring-violet-500/40')}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{a.label}</span>
                  {on && <CheckIcon className="h-4 w-4 text-violet-500" />}
                </div>
                <p className="mt-1 text-xs text-zinc-500">{a.blurb}</p>
              </div>
            );
          })}
        </div>
        {!w.isOpenWorld && w.archetype === 'none' && <p className="mt-3 text-sm text-zinc-500">This game isn’t open world, so no archetype applies.</p>}
      </Section>
    </div>
  );
}

// ======================================================================= 6. Side activities

const REWARD_COLS: { id: RewardType; label: string }[] = [
  { id: 'mechanical', label: 'Mechanical' },
  { id: 'stat-gear', label: 'Stats / gear' },
  { id: 'currency', label: 'Currency' },
  { id: 'cosmetic', label: 'Cosmetic' },
  { id: 'narrative', label: 'Narrative' },
];
const PRESENCE = ['none', 'light', 'moderate', 'heavy'] as const;

function SideTab({ g }: { g: GameRecord }) {
  const s = g.sideActivities;
  const idx = PRESENCE.indexOf(s.presence);
  return (
    <div className="space-y-8">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <div className="label mb-3">Presence</div>
          <div className="flex gap-1.5">
            {PRESENCE.map((p, i) => (
              <div key={p} className="flex-1">
                <div className={cx('h-2.5 rounded-full', i <= idx && idx > 0 ? 'bg-violet-500' : 'bg-zinc-200 dark:bg-white/10')} />
                <div className={cx('mt-1.5 text-center text-xs capitalize', i === idx ? 'font-semibold' : 'text-zinc-500')}>{p}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-5">
          <Meter label="Variety" value={s.variety} />
        </div>
      </div>
      <p className="max-w-3xl leading-relaxed text-zinc-700 dark:text-zinc-300">{s.summary}</p>
      <Section eyebrow="Activity × reward" title="What do side activities give you?">
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th className="p-3 text-left">Activity</th>
                {REWARD_COLS.map((c) => (
                  <th key={c.id} className="p-3 text-center text-xs font-medium text-zinc-500">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.activities.map((a) => (
                <tr key={a.name} className="border-b border-zinc-100 last:border-0 dark:border-white/5">
                  <td className="p-3">
                    <div className="font-medium">{a.name}</div>
                    {a.note && <div className="text-xs text-zinc-500">{a.note}</div>}
                  </td>
                  {REWARD_COLS.map((c) => (
                    <td key={c.id} className="p-3 text-center">
                      {a.rewards.includes(c.id) ? <CheckIcon className="mx-auto h-4 w-4 text-emerald-500" /> : <span className="text-zinc-300 dark:text-zinc-700">·</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-zinc-500">Mechanical = new abilities or options; Stats/gear = numeric power growth; Cosmetic/Narrative = no power.</p>
      </Section>
    </div>
  );
}

// ======================================================================= 7. Progression

const STD_MODELS: StandardProgression['models'][number][] = ['leveling', 'skill-tree', 'build-crafting', 'gear-scaling', 'ability-gating', 'static'];
const CREEP = ['none', 'low', 'moderate', 'high'] as const;

function ProgressionTab({ g }: { g: GameRecord }) {
  const p = g.progression;
  const rogue = p.kind !== 'standard';
  return (
    <div className="space-y-8">
      {/* Decision branch */}
      <div className="card p-5">
        <div className="label mb-4">Progression branch</div>
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <div className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-white/15">Roguelike / roguelite?</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className={cx('rounded-xl px-4 py-2 text-sm', rogue ? 'bg-violet-600 font-semibold text-white' : 'border border-dashed border-zinc-300 text-zinc-400 dark:border-white/10')}>
              Yes → Meta-progression
            </div>
            <div className={cx('rounded-xl px-4 py-2 text-sm', !rogue ? 'bg-violet-600 font-semibold text-white' : 'border border-dashed border-zinc-300 text-zinc-400 dark:border-white/10')}>
              No → Progression model
            </div>
          </div>
        </div>
      </div>

      {p.kind !== 'standard' ? (
        <Section eyebrow={p.kind === 'roguelike' ? 'Roguelike' : 'Roguelite'} title="Meta-progression">
          <p className="mb-5 max-w-3xl leading-relaxed text-zinc-700 dark:text-zinc-300">{p.summary}</p>
          <div className="grid gap-4 md:grid-cols-[1fr_280px]">
            <div className="card p-5">
              <div className="label mb-3">Persists between runs</div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {p.persistentUnlocks.map((u) => (
                  <li key={u} className="flex items-start gap-2 text-sm">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> {u}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <div className="label mb-3">Permanent power creep</div>
              <div className="flex gap-1.5">
                {CREEP.map((c, i) => (
                  <div key={c} className="flex-1">
                    <div className={cx('h-2.5 rounded-full', i <= CREEP.indexOf(p.powerCreep) && p.powerCreep !== 'none' ? 'bg-amber-500' : 'bg-zinc-200 dark:bg-white/10')} />
                    <div className={cx('mt-1.5 text-center text-xs capitalize', c === p.powerCreep ? 'font-semibold' : 'text-zinc-500')}>{c}</div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-zinc-500">{p.powerCreep === 'none' ? 'Skill is the only thing that carries over.' : 'Runs get easier as unlocks stack.'}</p>
            </div>
          </div>
        </Section>
      ) : (
        <Section eyebrow="Standard progression" title="Progression model">
          <p className="mb-5 max-w-3xl leading-relaxed text-zinc-700 dark:text-zinc-300">{p.summary}</p>
          <div className="flex flex-wrap gap-2">
            {STD_MODELS.map((m) => {
              const on = p.models.includes(m);
              return (
                <span key={m} className={cx('rounded-xl px-3 py-1.5 text-sm capitalize', on ? 'bg-violet-600 font-semibold text-white' : 'border border-dashed border-zinc-300 text-zinc-400 dark:border-white/10 dark:text-zinc-600')}>
                  {m.replace('-', ' ')}
                </span>
              );
            })}
          </div>
          {p.respec && (
            <p className="mt-4 text-sm">
              <span className="label mr-2">Respec</span>
              {p.respec}
            </p>
          )}
        </Section>
      )}
    </div>
  );
}

// ======================================================================= 8. Playtime

function PlaytimeTab({ g }: { g: GameRecord }) {
  const t = g.playtime;
  const max = Math.max(t.longTailHours, t.completionistHours);
  // sqrt scale keeps a 15 h main story visible next to a 1000 h long tail.
  const w = (h: number) => `${Math.max(4, (Math.sqrt(h) / Math.sqrt(max)) * 100)}%`;
  const bars = [
    { label: 'Main story', h: t.mainHours, cls: 'bg-violet-500' },
    { label: 'Completionist', h: t.completionistHours, cls: 'bg-cyan-500' },
    { label: 'Long tail', h: t.longTailHours, cls: 'bg-amber-500' },
  ];
  return (
    <div className="space-y-8">
      <Section eyebrow="Hours (realistic estimates)" title="How long is it?">
        <div className="card space-y-4 p-6">
          {bars.map((b) => (
            <div key={b.label} className="grid grid-cols-[110px_1fr_70px] items-center gap-3">
              <span className="text-sm font-medium">{b.label}</span>
              <div className="h-7 overflow-hidden rounded-lg bg-zinc-100 dark:bg-white/5">
                <div className={cx('h-full rounded-lg transition-[width] duration-700', b.cls)} style={{ width: w(b.h) }} />
              </div>
              <span className="text-right font-mono text-sm tabular-nums">{b.h} h</span>
            </div>
          ))}
          <p className="text-xs text-zinc-500">Bars use a square-root scale so short and very long durations both stay readable.</p>
        </div>
        <p className="mt-4 max-w-3xl text-zinc-700 dark:text-zinc-300">{t.note}</p>
      </Section>
      <Section eyebrow="Classification" title="Longevity">
        <div className="grid gap-3 md:grid-cols-3">
          {(Object.keys(LONGEVITY) as (keyof typeof LONGEVITY)[]).map((k) => (
            <div key={k} className={cx('card p-5 transition', k === t.longevity ? 'border-violet-500 ring-2 ring-violet-500/40' : 'opacity-60')}>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{LONGEVITY[k].label}</span>
                {k === t.longevity && <CheckIcon className="h-4 w-4 text-violet-500" />}
              </div>
              <p className="mt-1 text-sm text-zinc-500">{LONGEVITY[k].blurb}</p>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ======================================================================= 9. Steam Deck

const METRIC_LABELS: Record<keyof GameRecord['steamDeck']['metrics'], { label: string; hint: string }> = {
  framePacing: { label: 'Frame pacing / FPS stability', hint: 'Consistency at the target frame rate' },
  visualClarity: { label: 'Visual clarity on LCD', hint: 'Text and UI legibility, upscaling blur on 1280×800' },
  batteryThermals: { label: 'Battery & thermals', hint: 'Drain, fan noise, surface heat' },
  controls: { label: 'Controls / input', hint: 'Controller UI, glyphs, text entry' },
  lowTinker: { label: 'Low-tinker readiness', hint: 'How well it runs with no tweaks' },
};

function DeckTab({ g }: { g: GameRecord }) {
  const d = g.steamDeck;
  const score = deckScore(g);
  return (
    <div className="space-y-8">
      <div className="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-900 dark:text-sky-200">
        <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          This assessment targets the <b>Steam Deck LCD</b> (original 7″ 1280×800, 40 Wh battery), <b>not the OLED</b> model. Our tier is independent and{' '}
          <b>overrides Valve’s Verified/Playable badge</b> where the badge is misleading.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card flex flex-col items-center justify-center gap-2 p-6 text-center">
          <div className="label">Our LCD tier</div>
          <div className="text-6xl font-black tracking-tight" style={{ color: scoreColor(score) }}>
            {d.tier}
          </div>
          <div className="font-semibold">{DECK_TIER_INFO[d.tier].label}</div>
          <div className="text-xs text-zinc-500">{DECK_TIER_INFO[d.tier].blurb}</div>
        </div>
        <div className="card flex flex-col justify-center gap-3 p-6">
          <div className="label">Valve badge vs. ours</div>
          <div className="flex items-center gap-3">
            <span className={cx('rounded-lg px-2.5 py-1 text-sm font-semibold', d.overridesValve ? 'bg-zinc-500/15 line-through decoration-2' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300')}>
              {d.valveBadge}
            </span>
            <ArrowRightIcon className="h-5 w-5 shrink-0 text-zinc-400" />
            <TierBadge tier={d.tier} />
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{d.overridesValve ? d.overrideReason : 'Valve’s badge matches our LCD assessment.'}</p>
        </div>
        <div className="card flex items-center gap-5 p-6">
          <ScoreRing value={score} size={84} stroke={8} label={`Weighted Deck LCD score ${score}`} />
          <div className="space-y-1 text-sm">
            <div className="label">Weighted score</div>
            <div>
              <span className="text-zinc-500">Target:</span> {d.targetFps}
            </div>
            <div>
              <span className="text-zinc-500">Battery:</span> {d.batteryHours}
            </div>
          </div>
        </div>
      </div>

      <Section eyebrow="Sub-metrics (0–100)" title="LCD breakdown">
        <div className="card grid gap-5 p-6 md:grid-cols-2">
          {(Object.keys(METRIC_LABELS) as (keyof typeof METRIC_LABELS)[]).map((k) => (
            <Meter key={k} value={d.metrics[k]} label={`${METRIC_LABELS[k].label}  ·  ×${DECK_WEIGHTS[k]}`} hint={METRIC_LABELS[k].hint} />
          ))}
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-3">
        <ListCard title="Pros" items={d.pros} icon={<CheckIcon className="h-4 w-4 text-emerald-500" />} />
        <ListCard title="Cons" items={d.cons} icon={<XIcon className="h-4 w-4 text-red-500" />} />
        <ListCard title="Workarounds / tinkering" items={d.workarounds.length ? d.workarounds : ['None required']} icon={<span className="text-amber-500">⚙</span>} />
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <div className="label">Recommended compatibility layer</div>
          <div className="mt-1 text-lg font-semibold">{d.proton.recommended}</div>
          {d.proton.note && <p className="text-sm text-zinc-500">{d.proton.note}</p>}
        </div>
        <span className="chip">
          <ClockIcon className="h-3 w-3" /> as of {d.proton.asOf}
        </span>
      </div>
    </div>
  );
}

function ListCard({ title, items, icon }: { title: string; items: string[]; icon: ReactNode }) {
  return (
    <div className="card p-5">
      <div className="label mb-3">{title}</div>
      <ul className="space-y-2">
        {items.map((x) => (
          <li key={x} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5 shrink-0">{icon}</span>
            <span>{x}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ======================================================================= 10. Media

function MediaTab({ g }: { g: GameRecord }) {
  const [open, setOpen] = useState<number | null>(null);
  const items = g.media;
  useEffect(() => {
    if (open === null) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(null);
      } else if (e.key === 'ArrowRight') setOpen((i) => ((i ?? 0) + 1) % items.length);
      else if (e.key === 'ArrowLeft') setOpen((i) => ((i ?? 0) - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [open, items.length]);

  return (
    <Section eyebrow="Screenshots & art" title="Media">
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((m, i) => (
          <figure key={m.src} className="card overflow-hidden">
            <button onClick={() => setOpen(i)} className="block w-full" aria-label={`Enlarge: ${m.caption}`}>
              <SafeImage src={m.src} fallback={m.fallback} alt={m.caption} palette={g.palette} label={m.caption} fit="contain" className="aspect-video w-full transition duration-300 hover:scale-[1.02]" />
            </button>
            <figcaption className="flex items-start justify-between gap-3 p-3 text-sm">
              <span>{m.caption}</span>
              <span className="chip shrink-0 capitalize">{m.kind.replace('-', ' ')}</span>
            </figcaption>
            <div className="px-3 pb-3 text-[11px] text-zinc-500">{m.credit}</div>
          </figure>
        ))}
      </div>
      <p className="mt-4 text-xs text-zinc-500">
        {g.verification.status === 'ai-generated'
          ? 'Profiles written by Claude come with generated cover art. Real screenshots are on the game’s store page.'
          : <>Local assets live in <code>public/media/{g.id}/</code>. Remote images fall back to local art, then to a palette gradient, if they fail to load.</>}
      </p>
      {open !== null && (
        <div data-lightbox className="fixed inset-0 z-50 grid animate-fade-in place-items-center bg-black/85 p-4 backdrop-blur" onClick={() => setOpen(null)} role="dialog" aria-modal aria-label={items[open].caption}>
          <div className="w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <SafeImage src={items[open].src} fallback={items[open].fallback} alt={items[open].caption} palette={g.palette} fit="contain" className="aspect-video w-full rounded-xl" />
            <div className="mt-3 flex items-center justify-between text-sm text-white/80">
              <span>{items[open].caption}</span>
              <span className="flex items-center gap-2">
                <a className="underline" href={assetUrl(items[open].src)} target="_blank" rel="noreferrer">
                  Open original
                </a>
                <Kbd>←</Kbd>
                <Kbd>→</Kbd>
                <Kbd>Esc</Kbd>
              </span>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

// ======================================================================= AI notice

function AiPanel({ g, ai }: { g: GameRecord; ai?: { onRegenerate: () => void; onRemove: () => void } }) {
  const [confirm, setConfirm] = useState(false);
  const sources = g.sources ?? [];
  return (
    <aside className="mb-6 rounded-2xl border border-violet-400/40 bg-violet-500/[0.07] p-4 text-sm" aria-label="About this profile">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="flex max-w-3xl items-start gap-2">
          <SparkIcon className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
          <span>
            <b>Written by Claude</b> on {g.verification.checkedOn}. {sources.length ? `It checked ${sources.length} web source${sources.length > 1 ? 's' : ''} (listed below).` : 'It wrote this from its own knowledge.'} Scores,
            Deck ratings and Proton advice can be wrong or out of date: follow the links before you rely on them.
          </span>
        </p>
        {ai && (
          <div className="flex shrink-0 gap-2">
            <button className="btn-ghost inline-flex items-center gap-1.5" onClick={ai.onRegenerate} title="Ask Claude to write this profile again">
              <RefreshIcon className="h-4 w-4" /> Rewrite
            </button>
            {confirm ? (
              <button className="btn-ghost inline-flex items-center gap-1.5 text-red-600" onClick={ai.onRemove}>
                <TrashIcon className="h-4 w-4" /> Confirm remove
              </button>
            ) : (
              <button className="btn-ghost inline-flex items-center gap-1.5" onClick={() => setConfirm(true)} title="Remove this game from the hub">
                <TrashIcon className="h-4 w-4" /> Remove
              </button>
            )}
          </div>
        )}
      </div>
      {sources.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-violet-700 dark:text-violet-300">Sources Claude used</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {sources.map((s) => (
              <li key={s.url} className="truncate">
                <a className="text-violet-700 hover:underline dark:text-violet-300" href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>{' '}
                <span className="text-xs text-zinc-500">{safeHost(s.url)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}

function safeHost(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
