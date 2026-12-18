// Authoring helper: regenerates public/data/games.json and the local SVG placeholder art in
// public/media/<id>/. Run with `npm run seed`. After seeding, games.json is the source of truth —
// hand-edit it freely; only re-run this if you want to reset the sample data.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const AS_OF = '2026-12-18';
const q = (s) => encodeURIComponent(s);

// ---------------------------------------------------------------- outlet helpers
const oc = (title, score) => ({ outlet: 'OpenCritic', raw: score, scale: { kind: 'outOf', max: 100 }, type: 'aggregate', url: `https://opencritic.com/search?criteria=${q(title)}`, linkKind: 'search' });
const mc = (slug, score, platform = 'PC') => ({ outlet: 'Metacritic', raw: score, scale: { kind: 'outOf', max: 100 }, type: 'aggregate', url: `https://www.metacritic.com/game/${slug}/`, linkKind: 'hub', platform });
const ign = (slug, score, platform) => ({ outlet: 'IGN', raw: score, scale: { kind: 'outOf', max: 10 }, type: 'review', url: `https://www.ign.com/games/${slug}`, linkKind: 'hub', ...(platform && { platform }) });
const gs = (title, score) => ({ outlet: 'GameSpot', raw: score, scale: { kind: 'outOf', max: 10 }, type: 'review', url: `https://www.gamespot.com/search/?q=${q(title + ' review')}`, linkKind: 'search' });
const pcg = (title, score) => ({ outlet: 'PC Gamer', raw: score, scale: { kind: 'percent' }, type: 'review', url: `https://www.pcgamer.com/search/?searchTerm=${q(title + ' review')}`, linkKind: 'search', platform: 'PC' });
const guardian = (title, stars) => ({ outlet: 'The Guardian', raw: stars, scale: { kind: 'stars', max: 5 }, type: 'review', url: `https://www.theguardian.com/games+tone/reviews?q=${q(title)}`, linkKind: 'search' });

const verification = (extra = '') => ({
  status: 'unverified-sample',
  checkedOn: AS_OF,
  notes: `Sample record compiled from editorial knowledge, not re-checked against live pages. Critic numbers reflect launch-era reviews on the noted platform. ${extra}`.trim(),
});

const media = (id, appId, title) => [
  ...(appId
    ? [
        { src: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`, fallback: `media/${id}/key-art.svg`, caption: `${title} — Steam store header`, kind: 'key-art', credit: 'Publisher key art via Steam CDN (hotlinked; falls back to local art offline)' },
        { src: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`, fallback: `media/${id}/key-art.svg`, caption: `${title} — library hero art`, kind: 'key-art', credit: 'Publisher key art via Steam CDN' },
      ]
    : []),
  { src: `media/${id}/gameplay.svg`, caption: 'Gameplay screen layout (illustrative placeholder — replace with a verified screenshot)', kind: 'gameplay', credit: 'Game Hub generated placeholder' },
  { src: `media/${id}/loop.svg`, caption: 'Core loop diagram', kind: 'feature', credit: 'Game Hub generated diagram' },
];

const deck = (o) => ({ model: 'LCD', proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12' }, workarounds: [], overridesValve: false, ...o });

// ---------------------------------------------------------------- games
const games = [
  {
    id: 'hades', title: 'Hades', developer: 'Supergiant Games', publisher: 'Supergiant Games', releaseYear: 2020, steamAppId: 1145360,
    palette: ['#b91c1c', '#f59e0b'],
    summary: 'Isometric action roguelite in which Zagreus repeatedly fights his way out of the Underworld, with story that advances every time he dies.',
    critics: [oc('Hades', 93), mc('hades', 93), ign('hades', 9, 'PC'), gs('Hades', 9), pcg('Hades', 93)],
    community: {
      redditMood: 'Beloved', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit treats Hades as the go-to recommendation for people who think they dislike roguelites. Threads consistently praise how death drives the story forward, the voice acting and the snappy feel of each weapon aspect. Common critiques are that the late Heat grind feels repetitive once the story ends, and that the final boss gets easy once meta upgrades stack up. Build discussion centres on Daedalus Hammer combos and which boons pair well.',
      steam: 'Steam reviews are overwhelmingly positive over a long period. Reviewers highlight tight controls, generous accessibility (God Mode) and how much there is to do for the price. The few negative reviews mostly come from players tired of repetitive runs, or who wanted more biome variety after 40+ hours.',
    },
    gameplay: {
      elevatorPitch: 'Diablo-style dash combat meets a visual novel that remembers every death.',
      playsLike: 'Fast, readable top-down action with a dash-attack rhythm much like Bastion or Transistor. Run structure is built around picking boons, similar to Dead Cells or Rogue Legacy: each chamber offers one reward, and you assemble a build from god-themed powers. Between runs, the House of Hades is a social hub where relationships and story move forward, much like Persona or Fire Emblem: Three Houses.',
      loops: [
        { loop: 'Run → Die → Return home', description: 'Every escape attempt ends back at the House, where new dialogue, quests and upgrades wait.', comparables: [{ title: 'Rogue Legacy 2', why: 'Death feeds a persistent castle upgrade tree' }, { title: 'Dead Cells', why: 'Permanent unlocks between fast action runs' }] },
        { loop: 'Boon drafting', description: 'Pick one of three god-themed boons per reward room and chase synergies (Duo boons, Legendaries).', comparables: [{ title: 'Slay the Spire', why: 'Draft from three choices to build toward synergies' }, { title: 'Hades II', why: 'Same boon system, more layers' }, { title: 'Vampire Survivors', why: 'Build evolution through combining picks' }] },
        { loop: 'Relationship / gift economy', description: 'Nectar and Ambrosia unlock Keepsakes, Companions and story beats with NPCs.', comparables: [{ title: 'Stardew Valley', why: 'Gift-driven heart levels unlock scenes' }, { title: 'Persona 5', why: 'Bonds produce gameplay perks' }] },
        { loop: 'Heat / Pact difficulty ladder', description: 'Self-imposed modifiers raise difficulty for unique rewards; this is the endgame.', comparables: [{ title: 'Slay the Spire', why: 'Ascension levels' }, { title: 'Risk of Rain 2', why: 'Artifacts and Eclipse ladder' }] },
      ],
    },
    classification: {
      genres: ['Roguelite', 'Action', 'Isometric'],
      tags: ['roguelite', 'hack-and-slash', 'mythology', 'story-rich', 'build-variety', 'short-sessions', 'great-on-deck'],
      descriptors: { feel: ['snappy', 'stylish', 'warm'], mechanics: ['dashing', 'drafting', 'synergies'], framing: ['mythic', 'familial', 'witty'] },
    },
    world: { opennessScore: 15, structure: 'run-based', isOpenWorld: false, archetype: 'none', summary: 'Linear chamber-by-chamber descent through four fixed biomes. Branching comes from choosing which door to take, not from exploring.', freedomNotes: 'The freedom is in builds and door/reward choice. Spatial exploration is almost nil.' },
    sideActivities: { presence: 'moderate', variety: 55, summary: 'Fishing, gifting, Codex lore and House renovations surround the main runs. Most give story or cosmetic rewards; a few feed the run economy.', activities: [{ name: 'Fishing', rewards: ['currency', 'narrative'], note: 'Fish trade for resources and unlock dialogue' }, { name: 'Gifting NPCs', rewards: ['mechanical', 'narrative'], note: 'Unlocks Keepsakes and Companions' }, { name: 'House Contractor', rewards: ['cosmetic', 'mechanical'], note: 'Mostly cosmetic; some items add run options' }, { name: 'Codex', rewards: ['narrative'] }] },
    progression: { kind: 'roguelite', powerCreep: 'moderate', persistentUnlocks: ['Mirror of Night talents', 'Weapon Aspects', 'Keepsakes & Companions', 'Pact of Punishment', 'Well/Shop upgrades'], summary: 'Darkness buys permanent stat talents (Mirror). Titan Blood unlocks weapon Aspects, which change how a weapon plays. The power curve flattens after about 30 hours, and difficulty from then on comes from Heat you choose to add.' },
    playtime: { mainHours: 22, completionistHours: 95, longTailHours: 200, longevity: 'replayable', note: 'The credits roll after the first clear (~10 escapes in), but the "true" ending needs 10 clears. Heat chasing extends it further.' },
    steamDeck: deck({ tier: 'S', valveBadge: 'Verified', metrics: { framePacing: 97, visualClarity: 90, batteryThermals: 82, controls: 98, lowTinker: 98 }, targetFps: '60 locked (or 40 Hz to save battery)', batteryHours: '4–6 h', pros: ['Locked 60 fps with headroom', 'Hand-painted art reads well at 800p', 'Cloud saves sync with PC'], cons: ['Particle-heavy Heat 20+ fights can briefly dip', 'Small codex text'], workarounds: ['Optional: cap at 40 fps / 40 Hz for about 6 h battery'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'Default Proton works; no launch options needed.' } }),
    media: media('hades', 1145360, 'Hades'),
  },
  {
    id: 'elden-ring', title: 'Elden Ring', developer: 'FromSoftware', publisher: 'Bandai Namco', releaseYear: 2022, steamAppId: 1245620,
    palette: ['#a16207', '#1e293b'],
    summary: 'Open-world soulslike set in the Lands Between, combining punishing combat with exploration where landmarks guide you instead of map markers.',
    critics: [oc('Elden Ring', 95), mc('elden-ring', 94), ign('elden-ring', 10), gs('Elden Ring', 10), pcg('Elden Ring', 94), guardian('Elden Ring', 5)],
    community: {
      redditMood: 'Reverent', steamMood: 'Very positive',
      reddit: 'Reddit discussion is dominated by discovery stories, build theory-crafting and boss frustration that turns into triumph. People credit the open world with making the genre accessible, because you can always leave and come back stronger. Recurring complaints: reused bosses in catacombs, the difficulty spike in the late game (especially Malenia), and the PC launch stutter. The Shadow of the Erdtree DLC is widely seen as a high point, though its scaling divided players.',
      steam: 'Steam reviews are very positive, praising the world design and sheer size. Most negative reviews focus on the PC port rather than the game: shader-compilation stutter, a 60 fps cap with no ultrawide support, and anti-cheat that complicates mods. Many reviews note performance has improved through patches but never became perfect.',
    },
    gameplay: {
      elevatorPitch: 'Dark Souls combat in Breath of the Wild-style open-ended exploration.',
      playsLike: 'Deliberate, stamina-based melee where you read enemy telegraphs, with the same DNA as Dark Souls and Sekiro. On top of that sits a huge open world you travel on horseback, explored by sightline and curiosity the way Breath of the Wild is, not by a quest log. Legacy dungeons such as Stormveil are dense, hand-crafted Souls levels. Builds are extremely broad, from sorcery to bleed to colossal weapons.',
      loops: [
        { loop: 'Explore → Discover → Overcome', description: 'Spot a landmark, ride there, find a dungeon or boss, and come back stronger if it beats you.', comparables: [{ title: 'Zelda: Breath of the Wild', why: 'Exploration led by landmarks and curiosity' }, { title: 'Dragon’s Dogma 2', why: 'Dangerous open world with emergent encounters' }] },
        { loop: 'Die → Recover runes → Level', description: 'Runes are lost on death and must be recovered; spending them at Sites of Grace raises stats.', comparables: [{ title: 'Dark Souls III', why: 'The same soul-recovery loop' }, { title: 'Lies of P', why: 'Soulslike currency-on-death' }, { title: 'Hollow Knight', why: 'Geo shade recovery' }] },
        { loop: 'Build-crafting', description: 'Stat allocation, weapon scaling, Ashes of War, talismans and spirit summons combine into very varied builds.', comparables: [{ title: 'Dark Souls III', why: 'Stat-scaling weapon builds' }, { title: 'Path of Exile', why: 'A huge build space reached by stacking modifiers' }] },
        { loop: 'Legacy dungeon mastery', description: 'Dense, interconnected castles full of shortcuts that loop back on themselves.', comparables: [{ title: 'Dark Souls', why: 'Interconnected level design' }, { title: 'Resident Evil 2', why: 'Shortcut-unlocking mansion design' }] },
      ],
    },
    classification: {
      genres: ['Action RPG', 'Soulslike', 'Open World'],
      tags: ['soulslike', 'open-world', 'difficult', 'build-variety', 'dark-fantasy', 'exploration', 'boss-rush'],
      descriptors: { feel: ['punishing', 'awe', 'lonely'], mechanics: ['stamina', 'parry', 'scaling'], framing: ['mythic', 'cryptic', 'decayed'] },
    },
    world: { opennessScore: 90, structure: 'open-world', isOpenWorld: true, archetype: 'sandbox', summary: 'Huge, mostly gated-by-difficulty open world with six large regions and hidden underground areas. There are no map icons for objectives: discovery is fully player-driven.', freedomNotes: 'Almost any order is possible after Limgrave. A few story gates exist (two Great Runes for Leyndell). Quests are cryptic and easy to miss.' },
    sideActivities: { presence: 'heavy', variety: 60, summary: 'Catacombs, caves, mini-dungeons, field bosses and NPC questlines are everywhere. Nearly all of them pay out mechanically: weapons, spells, Ashes, upgrade materials.', activities: [{ name: 'Catacombs & caves', rewards: ['stat-gear'], note: 'Spirit Ashes, upgrade materials' }, { name: 'Field bosses', rewards: ['stat-gear', 'currency'] }, { name: 'NPC questlines', rewards: ['narrative', 'stat-gear'], note: 'Cryptic and easy to break' }, { name: 'Crafting / gathering', rewards: ['mechanical'] }] },
    progression: { kind: 'standard', models: ['leveling', 'build-crafting', 'gear-scaling'], summary: 'Runes raise eight stats one level at a time. Weapons scale off stats and upgrade via Smithing Stones. Power also comes from finding gear and Golden Seeds and Sacred Tears.', respec: 'Limited respecs via Larval Tears at Rennala' },
    playtime: { mainHours: 58, completionistHours: 135, longTailHours: 300, longevity: 'replayable', note: 'NG+, PvP and challenge runs keep many players going well past completion. Shadow of the Erdtree adds 40+ hours.' },
    steamDeck: deck({ tier: 'B', valveBadge: 'Verified', overridesValve: true, overrideReason: 'The Verified badge doesn’t warn about 30 fps targets and frame drops in late areas (Caelid, Leyndell, Erdtree DLC) on the LCD model.', metrics: { framePacing: 62, visualClarity: 68, batteryThermals: 48, controls: 92, lowTinker: 70 }, targetFps: '30 locked (40 in early areas with tweaks)', batteryHours: '1.5–2.5 h', pros: ['Controller-native combat', 'Mostly stable at 30 fps with the Medium preset', 'Feels portable thanks to Sites of Grace'], cons: ['Drops into the 20s in dense late areas', 'Fan runs loud; battery drains fast', 'Small item descriptions'], workarounds: ['Set an in-game 30 fps frame limit via a 30 Hz refresh rate for even frame pacing', 'Disable online play if Easy Anti-Cheat causes launch issues', 'Allow the shader pre-cache to download before first launch'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'Proton Experimental sometimes fixes regressions after patches.' } }),
    media: media('elden-ring', 1245620, 'Elden Ring'),
  },
  {
    id: 'hollow-knight', title: 'Hollow Knight', developer: 'Team Cherry', publisher: 'Team Cherry', releaseYear: 2017, steamAppId: 367520,
    palette: ['#1e3a8a', '#e2e8f0'],
    summary: 'Hand-drawn metroidvania set in the ruined insect kingdom of Hallownest, known for precise combat and enormous depth.',
    critics: [oc('Hollow Knight', 87), mc('hollow-knight', 87), ign('hollow-knight', 9.4, 'PC')],
    community: {
      redditMood: 'Cult classic', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit regards Hollow Knight as a genre benchmark and the default answer to "best metroidvania for the price". Threads celebrate the atmosphere, the music and the satisfaction of the Path of Pain and Pantheon challenges. The main frustrations are getting lost early before buying Cornifer’s maps, long corpse runs back to bosses, and a punishing difficulty curve in the optional end content. The long wait for Silksong was a running meme for years.',
      steam: 'Steam reviews are overwhelmingly positive. Players praise the price-to-content ratio, tight controls and art direction. Negative reviews usually cite backtracking, the map having to be bought before you can see it, and long walks back to bosses.',
    },
    gameplay: {
      elevatorPitch: 'Super Metroid’s interconnected exploration with Dark Souls-style corpse runs.',
      playsLike: 'Tight 2D platforming and nail combat in a huge interconnected map, closest to Super Metroid and Ori. Dying leaves a Shade holding your Geo, as in Dark Souls. Charms act as a build system where you trade notch slots for perks, similar to the gem systems in action RPGs.',
      loops: [
        { loop: 'Explore → gate → ability → backtrack', description: 'New movement abilities open previously blocked paths across an interconnected map.', comparables: [{ title: 'Super Metroid', why: 'The defining ability-gated map' }, { title: 'Ori and the Will of the Wisps', why: 'Ability-gated platforming exploration' }, { title: 'Blasphemous', why: 'Grim metroidvania exploration' }] },
        { loop: 'Corpse run (Shade)', description: 'Die and your Geo stays with your Shade; you have to beat it to get the Geo back.', comparables: [{ title: 'Dark Souls', why: 'Bloodstain recovery' }, { title: 'Elden Ring', why: 'Rune recovery' }] },
        { loop: 'Charm build tuning', description: 'Equip charms within a notch budget, trading defence, offence and utility.', comparables: [{ title: 'Ender Lilies', why: 'Relic slot budgeting' }, { title: 'Hades', why: 'Keepsakes change how a run plays' }] },
      ],
    },
    classification: {
      genres: ['Metroidvania', 'Action Platformer'],
      tags: ['metroidvania', 'difficult', 'hand-drawn', 'atmospheric', 'exploration', 'great-soundtrack', 'great-on-deck'],
      descriptors: { feel: ['melancholy', 'precise', 'eerie'], mechanics: ['pogo', 'charms', 'backtracking'], framing: ['fallen-kingdom', 'cryptic', 'insectoid'] },
    },
    world: { opennessScore: 65, structure: 'metroidvania', isOpenWorld: false, archetype: 'none', summary: 'One large interconnected map that opens up surprisingly early. Many areas can be reached in different orders once you have the Mothwing Cloak.', freedomNotes: 'There is plenty of sequence breaking and few signposts. Players who like guidance can feel lost.' },
    sideActivities: { presence: 'moderate', variety: 50, summary: 'Grubs, Wanderer’s Journals, the Colosseum, the Dream Nail and the Pantheons. Rewards are a mix of mechanical upgrades (mask and vessel shards, charms) and lore.', activities: [{ name: 'Grub rescues', rewards: ['mechanical', 'currency'], note: 'Unlocks charms and Geo' }, { name: 'Colosseum of Fools', rewards: ['currency', 'mechanical'] }, { name: 'Godhome Pantheons', rewards: ['narrative'], note: 'Unlocks an ending; extreme difficulty' }, { name: 'Mask / vessel shards', rewards: ['stat-gear'] }] },
    progression: { kind: 'standard', models: ['ability-gating', 'build-crafting'], summary: 'No XP. Power comes from new abilities, nail upgrades, mask/soul vessel shards and a growing charm collection.', respec: 'Charms can be swapped at any bench' },
    playtime: { mainHours: 27, completionistHours: 62, longTailHours: 100, longevity: 'play-once', note: 'Most players finish once. Speedrunners and Steel Soul runners replay.' },
    steamDeck: deck({ tier: 'S', valveBadge: 'Verified', metrics: { framePacing: 96, visualClarity: 92, batteryThermals: 92, controls: 98, lowTinker: 98 }, targetFps: '60 locked', batteryHours: '6–8 h', pros: ['Native Linux build', 'Very low power draw', 'Art scales beautifully to 800p'], cons: ['The 16:10 screen shows black bars (16:9 game)'], proton: { recommended: 'Native Linux build (Proton not required)', asOf: '2026-12' } }),
    media: media('hollow-knight', 367520, 'Hollow Knight'),
  },
  {
    id: 'stardew-valley', title: 'Stardew Valley', developer: 'ConcernedApe', publisher: 'ConcernedApe', releaseYear: 2016, steamAppId: 413150,
    palette: ['#15803d', '#fbbf24'],
    summary: 'Farming and life sim in which you restore a family farm, build friendships in Pelican Town and go down into the mines, alone or in co-op.',
    critics: [oc('Stardew Valley', 89), mc('stardew-valley', 89), gs('Stardew Valley', 9), pcg('Stardew Valley', 90)],
    community: {
      redditMood: 'Wholesome devotion', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit’s Stardew community is one of the friendliest anywhere: farm layout showcases, min-max guides and heartfelt stories about the game helping people through hard times. The free 1.6 update and ConcernedApe’s generosity come up constantly. Debates cover the best money crops, Joja vs. Community Center, and how much of the wiki to read. Criticism is gentle and mostly about late-game repetition and inventory management.',
      steam: 'Steam reviews are overwhelmingly positive and among the highest on the platform. Players call it relaxing and endlessly replayable, and praise the free updates and co-op. Negative reviews are rare and usually describe the time pressure of the day cycle or the early-game grind.',
    },
    gameplay: {
      elevatorPitch: 'Harvest Moon farming with Animal Crossing social life and a light combat dungeon.',
      playsLike: 'Daily routine sim built on the classic Harvest Moon / Story of Seasons loop: plant, water, harvest, sell. Energy and the clock limit each day. Villager friendships and festivals work like Animal Crossing, and the Mines and Skull Cavern offer simple action-RPG dives for ore. Bundles give a checklist-driven long-term goal.',
      loops: [
        { loop: 'Daily farm cycle', description: 'Water, harvest, process into artisan goods, sell, reinvest in a plan for next season.', comparables: [{ title: 'Story of Seasons', why: 'The original farm-day loop' }, { title: 'Coral Island', why: 'Modern Stardew-like with the same cadence' }] },
        { loop: 'Friendship hearts', description: 'Gifts and conversations raise heart levels that unlock cutscenes, recipes and marriage.', comparables: [{ title: 'Animal Crossing: New Horizons', why: 'Villager rapport' }, { title: 'Hades', why: 'Gift-driven relationship progression' }] },
        { loop: 'Mine diving', description: 'Descend floors for ore, gems and monster loot to fuel tool upgrades.', comparables: [{ title: 'Terraria', why: 'Digging for better ore tiers' }, { title: 'Rune Factory 4', why: 'Farming plus dungeon combat' }] },
        { loop: 'Collection / bundles', description: 'Community Center bundles and museum donations act as long-term checklists.', comparables: [{ title: 'Animal Crossing', why: 'Museum collection' }, { title: 'Slime Rancher', why: 'Collection-driven expansion' }] },
      ],
    },
    classification: {
      genres: ['Farming Sim', 'Life Sim', 'RPG'],
      tags: ['farming', 'cozy', 'co-op', 'pixel-art', 'relaxing', 'moddable', 'great-on-deck'],
      descriptors: { feel: ['cozy', 'nostalgic', 'gentle'], mechanics: ['farming', 'crafting', 'gifting'], framing: ['pastoral', 'communal', 'seasonal'] },
    },
    world: { opennessScore: 70, structure: 'hub-based', isOpenWorld: false, archetype: 'hub-based', summary: 'A compact, fully walkable valley around the farm and town. Areas unlock through bundles and story, not combat difficulty.', freedomNotes: 'You set your own goals and schedule. The calendar and energy are the only real limits.' },
    sideActivities: { presence: 'heavy', variety: 85, summary: 'Fishing, foraging, festivals, the museum, Qi challenges, Ginger Island, the casino and more. Rewards range from profession perks to purely cosmetic hats.', activities: [{ name: 'Fishing', rewards: ['currency', 'stat-gear'], note: 'Skill levels unlock gear and recipes' }, { name: 'Festivals', rewards: ['cosmetic', 'narrative'] }, { name: 'Museum donations', rewards: ['mechanical', 'cosmetic'] }, { name: 'Qi quests / Ginger Island', rewards: ['mechanical', 'currency'] }] },
    progression: { kind: 'standard', models: ['leveling', 'gear-scaling'], summary: 'Five skills (Farming, Mining, Foraging, Fishing, Combat) level up through use and offer profession choices at levels 5 and 10. Tools upgrade through ore tiers.', respec: 'Professions can be changed at the Statue of Uncertainty' },
    playtime: { mainHours: 53, completionistHours: 170, longTailHours: 600, longevity: 'forever', note: 'There is no real end. New farms, co-op and a huge mod scene (SMAPI) keep people playing for years.' },
    steamDeck: deck({ tier: 'S', valveBadge: 'Verified', metrics: { framePacing: 95, visualClarity: 84, batteryThermals: 94, controls: 86, lowTinker: 96 }, targetFps: '60 locked', batteryHours: '7–9 h', pros: ['Native Linux, tiny power draw', 'Ideal "couch session" game', 'SMAPI mods work in desktop mode'], cons: ['Inventory and chest management is fiddly on a controller', 'UI scale defaults are small; raise zoom to 110%+'], workarounds: ['Raise UI scale in Options', 'Install SMAPI from Desktop Mode for mods'], proton: { recommended: 'Native Linux build (Proton not required)', asOf: '2026-12' } }),
    media: media('stardew-valley', 413150, 'Stardew Valley'),
  },
  {
    id: 'witcher-3', title: 'The Witcher 3: Wild Hunt', developer: 'CD PROJEKT RED', publisher: 'CD PROJEKT', releaseYear: 2015, steamAppId: 292030,
    palette: ['#7f1d1d', '#a3a3a3'],
    summary: 'Story-driven open-world RPG following monster hunter Geralt of Rivia as he searches for his adopted daughter Ciri.',
    critics: [oc('The Witcher 3', 93), mc('the-witcher-3-wild-hunt', 93), ign('the-witcher-3-wild-hunt', 9.3), gs('The Witcher 3', 10), pcg('The Witcher 3', 92)],
    community: {
      redditMood: 'Gold standard', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit holds up Witcher 3’s side quests as the yardstick every open-world RPG is measured against. The Bloody Baron questline and Blood and Wine come up endlessly. Combat is the most criticised part: floaty early on, and much better on Death March with alchemy builds. Debates cover playing the books first, choosing between the next-gen and classic versions, and the Gwent addiction.',
      steam: 'Steam reviews are overwhelmingly positive, praising writing, quest design and value with the expansions. Criticism focuses on clunky movement and inventory, and on performance issues in the 2022 next-gen update, which many recommend running in DX11 mode on weaker hardware.',
    },
    gameplay: {
      elevatorPitch: 'A dark-fantasy detective drama inside a Skyrim-sized world.',
      playsLike: 'Third-person action RPG built from roll-and-strike combat with Signs (magic), oils and potions, closer to an action game than to Skyrim’s first-person flailing. Most of the time goes into quests that play like small detective stories: follow clues with Witcher Senses, make morally grey choices, live with the consequences. The open world uses the map-icon style later seen in Assassin’s Creed Origins and Ghost of Tsushima.',
      loops: [
        { loop: 'Contract investigation', description: 'Take a contract, investigate clues, research the monster in the bestiary, prepare oils and bombs, fight.', comparables: [{ title: 'Monster Hunter: World', why: 'Track → prepare → hunt' }, { title: 'Batman: Arkham', why: 'Detective-vision clue tracing' }] },
        { loop: 'Choice & consequence questing', description: 'Branching quests with delayed consequences and no clear "good" choice.', comparables: [{ title: 'Baldur’s Gate 3', why: 'Reactive, branching quests' }, { title: 'Mass Effect 2', why: 'Choices that carry forward' }, { title: 'Cyberpunk 2077', why: 'Same studio, same quest philosophy' }] },
        { loop: 'Icon clearing', description: 'Question marks on the map reveal bandit camps, treasure and monster nests.', comparables: [{ title: 'Assassin’s Creed Odyssey', why: 'Checklist-style open world' }, { title: 'Ghost of Tsushima', why: 'Map activity clearing' }] },
        { loop: 'Gwent', description: 'An in-world card game with its own collection chase and tournaments.', comparables: [{ title: 'Final Fantasy VIII (Triple Triad)', why: 'Collectible in-game card game' }, { title: 'Inscryption', why: 'Card battles as a core loop' }] },
      ],
    },
    classification: {
      genres: ['Action RPG', 'Open World'],
      tags: ['open-world', 'story-rich', 'choices-matter', 'dark-fantasy', 'mature', 'card-game', 'expansions'],
      descriptors: { feel: ['gritty', 'melancholy', 'grand'], mechanics: ['alchemy', 'signs', 'investigation'], framing: ['folkloric', 'morally-grey', 'paternal'] },
    },
    world: { opennessScore: 80, structure: 'open-world', isOpenWorld: true, archetype: 'checklist', summary: 'Several large open regions (Velen, Novigrad, Skellige, Toussaint) full of points of interest, with recommended-level gating on quests.', freedomNotes: 'Free roaming, but level-scaled quests nudge you through the regions in roughly the intended order.' },
    sideActivities: { presence: 'heavy', variety: 75, summary: 'Hand-written side quests and contracts are the highlight. Map question marks feel more generic. Rewards are a mix of gear, ability points (Places of Power) and story.', activities: [{ name: 'Side quests', rewards: ['narrative', 'stat-gear'], note: 'Often better written than the main quest' }, { name: 'Witcher contracts', rewards: ['currency', 'narrative'] }, { name: 'Gwent', rewards: ['cosmetic', 'currency'] }, { name: 'Places of Power', rewards: ['mechanical'], note: '+1 ability point each' }, { name: 'Witcher gear sets', rewards: ['stat-gear'] }] },
    progression: { kind: 'standard', models: ['leveling', 'skill-tree', 'gear-scaling', 'build-crafting'], summary: 'XP levels grant ability points across Combat, Signs and Alchemy trees. Ability slots linked to mutagens define a build. Gear has level requirements.', respec: 'Potion of Clearance (sold in White Orchard)' },
    playtime: { mainHours: 52, completionistHours: 175, longTailHours: 250, longevity: 'play-once', note: 'Most finish once, with the expansions. NG+ and choice-driven replays are niche but rewarding.' },
    steamDeck: deck({ tier: 'B', valveBadge: 'Verified', overridesValve: true, overrideReason: 'The next-gen DX12 renderer struggles on the LCD Deck; the Verified rating assumes you accept 30 fps with dips. DX11 mode is noticeably better.', metrics: { framePacing: 66, visualClarity: 70, batteryThermals: 55, controls: 90, lowTinker: 60 }, targetFps: '30–40 (DX11, Steam Deck preset)', batteryHours: '2–3 h', pros: ['Built-in Steam Deck preset', 'Controller-first UI after the next-gen update', 'Cross-progression cloud saves'], cons: ['Novigrad city drops below 30 in DX12', 'Small subtitle text at default', 'Inventory is dense'], workarounds: ['Choose DirectX 11 in the launcher for better frame pacing', 'Disable the REDlauncher with launch option --launcher-skip', 'Turn on large subtitles'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'Some users report fewer DX12 stutters on Proton Experimental.' } }),
    media: media('witcher-3', 292030, 'The Witcher 3'),
  },
  {
    id: 'slay-the-spire', title: 'Slay the Spire', developer: 'Mega Crit', publisher: 'Humble Games', releaseYear: 2019, steamAppId: 646570,
    palette: ['#4c1d95', '#f97316'],
    summary: 'The deckbuilding roguelike that defined a genre. You climb a branching spire, drafting cards and relics into a synergistic deck.',
    critics: [oc('Slay the Spire', 89), mc('slay-the-spire', 89), ign('slay-the-spire', 9), pcg('Slay the Spire', 89)],
    community: {
      redditMood: 'Strategic obsession', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit is full of "is this a good pick?" deck-review threads, Ascension 20 victory posts and debates about which cards are underrated. Players praise the transparency: enemy intents are shown, so losses feel like your own mistakes. The Watcher’s balance is the most-discussed issue. Slay the Spire 2’s early access dominates newer threads, but the original remains a reference point.',
      steam: 'Steam reviews are overwhelmingly positive and often mention hundreds of hours played. Reviewers praise depth, run variety and fairness. Rare negatives mention the plain art style or RNG-heavy losses at high Ascensions.',
    },
    gameplay: {
      elevatorPitch: 'Magic: The Gathering drafting meets FTL’s branching run map.',
      playsLike: 'Turn-based card combat in which you see what enemies plan to do next turn and spend energy to block or attack. Between fights you choose a path on a branching map, as in FTL. Every reward is a draft pick, so deck thinning and relic synergies matter more than raw card power, much like a Limited draft in Magic.',
      loops: [
        { loop: 'Draft → fight → refine deck', description: 'Each combat offers a choice of three cards (or skip). Removing weak cards is often stronger than adding new ones.', comparables: [{ title: 'Monster Train', why: 'Deckbuilding roguelike with multi-floor defence' }, { title: 'Balatro', why: 'Engine-building through drafted modifiers' }, { title: 'Dominion', why: 'Deck-thinning tabletop roots' }] },
        { loop: 'Route planning', description: 'Pick a path through elites, campfires, shops and events based on your deck’s strength.', comparables: [{ title: 'FTL', why: 'Branching sector map with risk/reward' }, { title: 'Inscryption', why: 'Node-map run structure' }] },
        { loop: 'Ascension ladder', description: '20 stacking difficulty modifiers per character.', comparables: [{ title: 'Hades', why: 'Heat / Pact system' }, { title: 'Balatro', why: 'Stake difficulty levels' }] },
      ],
    },
    classification: {
      genres: ['Roguelike', 'Deckbuilder', 'Strategy'],
      tags: ['roguelike', 'deckbuilder', 'turn-based', 'strategy', 'short-sessions', 'moddable', 'great-on-deck'],
      descriptors: { feel: ['tense', 'cerebral', 'satisfying'], mechanics: ['drafting', 'synergies', 'intents'], framing: ['abstract', 'arcane', 'ascending'] },
    },
    world: { opennessScore: 20, structure: 'run-based', isOpenWorld: false, archetype: 'none', summary: 'Three or four acts, each a procedurally generated node map that only branches forward.', freedomNotes: 'Choice is strategic (route and picks), not spatial.' },
    sideActivities: { presence: 'light', variety: 30, summary: 'Daily Climb with modifiers and a Custom mode. Unlocks are mostly cards and relics for each character.', activities: [{ name: 'Daily Climb', rewards: ['none'], note: 'Leaderboard only' }, { name: 'Custom runs', rewards: ['none'] }, { name: 'Events (? rooms)', rewards: ['mechanical'], note: 'Within the run' }] },
    progression: { kind: 'roguelike', powerCreep: 'none', persistentUnlocks: ['New cards and relics added to the pool', 'Characters 2–4', 'Ascension levels', 'Act 4 (keys)'], summary: 'A true roguelike: no permanent power carries over. Unlocks widen the card and relic pool, and Ascension adds difficulty. You only get better through skill.' },
    playtime: { mainHours: 16, completionistHours: 80, longTailHours: 1000, longevity: 'forever', note: 'Beating the Heart with all characters takes about 40 h; A20 mastery and mods (Downfall, Packmaster) are practically endless.' },
    steamDeck: deck({ tier: 'A', valveBadge: 'Verified', metrics: { framePacing: 96, visualClarity: 74, batteryThermals: 95, controls: 85, lowTinker: 95 }, targetFps: '60 (can cap to 30 with no downside)', batteryHours: '7–10 h', pros: ['Native Linux build', 'Turn-based, so perfect for short sessions', 'Touchscreen works well for targeting'], cons: ['Card text is small on the 7" LCD', 'Controller targeting is a little slow at first'], workarounds: ['Enable "Big Text" in settings', 'Cap at 30 fps to roughly double battery life'], proton: { recommended: 'Native Linux build; use Proton 10.0 if mods misbehave', asOf: '2026-12' } }),
    media: media('slay-the-spire', 646570, 'Slay the Spire'),
  },
  {
    id: 'balatro', title: 'Balatro', developer: 'LocalThunk', publisher: 'Playstack', releaseYear: 2024, steamAppId: 2379780,
    palette: ['#dc2626', '#2563eb'],
    summary: 'Poker-themed roguelike deckbuilder about breaking scoring with Joker cards that multiply each other.',
    critics: [oc('Balatro', 90), mc('balatro', 90), ign('balatro', 9), pcg('Balatro', 91)],
    community: {
      redditMood: '"One more run"', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit loves Balatro for its "number go up" dopamine and its compulsive one-more-run pull. Screenshots of absurd scores (naneinf) and seed-sharing are common. The most-discussed topics are Gold Stake difficulty, which Jokers are traps, and how luck-dependent high stakes feel. The developer’s friendly communication and free content updates are often praised.',
      steam: 'Steam reviews are overwhelmingly positive and often joke about losing sleep. Reviewers praise how easy it is to learn compared with Slay the Spire, and its depth. Negative reviews cite RNG frustration at high stakes and, early on, a PEGI rating controversy about gambling imagery that has since been resolved.',
    },
    gameplay: {
      elevatorPitch: 'Slay the Spire’s deckbuilding wearing poker hands, tuned for exponential scores.',
      playsLike: 'Play poker hands to reach a score target each blind. The real game is the shop, where Jokers add flat chips, additive multiplier or multiplicative ×Mult, much like engine-building in Slay the Spire relics or Luck be a Landlord. Planet cards level up hand types, and Tarot and Spectral cards change the deck itself.',
      loops: [
        { loop: 'Blind → shop → engine', description: 'Beat Small, Big and Boss blinds, then spend money on Jokers, packs and vouchers to scale your score.', comparables: [{ title: 'Luck be a Landlord', why: 'Slot-machine engine building toward rent targets' }, { title: 'Slay the Spire', why: 'Synergy drafting in a roguelike' }] },
        { loop: 'Multiplier stacking', description: 'Chips × Mult with ordering-sensitive ×Mult Jokers; positioning matters.', comparables: [{ title: 'Vampire Survivors', why: 'Exponential power fantasy' }, { title: 'Peglin', why: 'Damage multipliers from relics' }] },
        { loop: 'Deck sculpting', description: 'Remove, enhance, copy and seal cards to tailor the 52-card deck to one hand type.', comparables: [{ title: 'Slay the Spire', why: 'Deck thinning' }, { title: 'Monster Train', why: 'Card upgrades and duplication' }] },
      ],
    },
    classification: {
      genres: ['Roguelike', 'Deckbuilder', 'Card Game'],
      tags: ['roguelike', 'deckbuilder', 'poker', 'short-sessions', 'addictive', 'pixel-art', 'great-on-deck'],
      descriptors: { feel: ['hypnotic', 'groovy', 'explosive'], mechanics: ['multipliers', 'synergies', 'economy'], framing: ['casino', 'retro', 'abstract'] },
    },
    world: { opennessScore: 5, structure: 'run-based', isOpenWorld: false, archetype: 'none', summary: 'Eight antes of blinds plus endless mode; no spatial world.', freedomNotes: 'All freedom is in build choices and when to skip blinds for tags.' },
    sideActivities: { presence: 'light', variety: 35, summary: 'Challenge runs with fixed rules, collection completion and endless mode. Mostly cosmetic or bragging rights.', activities: [{ name: 'Challenges', rewards: ['none'], note: '20 rule-bending runs' }, { name: 'Collection (Jokers, decks)', rewards: ['cosmetic'] }, { name: 'Endless mode', rewards: ['none'] }] },
    progression: { kind: 'roguelike', powerCreep: 'none', persistentUnlocks: ['Jokers added to the pool via achievements', 'New decks', 'Stakes (difficulty)', 'Vouchers'], summary: 'No permanent stat growth. Unlocks expand the pool and add decks with different rules. Stakes raise the challenge, Gold Stake per deck being the mastery goal.' },
    playtime: { mainHours: 12, completionistHours: 120, longTailHours: 500, longevity: 'forever', note: 'The first win comes in 5–15 h. All Gold Stakes is a long grind, and many keep it as a daily "one run" game.' },
    steamDeck: deck({ tier: 'S', valveBadge: 'Verified', metrics: { framePacing: 98, visualClarity: 88, batteryThermals: 93, controls: 90, lowTinker: 99 }, targetFps: '60 locked', batteryHours: '6–9 h', pros: ['Instant suspend/resume', 'Clean controller UI', 'Very low power draw'], cons: ['CRT shader can blur small text; reduce it in settings'], workarounds: ['Lower the CRT effect for crisper text on the LCD'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'Any recent Proton works.' } }),
    media: media('balatro', 2379780, 'Balatro'),
  },
  {
    id: 'cyberpunk-2077', title: 'Cyberpunk 2077', developer: 'CD PROJEKT RED', publisher: 'CD PROJEKT', releaseYear: 2020, steamAppId: 1091500,
    palette: ['#facc15', '#0e7490'],
    summary: 'First-person open-world RPG set in Night City, rebuilt by the 2.0 update and the Phantom Liberty expansion into a far stronger game than at launch.',
    critics: [oc('Cyberpunk 2077', 76), mc('cyberpunk-2077', 86), ign('cyberpunk-2077', 9, 'PC'), gs('Cyberpunk 2077', 7), pcg('Cyberpunk 2077', 78)],
    community: {
      redditMood: 'Redemption arc', steamMood: 'Very positive (recent) · mixed launch history',
      reddit: 'Reddit sentiment has swung from launch-era anger (bugs, last-gen consoles, missing features) to broad respect after Update 2.0 and Phantom Liberty. Threads praise Night City’s density, the main cast (Johnny, Panam, Judy) and the reworked skill and cyberware systems. Common criticisms: a short main story, a shallow police and open-world simulation compared with the pre-launch promises, and some story choices that matter less than they seem.',
      steam: 'Recent Steam reviews are very positive, while the all-time rating is pulled down by the launch period. Recent reviewers often say it is now "the game it was meant to be", praising visuals (especially path tracing) and build variety. Negative reviews mention linear story choices, crowd AI, and heavy hardware demands.',
    },
    gameplay: {
      elevatorPitch: 'Deus Ex immersive-sim builds in a Witcher-style quest structure, set in a GTA-sized neon city.',
      playsLike: 'First-person shooter and RPG hybrid. You can play as a netrunner hacking enemies (Deus Ex, Watch Dogs), a katana-wielding melee build, or a gunslinger with smart weapons. Quest design follows The Witcher 3: hand-written gigs and side jobs with branching outcomes. Night City is dense and vertical with GTA-style driving, though its systemic simulation is shallower.',
      loops: [
        { loop: 'Gigs & fixers', description: 'Fixers call with jobs; approach stealthily, by hacking or loudly; get paid and gain Street Cred.', comparables: [{ title: 'Deus Ex: Mankind Divided', why: 'Multi-path infiltration' }, { title: 'The Witcher 3', why: 'Contract-based side content' }] },
        { loop: 'Build-crafting via perks + cyberware', description: 'Attributes gate perk trees; cyberware capacity enables synergies like Sandevistan time-slowing.', comparables: [{ title: 'Deus Ex', why: 'Augmentation trees' }, { title: 'Borderlands 3', why: 'Loot-and-skill shooter builds' }] },
        { loop: 'Open-world driving & crime', description: 'Cruise the city, interrupt crimes, run vehicle combat, buy cars.', comparables: [{ title: 'Grand Theft Auto V', why: 'Urban driving open world' }, { title: 'Watch Dogs 2', why: 'Hacker-focused open city' }] },
      ],
    },
    classification: {
      genres: ['Action RPG', 'FPS', 'Open World'],
      tags: ['open-world', 'cyberpunk', 'story-rich', 'fps', 'build-variety', 'mature', 'demanding'],
      descriptors: { feel: ['neon', 'kinetic', 'bleak'], mechanics: ['hacking', 'cyberware', 'gunplay'], framing: ['dystopian', 'corporate', 'personal'] },
    },
    world: { opennessScore: 75, structure: 'open-world', isOpenWorld: true, archetype: 'checklist', summary: 'A dense, vertical city plus badlands, filled with map icons for gigs, NCPD scanners and vendors. The story is fairly linear inside an open map.', freedomNotes: 'Free movement from Act 2. Story missions are linear set pieces with branching endings.' },
    sideActivities: { presence: 'heavy', variety: 70, summary: 'Gigs, NCPD scanner hustles, car races, boxing, cyberpsycho hunts, and the vehicle contracts added in 2.0. Most pay money and gear; some side jobs (Panam, Judy, River) are story highlights.', activities: [{ name: 'Fixer gigs', rewards: ['currency', 'stat-gear'] }, { name: 'NCPD hustles', rewards: ['currency'] }, { name: 'Romance side jobs', rewards: ['narrative'] }, { name: 'Races & vehicle combat', rewards: ['cosmetic', 'currency'], note: 'Cars as rewards' }] },
    progression: { kind: 'standard', models: ['leveling', 'skill-tree', 'build-crafting', 'gear-scaling'], summary: 'Levels grant Attribute and Perk points (reworked in 2.0). Cyberware is limited by capacity. Weapons come in tiers and scale with level.', respec: 'Free perk respec anytime; one attribute respec' },
    playtime: { mainHours: 27, completionistHours: 120, longTailHours: 180, longevity: 'replayable', note: 'Replaying with different builds and lifepaths adds a lot. Phantom Liberty adds about 25 h.' },
    steamDeck: deck({ tier: 'C', valveBadge: 'Verified', overridesValve: true, overrideReason: 'Verified despite averaging around 30 fps with FSR upscaling blur on the LCD panel. Dogtown (Phantom Liberty) and crowded districts regularly drop into the 20s.', metrics: { framePacing: 52, visualClarity: 50, batteryThermals: 38, controls: 85, lowTinker: 62 }, targetFps: '30 (Steam Deck preset); 40 Hz in quiet areas', batteryHours: '1.5–2 h', pros: ['Official Steam Deck preset', 'Full controller support', 'Cloud saves with PC'], cons: ['FSR blur makes text and distant detail soft', 'Dogtown regularly below 30 fps', 'Very loud fan and short battery life'], workarounds: ['Use the Steam Deck preset, then turn crowd density down to Low', 'Lock to 30 Hz/30 fps for even frame pacing', 'Skip the launcher: add --launcher-skip'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'GE-Proton can help if FMV cutscenes fail.' } }),
    media: media('cyberpunk-2077', 1091500, 'Cyberpunk 2077'),
  },
  {
    id: 'baldurs-gate-3', title: "Baldur's Gate 3", developer: 'Larian Studios', publisher: 'Larian Studios', releaseYear: 2023, steamAppId: 1086940,
    palette: ['#7c2d12', '#c4b5fd'],
    summary: 'D&D 5e CRPG with turn-based combat, enormous reactivity and cinematic dialogue. You play an adventurer infected by a mind flayer tadpole.',
    critics: [oc("Baldur's Gate 3", 96), mc('baldurs-gate-3', 96), ign('baldurs-gate-3', 10), gs("Baldur's Gate 3", 9), pcg("Baldur's Gate 3", 97)],
    community: {
      redditMood: 'Ecstatic', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit turned BG3 into a phenomenon: companion memes (Astarion, Karlach, Shadowheart), "I didn’t know you could do that" discoveries and endless build optimisation. Players praise how much the game reacts to unusual choices and how deep the 5e combat is. The main criticism is Act 3: performance in the Lower City, some unfinished quest threads, and an ending that was reworked by later patches.',
      steam: 'Steam reviews are overwhelmingly positive, with many calling it the best RPG in years. Reviewers praise the freedom, writing and co-op. Negative reviews cite Act 3 performance and bugs, slow turn-based pacing for some, and a steep learning curve for people new to D&D.',
    },
    gameplay: {
      elevatorPitch: 'Divinity: Original Sin 2 systems with D&D rules and BioWare-level companions.',
      playsLike: 'Isometric party CRPG with turn-based tactical combat built on D&D 5e: initiative, actions and bonus actions, spell slots, advantage. The environment is part of combat (shove, elevation, surfaces), as in Divinity: Original Sin 2. Dialogue scenes are fully cinematic, and companions have rich romance and loyalty arcs like Mass Effect or Dragon Age: Origins. Almost every problem has several solutions.',
      loops: [
        { loop: 'Tactical turn-based combat', description: 'Position, use terrain and elevation, combine spells and surfaces; difficulty depends heavily on preparation.', comparables: [{ title: 'Divinity: Original Sin 2', why: 'Same studio and surface interactions' }, { title: 'XCOM 2', why: 'Positioning and hit-chance tactics' }, { title: 'Pathfinder: Wrath of the Righteous', why: 'Tabletop-rules CRPG combat' }] },
        { loop: 'Explore → talk → roll', description: 'Skill checks with visible d20 rolls branch quests; failure is often interesting.', comparables: [{ title: 'Disco Elysium', why: 'Skill checks that drive narrative' }, { title: 'Pillars of Eternity', why: 'Attribute-gated dialogue' }] },
        { loop: 'Camp & companions', description: 'Long rests trigger companion scenes, approval shifts and romance beats.', comparables: [{ title: 'Dragon Age: Origins', why: 'Camp conversations and approval' }, { title: 'Mass Effect 2', why: 'Loyalty arcs' }] },
        { loop: 'Multiclass build-crafting', description: '12 classes, 46 subclasses and multiclassing allow optimised or roleplay builds.', comparables: [{ title: 'Pathfinder: Wrath of the Righteous', why: 'Deep multiclassing' }, { title: 'Elden Ring', why: 'Huge build space' }] },
      ],
    },
    classification: {
      genres: ['CRPG', 'Turn-Based Tactics', 'RPG'],
      tags: ['crpg', 'turn-based', 'dnd', 'co-op', 'choices-matter', 'romance', 'story-rich'],
      descriptors: { feel: ['epic', 'mischievous', 'intimate'], mechanics: ['dice', 'positioning', 'reactivity'], framing: ['high-fantasy', 'cosmic-horror', 'ensemble'] },
    },
    world: { opennessScore: 60, structure: 'semi-open', isOpenWorld: false, archetype: 'hub-based', summary: 'Three large, dense, non-linear acts with exploration hubs. They are not one seamless open world, but each act is highly open in how you approach it.', freedomNotes: 'Huge freedom in how you solve problems. Movement between acts is one-way and gated by story.' },
    sideActivities: { presence: 'heavy', variety: 80, summary: 'Side quests full of choice, companion personal quests, hidden areas, and magic items in every corner. Rewards are mostly mechanical gear and narrative payoffs.', activities: [{ name: 'Companion quests', rewards: ['narrative', 'mechanical'] }, { name: 'Side quests', rewards: ['stat-gear', 'narrative'] }, { name: 'Hidden dungeons', rewards: ['stat-gear'] }, { name: 'Camp events', rewards: ['narrative'] }] },
    progression: { kind: 'standard', models: ['leveling', 'build-crafting', 'gear-scaling'], summary: 'Level cap 12, following D&D 5e: class features, feats every few levels, and multiclassing. Magic items with unique effects drive builds more than raw stat growth.', respec: 'Withers respecs for 100 gold' },
    playtime: { mainHours: 75, completionistHours: 170, longTailHours: 400, longevity: 'replayable', note: 'Origin characters, Honour Mode and different choices make second and third playthroughs common.' },
    steamDeck: deck({ tier: 'C', valveBadge: 'Verified', overridesValve: true, overrideReason: 'Acts 1–2 are fine at 30 fps, but Act 3’s Lower City drops into the low 20s on the LCD model, and tooltip text is very small.', metrics: { framePacing: 50, visualClarity: 55, batteryThermals: 42, controls: 82, lowTinker: 65 }, targetFps: '30 (Acts 1–2), 20–25 in the Act 3 city', batteryHours: '2–2.5 h', pros: ['Turn-based combat hides frame drops', 'Full controller UI mode', 'Cross-save with PC'], cons: ['Act 3 city performance is poor', 'Tooltips and roll text are tiny on 7"', 'Long load times'], workarounds: ['Use the Vulkan renderer (default) with FSR 1 Performance', 'Lower crowd density and enable "Slow HDD mode" for texture pop-in', 'Increase the font size option in Interface'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12', note: 'Native Mac only; no Linux build — Proton runs it well.' } }),
    media: media('baldurs-gate-3', 1086940, "Baldur's Gate 3"),
  },
  {
    id: 'dead-cells', title: 'Dead Cells', developer: 'Motion Twin / Evil Empire', publisher: 'Motion Twin', releaseYear: 2018, steamAppId: 588650,
    palette: ['#0f766e', '#f43f5e'],
    summary: 'Fast 2D action roguelite with metroidvania structure. You play a reanimated mass of cells fighting through a shifting island.',
    critics: [oc('Dead Cells', 89), mc('dead-cells', 89), ign('dead-cells', 9), gs('Dead Cells', 9)],
    community: {
      redditMood: 'Adrenaline fans', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit loves the combat speed and the variety of weapons, and posts plenty of 5-Boss-Cell victory clips. Threads discuss which DLC is best (Return to Castlevania is popular) and the steep difficulty jumps in Boss Cell levels. Criticism: high-BC runs feel long, and some unlocks take a lot of grinding.',
      steam: 'Steam reviews are overwhelmingly positive, praising fluid combat, generous free updates over five years, and build variety. Negative reviews usually concern the difficulty spikes at higher Boss Cells or the DLC count.',
    },
    gameplay: {
      elevatorPitch: 'Castlevania exploration rebuilt as a fast roguelite.',
      playsLike: 'Fluid 2D combat with dodge-rolls and a large arsenal, as fast as a character-action game. Each run passes through interconnected biomes with branching exits, with Castlevania’s look and Rogue Legacy’s structure. Runes give permanent traversal abilities that open new routes, the metroidvania part.',
      loops: [
        { loop: 'Run → bank cells → unlock', description: 'Collect cells during a run and spend them between biomes on permanent blueprint unlocks.', comparables: [{ title: 'Rogue Legacy 2', why: 'Spend run currency on permanent upgrades' }, { title: 'Hades', why: 'Fast action roguelite meta loop' }] },
        { loop: 'Scroll-based stat build', description: 'Scrolls raise Brutality, Tactics or Survival, which scale matching weapons.', comparables: [{ title: 'Enter the Gungeon', why: 'Run-by-run loadout synergy' }, { title: 'Risk of Rain 2', why: 'Stacking stat items' }] },
        { loop: 'Rune-gated routing', description: 'Permanent runes (vine, teleport, ram) open alternate biomes.', comparables: [{ title: 'Hollow Knight', why: 'Ability-gated exploration' }, { title: 'Castlevania: SotN', why: 'Metroidvania gating' }] },
      ],
    },
    classification: {
      genres: ['Roguelite', 'Metroidvania', 'Action Platformer'],
      tags: ['roguelite', 'metroidvania', 'fast-paced', 'pixel-art', 'difficult', 'build-variety', 'great-on-deck'],
      descriptors: { feel: ['frantic', 'fluid', 'crunchy'], mechanics: ['dodge-roll', 'scaling', 'routing'], framing: ['gothic', 'irreverent', 'cyclical'] },
    },
    world: { opennessScore: 35, structure: 'run-based', isOpenWorld: false, archetype: 'none', summary: 'Biomes are procedurally assembled from hand-made chunks and connected in a branching graph of routes.', freedomNotes: 'Route choice matters and grows as runes unlock. Movement within a biome is fairly linear.' },
    sideActivities: { presence: 'light', variety: 35, summary: 'Timed doors, cursed chests, secret areas, daily challenge, and lore rooms. Almost all of it feeds run power or blueprints.', activities: [{ name: 'Timed doors', rewards: ['stat-gear'] }, { name: 'Cursed chests', rewards: ['stat-gear'] }, { name: 'Daily challenge', rewards: ['mechanical'], note: 'Unlocks some blueprints' }, { name: 'Outfits', rewards: ['cosmetic'] }] },
    progression: { kind: 'roguelite', powerCreep: 'low', persistentUnlocks: ['Weapon/skill blueprints', 'Flask charges', 'Runes (traversal)', 'Boss Cell difficulty tiers', 'Outfits'], summary: 'Permanent unlocks mostly add variety (more weapons in the pool) and a few utility perks (flasks, gold kept). Raw power still comes from scrolls within a run. Boss Cells provide the difficulty ladder.' },
    playtime: { mainHours: 20, completionistHours: 95, longTailHours: 300, longevity: 'replayable', note: 'The first clear takes 15–30 h. 5BC plus all DLC biomes is a long tail.' },
    steamDeck: deck({ tier: 'S', valveBadge: 'Verified', metrics: { framePacing: 97, visualClarity: 86, batteryThermals: 88, controls: 97, lowTinker: 97 }, targetFps: '60 locked', batteryHours: '5–7 h', pros: ['Native Linux build', 'Pixel art is crisp at 800p', 'Responsive controls'], cons: ['Some DLC effects briefly dip frames'], proton: { recommended: 'Native Linux build (Proton not required)', asOf: '2026-12' } }),
    media: media('dead-cells', 588650, 'Dead Cells'),
  },
  {
    id: 'starfield', title: 'Starfield', developer: 'Bethesda Game Studios', publisher: 'Bethesda Softworks', releaseYear: 2023, steamAppId: 1716740,
    palette: ['#1d4ed8', '#f8fafc'],
    summary: 'Bethesda space RPG across 1,000 planets, with ship building, factions and NG+ as part of the story.',
    critics: [oc('Starfield', 85), mc('starfield', 83), ign('starfield', 7), gs('Starfield', 7), pcg('Starfield', 75)],
    community: {
      redditMood: 'Divided', steamMood: 'Mixed',
      reddit: 'Reddit is split. Fans enjoy the faction questlines (UC Vanguard, Crimson Fleet), the ship builder and the NASA-punk look. Critics point to loading screens between areas, empty procedural planets and a weaker sense of discovery than Skyrim or Fallout. Mod tools and later updates (land vehicles, Shattered Space) brought some players back, but the reputation is "good but not Bethesda at its best".',
      steam: 'Steam reviews are mixed. Positive reviews highlight faction quests, gunplay that is a clear step up for Bethesda, and ship customisation. Negative reviews cite fragmented exploration, repetitive procedural outposts, performance demands and a story that takes too long to get going.',
    },
    gameplay: {
      elevatorPitch: 'Fallout 4 in space, with No Man’s Sky’s planets but more menus.',
      playsLike: 'First-person Bethesda RPG: you pick up everything, take faction questlines and use companions, as in Fallout 4 and Skyrim. Space travel happens through menus with short ship-combat encounters. Landing on a planet drops you into a bounded procedural area, so exploration feels more like No Man’s Sky’s survey loop than a seamless open world. The ship and outpost builders take a lot from Fallout 4’s settlements.',
      loops: [
        { loop: 'Faction questlines', description: 'Self-contained storylines with their own arcs and rewards.', comparables: [{ title: 'Skyrim', why: 'Guild questlines' }, { title: 'Fallout: New Vegas', why: 'Faction-centric quests' }] },
        { loop: 'Ship building', description: 'Snap together modules to tune mass, power, weapons and looks.', comparables: [{ title: 'Space Engineers', why: 'Modular ship construction' }, { title: 'Armored Core VI', why: 'Part-based loadout tuning' }] },
        { loop: 'Survey & outposts', description: 'Scan flora and fauna, place outposts, set up resource chains.', comparables: [{ title: 'No Man’s Sky', why: 'Planet surveys and bases' }, { title: 'Fallout 4', why: 'Settlement building' }] },
      ],
    },
    classification: {
      genres: ['Action RPG', 'Space Sim', 'Open World'],
      tags: ['open-world', 'space', 'sci-fi', 'fps', 'base-building', 'moddable', 'demanding'],
      descriptors: { feel: ['vast', 'hopeful', 'fragmented'], mechanics: ['looting', 'shipbuilding', 'scanning'], framing: ['nasapunk', 'frontier', 'cosmic'] },
    },
    world: { opennessScore: 70, structure: 'semi-open', isOpenWorld: true, archetype: 'checklist', summary: 'Many separate open zones (cities and procedural planet tiles) joined by fast travel and menus instead of one seamless world.', freedomNotes: 'Huge freedom in where to go and which faction to follow, but traversal is broken up by loading.' },
    sideActivities: { presence: 'heavy', variety: 60, summary: 'Faction quests, bounties, outposts, ship building, surveying and temples. Rewards are a mix of gear, powers (temples), credits and cosmetics.', activities: [{ name: 'Faction questlines', rewards: ['narrative', 'stat-gear'] }, { name: 'Temples', rewards: ['mechanical'], note: 'Unlock Starborn powers' }, { name: 'Outposts', rewards: ['currency', 'mechanical'] }, { name: 'Ship building', rewards: ['mechanical', 'cosmetic'] }] },
    progression: { kind: 'standard', models: ['leveling', 'skill-tree', 'gear-scaling'], summary: 'XP levels grant skill points in five trees. Many skills need challenges completed before they rank up. Gear has rarity tiers and mods. Starborn powers come from temples.', respec: 'No respec; NG+ keeps skills' },
    playtime: { mainHours: 33, completionistHours: 160, longTailHours: 300, longevity: 'replayable', note: 'NG+ is part of the story. Mods and the Creation Kit extend it for fans.' },
    steamDeck: deck({ tier: 'D', valveBadge: 'Unknown', metrics: { framePacing: 30, visualClarity: 40, batteryThermals: 25, controls: 80, lowTinker: 35 }, targetFps: '20–30 with heavy upscaling', batteryHours: '1–1.5 h', pros: ['Fully controller-playable', 'Runs at all after patches'], cons: ['Cities (New Atlantis, Akila) regularly below 25 fps', 'Heavy upscaling blur on the LCD', 'Fan runs at maximum; very short battery life'], workarounds: ['Lowest preset with FSR 2 at 50% render scale', 'Lock to 30 Hz', 'Community Deck .ini tweaks (e.g. lower shadow distance)'], proton: { recommended: 'Proton Experimental', asOf: '2026-12', note: 'Badge listed as Unknown here: check the store page — we did not verify the current Valve rating.' } }),
    media: media('starfield', 1716740, 'Starfield'),
  },
  {
    id: 'vampire-survivors', title: 'Vampire Survivors', developer: 'poncle', publisher: 'poncle', releaseYear: 2022, steamAppId: 1794680,
    palette: ['#581c87', '#fde047'],
    summary: 'Cheap, very compulsive "bullet heaven" roguelite: walk around, weapons fire automatically, and the screen fills with enemies and your own power.',
    critics: [oc('Vampire Survivors', 86), mc('vampire-survivors', 86), gs('Vampire Survivors', 9), pcg('Vampire Survivors', 90)],
    community: {
      redditMood: 'Chaotic joy', steamMood: 'Overwhelmingly positive',
      reddit: 'Reddit treats Vampire Survivors as the game that launched a genre. Players swap evolution recipes, laugh at screens filled with particles, and praise the price and the steady free updates. Criticism: little depth once you have found the overpowered builds, and so much visual noise that you can lose track of your character.',
      steam: 'Steam reviews are overwhelmingly positive and often mention the price-to-fun ratio and "just one more run". Negative reviews call it shallow or more of a dopamine treadmill than a game.',
    },
    gameplay: {
      elevatorPitch: 'A reverse shoot-’em-up: you dodge, and the bullets are yours.',
      playsLike: 'Movement is your only input; weapons fire on their own. Level-ups offer a choice of weapons and passives that evolve when combined, giving the drafting buzz of Hades boons in 30-minute sessions. It descends from arcade horde games like Magic Survival, and later Brotato and Halls of Torment copied it.',
      loops: [
        { loop: 'Survive → level → evolve', description: 'Pick up XP gems, choose upgrades, pair weapons with passives to evolve them.', comparables: [{ title: 'Brotato', why: 'Auto-attack arena with item synergies' }, { title: 'Halls of Torment', why: 'Diablo-flavoured survivors-like' }, { title: 'Hades', why: 'Boon drafting synergies' }] },
        { loop: 'Gold → PowerUps → unlocks', description: 'Gold buys permanent stat PowerUps; achievements unlock characters, stages and weapons.', comparables: [{ title: 'Rogue Legacy', why: 'Gold-for-permanent-stats loop' }, { title: 'Dead Cells', why: 'Unlock-driven variety' }] },
        { loop: 'Secret hunting', description: 'Hidden characters, codes and stage secrets.', comparables: [{ title: 'The Binding of Isaac', why: 'Dense secret unlocks' }] },
      ],
    },
    classification: {
      genres: ['Roguelite', 'Bullet Heaven', 'Action'],
      tags: ['roguelite', 'bullet-heaven', 'short-sessions', 'pixel-art', 'cheap', 'casual', 'great-on-deck'],
      descriptors: { feel: ['chaotic', 'cathartic', 'silly'], mechanics: ['auto-fire', 'evolution', 'kiting'], framing: ['gothic', 'tongue-in-cheek', 'retro'] },
    },
    world: { opennessScore: 30, structure: 'level-based', isOpenWorld: false, archetype: 'none', summary: 'Self-contained stages (often endlessly scrolling) chosen from a menu.', freedomNotes: 'Freedom of movement within an arena. Stage order is a free choice once unlocked.' },
    sideActivities: { presence: 'light', variety: 40, summary: 'Secrets, Arcanas, Adventures mode and the bestiary. Most unlock mechanical options; some are pure jokes.', activities: [{ name: 'Secrets & codes', rewards: ['mechanical', 'cosmetic'] }, { name: 'Adventures', rewards: ['mechanical'] }, { name: 'Bestiary', rewards: ['narrative'] }] },
    progression: { kind: 'roguelite', powerCreep: 'high', persistentUnlocks: ['PowerUps (permanent stats)', 'Characters', 'Weapons & evolutions', 'Arcanas', 'Stages & modes'], summary: 'Gold buys permanent PowerUps that stack noticeably, and these can be refunded. Unlocks expand the pool a lot. Power creep is high by design.' },
    playtime: { mainHours: 15, completionistHours: 60, longTailHours: 150, longevity: 'replayable', note: 'Very bingeable; most players drift off once the collection is done.' },
    steamDeck: deck({ tier: 'A', valveBadge: 'Verified', metrics: { framePacing: 80, visualClarity: 66, batteryThermals: 85, controls: 95, lowTinker: 95 }, targetFps: '60 (late-game drops)', batteryHours: '4–6 h', pros: ['One-stick controls are perfect for a handheld', 'Short runs suit commuting', 'Instant suspend'], cons: ['Late-game particle storms tank frames and readability on the LCD', 'Your character gets lost in the visual noise'], workarounds: ['Lower "Visible damage numbers" and flashes in Options', 'Enable reduced visual effects in late game'], proton: { recommended: 'Proton 10.0 (stable)', asOf: '2026-12' } }),
    media: media('vampire-survivors', 1794680, 'Vampire Survivors'),
  },
];

for (const g of games) {
  g.dataAsOf = AS_OF;
  g.verification = verification(g.id === 'starfield' ? 'Valve Deck badge not verified for this record.' : '');
}

// ---------------------------------------------------------------- SVG art
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function keyArt(g) {
  const [a, b] = g.palette;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 430" role="img" aria-label="${esc(g.title)} placeholder art">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
<radialGradient id="v" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>
<rect width="920" height="430" fill="url(#g)"/>
${Array.from({ length: 14 }, (_, i) => `<circle cx="${(i * 137) % 920}" cy="${(i * 89) % 430}" r="${20 + ((i * 53) % 90)}" fill="#fff" opacity="${0.04 + (i % 4) * 0.02}"/>`).join('')}
<rect width="920" height="430" fill="url(#v)"/>
<text x="46" y="350" font-family="system-ui,Segoe UI,sans-serif" font-size="58" font-weight="800" fill="#fff">${esc(g.title)}</text>
<text x="48" y="390" font-family="system-ui,Segoe UI,sans-serif" font-size="22" fill="#fff" opacity=".8">${esc(g.classification.genres.join(' · '))}</text>
</svg>`;
}
function gameplayArt(g) {
  const [a, b] = g.palette;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" role="img" aria-label="Illustrative gameplay layout for ${esc(g.title)}">
<rect width="1280" height="800" fill="#0b0b14"/><rect x="0" y="0" width="1280" height="800" fill="${a}" opacity=".18"/>
<g opacity=".5">${Array.from({ length: 9 }, (_, i) => `<rect x="${80 + i * 130}" y="${380 + ((i * 47) % 140)}" width="${90 + (i % 3) * 30}" height="${300}" rx="10" fill="${b}" opacity="${0.15 + (i % 3) * 0.1}"/>`).join('')}</g>
<circle cx="640" cy="420" r="34" fill="${b}"/><circle cx="640" cy="420" r="60" fill="none" stroke="${b}" stroke-width="3" opacity=".5"/>
<rect x="40" y="40" width="320" height="26" rx="13" fill="#000" opacity=".5"/><rect x="40" y="40" width="230" height="26" rx="13" fill="${a}"/>
<rect x="1040" y="40" width="200" height="200" rx="16" fill="#000" opacity=".45"/>
<rect x="40" y="700" width="1200" height="60" rx="14" fill="#000" opacity=".45"/>
<text x="640" y="120" text-anchor="middle" font-family="system-ui,sans-serif" font-size="30" fill="#fff" opacity=".85">ILLUSTRATIVE PLACEHOLDER</text>
<text x="640" y="160" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" fill="#fff" opacity=".6">Replace with a verified screenshot: public/media/${g.id}/gameplay.(jpg|png|webp)</text>
</svg>`;
}
function loopArt(g) {
  const [a, b] = g.palette;
  const steps = g.gameplay.loops.slice(0, 4).map((l) => l.loop);
  const n = steps.length;
  const cx = 640, cy = 400, R = 250;
  const nodes = steps.map((s, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), s };
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" role="img" aria-label="Core loop diagram for ${esc(g.title)}">
<defs><marker id="m" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="${b}"/></marker></defs>
<rect width="1280" height="800" fill="#0b0b14"/>
<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${a}" stroke-width="2" stroke-dasharray="6 10" opacity=".7"/>
${nodes.map((p, i) => { const q2 = nodes[(i + 1) % n]; const mx = (p.x + q2.x) / 2, my = (p.y + q2.y) / 2; const ox = (mx - cx) * 0.25, oy = (my - cy) * 0.25; return `<path d="M${p.x} ${p.y} Q${mx + ox} ${my + oy} ${q2.x} ${q2.y}" fill="none" stroke="${b}" stroke-width="3" marker-end="url(#m)" opacity=".8"/>`; }).join('')}
${nodes.map((p) => `<g><rect x="${p.x - 200}" y="${p.y - 34}" width="400" height="68" rx="34" fill="${a}"/><text x="${p.x}" y="${p.y + 8}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#fff">${esc(p.s.length > 34 ? p.s.slice(0, 33) + '…' : p.s)}</text></g>`).join('')}
<text x="40" y="60" font-family="system-ui,sans-serif" font-size="30" font-weight="800" fill="#fff">${esc(g.title)}</text>
</svg>`;
}

const out = {
  schema: 1,
  generatedAt: AS_OF,
  disclaimer:
    'Sample dataset for demonstration. Critic figures, community summaries and Steam Deck assessments were compiled from editorial knowledge and are NOT live-verified. Each record carries dataAsOf and verification fields — verify against the linked sources before relying on them.',
  games,
};
mkdirSync(join(root, 'public/data'), { recursive: true });
writeFileSync(join(root, 'public/data/games.json'), JSON.stringify(out, null, 2) + '\n');
for (const g of games) {
  const dir = join(root, 'public/media', g.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'key-art.svg'), keyArt(g));
  writeFileSync(join(dir, 'gameplay.svg'), gameplayArt(g));
  writeFileSync(join(dir, 'loop.svg'), loopArt(g));
}
console.log(`Wrote ${games.length} games and ${games.length * 3} SVG assets.`);
