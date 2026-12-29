# Ember Runes: design

A match-3 fight for Playful Roll's Battle nodes. It replaced the Ember Wheels slot fight on 2026-11-25, when Ayalon
approved the prototype ("lock this"). The prototype is `docs/reference/ember-runes.src.html` (its images were in
`img/`, now `src/features/battle/assets/`). Keep its numbers and timings unless Ayalon asks for a change.

## The fight

- A 7x6 board of five runes. Swipe (or tap two) to swap neighbours; a swap that makes no match swaps back.
- Matched groups squeeze into one ball of light that flies to its target. Cascades add +25% each (`comboStep`).
  - Blade 9, ember 6 (+1 burn stack, 4 a stack each foe turn), ruby 4: damage to the foe above the column.
  - Shield +2 armor (cap 20, Shield Wall and dice go past it to 40). Vial +2 HP.
- Each rune charges a hero 7% (rubies 4% to all four). A full portrait is a free power, opened with a cut-in:
  - Kael, Battle Focus: every blade strikes ×1.5, then a crossing slash.
  - Garran, Shield Wall: +20 armor, every foe waits one more turn.
  - Mara, Fire Volley: 6 burning arrows of 14, the last one double.
  - Elin, Mending Herbs: heal 30, every skull becomes a vial.
- Dice (2026-11-26, Ayalon: "change the dice we roll to d10 and have it only with DMG ... the d20 should still have
  effects but lets have 3 effects for now that are more impactful"; `engine/fate.ts`):
  - The silver d10: tap it and it spins up to the foe and strikes for roll × 8 (a 10 crits, ×2). No 3D throw, no
    fate, a plain tile (no halo). Since 2026-11-29 the d10 a match of 4 forges carries lightning instead of
    rolling (below); a plain one stays in the code (`debug.place(r, c, 'd20')`) and `d10Damage` still tunes it.
  - Match 5 (or an L / T of five) forges the gold d20. Tap it and Playful Roll's 3D throw comes up (`features/dice`,
    flick or tap). Its faces carry three fates as icons (seven, seven and six faces):
    Blade Storm (every rune and skull on the board turns to blades, then they all match; its matches forge no die,
    so it can't chain into another golden die), Hero Surge (a random hero's power, free, picked with the roll),
    Tempest (four runes charge with lightning, one by one, then all go off).
    Without WebGL the gold die flies up in 2D and the same fate plays.
    The host can tune them: `d10Damage` (per pip, default 8), `d20Fates` (which fates are on the faces, taking
    turns; default all three) and `lightningChance` (0 to 1, default 0.05; 0 turns lightning runes off).
- Die art (2026-11-26, Ayalon's images): on the board a silver die for the d10 (the lightning die of a match of 4) and a gold d20 for the golden
  die (`assets/ui/die-silver.webp`, `die-gold.webp`); the 3D die matches the gold one (amber faces with veins,
  thick gold edges). The next move shows in Ayalon's frame (`intent-frame.webp`): turns left in the crimson seal,
  the move's name and its effect in the capsule.
- Lightning runes (2026-11-25): a new rune falls in charged 5% of the time (at most 3 on the board). A bolt clears
  its column, a row bolt its row, a storm the 3×3 around it, when it is matched; charged runes caught in a blast go
  off too. Fallen-in charges are a quarter bolts, a quarter row bolts, half storms.
- Match 4 makes a lightning die (2026-11-29; Ayalon first asked for a charged rune, then the same day: "when we match 4
  create the cube d10 but with the lightning and the direction we did before. clicking on it activate it"): the match
  strikes as usual and the silver d10 cube forms where the swiped rune landed, charged with lightning (the zap glow and
  a bolt badge). Swiped left or right it is a row bolt, up or down a column bolt, whatever the match's own line; a 4
  made by a cascade follows its own line (`lineCharge`, `swapAxis`, `groupAxis`). Tapped (or swapped), it bursts into
  that lightning: every rune on the line strikes, charged runes caught go off. It doesn't roll. Other blasts don't
  set it off, and it doesn't count toward the 3 fallen-in charges. A d10 without a charge (only `debug.place`) still
  rolls for damage.
- Screen shake (2026-11-29, Ayalon: "each time we do a special move the entire screen shake abit"): a short shake
  (`shake()`, 5px, 0.32s) whenever lightning goes off, a hero's power opens (after the cut-in) and a golden d20's fate
  plays. None under prefers-reduced-motion.
- The party shares 140 HP.
- The hero's growth (2026-11-29, Playful Roll's level-up): the host passes `rules` (`rulesFor(...)` with its own
  numbers) for the hero's stats (blade, ember, burn, vial, party health, charge, cascades) and these boons, all off by
  default: `furyMatches` / `furyMult` (the first N blade matches strike ×1.5, Fury Draught), `lightningMax` (most
  lightning runes at once, 3; Wild Surge makes 4), `foeDelay` (turns added to every foe's first move, Borrowed Time),
  `skullHeal` (health per skull broken, Grave Tithe) and `startCharge` (every hero's charge at the start, Ruby's
  Favor).

## The enemy

- With wards (default): she has 1000 HP and hits 18 every 3 turns, 22 every 2 once enraged at half health. The Ash
  Ward (140 HP, left two columns) hits 14 every 3 turns. The Hex Ward (140 HP, right two columns) curses 3 runes into
  skulls every 3 turns. Each ward standing cuts her damage taken by 25%; breaking one delays her next move.
- Solo (`wards: false`): 1700 HP, acts every 2 turns, switching Soul Lash (32) and Hex (3 skulls); enraged she acts
  every turn (40, 4 skulls).
- Tap a foe to aim every rune at it.
- Difficulty scales her health and damage (and the wards'): easy 0.75 / 0.8, normal 1 / 1, hard 1.25 / 1.15,
  brutal 1.5 / 1.3 (`DIFFICULTY` in `engine/rules.ts`).

## Clash (2026-12-16)

A second fight mode beside the approved one (Hadar: "make a plan to create a version of ember ruins with the Empires &
Puzzles rules, similar animations, and gameplay. make 3 enemies instead of one"; Hadar picked "build it as a new mode").
The host turns it on with `mode="clash"` (or its own `rules` from `clashRulesFor()`); the Vexa fight is untouched.
Mechanics only: no names, art, text or layout from that game. Rules in `engine/clash.ts`, tested in `clash.test.ts`.

- Board rules as in that game (2026-12-16, Hadar: "I want to make the rules and animations identical to Empires &
  Puzzles in the gameplay board mechanics"). The board stays 7x6 (theirs is 7x5) because the gold frame art is drawn
  for 7x6.
- Three enemies stand over the board: left over columns 0-1, centre over 2-4, right over 5-6. Each has an element (a
  rune), health, a basic attack on her own countdown (the crimson seal on her card), a charge bar and a special. The
  demo (`?clash`) fields the Ash Percher (ward, 294 HP, 6 every 2 turns, Hex: 3 skulls and +15% charge to her allies), the Velvet
  Duelist (blade, 448 HP, 10 every 3 turns, 13 enraged under half, Soul Lash: 17) and the Ember Prowler (ember, 294 HP, 6
  every 2 turns, Cinder Pounce: 10 and 2 skulls). The party has 182 HP in Clash (2026-12-16, Hadar: "make
  the enemies 30% weaker and me 30% more HP"; enemy health and damage x0.7, party x1.3). A host passes its own as
  `enemies` (`EnemyDef`: an animated `sprite` sheet, a `figure` cutout, or a `portrait` painting shown in a gold arch).
- Enemy art (2026-12-16, Hadar: "use these sprite sheets to replace the three enemies like example below. make the
  center one bigger"): Hadar's three idle sheets (6 x 4 frames each, keyed off green, trimmed) play at 12 frames a
  second, drawn on a `<canvas>` in `.er-ce-sprite` (a still first frame under reduced motion; see "Smooth sprites"). As in the Empires & Puzzles
  screenshot, each stands on her stone base with her card under it: the two sides stand back and higher, the centre
  one forward, lower and bigger, in front of them. Later the same day Hadar moved the Skirmisher to the left, put the
  Velvet Duelist in the centre, and asked that each fit her own columns ("left and right side is two columns size, the
  one in the middle is 3 columns wide"); the left enemy is ruby and the centre one blade to match their art. Then
  ("I want them bigger ... as big as possible within the room we have") the cards stay in those columns while the
  figures grow past them and overlap, the sides drawn over the centre one's wings.
- Enemy moves (2026-12-17, Ayalon, from the Character Studio's Sprite maker): a sprite's `moves` (`hit`, `attack`,
  `falls`, each a sheet played once) take the idle loop's place on cue, the same size and on the same spot
  (`playMove` in the controller, `.er-ce-move`): `hit` as a blow lands (not the felling one), `attack` on her basic
  attack and her special (the blow lands a little past its middle, in place of the lunge), `falls` when she goes down
  (its last frame holds, then she fades as before). A move left out keeps the recoil, lunge or fade; reduced motion
  plays none. The red hit flash is the idle frame's shape, so it is off while a move plays.
- Enemy phases (2026-12-17, Ayalon: "reaching 50% or reaching 30% ... a new idle and hit animation ... everything needs
  to change"): an enemy's `phases` (`EnemyPhase`: `at` a share of her full health, `name`, `title`, `element`, `power`,
  `banner`, `change`, `sprite`, `cut`). When a blow drops her to a mark (and she still stands) her change waits for the
  next pause (`phaseDue`, played in `flushBanners` after the banners already queued; a blow past two marks plays both):
  her `cut` clip first (the comic panel, or straight on the whole screen with `full`), then she plays her
  `change` sheet once and comes back as `phaseDef(base, phase, prev)` (what a phase leaves out stays as in the phase before): her new name on the card, her rune (faction), her
  attacks and special x`power` of her first phase's (not stacking), and her new `sprite` (idle and moves; her armor
  pieces and stand stay). A banner names her. The sim (`engine/sim.ts`) changes her the same way.
  - The stop (2026-12-27, Ayalon, after two close-ups were built and dropped: "the close up is not good ... not like
    a zoom and pause everything ... just gray out and just highlight her, but still not changing the stage at all";
    his pick of three mocks, the plain Grey out): nothing moves and nothing is covered. `closeUp` lays `.er-grey`
    over the board and the heroes (a backdrop filter, grey and dimmed, with a soft top edge; only its opacity is
    animated), fades the other enemies back and raises a red glow behind her (`.er-grey-glow`, under the enemies).
    Her change plays where she stands, in full colour. Then a ring and embers go out from her, the glow leaves, the
    colour comes back over half a second and her new name slams in over the board (`.er-slam`). With no `change`
    sheet she turns under a blink of white. A phase with a `cut` clip and no sheet gets no second stop; reduced
    motion gets none.
- Two waves (2026-12-16, Hadar: "break the fight to two sections, one showing the left and right demons each on 3
  colums size - make sure the size is by the size of the platform. After you kill both monsters you play against the
  boss demon who is on 5 width in the middle. split the HP of the enemis - dont double it"). Wave 1: the left enemy
  over columns 0-2 and the right one over 4-6; the middle column has no one over it (open sky). When both fall, the
  centre enemy steps in over columns 1-5, with the outer two open sky (`clashSlot`). Each enemy keeps her own health
  (294, 448, 294: 1036 in all, as before), so the fight's total is unchanged. A sprite's `base` (platform width over
  frame width) sizes her so the platform spans her columns; on a short phone the stage's height caps her first.
- A fight's own waves (2026-12-18, Ayalon's fight setup, approved in the editor mock): `ClashRules.waves`, up to four
  (`MAX_WAVES`) of one to three (`MAX_IN_WAVE`) enemies each, in order; Hadar's two waves are the default
  (`wavesOfThree`). A wave splits the seven columns by how many stand in it (`waveSpans` / `waveSlot`): one over the
  middle five (the edges open sky), two over three each (the middle column open), three over 2, 3 and 2. When a wave
  is all down the next steps in (the controller makes its pods fresh, `setupWave`, while the last wave's fade out); a
  `boss` wave plays the comic panel ('boss') and a "steps in" banner, any other a "Wave 2 of 4" banner. Skip goes to
  the first boss wave after the first, else the last. Ranks (`RANK_STATS`, `enemyOfRank`): Minion, Soldier (the
  Percher's numbers), Elite, Boss (the Duelist's, with her five armor pieces), so an author picks a rank, not numbers.
  The party's health carries over every wave, so a long line-up is much harder: `winRate` (the sim, now exported)
  tells the editor how a node's waves play. `scripts/waves-check.mjs` prints a few line-ups' win rates.
- More room for the enemies (2026-12-25, Ayalon: "more space for the character ... decrease the team and the board"):
  in Clash the board, and the hero cards that span it, take 76% of the width (`CLASH_BOARD`), and the stage keeps at
  least half the height (`CLASH_STAGE`, 200px minimum), so a short phone shrinks the board further. A sprite enemy
  may grow to 2x her platform-fits-her-columns size (1.5x for a five-column boss, so her wings stay on screen),
  past her columns, as far as the stage's height lets her (`--er-grow`). The hero cards' name and power text follow the
  card's width. Same day, "lets make a bigger change": the numbers above (were 86%, 43%, 1.6x, 1.35x). Two
  enemies side by side are held by the screen's width, so they overlap; one boss fills the stage.
- Bigger board, low hero cards (2026-12-26, Ayalon: "the board is too small now ... minimize the characters in the
  bottom, maybe remove the ability they have"): the hero cards are 70px strips (58 at first; "increase them by 20%") (face, rune, charge percent, health,
  charge bar; no name or power name, a tap still tells the power), and the board takes their room: `CLASH_BOARD` 96%,
  `CLASH_STAGE` 42%, `--er-grow` 1.6 (boss 1.2), so the enemies stay about as big as with the small board. These
  replace the numbers above. The combo row never takes touches (it lay unseen over the top rows after a combo), and
  runes settle on the live cell size, so a resize while they fall can't leave them off the grid.
- Line-up (2026-12-16, Hadar: "use this on the left side / flip side use the second on right"): the Ash Percher on the
  left (ward, Hex), the Velvet Duelist as the boss, the Ember Prowler on the right (ember, Cinder Pounce, 10 and 2
  skulls); the Dusk Skirmisher is out. Both side enemies already turn toward the middle, so neither is mirrored. Then ("make sure they are same size on first
  battle. for second battle - add this boss animation sheet"): the two side sheets are cut from the same box of their
  frames and drawn at one scale, so both demons are the same size (the Prowler's platform spans her 3 columns, the
  Percher's smaller one sits a little inside hers); the boss plays Hadar's new Velvet Duelist sheet.
- Rune art (2026-12-16, Hadar: "replace the board pieces with these"): flame (ember), potion (vial), ruby, shield
  (ward) and swords (blade) replace the five rune pictures in `battle/assets`, so both modes and every place a rune
  shows (cards, intro, badges) use them.
- Trails (2026-12-16, Hadar: "need more color faded trail on each attack"): each attacking rune also leaves a soft
  streak of its own strong colour every frame (`.er-streak`, `TRAIL`), fading over 0.55s; off under reduced motion.
- Background (2026-12-16, Hadar: "implement background"): a `background` prop paints one picture behind the whole
  fight, sharp and top-aligned (`.er-has-bg`), in place of the blurred stage scene. The demo's Clash uses Hadar's
  moonlit hall: the hall stands behind the enemies, its dark floor under the board.
- Notes round (2026-12-16; Hadar approved the plan: "great - carry on"):
  - The board drops upward in Clash ("flip the drop direction of the board. pieces move up when new ones drop"):
    runes slide up to fill gaps and new ones rise from under the board; attacks still fly up.
  - Factions ("add factions to the heros and enemies based on the colors"), replacing the five-rune cycle: Fire
    (flame: Mara, the Ember Prowler), Nature (potion: Elin), Frost (shield: Garran, the Ash Percher), Light (swords:
    Kael), Blood (ruby: the Velvet Duelist). Fire > Nature > Frost > Fire; Light and Blood each beat the other. x2 /
    x0.5 both ways: each enemy attack lands on one hero (seeded pick) and her faction counts against his.
  - Floats: "Strong!" (big orange, outlined) and "Weak" (grey); nothing on a normal hit.
  - Hit effects after Hadar's screenshot: a shaft of the rune's colour up its column, a white-gold burst where the
    hit lands (bigger on Strong!), a ring of her faction's colour flaring on the ground under her.
  - Combo banner: COMBO n over ATTACK xm (the +10% per cascade already in the rules).
- Heroes' own health (2026-12-16, Hadar: "lets try splitting the HP between the heroes. one dies the rest continue on
  alone. heal does all heroes. each enemy attack a different hero each time, what should be the logic behind it?"):
  - The party's 182 is split evenly (46, 46, 45, 45), each on her card; the party bar shows the sum. A fallen hero
    greys out, loses her charge and power, and her runes hit for 1. The fight is lost when all four fall.
  - A heal gives every living hero the same share of her own health that it used to give the party.
  - Targeting: each basic attack picks a living hero at random (seeded), never the one that enemy hit last while
    another stands. A special hits every living hero for half its damage. Armor (Shield Wall) still guards everyone.
  - The combo's ATTACK xm sits in a gold-edged pill on a dark backing and stays up 1.8s ("cant see the damage
    multiplier").
- Party row (2026-12-16, Hadar: "remove the full party hp bar - make the heroes icons a bit bigger to fit the board.
  add more color to the word ... COMBO. when the heroes are ready to activate make a burning effect around them
  instead of growing in size. each flames by the hero own color"): Clash hides the party bar (Shield Wall's armor
  stays as a chip), the four cards span the board's width, a ready card no longer pulses but burns (a flickering
  aura and rising sparks in her own colour), and COMBO is bright gold-orange in a dark outline.
- Balance (2026-12-16, Hadar: "I want the balance to be 50% victory for normal player"; plan approved: "perfect"):
  `engine/sim.ts` plays a whole Clash fight without the screen (about 200 fights a second) and `scripts/balance.mjs`
  searches enemy strength to a 50% win rate for a "normal player" bot (takes the best-looking match 55% of the time,
  else any legal one; uses a full power 60% of the turns; saves the heal until someone is hurt). The sim matches the
  browser bot within a few percent (18 swaps and ~138 HP left vs ~17 and ~130). Result: enemy damage x1.6 and health
  x1.58 (Percher and Prowler 464 HP, 10 a hit; the Duelist 708 HP, 16, 21 enraged; Soul Lash 14 and Cinder Pounce 8
  to each hero). Win rate on normal 49% (3,000 fights); easy 96%, hard 10%, brutal 1%. A weaker bot (25% / 40%) wins
  30%, a stronger one (85% / 90%) 68%. Rerun with `node scripts/balance.mjs 3000 check` after any rule change.
- Specials and attack animations (2026-12-16, Hadar: "enemy left hit twice one hero, enemy right hit two heros boss
  hit all five / try to improve animations"; read as the specials, the party has four): `SpecialDef.pattern`. The
  Percher's Twin Talons hits one hero twice for 10 (+15% charge to her allies), the Prowler's Cinder Pounce hits two
  heroes for 13 (and 2 skulls), the Duelist's Soul Lash hits every hero for 13. Every enemy attack now flies: her
  faction rune, glowing, with a trail in her colour, arcs from her to the hero it hits, a claw slash crosses that
  card and a ring flares; Twin Talons fires twice in a row, Cinder Pounce two at once, Soul Lash sweeps two broad
  slashes across the whole party row with a red flash. Rebalanced with the sim: Percher and Prowler 445 HP, 9 a hit;
  Duelist 680 HP, 15 (20 enraged). Normal 49% (4,000 fights), easy 98%, hard 9%, brutal 1%.
- Boss armor (2026-12-16, Hadar: "add this armor for the boss, devide part of her hp for it, as you hit it it
  shatters and then you hit her"): `EnemyDef.armor` takes hits before health (`soak`). The Duelist's 680 is split
  272 armor (40%) and 408 health, so the total and the balance are unchanged (normal still 49%). A violet bar over her
  health shows it. Hadar's five pieces (`EnemySprite.armor`, 7-frame shatter strips) sit over her sprite; one breaks
  each time the bar passes a fifth (bracers, greaves, then the cuirass), with a burst of violet shards. Her enrage
  still keys on her health alone.
- Armor pieces with their own health (2026-12-17, Hadar: "use these instead, each item has its own hp so they fall
  one by one"): new sheets (pauldron, sword-arm vambrace, hip-arm vambrace, plated skirt, steel breastplate, in that
  breaking order). `EnemyDef.armor` is now one health per piece, [26, 30, 30, 42, 54]; a hit lands on the outermost
  piece left and a blow that breaks it is spent on it, so pieces fall one at a time. That made armor tougher, so the
  total went from 272 to 182 to keep normal at 48.7% (4000 fights; easy 97.6%, hard 9.5%, brutal 1.0%). The violet bar
  shows the current piece's health, with a pip for each piece left.
- Normal at 55% wins (2026-12-17, Hadar: "make it 55%"): side enemies 420 health, the Duelist 385 with armor
  [24, 28, 28, 40, 51], her attack 14 (19 enraged); specials unchanged. 4000 fights: easy 98.8%, normal 54.9%, hard
  12.0%, brutal 1.4%. `node scripts/balance.mjs N 0.55` searches to a win rate other than 50%.
- Shatter slow motion (2026-12-17, Hadar: "each time the player break a piece make bit of slow down and maybe zoom on
  the shatter"): when a piece breaks, GSAP's clock drops to 30% for 0.6s of real time and eases back over 0.35s; her
  figure zooms to 1.35x on the piece, holds and lets go; the shards fly once it is close and the shatter strip plays
  over 1.5s. The fight's pauses (`wait`) now run on GSAP's clock so the whole fight slows with it. None of this with
  reduced motion.
- Skip to boss (2026-12-17, Hadar: "add a small skip button to get to boss fight"): `skipToBoss` (off by default; the
  demo turns it on) puts a small "Skip to boss" pill top left until the boss wave. It fells every wave before hers and
  brings her in, as if they had been won; it does nothing while a move is playing out.
- Armor break, freeze and focus (2026-12-17, Hadar picked it from three GIF previews: "I like the zoom and animation,
  no need for text or glowing light"): it replaces the quick slow-down. When a piece breaks, the fight's GSAP clock
  stops (the timeline runs on the wall clock, `playReal`), her figure zooms 1.8x on the piece while the rest darkens,
  the piece trembles, its shatter strip plays over 1.6s, then the camera lets go and the clock resumes (about 2.7s).
  No name card, no glow: the breaking blow skips her hit flash, and frozen numbers and beams are hidden meanwhile.
  Two pieces broken by one strike play one after the other. Reduced motion: the piece just goes.
- The game's fight (2026-12-17, Ayalon: "I want this as the new mode for the game instead of the match we have now"):
  Hadar's line-up ships with the module (`CLASH_LINEUP`, art in `battle/assets/clash/`) with the moonlit hall
  (`CLASH_BACKGROUND`), so `mode="clash"` with no `enemies` or `background` plays the demo's fight. A host's own
  enemy can be a still picture (Ayalon: "miniature images", a figure on its round stand, cut out): a `sprite` with
  one frame (`cols` / `rows` default 1, `aspect` measured from the picture when left out) sizes by its stand like
  Hadar's sheets (`base`: the stand's width over the picture's). A boss given a still keeps her armor health (the
  violet bar) but has no pieces to break.
- Runes only attack (no healing or armor from wards and vials; that comes from the powers). Every matched rune
  flashes, then flies straight up its own column, one after another from the bottom, leaving a fading trail of
  afterimages (2026-12-16, Hadar: "add a fading trail to the attack animations"; Battle Focus' blades too), and hits
  the enemy above it:
  its hero's attack (Kael's blades 10, Mara's embers 9, Garran's wards 6, Elin's vials 6), 1 when no hero of that rune
  fights (rubies always). The damage shows once per enemy as the last rune lands. Each cascade adds +10%.
- Elements (superseded by factions, below): each rune beat the next, blade > vial > ember > ruby > ward > blade. Strong hits x2, resisted x0.5,
  shown as a gold "Strong" or a grey "Resisted" over the number. Powers ignore elements.
- Open sky: once an enemy falls, runes in her columns fly off the top: no hit, double charge. Those columns tint blue.
- A straight 4 leaves a cross rune where the swiped rune landed (clears itself and its four neighbours); a 5, or an
  L / T of five, a shard (clears every rune of its kind). Both glow gold and go off when matched; the runes they clear
  fly up as attacks. No dice and no fallen-in lightning in Clash.
- Heroes charge at their own pace: Kael and Mara fill in 10 runes, Garran in 8, Elin in 12; rubies give everyone 4%.
- Tapping an enemy aims the powers (Fire Volley's arrows all go to her); runes always go up their own column.
- Enemy turn: each enemy's bar fills (+6% for each rune that hit her, +3% a turn). Then left to right: full, she
  fires her special and empties; otherwise her countdown ticks and at 0 she attacks (a lunge and a claw across the
  party bar) and it resets. Shield Wall adds a turn to every countdown, as in the Vexa fight.
- Win when all three fall. `BattleResult.enemies` lists each one's health left; the tier uses their total.
- Balance: before the 30% change, a bot that plays the first match it finds and fires powers when full won 4 of 4
  fights on normal in 19 to 31 moves with 55-114 HP left (of 140).

## Comic panel (2026-12-17)

Ayalon: a clip in a comic-book panel in the middle of the fight. `comicPanel` ({ src, when, caption, sfx, sfxAt,
sound }) plays it once per fight: `when` is `boss` (Clash's default: both first-wave enemies are down, the panel plays,
and the boss steps in as it falls away), `half` (the boss first drops to half health; the classic fight's only
moment besides) or `final` (the winning blow, before the victory card). The board dims under manga speed lines; the
panel (paper edge, black ink line, halftone dots, slanted) slams in with the caption box in its corner; the sound word
pops on the clip's own clock at `sfxAt` seconds; Skip shows after 1.5 s; the panel drops away and the banners follow.
The fight waits for it (it plays at the next banner pause). The clip is made once at mount so it is loaded in time.

Subtitles (2026-12-29, Ayalon: the host draws them, so the story game's one subtitle look stays in one place): the
comic panel and a phase's `cut` take an `id`, and `onClip` reports `{ id, video }` as either clip starts and `null`
when it is put away. The fight draws no subtitles of its own.

## The look (2026-11-25)

Ayalon's Water Hag layout (`docs/reference/design/water-hag-layout.png`) with his antique gold art in
`src/features/battle/assets/ui/`:

- No name row and no buttons on the stage (Ayalon, to give the figure room; the enemy card shows her name). At the
  top: her health in Ember Wheels' ornate frame (the textured red fill is clipped, not squeezed), then the countdown
  seal, her next move and the Warded / Enraged / Burning chips. The test buttons show only with devTools; sound
  follows the host's `muted`.
- Haptics (2026-11-27): only the dice buzz, as they fly and land (Ayalon wanted the feel of the throw, nothing else).
  The host passes its own `haptic` (its on/off setting, the iPhone fallback); left out, `navigator.vibrate`.
- The board sits in the gold board frame; its 7x6 cells line up with the tiles (`layout()` places the frame from the
  art's measured grid).
- Hero cards (70px wide, 60px on short phones) use the card frame: portrait in the window, charging rune in the seal, name, the power in a plate tinted
  with the hero's colour, the charge in the thin bar. The party's health uses the thin gold bar frame.
- Short phones (under 740px tall) get a tighter header and narrower cards.

## The enemy as a figure

`enemyFigure` (a Studio full-figure cutout) puts her on the stage in place of the painting: she stands in front of
`stageImage` (the story's scene; her painting by default), blurred and darkened, with the wards at her feet.

- Framing: closer by default (her upper body, as big as the stage allows; Ayalon's pick 2026-11-25); `full` shows
  the whole figure, `auto` picks full body when the stage below the header has 140px or more.
- She breathes (a slow idle), recoils with a red flash and her hurt mood (`enemyFigureHurt`) when hit, gathers and
  lunges when she attacks, and breathes faster in a red aura when enraged. Tapping her body aims at her.
- The enemy card shows the figure too. The demo plays Edda; `?painting` shows Vexa's painting.

## The story tier

`battleTier`: a win with 60% of the party's HP left is critSuccess, any other win success; a loss with the enemy
over 75% is critFail, any other loss fail.

## Code

- `engine/` is pure: board (`findGroups`, `hasMoves`, `newBoard`), dice (`rollD20`), rules (`rulesFor`), the
  seeded RNG. Game decisions (the board, new runes, curses, volley targets, dice) use the seeded RNG before anything
  animates; `Math.random` only places particles.
- `battle/controller.ts` is the prototype's script, scoped to one root element: DOM tiles moved by GSAP, a canvas
  with additive glow for every effect, and the async flow (swap -> matches and cascades -> the foes' turn).
- `battle/RuneBattle.tsx` mounts it; the setup props remount it, the callbacks are read live.
- Under prefers-reduced-motion it speeds GSAP's global timeline ×3 while mounted (as the prototype did) and skips
  the screen shakes.
- Smooth sprites and the top row (2026-12-26, Ayalon: "pre-loaded, so there will not be any jumps", "the health bar
  of the enemy is blocking the finger at the upper board"). A sheet used to be a CSS background stepped by a CSS
  animation, and the browser decoded it on the main thread the moment it first showed (a boss's 2240x6240 idle froze
  the fight for a quarter of a second as she stepped in, and again at every phase). `sprites.ts` (`createSheets`) now
  loads each sheet off the main thread (fetch, `createImageBitmap` of the blob), cuts it into one bitmap per frame a
  few at a time, and one `requestAnimationFrame` ticker draws the frames on each enemy's canvas (and its white-flash
  twin). `syncSheets()` keeps the looks on screen, the next phase's and the next wave's, and lets the rest go, so the
  memory held stays bounded; the first deal waits for wave one's sheets and the background (5 s at most), and a phase
  change waits up to 1.5 s for its sheet before going on without it. A move whose sheet isn't cut yet is skipped
  rather than waited for. The board's touches are caught by `.er-touch`, a pad a little larger than the board that
  sits over the enemy cards (0.42 of a cell above and at the sides), with the row and column clamped, so a thumb that
  lands on the health bar still grabs the top row; taps higher up still aim at the enemy. The particle canvas draws
  at 1.5x at most.
- A smooth deal (2026-12-26, Ayalon: "a little freeze when the board itself is being built ... I want it to be built
  in front of the player, but I don't want it to freeze ... if we need to sequence stuff"). Measured on a slowed
  phone, the deal's hitches were all work bunched into single frames, so it is spread out: `buildBoard` puts every
  rune on the page and places them in one `gsap.set` (placing each as it was made had the browser redo the page's
  styles 42 times), nearly unseen rather than unseen, so each rune is drawn once while the fight comes in; the slots
  pop in by a CSS animation (`.er-slots-in`, a delay per slot) instead of 42 GSAP tweens; each column's falls start
  on the column's own turn, not all in one task; the runes' pictures and the board frame are decoded before the deal
  with the first wave's sheets; and the sheets for later (next wave, phases) wait until the board is dealt
  (`sheets.after`), cut two frames at a time. The particle canvas is no longer made again at the size it has.
