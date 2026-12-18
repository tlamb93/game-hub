import { useEffect, useState, type ReactNode } from 'react';
import {
  curationTemplate,
  discoverId,
  externalLinks,
  getDiscoveredGame,
  paletteFor,
  steamArt,
  type DiscoveredGame,
} from '../data/discover';
import { explainNormalization, formatRaw } from '../lib/normalize';
import { href } from '../lib/router';
import { NotesBox, SaveButton } from './GameDetailView';
import {
  AlertIcon,
  ArrowLeftIcon,
  ClockIcon,
  CompassIcon,
  DeckIcon,
  ExternalIcon,
  SafeImage,
  ScoreRing,
  Section,
  cx,
} from '../components/ui';

type Load = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; game: DiscoveredGame };

export function ExploreGameView({ title, onBack }: { title: string; onBack: () => void }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLoad({ status: 'loading' });
    window.scrollTo({ top: 0 });
    getDiscoveredGame(title)
      .then((game) => live && setLoad({ status: 'ready', game }))
      .catch((e: Error) => live && setLoad({ status: 'error', error: e.message }));
    return () => {
      live = false;
    };
  }, [title, attempt]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onBack]);

  const back = (
    <button onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
      <ArrowLeftIcon /> Catalog
    </button>
  );

  if (load.status === 'loading') {
    return (
      <div className="animate-pulse space-y-6" aria-busy="true">
        {back}
        <div className="h-64 rounded-3xl bg-zinc-200 dark:bg-white/5" />
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-40 rounded-2xl bg-zinc-200 dark:bg-white/5" />
          ))}
        </div>
      </div>
    );
  }
  if (load.status === 'error') {
    return (
      <div>
        {back}
        <div className="card mx-auto max-w-lg p-8 text-center">
          <AlertIcon className="mx-auto mb-3 h-8 w-8 text-red-500" />
          <p className="font-semibold">Couldn’t load “{title}”.</p>
          <p className="mt-1 text-sm text-zinc-500">
            {/429/.test(load.error)
              ? 'Wikipedia is rate-limiting requests from your network right now. Wait a minute and try again.'
              : `Neither Wikipedia nor CheapShark responded (${load.error}). Check your connection, or try again.`}
          </p>
          <button className="btn mt-4" onClick={() => setAttempt((a) => a + 1)}>
            Retry
          </button>
        </div>
      </div>
    );
  }
  return <ExploreBody g={load.game} back={back} />;
}

function ExploreBody({ g, back }: { g: DiscoveredGame; back: ReactNode }) {
  const palette = paletteFor(g.title);
  const links = externalLinks(g);
  const cover = g.steamAppId ? steamArt(g.steamAppId) : g.thumbnail ?? '';
  const year = g.releaseDate?.slice(0, 4);
  const [copied, setCopied] = useState(false);

  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(curationTemplate(g), null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <article className="animate-fade-in space-y-10">
      {/* Hero */}
      <div className="relative -mx-4 overflow-hidden sm:mx-0 sm:rounded-3xl">
        <div className="absolute inset-0" aria-hidden>
          <SafeImage src={cover} fallback={g.thumbnail} alt="" palette={palette} label=" " className="h-full w-full scale-110 opacity-60 blur-2xl" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-50/30 via-zinc-50/80 to-zinc-50 dark:from-black/30 dark:via-[#0b0b12]/80 dark:to-[#0b0b12]" />
        <div className="relative grid gap-6 p-4 sm:p-8 md:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            {back}
            <SafeImage src={cover} fallback={g.thumbnail} alt={`${g.title} cover art`} palette={palette} label={g.title} fit={g.steamAppId ? 'cover' : 'contain'} className="aspect-[460/215] w-full rounded-2xl shadow-2xl ring-1 ring-black/10 dark:ring-white/10" />
          </div>
          <div className="flex flex-col justify-end gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300" title={`Built automatically from ${g.sources.join(', ')}`}>
                <CompassIcon className="h-3 w-3" /> Live profile · not curated · {g.sources.join(' + ')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-zinc-500/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                <ClockIcon className="h-3 w-3" /> Fetched {g.fetchedAt}
              </span>
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{g.title}</h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {[g.developers.slice(0, 2).join(', '), g.publishers[0] !== g.developers[0] ? g.publishers[0] : null, year].filter(Boolean).join(' · ') || g.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {g.genres.slice(0, 5).map((x) => (
                <span key={x} className="rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-semibold capitalize text-white dark:bg-white dark:text-zinc-900">
                  {x}
                </span>
              ))}
              {g.modes.map((x) => (
                <span key={x} className="chip capitalize">
                  {x}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-stretch gap-3">
              <div className="card flex min-w-[140px] flex-col justify-between gap-1.5 px-4 py-3">
                <span className="label">Metacritic</span>
                {g.metacritic ? <ScoreRing value={g.metacritic.score} size={48} stroke={5} /> : <span className="text-sm text-zinc-500">Not available</span>}
              </div>
              <div className="card flex min-w-[140px] flex-col justify-between gap-1.5 px-4 py-3">
                <span className="label">Steam users</span>
                <span className="text-sm font-semibold">{g.steamRatingText ?? <span className="font-normal text-zinc-500">Not available</span>}</span>
              </div>
              <SaveButton id={discoverId(g.title)} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-900 dark:text-sky-200">
        <AlertIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          This game isn’t in the curated catalog yet, so this page is built live from public sources. It has facts, critic links and a Metacritic score where one exists.
          The hand-written sections (loop comparisons, Deck LCD scoring, sentiment summaries) only exist for curated games.
        </p>
      </div>

      <Section eyebrow={g.sources.includes('Wikipedia') ? 'From Wikipedia' : 'Store listing'} title="About">
        <p className="max-w-3xl leading-relaxed text-zinc-700 dark:text-zinc-300">
          {g.extract || (
            <>
              No Wikipedia article was found for this title, so only store data is shown.{' '}
              <a className="text-violet-600 underline dark:text-violet-400" href={g.wikiUrl} target="_blank" rel="noreferrer">
                Search Wikipedia
              </a>
            </>
          )}
        </p>
        {g.sources.includes('Wikipedia') && <p className="mt-2 text-xs text-zinc-500">
          Text from{' '}
          <a className="underline" href={g.wikiUrl} target="_blank" rel="noreferrer">
            Wikipedia
          </a>{' '}
          under{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          .
        </p>}
        {(g.developers.length > 0 || g.publishers.length > 0 || g.releaseDate || g.genres.length > 0 || g.platforms.length > 0) && <dl className="card mt-4 grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-2">
          <Fact label="Developer" value={g.developers.join(', ')} />
          <Fact label="Publisher" value={g.publishers.join(', ')} />
          <Fact label="First release" value={g.releaseDate} />
          <Fact label="Genres" value={g.genres.join(', ')} />
          <Fact label="Platforms" value={g.platforms.join(', ')} />
          <Fact label="Modes" value={g.modes.join(', ')} />
        </dl>}
      </Section>

      <Section eyebrow="Normalized to 0–100 where available" title="Critic scores">
        <div className="space-y-3">
          {g.metacritic && (
            <div className="card flex flex-wrap items-center gap-4 p-4">
              <div className="w-40">
                <div className="font-semibold">Metacritic</div>
                <div className="text-xs text-zinc-500">Aggregate · via CheapShark</div>
              </div>
              <span className="rounded-lg bg-zinc-100 px-2 py-1 font-mono text-sm font-semibold dark:bg-white/5">{formatRaw(g.metacritic.score, { kind: 'outOf', max: 100 })}</span>
              <span className="font-mono text-[11px] text-zinc-500">{explainNormalization(g.metacritic.score, { kind: 'outOf', max: 100 })}</span>
              <span className="ml-auto flex items-center gap-3">
                <ScoreRing value={g.metacritic.score} size={46} stroke={5} />
                <LinkBtn href={g.metacritic.url} label="Hub" />
              </span>
            </div>
          )}
          <div className="card grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <OutletLink name="OpenCritic" {...links.openCritic} />
            {!g.metacritic && <OutletLink name="Metacritic" {...links.metacritic} />}
            <OutletLink name="IGN" {...links.ign} />
            <OutletLink name="GameSpot" {...links.gameSpot} />
            <OutletLink name="PC Gamer" {...links.pcGamer} />
          </div>
          <p className="text-xs text-zinc-500">
            Only Metacritic is available live (through CheapShark, which allows browser requests). Other outlets block cross-site requests, so they’re linked instead of scored.
          </p>
        </div>
      </Section>

      <Section eyebrow="No numeric scores" title="Community">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card relative overflow-hidden p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-500 to-indigo-600" />
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold">Steam reviews</h3>
              {g.steamRatingText && <span className="chip">{g.steamRatingText}</span>}
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {g.steamRatingText ? `Steam’s own label for this game is “${g.steamRatingText}”. Read the reviews for the detail.` : 'No Steam rating available.'}
            </p>
            {links.steamReviews && <LinkBtn className="mt-3" href={links.steamReviews} label="Read Steam reviews" />}
          </div>
          <div className="card relative overflow-hidden p-5">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 to-red-500" />
            <h3 className="mb-2 font-semibold">Reddit</h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Reddit discussion can’t be summarized live from a static site. Search the threads directly.</p>
            <LinkBtn className="mt-3" href={links.reddit} label="Search Reddit" />
          </div>
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <div className="label mb-2 flex items-center gap-1.5">
            <DeckIcon className="h-4 w-4" /> Steam Deck (LCD)
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Not assessed yet. ProtonDB has community reports, and the Steam store page shows Valve’s badge (which can be wrong for the LCD model).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkBtn href={links.protonDb} label="ProtonDB" />
            <LinkBtn href={links.steamStore} label="Steam store" />
          </div>
        </div>
        <div className="card p-5">
          <div className="label mb-2 flex items-center gap-1.5">
            <ClockIcon className="h-4 w-4" /> Playtime
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Main story, completionist and long-tail hours are on HowLongToBeat.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkBtn href={links.hltb} label="HowLongToBeat" />
            {g.website && <LinkBtn href={g.website} label="Official site" />}
          </div>
        </div>
      </div>

      {(g.steamAppId || g.thumbnail) && (
        <Section eyebrow="Art" title="Media">
          <div className="grid gap-4 sm:grid-cols-2">
            {g.steamAppId && (
              <>
                <MediaFig src={steamArt(g.steamAppId)} caption="Steam store header" palette={palette} />
                <MediaFig src={steamArt(g.steamAppId, 'library_hero')} caption="Library hero art" palette={palette} />
              </>
            )}
            {g.thumbnail && <MediaFig src={g.thumbnail} caption="Wikipedia lead image" palette={palette} contain />}
          </div>
        </Section>
      )}

      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="font-semibold">Want the full treatment?</div>
          <p className="text-sm text-zinc-500">Copy a pre-filled record, complete the TODOs, and add it to public/data/games.json.</p>
        </div>
        <button className={cx('btn', copied && '!bg-emerald-600 !text-white')} onClick={copyTemplate}>
          {copied ? 'Copied!' : 'Copy curation template'}
        </button>
      </div>

      <NotesBox id={discoverId(g.title)} />

      <p className="text-center text-sm">
        <a className="text-violet-600 hover:underline dark:text-violet-400" href={href({ name: 'catalog' })}>
          ← Back to catalog
        </a>
      </p>
    </article>
  );
}

function Fact({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-zinc-500">{label}</dt>
      <dd>{value || <span className="text-zinc-400">—</span>}</dd>
    </div>
  );
}

function LinkBtn({ href: url, label, className }: { href: string; label: string; className?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cx('btn-ghost px-3 py-1.5 text-xs', className)}>
      {label} <ExternalIcon className="h-3 w-3" />
    </a>
  );
}

function OutletLink({ name, url, kind }: { name: string; url: string; kind: 'hub' | 'search' }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-zinc-200 px-3 py-2 text-sm hover:border-violet-400 dark:border-white/10">
      <span className="font-medium">{name}</span>
      <span className="flex items-center gap-1 text-xs text-zinc-500">
        {kind === 'hub' ? 'Page' : 'Find'} <ExternalIcon className="h-3 w-3" />
      </span>
    </a>
  );
}

function MediaFig({ src, caption, palette, contain }: { src: string; caption: string; palette: [string, string]; contain?: boolean }) {
  return (
    <figure className="card overflow-hidden">
      <SafeImage src={src} alt={caption} palette={palette} label={caption} fit={contain ? 'contain' : 'cover'} className="aspect-video w-full" />
      <figcaption className="p-3 text-sm">{caption}</figcaption>
    </figure>
  );
}
