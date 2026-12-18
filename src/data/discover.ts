/**
 * "Discover any game" — live lookups for games that are NOT in the curated games.json.
 *
 * Only sources that explicitly allow browser (CORS) requests and need no API key are used:
 *   • Wikipedia Action API + REST summary  (Access-Control-Allow-Origin: * with origin=*)
 *   • Wikidata wbgetentities              (structured IDs: Steam, OpenCritic, HowLongToBeat, genres…)
 *   • CheapShark deals API                 (Metacritic score + Steam's *text* rating, optional)
 *
 * Every call is optional except the Wikipedia ones: if CheapShark or Wikidata fail, the page still
 * renders with whatever is available. Results are cached in memory and sessionStorage.
 */

const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const WIKI_REST = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const CHEAPSHARK = 'https://www.cheapshark.com/api/1.0/deals';
const CHEAPSHARK_GAMES = 'https://www.cheapshark.com/api/1.0/games';
/** Wikimedia asks browser clients to identify themselves with this header (CORS-allowed). */
const WIKIMEDIA_HEADERS = { 'Api-User-Agent': 'GameHub/1.0 (https://github.com/tlamb93/game-hub)' };

export const DISCOVER_ID_PREFIX = 'wiki:';

export interface DiscoverHit {
  /** Page title (Wikipedia) or store title (CheapShark) — the stable key for a discovered game. */
  title: string;
  description: string;
  wikidataId?: string;
  steamAppId?: number;
  source: 'wikipedia' | 'cheapshark';
}

export interface DiscoveredGame {
  title: string;
  description: string;
  extract: string;
  wikiUrl: string;
  thumbnail?: string;
  wikidataId?: string;
  steamAppId?: number;
  openCriticId?: string;
  hltbId?: string;
  website?: string;
  releaseDate?: string; // YYYY-MM-DD (earliest known)
  genres: string[];
  developers: string[];
  publishers: string[];
  platforms: string[];
  modes: string[];
  metacritic?: { score: number; url: string };
  /** Steam's own qualitative label, e.g. "Very Positive". Numbers are intentionally dropped. */
  steamRatingText?: string;
  /** Which public sources contributed to this profile. */
  sources: ('Wikipedia' | 'Wikidata' | 'CheapShark')[];
  fetchedAt: string;
}

// ---------------------------------------------------------------- ids & urls

export const discoverId = (title: string) => `${DISCOVER_ID_PREFIX}${title}`;
export const isDiscoverId = (id: string) => id.startsWith(DISCOVER_ID_PREFIX);
export const titleFromDiscoverId = (id: string) => id.slice(DISCOVER_ID_PREFIX.length);

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const steamArt = (appId: number, kind: 'header' | 'library_hero' | 'capsule_616x353' = 'header') =>
  `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/${kind}.jpg`;

export function externalLinks(g: Pick<DiscoveredGame, 'title' | 'steamAppId' | 'openCriticId' | 'hltbId' | 'metacritic'>) {
  const q = encodeURIComponent(g.title);
  return {
    openCritic: g.openCriticId
      ? { url: `https://opencritic.com/game/${g.openCriticId}/${slugify(g.title)}`, kind: 'hub' as const }
      : { url: `https://opencritic.com/search?criteria=${q}`, kind: 'search' as const },
    metacritic: g.metacritic
      ? { url: g.metacritic.url, kind: 'hub' as const }
      : { url: `https://www.metacritic.com/search/${q}/`, kind: 'search' as const },
    ign: { url: `https://www.ign.com/search?q=${q}%20review`, kind: 'search' as const },
    gameSpot: { url: `https://www.gamespot.com/search/?q=${q}%20review`, kind: 'search' as const },
    pcGamer: { url: `https://www.pcgamer.com/search/?searchTerm=${q}%20review`, kind: 'search' as const },
    reddit: `https://www.reddit.com/search/?q=${q}`,
    steamStore: g.steamAppId ? `https://store.steampowered.com/app/${g.steamAppId}/` : `https://store.steampowered.com/search/?term=${q}`,
    steamReviews: g.steamAppId ? `https://steamcommunity.com/app/${g.steamAppId}/reviews/` : undefined,
    protonDb: g.steamAppId ? `https://www.protondb.com/app/${g.steamAppId}` : `https://www.protondb.com/search?q=${q}`,
    hltb: g.hltbId ? `https://howlongtobeat.com/game/${g.hltbId}` : `https://howlongtobeat.com/?q=${q}`,
  };
}

// ---------------------------------------------------------------- fetch + cache

const mem = new Map<string, unknown>();
const CACHE_PREFIX = 'gh_disc:';

export class HttpError extends Error {
  constructor(public readonly status: number) {
    super(status === 429 ? 'rate limited (HTTP 429)' : `HTTP ${status}`);
    this.name = 'HttpError';
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal, timeoutMs = 10_000): Promise<T> {
  const key = url;
  if (mem.has(key)) return mem.get(key) as T;
  try {
    const cached = sessionStorage.getItem(CACHE_PREFIX + key);
    if (cached) {
      const v = JSON.parse(cached) as T;
      mem.set(key, v);
      return v;
    }
  } catch {
    /* sessionStorage unavailable */
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const wikimedia = /\.(wikipedia|wikidata)\.org\//.test(url);
    const r = await fetch(url, { signal: ctl.signal, ...(wikimedia ? { headers: WIKIMEDIA_HEADERS } : {}) });
    if (!r.ok) throw new HttpError(r.status);
    const v = (await r.json()) as T;
    mem.set(key, v);
    try {
      sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(v));
    } catch {
      /* quota — memory cache is enough */
    }
    return v;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const qs = (params: Record<string, string | number>) =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

// ---------------------------------------------------------------- search

export function buildSearchUrl(query: string, limit = 12): string {
  return `${WIKI_API}?${qs({
    action: 'query',
    format: 'json',
    formatversion: 2,
    origin: '*',
    generator: 'search',
    // Restrict to articles that carry the video-game infobox, i.e. actual games.
    gsrsearch: `${query} hastemplate:"Infobox video game"`,
    gsrlimit: limit,
    prop: 'pageprops|description',
    ppprop: 'wikibase_item',
  })}`;
}

interface WikiSearchResponse {
  query?: { pages: { title: string; index: number; description?: string; pageprops?: { wikibase_item?: string } }[] };
}

export function parseSearch(res: WikiSearchResponse): DiscoverHit[] {
  return (res.query?.pages ?? [])
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((p) => ({ title: p.title, description: p.description ?? '', wikidataId: p.pageprops?.wikibase_item, source: 'wikipedia' as const }));
}

interface CheapSharkGame {
  external: string;
  steamAppID: string | null;
}

/** Soundtracks, DLC and other non-game store entries. */
const NON_GAME = /\b(soundtrack|ost|art ?book|dlc|season pass|wallpapers?|expansion pass|upgrade pack|costume|skin pack)\b/i;

export function parseCheapSharkGames(list: CheapSharkGame[]): DiscoverHit[] {
  return list
    .filter((g) => g.external && !NON_GAME.test(g.external))
    .map((g) => ({
      title: g.external,
      description: 'PC game · from CheapShark',
      steamAppId: g.steamAppID && /^\d+$/.test(g.steamAppID) ? Number(g.steamAppID) : undefined,
      source: 'cheapshark' as const,
    }));
}

const norm = (t: string) => t.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '');

/** Wikipedia results first (better coverage, incl. consoles); CheapShark adds PC titles Wikipedia missed. */
export function mergeHits(wiki: DiscoverHit[], shop: DiscoverHit[], limit = 18): DiscoverHit[] {
  const seen = new Set(wiki.map((h) => norm(h.title)));
  const extra = shop.filter((h) => {
    const k = norm(h.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...wiki, ...extra].slice(0, limit);
}

/**
 * Search both sources in parallel. Either may fail (Wikipedia rate-limits busy IPs; CheapShark only
 * knows PC games); the search only fails if both do.
 */
export interface SearchResult {
  hits: DiscoverHit[];
  /** Set when Wikipedia failed but store results were still returned. */
  wikipediaError?: string;
}

export async function searchGames(query: string, signal?: AbortSignal): Promise<SearchResult> {
  const q = query.trim();
  if (q.length < 2) return { hits: [] };
  const [wiki, shop] = await Promise.allSettled([
    fetchJson<WikiSearchResponse>(buildSearchUrl(q), signal).then(parseSearch),
    fetchJson<CheapSharkGame[]>(`${CHEAPSHARK_GAMES}?${qs({ title: q, limit: 12 })}`, signal).then(parseCheapSharkGames),
  ]);
  if (wiki.status === 'rejected' && shop.status === 'rejected') throw wiki.reason;
  return {
    hits: mergeHits(wiki.status === 'fulfilled' ? wiki.value : [], shop.status === 'fulfilled' ? shop.value : []),
    wikipediaError: wiki.status === 'rejected' ? String((wiki.reason as Error)?.message ?? wiki.reason) : undefined,
  };
}

// ---------------------------------------------------------------- details

interface WikiSummary {
  title: string;
  description?: string;
  extract?: string;
  thumbnail?: { source: string };
  originalimage?: { source: string };
  content_urls?: { desktop?: { page?: string } };
  wikibase_item?: string;
}

type Snak = { mainsnak: { datavalue?: { value: unknown } } };
interface WikidataEntities {
  entities: Record<string, { claims?: Record<string, Snak[]>; labels?: Record<string, { value: string }> }>;
}

export const WD = {
  steam: 'P1733',
  openCritic: 'P2864',
  hltb: 'P2816',
  genre: 'P136',
  developer: 'P178',
  publisher: 'P123',
  date: 'P577',
  platform: 'P400',
  mode: 'P404',
  website: 'P856',
} as const;

/** Extract plain values from a Wikidata claim list: strings, entity ids or ISO dates. */
export function claimValues(claims: Record<string, Snak[]> | undefined, prop: string): string[] {
  return (claims?.[prop] ?? [])
    .map((s) => s.mainsnak.datavalue?.value)
    .map((v) => {
      if (typeof v === 'string') return v;
      if (v && typeof v === 'object') {
        if ('id' in v) return String((v as { id: string }).id);
        if ('time' in v) return String((v as { time: string }).time);
      }
      return null;
    })
    .filter((x): x is string => !!x);
}

/** Earliest Wikidata time value as YYYY-MM-DD (or YYYY when month/day are 00). */
export function earliestDate(times: string[]): string | undefined {
  const norm = times
    .map((t) => t.replace(/^\+/, '').slice(0, 10))
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t))
    .sort();
  const d = norm[0];
  if (!d) return undefined;
  return d.endsWith('-00-00') ? d.slice(0, 4) : d.replace(/-00$/, '');
}

interface CheapSharkDeal {
  metacriticScore?: string;
  metacriticLink?: string | null;
  steamRatingText?: string | null;
}

export function parseCheapShark(deals: CheapSharkDeal[]): Pick<DiscoveredGame, 'metacritic' | 'steamRatingText'> {
  const withMc = deals.find((d) => Number(d.metacriticScore) > 0 && d.metacriticLink);
  const withSteam = deals.find((d) => d.steamRatingText);
  return {
    metacritic: withMc
      ? { score: Number(withMc.metacriticScore), url: `https://www.metacritic.com${withMc.metacriticLink}` }
      : undefined,
    steamRatingText: withSteam?.steamRatingText ?? undefined,
  };
}

const detailCache = new Map<string, Promise<DiscoveredGame>>();

export function getDiscoveredGame(title: string): Promise<DiscoveredGame> {
  let p = detailCache.get(title);
  if (!p) {
    p = loadDiscoveredGame(title).catch((e) => {
      detailCache.delete(title);
      throw e;
    });
    detailCache.set(title, p);
  }
  return p;
}

async function loadDiscoveredGame(title: string): Promise<DiscoveredGame> {
  let summary: WikiSummary;
  try {
    summary = await fetchJson<WikiSummary>(WIKI_REST + encodeURIComponent(title.replace(/ /g, '_')));
  } catch (wikiErr) {
    // No Wikipedia article (CheapShark-only hit) or Wikipedia unavailable: build from CheapShark.
    const fallback = await loadFromCheapShark(title).catch(() => null);
    if (fallback) return fallback;
    throw wikiErr;
  }
  const game: DiscoveredGame = {
    title: summary.title ?? title,
    description: summary.description ?? '',
    extract: summary.extract ?? '',
    wikiUrl: summary.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    thumbnail: summary.originalimage?.source ?? summary.thumbnail?.source,
    wikidataId: summary.wikibase_item,
    genres: [],
    developers: [],
    publishers: [],
    platforms: [],
    modes: [],
    sources: ['Wikipedia'],
    fetchedAt: new Date().toISOString().slice(0, 10),
  };

  // Structured data (optional).
  if (game.wikidataId) {
    try {
      const ent = await fetchJson<WikidataEntities>(
        `${WIKIDATA_API}?${qs({ action: 'wbgetentities', format: 'json', origin: '*', props: 'claims', ids: game.wikidataId })}`,
      );
      const claims = ent.entities[game.wikidataId]?.claims;
      const steam = claimValues(claims, WD.steam)[0];
      game.steamAppId = steam && /^\d+$/.test(steam) ? Number(steam) : undefined;
      game.openCriticId = claimValues(claims, WD.openCritic)[0];
      game.hltbId = claimValues(claims, WD.hltb)[0];
      game.website = claimValues(claims, WD.website)[0];
      game.releaseDate = earliestDate(claimValues(claims, WD.date));
      if (claims) game.sources.push('Wikidata');

      const groups = {
        genres: claimValues(claims, WD.genre),
        developers: claimValues(claims, WD.developer),
        publishers: claimValues(claims, WD.publisher),
        platforms: claimValues(claims, WD.platform),
        modes: claimValues(claims, WD.mode),
      };
      const ids = [...new Set(Object.values(groups).flat())].filter((x) => /^Q\d+$/.test(x)).slice(0, 50);
      if (ids.length) {
        const labels = await fetchJson<WikidataEntities>(
          `${WIKIDATA_API}?${qs({ action: 'wbgetentities', format: 'json', origin: '*', props: 'labels', languages: 'en', ids: ids.join('|') })}`,
        );
        const label = (id: string) => labels.entities[id]?.labels?.en?.value;
        for (const [k, v] of Object.entries(groups)) {
          game[k as keyof typeof groups] = [...new Set(v.map(label).filter((x): x is string => !!x))];
        }
      }
    } catch {
      /* structured data is a bonus */
    }
  }

  // No Steam ID from Wikidata (missing or unreachable)? Ask CheapShark for an exact title match.
  if (!game.steamAppId) {
    try {
      const list = await fetchJson<CheapSharkGame[]>(`${CHEAPSHARK_GAMES}?${qs({ title: game.title.replace(/\s*\(.*?\)\s*$/, ''), exact: 1, limit: 3 })}`);
      game.steamAppId = parseCheapSharkGames(list).find((h) => h.steamAppId)?.steamAppId;
    } catch {
      /* optional */
    }
  }

  // Metacritic + Steam text rating (optional).
  if (game.steamAppId) await addDeals(game);
  return game;
}

async function addDeals(game: DiscoveredGame) {
  try {
    const deals = await fetchJson<CheapSharkDeal[]>(`${CHEAPSHARK}?${qs({ steamAppID: game.steamAppId!, pageSize: 10 })}`);
    const parsed = parseCheapShark(deals);
    Object.assign(game, parsed);
    if (deals.length && !game.sources.includes('CheapShark')) game.sources.push('CheapShark');
  } catch {
    /* optional */
  }
}

/** Minimal profile for a store-only title (no Wikipedia article, or Wikipedia unreachable). */
async function loadFromCheapShark(title: string): Promise<DiscoveredGame | null> {
  const list = await fetchJson<CheapSharkGame[]>(`${CHEAPSHARK_GAMES}?${qs({ title, exact: 1, limit: 5 })}`);
  const hit = parseCheapSharkGames(list).find((h) => norm(h.title) === norm(title)) ?? parseCheapSharkGames(list)[0];
  if (!hit) return null;
  const game: DiscoveredGame = {
    title: hit.title,
    description: 'PC game',
    extract: '',
    wikiUrl: `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(hit.title + ' video game')}`,
    steamAppId: hit.steamAppId,
    genres: [],
    developers: [],
    publishers: [],
    platforms: ['PC'],
    modes: [],
    sources: ['CheapShark'],
    fetchedAt: new Date().toISOString().slice(0, 10),
  };
  if (game.steamAppId) await addDeals(game);
  return game;
}

/** Deterministic two-colour palette for a title, used for gradients/fallbacks. */
export function paletteFor(title: string): [string, string] {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360;
  return [`hsl(${a} 65% 38%)`, `hsl(${(a + 60) % 360} 70% 50%)`];
}

/** JSON skeleton for promoting a discovered game into the curated games.json. */
export function curationTemplate(g: DiscoveredGame) {
  const id = slugify(g.title);
  return {
    id,
    title: g.title,
    developer: g.developers[0] ?? '',
    publisher: g.publishers[0] ?? '',
    releaseYear: g.releaseDate ? Number(g.releaseDate.slice(0, 4)) : 0,
    ...(g.steamAppId ? { steamAppId: g.steamAppId } : {}),
    palette: ['#6d28d9', '#0891b2'],
    summary: g.extract.split('. ').slice(0, 2).join('. '),
    dataAsOf: g.fetchedAt,
    verification: { status: 'unverified-sample', checkedOn: g.fetchedAt, notes: 'Seeded from Wikipedia/Wikidata; fill in and verify.' },
    critics: g.metacritic
      ? [{ outlet: 'Metacritic', raw: g.metacritic.score, scale: { kind: 'outOf', max: 100 }, type: 'aggregate', url: g.metacritic.url, linkKind: 'hub' }]
      : [],
    community: { reddit: 'TODO', steam: 'TODO', redditMood: 'TODO', steamMood: g.steamRatingText ?? 'TODO' },
    gameplay: { elevatorPitch: 'TODO', playsLike: 'TODO', loops: [] },
    classification: { genres: g.genres, tags: [], descriptors: { feel: [], mechanics: [], framing: [] } },
    world: { opennessScore: 0, structure: 'linear', isOpenWorld: false, archetype: 'none', summary: 'TODO', freedomNotes: 'TODO' },
    sideActivities: { presence: 'none', variety: 0, summary: 'TODO', activities: [] },
    progression: { kind: 'standard', models: [], summary: 'TODO' },
    playtime: { mainHours: 0, completionistHours: 0, longTailHours: 0, longevity: 'play-once', note: 'TODO' },
    steamDeck: {
      model: 'LCD', tier: 'C', valveBadge: 'Unknown', overridesValve: false,
      metrics: { framePacing: 0, visualClarity: 0, batteryThermals: 0, controls: 0, lowTinker: 0 },
      targetFps: 'TODO', batteryHours: 'TODO', pros: [], cons: [], workarounds: [],
      proton: { recommended: 'TODO', asOf: g.fetchedAt.slice(0, 7) },
    },
    media: g.steamAppId
      ? [{ src: steamArt(g.steamAppId), caption: `${g.title} — Steam header`, kind: 'key-art', credit: 'Publisher key art via Steam CDN' }]
      : [],
  };
}
