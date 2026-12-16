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

- Three enemies stand over the board: left over columns 0-1, centre over 2-4, right over 5-6. Each has an element (a
  rune), health, a basic attack, a charge bar and a special. The demo (`?clash`) fields the Drowned (vial, 360 HP,
  hits 4, Undertow: 14 and 2 skulls), Vexa (ruby, 560 HP, hits 5, 7 enraged under half, Soul Lash: 24) and Edda
  (ward, 360 HP, hits 4, Hex: 3 skulls and +15% charge to her allies). A host passes its own as `enemies`
  (`EnemyDef`: a `figure` cutout, or a `portrait` painting shown in a gold arch).
- Elements: each rune beats the next, blade > vial > ember > ruby > ward > blade. Strong hits x2, resisted x0.5,
  shown as a gold "Strong" or a grey "Resisted" over the number. Powers, dice and burn ignore elements.
- Every rune attacks: a group hits the enemy above its column for attack x size (blade 10, ember 9, ward 6, vial 6,
  ruby 5), +25% a cascade as before. Wards also add +1 armor and vials +1 HP a rune; embers add a burn stack.
- Heroes charge at their own pace: Kael and Mara fill in 10 runes, Garran in 8, Elin in 12; rubies give everyone 4%.
- Open sky: once an enemy falls, a group in her columns hits nothing and charges its hero x2. Those columns tint blue.
- Enemy turn: burn ticks, then left to right each enemy's bar fills (+8% per match that hit her, +5% a turn); full,
  she fires her special and empties, else she makes her basic attack (a lunge and a claw across the party bar).
- Shield Wall in Clash: +20 armor and every enemy loses 30% of her charge (no countdowns here). Fire Volley spreads
  over the living enemies. Battle Focus and Mending Herbs are unchanged.
- The look: each enemy's card (element orb, name, health, charge bar, Burning / Enraged chips) over her figure; a
  match's light splits into one spark per rune that rise up the column one after another; a fallen enemy dissolves
  into embers. Under prefers-reduced-motion the sparks stay one ball and the breathing stops.
- Win when all three fall. `BattleResult.enemies` lists each one's health left; the tier uses their total.
- Balance: first pass from a bot that plays the first match it finds and fires powers when full; on normal it won 3
  of 3 finished fights in 20 to 30 moves with 84-140 HP left. Tune by hand on a phone.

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
