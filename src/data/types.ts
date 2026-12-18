/**
 * Game data model. Every game shown in the UI is a `GameRecord`.
 * Records live in `public/data/games.json` and are loaded/validated by `src/data/games.ts`.
 *
 * Bump `GAME_DATA_SCHEMA` (and the JSON's `schema` field) when this shape changes.
 */
export const GAME_DATA_SCHEMA = 1;

/** How much of a record has been checked against primary sources. */
export type VerificationStatus = 'verified' | 'partially-verified' | 'unverified-sample' | 'ai-generated';

export interface SourceVerification {
  status: VerificationStatus;
  /** ISO date (YYYY-MM-DD) the record was last checked or compiled. */
  checkedOn: string;
  notes: string;
}

// ---------------------------------------------------------------- critic scores

/**
 * The native scale an outlet publishes on. See `src/lib/normalize.ts` for the
 * exact formula that maps each scale to 0–100.
 */
export type ScoreScale =
  | { kind: 'outOf'; max: number; min?: number } // e.g. 9/10, 4/5, 93/100
  | { kind: 'percent' } // e.g. 93%
  | { kind: 'stars'; max: number } // e.g. 4.5 of 5 stars
  | { kind: 'letter' }; // A+ … F

export type CriticLinkKind = 'review' | 'hub' | 'search';

export interface CriticScore {
  outlet: string; // "OpenCritic", "Metacritic", "IGN", "GameSpot", "PC Gamer", …
  /** Raw score as published: a number, or a letter grade when scale.kind === 'letter'. */
  raw: number | string;
  scale: ScoreScale;
  /** 'aggregate' for OpenCritic/Metacritic style meta-scores, 'review' for a single review. */
  type: 'aggregate' | 'review';
  url: string;
  linkKind: CriticLinkKind;
  /** Platform reviewed, when known (scores differ by platform). */
  platform?: string;
}

// ---------------------------------------------------------------- community

export interface CommunitySentiment {
  /** Aggregate paragraph. No numeric scores — by design. */
  reddit: string;
  steam: string;
  /** Short qualitative label shown as a chip, e.g. "Overwhelmingly positive", "Mixed → recovered". */
  redditMood: string;
  steamMood: string;
}

// ---------------------------------------------------------------- gameplay

export interface LoopComparison {
  /** Name of the loop/system, e.g. "Run → Die → Upgrade". */
  loop: string;
  description: string;
  /** Games with a similar loop/system. */
  comparables: { title: string; why: string }[];
}

export interface GameplaySection {
  /** One-paragraph "plays like…" summary. */
  playsLike: string;
  /** Short "X meets Y" hook. */
  elevatorPitch: string;
  loops: LoopComparison[];
}

// ---------------------------------------------------------------- classification

export interface Classification {
  genres: string[];
  tags: string[];
  /** Single-word descriptors grouped by facet. */
  descriptors: {
    feel: string[];
    mechanics: string[];
    framing: string[];
  };
}

// ---------------------------------------------------------------- world

export type OpenWorldArchetype = 'sandbox' | 'checklist' | 'systemic' | 'hub-based' | 'guided-open' | 'none';

export interface WorldStructure {
  /** 0 (strictly linear) – 100 (go anywhere from minute one). */
  opennessScore: number;
  structure: 'linear' | 'level-based' | 'hub-based' | 'metroidvania' | 'semi-open' | 'open-world' | 'run-based';
  isOpenWorld: boolean;
  archetype: OpenWorldArchetype;
  summary: string;
  freedomNotes: string;
}

// ---------------------------------------------------------------- side activities

export type RewardType = 'mechanical' | 'stat-gear' | 'cosmetic' | 'narrative' | 'currency' | 'none';

export interface SideActivity {
  name: string;
  rewards: RewardType[];
  note?: string;
}

export interface SideActivitiesSection {
  presence: 'none' | 'light' | 'moderate' | 'heavy';
  /** 0–100 subjective variety rating. */
  variety: number;
  summary: string;
  activities: SideActivity[];
}

// ---------------------------------------------------------------- progression

export interface MetaProgression {
  kind: 'roguelike' | 'roguelite';
  persistentUnlocks: string[];
  /** How much permanent power carries between runs. */
  powerCreep: 'none' | 'low' | 'moderate' | 'high';
  summary: string;
}

export interface StandardProgression {
  kind: 'standard';
  models: ('leveling' | 'skill-tree' | 'build-crafting' | 'gear-scaling' | 'ability-gating' | 'static' | 'none')[];
  summary: string;
  respec?: string;
}

export type ProgressionSection = MetaProgression | StandardProgression;

// ---------------------------------------------------------------- playtime

export type LongevityClass = 'play-once' | 'replayable' | 'forever';

export interface Playtime {
  mainHours: number;
  completionistHours: number;
  /** Realistic long-tail ceiling for engaged players (mods, endless modes, challenge runs). */
  longTailHours: number;
  longevity: LongevityClass;
  note: string;
}

// ---------------------------------------------------------------- steam deck

export type DeckTier = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
export type ValveBadge = 'Verified' | 'Playable' | 'Unsupported' | 'Unknown';

export interface DeckMetrics {
  framePacing: number; // frame pacing / FPS stability
  visualClarity: number; // legibility of text/UI on the 7" 1280×800 LCD
  batteryThermals: number;
  controls: number;
  lowTinker: number; // works well out of the box
}

export interface SteamDeckSection {
  /** Always 'LCD' — assessments deliberately ignore OLED. */
  model: 'LCD';
  tier: DeckTier;
  valveBadge: ValveBadge;
  /** True when our assessment disagrees with Valve's badge. */
  overridesValve: boolean;
  overrideReason?: string;
  metrics: DeckMetrics;
  targetFps: string; // e.g. "60 locked", "40 Hz / 40 fps"
  batteryHours: string; // e.g. "3–4 h"
  pros: string[];
  cons: string[];
  workarounds: string[];
  proton: { recommended: string; asOf: string; note?: string };
}

// ---------------------------------------------------------------- media

export interface MediaItem {
  /** Local path relative to the site root (e.g. "media/hades/combat.svg") or an absolute URL. */
  src: string;
  /** Local asset to show if `src` fails to load. */
  fallback?: string;
  caption: string;
  kind: 'gameplay' | 'feature' | 'key-art';
  credit: string;
}

// ---------------------------------------------------------------- record

export interface GameRecord {
  id: string; // url-safe slug
  title: string;
  developer: string;
  publisher: string;
  releaseYear: number;
  steamAppId?: number;
  /** Two-colour palette used for generated art and accents. */
  palette: [string, string];
  summary: string;
  /** ISO date the record's facts reflect. Shown prominently in the UI. */
  dataAsOf: string;
  verification: SourceVerification;
  critics: CriticScore[];
  community: CommunitySentiment;
  gameplay: GameplaySection;
  classification: Classification;
  world: WorldStructure;
  sideActivities: SideActivitiesSection;
  progression: ProgressionSection;
  playtime: Playtime;
  steamDeck: SteamDeckSection;
  media: MediaItem[];
  /** Web pages Claude cited when it wrote an AI-generated record. */
  sources?: { url: string; title: string }[];
}

export interface GameDataFile {
  schema: number;
  generatedAt: string;
  disclaimer: string;
  games: GameRecord[];
}
