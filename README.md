# Game Hub

A free, zero-backend static web app for comparing games. It shows **normalized critic scores**, **Reddit/Steam sentiment without numbers**, **gameplay-loop comparisons**, and **Steam Deck LCD** assessments. It's built with Vite + React + TypeScript + Tailwind CSS and deployed to GitHub Pages by GitHub Actions.

- No server, no login, no paid hosting.
- Your saved games, notes and preferences stay in your browser (`localStorage`, with an IndexedDB fallback), with JSON export/import.
- Hash routing (`#/game/hades/deck`), so deep links and refreshes never 404 on Pages.
- All built asset URLs are relative (`base: './'`), so the site works at `https://<user>.github.io/<repo>/`, at a custom domain, or in any sub-folder.

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # type-check + production build -> dist/
npm run preview    # serve dist/ locally
```

Requires Node 20+ (CI uses Node 22).

## Deploy to GitHub Pages (exact steps)

1. **Create a repository** on GitHub, e.g. `game-hub`. It can be public or private; Pages on private repos needs a paid plan.
2. **Push this project** to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Game Hub"
   git branch -M main
   git remote add origin https://github.com/<your-user>/game-hub.git
   git push -u origin main
   ```
3. In the repo go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. Don't choose "Deploy from a branch".
4. The workflow `.github/workflows/deploy.yml` runs on every push to `main`, or manually from **Actions → Deploy to GitHub Pages → Run workflow**. It runs `npm ci`, then `npm test`, then `npm run build`, uploads `dist/` and deploys it.
5. When it finishes, the site is live at `https://<your-user>.github.io/game-hub/`. The URL also appears on the workflow run summary and under Settings → Pages.

No base-path configuration is needed for a different repo name or a custom domain: everything is relative. For a custom domain, add it in Settings → Pages and (optionally) put a `CNAME` file in `public/`.

If the deploy job fails with *"Pages site not found"* or a 404 from `deploy-pages`, you skipped step 3.

---

## Project structure

```
.github/workflows/deploy.yml   CI: test → build → deploy dist/ to Pages
index.html                     entry; pre-paint theme script
vite.config.ts                 base './', React, Tailwind v4, Vitest config
public/
  data/games.json              ★ game dataset (source of truth)
  media/<game-id>/*.svg        local placeholder art + loop diagrams
  favicon.svg, .nojekyll
scripts/seed-data.mjs          regenerates games.json + SVG art (npm run seed)
src/
  data/types.ts                GameRecord and related interfaces
  data/games.ts                repository: load, validate, derived helpers
  data/discover.ts             live lookup of any game (Wikipedia, Wikidata, CheapShark)
  lib/normalize.ts             critic score normalization (documented formula)
  lib/search.ts                query parser + filtering + sorting
  lib/router.ts                tiny hash router
  lib/storage/
    schema.ts                  persisted state schema, STORAGE_KEY, defaults
    migrations.ts              migration registry + runner
    persistence.ts             localStorage / IndexedDB / memory backends, load/save
    transfer.ts                export / import / merge
  state/AppStateProvider.tsx   React context: debounced save, cross-tab sync, theme
  components/ui.tsx            SafeImage (fallback chain), ScoreRing, Meter, badges, icons
  views/CatalogView.tsx        1. Search & Catalog
  views/GameDetailView.tsx     2. Game Details (10 tabs)
  views/DataView.tsx           3. Saved Lists / Data
  views/ExploreGameView.tsx    live profile for any non-curated game
tests/
  normalize.test.ts            score normalization
  storage.test.ts              migration safety, backups, read-only protection, import/export
  data.test.ts                 dataset validation + search
  discover.test.ts             live-lookup parsing, fallbacks (mocked network)
```

## Using the app

**Search & Catalog**: press <kbd>/</kbd> or <kbd>Ctrl/⌘ K</kbd> to focus search, <kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to clear. Arrow keys also move between cards in the grid. Query operators:

| Operator | Meaning |
|---|---|
| `deck:s`, `deck:b+` | Steam Deck LCD tier exactly / at least (`b+` = S, A or B) |
| `tag:roguelike` | exact tag |
| `open:yes` / `open:no` | open world or not |
| `life:forever` | longevity class (`once`, `replayable`, `forever`) |
| anything else | matches title, developer, genres, tags, descriptors, tier label |

**Game Details**: number keys <kbd>1</kbd>–<kbd>0</kbd> switch tabs, <kbd>←</kbd><kbd>→</kbd> move within the tab bar, and <kbd>Esc</kbd> goes back. Each tab has its own URL (`#/game/<id>/<tab>`). The ten tabs are Critic Scores, Community, Gameplay & Loops, Tags, World, Side Activities, Progression, Playtime, Steam Deck LCD and Media.

**Saved / Data**: export/import, backup status, storage backend, schema version, the Saved list, theme and reduce-motion preferences.

---

## Score normalization

Implemented in `src/lib/normalize.ts` and tested in `tests/normalize.test.ts`.

```
normalized = clamp( round( 100 × (raw − min) / (max − min) ), 0, 100 )
```

| Native scale | `min` | `max` | Example |
|---|---|---|---|
| `outOf` (`/10`, `/5`, `/100`) | `scale.min ?? 0` | `scale.max` | 9/10 → 90; 4/5 → 80; on a 1–10 scale, 5.5 → 50 |
| `percent` | 0 | 100 | 93% → 93 |
| `stars` | 0 | star count | 4.5★ / 5 → 90 |
| `letter` | table lookup | | A+ 100, A 95, A− 91, B+ 88, B 85, B− 81, C+ 78, C 75, C− 71, D+ 68, D 65, D− 61, F 40 |

Rounding is half-up to an integer. Out-of-range values are clamped so the UI never breaks, but `validateGame` reports them. **Critic consensus** is the unweighted mean of the normalized scores.

The UI shows the raw score, the normalized score and the formula as applied for each outlet.

## Steam Deck LCD score

Every assessment targets the **Steam Deck LCD** model (not OLED). Each game has five 0–100 sub-metrics. The weighted score is:

| Metric | Weight |
|---|---|
| Frame pacing / FPS stability | 0.30 |
| Visual clarity on LCD | 0.20 |
| Low-tinker readiness | 0.20 |
| Battery & thermals | 0.15 |
| Controls / input | 0.15 |

The **tier** (S/A/B/C/D/F) is an editorial call stored in the data. When it disagrees with Valve's Verified/Playable badge, `overridesValve: true` and `overrideReason` explain why.

---

## Persistence & data safety

| Concern | How it's handled |
|---|---|
| Storage key | `gamehub_state_v1`, which is a **namespace** and is never renamed. The schema version lives *inside* the document (`schemaVersion`). |
| Schema changes | Bump `CURRENT_SCHEMA_VERSION` in `schema.ts` and **append** a migration `n-1 → n` in `migrations.ts`. Never edit or delete old migrations. |
| Before migrating | The exact original bytes are copied to `gamehub_backup_v<from>_<timestamp>`. If that write fails, nothing is migrated and the app goes read-only. |
| After migrating | A banner and a Data-view warning ask you to export a fresh backup (`meta.backupNoticePending`). |
| Corrupt JSON | Preserved under `gamehub_corrupt_<timestamp>` before starting fresh. |
| Data from a *newer* build (e.g. a stale cached tab) | Opened **read-only**; never downgraded or overwritten. |
| Failing migration | Original left untouched; app goes read-only with an explanation. |
| Unknown fields | Preserved through migrations and saves (forward compatibility). |
| Missing fields | Filled with defaults on load, without discarding anything. |
| localStorage unavailable / quota | Writes fall back to IndexedDB; on load, the freshest copy across backends wins. |
| Prototype-era keys (`gamehub_state`) | Read once, migrated, never deleted. |
| Import | Accepts backups from **any older** schema (migrated on import). Choose *Merge* (union of lists; newer note/rating wins) or *Replace*, which first downloads a copy of your current data. |

`tests/storage.test.ts` covers each of these cases, including a simulated redeploy that ships schema v2.

---

## Game data

The UI only talks to `src/data/games.ts`, which fetches `public/data/games.json`, validates every record (`validateGame`) and drops any invalid record with a console warning rather than crashing.

**No live scraping.** Metacritic, OpenCritic, Reddit and Steam block cross-origin browser requests and automated clients, so live client-side fetching would break a static site. To refresh data, edit `games.json` by hand, or write a build-time script that runs in CI and outputs the same JSON shape.

**Honesty labels.** Every record has `dataAsOf` (YYYY-MM-DD) and `verification.status` (`verified`, `partially-verified` or `unverified-sample`), and both are shown on the detail page. **The shipped 12-game dataset is marked `unverified-sample`.** Critic numbers, sentiment summaries and Deck assessments were compiled from editorial knowledge and haven't been checked against live pages. Some outlet links are *hub* or *search* links so they can't go dead. Verify the numbers before relying on them, then update `verification`.

Community paragraphs must not contain numeric scores; the validator rejects things like `92%` or `8/10`.

### Adding a game

1. Add a `GameRecord` to `public/data/games.json`. `src/data/types.ts` documents every field.
2. Add art in `public/media/<id>/`. Media `src` can be a local path (`media/<id>/shot1.webp`) or an absolute URL. Give remote images a local `fallback`.
3. Run `npm test`; `tests/data.test.ts` validates every record.

`npm run seed` **overwrites** `games.json` with the sample set. Only use it to reset.

### Media & fallbacks

`SafeImage` tries `src`, then `fallback`, then shows a gradient built from the game's palette with a caption, so a broken-image icon never appears. Each sample game ships with:
- Steam store header and library hero art, hotlinked from Steam's CDN, with local key art as the fallback.
- A **clearly labelled illustrative placeholder** for gameplay. Replace it with real, licensed screenshots in `public/media/<id>/`.
- A generated core-loop diagram.

---

## Ratings, library & recommendations

- **Rate fast:** use the four buttons on any game page: Loved it, Liked it, It was okay, Not for me. Tap the current one again to clear it. Or open **Rate games** (`#rate`): one game at a time, keys `1`–`4` to rate, `S` to skip, `Z` to undo. You can also type in any game you've played, including ones that aren't in the hub.
- **Storage:** ratings are saved in `ratings` in the existing `gamehub_state_v1` document (0–100: 100 / 75 / 50 / 15). Games outside the hub also keep their title. No schema change was needed, and Export/Import includes ratings.
- **Library** (`#library`):
  - **Picks for you** ranks unrated hub games by a taste profile built from your ratings (`src/lib/taste.ts`). Each rated game adds its tags, genres, descriptors, structure, progression, longevity and loop comparables, weighted (score−50)/50, so loves pull, "okay" is neutral and dislikes push away.
  - Each pick shows a match %, the shared traits, and which of your games it resembles.
  - It also lists games your favourites are compared to that aren't in the hub.
  - Inside Claude, **Claude's picks** reads your whole library and suggests ten games from anywhere (`src/data/aiPicks.ts`).
  - Recommendations unlock after 3 ratings.

## Running inside Claude (any game, written by Claude)

The same build runs as a Claude artifact. There, the page detects the artifact runtime (`window.claude`) and:

- **Any game:** search for a title that isn't in the hub and press Enter. Claude writes all 10 sections (`src/data/aiGames.ts`) using the viewer's own Claude access, with web search when it's available. No API key is needed.
- **Labelling:** records are labelled **AI-generated by Claude**, dated, and list the sources Claude cited. Output is repaired before it's shown: out-of-range scores are dropped, numbers are stripped from community text, metrics are clamped, the model is forced to LCD, and only https links and generated art are kept.
- **Saved once:** each written game goes into the artifact's database (collection `aiGames`) and into localStorage, so it's generated once and then appears in the catalog with an **AI** chip. You can **Rewrite** or **Remove** it from its page.
- **Links:** hashes are plain names (`#game-hades--deck`, `#find-hades-ii`, `#data`) so deep links work in claude.ai. Old `#/game/...` links still work.

To update the artifact, run `npm run build` and upload the contents of `dist/`. On GitHub Pages there's no Claude runtime, so unknown games keep the live Wikipedia profile described below.

## Discover any game (live)

Typing in the search box also searches **any** game, not just the curated catalog. A "More games" section appears under the curated results, and opening a result gives a **live profile** at `#/explore/<title>`.

Only free, keyless sources that allow browser (CORS) requests are used:

| Source | Used for |
|---|---|
| Wikipedia (Action API search + REST summary) | Finding games (articles with the video-game infobox), description |
| Wikidata | Steam, OpenCritic and HowLongToBeat IDs; genre, developer, publisher, release date, platforms |
| CheapShark | A second search source (PC games), Metacritic score, Steam's *text* rating (the percentage is discarded) |

**Resilience:** both searches run in parallel and the search only fails if both do. If Wikipedia is rate-limiting the visitor's network, PC store results still appear with a notice. If Wikidata fails, the Steam ID is looked up on CheapShark instead. If there's no Wikipedia article, a store-only profile is built. Responses are cached per tab in `sessionStorage`. Wikimedia requests send an `Api-User-Agent` header, as Wikimedia asks of browser clients.

Live profiles are clearly labelled **"not curated"**. They show facts, a normalized Metacritic score where available, outlet / Reddit / Steam / ProtonDB / HowLongToBeat links, and art. The hand-written sections (loop comparisons, Deck LCD scoring, sentiment paragraphs) exist only for curated games. **Copy curation template** produces a pre-filled `GameRecord` to complete and add to `games.json`. Live games can be saved and annotated like curated ones; they're stored as `wiki:<title>` IDs.

## Roadmap (v2)

The storage schema already has fields for these:
- Multiple lists (`playing`, `backlog`) with list-management UI
- Personal 0–100 ratings next to critic consensus
- Recommendations from saved games, tags and loop similarity
- Optional build-time data refresh script in CI
