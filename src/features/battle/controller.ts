// The fight itself: DOM tiles moved by GSAP, a canvas for the glow, and an async flow (swap -> matches and cascades ->
// the foes' turn). Ported from the approved prototype (docs/reference/ember-runes.src.html) with its numbers and timings.
// Game decisions (the board, new runes, curses, dice) come from the seeded RNG before anything animates; Math.random
// only places particles.
import gsap from 'gsap';
import { createSheets, type SheetSpec } from './sprites';
import {
  COLS,
  ROWS,
  RUNES,
  battleTier,
  createRng,
  findGroups as findTypeGroups,
  hasMoves as typeHasMoves,
  isRune,
  key,
  newBoard,
  pick,
  pickRune,
  rc,
  rollFate,
  rollD10,
  facesFor,
  type FateId,
  blastCells,
  spawnCharge,
  LIGHTNING,
  forgeFor,
  groupAxis,
  lineCharge,
  swapAxis,
  FATE,
  runeHit,
  chargePerRune,
  chargeAfterTurn,
  basicAttack,
  soak,
  phaseDef,
  phaseOrder,
  phasesReached,
  affinity,
  attackOnHero,
  specialTargets,
  FACTION,
  FACTION_NAME,
  beatenBy,
  clashForge,
  waveSpans,
  waveSlot,
  shardCells,
  type Affinity,
  type ClashRules,
  type ClashWave,
  type EnemyDef,
  type EnemyMove,
  type EnemyPhase,
  type EnemySprite,
  type SpriteMove,
  type Axis,
  type BattleTier,
  type CellType,
  type Charge,
  type FateRoll,
  type FoeRules,
  type Group,
  type Rune,
  type Rules,
  type TypeGrid,
} from '../engine';
import type { HeroDef, HeroId } from './heroes';
import { DiceStage, synthSounds } from '../dice';
import { FATE_ICON, fateIconSvg } from './fate-icons';
import bladeImg from './assets/blade.webp';
import emberImg from './assets/ember.webp';
import wardImg from './assets/ward.webp';
import vialImg from './assets/vial.webp';
import rubyImg from './assets/ruby.webp';
import skullImg from './assets/skull.webp';
import hpFrameImg from './assets/ui/hp-frame.webp';
import hpFillImg from './assets/ui/hp-fill.webp';
import barFrameImg from './assets/ui/bar-frame.webp';
import boardFrameImg from './assets/ui/board-frame.webp';
import cardFrameImg from './assets/ui/card-frame.webp';
import cardOrbImg from './assets/ui/card-orb.webp';
import intentFrameImg from './assets/ui/intent-frame.webp';
import dieSilverImg from './assets/ui/die-silver.webp';
import dieGoldImg from './assets/ui/die-gold.webp';

const IMG: Record<Rune | 'skull', string> = {
  blade: bladeImg,
  ember: emberImg,
  ward: wardImg,
  vial: vialImg,
  ruby: rubyImg,
  skull: skullImg,
};

export interface BattleResult {
  outcome: 'win' | 'loss';
  tier: BattleTier;
  hpLeft: number;
  maxHp: number;
  moves: number;
  enemyHpLeft: number;
  enemyMaxHp: number;
  /** Clash: each enemy's health left, left to right. */
  enemies?: { name: string; hpLeft: number; maxHp: number }[];
}

export interface ControllerOptions {
  rules: Rules;
  heroes: HeroDef[];
  enemyName: string;
  enemyImage: string;
  /** A cutout of the whole enemy: she stands on the stage in place of the painting, scaled to fit. */
  enemyFigure?: string;
  /** The same cutout in her hurt mood, shown for a moment on each hit. */
  enemyFigureHurt?: string;
  /** The scene behind the figure, blurred and darkened (default: her painting). */
  stageImage?: string;
  /** A painting behind the whole fight, sharp and top-aligned, in place of the blurred stage scene. */
  background?: string;
  /** The enemy card's picture (default: the figure, else her painting). The host's own art goes here. */
  cardImage?: string;
  /** Full body, or closer (cropped at the legs); auto picks closer when the stage is short. */
  figureFraming?: FigureFraming;
  seed: number;
  /** Show the how-to-play card with a Fight button first; otherwise the board deals in at once. */
  intro: boolean;
  introTitle: string;
  introSub: string;
  /** No sound (the host's own sound setting). */
  muted?: boolean;
  /**
   * The host's audio context, already woken by the player's taps before the fight (2026-12-30: a fight that made
   * its own context after the tap that started it began silent until the board was touched). Left out, the fight
   * makes its own and wakes it on the first touch anywhere. The fight never closes the host's.
   */
  audioContext?: AudioContext | null;
  /** Where the fight's sounds go in the host's context (e.g. its master gain, so its mute covers them). */
  audioOut?: AudioNode | null;
  /** A buzz on phones while the dice fly and land (the host's haptics, or navigator.vibrate). */
  haptic: (pattern: number | number[]) => void;
  /** The silver d10's damage per pip (default D10.mult). */
  d10Damage?: number;
  /** The fates on the gold d20's faces (default all three). */
  d20Fates?: FateId[];
  /** The chance a new rune falls in charged with lightning, 0 to 1 (default LIGHTNING.chance; 0 is none). */
  lightningChance?: number;
  /** A short clip in a comic panel that plays over the board once, at its `when`. */
  comicPanel?: ComicPanel;
  /** The test buttons: charge the whole party, restart. */
  devTools: boolean;
  /** Clash: a small "Skip to boss" button during the first wave. */
  skipToBoss?: boolean;
  /** Clash test bench: only this enemy, no enemy turns, buttons for her moves and phases. */
  testEnemy?: TestPick;
  allowRetry: boolean;
  mustWin: boolean;
  /** When set, the end card offers Continue. */
  hasContinue: boolean;
  onEnd: (r: BattleResult) => void;
  onContinue: (r: BattleResult) => void;
  /** The player closed the how-to-play card. */
  onTutorialEnd: () => void;
  /**
   * A cut-in clip (the comic panel or a phase's clip) starts playing, with its video and the `id` it was given, and
   * `null` once it is put away: the host can draw over it (subtitles on the clip's own clock).
   */
  onClip?: (clip: PlayingClip | null) => void;
  /** A `performance.now()` time: the board waits for it before dealing in (the host's entrance plays first). */
  startAt?: number;
  /** Open on the enemy card (her art, name, health, clock, moves) before the fight, as Ember Wheels did. */
  introCard?: boolean;
  /** The line under her name on the card. */
  enemyTitle?: string;
  /** The card's speed (the host's entrance pace; 1 is as designed). */
  introPace?: number;
}

export interface BattleHandle {
  destroy(): void;
  /** For tests and the demo. */
  debug: {
    readonly state: State;
    readonly types: TypeGrid;
    /** The sprite sheets held cut and ready right now. */
    readonly sheets: string[];
    playSwap(a: number, b: number): Promise<void>;
    rollDie(r: number, c: number, target?: Zone): Promise<void>;
    power(id: HeroId): Promise<void>;
    /** Puts a rune, a die (`d20`, `d20a`) or a charge (`bolt`, `row`, `storm`, on the rune there) on a cell. */
    place(r: number, c: number, what: Rune | Die | Charge): void;
  };
}

export type Zone = 'left' | 'vexa' | 'right';
/** A cut-in clip shown mid-fight in a slanted comic panel; the fight waits until it ends or is skipped. */
export type ComicMoment = 'boss' | 'half' | 'final';
export interface ComicPanel {
  /** The clip, any shape: the panel takes its shape, so all of it shows (inside the screen's room). */
  src: string;
  /** The host's own name for this clip, handed back through `onClip` (e.g. to show its subtitles). */
  id?: string;
  /**
   * When it plays, once per fight: 'boss' as the boss steps in for the second wave (Clash; the default there), 'half'
   * when the boss first drops to half health (the classic fight's only moment), 'final' on the blow that wins, before
   * the victory card.
   */
  when?: ComicMoment;
  /** The caption box in the panel's corner. */
  caption?: string;
  /** The sound word that pops on the panel, and when (seconds into the clip). */
  sfx?: string;
  sfxAt?: number;
  /** Play the clip's own sound (default true; never when the fight is muted). */
  sound?: boolean;
  /** Fill the screen, straight, in place of the slanted panel (an enemy's phase cut). */
  full?: boolean;
}
/** A cut-in clip as it plays: the host follows `video.currentTime` for its own overlays. */
export interface PlayingClip {
  id?: string;
  video: HTMLVideoElement;
}
export type FigureFraming = 'auto' | 'full' | 'close';
type Die = 'd20' | 'd20a';
interface Tile {
  id: number;
  type: CellType;
  el: HTMLDivElement;
  rune: Rune;
  /** A lightning rune: clears its column (bolt), its row (row) or the 3x3 around it (storm) when matched. */
  charge?: Charge;
}
export interface Foe extends FoeRules {
  max: number;
  cd: number;
  burn: number;
  alive: boolean;
  enraged: boolean;
  next: 'lash' | 'hex';
  /** Clash: the enemy's charge (percent), the matches that hit it this turn, and its definition. */
  mana: number;
  hits: number;
  def?: EnemyDef;
  /** Clash: her first self (after difficulty), her phases in order, and how many she has reached. */
  base?: EnemyDef;
  phases?: EnemyPhase[];
  phase?: number;
  /** Clash: her armor pieces' health, in the order they break, over her own (taken first), and each piece's full. */
  armor: number[];
  armorMax: number[];
}
export interface State {
  hp: number;
  maxHp: number;
  armor: number;
  charge: Record<HeroId, number>;
  moves: number;
  lock: Zone | null;
  busy: boolean;
  over: boolean;
  queue: [string, string][];
  foes: Record<Zone, Foe>;
  /** Blade matches left that strike harder (Fury Draught). */
  fury: number;
  /** Clash: the wave fighting now, from 1. */
  wave: number;
  /** Clash: each hero's own health (2026-12-16, Hadar: "splitting the HP between the heroes. one dies the rest continue
   * on alone"); `hp` / `maxHp` are their sums. */
  hh: Partial<Record<HeroId, number>>;
  hhMax: Partial<Record<HeroId, number>>;
  /** Clash: the hero each enemy hit last, so she picks another next time. */
  lastTarget: Partial<Record<Zone, HeroId>>;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  size: number;
  col: string;
  drag: number;
  grav: number;
  grow: number;
  ring?: boolean;
}
interface Slash {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bow: number;
  t: number;
  life: number;
  scale: number;
  glow: string;
}
/** A lightning bolt: a jagged path that re-forks every few frames while it fades. */
interface Bolt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** How far the path wanders, as a share of its length. */
  jag: number;
  /** Width of the strokes. */
  w: number;
  life: number;
  decay: number;
  forks: number;
  paths: [number, number][][];
  n: number;
}
/** A soft wash of light over part of the board (the column or the 3x3 a charged rune clears). */
interface Wash {
  x: number;
  y: number;
  w: number;
  h: number;
  life: number;
  decay: number;
}
interface Wall {
  t: number;
  life: number;
  y: number;
  fade?: boolean;
}
interface Orb {
  x: number;
  y: number;
  r: number;
  col: string;
  seed: number;
}
/** A fading copy of a flying rune (its trail), drawn on the particle canvas. */
interface Ghost {
  img: HTMLImageElement;
  x: number;
  y: number;
  size: number;
  life: number;
  decay: number;
}
interface Arrow {
  t: number;
  big: boolean;
  trail: [number, number][];
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
}
/** What a big match leaves where its runes met: the golden d20 (a 5) or a lightning rune (a 4). */
interface Spawn {
  at: number;
  rune: Rune;
  die?: Die;
  charge?: Charge;
}

const ZONES: Zone[] = ['left', 'vexa', 'right'];
const FIRE = ['rgba(255,170,60,1)', 'rgba(255,110,30,1)', 'rgba(255,220,120,1)', 'rgba(255,70,20,1)'];
const STEEL = ['rgba(220,235,255,1)', 'rgba(140,185,255,1)', 'rgba(255,230,170,1)'];
const COL: Record<Rune | 'skull', string[]> = {
  blade: STEEL,
  ember: FIRE,
  ruby: ['rgba(255,60,80,1)', 'rgba(255,150,170,1)', 'rgba(200,20,50,1)'],
  ward: ['rgba(120,190,255,1)', 'rgba(255,220,140,1)', 'rgba(200,230,255,1)'],
  vial: ['rgba(110,230,120,1)', 'rgba(200,255,160,1)', 'rgba(60,200,90,1)'],
  skull: ['rgba(170,90,255,1)', 'rgba(120,60,200,1)', 'rgba(220,170,255,1)'],
};
/** The strong colour of each rune's attack trail. */
const TRAIL: Record<Rune, string> = {
  blade: '#bcd8ff',
  ember: '#ff6a12',
  ruby: '#ff2448',
  ward: '#2f86ff',
  vial: '#3ee050',
};
// a small lightning mark on a charged rune: an upright bolt (column), a lying one (row) or a bolt in a ring (area)
const RUNE_PLURAL: Record<Rune, string> = {
  blade: 'blades',
  ward: 'shields',
  ember: 'embers',
  vial: 'vials',
  ruby: 'rubies',
};
const BOLT_BADGE =
  '<path d="M12 1l-3 4h2v3l-3 5h3l-2 6 6-8h-3l2-4h-2V5h2z" fill="#fff"/><path d="M12 23l-3-3h6z" fill="#cfefff"/>';
const CHARGE_BADGE: Record<Charge, string> = {
  bolt: `<svg viewBox="0 0 24 24" aria-hidden="true">${BOLT_BADGE}</svg>`,
  row: `<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(90 12 12)">${BOLT_BADGE}</g></svg>`,
  storm:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#cfefff" stroke-width="2"/><path d="M13 4l-5 9h3l-1 7 5-9h-3z" fill="#fff"/></svg>',
  // Clash: the cross rune of a match of 4 and the shard of a match of 5
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" fill="#fff" stroke="#7a4a12" stroke-width="1.2"/></svg>',
  shard:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l7 9-7 13-7-13z" fill="#fff4c8" stroke="#7a4a12" stroke-width="1.2"/><path d="M5 10h14M12 1l-3 9 3 13 3-13z" fill="none" stroke="#c98a2a" stroke-width="1"/></svg>',
};
const esc = (t: string) =>
  t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
const isDie = (t: CellType | null): t is Die => t === 'd20' || t === 'd20a';
const strikes = (t: CellType): t is 'blade' | 'ember' | 'ruby' => t === 'blade' || t === 'ember' || t === 'ruby';
const num = (v: string | number) => Number(v);

/** The comic panel's markup, made once at mount so the clip is loaded before she drops to half. */
function mountComic(app: HTMLElement, c: ComicPanel) {
  const el = document.createElement('div');
  el.className = c.full ? 'er-comic er-comic-full' : 'er-comic';
  el.hidden = true;
  el.innerHTML = `<div class="er-comic-dim"></div><div class="er-comic-burst"></div>
    <div class="er-comic-panel"><div class="er-comic-ink"><div class="er-comic-art">
      <video class="er-comic-video" playsinline preload="auto" src="${esc(c.src)}"></video><div class="er-comic-dots"></div>
    </div></div>${c.caption ? `<div class="er-comic-cap">${esc(c.caption)}</div>` : '<div class="er-comic-cap" hidden></div>'}
    <div class="er-comic-sfx">${esc(c.sfx ?? '')}</div></div>
    <button type="button" class="er-comic-skip">Skip ›</button>`;
  app.appendChild(el);
  const q = <T extends Element = HTMLElement>(s: string) => el.querySelector(s) as T;
  // the panel takes the clip's own shape, so the whole clip shows (2026-12-20, Ayalon: a tall clip was cut too much)
  const video = q<HTMLVideoElement>('.er-comic-video');
  const shape = () => {
    if (video.videoWidth && video.videoHeight)
      el.style.setProperty('--er-comic-ar', String(video.videoWidth / video.videoHeight));
  };
  video.addEventListener('loadedmetadata', shape);
  shape();
  return {
    el,
    dim: q('.er-comic-dim'),
    burst: q('.er-comic-burst'),
    panel: q('.er-comic-panel'),
    video: q<HTMLVideoElement>('.er-comic-video'),
    cap: q('.er-comic-cap'),
    sfx: q('.er-comic-sfx'),
    skip: q<HTMLButtonElement>('.er-comic-skip'),
  };
}

/** Clash: three enemies over the board, each with its card (name, element, health, charge) over its figure. */
/** The test bench's buttons (2026-12-17, Ayalon: "a test mode to check only the mode changes for a boss and the new
 * animations"): her moves, and a button per phase that drops her health to its mark and plays the change. */
function testPanel(e: EnemyDef) {
  const marks = phaseOrder(e.phases);
  const mv = (id: EnemyMove | 'idle', label: string) =>
    `<button type="button" data-test-move="${id}">${label}</button>`;
  return `<div class="er-test" role="group" aria-label="Test ${esc(e.name)}">
    <div class="er-test-h"><b>TEST</b> <span class="er-test-name">${esc(e.name)}</span><span class="er-test-hp"></span></div>
    <div class="er-test-row"><span>Moves</span>${mv('idle', 'Idle')}${mv('hit', 'Hit')}${mv('attack', 'Attack')}${mv('falls', 'Falls')}</div>
    <div class="er-test-row"><span>Phases</span><button type="button" data-test-phase="0">Start · 100%</button>${marks
      .map(
        (p, i) =>
          `<button type="button" data-test-phase="${i + 1}">${Math.round(p.at * 100)}% · ${esc(p.name ?? `Phase ${i + 2}`)}</button>`,
      )
      .join('')}</div>
  </div>`;
}

/** Which enemy the test bench shows: Hadar's slots ('left' / 'right' the first wave's first / last, 'boss' the first
 * boss wave's, else the last wave's), or an index into every enemy of every wave, in order. */
export type TestPick = 'left' | 'boss' | 'right' | number;
export function testEnemyOf(waves: readonly ClashWave[], t: TestPick): EnemyDef {
  if (typeof t === 'number') {
    const all = waves.flatMap((w) => w.enemies);
    return all[Math.max(0, Math.min(all.length - 1, t))];
  }
  if (t === 'left') return waves[0].enemies[0];
  if (t === 'right') return waves[0].enemies[waves[0].enemies.length - 1];
  return (waves.find((w) => w.boss) ?? waves[waves.length - 1]).enemies[0];
}

/** The zones a wave of `n` enemies stands in, left to right. */
export function zonesOf(n: number): Zone[] {
  return n <= 1 ? ['vexa'] : n === 2 ? ['left', 'right'] : ['left', 'vexa', 'right'];
}

/** The intro card's line on the waves. */
function waveRule(waves: readonly ClashWave[]) {
  const n = waves.length;
  const words = ['', 'One', 'Two', 'Three', 'Four'];
  const cols = (k: number) =>
    k === 1
      ? 'one enemy over five columns'
      : k === 2
        ? 'two enemies, three columns each'
        : 'three enemies over 2, 3 and 2 columns';
  if (n === 1) return `One wave: ${cols(waves[0].enemies.length)}.`;
  const boss = waves.findIndex((w) => w.boss);
  return `${words[n] ?? n} waves, each stepping in when the last one falls: first ${cols(waves[0].enemies.length)}${
    boss > 0 ? `; the boss comes in wave ${boss + 1}` : ''
  }.`;
}

/** One enemy's pod: her card (name, element, health, charge) over her figure, over the columns `span`. */
/** Clash's share of the width for the board and the hero cards, and the least share of the height for the enemies */
const CLASH_BOARD = 0.96;
const CLASH_STAGE = 0.42;

function podHtml(e: EnemyDef, k: Zone, span: [number, number] | null) {
  const art = e.figure ?? e.portrait;
  const sp = e.sprite;
  // an animated sheet: a canvas of the frame's shape, drawn frame by frame from the cut sheet (sprites.ts)
  // a still picture (one frame) doesn't step; its shape is measured once it loads when the host didn't give it
  const cols = sp?.cols ?? 1,
    rows = sp?.rows ?? 1,
    still = cols * rows === 1 ? ' er-ce-still' : '';
  // her armor pieces over the sprite (their boxes are in percent of the sprite frame); the outer ones, which break
  // first, on top
  const n = sp?.armor?.length ?? 0;
  const armor = (sp?.armor ?? [])
    .map(
      (a, i) =>
        `<div class="er-ce-armor-pc" data-pc="${i}" style="z-index:${n - i};left:${a.box[0]}%;top:${a.box[1]}%;width:${a.box[2]}%;height:${a.box[3]}%;--n:${a.frames};background-image:url('${esc(a.src)}')"></div>`,
    )
    .join('');
  const sheet = (cls: string) =>
    sp
      ? `<div class="er-ce-sprite ${cls}${still}" style="--sp-ar:${sp.aspect ?? 1}"${cls === 'er-ce-img' ? ` role="img" aria-label="${esc(e.name)}"` : ''}><canvas></canvas>${cls === 'er-ce-img' ? armor : ''}</div>`
      : '';
  const body = sp
    ? `${sheet('er-ce-img')}${sheet('er-ce-flash')}`
    : e.figure
      ? `<img class="er-ce-img" src="${esc(e.figure)}" alt="${esc(e.name)}">${
          e.figureHurt ? `<img class="er-ce-hurt" src="${esc(e.figureHurt)}" alt="">` : ''
        }<img class="er-ce-flash" src="${esc(e.figure)}" alt="">`
      : art
        ? `<img class="er-ce-img er-ce-portrait" src="${esc(art)}" alt="${esc(e.name)}"><img class="er-ce-flash er-ce-portrait" src="${esc(art)}" alt="">`
        : `<div class="er-ce-img er-ce-sigil"><img src="${IMG[e.element]}" alt="${esc(e.name)}"></div><div class="er-ce-flash"></div>`;
  // where she stands: over her columns (a wave splits the seven by how many stand in it)
  const [a, b] = span ?? [0, 0];
  const style = [
    `left:calc(100% * ${a} / 7)`,
    `width:calc(100% * ${b - a + 1} / 7)`,
    sp?.base ? `--sp-base:${sp.base}` : '',
  ]
    .filter(Boolean)
    .join(';');
  const wide = b - a + 1 >= 5 ? ' er-ce-wide' : '';
  return `<div class="er-ce er-el-${e.element}${sp ? ' er-ce-sp' : ''}${wide}" data-foe="${k}" style="${style}"${span ? '' : ' hidden'} role="button" aria-label="${esc(e.name)}: aim powers here">
    <div class="er-ce-ring"></div>
    <div class="er-ce-fig"><div class="er-ce-body">${body}</div></div>
    <div class="er-ce-card">
      <div class="er-ce-top"><span class="er-ce-el" title="${FACTION_NAME[FACTION[e.element]]}: ${RUNE_PLURAL[beatenBy(e.element)]} hit hard${RUNES.filter(
        (r) => affinity(r, e.element) === 'weak',
      )
        .map((r) => `, ${RUNE_PLURAL[r]} are weak`)
        .join(
          '',
        )}"><img src="${IMG[e.element]}" alt="${e.element}"></span><span class="er-ce-name">${esc(e.name)}</span><span class="er-ce-cd" title="Turns until she attacks">${e.every}</span></div>
      ${e.armor?.length ? '<div class="er-ce-arm" title="Armor: the piece being hit, and the pieces left"><i></i><span class="er-num"></span><span class="er-ce-pips"></span></div>' : ''}<div class="er-bar er-ce-hp"><b></b><i></i><span class="er-num"></span></div>
      <div class="er-ce-mana"><i></i></div>
      <div class="er-ce-chips"><span class="er-ce-burn" hidden></span><span class="er-ce-rage" hidden>Enraged</span></div>
    </div>
  </div>`;
}

/** Clash: the enemies stand over the board in waves; their pods are made per wave (`setupWave`). */
function clashStage(o: ControllerOptions, CL: ClashRules) {
  const bg = o.stageImage && !o.background ? `<img class="er-backdrop" src="${esc(o.stageImage)}" alt="">` : '';
  const boss = CL.waves.slice(1).some((w) => w.boss);
  const skip =
    o.skipToBoss && o.testEnemy == null && CL.waves.length > 1
      ? `<button class="er-skip-btn" aria-label="${boss ? 'Skip to the boss fight' : 'Skip to the last wave'}">${boss ? 'Skip to boss' : 'Skip to last wave'} ⏭</button>`
      : '';
  return `${bg}<div class="er-floor"></div><div class="er-shade"></div>
    <div class="er-bossbar" hidden></div>
    <div class="er-cx"></div>
    ${o.devTools ? '<div class="er-tools"><button class="er-charge-btn" aria-label="Charge the whole party (test)" title="Charge the party (test)">⚡</button><button class="er-restart-btn" aria-label="Restart fight">↻</button></div>' : ''}
    ${skip}
    ${o.testEnemy != null ? testPanel(testEnemyOf(CL.waves, o.testEnemy)) : ''}
    <div class="er-lockhint">Tap an enemy to aim your heroes' powers at her</div>`;
}

function markup(o: ControllerOptions) {
  const E = esc(o.enemyName),
    F = o.rules.foes;
  const CL = o.rules.clash;
  const fig = o.enemyFigure;
  const figure = fig
    ? `<img class="er-backdrop" src="${esc(o.stageImage ?? o.enemyImage)}" alt="">
    <div class="er-floor"></div>
    <div class="er-aura"></div>
    <div class="er-fig"><div class="er-fig-body"><img class="er-fig-img" src="${esc(fig)}" alt="${E}">${
      o.enemyFigureHurt ? `<img class="er-fig-hurt" src="${esc(o.enemyFigureHurt)}" alt="">` : ''
    }<img class="er-fig-flash" src="${esc(fig)}" alt=""></div></div>`
    : `<img class="er-boss" src="${esc(o.enemyImage)}" alt="${E}">
    <div class="er-boss-flash"></div>`;
  const stageHtml = CL
    ? clashStage(o, CL)
    : `${figure}
    <div class="er-shade"></div>
    <div class="er-bossbar${o.devTools ? '' : ' er-few-tools'}">
      <div class="er-hpbar er-vexa-bar" role="meter" aria-label="${E}'s health"><div class="er-hpch"><b></b><i style="background-image:url('${hpFillImg}')"></i></div><img class="er-hpfr" src="${hpFrameImg}" alt=""><span class="er-num"></span></div>
      <div class="er-row er-intent-row"><div class="er-next"><img class="er-next-fr" src="${intentFrameImg}" alt=""><span class="er-cd er-vexa-cd">3</span><div class="er-next-txt"><b class="er-next-name"></b><span class="er-intent"></span></div></div><span class="er-chip er-warded">Warded</span><span class="er-chip er-enraged" hidden>Enraged</span><span class="er-chip er-burn er-vexa-burn" hidden></span></div>
    </div>
    ${o.devTools ? '<div class="er-tools"><button class="er-charge-btn" aria-label="Charge the whole party (test)" title="Charge the party (test)">⚡</button><button class="er-restart-btn" aria-label="Restart fight">↻</button></div>' : ''}
    <div class="er-lockhint">Tap a ward or ${E} to aim every rune at it</div>
    <div class="er-lanes">
      <div class="er-vexa-mark" aria-label="Aim at ${E}"><div class="er-reticle"></div></div>
      <div class="er-pod" data-foe="left" aria-label="${esc(F.left.name)}"><div class="er-stone">ᚦ<span class="er-cd">3</span><span class="er-burnb"></span></div><div class="er-bar"><b></b><i></i></div><div class="er-label">${esc(F.left.name)}</div></div>
      <div class="er-pod" data-foe="right" aria-label="${esc(F.right.name)}"><div class="er-stone">ᛉ<span class="er-cd">4</span><span class="er-burnb"></span></div><div class="er-bar"><b></b><i></i></div><div class="er-label">${esc(F.right.name)}</div></div>
    </div>`;
  return `<div class="er-app${CL ? ' er-clash' : ''}${o.background ? ' er-has-bg' : ''}"${o.background ? ` style="--er-bg:url('${esc(o.background)}')"` : ''}>
  <div class="er-stage${fig && !CL ? ' er-has-fig' : ''}">
    ${stageHtml}
  </div>
  <div class="er-combo-wrap"><div class="er-combo"></div></div>
  <div class="er-board-wrap"><img class="er-board-frame" src="${boardFrameImg}" alt=""><div class="er-board"><div class="er-slots"></div></div><div class="er-touch"></div></div>
  <div class="er-hero">
    <div class="er-party-top"><span class="er-hero-name">Party</span><div class="er-bar er-hero-bar"><img class="er-barfr" src="${barFrameImg}" alt=""><div class="er-barch"><b></b><i></i></div><span class="er-num"></span></div><span class="er-armor"></span></div>
    <div class="er-party"></div>
  </div>
  <div class="er-dice"></div>
  <div class="er-throw-hint"></div>
  <div class="er-red-flash"></div>
  <div class="er-fx"></div>
  <canvas class="er-pfx"></canvas>
  <div class="er-aim"></div>
  <div class="er-cutin"><div class="er-dim"></div><div class="er-band"><div class="er-lines"></div></div><img class="er-cut-hero" alt=""><div class="er-title"></div><div class="er-who"></div><div class="er-flash"></div></div>
  <div class="er-banner"></div>
  <div class="er-overlay" hidden></div>
  <div class="er-foe" hidden>
    <div class="er-foe-art"><img class="er-foe-img" alt=""></div>
    <div class="er-foe-plate">
      <div class="er-f-eye">BLOCKS YOUR PATH</div>
      <div class="er-f-name"></div>
      <div class="er-f-title"></div>
      <div class="er-f-hp"><i></i><span></span></div>
      <div class="er-f-row">
        <div class="er-f-stat"><small class="er-f-s1"></small><b class="er-f-v1"></b></div>
        <div class="er-f-stat"><small>ACTS EVERY</small><b class="er-f-every"></b></div>
      </div>
      <div class="er-f-moves"></div>
      <div class="er-f-rage"></div>
    </div>
    <div class="er-f-skip">TAP TO SKIP</div>
  </div>
</div>`;
}

export function mountBattle(root: HTMLElement, o: ControllerOptions): BattleHandle {
  const N = o.rules,
    WARDS = N.wards,
    CL = N.clash,
    HEROES = o.heroes,
    E = esc(o.enemyName);
  const rng = createRng(o.seed);
  const rand = (n: number) => pick(rng, n); // game decisions
  const rnd = (n: number) => Math.floor(Math.random() * n); // looks only
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prevScale = gsap.globalTimeline.timeScale();
  if (reduce) gsap.globalTimeline.timeScale(3);
  const sheets = createSheets(reduce);

  root.classList.add('er-root');
  root.innerHTML = markup(o);
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector(s) as T;
  const app = $('.er-app'),
    stage = $('.er-stage'),
    FIG = !!o.enemyFigure && !CL,
    // the test bench: only her, alone in one wave, in the middle
    TEST: Zone | undefined = CL && o.testEnemy != null ? 'vexa' : undefined,
    WAVES: ClashWave[] = CL ? (TEST ? [{ enemies: [testEnemyOf(CL.waves, o.testEnemy!)] }] : CL.waves) : [],
    figImg = FIG ? $<HTMLImageElement>('.er-fig-img') : null,
    figHurt = root.querySelector<HTMLElement>('.er-fig-hurt'),
    bossbar = $('.er-bossbar'),
    boardWrap = $('.er-board-wrap'),
    boardFrame = $('.er-board-frame'),
    redFlash = $('.er-red-flash'),
    board = $('.er-board'),
    // takes the board's touches: the board and a margin round it (layout), so a finger that lands a little above
    // the top row still moves a rune
    pad = $('.er-touch'),
    slots = $('.er-slots'),
    fx = $('.er-fx'),
    heroBox = $('.er-hero'),
    heroBar = $('.er-hero-bar'),
    aim = $('.er-aim'),
    overlay = $('.er-overlay'),
    lockhint = $('.er-lockhint');
  // Clash: the pods are made per wave (setupWave); the classic fight's are in the markup
  let pods: Record<Zone, HTMLElement> = CL
    ? ({} as Record<Zone, HTMLElement>)
    : {
        left: $('.er-pod[data-foe=left]'),
        right: $('.er-pod[data-foe=right]'),
        vexa: $('.er-vexa-mark'),
      };
  // the one in the middle (Clash) or Vexa: refreshed as each wave's pods are made
  let boss: HTMLElement = CL ? stage : FIG ? $('.er-fig') : $('.er-boss'),
    bossFlash: HTMLElement = CL ? stage : FIG ? $('.er-fig-flash') : $('.er-boss-flash');
  const muted = !!o.muted;
  const comic = o.comicPanel ? mountComic(app, o.comicPanel) : null;
  // each phase's clip, made at mount too so it is loaded when she gets there (by her first self, then phase)
  const phaseCuts = new Map<EnemyDef, Map<number, { els: ReturnType<typeof mountComic>; cfg: ComicPanel }>>();
  for (const e of WAVES.flatMap((w) => w.enemies))
    phaseOrder(e.phases).forEach((p, n) => {
      if (!p.cut?.src) return;
      if (!phaseCuts.has(e)) phaseCuts.set(e, new Map());
      phaseCuts.get(e)!.set(n, { els: mountComic(app, p.cut), cfg: p.cut });
    });
  /** Phase changes waiting for the next pause, in the order they were reached. */
  const phaseDue: [Zone, number][] = [];
  let comicDue = false,
    comicShown = false,
    afterComic: (() => void) | null = null;
  /** The panel's moment: the classic fight has only 'half'; Clash defaults to the boss stepping in. */
  const comicWhen: ComicMoment | null = !o.comicPanel
    ? null
    : !CL
      ? o.comicPanel.when === 'final'
        ? 'final'
        : 'half'
      : (o.comicPanel.when ?? 'boss');
  /** Queue the panel for this moment (it plays at the next pause for banners, before them). */
  const cueComic = (m: ComicMoment) => {
    if (comicWhen !== m || comicShown || TEST) return false;
    comicShown = comicDue = true;
    return true;
  };
  let S!: State;
  let grid: (Tile | null)[][] = [];
  let s = 56,
    uid = 0,
    sel: number | null = null,
    dead = false;

  /* ---------- timers that stop with the fight ---------- */
  const timers = new Set<number>();
  function later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!dead) fn();
    }, ms);
    timers.add(id);
  }
  // on GSAP's clock, so the fight's pauses follow its time scale (the reduced-motion speed-up, the shatter slow-down)
  const calls = new Set<gsap.core.Tween>();
  const wait = (ms: number) =>
    new Promise<void>((r) => {
      const t = gsap.delayedCall(ms / 1000, () => {
        calls.delete(t);
        if (!dead) r();
      });
      calls.add(t);
    });
  /** Waits (up to `max` ms) until a picture is decoded, so showing it leaves no empty frame. */
  const decoded = (src: string, max = 400) => {
    const im = new Image();
    im.src = src;
    return Promise.race([
      im.decode?.().catch(() => undefined) ?? Promise.resolve(),
      new Promise<void>((r) => window.setTimeout(r, max)),
    ]);
  };
  /** Waits until what was just changed on the page has been painted (two animation frames). */
  const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  const tw = (t: gsap.TweenTarget, v: gsap.TweenVars) =>
    new Promise<void>((r) => {
      gsap.to(t, {
        ...v,
        onComplete: () => {
          if (!dead) r();
        },
      });
    });

  /* ---------- sound (tiny synth) ---------- */
  // The host's context when it gave one: it was woken by the taps that led here, so the fight's first sounds
  // play. Else our own, made now and woken by the first touch anywhere on the page (a browser only lets a
  // context start inside a tap, and the old one woke on the board alone, so the fight could start silent).
  const hostAc = o.audioContext && o.audioContext.state !== 'closed' ? o.audioContext : null;
  let ac: AudioContext | null = hostAc;
  const outNode = (): AudioNode => (hostAc && o.audioOut ? o.audioOut : ac!.destination);
  if (!ac && !muted) {
    try {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) ac = new Ctx();
    } catch {
      ac = null;
    }
  }
  /** Wakes the context (suspended, or 'interrupted' on iOS after a call or the lock screen); safe outside a tap. */
  function audio() {
    if (ac && ac.state !== 'running' && ac.state !== 'closed') void ac.resume().catch(() => {});
  }
  // any touch, click or key on the page wakes it, captured before the fight's own handlers can stop it
  const WAKE = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
  const wake = () => audio();
  if (ac && !muted) {
    WAKE.forEach((t) => window.addEventListener(t, wake, { capture: true, passive: true }));
    audio();
  }
  function tone(f: number, d = 0.12, type: OscillatorType = 'triangle', v = 0.12, slide = 0) {
    if (muted || !ac) return;
    const t = ac.currentTime,
      osc = ac.createOscillator(),
      g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + d);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(g).connect(outNode());
    osc.start(t);
    osc.stop(t + d);
  }
  function thud(v = 0.25) {
    if (muted || !ac) return;
    const t = ac.currentTime,
      len = 0.18,
      b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = ac.createBufferSource(),
      g = ac.createGain(),
      f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    src.buffer = b;
    g.gain.value = v;
    src.connect(f).connect(g).connect(outNode());
    src.start(t);
    tone(70, 0.2, 'sine', v * 0.8, 0.5);
  }

  /* ---------- helpers ---------- */
  const type = (r: number, c: number): CellType | null =>
    r >= 0 && r < ROWS && c >= 0 && c < COLS && grid[r][c] ? grid[r][c]!.type : null;
  const tile = (r: number, c: number) => grid[r][c] as Tile;
  const types = (): TypeGrid => grid.map((row) => row.map((t) => (t ? t.type : null)));
  const findGroups = () => findTypeGroups(types());
  const hasMoves = () => typeHasMoves(types());
  /** The hero a rune charges, if they're in this fight. */
  const heroOf = (t: Rune) => HEROES.find((h) => h.rune === t);
  /** Clash: the runes a hero in the party fights with (any other rune hits for `unfieldedAtk`). */
  const FIELDED_ALL = new Set<Rune>(HEROES.map((h) => h.rune));
  const up = (h: HeroDef) => !CL || (S.hh[h.id] ?? 0) > 0;
  /** The runes whose hero still fights (Clash: a fallen hero's runes hit for 1, like a hero who isn't in the party). */
  const FIELDED = { has: (t: Rune) => (CL ? HEROES.some((h) => h.rune === t && up(h)) : FIELDED_ALL.has(t)) };
  /** Clash: the board drops upward. */
  const UP = !!CL;
  /**
   * Boxes read once per frame (2026-12-17, laggy hits): every rune in a volley asked the app, board and stage for
   * their boxes again, and each ask after a DOM change forced a layout. Within one frame they don't change (a shake
   * moves the app and everything in it alike, and all points here are relative to the app).
   */
  const rectCache = new Map<Element, DOMRect>();
  let rectFrame = -1;
  function rectOf(el: Element): DOMRect {
    const f = gsap.ticker.frame;
    if (f !== rectFrame) {
      rectFrame = f;
      rectCache.clear();
    }
    let r = rectCache.get(el);
    if (!r) rectCache.set(el, (r = el.getBoundingClientRect()));
    return r;
  }
  function appXY(el: Element): [number, number] {
    const a = rectOf(app),
      b = el.getBoundingClientRect();
    return [b.left - a.left + b.width / 2, b.top - a.top + b.height / 2];
  }
  function cellXY(r: number, c: number): [number, number] {
    const a = rectOf(app),
      b = rectOf(board);
    return [b.left - a.left + (c + 0.5) * s, b.top - a.top + (r + 0.5) * s];
  }

  /* ---------- board ---------- */
  function dieHTML(t: Die, rune: Rune, size: number) {
    // Ayalon's die art (2026-11-26): silver for a match of 4, gold for the golden die of a match of 5
    return `<div class="er-die ${t === 'd20a' ? 'er-adv' : ''}" style="--s:${size}"><img class="er-die-img" src="${t === 'd20a' ? dieGoldImg : dieSilverImg}" alt=""><span class="er-dn">${t === 'd20a' ? '' : '10'}</span></div><img class="er-dr" src="${IMG[rune]}" alt="">`;
  }
  function makeTile(t: CellType, r: number, c: number, rune: Rune = 'ruby', charge?: Charge): Tile {
    const el = document.createElement('div');
    el.className = 'er-tile er-t-' + t + (charge ? ' er-charged er-ch-' + charge : '');
    el.style.width = el.style.height = s + 'px';
    if (isDie(t))
      el.innerHTML =
        // the silver d10 stays plain (Ayalon: "more simpler"); the gold d20 keeps its rays and halo
        (t === 'd20a' ? '<div class="er-rays"></div><div class="er-halo"></div>' : '') +
        (charge ? '<span class="er-zap"></span>' : '') +
        dieHTML(t, rune, s) +
        (charge ? `<span class="er-chg">${CHARGE_BADGE[charge]}</span>` : '');
    else
      el.innerHTML =
        (charge ? '<span class="er-zap"></span>' : '') +
        `<img src="${IMG[t]}" alt="">` +
        (charge ? `<span class="er-chg">${CHARGE_BADGE[charge]}</span>` : '');
    board.appendChild(el);
    if (!building) gsap.set(el, { x: c * s, y: r * s });
    return { id: ++uid, type: t, el, rune, charge };
  }
  const chargedOnBoard = () => grid.reduce((n, row) => n + row.filter((t) => t?.charge && !isDie(t.type)).length, 0);
  /** Turns a rune on the board into a lightning rune (Storm Call). */
  function charge(r: number, c: number, ch: Charge) {
    const t = tile(r, c);
    t.el.remove();
    grid[r][c] = makeTile(t.type, r, c, t.rune, ch);
    gsap.from(grid[r][c]!.el, { scale: 1.6, opacity: 0, duration: 0.3 });
  }
  /** A whole board is being made: its runes are placed in one go after (see `buildBoard`). */
  let building = false;
  function buildBoard() {
    board.querySelectorAll('.er-tile').forEach((e) => e.remove());
    const g = newBoard(rng);
    // every rune goes on the page first and all are placed at once: placing each as it was made had the browser work
    // the page's styles out again 42 times over (GSAP reads an element's style before it first moves it)
    building = true;
    grid = g.map((row, r) => row.map((t, c) => makeTile(t!, r, c)));
    building = false;
    const cells = grid.flatMap((row, r) => row.map((t, c) => ({ el: t!.el, r, c })));
    gsap.set(
      cells.map((x) => x.el),
      // (all but unseen, not unseen: the browser then draws each rune once now, while the fight is still coming in,
      // and not in the deal's first frames)
      { x: (i: number) => cells[i].c * s, y: (i: number) => cells[i].r * s, opacity: 0.002 },
    );
  }
  // rune landing: squash from the bottom, spring back, a puff of its colour after a long fall
  function land(el: HTMLElement, dist: number, t: CellType, r: number, c: number) {
    gsap
      .timeline()
      .set(el, { transformOrigin: '50% 100%' })
      .to(el, { scaleY: 0.78, scaleX: 1.16, duration: 0.07, ease: 'power1.out' })
      .to(el, { scaleY: 1, scaleX: 1, duration: 0.45, ease: 'elastic.out(1,0.35)' })
      .set(el, { transformOrigin: '50% 50%' });
    const C = t in COL ? COL[t as Rune | 'skull'] : null;
    if (dist >= 1.5 && C) {
      const [x, y] = cellXY(r, c);
      for (let i = 0; i < 4; i++)
        emit({
          x: x + (Math.random() - 0.5) * s * 0.7,
          y: y + s * 0.4,
          vx: (Math.random() - 0.5) * 2.2,
          vy: -0.6 - Math.random() * 0.8,
          drag: 0.9,
          decay: 0.06,
          size: 1.5 + Math.random() * 2,
          col: C[i % C.length],
        });
    }
  }
  // a falling rune: gravity (slow start, fast end), stretched while it falls
  // (to a row, not a pixel: the board can be laid out again at another size while the rune is in the air)
  function fall(el: HTMLElement, row: number, dist: number, delay: number) {
    const dur = 0.13 + Math.sqrt(Math.max(0.2, dist)) * 0.12;
    gsap.fromTo(
      el,
      { scaleY: 1, scaleX: 1 },
      { scaleY: 1.08, scaleX: 0.95, duration: dur * 0.6, delay, ease: 'power1.in' },
    );
    return tw(el, { y: row * s, duration: dur, delay, ease: 'power2.in' }).then(
      () => void gsap.set(el, { y: row * s }),
    );
  }
  // the board deals in: slots light up from the middle, a gold line runs over the top, then the runes rain in column by column
  async function dealBoard() {
    // the slots pop in from the middle by a CSS animation (GSAP read each of the 42 slots' styles to start one, which
    // held the deal's first frame); each waits by how far it is from the middle
    const far = Math.hypot((COLS - 1) / 2, (ROWS - 1) / 2);
    ([...slots.children] as HTMLElement[]).forEach((el, i) => {
      const d = Math.hypot((i % COLS) - (COLS - 1) / 2, Math.floor(i / COLS) - (ROWS - 1) / 2);
      el.style.animationDelay = ((d / far) * 0.49).toFixed(3) + 's';
    });
    slots.classList.add('er-slots-in');
    later(() => slots.classList.remove('er-slots-in'), 1100);
    const b = board.getBoundingClientRect(),
      a = app.getBoundingClientRect();
    later(
      () =>
        slash(
          b.left - a.left,
          b.top - a.top + 2,
          b.right - a.left,
          b.top - a.top + 2,
          0,
          0.45,
          0.35,
          'rgba(255,190,90,0.55)',
          true,
        ),
      150,
    );
    tone(196, 0.5, 'triangle', 0.06, 2);
    await wait(320);
    // each column is set off on its own turn, when its first rune is due: starting all 42 falls in one go held a frame
    const column = (c: number) => {
      const jobs: Promise<void>[] = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        // Clash: the runes rise in from under the board (the board drops upward)
        const t = tile(r, c),
          start = UP ? (ROWS - 1) * s + s * (1.2 + r * 1.15) : -s * (1.2 + (ROWS - 1 - r) * 1.15),
          delay = (UP ? r : ROWS - 1 - r) * 0.05;
        gsap.set(t.el, { y: start, opacity: 1 });
        jobs.push(
          fall(t.el, r, Math.abs(r * s - start) / s, delay).then(() => {
            land(t.el, 2, t.type, r, c);
            if (r === 0) tone(330 + c * 40, 0.05, 'sine', 0.05);
          }),
        );
      }
      return Promise.all(jobs);
    };
    const jobs: Promise<unknown>[] = [];
    for (let c = 0; c < COLS; c++)
      jobs.push(
        wait(c * 60).then((): unknown => {
          if (!dead) return column(c);
        }),
      );
    await Promise.all(jobs);
  }
  /** A rune slides to a cell, and stands on it even if the board was laid out at another size meanwhile. */
  const slide = (el: HTMLElement, r: number, c: number) =>
    tw(el, { x: c * s, y: r * s, duration: 0.16 }).then(() => void gsap.set(el, { x: c * s, y: r * s }));
  function layout() {
    if (TEST) placeTest();
    // The board frame art: the grid's place in it, and how far the visible frame reaches past the grid (in cells).
    const FR = { left: 89 / 1312, top: 119 / 1199, w: 1133 / 1312, h: 969 / 1199 };
    const visW = (1226 / 1133) * COLS,
      above = (59 / 969) * ROWS,
      below = (87 / 969) * ROWS;
    // Clash (2026-12-25, Ayalon: "more space for the character ... decrease the team and the board"): the board (and
    // the hero cards, which span it) take CLASH_BOARD of the width, and the stage keeps CLASH_STAGE of the height.
    // 2026-12-26: "the board is too small now": the room comes from the low hero cards instead
    s = Math.floor((Math.min(app.clientWidth - 8, 480) * (CL ? CLASH_BOARD : 1)) / visW);
    // Clash: size the cards to the widest board first, so the room left for the board counts them
    if (CL) $('.er-party').style.width = s * COLS + 'px';
    // the stage keeps at least a third of the screen (170px minimum) so the enemy stays in view
    const room =
      app.clientHeight - heroBox.offsetHeight - Math.max(CL ? 200 : 170, app.clientHeight * (CL ? CLASH_STAGE : 0.33));
    if (room < s * (ROWS + above + below)) s = Math.max(34, Math.floor(room / (ROWS + above + below)));
    board.style.width = s * COLS + 'px';
    board.style.height = s * ROWS + 'px';
    // the board sits low: its frame's top reaches into the stage's floor, and the party follows right under it
    boardWrap.style.paddingBottom = Math.round(s * below - 12) + 'px';
    boardWrap.style.marginTop = '0px';
    const fw = (s * COLS) / FR.w;
    boardFrame.style.width = fw + 'px';
    boardFrame.style.left = board.offsetLeft - FR.left * fw + 'px';
    boardFrame.style.top = board.offsetTop - FR.top * (fw * (1199 / 1312)) + 'px';
    // the touch pad: the board and 0.42 of a cell round it (2026-12-26, Ayalon: "the health bar of the enemy is
    // blocking the finger" at the top row: her card ends 2px above it), less below, where the hero cards start
    const m = Math.round(s * 0.42),
      mb = Math.max(0, Math.min(m, Math.round(s * below - 12) - 2));
    pad.style.left = board.offsetLeft - m + 'px';
    pad.style.top = board.offsetTop - m + 'px';
    pad.style.width = s * COLS + 2 * m + 'px';
    pad.style.height = s * ROWS + m + mb + 'px';
    slots.style.gridTemplateColumns = `repeat(${COLS},1fr)`;
    if (!slots.children.length) for (let i = 0; i < COLS * ROWS; i++) slots.appendChild(document.createElement('div'));
    // Clash: the hero cards span the board's width (2026-12-16, Hadar: "make the heroes icons a bit bigger to fit the board")
    if (CL) $('.er-party').style.width = s * COLS + 'px';
    const lanes = $(CL ? '.er-cx' : '.er-lanes');
    lanes.style.width = s * COLS + 'px';
    lanes.style.marginLeft = -(s * COLS) / 2 + 'px';
    if (!CL) {
      pods.left.style.left = s * 1 + 'px';
      pods.right.style.left = s * 6 + 'px';
    }
    for (let r = 0; r < grid.length; r++)
      for (let c = 0; c < COLS; c++) {
        const t = grid[r][c];
        if (t) {
          t.el.style.width = t.el.style.height = s + 'px';
          gsap.set(t.el, { x: c * s, y: r * s });
          const d = t.el.querySelector<HTMLElement>('.er-die');
          if (d) d.style.setProperty('--s', String(s));
        }
      }
    if (FIG) placeFigure();
  }
  // The figure stands under the enemy's bars: full body when the stage has room, else cropped at the legs.
  function placeFigure() {
    const hud = bossbar.offsetTop + bossbar.offsetHeight;
    const room = stage.clientHeight - hud;
    const close = o.figureFraming === 'close' || (o.figureFraming !== 'full' && room < 140);
    stage.classList.toggle('er-close', close);
    stage.style.setProperty('--hud', hud + 'px');
    if (!figImg || !figImg.naturalWidth) return;
    // Aim at her body: the tap target covers the visible part of the figure.
    const lanes = $('.er-lanes').getBoundingClientRect(),
      st = stage.getBoundingClientRect(),
      im = figImg.getBoundingClientRect();
    const top = Math.max(im.top, st.top + hud - 20),
      bottom = Math.min(im.bottom, st.bottom - 40);
    const h = Math.max(80, bottom - top),
      w = Math.max(110, Math.min(im.width * 0.8, 220));
    Object.assign(pods.vexa.style, {
      top: top - lanes.top + 'px',
      height: h + 'px',
      width: w + 'px',
      marginLeft: -w / 2 + 'px',
    });
  }
  figImg?.addEventListener('load', () => {
    if (!dead) layout();
  });
  function swapData(a: number, b: number) {
    const [r1, c1] = rc(a),
      [r2, c2] = rc(b);
    const t = grid[r1][c1];
    grid[r1][c1] = grid[r2][c2];
    grid[r2][c2] = t;
  }
  async function reshuffle() {
    banner('No moves', 'The runes reshape');
    await wait(600);
    do {
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          const t = grid[r][c];
          if (t && isRune(t.type)) {
            const nt = pickRune(types(), r, c, rng);
            if (nt !== t.type) {
              t.el.remove();
              grid[r][c] = makeTile(nt, r, c);
              gsap.from(tile(r, c).el, { scale: 0, duration: 0.3, delay: Math.random() * 0.2 });
            }
          }
        }
    } while (!hasMoves() || findGroups().length);
    await wait(400);
  }
  async function collapse() {
    const jobs: { t: Tile; r: number; c: number; dist: number; order: number }[] = [];
    // Clash (2026-12-16, Hadar: "flip the drop direction of the board. pieces move up when new ones drop"): runes
    // slide up to fill the gaps and new ones rise from under the board; otherwise they fall from above.
    const inc = UP ? 1 : -1,
      first = UP ? 0 : ROWS - 1,
      edge = UP ? ROWS : -1;
    const fresh = (r: number, c: number) =>
      makeTile(
        RUNES[rand(RUNES.length)],
        r,
        c,
        'ruby',
        (CL ? null : spawnCharge(rng, chargedOnBoard(), o.lightningChance, N.lightningMax ?? LIGHTNING.max)) ??
          undefined,
      );
    for (let c = 0; c < COLS; c++) {
      let w = first,
        order = 0;
      for (let r = first; r !== edge; r += inc)
        if (grid[r][c]) {
          if (w !== r) {
            const t = tile(r, c);
            grid[w][c] = t;
            grid[r][c] = null;
            jobs.push({ t, r: w, c, dist: Math.abs(w - r), order: order++ });
          }
          w += inc;
        }
      for (let r = w, n = 0; r !== edge; r += inc, n++) {
        // new runes wait just past the board's edge (it clips them) in a loose stack
        const t = fresh(r, c),
          startY = UP ? (ROWS + n * 1.12 + 0.15) * s : (r - w - 1) * s * 1.12 - s * 0.15;
        gsap.set(t.el, { y: startY });
        grid[r][c] = t;
        jobs.push({ t, r, c, dist: Math.abs(r * s - startY) / s, order: order++ });
      }
    }
    if (!jobs.length) return;
    const landed = new Set<number>();
    await Promise.all(
      jobs.map((j) =>
        fall(j.t.el, j.r, j.dist, j.order * 0.035 + j.c * 0.012).then(() => {
          land(j.t.el, j.dist, j.t.type, j.r, j.c);
          if (!landed.has(j.c)) {
            landed.add(j.c);
            tone(200 + j.c * 25, 0.05, 'sine', 0.04);
          }
        }),
      ),
    );
    await wait(90);
  }

  /* ---------- targets ---------- */
  // Clash: a fallen enemy's column stays its own (open sky) unless a living enemy is locked
  function zone(c: number): Zone {
    // Clash: runes always go up their own column (a tap aims only the powers), to whoever stands over it this wave
    if (CL) {
      const n = WAVES[S.wave - 1].enemies.length,
        i = waveSlot(c, n);
      // a column no one stands over names an empty zone (open sky)
      return i >= 0 ? zonesOf(n)[i] : c === 0 ? 'left' : c === 6 ? 'right' : 'vexa';
    }
    const z: Zone = c <= 1 ? 'left' : c >= 5 ? 'right' : 'vexa';
    if (S.lock && S.foes[S.lock].alive) return S.lock;
    return S.foes[z].alive ? z : 'vexa';
  }
  /** A living enemy: this one, else the centre, else whoever stands (Clash). */
  function liveZone(k: Zone): Zone {
    if (S.foes[k].alive || !CL) return S.foes[k].alive ? k : 'vexa';
    return (['vexa', 'left', 'right'] as Zone[]).find((z) => S.foes[z].alive) ?? k;
  }
  const wardsUp = () => (CL ? 0 : (S.foes.left.alive ? 1 : 0) + (S.foes.right.alive ? 1 : 0));
  function foeXY(k: Zone): [number, number] {
    if (CL) {
      // the upper body of the figure
      const a = rectOf(app),
        b = (pods[k].querySelector('.er-ce-sprite') ?? pods[k].querySelector('.er-ce-body')!).getBoundingClientRect(),
        st = rectOf(stage);
      return [b.left + b.width / 2 - a.left, Math.min(b.top + b.height * 0.4, st.bottom - 30) - a.top];
    }
    return k === 'vexa' ? appXY(pods.vexa) : appXY(pods[k].querySelector('.er-stone')!);
  }
  /** Above a column, at the top of the stage: where open-sky light flies off. */
  function skyXY(c: number): [number, number] {
    const a = rectOf(app),
      st = rectOf(stage);
    return [cellXY(0, c)[0], st.top - a.top + 10];
  }
  const liveFoe = (k: Zone) => S.foes[S.foes[k].alive ? k : 'vexa'];
  function float(text: string | number, cls: string, x: number, y: number) {
    const el = document.createElement('div');
    el.className = 'er-float er-f-' + cls;
    el.textContent = String(text);
    fx.appendChild(el);
    gsap.set(el, { x: x + (Math.random() * 30 - 15), y });
    gsap.fromTo(el, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: 'back.out(2)' });
    gsap.to(el, {
      y: y - 46,
      opacity: 0,
      duration: 0.7,
      delay: 0.45,
      ease: 'power1.in',
      onComplete: () => el.remove(),
    });
  }
  function hit(k: Zone, amt: number, cls = 'dmg') {
    if (CL) return hitEnemy(liveZone(k), amt, cls);
    let f = S.foes[k];
    if (!f.alive) {
      k = 'vexa';
      f = S.foes.vexa;
    }
    if (k === 'vexa') amt *= 1 - N.wardShield * wardsUp();
    amt = Math.max(1, Math.round(amt));
    f.hp = Math.max(0, f.hp - amt);
    const [x, y] = foeXY(k);
    float(amt, cls, x, y - 10);
    const tgt = k === 'vexa' ? boss : pods[k].querySelector('.er-stone')!;
    if (k === 'vexa' && FIG) {
      // A figure recoils with her whole body, flashes red and shows her hurt face for a moment.
      gsap.fromTo(boss, { x: 9, rotation: 2.5 }, { x: 0, rotation: 0, duration: 0.55, ease: 'elastic.out(1,.4)' });
      gsap.fromTo(bossFlash, { opacity: 0.8 }, { opacity: 0, duration: 0.35 });
      if (figHurt) gsap.fromTo(figHurt, { opacity: 1 }, { opacity: 0, duration: 0.25, delay: 0.45 });
    } else gsap.fromTo(tgt, { x: -5 }, { x: 0, duration: 0.25, ease: 'elastic.out(1,.3)' });
    if (k === 'vexa' && !FIG) gsap.fromTo(bossFlash, { opacity: 0.55 }, { opacity: 0, duration: 0.3 });
    thud(cls === 'crit' ? 0.4 : 0.18);
    if (f.hp <= 0 && k !== 'vexa') breakWard(k);
    if (k === 'vexa' && f.hp > 0 && f.hp <= f.max / 2) cueComic('half');
    if (k === 'vexa' && !f.enraged && f.hp > 0 && f.hp <= f.max / 2) {
      f.enraged = true;
      f.every = N.foes.vexa.rageEvery;
      f.cd = Math.min(f.cd, f.every);
      S.queue.push([`${E} enraged`, f.every === 1 ? 'She strikes every turn' : `She strikes every ${f.every} turns`]);
    }
    render();
  }
  /**
   * Clash: one of her moves (a sheet from the Studio's Sprite maker) plays once in place of her idle loop, the same
   * size and on the same spot; then the idle loop comes back (a fall holds its last frame). Returns how long it plays
   * in ms, or 0 when she has no such move (or the player asked for less motion): the caller does the old recoil,
   * lunge or fade then.
   */
  function playMove(k: Zone, which: EnemyMove): number {
    const mv = S.foes[k].def?.sprite?.moves?.[which];
    return mv ? playSheet(k, mv, which === 'falls') : 0;
  }
  /** A sheet played once in place of her idle (a move or a phase change); `hold` keeps its last frame. */
  function playSheet(k: Zone, mv: SpriteMove, hold = false): number {
    const idle = pods[k].querySelector<HTMLElement>('.er-ce-sprite.er-ce-img');
    // a sheet that isn't cut yet (a slow connection) is left out: her plain recoil, lunge or fade plays
    if (!idle || reduce || !sheets.ready(mv)) return 0;
    idle.parentElement?.querySelector('.er-ce-move')?.remove();
    const cols = Math.max(1, mv.cols ?? 1),
      rows = Math.max(1, mv.rows ?? 1),
      fps = mv.fps ?? 12,
      ms = ((cols * rows) / fps) * 1000;
    const el = document.createElement('div');
    el.className = 'er-ce-sprite er-ce-move';
    el.style.setProperty('--sp-ar', String(mv.aspect ?? (idle.style.getPropertyValue('--sp-ar') || 1)));
    const cv = el.appendChild(document.createElement('canvas'));
    idle.after(el);
    // its first frame is on the canvas before the idle goes
    sheets.play(cv, mv, { once: true });
    idle.style.visibility = 'hidden';
    // `hold`: its last frame stays up (while she fades, or until her new figure is on)
    if (!hold)
      later(
        () => {
          if (!el.isConnected) return;
          el.remove();
          idle.style.visibility = '';
        },
        ms - 1000 / fps / 2,
      );
    return ms;
  }
  /** Her idle sheet from its first frame, on her pod's canvases (her red hit flash follows it). */
  function idleOn(pod: HTMLElement, sp: EnemySprite | undefined) {
    const cv = pod.querySelector<HTMLCanvasElement>('.er-ce-img > canvas');
    if (sp && cv) sheets.play(cv, sp, { mirror: pod.querySelector<HTMLCanvasElement>('.er-ce-flash > canvas') });
  }
  /** A sheet cut and ready, or 1.5 s gone by (a slow connection: the fight goes on without it). */
  const sheetReady = (sp: SheetSpec) => Promise.race([sheets.load(sp), wait(1500)]);
  /**
   * The sheets to have cut and ready (2026-12-26, Ayalon: "pre-loaded, so there will not be any jumps"): what every
   * standing enemy shows now, what her next change needs (its sheet and her new figure), and the next wave's
   * figures. The rest is let go, so a boss with three looks never holds all of them at once.
   */
  function syncSheets() {
    if (!CL || dead) return;
    const list: SheetSpec[] = [];
    const look = (sp: EnemySprite | undefined) => {
      if (!sp) return;
      list.push(sp);
      for (const mv of Object.values(sp.moves ?? {})) if (mv) list.push(mv);
    };
    for (const k of ZONES) {
      const f = S.foes[k];
      if (!f?.alive || !f.def || !f.base) continue;
      look(f.def.sprite);
      // the test bench jumps between her phases: all of them
      let def = f.def;
      for (const p of (f.phases ?? []).slice(TEST ? 0 : (f.phase ?? 0), TEST ? undefined : (f.phase ?? 0) + 1)) {
        if (p.change) list.push(p.change);
        def = phaseDef(f.base, p, def);
        look(def.sprite);
      }
    }
    for (const e of WAVES[S.wave]?.enemies ?? []) look(e.sprite);
    sheets.keep(list);
  }

  /**
   * Clash: one of her phase changes (2026-12-17, Ayalon). The fight is paused for banners: her clip plays first if
   * she has one, then black bars close around her (`closeUp`), she plays her change sheet once and comes back as her
   * new self: name, rune, figure and attacks; the screen snaps back and her new name slams in.
   */
  async function changePhase(k: Zone, n: number) {
    const f = S.foes[k];
    const p = f.phases?.[n];
    if (!p || !f.base) return;
    const cut = f.base ? phaseCuts.get(f.base)?.get(n) : undefined;
    if (cut) await playComic(cut.els, cut.cfg);
    if (dead || !f.alive) return;
    const pod = pods[k];
    // a clip with no change sheet was the stop already: no second one
    const shot = !reduce && (p.change || !cut) ? await closeUp(k) : null;
    if (dead) return;
    let played = 0;
    if (!reduce) {
      tone(220, 0.5, 'sawtooth', 0.07, 0.5);
      phaseEmbers(k);
      // the change holds its last frame until her new figure is up (2026-12-19, Ayalon saw a gap: the old idle came
      // back for a moment between the change and the new idle, as the CSS sheet and the GSAP wait run on two clocks)
      if (p.change) await sheetReady(p.change);
      if (dead) return;
      played = p.change ? playSheet(k, p.change, true) : 0;
      if (played) await wait(played);
      else if (shot) await wait(450);
    }
    const next = phaseDef(f.base, p, f.def!).sprite;
    if (next?.src) await sheetReady(next);
    if (dead) return;
    // no change sheet: she turns under the white
    if (shot && !played) await shot.flash();
    if (dead) return;
    const held = pod.querySelector<HTMLElement>('.er-ce-move');
    becomePhase(k, n, held);
    if (held) {
      // the new idle starts from its first frame under the held one; the held frame goes once it has painted
      await painted();
      held.remove();
    }
    render();
    // the sheets of her change after this one start loading now
    syncSheets();
    if (shot) {
      await wait(played ? 350 : 120);
      if (dead) return;
      await shot.back();
      if (dead) return;
    }
    const def = f.def!;
    banner(esc(def.name), esc(p.banner ?? (def.title ? def.title : 'She changes')), !!shot);
    if (shot) {
      thud(0.5);
      shake();
    }
    await wait(1400);
  }
  /** A few embers rising off her as she changes. */
  function phaseEmbers(k: Zone) {
    const [x, y] = foeXY(k);
    for (let i = 0; i < 30; i++)
      emit({
        x: x + Math.random() * 60 - 30,
        y: y + Math.random() * 70 - 20,
        vx: (Math.random() - 0.5) * 3,
        vy: -1 - Math.random() * 2.5,
        drag: 0.97,
        decay: 0.022,
        size: 2 + Math.random() * 4,
        col: FIRE[i % 4],
      });
  }
  /**
   * Her change (2026-12-27, Ayalon, after two close-ups: "the close up is not good ... not like a zoom and pause
   * everything ... just gray out and just highlight her, but still not changing the stage at all"; his pick of three
   * mocks, the plain Grey out): nothing moves. The board and the heroes lose their colour and dim, the other enemies
   * step back, and she stays in full colour where she stands with a glow rising behind her. `flash` is a blink of
   * white for a change with no sheet to show it; `back` sends a ring out and gives the colour back.
   */
  async function closeUp(k: Zone) {
    const others = ZONES.filter((z) => z !== k && S.foes[z].alive && pods[z]).map((z) => pods[z]);
    const grey = document.createElement('div'),
      glow = document.createElement('div'),
      white = document.createElement('div');
    grey.className = 'er-grey';
    glow.className = 'er-grey-glow';
    white.className = 'er-grey-white';
    const a = app.getBoundingClientRect(),
      st = stage.getBoundingClientRect(),
      bw = boardWrap.getBoundingClientRect();
    // the grey lies over the board and everything under it; only its opacity moves
    grey.style.top = bw.top - a.top - 14 + 'px';
    const [x, y] = foeXY(k);
    glow.style.left = x - (st.left - a.left) + 'px';
    glow.style.top = y - (st.top - a.top) + 'px';
    // behind the enemies, over the hall
    stage.insertBefore(glow, stage.querySelector('.er-cx'));
    app.append(grey, white);
    gsap.to(others, { opacity: 0.35, duration: 0.4 });
    gsap.fromTo(glow, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.7, ease: 'power2.out' });
    tone(70, 1.3, 'sawtooth', 0.05, 190);
    await tw(grey, { opacity: 1, duration: 0.4, ease: 'power2.out' });
    return {
      flash: () => tw(white, { opacity: 0.8, duration: 0.08 }),
      async back() {
        gsap.to(white, { opacity: 0, duration: 0.3, onComplete: () => white.remove() });
        gsap.to(glow, { opacity: 0, duration: 0.6, onComplete: () => glow.remove() });
        gsap.to(others, { opacity: 1, duration: 0.5, clearProps: 'opacity' });
        gsap.to(grey, { opacity: 0, duration: 0.5, onComplete: () => grey.remove() });
        const ring = document.createElement('div');
        ring.className = 'er-cu-ring';
        ring.style.left = x + 'px';
        ring.style.top = y + 'px';
        app.appendChild(ring);
        gsap.fromTo(
          ring,
          { opacity: 1, scale: 0.3 },
          { opacity: 0, scale: 3.2, duration: 0.8, ease: 'power2.out', onComplete: () => ring.remove() },
        );
        phaseEmbers(k);
        await wait(320);
      },
    };
  }
  /** Clash: she becomes phase n's self at once (name, rune, figure, attacks), no show. `held`: a change sheet's last
   * frame still showing over her, which the caller takes away once the new figure has painted. */
  function becomePhase(k: Zone, n: number, held?: HTMLElement | null) {
    const f = S.foes[k];
    const p = f.phases?.[n];
    if (!p || !f.base) return;
    const pod = pods[k];
    const old = f.def!;
    const def = phaseDef(f.base, p, old);
    f.def = def;
    f.name = def.name;
    f.dmg = def.atk;
    if (def.sprite && def.sprite !== old.sprite) setFigure(k, def.sprite, def.name);
    if (def.element !== old.element) {
      pod.classList.replace(`er-el-${old.element}`, `er-el-${def.element}`);
      const icon = pod.querySelector<HTMLElement>('.er-ce-el');
      if (icon) {
        icon.title = `${FACTION_NAME[FACTION[def.element]]}: ${RUNE_PLURAL[beatenBy(def.element)]} hit hard`;
        icon.innerHTML = `<img src="${IMG[def.element]}" alt="${def.element}">`;
      }
    }
    const nm = pod.querySelector('.er-ce-name');
    if (nm) nm.textContent = def.name;
    pod.setAttribute('aria-label', `${def.name}: aim powers here`);
    pod.querySelectorAll('.er-ce-move').forEach((m) => m !== held && m.remove());
    const idle = pod.querySelector<HTMLElement>('.er-ce-sprite.er-ce-img');
    if (idle) {
      idle.style.visibility = '';
      // her new loop from its first frame, so it carries on from where the change ended
      if (held) idleOn(pod, def.sprite);
    }
  }
  /** Clash: her figure becomes `sp` (a phase's): the idle sheet and its flash, keeping her armor pieces on top. */
  function setFigure(k: Zone, sp: EnemySprite, name: string) {
    const cols = sp.cols ?? 1,
      rows = sp.rows ?? 1;
    const vars = (el: HTMLElement) => {
      if (sp.aspect) el.style.setProperty('--sp-ar', String(sp.aspect));
      el.classList.toggle('er-ce-still', cols * rows === 1);
    };
    const body = pods[k].querySelector<HTMLElement>('.er-ce-body');
    let els = [...pods[k].querySelectorAll<HTMLElement>('.er-ce-sprite.er-ce-img, .er-ce-sprite.er-ce-flash')];
    if (!els.length && body) {
      // she was a still cutout or a painting: she becomes a sheet
      body.innerHTML = `<div class="er-ce-sprite er-ce-img" role="img" aria-label="${esc(name)}"><canvas></canvas></div><div class="er-ce-sprite er-ce-flash"><canvas></canvas></div>`;
      pods[k].classList.add('er-ce-sp');
      els = [...body.querySelectorAll<HTMLElement>('.er-ce-sprite')];
    }
    els.forEach(vars);
    idleOn(pods[k], sp);
    if (sp.aspect) return;
    const img = new Image();
    img.onload = () => {
      if (!img.naturalHeight) return;
      const ar = img.naturalWidth / cols / (img.naturalHeight / rows);
      els.forEach((el) => el.style.setProperty('--sp-ar', String(ar)));
    };
    img.src = sp.src;
  }

  /** Clash: an enemy takes a hit; its figure recoils and flashes, and it falls at 0. */
  function hitEnemy(k: Zone, amt: number, cls = 'dmg', tag?: Affinity) {
    const f = S.foes[k];
    if (!f.alive) return;
    amt = Math.max(1, Math.round(amt));
    const r = soak(f.armor, f.hp, amt);
    f.armor = r.armor;
    f.hp = r.hp;
    if (TEST && f.hp <= 0) f.hp = 1; // the test bench keeps her standing (Falls shows her fall)
    const [x, y] = foeXY(k);
    // no glow on the blow that breaks a piece: the break has the stage
    if (r.broke >= 0) shatterArmor(k, r.broke);
    else hitFlash(x, y, tag === 'strong');
    float(amt, tag === 'strong' ? 'strong' : tag === 'weak' ? 'weak' : cls, x, y - 10);
    if (tag === 'strong') float('Strong!', 'tag-strong', x, y - 40);
    else if (tag === 'weak') float('Weak', 'tag-weak', x, y - 34);
    const body = pods[k].querySelector('.er-ce-body')!,
      flash = pods[k].querySelector('.er-ce-flash'),
      hurtImg = pods[k].querySelector('.er-ce-hurt');
    const push = tag === 'strong' ? 12 : tag === 'weak' ? 4 : 8;
    // the ring of her faction's colour flaring on the ground under her (the burst is drawn first, under the numbers)
    const ringEl = pods[k].querySelector('.er-ce-ring');
    if (ringEl && !reduce)
      gsap.fromTo(
        ringEl,
        { opacity: tag === 'weak' ? 0.5 : 1, scale: 0.7 },
        { opacity: 0, scale: tag === 'strong' ? 1.25 : 1.1, duration: 0.7, ease: 'power2.out' },
      );
    gsap.fromTo(
      body,
      { x: push, rotation: push / 4 },
      { x: 0, rotation: 0, duration: 0.55, ease: 'elastic.out(1,.4)' },
    );
    // her hit move, if she has one (not on the blow that fells her: her fall plays then); the red flash is the
    // idle frame's shape, so it stays off while a move plays
    const moving = f.hp > 0 && playMove(k, 'hit') > 0;
    if (flash && !moving && !pods[k].querySelector('.er-ce-move'))
      gsap.fromTo(flash, { opacity: tag === 'weak' ? 0.4 : 0.85 }, { opacity: 0, duration: 0.35 });
    if (hurtImg) gsap.fromTo(hurtImg, { opacity: 1 }, { opacity: 0, duration: 0.25, delay: 0.45 });
    thud(cls === 'crit' || tag === 'strong' ? 0.4 : 0.18);
    const D = f.def!;
    if (k === 'vexa' && f.hp > 0 && f.hp <= f.max / 2) cueComic('half');
    // her phases: each mark her health drops to queues her change for the next pause
    if (f.phases?.length && f.hp > 0) {
      const reached = phasesReached(f.phases, f.phase ?? 0, f.hp, f.max);
      for (let n = f.phase ?? 0; n < reached; n++) phaseDue.push([k, n]);
      f.phase = reached;
    }
    if (f.hp <= 0) felled(k);
    else if (D.rageAtk != null && !f.enraged && f.hp <= f.max / 2) {
      f.enraged = true;
      pods[k].classList.add('er-ce-raging');
      S.queue.push([`${esc(f.name)} enraged`, `Her attack rises to ${D.rageAtk}`]);
    }
    render();
  }
  /**
   * Clash: one of her armor pieces shatters when its own health runs out (2026-12-17, Hadar: "each item has its own
   * hp so they fall one by one"). Hadar picked the freeze-and-focus break from three previews ("I like the zoom and
   * animation, no need for text or glowing light"): the fight freezes, the camera pushes in on the piece while the
   * rest goes dark, it trembles, plays its shatter strip slowly, and the camera lets go (about 2.7s).
   */
  function shatterArmor(k: Zone, n: number) {
    const f = S.foes[k];
    const left = f.armor.filter((a) => a > 0).length;
    tone(1200 + (f.armor.length - left) * 120, 0.12, 'square', 0.05);
    const pc = pods[k].querySelector<HTMLElement>(`.er-ce-armor-pc[data-pc="${n}"]`);
    if (!pc) return;
    if (reduce) return void pc.classList.add('er-shatter');
    // one at a time: a second piece broken by the same strike waits for the first
    fxChain = fxChain.then(() => (dead ? undefined : shatterFocus(k, n, pc)));
  }
  let fxChain: Promise<void> = Promise.resolve();
  /** A timeline played on the wall clock, so it runs while the fight's own clock is stopped. */
  function playReal(tl: gsap.core.Timeline) {
    return new Promise<void>((done) => {
      tl.pause(0);
      let last = performance.now();
      const step = (now: number) => {
        if (dead) return tl.kill();
        tl.time(Math.min(tl.duration(), tl.time() + (now - last) / 1000));
        last = now;
        if (tl.progress() < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }
  async function shatterFocus(k: Zone, n: number, pc: HTMLElement) {
    const fig = pods[k].querySelector<HTMLElement>('.er-ce-fig');
    if (!fig) return void pc.classList.add('er-shatter');
    const b = pc.getBoundingClientRect(),
      g = fig.getBoundingClientRect(),
      a = app.getBoundingClientRect();
    // the intact piece's middle (its box also holds the room its shards fall into)
    const [atx, aty] = S.foes[k].def?.sprite?.armor?.[n]?.at ?? [50, 50];
    const vx = b.left + (b.width * atx) / 100,
      vy = b.top + (b.height * aty) / 100;
    const origin = `${(((vx - g.left) / g.width) * 100).toFixed(1)}% ${(((vy - g.top) / g.height) * 100).toFixed(1)}%`;
    // her hit flash would hang, frozen, over the whole sequence
    const hitFx = pods[k].querySelectorAll('.er-ce-flash, .er-ce-hurt');
    gsap.killTweensOf(hitFx);
    gsap.set(hitFx, { opacity: 0 });
    const vig = document.createElement('div');
    vig.className = 'er-sh-vig';
    vig.style.setProperty('--x', vx - a.left + 'px');
    vig.style.setProperty('--y', vy - a.top + 'px');
    app.appendChild(vig);
    app.classList.add('er-sh-on');
    const T = { ts: 1 };
    const clock = () => void gsap.globalTimeline.timeScale(prevScale * Math.max(0.001, T.ts));
    const tl = gsap.timeline({ onUpdate: clock });
    tl.set(fig, { transformOrigin: origin })
      .to(T, { ts: 0, duration: 0.15 }, 0)
      .to(fig, { scale: 1.8, duration: 0.5, ease: 'power3.out' }, 0)
      .to(vig, { opacity: 1, duration: 0.4 }, 0)
      .to(pc, { x: 1.5, duration: 0.04, repeat: 9, yoyo: true, ease: 'none' }, 0.45)
      .call(
        () => {
          pc.style.animationDuration = '1.6s';
          pc.classList.add('er-shatter');
          thud(0.5);
        },
        [],
        0.85,
      )
      .to(fig, { scale: 1, duration: 0.55, ease: 'power2.inOut' }, 2.1)
      .to(vig, { opacity: 0, duration: 0.5 }, 2.1)
      .to(T, { ts: 1, duration: 0.4 }, 2.3);
    await playReal(tl);
    vig.remove();
    app.classList.remove('er-sh-on');
    clock();
  }
  /** Clash: an enemy falls: she darkens and dissolves into embers; her columns become open sky. */
  function felled(k: Zone) {
    const f = S.foes[k];
    f.alive = false;
    f.burn = 0;
    f.mana = 0;
    if (S.lock === k) S.lock = null;
    const el = pods[k],
      fig = el.querySelector('.er-ce-fig')!,
      [x, y] = foeXY(k);
    el.classList.add('er-broken');
    for (let i = 0; i < 40; i++)
      later(
        () =>
          emit({
            x: x + Math.random() * 70 - 35,
            y: y + Math.random() * 80 - 20,
            vx: Math.random() - 0.5,
            vy: -1 - Math.random() * 2,
            drag: 0.98,
            decay: 0.02,
            size: 2 + Math.random() * 4,
            col: FIRE[i % 4],
          }),
        i * 18,
      );
    // her fall plays out first, if she has one; then she fades
    const falls = playMove(k, 'falls');
    gsap.to(fig, {
      opacity: 0,
      y: -12,
      filter: 'brightness(0.2) blur(3px)',
      duration: 0.8,
      delay: falls ? falls / 1000 + 0.15 : 0,
      ease: 'power1.in',
    });
    markSky();
    S.queue.push([esc(f.name) + ' falls', 'Her columns are open sky: matches there charge heroes double']);
    tone(880, 0.4, 'sawtooth', 0.08, 0.3);
  }
  /** Clash: the board's columns under a fallen enemy dim to show open sky. */
  function markSky() {
    const slotEls = [...slots.children] as HTMLElement[];
    slotEls.forEach((el, i) => {
      el.classList.toggle('er-sky', !!CL && !!S && !S.foes[zone(i % COLS)].alive);
    });
  }
  function breakWard(k: Zone) {
    const f = S.foes[k];
    f.alive = false;
    f.burn = 0;
    if (S.lock === k) S.lock = null;
    S.foes.vexa.cd += 1;
    gsap.fromTo(pods[k].querySelector('.er-stone'), { scale: 1.4 }, { scale: 1, duration: 0.5, ease: 'power2.out' });
    pods[k].classList.add('er-broken');
    S.queue.push([esc(f.name) + ' shattered', `${E} is exposed · her next attack is delayed`]);
    tone(880, 0.4, 'sawtooth', 0.08, 0.3);
  }
  /* ---------- the comic panel cut-in ---------- */
  async function playComic(c = comic, cfg = o.comicPanel!) {
    if (!c) return;
    const { el, panel, video, cap, sfx, skip, dim, burst } = c;
    // the whole screen, straight (a phase's clip), or the slanted comic panel
    const tilt = cfg.full ? 0 : 1;
    el.hidden = false;
    video.currentTime = 0;
    video.muted = muted || cfg.sound === false;
    gsap.set([dim, burst], { opacity: 0 });
    gsap.set(panel, { opacity: 0, scale: cfg.full ? 0.9 : 0.25, rotation: -16 * tilt, x: 0, y: 0 });
    gsap.set(cap, { opacity: 0, x: -24 });
    gsap.set(sfx, { opacity: 0, scale: 2.6, rotation: -8 });
    gsap.set(skip, { opacity: 0 });
    gsap.to(dim, { opacity: 1, duration: 0.25 });
    gsap.to(burst, { opacity: 0.55, duration: 0.4 });
    thud(0.35);
    shake(1.4);
    await tw(panel, { opacity: 1, scale: 1, rotation: -3 * tilt, duration: 0.42, ease: 'back.out(1.6)' });
    gsap.to(cap, { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out' });
    let done!: () => void;
    const finished = new Promise<void>((r) => (done = r));
    const tryPlay = video.play();
    tryPlay?.catch(() => {
      // no sound without a fresh tap on some phones: play it silent
      video.muted = true;
      video.play().catch(() => done());
    });
    const onEnd = () => done();
    o.onClip?.({ id: cfg.id, video });
    video.addEventListener('ended', onEnd, { once: true });
    video.addEventListener('error', onEnd, { once: true });
    const safety = window.setTimeout(done, 20000);
    // the sound word pops on the clip's own clock, so a slow start doesn't put it early
    let popped = !cfg.sfx;
    const onTime = () => {
      if (popped || video.currentTime < (cfg.sfxAt ?? 1.2)) return;
      popped = true;
      gsap.to(sfx, { opacity: 1, scale: 1, rotation: -8 * tilt, duration: 0.28, ease: 'back.out(3)' });
      gsap.fromTo(panel, { x: 6 }, { x: 0, duration: 0.4, ease: 'elastic.out(1,.3)' });
      thud(0.3);
    };
    video.addEventListener('timeupdate', onTime);
    const skipT = window.setTimeout(() => {
      gsap.to(skip, { opacity: 1, duration: 0.3 });
      skip.onclick = () => done();
    }, 1500);
    await finished;
    clearTimeout(safety);
    video.removeEventListener('timeupdate', onTime);
    clearTimeout(skipT);
    skip.onclick = null;
    video.removeEventListener('ended', onEnd);
    video.removeEventListener('error', onEnd);
    video.pause();
    o.onClip?.(null);
    if (dead) return;
    gsap.to([skip, cap, sfx], { opacity: 0, duration: 0.15 });
    gsap.to(burst, { opacity: 0, duration: 0.35 });
    await tw(
      panel,
      cfg.full
        ? { opacity: 0, scale: 1.04, duration: 0.35, ease: 'power2.in' }
        : { x: 70, y: 260, rotation: 14, opacity: 0, duration: 0.45, ease: 'power2.in' },
    );
    await tw(dim, { opacity: 0, duration: 0.2 });
    el.hidden = true;
  }
  async function flushBanners() {
    if (comicDue && !S.over) {
      comicDue = false;
      await playComic();
      afterComic?.();
      afterComic = null;
    }
    while (S.queue.length) {
      const [a, b] = S.queue.shift()!;
      banner(a, b);
      await wait(1100);
    }
    // then her phase changes, one after the other (a blow past two marks plays both)
    while (phaseDue.length && !S.over && !dead) {
      const [k, n] = phaseDue.shift()!;
      if (S.foes[k].alive) await changePhase(k, n);
    }
  }
  /** `slam`: her new name after a change, big and low over the board. */
  function banner(a: string, b = '', slam = false) {
    const el = $('.er-banner');
    el.classList.toggle('er-slam', slam);
    el.innerHTML = a + (b ? `<small>${b}</small>` : '');
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { opacity: 0, scale: slam ? 2.1 : 1.3 },
      { opacity: 1, scale: 1, duration: 0.25, ease: slam ? 'power4.in' : 'back.out(2)' },
    );
    gsap.to(el, { opacity: 0, duration: 0.3, delay: slam ? 1.3 : 1 });
  }
  function showCombo(n: number, m: number) {
    const el = $('.er-combo');
    const x = m.toFixed(2).replace(/0$/, '');
    // Clash (Hadar: "add a combo damage on each sequence"): COMBO n over ATTACK xm, as in Empires & Puzzles
    if (CL)
      el.innerHTML = `<span class="er-cb-n"><small>Combo</small>${n}</span><span class="er-cb-x">Attack ×${x}</span>`;
    else el.textContent = `Combo ${n} · ×${x}`;
    gsap.killTweensOf(el);
    gsap.fromTo(el, { opacity: 1, scale: 1.5 }, { scale: 1, duration: 0.25, ease: 'back.out(3)' });
    // Clash: it stays up longer, until the chain is clearly over
    gsap.to(el, { opacity: 0, duration: 0.4, delay: CL ? 1.8 : 0.9 });
    tone(440 * Math.pow(1.12, n), 0.15, 'triangle', 0.1);
  }
  function addCharge(t: Rune, n: number, mult = 1) {
    if (CL) {
      const per = chargePerRune(t, CL) * n * mult;
      const who = (t === 'ruby' ? HEROES : HEROES.filter((h) => h.rune === t)).filter(up);
      for (const h of who) S.charge[h.id] = Math.min(100, S.charge[h.id] + per);
      return;
    }
    if (t === 'ruby') HEROES.forEach((h) => (S.charge[h.id] = Math.min(100, S.charge[h.id] + N.rubyCharge * n)));
    else {
      const h = heroOf(t);
      if (h) S.charge[h.id] = Math.min(100, S.charge[h.id] + N.charge * n);
    }
  }

  /* ---------- striking ---------- */
  // Every rune in `cells` flies on its own (Battle Focus' blades, a critical die's row).
  async function strike(
    cells: number[],
    m: number,
    opts: { steel?: boolean; finale?: (zones: Zone[]) => Promise<void> } = {},
  ) {
    if (CL && !opts.steel) return clashStrike(cells, m);
    const byZone: Partial<Record<Zone, number>> = {};
    // Clash: what the same runes would do with no element, to tell a strong hit from a resisted one
    const evenZone: Partial<Record<Zone, number>> = {};
    let heal = 0,
      armor = 0;
    const charge: Partial<Record<Rune, number>> = {},
      sky: Partial<Record<Rune, number>> = {};
    const flights: Promise<void>[] = [];
    for (const k of cells) {
      const [r, c] = rc(k),
        t = type(r, c);
      if (!t || isDie(t)) continue;
      const [x, y] = cellXY(r, c);
      if (t === 'skull') {
        gsap.to(tile(r, c).el, { scale: 1.4, opacity: 0, duration: 0.25 });
        heal += N.skullHeal ?? 0;
        continue;
      }
      let dest: [number, number];
      if (CL) {
        const z = zone(c),
          f = S.foes[z];
        if (f.alive) {
          charge[t] = (charge[t] ?? 0) + 1;
          byZone[z] = (byZone[z] ?? 0) + runeHit(t, 1, m, f.def!.element, CL, FIELDED.has(t)).dmg;
          evenZone[z] = (evenZone[z] ?? 0) + (FIELDED.has(t) ? CL.atk[t] : CL.unfieldedAtk) * m;
          f.hits++;
          dest = foeXY(z);
        } else {
          sky[t] = (sky[t] ?? 0) + 1;
          dest = skyXY(c);
        }
      } else {
        charge[t] = (charge[t] ?? 0) + 1;
        if (strikes(t)) {
          const z = zone(c);
          byZone[z] = (byZone[z] ?? 0) + N[t] * m;
          dest = foeXY(z);
        } else if (t === 'vial') {
          heal += N.vial * m;
          dest = appXY(heroBar);
        } else {
          armor += N.ward * m;
          dest = appXY(heroBar);
        }
      }
      breakFx(t, x, y, 1);
      const p = document.createElement('img');
      p.className = 'er-proj';
      p.src = IMG[t];
      fx.appendChild(p);
      if (opts.steel) {
        const z = s * 0.86 * 1.3;
        p.style.width = p.style.height = z + 'px';
        p.style.margin = `${-z / 2}px 0 0 ${-z / 2}px`;
      }
      gsap.set(p, { x, y });
      tile(r, c).el.style.opacity = '0';
      if (opts.steel) {
        // Battle Focus: blades spin up through a steel-light trail
        const dx = dest[0] + (Math.random() * 40 - 20),
          dy = dest[1] + (Math.random() * 30 - 15);
        const d0 = flights.length * 0.05;
        gsap.to(p, { rotation: 540, duration: 0.5, delay: d0 * 0.4, ease: 'power2.in' });
        const fx0 = num(gsap.getProperty(p, 'x')),
          fy0 = num(gsap.getProperty(p, 'y'));
        const fl = gsap.to(p, {
          x: dx,
          y: dy,
          rotation: '+=1080',
          duration: 0.42 + Math.random() * 0.12,
          ease: 'power3.in',
          delay: 0.5 + d0,
          onUpdate: () => {
            const k = Math.min(1, fl.ratio),
              qx = fx0 + (dx - fx0) * k,
              qy = fy0 + (dy - fy0) * k;
            for (let j = 0; j < 2; j++)
              emit({
                x: qx,
                y: qy,
                vx: Math.random() - 0.5,
                vy: Math.random() - 0.5,
                drag: 0.92,
                decay: 0.06,
                size: 3 + Math.random() * 4,
                col: STEEL[rnd(3)],
              });
            if (CL) afterimage(t, qx, qy, 1, TRAIL.blade);
          },
        });
        flights.push(
          new Promise<void>((r) => fl.eventCallback('onComplete', () => (dead ? undefined : r()))).then(() => {
            p.remove();
            sparks(dx, dy, 14);
            tone(1200 + rnd(400), 0.05, 'square', 0.03);
          }),
        );
      } else {
        const tc = COL[t];
        flights.push(
          tw(p, {
            x: dest[0],
            y: dest[1],
            scale: 0.55,
            duration: 0.32 + Math.random() * 0.1,
            ease: 'power2.in',
            delay: flights.length * 0.015,
            onUpdate: () =>
              emit({
                x: num(gsap.getProperty(p, 'x')),
                y: num(gsap.getProperty(p, 'y')),
                vx: Math.random() - 0.5,
                vy: Math.random() - 0.5,
                drag: 0.9,
                decay: 0.06,
                size: 2 + Math.random() * 3,
                col: tc[rnd(tc.length)],
              }),
          }).then(() => {
            p.remove();
            if (CL || (t !== 'vial' && t !== 'ward')) impactFx(t, dest[0], dest[1], 1);
          }),
        );
      }
    }
    tone(520, 0.08, 'square', 0.04);
    await Promise.all(flights);
    if (opts.finale) await opts.finale(Object.keys(byZone) as Zone[]);
    for (const z of Object.keys(byZone) as Zone[]) {
      if (CL) {
        const d = byZone[z]!,
          e = evenZone[z]!;
        hitEnemy(liveZone(z), d, m >= 2 ? 'crit' : 'dmg', d > e * 1.2 ? 'strong' : d < e * 0.8 ? 'weak' : undefined);
      } else hit(z, byZone[z]!, m >= 2 ? 'crit' : 'dmg');
    }
    if (heal) {
      gain(Math.round(heal));
      const [x, y] = appXY(heroBar);
      if (!CL) float('+' + Math.round(heal), 'heal', x, y - 16);
    }
    if (armor) {
      const before = S.armor;
      S.armor = Math.min(N.armorCap, S.armor + Math.round(armor));
      const [x, y] = appXY(heroBar);
      float('+' + (S.armor - before) + ' armor', 'armor', x + 40, y - 16);
    }
    for (const t of Object.keys(charge) as Rune[]) addCharge(t, charge[t]!);
    for (const t of Object.keys(sky) as Rune[]) addCharge(t, sky[t]!, CL?.openSkyCharge ?? 1);
    render();
  }
  // matching: each group squeezes into one ball of light, then the light flies to its target
  async function strikeGroups(groups: Group[], extra: number[], m: number, combo: number, spawns: Spawn[]) {
    const ks = 1 + 0.35 * (combo - 1);
    if (combo >= 3 && !reduce) gsap.fromTo(app, { x: -3 * combo }, { x: 0, duration: 0.45, ease: 'elastic.out(1,.3)' });
    let skulls = 0;
    for (const k of extra) {
      const [r, c] = rc(k);
      if (type(r, c) === 'skull') {
        skulls++;
        const [x, y] = cellXY(r, c),
          el = tile(r, c).el;
        breakFx('skull', x, y, 1);
        grid[r][c] = null;
        gsap.to(el, { scale: 1.4, opacity: 0, duration: 0.25, onComplete: () => el.remove() });
      }
    }
    skullHeal(skulls);
    tone(520, 0.08, 'square', 0.04);
    if (CL) return clashVolley(groups, m, spawns);
    await Promise.all(
      groups.map((g, gi) =>
        orbGroup(
          g,
          gi,
          m,
          ks,
          spawns.find((sp) => g.cells.includes(sp.at)),
        ),
      ),
    );
    render();
  }
  /** Grave Tithe: each skull broken heals the party. */
  function skullHeal(n: number) {
    const h = (N.skullHeal ?? 0) * n;
    if (!h) return;
    gain(h);
    const [x, y] = appXY(heroBar);
    if (!CL) float('+' + h, 'heal', x, y - 16);
  }
  async function orbGroup(g: Group, gi: number, m: number, ks: number, spawn?: Spawn) {
    const t = g.t,
      n = g.cells.length,
      C = COL[t];
    // Fury Draught: the fight's first blade matches strike harder (counted now, before the light flies)
    const fury = t === 'blade' && S.fury > 0 ? (S.fury--, N.furyMult ?? 1.5) : 1;
    let ar = 0,
      ac2 = 0;
    if (spawn) [ar, ac2] = rc(spawn.at);
    else
      for (const k of g.cells) {
        const [r, c] = rc(k);
        ar += r / n;
        ac2 += c / n;
      }
    const [ox, oy] = cellXY(ar, ac2);
    runLine(g);
    await wait(gi * 70);
    // 1. squeeze: the runes slide into the gather point, light streams with them
    const els = g.cells.map((k) => {
      const [r, c] = rc(k),
        el = tile(r, c).el,
        [x, y] = cellXY(r, c);
      grid[r][c] = null;
      for (let i = 0; i < 5; i++)
        emit({
          x: x + Math.random() * 14 - 7,
          y: y + Math.random() * 14 - 7,
          vx: (ox - x) / 12,
          vy: (oy - y) / 12,
          drag: 0.9,
          decay: 0.05,
          size: 2 + Math.random() * 3,
          col: C[i % C.length],
        });
      return el;
    });
    await Promise.all(
      els.map((el) =>
        tw(el, { x: ac2 * s, y: ar * s, scale: 0.3, opacity: 0, duration: 0.24, ease: 'power2.in' }).then(() =>
          el.remove(),
        ),
      ),
    );
    // 2. the light is born
    const orb: Orb = { x: ox, y: oy, r: 0, col: C[0], seed: Math.random() * 6 };
    orbs.push(orb);
    kick();
    ring(ox, oy, C[C.length > 2 ? 2 : 0], 2.5, 8);
    tone(420 + gi * 90, 0.14, 'sine', 0.08, 1.7);
    await tw(orb, { r: s * (0.16 + 0.03 * n) * Math.min(1.5, ks), duration: 0.18, ease: 'back.out(3)' });
    if (spawn) {
      // 4 and 5: hold, then the lightning rune or the golden d20 forms where the runes met
      await wait(260);
      const [r, c] = rc(spawn.at);
      grid[r][c] = makeTile(spawn.die!, r, c, spawn.rune, spawn.charge);
      gsap.from(tile(r, c).el, { scale: 0, rotation: -180, duration: 0.45, ease: 'back.out(2)' });
      if (spawn.charge) chargeFx(r, c, spawn.charge);
      else forgeFx(r, c, spawn.die === 'd20a');
      await wait(320);
    } else await wait(80);
    // 3. the light flies to its target
    let dest: [number, number], apply: () => void;
    if (strikes(t)) {
      const z = zone(Math.round(ac2));
      dest = foeXY(z);
      if (!WARDS) dest = [cellXY(0, ac2)[0], dest[1] + (Math.random() * 40 - 20)];
      const d = dest;
      apply = () => {
        hit(z, N[t] * n * m * fury, m >= 2 || fury > 1 ? 'crit' : 'dmg');
        if (t === 'ember') {
          const f = liveFoe(z);
          if (f.alive) f.burn++;
        }
        impactFx(t, d[0], d[1], ks * 1.6);
        ring(d[0], d[1], C[0], 3, 8);
      };
    } else if (t === 'vial') {
      const d = (dest = appXY(heroBar));
      apply = () => {
        const h = N.vial * n * m;
        gain(Math.round(h));
        if (!CL) float('+' + Math.round(h), 'heal', d[0], d[1] - 16);
        impactFx(t, d[0], d[1], ks);
      };
    } else {
      const d = (dest = appXY(heroBar));
      apply = () => {
        const before = S.armor;
        S.armor = Math.min(N.armorCap, S.armor + Math.round(N.ward * n * m));
        float('+' + (S.armor - before) + ' armor', 'armor', d[0] + 40, d[1] - 16);
        ring(d[0], d[1], 'rgba(170,215,255,1)', 3, 10);
      };
    }
    const cx = (ox + dest[0]) / 2 + (Math.random() * 80 - 40),
      cy = Math.min(oy, dest[1]) - (dest[1] < oy ? 40 : 60),
      prog = { t: 0 };
    await tw(prog, {
      t: 1,
      duration: 0.36,
      ease: 'power2.in',
      onUpdate: () => {
        const u = 1 - prog.t;
        orb.x = u * u * ox + 2 * u * prog.t * cx + prog.t * prog.t * dest[0];
        orb.y = u * u * oy + 2 * u * prog.t * cy + prog.t * prog.t * dest[1];
        for (let i = 0; i < 2; i++)
          emit({
            x: orb.x,
            y: orb.y,
            vx: Math.random() - 0.5,
            vy: Math.random() - 0.5,
            drag: 0.9,
            decay: 0.05,
            size: orb.r * (0.4 + Math.random() * 0.5),
            col: C[rnd(C.length)],
          });
      },
    });
    orbs.splice(orbs.indexOf(orb), 1);
    addCharge(t, n);
    apply();
    render();
  }
  /**
   * Clash: every matched rune flashes, then flies straight up its own column and hits the first enemy there (or
   * flies off into open sky); a match of 4 or 5 leaves its cross rune or shard where the swiped rune landed.
   */
  async function clashVolley(groups: Group[], m: number, spawns: Spawn[]) {
    groups.forEach((g) => runLine(g));
    const cells = [...new Set(groups.flatMap((g) => g.cells))];
    for (const k of cells) {
      const el = tile(...rc(k)).el;
      gsap.fromTo(el, { filter: 'brightness(2.2)' }, { filter: 'brightness(1)', duration: 0.16 });
    }
    await wait(140);
    await clashStrike(cells, m);
    removeCells(cells);
    for (const sp of spawns) {
      const [r, c] = rc(sp.at);
      grid[r][c] = makeTile(sp.rune, r, c, sp.rune, sp.charge);
      gsap.from(tile(r, c).el, { scale: 0, rotation: -180, duration: 0.4, ease: 'back.out(2)' });
      forgeFx(r, c, sp.charge === 'shard');
      tone(sp.charge === 'shard' ? 880 : 660, 0.25, 'triangle', 0.08, 1.4);
    }
    if (spawns.length) await wait(260);
    render();
  }
  /**
   * Clash: these runes fly straight up their columns, one after another, and land on the enemy above (or fly off
   * into open sky: no hit, double charge). The damage shows once per enemy, as the last one lands.
   */
  async function clashStrike(cells: number[], m: number) {
    const C2 = CL!,
      dmg: Partial<Record<Zone, number>> = {},
      even: Partial<Record<Zone, number>> = {},
      tiles: Partial<Record<Zone, number>> = {},
      charge: Partial<Record<Rune, number>> = {},
      sky: Partial<Record<Rune, number>> = {},
      flights: Promise<void>[] = [];
    let skulls = 0;
    // bottom rows first, left to right, as a volley
    const order = [...cells].sort((a, b) => rc(b)[0] - rc(a)[0] || rc(a)[1] - rc(b)[1]);
    const beamed = new Set<number>();
    for (const k of order) {
      const [r, c] = rc(k),
        t = type(r, c);
      if (!t || isDie(t)) continue;
      const el = tile(r, c).el,
        [x, y] = cellXY(r, c);
      if (t === 'skull') {
        gsap.to(el, { scale: 1.4, opacity: 0, duration: 0.25 });
        skulls++;
        continue;
      }
      const z = zone(c),
        f = S.foes[z],
        open = !f.alive;
      let tx: number, ty: number;
      if (open) [tx, ty] = skyXY(c);
      else {
        tx = x;
        ty = foeXY(z)[1] + (Math.random() * 24 - 12);
        const fielded = FIELDED.has(t);
        dmg[z] = (dmg[z] ?? 0) + runeHit(t, 1, m, f.def!.element, C2, fielded).dmg;
        even[z] = (even[z] ?? 0) + (fielded ? C2.atk[t] : C2.unfieldedAtk) * m;
        tiles[z] = (tiles[z] ?? 0) + 1;
      }
      if (open) sky[t] = (sky[t] ?? 0) + 1;
      else charge[t] = (charge[t] ?? 0) + 1;
      if (!beamed.has(c)) {
        beamed.add(c);
        shaft(x, ty, y, TRAIL[t]);
      }
      breakFx(t, x, y, 0.6);
      el.style.opacity = '0';
      const p = document.createElement('img');
      p.className = 'er-proj';
      p.src = IMG[t];
      fx.appendChild(p);
      gsap.set(p, { x, y, scale: 0.9 });
      const tc = COL[t],
        i = flights.length;
      // where it is comes from the tween's own progress (asking GSAP for x, y and scale each frame was slow)
      const fl = gsap.to(p, {
        x: tx,
        y: ty,
        scale: 0.55,
        duration: 0.26 + (y - ty) / 2600,
        delay: i * 0.028,
        ease: 'power2.in',
        onUpdate: () => {
          const qx = x + (tx - x) * fl.ratio,
            qy = y + (ty - y) * fl.ratio;
          emit({
            x: qx,
            y: qy,
            vx: Math.random() - 0.5,
            vy: 0.8 + Math.random() * 0.6,
            drag: 0.9,
            decay: 0.07,
            size: 2 + Math.random() * 3,
            col: tc[rnd(tc.length)],
          });
          afterimage(t, qx, qy, 0.9 - 0.35 * fl.ratio, TRAIL[t]);
        },
      });
      flights.push(
        new Promise<void>((r) => fl.eventCallback('onComplete', () => (dead ? undefined : r()))).then(() => {
          p.remove();
          if (open) ring(tx, ty, tc[0], 2, 5);
          else {
            impactFx(t, tx, ty, 0.7);
            const b = pods[z].querySelector('.er-ce-body');
            if (b) gsap.fromTo(b, { x: 3 }, { x: 0, duration: 0.18, ease: 'power1.out' });
            tone(700 + rnd(300), 0.04, 'square', 0.025);
          }
        }),
      );
    }
    await Promise.all(flights);
    for (const z of Object.keys(dmg) as Zone[]) {
      const d = dmg[z]!,
        e = even[z]!;
      S.foes[z].hits += tiles[z]!;
      hitEnemy(z, d, m >= 1.2 ? 'crit' : 'dmg', d > e * 1.2 ? 'strong' : d < e * 0.8 ? 'weak' : undefined);
    }
    for (const t of Object.keys(charge) as Rune[]) {
      addCharge(t, charge[t]!);
      glowCards(t, false);
    }
    for (const t of Object.keys(sky) as Rune[]) {
      addCharge(t, sky[t]!, C2.openSkyCharge);
      glowCards(t, true);
    }
    if (Object.keys(sky).length) {
      const c = rc(order.find((k) => !S.foes[zone(rc(k)[1])].alive)!)[1];
      const [sx, sy] = skyXY(c);
      float('Open sky', 'sky', sx, sy + 30);
    }
    skullHeal(skulls);
    render();
  }
  /**
   * A fading trail behind a flying rune (2026-12-16, Hadar: "add a fading trail to the attack animations"): every
   * other frame a faint copy of the rune is left where it was, and fades and shrinks away.
   */
  let trailTick = 0;
  /** Clash: a shaft of the rune's colour up its column, from the board to where the volley lands (the screenshot). */
  function shaft(x: number, top: number, bottom: number, col: string) {
    if (reduce) return;
    const d = document.createElement('div');
    d.className = 'er-beam';
    d.style.setProperty('--c', col);
    d.style.width = s * 0.9 + 'px';
    d.style.height = Math.max(20, bottom - top + s * 0.5) + 'px';
    fx.appendChild(d);
    gsap.set(d, { x: x - s * 0.45, y: top });
    gsap.fromTo(d, { opacity: 0, scaleX: 0.4 }, { opacity: 0.75, scaleX: 1, duration: 0.12, ease: 'power1.out' });
    gsap.to(d, {
      opacity: 0,
      scaleX: 0.2,
      duration: 0.6,
      delay: 0.25,
      ease: 'power1.in',
      onComplete: () => d.remove(),
    });
  }
  /** Clash: where a hit lands, a white-gold burst with rays; bigger on a Strong! hit (the screenshot). */
  function hitFlash(x: number, y: number, big: boolean) {
    if (reduce) return;
    const d = document.createElement('div');
    d.className = 'er-burst';
    fx.appendChild(d);
    const sc = big ? 1.6 : 1;
    gsap.set(d, { x, y, rotation: Math.random() * 360 });
    gsap.fromTo(d, { scale: 0.2 * sc, opacity: 1 }, { scale: sc, duration: 0.18, ease: 'power2.out' });
    gsap.to(d, {
      opacity: 0,
      scale: sc * 1.25,
      duration: 0.35,
      delay: 0.14,
      ease: 'power1.in',
      onComplete: () => d.remove(),
    });
  }
  /**
   * Drawn on the particle canvas since 2026-12-17 (laggy hits): as DOM, each streak and ghost was its own blended,
   * blurred element, up to ~120 of them on one volley, and the compositor spent most of each frame on them.
   */
  function afterimage(t: Rune | 'skull', x: number, y: number, scale: number, col?: string) {
    if (reduce) return;
    // a soft streak in the rune's colour, every frame (Hadar: "need more color faded trail on each attack")
    if (col) emit({ x, y, size: 20 * scale, decay: 0.045, drag: 1, col });
    if (trailTick++ % 2) return;
    ghosts.push({ img: runeImg(t), x, y, size: 40 * scale, life: 1, decay: 0.05 });
    kick();
  }
  /** Clash: the cards a rune charges light up, sparks of its colour rising off them (more for open sky). */
  function glowCards(t: Rune, big: boolean) {
    const cards = HEROES.filter((h) => t === 'ruby' || h.rune === t).map((h) =>
      root.querySelector<HTMLElement>(`.er-hc[data-h=${h.id}]`)!,
    );
    const C = COL[t];
    for (const card of cards) {
      gsap.fromTo(card, { filter: `brightness(${big ? 1.9 : 1.4})` }, { filter: 'brightness(1)', duration: 0.5 });
      const [x, y] = appXY(card);
      for (let i = 0; i < (big ? 12 : 5); i++)
        emit({
          x: x + Math.random() * 40 - 20,
          y: y + 20,
          vx: Math.random() - 0.5,
          vy: -1.5 - Math.random() * 1.5,
          drag: 0.95,
          decay: 0.04,
          size: 2 + Math.random() * 2,
          col: C[i % C.length],
        });
    }
  }
  function removeCells(cells: number[]) {
    for (const k of cells) {
      const [r, c] = rc(k),
        t = grid[r][c];
      if (t) {
        gsap.to(t.el, { scale: 0, opacity: 0, duration: 0.15, onComplete: () => t.el.remove() });
        grid[r][c] = null;
      }
    }
  }

  /**
   * Matches and cascades until the board settles. `origins` are the two swapped cells (a big match forms where the
   * swiped rune landed) and `swipe` the way the swipe went, which aims a match of 4's lightning; both are only for
   * the first round.
   */
  /**
   * Lightning going off: the first blasts, then every charged rune they catch (a lightning die is only set off by a
   * tap). Returns the blasts in order and the cells they break, less `spared` (the match's own runes).
   */
  /** The rune each blast went off from (its tile may be gone by the time its light is drawn). */
  const blastRunes = new Map<number, Rune>();
  function chainBlasts(first: [number, Charge][], spared: Set<number>) {
    const fired = new Set<number>(),
      blasts: [number, Charge][] = [],
      hitCells = new Set<number>(),
      queue = [...first];
    while (queue.length) {
      const [k, ch] = queue.shift()!;
      if (fired.has(k)) continue;
      fired.add(k);
      blasts.push([k, ch]);
      const [r, c] = rc(k),
        here = grid[r][c]?.type;
      if (isRune(here)) blastRunes.set(k, here);
      const cells = ch === 'shard' && isRune(here) ? shardCells(types(), here, k) : blastCells(ch, r, c);
      for (const b of cells) {
        if (b === k) continue;
        if (!spared.has(b)) hitCells.add(b);
        const bt = grid[rc(b)[0]][rc(b)[1]];
        if (bt?.charge && !isDie(bt.type) && !fired.has(b)) queue.push([b, bt.charge]);
      }
    }
    return { blasts, hitCells };
  }
  async function resolve(origins: number[] | null, mult = 1, swipe: Axis | null = null) {
    let combo = 0;
    while (!S.over) {
      const groups = findGroups();
      if (!groups.length) break;
      combo++;
      const m = (1 + N.comboStep * (combo - 1)) * mult;
      mult = 1;
      if (combo > 1) showCombo(combo, m);
      const clear = new Set<number>(),
        spawns: Spawn[] = [];
      for (const g of groups) {
        g.cells.forEach((k) => clear.add(k));
        if (CL) {
          const ch = noForge ? null : clashForge(g);
          if (ch)
            spawns.push({
              at: origins?.find((k) => g.cells.includes(k)) ?? g.longest[Math.floor(g.longest.length / 2)],
              rune: g.t,
              charge: ch,
            });
          continue;
        }
        const made = noForge ? null : forgeFor(g);
        if (made) {
          const at = origins?.find((k) => g.cells.includes(k)) ?? g.longest[Math.floor(g.longest.length / 2)];
          spawns.push(
            made === 'd20a'
              ? { at, rune: g.t, die: 'd20a' }
              : { at, rune: g.t, die: 'd20', charge: lineCharge(swipe, groupAxis(g)) },
          );
        }
      }
      for (const k of [...clear]) {
        const [r, c] = rc(k);
        for (const [dr, dc] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ])
          if (type(r + dr, c + dc) === 'skull') clear.add(key(r + dr, c + dc));
      }
      const inGroups = new Set(groups.flatMap((g) => g.cells));
      // lightning runes in a match go off; a charged rune caught in a blast goes off too
      const { blasts, hitCells } = chainBlasts(
        [...inGroups].flatMap((k) => {
          const ch = grid[rc(k)[0]][rc(k)[1]]?.charge;
          return ch ? [[k, ch] as [number, Charge]] : [];
        }),
        inGroups,
      );
      // a new lightning rune or die is safe from this round's blasts
      for (const sp of spawns) hitCells.delete(sp.at);
      await strikeGroups(
        groups,
        [...clear].filter((k) => !inGroups.has(k) && !hitCells.has(k)),
        m,
        combo,
        spawns,
      );
      if (blasts.length) await lightning(blasts, [...hitCells], m);
      await wait(80);
      await collapse();
      origins = null;
      swipe = null;
      await flushBanners();
      if (checkEnd()) return;
    }
  }

  /* ---------- enemy turn ---------- */
  async function enemyTurn() {
    if (CL) return clashEnemyTurn();
    for (const k of ZONES) {
      const f = S.foes[k];
      if (f.alive && f.burn > 0) {
        hit(k, N.burnPerStack * f.burn, 'burn');
        f.burn--;
        render();
        await wait(260);
        if (checkEnd()) return;
      }
    }
    await flushBanners();
    for (const k of ZONES) {
      const f = S.foes[k];
      if (!f.alive || S.over) continue;
      f.cd--;
      render();
      if (f.cd <= 0) {
        await act(k);
        f.cd = f.every;
        render();
        if (checkEnd()) return;
      }
    }
  }
  /**
   * Clash: burn ticks, then each enemy left to right: its charge bar fills (from the matches that hit it and a
   * trickle); full, it fires its special and empties, else it makes its basic attack.
   */
  async function clashEnemyTurn() {
    if (TEST) return; // the test bench: she never attacks on her own
    for (const k of ZONES) {
      const f = S.foes[k];
      if (f.alive && f.burn > 0) {
        const dmg = N.burnPerStack * f.burn;
        f.burn--;
        hitEnemy(k, dmg, 'burn');
        render();
        await wait(260);
        if (checkEnd()) return;
      }
    }
    await flushBanners();
    for (const k of ZONES) {
      const f = S.foes[k];
      f.mana = f.alive ? chargeAfterTurn(f.mana, f.hits, CL!) : 0;
      f.hits = 0;
    }
    render();
    await wait(260);
    for (const k of ZONES) {
      const f = S.foes[k];
      if (!f.alive || S.over) continue;
      if (f.mana >= 100) await special(k);
      else if (--f.cd <= 0) {
        await strikeParty(k);
        f.cd = f.every;
      }
      render();
      if (checkEnd()) return;
    }
  }
  /** Clash: the enemy lunges and the party takes its basic attack. */
  async function strikeParty(k: Zone) {
    const f = S.foes[k],
      body = pods[k].querySelector('.er-ce-body')!;
    const move = playMove(k, 'attack');
    if (move) {
      // her own attack: the blow lands a little past its middle
      await wait(move * 0.55);
    } else {
      await tw(body, { scale: 0.97, y: 4, duration: 0.14, ease: 'power1.out' });
      await tw(body, { scale: 1.1, y: -6, duration: 0.16, ease: 'power3.in' });
      gsap.to(body, { scale: 1, y: 0, duration: 0.35, ease: 'power2.out' });
    }
    const h = pickHero(k);
    await foeShot(k, h.id);
    onHero(k, basicAttack(f.def!, f.hp, f.max), h);
    await wait(260);
  }
  /** Clash: a hero falls: her card greys, her power and charge are gone, and her runes hit for 1. */
  function heroFalls(id: HeroId) {
    const h = HEROES.find((x) => x.id === id)!;
    S.charge[id] = 0;
    heroCard(id).classList.add('er-dead');
    S.queue.push([esc(h.name) + ' falls', 'The rest fight on: her runes now hit for 1']);
    tone(150, 0.5, 'sawtooth', 0.06, 0.4);
  }
  /**
   * Clash targeting (2026-12-16, Hadar: "each enemy attack a different hero each time, what should be the logic"):
   * each attack picks a living hero at random (seeded), never the one this enemy hit last while another stands.
   */
  function pickHero(k: Zone): HeroDef {
    const live = HEROES.filter(up);
    const fresh = live.filter((h) => h.id !== S.lastTarget[k]);
    const pool = fresh.length ? fresh : live;
    const h = pool[rand(pool.length)];
    S.lastTarget[k] = h.id;
    return h;
  }
  /** Clash: an enemy's hit lands on one hero; her faction makes it Strong! or Weak against that hero's. */
  function onHero(k: Zone, dmg: number, h = pickHero(k)) {
    const r = attackOnHero(dmg, S.foes[k].def!.element, h.rune, CL!),
      card = root.querySelector<HTMLElement>(`.er-hc[data-h=${h.id}]`)!;
    const [x, y] = appXY(card);
    cardSlash(k, card);
    hitFlash(x, y - 10, r.affinity === 'strong');
    gsap.fromTo(
      card,
      { y: -10, filter: 'brightness(2.2) sepia(1) hue-rotate(-30deg)' },
      { y: 0, filter: 'none', duration: 0.45, ease: 'power2.out' },
    );
    if (r.affinity === 'strong') float('Strong!', 'tag-strong', x, y - 50);
    else if (r.affinity === 'weak') float('Weak', 'tag-weak', x, y - 44);
    hurt(r.dmg, h.id);
  }
  /** Clash: a claw slash of the enemy's colour across one hero's card. */
  function cardSlash(k: Zone, card: HTMLElement) {
    const b = card.getBoundingClientRect(),
      a = app.getBoundingClientRect(),
      C = COL[S.foes[k].def!.element],
      flip = Math.random() < 0.5 ? 1 : -1;
    const x = b.left - a.left,
      y = b.top - a.top;
    void slash(
      x + b.width * (flip > 0 ? 0.05 : 0.95),
      y + b.height * 0.15,
      x + b.width * (flip > 0 ? 0.95 : 0.05),
      y + b.height * 0.7,
      flip * 0.6,
      0.12,
      0.5,
      C[0],
      true,
    );
  }
  /**
   * Clash: the enemy's attack flies at a hero: her faction rune, glowing, with a coloured trail, from her body down to
   * the hero's card (2026-12-16, Hadar: "try to improve animations"). Resolves as it lands.
   */
  function foeShot(k: Zone, id: HeroId, delay = 0, big = false): Promise<void> {
    const el = S.foes[k].def!.element,
      [x0, y0] = foeXY(k),
      [x1, y1] = appXY(heroCard(id));
    if (reduce) return wait(120 + delay * 1000);
    const p = document.createElement('img');
    p.className = 'er-proj er-bolt';
    p.src = IMG[el];
    fx.appendChild(p);
    const sc = big ? 1.5 : 1.15;
    gsap.set(p, { x: x0, y: y0, scale: 0.3, opacity: 0 });
    const cx = (x0 + x1) / 2 + (Math.random() * 120 - 60),
      cy = Math.min(y0, y1) - 40;
    const o = { t: 0 };
    return tw(o, {
      t: 1,
      duration: 0.42,
      delay,
      ease: 'power2.in',
      onStart: () => void gsap.to(p, { opacity: 1, scale: sc, duration: 0.12 }),
      onUpdate: () => {
        const t = o.t,
          u = 1 - t,
          qx = u * u * x0 + 2 * u * t * cx + t * t * x1,
          qy = u * u * y0 + 2 * u * t * cy + t * t * y1;
        gsap.set(p, { x: qx, y: qy, rotation: t * 540 });
        afterimage(el, qx, qy, sc, TRAIL[el]);
      },
    }).then(() => {
      p.remove();
      ring(x1, y1 - 10, COL[el][0], big ? 3 : 2, big ? 9 : 6);
    });
  }

  /** Clash: the enemy's special: its name over her, a bigger lunge and a shake, then its effect. */
  async function special(k: Zone) {
    const f = S.foes[k],
      D = f.def!,
      sp = D.special,
      el = pods[k],
      body = el.querySelector('.er-ce-body')!;
    f.mana = 0;
    banner(esc(sp.name), esc(D.name) + ' · ' + esc(sp.text));
    el.classList.add('er-ce-casting');
    tone(180, 0.5, 'sawtooth', 0.06, 0.5);
    const move = playMove(k, 'attack');
    if (move) {
      await tw(body, { scale: 1.06, duration: Math.min(0.3, move / 2000), ease: 'power1.out' });
      await wait(move * 0.45);
      gsap.to(body, { scale: 1, duration: 0.45, ease: 'power2.out' });
    } else {
      await tw(body, { scale: 0.94, y: 6, duration: 0.3, ease: 'power1.out' });
      await tw(body, { scale: 1.18, y: -10, duration: 0.2, ease: 'power3.in' });
      gsap.to(body, { scale: 1, y: 0, duration: 0.45, ease: 'power2.out' });
    }
    el.classList.remove('er-ce-casting');
    shake();
    if (sp.dmg) {
      const who = specialTargets(sp.pattern, HEROES.filter(up), rand);
      if (sp.pattern === 'double') {
        // one hero, struck twice in a row
        for (let i = 0; i < who.length; i++) {
          await foeShot(k, who[i].id, 0, true);
          if (!S.over) onHero(k, sp.dmg, who[i]);
          await wait(120);
        }
      } else if (sp.pattern === 'pair') {
        // two heroes at once
        await Promise.all(who.map((h, i) => foeShot(k, h.id, i * 0.06, true)));
        for (const h of who) if (!S.over) onHero(k, sp.dmg, h);
      } else {
        // every hero: a wide sweep of her colour across the whole party row, then each card is hit
        await bossSweep(k);
        for (const h of who) if (!S.over) onHero(k, sp.dmg, h);
      }
    }
    if (sp.curse) await curse(sp.curse, appXY(body));
    if (sp.allyCharge)
      for (const z of ZONES) {
        const o2 = S.foes[z];
        if (z === k || !o2.alive) continue;
        o2.mana = Math.min(100, o2.mana + sp.allyCharge);
        gsap.fromTo(pods[z].querySelector('.er-ce-mana'), { scale: 1.4 }, { scale: 1, duration: 0.4 });
      }
    render();
    await wait(450);
  }
  /** Clash: the boss's special: a broad blade of her colour sweeps across the party row. */
  async function bossSweep(k: Zone) {
    const a = app.getBoundingClientRect(),
      b = $('.er-party').getBoundingClientRect(),
      C = COL[S.foes[k].def!.element],
      y = b.top - a.top + b.height * 0.45;
    gsap.fromTo(redFlash, { opacity: 0.8 }, { opacity: 0, duration: 0.6 });
    void slash(b.left - a.left - 30, y - 40, b.right - a.left + 30, y + 30, 0.25, 0.22, 1.6, C[0], false);
    later(
      () =>
        void slash(b.right - a.left + 30, y - 30, b.left - a.left - 30, y + 40, -0.25, 0.22, 1.2, C[1] ?? C[0], true),
      140,
    );
    if (!reduce) gsap.fromTo(app, { x: -12 }, { x: 0, duration: 0.5, ease: 'elastic.out(1,.25)' });
    await wait(300);
  }
  /** Runes picked by the seeded RNG fly from the enemy and become skulls. */
  async function curse(n: number, [sx, sy]: [number, number]) {
    const pool: number[] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (isRune(type(r, c))) pool.push(key(r, c));
    const picks: number[] = [];
    for (let i = 0; i < n && pool.length; i++) picks.push(pool.splice(rand(pool.length), 1)[0]);
    await Promise.all(
      picks.map((k2, i) => {
        const [r, c] = rc(k2),
          [x, y] = cellXY(r, c);
        const p = document.createElement('img');
        p.className = 'er-proj';
        p.src = IMG.skull;
        fx.appendChild(p);
        gsap.set(p, { x: sx, y: sy, scale: 0.4 });
        return tw(p, { x, y, scale: 1, duration: 0.45, delay: i * 0.08, ease: 'power2.inOut' }).then(() => {
          p.remove();
          tile(r, c).el.remove();
          grid[r][c] = makeTile('skull', r, c);
          gsap.from(tile(r, c).el, { scale: 1.6, opacity: 0, duration: 0.25 });
        });
      }),
    );
    await wait(250);
  }
  async function act(k: Zone) {
    const V = S.foes.vexa;
    const vexaHex = k === 'vexa' && !WARDS && V.next === 'hex';
    if (k === 'vexa' && !WARDS) V.next = vexaHex ? 'lash' : 'hex';
    if (k === 'right' || vexaHex) {
      const n = vexaHex ? (V.enraged ? N.foes.vexa.rageCurse : N.foes.vexa.curse) : N.foes.right.curse;
      banner(vexaHex ? 'Hex' : esc(N.foes.right.name), `Curses ${n === 3 ? 'three' : n === 4 ? 'four' : n} runes`);
      const stone = vexaHex ? pods.vexa : pods.right.querySelector<HTMLElement>('.er-stone')!;
      if (vexaHex) {
        gsap.fromTo(boss, { scale: 1 }, { scale: 1.05, duration: 0.2, yoyo: true, repeat: 1 });
        gsap.fromTo(bossFlash, { opacity: 0.4 }, { opacity: 0, duration: 0.5 });
      } else gsap.fromTo(stone, { scale: 1 }, { scale: 1.25, duration: 0.2, yoyo: true, repeat: 1 });
      const pool: number[] = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (isRune(type(r, c))) pool.push(key(r, c));
      const picks: number[] = [];
      for (let i = 0; i < n && pool.length; i++) picks.push(pool.splice(rand(pool.length), 1)[0]);
      const [sx, sy] = appXY(stone);
      tone(180, 0.5, 'sawtooth', 0.06, 0.5);
      await Promise.all(
        picks.map((k2, i) => {
          const [r, c] = rc(k2),
            [x, y] = cellXY(r, c);
          const p = document.createElement('img');
          p.className = 'er-proj';
          p.src = IMG.skull;
          fx.appendChild(p);
          gsap.set(p, { x: sx, y: sy, scale: 0.4 });
          return tw(p, { x, y, scale: 1, duration: 0.45, delay: i * 0.08, ease: 'power2.inOut' }).then(() => {
            p.remove();
            tile(r, c).el.remove();
            grid[r][c] = makeTile('skull', r, c);
            gsap.from(tile(r, c).el, { scale: 1.6, opacity: 0, duration: 0.25 });
          });
        }),
      );
      await wait(350);
      return;
    }
    const dmg = k === 'left' ? N.foes.left.dmg : V.enraged ? N.foes.vexa.rageDmg : N.foes.vexa.dmg;
    if (k === 'left') {
      const stone = pods.left.querySelector('.er-stone')!;
      await tw(stone, { y: 24, scale: 1.2, duration: 0.15, ease: 'power2.in' });
      gsap.to(stone, { y: 0, scale: 1, duration: 0.3 });
    } else {
      banner(V.enraged ? 'Soul Rend' : 'Soul Lash');
      if (FIG) {
        // She gathers, then lunges at the party.
        await tw(boss, { scale: 0.97, y: 4, duration: 0.2, ease: 'power1.out' });
        await tw(boss, { scale: 1.14, y: -6, duration: 0.22, ease: 'power3.in' });
        gsap.to(boss, { scale: 1, y: 0, duration: 0.45, delay: 0.1, ease: 'power2.out' });
      } else {
        await tw(boss, { scale: 1.08, duration: 0.25, ease: 'power2.in' });
        gsap.to(boss, { scale: 1, duration: 0.4 });
      }
    }
    hurt(dmg);
    await wait(450);
  }
  /** Heals the party: Clash gives every living hero the same share of her own health (Hadar: "heal does all heroes"). */
  function gain(n: number) {
    if (!CL) {
      const real = Math.min(n, S.maxHp - S.hp);
      S.hp += real;
      return real;
    }
    let real = 0;
    for (const h of HEROES) {
      if (!up(h)) continue;
      const add = Math.min(Math.round((n * S.hhMax[h.id]!) / S.maxHp), S.hhMax[h.id]! - S.hh[h.id]!);
      S.hh[h.id]! += add;
      real += add;
      if (add > 0) {
        const [x, y] = appXY(heroCard(h.id));
        float('+' + add, 'heal', x, y - 30);
      }
    }
    syncHp();
    return real;
  }
  const heroCard = (id: HeroId) => root.querySelector<HTMLElement>(`.er-hc[data-h=${id}]`)!;
  function syncHp() {
    if (CL) S.hp = HEROES.reduce((n, h) => n + S.hh[h.id]!, 0);
  }
  function hurt(n: number, who?: HeroId) {
    const absorbed = Math.min(S.armor, n);
    S.armor -= absorbed;
    const real = n - absorbed;
    if (CL && who) {
      const was = S.hh[who]!;
      S.hh[who] = Math.max(0, was - real);
      syncHp();
      const [hx, hy] = appXY(heroCard(who));
      float('−' + real, 'hurt', hx, hy - 10);
      if (absorbed) float(absorbed + ' blocked', 'armor', hx, hy - 40);
      if (was > 0 && S.hh[who] === 0) heroFalls(who);
      gsap.fromTo(redFlash, { opacity: real ? 0.6 : 0.2 }, { opacity: 0, duration: 0.4 });
      thud(0.3);
      render();
      return;
    }
    S.hp = Math.max(0, S.hp - real);
    const [x, y] = appXY(heroBar);
    float('−' + real, 'hurt', x, y - 18);
    if (absorbed) float(absorbed + ' blocked', 'armor', x + 60, y - 30);
    gsap.fromTo(redFlash, { opacity: real ? 1 : 0.3 }, { opacity: 0, duration: 0.5 });
    if (!reduce) gsap.fromTo(app, { x: -8 }, { x: 0, duration: 0.4, ease: 'elastic.out(1,.25)' });
    thud(0.35);
    render();
  }

  /* ---------- player actions ---------- */
  async function playSwap(a: number, b: number) {
    if (S.busy || S.over) return;
    S.busy = true;
    setSel(null);
    const [r1, c1] = rc(a),
      [r2, c2] = rc(b),
      A = tile(r1, c1),
      B = tile(r2, c2);
    if (isDie(A.type) || isDie(B.type)) {
      S.busy = false;
      const [dr, dc] = isDie(A.type) ? [r1, c1] : [r2, c2];
      return rollDie(dr, dc);
    }
    tone(330, 0.05, 'sine', 0.05);
    swapData(a, b);
    await Promise.all([slide(A.el, r2, c2), slide(B.el, r1, c1)]);
    if (!findGroups().length) {
      swapData(a, b);
      tone(140, 0.12, 'square', 0.05);
      await Promise.all([slide(A.el, r1, c1), slide(B.el, r2, c2)]);
      S.busy = false;
      return;
    }
    S.moves++;
    hideHint();
    await resolve([b, a], 1, swapAxis(a, b));
    await afterMove(true);
  }
  async function afterMove(enemy: boolean) {
    if (!S.over && enemy) await enemyTurn();
    if (!S.over && !hasMoves()) await reshuffle();
    render();
    checkEnd();
    // a panel due from the last blows (the boss stepping in) plays now rather than at the next move
    if ((comicDue || phaseDue.length) && !S.over) await flushBanners();
    S.busy = false;
  }
  // the d20: flick it at a target (or tap to throw at the foe above it); d20 + party bonus against a DC
  function throwDieEl(t: Die, rune: Rune, x: number, y: number) {
    const el = document.createElement('div'),
      z = s * 1.05;
    el.className = 'er-tdie';
    el.style.width = el.style.height = z + 'px';
    el.innerHTML = dieHTML(t, rune, z);
    fx.appendChild(el);
    gsap.set(el, { x, y, xPercent: -50, yPercent: -50 });
    return el;
  }
  async function flyDie(
    el: HTMLElement,
    rune: Rune,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    i: number,
    sides = 20,
  ) {
    const cx = (x0 + x1) / 2 + (i ? 30 : -30),
      cy = Math.min(y0, y1) - 130 - i * 20,
      prog = { t: 0 },
      dn = el.querySelector('.er-dn')!,
      C = COL[rune] || FIRE;
    let last = 0;
    await tw(prog, {
      t: 1,
      duration: 0.72,
      delay: i * 0.08,
      ease: 'power1.inOut',
      onUpdate: () => {
        const t = prog.t,
          u = 1 - t;
        gsap.set(el, {
          x: u * u * x0 + 2 * u * t * cx + t * t * x1,
          y: u * u * y0 + 2 * u * t * cy + t * t * y1,
          rotation: t * 1080,
          scale: 1 + 0.55 * Math.sin(Math.PI * t),
        });
        const now = performance.now();
        if (now - last > 55) {
          last = now;
          dn.textContent = String(1 + rnd(sides));
          tone(600 + rnd(400), 0.02, 'square', 0.02);
        }
        emit({
          x: num(gsap.getProperty(el, 'x')),
          y: num(gsap.getProperty(el, 'y')),
          vx: Math.random() - 0.5,
          vy: Math.random() - 0.5,
          drag: 0.9,
          decay: 0.05,
          size: 3 + Math.random() * 3,
          col: C[rnd(C.length)],
        });
      },
    });
    thud(0.25);
    ring(x1, y1, 'rgba(255,220,160,1)', 2.5, 10);
    await tw(el, {
      keyframes: [
        { y: y1 - 26, scaleY: 1.05, duration: 0.14, ease: 'power2.out' },
        { y: y1, scaleY: 0.85, scaleX: 1.12, duration: 0.12, ease: 'power2.in' },
        { scaleY: 1, scaleX: 1, duration: 0.3, ease: 'elastic.out(1,.4)' },
      ],
    });
  }
  /* ---------- lightning ---------- */
  /** Blasts from lightning runes: a beam down a column, a burst over a 3x3; every rune caught strikes. */
  async function lightning(blasts: [number, Charge][], cells: number[], m: number) {
    crack();
    for (const [k, ch] of blasts) {
      const [r, c] = rc(k);
      if (ch === 'bolt') beam(c, r);
      else if (ch === 'row') rowBeam(r, c);
      else if (ch === 'plus') crossBlast(r, c);
      else if (ch === 'shard') shardBlast(r, c);
      else storm(r, c);
    }
    shake();
    await wait(220);
    await clearCells(cells, m);
  }
  /** The bolt: lightning falls from the sky down the whole column, twice, and the column lights up. */
  function beam(c: number, from = 0) {
    const [x, top] = cellXY(0, c),
      [, bot] = cellXY(ROWS - 1, c),
      [, hy] = cellXY(from, c),
      y0 = top - s * 1.6,
      y1 = bot + s * 0.4;
    wash(x - s / 2, top - s / 2, s, bot - top + s);
    bolt(x, y0, x, y1, { w: 5, jag: 0.06, forks: 4 });
    later(() => bolt(x, y0, x, y1, { w: 3.5, jag: 0.08, forks: 2, decay: 0.07 }), 90);
    emit({ x, y: hy, size: s * 1.1, decay: 0.07, col: 'rgba(170,220,255,1)' });
    for (let r = 0; r < ROWS; r++) {
      const [, py] = cellXY(r, c);
      later(() => {
        emit({ x, y: py, size: s * 0.55, decay: 0.06, col: 'rgba(150,210,255,1)' });
        sparks(x, py, 7);
      }, r * 25);
    }
  }
  /** The row bolt: lightning tears across the whole row from both sides, and the row lights up. */
  function rowBeam(r: number, from: number) {
    const [left, y] = cellXY(r, 0),
      [right] = cellXY(r, COLS - 1),
      [hx] = cellXY(r, from),
      x0 = left - s * 0.9,
      x1 = right + s * 0.9;
    wash(left - s / 2, y - s / 2, right - left + s, s);
    bolt(x0, y, x1, y, { w: 5, jag: 0.06, forks: 4 });
    later(() => bolt(x1, y, x0, y, { w: 3.5, jag: 0.08, forks: 2, decay: 0.07 }), 90);
    emit({ x: hx, y, size: s * 1.1, decay: 0.07, col: 'rgba(170,220,255,1)' });
    for (let c = 0; c < COLS; c++) {
      const [px] = cellXY(r, c);
      later(
        () => {
          emit({ x: px, y, size: s * 0.55, decay: 0.06, col: 'rgba(150,210,255,1)' });
          sparks(px, y, 7);
        },
        Math.abs(c - from) * 25,
      );
    }
  }
  /** The storm: arcs crackle out from the rune to every cell around it, with a shockwave. */
  /** Clash's cross rune: a burst of its colour through itself and its four neighbours. */
  function crossBlast(r: number, c: number) {
    const [x, y] = cellXY(r, c),
      t = blastRunes.get(key(r, c)) ?? 'ruby',
      C = COL[t];
    wash(x - s * 1.5, y - s / 2, s * 3, s, 0.04);
    wash(x - s / 2, y - s * 1.5, s, s * 3, 0.04);
    ring(x, y, 'rgba(255,255,255,1)', 4, s * 0.3);
    emit({ x, y, size: s * 1.2, decay: 0.07, col: C[0] });
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const [tx, ty] = cellXY(r + dr, c + dc);
      for (let i = 0; i < 10; i++)
        emit({
          x,
          y,
          vx: ((tx - x) / s) * (3 + Math.random() * 3),
          vy: ((ty - y) / s) * (3 + Math.random() * 3),
          drag: 0.88,
          decay: 0.05,
          size: 3 + Math.random() * 3,
          col: C[i % C.length],
        });
    }
    sparks(x, y, 20);
  }
  /** Clash's shard: it flares, then light leaps to every rune of its kind. */
  function shardBlast(r: number, c: number) {
    const [x, y] = cellXY(r, c),
      t = blastRunes.get(key(r, c)) ?? 'ruby',
      C = COL[t];
    ring(x, y, 'rgba(255,240,200,1)', 5, s * 0.4);
    emit({ x, y, size: s * 1.6, decay: 0.06, col: C[0] });
    let i = 0;
    for (const k of shardCells(types(), t, key(r, c))) {
      if (k === key(r, c)) continue;
      const [tx, ty] = cellXY(...rc(k));
      later(() => {
        bolt(x, y, tx, ty, { w: 2.6, jag: 0.12, forks: 0, decay: 0.06 });
        ring(tx, ty, C[0], 2.5, s * 0.25);
      }, i++ * 30);
    }
    sparks(x, y, 30);
  }
  function storm(r: number, c: number) {
    const [x, y] = cellXY(r, c),
      r0 = Math.max(0, r - 1),
      r1 = Math.min(ROWS - 1, r + 1),
      c0 = Math.max(0, c - 1),
      c1 = Math.min(COLS - 1, c + 1),
      [ax, ay] = cellXY(r0, c0),
      [bx, by] = cellXY(r1, c1);
    wash(ax - s / 2, ay - s / 2, bx - ax + s, by - ay + s, 0.03);
    emit({ x, y, size: s * 1.2, decay: 0.07, col: 'rgba(170,220,255,1)' });
    ring(x, y, 'rgba(255,255,255,1)', 4.5, s * 0.3);
    later(() => ring(x, y, 'rgba(120,190,255,1)', 3.2, s * 0.3), 80);
    let i = 0;
    for (let rr = r0; rr <= r1; rr++)
      for (let cc = c0; cc <= c1; cc++) {
        if (rr === r && cc === c) continue;
        const [tx, ty] = cellXY(rr, cc);
        later(() => {
          bolt(x, y, tx, ty, { w: 3, jag: 0.22, forks: 1, decay: 0.06 });
          sparks(tx, ty, 6);
        }, i++ * 22);
      }
    // and one more round of arcs as it fades
    later(() => {
      for (const [dx, dy] of [
        [-1, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
      ])
        bolt(x, y, x + dx * s * 1.2, y + dy * s * 1.2, { w: 2.2, jag: 0.3, forks: 0, decay: 0.08 });
    }, 200);
    sparks(x, y, 30);
  }
  /** Breaks these cells: runes strike (their damage, healing, armor), skulls shatter, dice stay. */
  async function clearCells(cells: number[], m: number) {
    const live = cells.filter((k) => {
      const t = type(rc(k)[0], rc(k)[1]);
      return t && !isDie(t);
    });
    if (!live.length) return;
    await strike(live, m);
    removeCells(live);
    render();
  }
  function randomRunes(n: number, not?: Rune) {
    const pool: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const t = type(r, c);
        if (isRune(t) && t !== not) pool.push(key(r, c));
      }
    const out: number[] = [];
    for (let i = 0; i < n && pool.length; i++) out.push(pool.splice(rand(pool.length), 1)[0]);
    return out;
  }

  /* ---------- the thrown die (2026-11-25): Playful Roll's 3D throw, and a random fate ---------- */
  const faces = facesFor(o.d20Fates);
  let dice: DiceStage | null = null,
    diceFailed = false,
    /** Set while a Blade Storm's matches resolve, so the storm can't forge the next golden die. */
    noForge = false;
  const diceHost = $('.er-dice');
  function diceStage() {
    if (dice || diceFailed) return dice;
    try {
      dice = new DiceStage(
        diceHost,
        synthSounds(
          () => (muted ? null : ac),
          (p) => o.haptic(p),
          () => outNode(),
        ),
        reduce,
        (x, y, n) => sparks(x, y, n),
        faces.map((id) => FATE_ICON[id]),
      );
    } catch {
      diceFailed = true; // no WebGL: the die flies the old way
    }
    return dice;
  }
  async function applyFate(f: FateRoll, at: [number, number]) {
    shake();
    switch (f.fate.id) {
      case 'bladeStorm': {
        // every rune and skull on the board turns to blades, one wave down the board, then they all match
        tone(160, 0.6, 'sawtooth', 0.07, 4);
        for (let r = 0; r < ROWS; r++)
          for (let c = 0; c < COLS; c++) {
            const old = grid[r][c];
            if (!old || isDie(old.type) || old.type === 'blade') continue;
            old.el.remove();
            grid[r][c] = makeTile('blade', r, c, 'ruby', old.charge);
            const el = tile(r, c).el;
            gsap.from(el, {
              scale: 0,
              rotation: -180,
              duration: 0.35,
              delay: r * 0.06 + c * 0.02,
              ease: 'back.out(2)',
            });
            const [x, y] = cellXY(r, c);
            later(() => sparks(x, y, 4), (r * 0.06 + c * 0.02) * 1000);
          }
        await wait(ROWS * 60 + 400);
        noForge = true;
        break;
      }
      case 'heroSurge': {
        // a random hero (decided with the roll) unleashes their power, for free
        const h = HEROES[f.hero % HEROES.length];
        burst(at[0], at[1], true);
        await wait(250);
        await unleash(h.id);
        break;
      }
      case 'tempest': {
        // runes charge with lightning one by one, then the whole storm goes off together
        const cells = randomRunes(FATE.tempestRunes),
          blasts: [number, Charge][] = [];
        for (const k of cells) {
          const [r, c] = rc(k),
            ch = (['bolt', 'row', 'storm'] as const)[rand(3)];
          const [x, y] = cellXY(r, c);
          bolt(at[0], at[1], x, y, { w: 3.5, jag: 0.16, forks: 1, decay: 0.05 });
          crack();
          charge(r, c, ch);
          blasts.push([k, ch]);
          await wait(160);
        }
        await wait(350);
        const hit = new Set<number>();
        for (const [k, ch] of blasts) blastCells(ch, ...rc(k)).forEach((x) => hit.add(x));
        // the bolts are spent as they go off
        for (const [k] of blasts) {
          const [r, c] = rc(k),
            t = tile(r, c);
          if (t) t.charge = undefined;
        }
        await lightning(blasts, [...hit], 1);
        break;
      }
    }
    render();
  }
  async function rollDie(r: number, c: number, target?: Zone) {
    if (S.busy || S.over) return;
    S.busy = true;
    setSel(null);
    S.moves++;
    hideHint();
    const t = tile(r, c),
      dieType = t.type as Die,
      rune = t.rune || 'ruby',
      ch = t.charge;
    let tgt: Zone = target || S.lock || zone(c);
    if (!S.foes[tgt].alive) tgt = liveZone(tgt);
    const [x0, y0] = cellXY(r, c);
    gsap.to(t.el, { scale: 0, opacity: 0, duration: 0.2, onComplete: () => t.el.remove() });
    grid[r][c] = null;
    if (dieType === 'd20' && ch) await fireLightningDie(r, c, ch);
    else if (dieType === 'd20') await rollD10At(rune, tgt, x0, y0);
    else await throwD20(dieType, rune, tgt, x0, y0);
    if (dead) return;
    await wait(400);
    await flushBanners();
    await collapse();
    if (!checkEnd()) await resolve(null);
    noForge = false;
    await afterMove(true);
  }
  /**
   * The lightning die (a match of 4, 2026-11-29): tapped, it bursts into the lightning it was forged with, along the
   * row or the column of the swipe that made it; every rune on the line strikes and charged runes caught go off.
   */
  async function fireLightningDie(r: number, c: number, ch: Charge) {
    const k = key(r, c),
      [x, y] = cellXY(r, c);
    ring(x, y, 'rgba(220,240,255,1)', 4, s * 0.3);
    sparks(x, y, 24);
    const { blasts, hitCells } = chainBlasts([[k, ch]], new Set([k]));
    await lightning(blasts, [...hitCells], 1);
  }
  /** The silver d10 (a debug-placed die without lightning): it spins up to the foe and strikes for its roll. Damage only. */
  async function rollD10At(rune: Rune, tgt: Zone, x0: number, y0: number) {
    const d = rollD10(rng, o.d10Damage);
    let [x1, y1] = foeXY(tgt);
    if (!WARDS) x1 = Math.max(60, Math.min(app.clientWidth - 60, x0 * 0.5 + app.clientWidth * 0.25));
    y1 += 12;
    const el = throwDieEl('d20', rune, x0, y0);
    await flyDie(el, rune, x0, y0, x1, y1, 0, 10);
    const dn = el.querySelector<HTMLElement>('.er-dn')!;
    dn.textContent = String(d.roll);
    gsap.fromTo(dn, { scale: 1.8 }, { scale: 1, duration: 0.3, ease: 'back.out(3)' });
    const crit = d.roll === 10;
    hit(tgt, d.dmg, crit ? 'crit' : undefined);
    if (crit) {
      burst(x1, y1, true);
      gsap.fromTo(bossFlash, { opacity: 0.8 }, { opacity: 0, duration: 0.45 });
      tone(660, 0.3, 'triangle', 0.12, 1.5);
    } else {
      sparks(x1, y1, 16);
      tone(440, 0.15, 'triangle', 0.08, 1.2);
    }
    banner(`${d.roll}${crit ? ' · Critical' : ''}`, `d10 · ${d.dmg} damage`);
    later(() => gsap.to(el, { opacity: 0, scale: 0.4, duration: 0.3, onComplete: () => el.remove() }), 900);
    await wait(500);
  }
  /** The gold d20 (a match of 5): Playful Roll's 3D throw, and one of three big fates. */
  async function throwD20(dieType: Die, rune: Rune, tgt: Zone, x0: number, y0: number) {
    const stage3d = diceStage();
    let f: FateRoll, at: [number, number];
    if (stage3d) {
      // the die comes into the hand over the dimmed board; it is decided the moment it leaves the hand
      diceHost.dataset.on = 'true';
      const hint = $('.er-throw-hint');
      hint.textContent = 'Flick or tap the golden die';
      gsap.to(hint, { opacity: 1, duration: 0.25 });
      tone(240, 0.5, 'sawtooth', 0.05, 3);
      await stage3d.aim({
        count: 1,
        sigil: null,
        tableTop: bossbar.offsetTop + bossbar.offsetHeight,
        onGrab: () => void gsap.to(hint, { opacity: 0, duration: 0.2 }),
      });
      gsap.to(hint, { opacity: 0, duration: 0.2 });
      if (dead) return;
      f = rollFate(rng, HEROES.length, faces);
      await stage3d.throwHeld({ results: [f.roll], hang: ['short'] });
      if (dead) return;
      const p = stage3d.screenPoint(app, 0);
      at = [p.x, p.y];
      stage3d.flash(0xffd27a, 0.45, 0.35, 0);
      // the icon is read on the die, then the die goes and the fate's name takes its place
      await wait(700);
      if (dead) return;
      stage3d.shrinkAway(reduce ? 0 : 0.4);
      delete diceHost.dataset.on;
    } else {
      f = rollFate(rng, HEROES.length, faces);
      let [x1, y1] = foeXY(tgt);
      if (!WARDS) x1 = Math.max(60, Math.min(app.clientWidth - 60, x0 * 0.5 + app.clientWidth * 0.25));
      y1 += 12;
      const el = throwDieEl(dieType, rune, x0, y0);
      await flyDie(el, rune, x0, y0, x1, y1, 0);
      el.querySelector('.er-dn')!.innerHTML = fateIconSvg(f.fate.id, 'er-dn-icon');
      later(() => gsap.to(el, { opacity: 0, scale: 0.4, duration: 0.3, onComplete: () => el.remove() }), 1400);
      at = [x1, y1];
    }
    tone(660, 0.5, 'triangle', 0.15, 2);
    tone(990, 0.6, 'triangle', 0.1, 1.5);
    banner(`${fateIconSvg(f.fate.id, 'er-fate-icon')}${esc(f.fate.name)}`, esc(f.fate.text));
    burst(at[0], at[1], true);
    await wait(600);
    await applyFate(f, at);
  }
  async function power(id: HeroId) {
    if (S.busy || S.over || S.charge[id] < 100 || !up(HEROES.find((h) => h.id === id)!)) return;
    S.busy = true;
    setSel(null);
    S.charge[id] = 0;
    render();
    await unleash(id);
    if (!checkEnd()) await resolve(null);
    await afterMove(false);
  }
  /** A hero's power: the card lifts, the cut-in, then the power itself (charge and turn are the caller's). */
  async function unleash(id: HeroId) {
    const h = HEROES.find((x) => x.id === id)!,
      card = $(`.er-hc[data-h=${id}]`);
    gsap.fromTo(card, { y: 0 }, { y: -14, duration: 0.18, yoyo: true, repeat: 1, ease: 'power2.out' });
    await cutIn(h);
    shake();
    if (id === 'kael') {
      const cells: number[] = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (type(r, c) === 'blade') cells.push(key(r, c));
      await battleFocus(cells);
      await flushBanners();
      await wait(120);
      await collapse();
    } else if (id === 'garran') await shieldWall(card);
    else if (id === 'mara') await fireVolley(card);
    else await mendingHerbs(card);
  }

  /* ---------- cut-in ---------- */
  async function cutIn(h: HeroDef) {
    const el = $('.er-cutin'),
      band = el.querySelector('.er-band')!,
      lines = el.querySelector('.er-lines')!,
      img = el.querySelector<HTMLImageElement>('img.er-cut-hero')!,
      title = el.querySelector('.er-title')!,
      who = el.querySelector('.er-who')!,
      flash = el.querySelector('.er-flash')!;
    el.style.setProperty('--c1', h.c1);
    el.style.setProperty('--c2', h.c2);
    img.src = h.cut;
    title.textContent = h.power;
    who.textContent = h.name + ' · ' + h.text;
    sweep(h.c1);
    const tl = gsap.timeline();
    tl.set(el, { opacity: 1 })
      .set(flash, { opacity: 0 })
      .fromTo(el.querySelector('.er-dim'), { opacity: 0 }, { opacity: 1, duration: 0.15 }, 0)
      .fromTo(band, { scaleY: 0 }, { scaleY: 1, duration: 0.18, ease: 'power3.out' }, 0.05)
      .fromTo(lines, { x: 0 }, { x: -260, duration: 1.4, ease: 'none' }, 0)
      .fromTo(
        img,
        { xPercent: -260, opacity: 0 },
        { xPercent: -55, opacity: 1, duration: 0.3, ease: 'power3.out' },
        0.12,
      )
      .to(img, { xPercent: -45, duration: 0.75, ease: 'none' }, 0.42)
      .fromTo(title, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: 'back.out(2)' }, 0.3)
      .fromTo(who, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.2 }, 0.45)
      .to(img, { xPercent: 160, opacity: 0, duration: 0.22, ease: 'power3.in' }, 1.15)
      .to([title, who], { opacity: 0, duration: 0.15 }, 1.15)
      .to(band, { scaleY: 0, duration: 0.18, ease: 'power3.in' }, 1.2)
      .to(flash, { opacity: 0.5, duration: 0.05 }, 1.35)
      .to(flash, { opacity: 0, duration: 0.2 })
      .to(el, { opacity: 0, duration: 0.15 }, 1.4);
    tone(220, 0.35, 'sawtooth', 0.07, 3);
    later(() => tone(880, 0.5, 'triangle', 0.1, 1.2), 300 / (reduce ? 3 : 1));
    await new Promise<void>((r) =>
      tl.eventCallback('onComplete', () => {
        if (!dead) r();
      }),
    );
  }

  /* ---------- particles (canvas, additive glow) ---------- */
  const pc = $<HTMLCanvasElement>('.er-pfx'),
    px = pc.getContext('2d')!;
  let parts: Particle[] = [],
    slashes: Slash[] = [],
    walls: Wall[] = [],
    bolts: Bolt[] = [],
    washes: Wash[] = [],
    pRun = false,
    raf = 0;
  const arrows: Arrow[] = [],
    orbs: Orb[] = [];
  let ghosts: Ghost[] = [];
  /** The rune pictures as images, for the trails drawn on the canvas. */
  const runeImgs: Partial<Record<Rune | 'skull', HTMLImageElement>> = {};
  function runeImg(t: Rune | 'skull') {
    let im = runeImgs[t];
    if (!im) {
      im = new Image();
      im.src = IMG[t];
      runeImgs[t] = im;
    }
    return im;
  }
  const sprites: Record<string, HTMLCanvasElement> = {};
  function sprite(col: string) {
    if (sprites[col]) return sprites[col];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!,
      gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return (sprites[col] = c);
  }
  // the app's size, read when it changes (the particle loop asked for it every frame, a forced layout each time)
  let pW = 0,
    pH = 0;
  function sizeP() {
    // soft glows and trails: 1.5x is plenty, and a full-screen canvas at 2x is half as many pixels again to fill
    const d = Math.min(1.5, devicePixelRatio || 1);
    const w = app.clientWidth,
      h = app.clientHeight;
    // (setting a canvas's size clears it and makes a new one, even at the size it has)
    if (w === pW && h === pH && pc.width === Math.round(w * d)) return;
    pW = w;
    pH = h;
    pc.width = Math.round(pW * d);
    pc.height = Math.round(pH * d);
    px.setTransform(d, 0, 0, d, 0, 0);
  }
  function emit(p: Partial<Particle> & { x: number; y: number }) {
    parts.push({
      vx: 0,
      vy: 0,
      life: 1,
      decay: 0.03,
      size: 6,
      col: 'rgba(255,140,40,1)',
      drag: 0.96,
      grav: 0,
      grow: 0,
      ...p,
    });
    kick();
  }
  function kick() {
    if (!pRun && !dead) {
      pRun = true;
      raf = requestAnimationFrame(loop);
    }
  }
  function loop() {
    if (dead) return;
    const W = pW,
      H = pH;
    px.clearRect(0, 0, W, H);
    px.globalCompositeOperation = 'lighter';
    for (const w of washes) {
      // a cold wash over the cleared cells: bright in the middle, a lit rim
      const a = Math.max(0, w.life),
        cx = w.x + w.w / 2,
        cy = w.y + w.h / 2,
        g = px.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w.w, w.h) * 0.7);
      g.addColorStop(0, `rgba(200,235,255,${0.55 * a})`);
      g.addColorStop(0.6, `rgba(90,160,255,${0.3 * a})`);
      g.addColorStop(1, `rgba(40,90,255,${0.08 * a})`);
      px.fillStyle = g;
      px.beginPath();
      px.roundRect(w.x, w.y, w.w, w.h, 10);
      px.fill();
      px.strokeStyle = `rgba(190,230,255,${0.3 * a})`;
      px.lineWidth = 1.5;
      px.stroke();
      w.life -= w.decay;
    }
    washes = washes.filter((w) => w.life > 0);
    for (const b of bolts) {
      // a fresh fork every third frame makes it flicker like real lightning
      if (b.n++ % 3 === 0) b.paths = boltPaths(b);
      const a = Math.max(0, b.life),
        flick = 0.75 + Math.random() * 0.25;
      px.lineCap = 'round';
      px.lineJoin = 'round';
      b.paths.forEach((path, i) => {
        const k = i === 0 ? 1 : 0.45;
        for (const [w, c] of [
          [b.w * 3.2, `rgba(70,140,255,${0.28 * a * flick})`],
          [b.w * 1.4, `rgba(160,215,255,${0.8 * a * flick})`],
          [b.w * 0.45, `rgba(255,255,255,${a})`],
        ] as [number, string][]) {
          px.strokeStyle = c;
          px.lineWidth = w * k;
          px.beginPath();
          path.forEach(([x, y], j) => (j ? px.lineTo(x, y) : px.moveTo(x, y)));
          px.stroke();
        }
      });
      b.life -= b.decay;
    }
    bolts = bolts.filter((b) => b.life > 0);
    for (const sl of slashes) {
      // crescent slash: thick white core inside a cold glow
      const e = Math.min(1, sl.t),
        ex = sl.x0 + (sl.x1 - sl.x0) * e,
        ey = sl.y0 + (sl.y1 - sl.y0) * e,
        mx = (sl.x0 + ex) / 2 + sl.bow * (ey - sl.y0) * 0.25,
        my = (sl.y0 + ey) / 2 - sl.bow * (ex - sl.x0) * 0.25;
      px.globalAlpha = Math.max(0, sl.life);
      px.lineCap = 'round';
      for (const [w, c] of [
        [30, sl.glow],
        [14, 'rgba(230,240,255,0.7)'],
        [5, 'rgba(255,255,255,1)'],
      ] as [number, string][]) {
        px.strokeStyle = c;
        px.lineWidth = w * sl.scale * (0.4 + sl.life * 0.6);
        px.beginPath();
        px.moveTo(sl.x0, sl.y0);
        px.quadraticCurveTo(mx, my, ex, ey);
        px.stroke();
      }
      if (sl.t >= 1) sl.life -= sl.scale < 1 ? 0.09 : 0.045;
    }
    px.globalAlpha = 1;
    slashes = slashes.filter((sl) => sl.life > 0);
    for (const w of walls) {
      // Garran's barrier: two rows of glowing hexes growing out from the middle
      const r = 12,
        dx = r * 1.75,
        now = performance.now() / 1000;
      if (w.fade) w.life -= 0.035;
      for (let row = 0; row < 2; row++)
        for (let x = (row ? dx / 2 : 0) - dx; x < W + dx; x += dx) {
          if (Math.abs(x - W / 2) > w.t * (W / 2 + dx)) continue;
          const y = w.y - row * r * 1.5,
            a = Math.max(0, w.life) * (0.55 + 0.35 * Math.sin(now * 6 + x * 0.05));
          px.beginPath();
          for (let i = 0; i < 6; i++) {
            const an = Math.PI / 6 + (i * Math.PI) / 3;
            px.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r);
          }
          px.closePath();
          px.fillStyle = `rgba(80,150,255,${a * 0.25})`;
          px.fill();
          px.strokeStyle = `rgba(170,215,255,${a})`;
          px.lineWidth = 1.6;
          px.stroke();
        }
    }
    walls = walls.filter((w) => w.life > 0);
    for (const ob of orbs) {
      // a ball of light: coloured glow, white core, a slow pulse
      if (ob.r <= 0) continue;
      const pulse = 1 + 0.12 * Math.sin(performance.now() / 70 + ob.seed);
      px.globalAlpha = 0.9;
      const g = ob.r * 4.2 * pulse;
      px.drawImage(sprite(ob.col), ob.x - g / 2, ob.y - g / 2, g, g);
      px.globalAlpha = 1;
      const c = ob.r * 1.7 * pulse;
      px.drawImage(sprite('rgba(255,255,255,1)'), ob.x - c / 2, ob.y - c / 2, c, c);
    }
    for (const a of arrows) {
      const tr = a.trail;
      if (tr.length < 2) continue;
      for (let i = 1; i < tr.length; i++) {
        const f = i / tr.length;
        px.strokeStyle = `rgba(255,${(150 + 90 * f) | 0},${(60 + 120 * f) | 0},${f})`;
        px.lineWidth = 2 + 8 * f;
        px.lineCap = 'round';
        px.beginPath();
        px.moveTo(tr[i - 1][0], tr[i - 1][1]);
        px.lineTo(tr[i][0], tr[i][1]);
        px.stroke();
      }
      const [hx, hy] = tr[tr.length - 1];
      const z = a.big ? 48 : 34;
      px.globalAlpha = 1;
      px.drawImage(sprite('rgba(255,200,90,1)'), hx - z / 2, hy - z / 2, z, z);
    }
    for (const g of ghosts) {
      // a fading copy of a flying rune, left where it was
      g.life -= g.decay;
      if (g.life <= 0 || !g.img.complete || !g.img.naturalWidth) continue;
      const z = g.size * (0.6 + 0.4 * g.life);
      px.globalAlpha = 0.55 * g.life;
      px.drawImage(g.img, g.x - z / 2, g.y - z / 2, z, z);
    }
    px.globalAlpha = 1;
    ghosts = ghosts.filter((g) => g.life > 0);
    for (const p of parts) {
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.grav;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      p.size += p.grow;
      if (p.life <= 0) continue;
      px.globalAlpha = Math.min(1, p.life * 1.4);
      if (p.ring) {
        px.strokeStyle = p.col;
        px.lineWidth = 3 * p.life;
        px.beginPath();
        px.arc(p.x, p.y, p.size, 0, 6.283);
        px.stroke();
      } else {
        const z = p.size * (0.5 + p.life * 0.5) * 2;
        px.drawImage(sprite(p.col), p.x - z / 2, p.y - z / 2, z, z);
      }
    }
    px.globalAlpha = 1;
    parts = parts.filter((p) => p.life > 0);
    if (
      parts.length ||
      arrows.length ||
      slashes.length ||
      walls.length ||
      orbs.length ||
      bolts.length ||
      washes.length ||
      ghosts.length
    )
      raf = requestAnimationFrame(loop);
    else {
      pRun = false;
      px.clearRect(0, 0, W, H);
    }
  }
  function burst(x: number, y: number, big: boolean) {
    const n = big ? 70 : 36;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        v = 1.5 + Math.random() * (big ? 9 : 6);
      emit({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 1.5,
        grav: 0.14,
        drag: 0.93,
        decay: 0.018 + Math.random() * 0.03,
        size: 2 + Math.random() * 4,
        col: FIRE[i % 4],
      });
    }
    for (let i = 0; i < (big ? 14 : 7); i++)
      emit({
        x: x + Math.random() * 30 - 15,
        y: y + Math.random() * 20 - 10,
        vx: Math.random() * 2 - 1,
        vy: -0.6 - Math.random() * 1.2,
        drag: 0.98,
        decay: 0.012,
        size: 10 + Math.random() * 14,
        grow: 0.2,
        col: 'rgba(255,90,20,1)',
      });
    emit({ x, y, ring: true, size: 6, grow: big ? 5 : 3.2, decay: 0.05, col: 'rgba(255,210,140,1)' });
    emit({ x, y, size: big ? 60 : 38, decay: 0.08, col: 'rgba(255,240,200,1)' });
  }
  const hexA = (h: string) => {
    const n = parseInt(h.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},1)`;
  };
  function sweep(col: string) {
    // rising ember wash behind a cut-in
    const W = app.clientWidth,
      H = app.clientHeight;
    for (let i = 0; i < 40; i++)
      emit({
        x: Math.random() * W,
        y: H * (0.3 + Math.random() * 0.4),
        vx: 3 + Math.random() * 5,
        vy: -0.5 - Math.random(),
        drag: 0.99,
        decay: 0.012 + Math.random() * 0.01,
        size: 2 + Math.random() * 3,
        col: col.startsWith('#') ? hexA(col) : col,
      });
  }
  function embersOn(k: Zone, n: number) {
    // lingering burn on the foe
    const [x, y] = foeXY(k);
    for (let i = 0; i < n; i++)
      later(
        () =>
          emit({
            x: x + Math.random() * 60 - 30,
            y: y + Math.random() * 30,
            vx: Math.random() - 0.5,
            vy: -1 - Math.random() * 1.5,
            drag: 0.98,
            decay: 0.02,
            size: 3 + Math.random() * 4,
            col: FIRE[i % 4],
          }),
        i * 40,
      );
  }
  function sparks(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        v = 2 + Math.random() * 7;
      emit({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        grav: 0.12,
        drag: 0.92,
        decay: 0.03 + Math.random() * 0.03,
        size: 1.5 + Math.random() * 2.5,
        col: STEEL[i % 3],
      });
    }
  }
  function slash(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    bow: number,
    dur: number,
    scale = 1,
    glow = 'rgba(120,170,255,0.35)',
    quiet = false,
  ) {
    const sl: Slash = { x0, y0, x1, y1, bow, t: 0, life: 1, scale, glow };
    slashes.push(sl);
    kick();
    if (!quiet) tone(1800, 0.18, 'sawtooth', 0.05, 0.2);
    return tw(sl, { t: 1, duration: dur, ease: 'power3.out' });
  }
  async function battleFocus(cells: number[]) {
    // 1. Kael's focus: steel light lifts off every blade rune
    cells.forEach((k, i) => {
      const [r, c] = rc(k),
        [x, y] = cellXY(r, c);
      gsap.to(tile(r, c).el, { scale: 1.3, duration: 0.2, delay: i * 0.02, ease: 'back.out(3)' });
      for (let j = 0; j < 8; j++)
        later(
          () =>
            emit({
              x: x + Math.random() * s - s / 2,
              y: y + s * 0.3,
              vx: 0,
              vy: -1.5 - Math.random() * 2,
              drag: 0.97,
              decay: 0.03,
              size: 2 + Math.random() * 3,
              col: STEEL[j % 3],
            }),
          j * 45,
        );
    });
    tone(160, 0.6, 'sawtooth', 0.06, 4);
    await wait(520);
    // 2. the blades spin up at their targets; 3. a giant crossing slash, flash and shower of sparks
    await strike(cells, N.focusMult, {
      steel: true,
      finale: async (zones) => {
        const W = app.clientWidth,
          st = stage.getBoundingClientRect(),
          a = app.getBoundingClientRect(),
          top = st.top - a.top,
          h = st.height;
        if (!reduce) gsap.to(app, { x: 6, duration: 0.05, yoyo: true, repeat: 3 });
        const one = slash(W * 0.08, top + h * 0.18, W * 0.92, top + h * 0.82, 1, 0.16);
        await wait(110);
        const two = slash(W * 0.92, top + h * 0.18, W * 0.08, top + h * 0.82, -1, 0.16);
        await Promise.all([one, two]);
        gsap.fromTo(bossFlash, { opacity: 1 }, { opacity: 0, duration: 0.45 });
        thud(0.5);
        sparks(W / 2, top + h / 2, 60);
        for (const z of zones) {
          const [x, y] = foeXY(z);
          sparks(x, y, 30);
        }
        if (!reduce) gsap.fromTo(app, { y: -12 }, { y: 0, duration: 0.5, ease: 'elastic.out(1,.25)' });
        await wait(120);
      },
    });
    removeCells(cells);
  }
  function ring(x: number, y: number, col: string, grow = 3, size = 6) {
    emit({ x, y, ring: true, size, grow, decay: 0.05, col });
  }
  /** A jagged line from one point to another (midpoint displacement). */
  function zigzag(x0: number, y0: number, x1: number, y1: number, jag: number, depth = 5): [number, number][] {
    let pts: [number, number][] = [
      [x0, y0],
      [x1, y1],
    ];
    let off = Math.hypot(x1 - x0, y1 - y0) * jag;
    for (let d = 0; d < depth; d++) {
      const next: [number, number][] = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1],
          [bx, by] = pts[i],
          len = Math.hypot(bx - ax, by - ay) || 1,
          o = (Math.random() * 2 - 1) * off;
        next.push([(ax + bx) / 2 + (-(by - ay) / len) * o, (ay + by) / 2 + ((bx - ax) / len) * o], pts[i]);
      }
      pts = next;
      off *= 0.55;
    }
    return pts;
  }
  function boltPaths(b: Bolt): [number, number][][] {
    const main = zigzag(b.x0, b.y0, b.x1, b.y1, b.jag);
    const out = [main];
    for (let i = 0; i < b.forks; i++) {
      // a fork leaves the main path and dies out to one side
      const j = 2 + Math.floor(Math.random() * (main.length - 4)),
        [fx, fy] = main[j],
        len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * (0.12 + Math.random() * 0.18),
        a = Math.atan2(b.y1 - b.y0, b.x1 - b.x0) + (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.6);
      out.push(zigzag(fx, fy, fx + Math.cos(a) * len, fy + Math.sin(a) * len, b.jag * 1.4, 3));
    }
    return out;
  }
  function bolt(x0: number, y0: number, x1: number, y1: number, o: Partial<Bolt> = {}) {
    const b: Bolt = { x0, y0, x1, y1, jag: 0.12, w: 4, life: 1, decay: 0.055, forks: 3, paths: [], n: 0, ...o };
    b.paths = boltPaths(b);
    bolts.push(b);
    kick();
  }
  function wash(x: number, y: number, w: number, h: number, decay = 0.035) {
    washes.push({ x, y, w, h, life: 1, decay });
    kick();
  }
  /** A thunderclap: a low crack and a hiss. */
  /**
   * A short shake of the whole screen for every special move (Ayalon, 2026-11-29: "each time we do a special move the
   * entire screen shake abit"): a die or a power used, lightning going off. None under prefers-reduced-motion.
   */
  function shake(power = 1) {
    if (reduce) return;
    const a = 5 * power;
    gsap.killTweensOf(app, 'x,y');
    gsap.to(app, {
      keyframes: [
        { x: -a, y: a * 0.4 },
        { x: a, y: -a * 0.4 },
        { x: -a * 0.6, y: a * 0.3 },
        { x: a * 0.4, y: 0 },
        { x: 0, y: 0 },
      ],
      duration: 0.32,
      ease: 'none',
    });
  }
  function crack() {
    tone(1400, 0.25, 'sawtooth', 0.06, 0.3);
    tone(90, 0.35, 'square', 0.05, 0.5);
  }
  // every rune breaks its own way; k scales with the combo
  function breakFx(t: Rune | 'skull', x: number, y: number, k: number) {
    const C = COL[t],
      n = Math.round(10 * k);
    if (t === 'blade') {
      const d = s * 0.38;
      slash(x - d, y - d, x + d, y + d, 0, 0.08, 0.2, 'rgba(150,190,255,0.35)', true);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283,
          v = 2 + Math.random() * 4;
        emit({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          drag: 0.9,
          decay: 0.05,
          size: 1.5 + Math.random() * 2,
          col: C[i % 3],
        });
      }
    } else if (t === 'ember') {
      for (let i = 0; i < n + 4; i++) {
        const a = Math.random() * 6.283,
          v = 1 + Math.random() * 3.5;
        emit({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 1.5,
          grav: -0.05,
          drag: 0.93,
          decay: 0.035,
          size: 3 + Math.random() * 5,
          col: C[i % 4],
        });
      }
    } else if (t === 'ruby') {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283,
          v = 2.5 + Math.random() * 4;
        emit({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 2,
          grav: 0.25,
          drag: 0.95,
          decay: 0.03,
          size: 2 + Math.random() * 2.5,
          col: C[i % 3],
        });
      }
      emit({ x, y, size: s * 0.3, decay: 0.12, col: 'rgba(255,120,140,1)' });
    } else if (t === 'ward') {
      ring(x, y, 'rgba(170,215,255,1)', 2.4, s * 0.25);
      for (let i = 0; i < n / 2; i++) {
        const a = (i / (n / 2)) * 6.283;
        emit({ x, y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, drag: 0.9, decay: 0.05, size: 2.5, col: C[i % 3] });
      }
    } else if (t === 'vial') {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4,
          v = 2 + Math.random() * 4;
        emit({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          grav: 0.3,
          drag: 0.97,
          decay: 0.03,
          size: 2 + Math.random() * 3,
          col: C[i % 3],
        });
      }
    } else {
      for (let i = 0; i < 12; i++)
        emit({
          x: x + Math.random() * 20 - 10,
          y: y + Math.random() * 20 - 10,
          vx: Math.random() * 2 - 1,
          vy: -0.5 - Math.random(),
          drag: 0.97,
          decay: 0.025,
          size: 8 + Math.random() * 10,
          grow: 0.3,
          col: C[i % 3],
        });
    }
  }
  function impactFx(t: Rune | 'skull', x: number, y: number, k: number) {
    const C = COL[t] || FIRE;
    for (let i = 0; i < Math.round(8 * k); i++) {
      const a = Math.random() * 6.283,
        v = 2 + Math.random() * 5;
      emit({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        grav: 0.1,
        drag: 0.92,
        decay: 0.04,
        size: 2 + Math.random() * 3,
        col: C[i % C.length],
      });
    }
  }
  function runLine(g: Group) {
    // a light line runs along the matched row before it breaks
    const cells = g.longest,
      [r0, c0] = rc(cells[0]),
      [r1, c1] = rc(cells[cells.length - 1]),
      [x0, y0] = cellXY(r0, c0),
      [x1, y1] = cellXY(r1, c1);
    const glow = {
      blade: 'rgba(150,190,255,0.5)',
      ember: 'rgba(255,120,40,0.55)',
      ruby: 'rgba(255,50,80,0.55)',
      ward: 'rgba(120,180,255,0.5)',
      vial: 'rgba(90,230,110,0.5)',
    }[g.t];
    void slash(x0, y0, x1, y1, 0, 0.1, 0.3, glow, true);
  }
  // a match of 4: the d10 forms charged with lightning, a crackle along the line it will clear
  function chargeFx(r: number, c: number, ch: Charge) {
    const [x, y] = cellXY(r, c),
      [dx, dy] = ch === 'row' ? [s * 1.3, 0] : [0, s * 1.3];
    crack();
    ring(x, y, 'rgba(200,235,255,1)', 3.5, s * 0.3);
    emit({ x, y, size: s * 1.1, decay: 0.07, col: 'rgba(170,220,255,1)' });
    bolt(x, y, x - dx, y - dy, { w: 2.6, jag: 0.25, forks: 0, decay: 0.08 });
    bolt(x, y, x + dx, y + dy, { w: 2.6, jag: 0.25, forks: 0, decay: 0.08 });
    sparks(x, y, 18);
    float(
      ch === 'row' ? 'Lightning die · row' : 'Lightning die · column',
      'armor',
      Math.min(Math.max(x, 130), app.clientWidth - 130),
      y - s * 0.6,
    );
  }
  // a match of 5: the golden d20 forms where the runes met (a debug-placed silver d10 uses the small burst)
  function forgeFx(r: number, c: number, gold: boolean) {
    const [x, y] = cellXY(r, c),
      C = gold
        ? ['rgba(255,220,120,1)', 'rgba(255,255,220,1)', 'rgba(255,170,60,1)']
        : ['rgba(220,230,245,1)', 'rgba(255,255,255,1)', 'rgba(150,170,200,1)'];
    ring(x, y, C[1], gold ? 6 : 3, s * 0.3);
    if (gold) ring(x, y, C[0], 4, s * 0.15);
    for (let i = 0; i < (gold ? 70 : 16); i++) {
      const a = Math.random() * 6.283,
        v = 2 + Math.random() * (gold ? 8 : 5);
      emit({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        grav: 0.08,
        drag: 0.93,
        decay: 0.025,
        size: 2 + Math.random() * 3,
        col: C[i % 3],
      });
    }
    if (gold) {
      // a pillar of light and a flash for the golden die
      const top = stage.getBoundingClientRect().top - app.getBoundingClientRect().top;
      void slash(x, y, x, top, 0, 0.18, 0.9, 'rgba(255,200,90,0.5)', true);
      gsap.fromTo(bossFlash, { opacity: 0.6 }, { opacity: 0, duration: 0.5 });
      if (!reduce) gsap.fromTo(app, { y: -6 }, { y: 0, duration: 0.45, ease: 'elastic.out(1,.3)' });
    }
    float(
      CL ? (gold ? 'Shard' : 'Cross rune') : gold ? 'Golden d20' : 'd10 forged',
      gold ? 'crit' : 'armor',
      Math.min(Math.max(x, 130), app.clientWidth - 130),
      y - s * 0.6,
    );
    if (gold) {
      tone(523, 0.3, 'triangle', 0.12);
      later(() => tone(784, 0.3, 'triangle', 0.12), 120);
      later(() => tone(1047, 0.5, 'triangle', 0.12), 240);
    } else tone(660, 0.3, 'triangle', 0.1, 1.5);
  }

  async function shieldWall(card: HTMLElement) {
    const [cx, cy] = appXY(card),
      a = app.getBoundingClientRect(),
      W = app.clientWidth,
      wy = heroBox.getBoundingClientRect().top - a.top + 16,
      BL = COL.ward;
    ring(cx, cy, 'rgba(170,215,255,1)', 4, 20);
    for (let i = 0; i < 30; i++) {
      const an = Math.random() * 6.283,
        v = 2 + Math.random() * 4;
      emit({
        x: cx,
        y: cy,
        vx: Math.cos(an) * v,
        vy: Math.sin(an) * v - 2,
        drag: 0.92,
        decay: 0.03,
        size: 2 + Math.random() * 3,
        col: BL[i % 3],
      });
    }
    const wall: Wall = { t: 0, life: 1, y: wy };
    walls.push(wall);
    kick();
    tone(180, 0.6, 'triangle', 0.12, 2.2);
    thud(0.4);
    if (!reduce) gsap.fromTo(app, { y: 5 }, { y: 0, duration: 0.4, ease: 'elastic.out(1,.3)' });
    await tw(wall, { t: 1, duration: 0.4, ease: 'power2.out' });
    S.armor = Math.min(N.armorCap + N.wallArmor, S.armor + N.wallArmor);
    const [hx, hy] = appXY(heroBar);
    float('+' + N.wallArmor + ' armor', 'armor', hx, hy - 16);
    render();
    await wait(200);
    const live = ZONES.filter((k) => S.foes[k].alive);
    tone(400, 0.4, 'sine', 0.08, 2);
    await Promise.all(
      live.map((k, i) => {
        const [fx2, fy2] = foeXY(k),
          sx = W / 2 + (fx2 - W / 2) * 0.2,
          prog = { t: 0 };
        return tw(prog, {
          t: 1,
          duration: 0.42,
          delay: i * 0.09,
          ease: 'power2.in',
          onUpdate: () => {
            const x = sx + (fx2 - sx) * prog.t,
              y = wy + (fy2 - wy) * prog.t;
            for (let j = 0; j < 3; j++)
              emit({
                x: x + Math.random() * 10 - 5,
                y,
                vx: Math.random() - 0.5,
                vy: 1,
                drag: 0.9,
                decay: 0.05,
                size: 3 + Math.random() * 3,
                col: BL[rnd(3)],
              });
          },
        }).then(() => {
          ring(fx2, fy2, 'rgba(170,215,255,1)', 4, 10);
          impactFx('ward', fx2, fy2, 2);
          S.foes[k].cd += 1;
          render();
          const badge = CL
            ? pods[k].querySelector('.er-ce-cd')
            : k === 'vexa'
              ? $('.er-vexa-cd')
              : pods[k].querySelector('.er-cd');
          gsap.fromTo(badge, { scale: 1.9 }, { scale: 1, duration: 0.45, ease: 'back.out(3)' });
          tone(620, 0.15, 'triangle', 0.08);
        });
      }),
    );
    banner('Foes stalled', 'Every foe waits one more turn');
    await wait(900);
    wall.fade = true;
  }

  async function mendingHerbs(card: HTMLElement) {
    const [cx, cy] = appXY(card),
      G = COL.vial,
      a = app.getBoundingClientRect();
    for (let i = 0; i < 60; i++)
      later(() => {
        const an = i * 0.55;
        emit({
          x: cx + Math.cos(an) * 26,
          y: cy + Math.sin(an) * 10,
          vx: Math.cos(an) * 1.8,
          vy: -2.5 - Math.random() * 3,
          grav: -0.02,
          drag: 0.97,
          decay: 0.014,
          size: 3 + Math.random() * 4,
          col: G[i % 3],
        });
      }, i * 10);
    [523, 659, 784, 1047].forEach((f, i) => later(() => tone(f, 0.35, 'sine', 0.08), i * 90));
    await wait(450);
    const bar = heroBar.getBoundingClientRect(),
      bx = bar.left - a.left,
      by = bar.top - a.top;
    for (let i = 0; i < 55; i++)
      later(
        () =>
          emit({
            x: bx + Math.random() * bar.width,
            y: by - 120 - Math.random() * 80,
            vx: 0,
            vy: 3 + Math.random() * 2,
            drag: 0.995,
            decay: 0.017,
            size: 3 + Math.random() * 3,
            col: G[rnd(3)],
          }),
        i * 8,
      );
    await wait(550);
    gain(N.herbs);
    if (!CL) float('+' + N.herbs, 'heal', bx + bar.width / 2, by - 16);
    emit({ x: bx + bar.width / 2, y: by + 6, size: bar.width * 0.4, decay: 0.05, col: 'rgba(120,255,140,1)' });
    gsap.fromTo(heroBar, { scaleY: 1.6 }, { scaleY: 1, duration: 0.4, ease: 'back.out(3)' });
    render();
    const skulls: [number, number][] = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (type(r, c) === 'skull') skulls.push([r, c]);
    await Promise.all(
      skulls.map(([r, c], i) =>
        wait(i * 90).then(() => {
          const [x, y] = cellXY(r, c);
          breakFx('skull', x, y, 1);
          ring(x, y, 'rgba(140,255,150,1)', 2.5, s * 0.2);
          for (let j = 0; j < 12; j++) {
            const an = (j / 12) * 6.283;
            emit({
              x,
              y,
              vx: Math.cos(an) * 2.5,
              vy: Math.sin(an) * 2.5 - 1,
              drag: 0.93,
              decay: 0.03,
              size: 3,
              col: G[j % 3],
            });
          }
          tile(r, c).el.remove();
          grid[r][c] = makeTile('vial', r, c);
          gsap.from(tile(r, c).el, { scale: 0, rotation: 90, duration: 0.4, ease: 'back.out(2)' });
          tone(880 + i * 60, 0.12, 'sine', 0.06);
        }),
      ),
    );
    await wait(450);
  }

  async function fireVolley(card: HTMLElement) {
    const [sx, sy] = appXY(card),
      shots: Promise<void>[] = [];
    // Mara draws: embers gather at her card
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283,
        r = 50 + Math.random() * 30;
      emit({
        x: sx + Math.cos(a) * r,
        y: sy + Math.sin(a) * r,
        vx: (-Math.cos(a) * r) / 14,
        vy: (-Math.sin(a) * r) / 14,
        drag: 0.9,
        decay: 0.04,
        size: 3 + Math.random() * 3,
        col: FIRE[i % 4],
      });
    }
    tone(300, 0.4, 'sawtooth', 0.05, 2.5);
    await wait(380);
    for (let i = 0; i < N.volley; i++) {
      const live = ZONES.filter((k) => S.foes[k].alive);
      if (!live.length || S.over) break;
      const k = CL && S.lock && S.foes[S.lock].alive ? S.lock : live[rand(live.length)],
        [tx, ty] = foeXY(k),
        big = i === N.volley - 1;
      const a: Arrow = {
        t: 0,
        big,
        trail: [],
        x0: sx + (Math.random() * 30 - 15),
        y0: sy - 24,
        cx: (sx + tx) / 2 + (Math.random() * 180 - 90),
        cy: Math.min(sy, ty) - 90 - Math.random() * 90,
        x1: tx + (Math.random() * 30 - 15),
        y1: ty + (Math.random() * 20 - 10),
      };
      arrows.push(a);
      kick();
      tone(900 + i * 60, 0.09, 'triangle', 0.07, 0.6);
      shots.push(
        tw(a, {
          t: 1,
          duration: big ? 0.6 : 0.48,
          ease: 'power1.in',
          onUpdate: () => {
            const t = a.t,
              u = 1 - t,
              x = u * u * a.x0 + 2 * u * t * a.cx + t * t * a.x1,
              y = u * u * a.y0 + 2 * u * t * a.cy + t * t * a.y1;
            a.trail.push([x, y]);
            if (a.trail.length > 18) a.trail.shift();
            for (let j = 0; j < 2; j++)
              emit({
                x,
                y,
                vx: Math.random() - 0.5,
                vy: Math.random() - 0.2,
                drag: 0.94,
                decay: 0.05,
                size: 2 + Math.random() * 3,
                col: FIRE[rnd(4)],
              });
          },
        }).then(() => {
          arrows.splice(arrows.indexOf(a), 1);
          burst(a.x1, a.y1, big);
          if (!reduce) gsap.fromTo(app, { x: big ? -10 : -4 }, { x: 0, duration: 0.3, ease: 'elastic.out(1,.3)' });
          if (S.over) return;
          hit(k, big ? N.volleyDmg * 2 : N.volleyDmg, big ? 'crit' : 'dmg');
          if (S.foes[k].alive) {
            S.foes[k].burn++;
            embersOn(k, big ? 24 : 10);
          }
          render();
          checkEnd();
        }),
      );
      await wait(130);
    }
    await Promise.all(shots);
    await wait(450);
    await flushBanners();
  }

  /* ---------- input ---------- */
  function setSel(k: number | null) {
    if (sel != null) {
      const [r, c] = rc(sel);
      grid[r][c]?.el.classList.remove('er-sel');
    }
    sel = k;
    if (k != null) {
      const [r, c] = rc(k);
      tile(r, c).el.classList.add('er-sel');
    }
  }
  let down: { r: number; c: number; x: number; y: number; moved: boolean; die: boolean; aim: Zone | null } | null =
    null;
  pad.addEventListener('pointerdown', (e) => {
    audio();
    if (S.busy || S.over) return;
    const b = board.getBoundingClientRect(),
      edge = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v * n))),
      // from the board's box as it shows, so a host that scales the fight (a phone frame) still hits the right rune;
      // a touch in the pad's margin counts for the nearest rune
      c = edge((e.clientX - b.left) / b.width, COLS),
      r = edge((e.clientY - b.top) / b.height, ROWS);
    if (!grid[r][c]) return;
    down = { r, c, x: e.clientX, y: e.clientY, moved: false, die: isDie(tile(r, c).type), aim: null };
    pad.setPointerCapture(e.pointerId);
  });
  pad.addEventListener('pointermove', (e) => {
    if (down && down.die) {
      aimAt(e);
      return;
    }
    if (!down || down.moved) return;
    const dx = e.clientX - down.x,
      dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) < s * 0.35) return;
    down.moved = true;
    const [dr, dc] = Math.abs(dx) > Math.abs(dy) ? [0, Math.sign(dx)] : [Math.sign(dy), 0];
    const r2 = down.r + dr,
      c2 = down.c + dc;
    if (r2 < 0 || r2 >= ROWS || c2 < 0 || c2 >= COLS) return;
    void playSwap(key(down.r, down.c), key(r2, c2));
  });
  pad.addEventListener('pointerup', () => {
    if (!down) return;
    const d = down;
    down = null;
    if (d.die) {
      gsap.to(aim, { opacity: 0, duration: 0.15 });
      render();
      if (S.busy) return;
      if (d.aim) void rollDie(d.r, d.c, d.aim);
      else if (!d.moved) void rollDie(d.r, d.c);
      return;
    }
    if (d.moved || S.busy) return;
    const k = key(d.r, d.c),
      t = type(d.r, d.c);
    if (isDie(t)) return void rollDie(d.r, d.c);
    if (sel == null) return setSel(k);
    if (sel === k) return setSel(null);
    const [r0, c0] = rc(sel);
    if (Math.abs(r0 - d.r) + Math.abs(c0 - d.c) === 1) return void playSwap(sel, k);
    setSel(k);
  });
  // dragging a die: a dotted line from the die to your finger; whichever foe it points at is the target
  function aimAt(e: PointerEvent) {
    if (!down) return;
    const a = app.getBoundingClientRect(),
      [x0, y0] = cellXY(down.r, down.c),
      x = e.clientX - a.left,
      y = e.clientY - a.top,
      dx = x - x0,
      dy = y - y0,
      len = Math.hypot(dx, dy);
    if (len < s * 0.5 || dy > -s * 0.3) {
      down.aim = null;
      down.moved = len >= s * 0.5;
      gsap.set(aim, { opacity: 0 });
      render();
      return;
    }
    down.moved = true;
    const st = stage.getBoundingClientRect(),
      ux = x0 + dx * ((st.bottom - a.top - 40 - y0) / dy) || x; // where the line crosses the stage
    let k: Zone = 'vexa';
    if (WARDS) {
      const lx = $('.er-lanes').getBoundingClientRect().left - a.left,
        rel = (ux - lx) / (s * COLS);
      k = rel < 2 / 7 ? 'left' : rel > 5 / 7 ? 'right' : 'vexa';
      if (!S.foes[k].alive) k = liveZone(k);
    }
    down.aim = k;
    render();
    pods[k].classList.add('er-locked');
    gsap.set(aim, { x: x0, y: y0, width: len, rotation: (Math.atan2(dy, dx) * 180) / Math.PI, opacity: 0.95 });
  }
  function lockOn(k: Zone) {
    audio();
    if (S.over) return;
    S.lock = S.lock === k ? null : k;
    hideHint();
    render();
    tone(600, 0.06, 'sine', 0.06);
  }
  if (!CL) {
    pods.left.addEventListener('click', () => lockOn('left'));
    pods.right.addEventListener('click', () => lockOn('right'));
    pods.vexa.addEventListener('click', () => lockOn('vexa'));
  }
  /**
   * Clash: a ready hero burns: sparks of her own colour rise off her card's edges, every few frames
   * (2026-12-16, Hadar: "make a burning effect around them instead of growing in size. each flames by the hero own color").
   */
  const FLAME: Record<string, string[]> = {
    kael: ['rgba(255,90,90,1)', 'rgba(255,190,150,1)', 'rgba(200,30,40,1)'],
    garran: ['rgba(111,183,255,1)', 'rgba(200,230,255,1)', 'rgba(40,110,220,1)'],
    mara: ['rgba(255,160,60,1)', 'rgba(255,230,140,1)', 'rgba(230,80,20,1)'],
    elin: ['rgba(111,224,138,1)', 'rgba(210,255,190,1)', 'rgba(40,160,70,1)'],
  };
  let flameTick = 0;
  function burnReady() {
    if (dead || !CL || reduce || !S || flameTick++ % 3) return;
    // no box reads unless a hero is ready (this ran every third frame, forcing a layout each time)
    if (!HEROES.some((h) => S.charge[h.id] >= 100 && up(h))) return;
    const a = rectOf(app);
    for (const h of HEROES) {
      if (S.charge[h.id] < 100 || !up(h)) continue;
      const b = heroCard(h.id).getBoundingClientRect(),
        C = FLAME[h.id] ?? COL.ember;
      for (let i = 0; i < 5; i++) {
        // along the top edge and up both sides
        const side = Math.random();
        const x = side < 0.5 ? b.left + Math.random() * b.width : side < 0.75 ? b.left + 2 : b.right - 2,
          y = side < 0.5 ? b.top + 4 : b.top + Math.random() * b.height * 0.9;
        emit({
          x: x - a.left,
          y: y - a.top,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -1.2 - Math.random() * 1.6,
          drag: 0.97,
          decay: 0.03 + Math.random() * 0.025,
          size: 5 + Math.random() * 6,
          grow: -0.12,
          col: C[(Math.random() * C.length) | 0],
        });
      }
    }
  }
  if (CL) gsap.ticker.add(burnReady);
  const party = $('.er-party');
  party.style.setProperty('--n', String(HEROES.length));
  party.innerHTML = HEROES.map(
    (h) =>
      `<button class="er-hc" data-h="${h.id}" aria-label="${esc(h.name)}: ${esc(h.power)}" style="background-image:url('${cardFrameImg}')"><img class="er-face" src="${esc(h.face)}" alt=""><span class="er-pct"></span><span class="er-hc-rune" style="background-image:url('${cardOrbImg}')"><img src="${IMG[h.rune]}" alt=""></span><span class="er-nm">${esc(h.name)}</span><span class="er-pw">${esc(h.power)}</span><span class="er-cbar"><i class="er-fill"></i></span>${CL ? '<span class="er-hhp"><i></i><b></b></span>' : ''}</button>`,
  ).join('');
  party.querySelectorAll<HTMLElement>('.er-hc').forEach((b) =>
    b.addEventListener('click', () => {
      audio();
      const id = b.dataset.h as HeroId;
      if (S.charge[id] >= 100) void power(id);
      else {
        const h = HEROES.find((x) => x.id === id)!;
        banner(esc(h.power), esc(h.text) + ` · charges from ${h.rune === 'ward' ? 'shield' : h.rune} runes`);
      }
    }),
  );
  root.querySelector('.er-charge-btn')?.addEventListener('click', () => {
    if (S.over) return;
    HEROES.forEach((h) => (S.charge[h.id] = 100));
    render();
  });
  // Clash: every wave before the boss's (else the last) falls at once and hers steps in
  const skipTo = WAVES.findIndex((w, i) => i > 0 && w.boss) + 1 || WAVES.length;
  root.querySelector('.er-skip-btn')?.addEventListener('click', () => {
    if (!CL || S.busy || S.over || S.wave >= skipTo) return;
    while (S.wave < skipTo) {
      for (const k of ZONES) {
        const f = S.foes[k];
        if (!f.alive) continue;
        f.hp = 0;
        felled(k);
      }
      nextWave(S.wave + 1 < skipTo);
    }
    S.queue = S.queue.filter(([t]) => !t.endsWith(' falls')); // no "falls" banners for a skip
    // the boss's comic panel (and her banner) play at once
    if (comicDue || phaseDue.length) {
      S.busy = true;
      void flushBanners().then(() => (S.busy = false));
    }
  });
  root.querySelector('.er-restart-btn')?.addEventListener('click', () => {
    if (!S.busy) start();
  });
  function hideHint() {
    lockhint.style.opacity = '0';
  }

  /* ---------- state + render ---------- */
  function setBar(el: Element, frac: number, text?: string) {
    const i = el.querySelector<HTMLElement>('i')!,
      b = el.querySelector<HTMLElement>('b');
    if (el.classList.contains('er-hpbar')) i.style.clipPath = `inset(0 ${(1 - frac) * 100}% 0 0)`;
    else i.style.transform = `scaleX(${frac})`;
    if (b) b.style.transform = `scaleX(${frac})`;
    const n = el.querySelector('.er-num');
    if (n && text != null) n.textContent = text;
  }
  function renderClash() {
    for (const k of ZONES) {
      const f = S.foes[k],
        p = pods[k];
      setBar(p.querySelector('.er-ce-hp')!, f.hp / f.max, String(f.hp));
      const arm = p.querySelector<HTMLElement>('.er-ce-arm');
      if (arm) {
        // the piece being hit: its own health, and a pip for each piece still on her
        const i = f.armor.findIndex((a) => a > 0);
        arm.querySelector('i')!.style.transform = `scaleX(${i < 0 ? 0 : f.armor[i] / f.armorMax[i]})`;
        arm.querySelector('.er-num')!.textContent = i < 0 ? '' : String(f.armor[i]);
        arm.querySelector('.er-ce-pips')!.textContent = '◆'.repeat(f.armor.filter((a) => a > 0).length);
        arm.classList.toggle('er-gone', i < 0);
      }
      const mana = p.querySelector<HTMLElement>('.er-ce-mana')!;
      mana.querySelector('i')!.style.transform = `scaleX(${f.mana / 100})`;
      mana.classList.toggle('er-full', f.alive && f.mana >= 100);
      const bb = p.querySelector<HTMLElement>('.er-ce-burn')!;
      bb.hidden = !f.burn || !f.alive;
      bb.textContent = `Burning ${f.burn}`;
      p.querySelector<HTMLElement>('.er-ce-rage')!.hidden = !f.enraged || !f.alive;
      const cd = p.querySelector<HTMLElement>('.er-ce-cd')!;
      cd.textContent = String(Math.max(1, f.cd));
      cd.classList.toggle('er-soon', f.cd <= 1);
      p.classList.toggle('er-broken', !f.alive);
      p.classList.toggle('er-locked', S.lock === k);
    }
  }
  function render() {
    if (CL) renderClash();
    else renderFoes();
    setBar(heroBar, S.hp / S.maxHp, `${S.hp} / ${S.maxHp}`);
    const armorEl = $('.er-armor');
    armorEl.style.display = S.armor ? 'inline' : 'none';
    armorEl.textContent = `◈ ${S.armor}`;
    for (const h of HEROES) {
      const b = $(`.er-hc[data-h=${h.id}]`),
        cv = S.charge[h.id];
      b.querySelector<HTMLElement>('.er-fill')!.style.transform = `scaleX(${cv / 100})`;
      b.querySelector('.er-pct')!.textContent = cv >= 100 ? 'TAP' : Math.floor(cv) + '%';
      b.classList.toggle('er-ready', cv >= 100);
      if (CL) {
        const hp = S.hh[h.id]!,
          mx = S.hhMax[h.id]!;
        b.querySelector<HTMLElement>('.er-hhp i')!.style.transform = `scaleX(${hp / mx})`;
        b.querySelector('.er-hhp b')!.textContent = String(hp);
        b.classList.toggle('er-low', hp > 0 && hp <= mx * 0.3);
      }
    }
  }
  function renderFoes() {
    const v = S.foes.vexa;
    setBar($('.er-vexa-bar'), v.hp / v.max, `${v.hp} / ${v.max}`);
    const w = wardsUp(),
      warded = $('.er-warded');
    warded.hidden = !w || !WARDS;
    warded.textContent = `Warded −${w * 25}%`;
    $('.er-enraged').hidden = !v.enraged;
    stage.classList.toggle('er-raging', v.enraged);
    const vb = $('.er-vexa-burn');
    vb.hidden = !v.burn;
    vb.textContent = `Burning ${v.burn}`;
    const vcd = $('.er-vexa-cd');
    vcd.textContent = String(v.cd);
    vcd.classList.toggle('er-soon', v.cd <= 1);
    const hex = !WARDS && v.next === 'hex',
      V = N.foes.vexa;
    $('.er-next-name').textContent = hex ? 'Hex' : v.enraged ? 'Soul Rend' : 'Soul Lash';
    $('.er-intent').innerHTML = hex
      ? `<em>${v.enraged ? V.rageCurse : V.curse}</em> runes to skulls`
      : `<em>${v.enraged ? V.rageDmg : V.dmg}</em> party damage`;
    for (const k of ['left', 'right'] as const) {
      const f = S.foes[k],
        p = pods[k];
      setBar(p.querySelector('.er-bar')!, f.hp / f.max);
      const cd = p.querySelector('.er-cd')!;
      cd.textContent = String(f.cd);
      cd.classList.toggle('er-soon', f.cd <= 1);
      const bb = p.querySelector<HTMLElement>('.er-burnb')!;
      bb.style.display = f.burn ? 'block' : 'none';
      bb.textContent = '🔥' + f.burn;
      p.classList.toggle('er-broken', !f.alive);
      p.classList.toggle('er-locked', S.lock === k);
    }
    pods.vexa.classList.toggle('er-locked', S.lock === 'vexa');
  }
  function result(won: boolean): BattleResult {
    const v = S.foes.vexa;
    if (CL) {
      // every enemy of every wave: those before this wave fell, those after it are untouched
      const now = zonesOf(WAVES[S.wave - 1].enemies.length);
      const all = WAVES.flatMap((w, i) =>
        i + 1 < S.wave
          ? w.enemies.map((e) => ({ name: e.name, hpLeft: 0, maxHp: e.hp }))
          : i + 1 > S.wave
            ? w.enemies.map((e) => ({ name: e.name, hpLeft: e.hp, maxHp: e.hp }))
            : now.map((k) => ({ name: S.foes[k].name, hpLeft: S.foes[k].hp, maxHp: S.foes[k].max })),
      );
      const left = all.reduce((n, e) => n + e.hpLeft, 0),
        max = all.reduce((n, e) => n + e.maxHp, 0);
      return {
        outcome: won ? 'win' : 'loss',
        tier: battleTier(won, S.hp / S.maxHp, left / max),
        hpLeft: S.hp,
        maxHp: S.maxHp,
        moves: S.moves,
        enemyHpLeft: left,
        enemyMaxHp: max,
        enemies: all,
      };
    }
    return {
      outcome: won ? 'win' : 'loss',
      tier: battleTier(won, S.hp / S.maxHp, v.hp / v.max),
      hpLeft: S.hp,
      maxHp: S.maxHp,
      moves: S.moves,
      enemyHpLeft: v.hp,
      enemyMaxHp: v.max,
    };
  }
  function checkEnd() {
    if (S.over) return true;
    const waveDown = CL && ZONES.every((k) => !S.foes[k].alive),
      lastWave = S.wave >= WAVES.length;
    if (waveDown && !lastWave && S.hp > 0) nextWave();
    if (CL ? waveDown && lastWave : S.foes.vexa.hp <= 0) {
      S.over = true;
      // the final blow's panel plays before the victory card
      if (cueComic('final')) {
        comicDue = false;
        later(() => void playComic().then(() => !dead && endCard(true)), 500);
      } else later(() => endCard(true), 500);
      return true;
    }
    if (S.hp <= 0) {
      S.over = true;
      later(() => endCard(false), 500);
      return true;
    }
    return false;
  }
  /**
   * Clash: wave `w`'s pods, in place of the last wave's (those fade out once their fall has played), and its enemies
   * in the state. `enter` brings them in (a wave stepping in), else they are simply there (the fight starting).
   */
  function setupWave(w: number, enter: boolean) {
    const cx = $('.er-cx');
    const wave = WAVES[w - 1],
      zs = zonesOf(wave.enemies.length),
      spans = waveSpans(wave.enemies.length);
    const old = [...cx.querySelectorAll<HTMLElement>('.er-ce:not(.er-ce-gone)')];
    for (const el of old) {
      if (!enter) el.remove();
      else {
        el.classList.add('er-ce-gone');
        later(() => el.remove(), 2600);
      }
    }
    const next = {} as Record<Zone, HTMLElement>;
    for (const k of ZONES) {
      const i = zs.indexOf(k),
        e = wave.enemies[Math.max(0, i)];
      const t = document.createElement('div');
      t.innerHTML = podHtml(e, k, i >= 0 ? spans[i] : null);
      const el = t.firstElementChild as HTMLElement;
      cx.append(el);
      next[k] = el;
      el.addEventListener('click', () => lockOn(k));
      S.foes[k] = freshEnemy(e);
      S.foes[k].alive = i >= 0;
      if (i >= 0) idleOn(el, e.sprite);
      // a picture given without its shape (a still miniature, say): measure it and size her box to it
      const sp = e.sprite;
      if (i >= 0 && sp && !sp.aspect) {
        const img = new Image();
        img.onload = () => {
          if (!img.naturalHeight) return;
          const ar = img.naturalWidth / (sp.cols ?? 1) / (img.naturalHeight / (sp.rows ?? 1));
          el.querySelectorAll<HTMLElement>('.er-ce-sprite').forEach((x) => x.style.setProperty('--sp-ar', String(ar)));
        };
        img.src = sp.src;
      }
    }
    pods = next;
    boss = pods.vexa.querySelector<HTMLElement>('.er-ce-body')!;
    bossFlash = pods.vexa.querySelector<HTMLElement>('.er-ce-flash')!;
    S.wave = w;
    S.lock = null;
    app.classList.toggle('er-wave2', w > 1);
    const skip = root.querySelector<HTMLElement>('.er-skip-btn');
    if (skip) skip.hidden = w >= skipTo;
    syncSheets();
    // once the wave before has faded out, its sheets are let go
    if (enter) later(syncSheets, 3000);
  }
  /** Clash: the wave is down: the next one steps in. `quiet`: no entrance (a skip passing over it). */
  function nextWave(quiet = false) {
    const w = S.wave + 1,
      wave = WAVES[w - 1];
    setupWave(w, true);
    const figs = zonesOf(wave.enemies.length).map((k) => pods[k].querySelector('.er-ce-fig')!);
    const enter = (delay: number) =>
      reduce || quiet
        ? gsap.set(figs, { opacity: 1, y: 0, scale: 1, filter: 'none' })
        : gsap.fromTo(
            figs,
            { opacity: 0, y: 30, scale: 0.85, filter: 'brightness(3) blur(4px)' },
            {
              opacity: 1,
              y: 0,
              scale: 1,
              filter: 'brightness(1) blur(0px)',
              duration: 0.9,
              ease: 'power2.out',
              delay,
              stagger: 0.15,
            },
          );
    if (quiet) {
      enter(0);
      return;
    }
    // a boss wave: the comic panel plays first, and she steps in as it falls away
    if (wave.boss && cueComic('boss')) {
      gsap.set(figs, { opacity: 0 });
      afterComic = () => void enter(0.1);
    } else enter(0.4);
    markSky();
    const names = wave.enemies.map((e) => esc(e.name));
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    const first = S.foes[zonesOf(wave.enemies.length)[0]];
    if (wave.boss)
      S.queue.push([
        esc(first.name) + ' steps in',
        names.length === 1
          ? `${esc(first.def!.title ?? first.name)} stands alone over five columns`
          : `with ${names.slice(1).join(' and ')}`,
      ]);
    else S.queue.push([`Wave ${w} of ${WAVES.length}`, list]);
    render();
  }
  function endCard(won: boolean) {
    const res = result(won);
    o.onEnd(res);
    const tier = won ? (res.tier === 'critSuccess' ? 'Flawless victory' : 'Victory') : 'Defeat';
    if (won) {
      if (!CL) gsap.to(boss, { opacity: 0.25, filter: 'grayscale(1)', duration: 1 });
      tone(523, 0.4);
      later(() => tone(784, 0.6), 200);
    }
    // Continue goes back to the story; a must-win fight only offers another go after a loss.
    const canContinue = o.hasContinue && (won || !o.mustWin);
    const canRetry = !o.hasContinue || o.allowRetry || (!won && o.mustWin);
    overlay.hidden = false;
    const fallen = CL ? 'The foes fall' : `${E} falls`,
      left = CL ? `Foes ${res.enemyHpLeft} HP left` : `${E} ${S.foes.vexa.hp} HP left`;
    overlay.innerHTML = `<div class="er-card"><h1>${won ? fallen : 'The party falls'}</h1><div class="er-tier">${tier}</div>
    <div class="er-stats">${S.moves} moves · Party ${S.hp} / ${S.maxHp} HP${won ? '' : ` · ${left}`}</div>
    ${canContinue ? '<button class="er-btn er-continue-btn">Continue</button>' : ''}
    ${canRetry ? `<button class="er-btn${canContinue ? ' er-btn-quiet' : ''} er-again-btn">${won ? 'Fight again' : 'Try again'}</button>` : ''}</div>`;
    gsap.from(overlay.querySelector('.er-card'), { scale: 0.8, opacity: 0, duration: 0.35, ease: 'back.out(2)' });
    overlay.querySelector<HTMLElement>('.er-again-btn')?.addEventListener('click', () => start());
    overlay.querySelector<HTMLElement>('.er-continue-btn')?.addEventListener('click', () => o.onContinue(res));
  }
  /* ---------- the test bench (testEnemy) ---------- */
  const testLook = new Map<Zone, { html: string; cls: string }>();
  let testBusy = false;
  /** Only her: the others gone, her wave on, her first look kept to come back to. */
  function enterTest() {
    const k = TEST!;
    app.classList.add('er-testing');
    placeTest();
    S.queue.length = 0;
    const body = pods[k].querySelector('.er-ce-body');
    if (!testLook.has(k) && body) testLook.set(k, { html: body.innerHTML, cls: pods[k].className });
    testMarks();
  }
  /** The bench lies over the top of the (dimmed) board, in the app, not the stage, so it never covers her. */
  function placeTest() {
    const panel = root.querySelector<HTMLElement>('.er-test');
    if (!panel) return;
    if (panel.parentElement !== app) app.append(panel);
    panel.style.top = `${boardWrap.offsetTop + 8}px`;
  }
  /** Back to her first self, full health. */
  function testReset(k: Zone) {
    const f = S.foes[k],
      look = testLook.get(k),
      body = pods[k].querySelector('.er-ce-body');
    if (look && body) {
      body.innerHTML = look.html;
      pods[k].className = look.cls;
      idleOn(pods[k], f.base?.sprite);
    }
    if (f.base) {
      f.def = f.base;
      f.name = f.base.name;
      f.dmg = f.base.atk;
    }
    f.phase = 0;
    f.alive = true;
    f.hp = f.max;
    const nm = pods[k].querySelector('.er-ce-name');
    if (nm) nm.textContent = f.name;
    gsap.set(pods[k].querySelector('.er-ce-fig'), { opacity: 1, y: 0, scale: 1, filter: 'none' });
  }
  function testMarks() {
    const k = TEST!,
      f = S.foes[k];
    root
      .querySelectorAll<HTMLElement>('[data-test-phase]')
      .forEach((b) => b.classList.toggle('er-on', Number(b.dataset.testPhase) === (f.phase ?? 0)));
    const hp = root.querySelector('.er-test-hp');
    if (hp) hp.textContent = `${f.hp} / ${f.max}`;
    const name = root.querySelector('.er-test-name');
    if (name) name.textContent = f.name;
    const moves = f.def?.sprite?.moves ?? {};
    root.querySelectorAll<HTMLElement>('[data-test-move]').forEach((b) => {
      const m = b.dataset.testMove as EnemyMove | 'idle';
      b.title = m === 'idle' || moves[m as EnemyMove] ? '' : 'No sheet for this move: the plain animation plays';
      b.classList.toggle('er-plain', m !== 'idle' && !moves[m as EnemyMove]);
    });
  }
  async function testMove(m: EnemyMove | 'idle') {
    const k = TEST!,
      pod = pods[k],
      body = pod.querySelector<HTMLElement>('.er-ce-body')!,
      fig = pod.querySelector('.er-ce-fig')!;
    pod.querySelector('.er-ce-move')?.remove();
    pod.querySelector<HTMLElement>('.er-ce-sprite.er-ce-img')?.style.setProperty('visibility', '');
    if (m === 'idle') return;
    const [x, y] = foeXY(k);
    if (m === 'hit') {
      hitFlash(x, y, false);
      gsap.fromTo(body, { x: 8, rotation: 2 }, { x: 0, rotation: 0, duration: 0.55, ease: 'elastic.out(1,.4)' });
      const ms = playMove(k, 'hit');
      if (!ms) {
        const flash = pod.querySelector('.er-ce-flash');
        if (flash) gsap.fromTo(flash, { opacity: 0.85 }, { opacity: 0, duration: 0.35 });
      }
      await wait(Math.max(ms, 600));
    } else if (m === 'attack') {
      const ms = playMove(k, 'attack');
      if (ms) await wait(ms);
      else {
        await tw(body, { scale: 0.97, y: 4, duration: 0.14, ease: 'power1.out' });
        await tw(body, { scale: 1.1, y: -6, duration: 0.16, ease: 'power3.in' });
        await tw(body, { scale: 1, y: 0, duration: 0.35, ease: 'power2.out' });
      }
    } else {
      const ms = playMove(k, 'falls');
      await tw(fig, {
        opacity: 0,
        y: -12,
        filter: 'brightness(0.2) blur(3px)',
        duration: 0.9,
        delay: ms / 1000,
        ease: 'power2.in',
      });
      await wait(500);
      pod.querySelector('.er-ce-move')?.remove();
      pod.querySelector<HTMLElement>('.er-ce-sprite.er-ce-img')?.style.setProperty('visibility', '');
      gsap.to(fig, { opacity: 1, y: 0, filter: 'none', duration: 0.4 });
    }
  }
  /** Phase n (0 = her first self): the earlier phases at once, then n's change played in full. */
  async function testPhase(n: number) {
    const k = TEST!,
      f = S.foes[k];
    testReset(k);
    const marks = f.phases ?? [];
    for (let i = 0; i < n - 1; i++) becomePhase(k, i);
    if (n > 0 && marks[n - 1]) {
      f.hp = Math.max(1, Math.floor(marks[n - 1].at * f.max));
      render();
      testMarks();
      await changePhase(k, n - 1);
    }
    f.phase = n;
    render();
    testMarks();
  }
  root.querySelector('.er-test')?.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('button');
    if (!b || testBusy || !TEST) return;
    testBusy = true;
    root.querySelector('.er-test')!.classList.add('er-busy');
    const run =
      b.dataset.testPhase != null
        ? testPhase(Number(b.dataset.testPhase))
        : testMove(b.dataset.testMove as EnemyMove | 'idle');
    void run.finally(() => {
      testBusy = false;
      root.querySelector('.er-test')?.classList.remove('er-busy');
      testMarks();
    });
  });

  /**
   * The first wave's figures and the background, cut and decoded (or 5 s gone by, on a slow connection): the board
   * deals once they are, so the fight never opens on an empty stage that fills in a moment later.
   */
  const firstLook = Promise.race([
    Promise.all([
      ...(WAVES[0]?.enemies ?? []).map((e) => (e.sprite ? sheets.load(e.sprite) : true)),
      o.background ? decoded(o.background, 5000) : true,
      // the runes and the board's frame too, so the deal's first frames don't wait on them
      ...[...Object.values(IMG), boardFrameImg].map((src) => decoded(src, 2000)),
    ]),
    new Promise<void>((r) => window.setTimeout(r, 5000)),
  ]);
  async function begin() {
    audio();
    overlay.hidden = true;
    S.busy = true;
    const hold = (o.startAt ?? 0) - performance.now();
    if (hold > 0) await new Promise<void>((r) => later(r, hold));
    await firstLook;
    if (dead) return;
    // the sheets for later (the next wave, a phase) wait until the board is dealt: cutting them takes turns the deal needs
    const dealt = dealBoard();
    sheets.after(dealt);
    await dealt;
    S.busy = false;
    if (WARDS) {
      lockhint.style.opacity = '1';
      later(hideHint, 5000);
    }
  }
  function clashIntro() {
    overlay.hidden = false;
    const cyc = (r: Rune) => `<img class="er-cyc" src="${IMG[r]}" alt="${FACTION_NAME[FACTION[r]]}">`;
    const ring = `${(['ember', 'vial', 'ward', 'ember'] as Rune[]).map(cyc).join('<b class="er-cyc-arr">›</b>')}<br>${cyc('blade')}<b class="er-cyc-arr">⇄</b>${cyc('ruby')}`;
    const charges = HEROES.map((h) => `${esc(h.name)} from ${RUNE_PLURAL[h.rune]}`);
    overlay.innerHTML = `<div class="er-card er-clash-intro"><h1>${esc(o.introTitle)}</h1><p class="er-sub">${esc(o.introSub)}</p>
    <ul>
      <li><div class="er-mini er-mini-stone">${WAVES.length}</div><span>${waveRule(WAVES)}</span></li>
      <li><img src="${IMG.blade}" alt=""><span>Swipe to match 3 or more. Every rune flies straight up its column and hits the enemy above it, for its hero's attack (1 if no hero of that rune fights). Each combo adds 10%.</span></li>
      <li><div class="er-cycle">${ring}</div><span>Factions: Fire beats Nature, Nature beats Frost, Frost beats Fire; Light and Blood beat each other. Strong! does double, Weak half, both ways: her attacks on your heroes too. The rune on each enemy's card is her faction.</span></li>
      <li><img src="${IMG.vial}" alt=""><span>Runes only attack: healing and armor come from the heroes' powers. Runes in a column with no enemy above it fly into open sky: no hit, double charge.</span></li>
      <li><img class="er-face-mini" src="${esc(HEROES[HEROES.length - 1].face)}" alt=""><span>Heroes charge from their rune (${charges.join(', ')}), rubies charge everyone. Tap an enemy to aim the powers, then a full portrait.</span></li>
      <li><div class="er-mini er-mini-stone">!</div><span>The number on each enemy is turns until she attacks. Her bar fills from the runes that hit her; full, she fires her special.</span></li>
      <li><div class="er-mini er-mini-zap">✚</div><span>Match 4 in a line for a cross rune (it clears its neighbours), 5 for a shard (it clears every rune of its kind). Match them to set them off.</span></li>
    </ul>
    <button class="er-btn er-go-btn">Fight</button></div>`;
    overlay.querySelector<HTMLElement>('.er-go-btn')!.addEventListener('click', () => {
      o.onTutorialEnd();
      void begin();
    });
  }
  function intro() {
    if (CL) return clashIntro();
    overlay.hidden = false;
    const charges = HEROES.map((h) => `${esc(h.name)} from ${RUNE_PLURAL[h.rune]}`);
    const chargeLine =
      HEROES.length === 1
        ? `${esc(HEROES[0].name)} charges from ${RUNE_PLURAL[HEROES[0].rune]} and rubies.`
        : `Each of the party charges from one rune: ${charges.slice(0, -1).join(', ')} and ${charges[charges.length - 1]}. Rubies charge everyone.`;
    const V = N.foes.vexa;
    const alone = `${E} fights alone. Every ${V.every} turns she acts, switching between Soul Lash (a heavy hit on the party, so keep armor up) and Hex (curses runes into skulls). Enraged at half health, she acts ${V.rageEvery === 1 ? 'every turn' : `every ${V.rageEvery} turns`}. The red number is turns until she acts.`;
    overlay.innerHTML = `<div class="er-card"><h1>${esc(o.introTitle)}</h1><p class="er-sub">${esc(o.introSub)}</p>
    <ul>
      <li><img src="${IMG.blade}" alt=""><span>Swipe to swap runes and line up 3 or more. Blades, embers and rubies fly up and strike whatever stands above their column.</span></li>
      <li><img src="${IMG.vial}" alt=""><span>Vials heal the party, shields give armor that blocks her hits.</span></li>
      <li><img class="er-face-mini" src="${esc(HEROES[HEROES.length - 1].face)}" alt=""><span>${chargeLine} Tap a full portrait to use the power, for free.</span></li>
      <li><div class="er-mini er-mini-stone">ᛉ</div><span>${WARDS ? `Two wards guard ${E}: each one standing cuts her damage taken by 25%. The number on each foe is turns until it acts.` : alone}</span></li>
      <li><div class="er-mini er-mini-zap">⚡</div><span>Match 4 to forge a lightning die, aimed the way you swiped: tap it and lightning clears its row (if you swiped sideways) or its column (up or down). Some runes fall in charged too (a storm clears the 3×3 around it): match one to set it off.</span></li>
      <li><div class="er-mini">20</div><span>Match 5 for the golden d20: tap it, flick the die, and the face it lands on is your fate: Blade Storm (every rune turns to blades), Hero Surge (a random hero's power, free) or Tempest (lightning runes that all go off).</span></li>
    </ul>
    <button class="er-btn er-go-btn">Fight</button></div>`;
    overlay.querySelector<HTMLElement>('.er-go-btn')!.addEventListener('click', () => {
      o.onTutorialEnd();
      void begin();
    });
  }
  function freshFoe(f: FoeRules): Foe {
    return {
      ...f,
      armor: [],
      armorMax: [],
      max: f.hp,
      cd: f.every + (N.foeDelay ?? 0),
      burn: 0,
      alive: true,
      enraged: false,
      next: 'lash',
      mana: 0,
      hits: 0,
    };
  }
  /** Clash: an enemy as a foe (its basic attack every turn). */
  function freshEnemy(e: EnemyDef): Foe {
    const f = freshFoe({
      name: e.name,
      hp: e.hp,
      every: e.every,
      dmg: e.atk,
      curse: 0,
      rageEvery: e.every,
      rageDmg: e.rageAtk ?? e.atk,
      rageCurse: 0,
    });
    return {
      ...f,
      def: e,
      base: e,
      phases: phaseOrder(e.phases),
      phase: 0,
      armor: [...(e.armor ?? [])],
      armorMax: [...(e.armor ?? [])],
    };
  }
  function start(first = false) {
    const F = N.foes;
    comicDue = comicShown = false;
    phaseDue.length = 0;
    S = {
      hp: N.heroHp,
      maxHp: N.heroHp,
      armor: 0,
      charge: Object.fromEntries(HEROES.map((h) => [h.id, Math.min(100, N.startCharge ?? 0)])) as Record<
        HeroId,
        number
      >,
      fury: N.furyMatches ?? 0,
      moves: 0,
      lock: null,
      busy: false,
      over: false,
      queue: [],
      wave: 1,
      hh: {},
      hhMax: {},
      lastTarget: {},
      // Clash: setupWave fills them in
      foes: { left: freshFoe(F.left), vexa: freshFoe(F.vexa), right: freshFoe(F.right) },
    };
    if (CL) setupWave(1, false);
    if (CL) {
      // the party's health split evenly, the remainder to the first heroes
      const each = Math.floor(N.heroHp / HEROES.length);
      HEROES.forEach((h, i) => {
        S.hh[h.id] = S.hhMax[h.id] = each + (i < N.heroHp - each * HEROES.length ? 1 : 0);
      });
      party.querySelectorAll('.er-hc').forEach((b) => b.classList.remove('er-dead'));
    }
    if (!WARDS) {
      S.foes.left.alive = S.foes.right.alive = false;
      pods.left.hidden = pods.right.hidden = true;
    }
    overlay.hidden = true;
    gsap.set(boss, { opacity: 1, filter: 'none', scale: 1 });
    if (CL) {
      // the first wave's pods were made fresh above
    } else if (WARDS) {
      pods.left.classList.remove('er-broken');
      pods.right.classList.remove('er-broken');
    }
    sel = null;
    layout();
    buildBoard();
    markSky();
    if (TEST) enterTest();
    render();
    if (!first) {
      S.busy = true;
      void dealBoard().then(() => {
        S.busy = false;
      });
    }
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => (layout(), sizeP())) : null;
  ro?.observe(root);
  sizeP();
  // Her armor strips are decoded now, not as the first one breaks (her sheets: syncSheets)
  const warm: HTMLImageElement[] = [];
  for (const e of WAVES.flatMap((w) => w.enemies))
    for (const a of e.sprite?.armor ?? []) {
      const im = new Image();
      im.src = a.src;
      im.decode?.().catch(() => undefined);
      warm.push(im);
    }
  for (const t of Object.keys(IMG) as (Rune | 'skull')[]) runeImg(t);
  /* ---------- the enemy card: her art at once, her lines once the host's entrance has broken the story open ---------- */
  function foeCard(done: () => void) {
    const card = $('.er-foe'),
      q = (c: string) => card.querySelector<HTMLElement>(c)!,
      V = N.foes.vexa,
      turns = (n: number) => (n === 1 ? 'TURN' : 'TURNS');
    const art = o.cardImage ?? o.enemyFigure ?? o.enemyImage;
    q('.er-foe-img').setAttribute('src', art);
    card.classList.toggle('er-foe-fig', FIG && art === o.enemyFigure);
    q('.er-f-name').textContent = o.enemyName;
    q('.er-f-title').textContent = o.enemyTitle ?? '';
    q('.er-f-every').innerHTML = `${V.every}<em>${turns(V.every)}</em>`;
    q('.er-f-s1').textContent = WARDS ? 'GUARDED BY' : 'HITS FOR';
    q('.er-f-v1').innerHTML = WARDS ? '2<em>WARDS</em>' : `${V.dmg}<em>DAMAGE</em>`;
    const moves = WARDS ? ['SOUL LASH', esc(N.foes.left.name), esc(N.foes.right.name)] : ['SOUL LASH', 'HEX'];
    q('.er-f-moves').innerHTML = moves.map((m) => `<span>${m.toUpperCase()}</span>`).join('');
    const when = V.rageEvery === 1 ? 'every turn' : `every ${V.rageEvery} turns`;
    q('.er-f-rage').innerHTML = WARDS
      ? `<b>AT HALF HEALTH</b> ${E} enrages: Soul Rend for ${V.rageDmg}, ${when}.`
      : `<b>AT HALF HEALTH</b> ${E} enrages: Soul Rend for ${V.rageDmg} or a Hex of ${V.rageCurse} runes, ${when}.`;
    const plate = q('.er-foe-plate'),
      hpText = q('.er-f-hp span'),
      chips = q('.er-f-moves').children,
      cnt = { hp: 0 };
    hpText.textContent = '0 HP';
    card.hidden = false;
    gsap.set(card, { opacity: 1 });
    gsap.set(plate.children, { opacity: 0 });
    gsap.set(q('.er-f-skip'), { opacity: 0 });
    gsap.set(q('.er-f-hp i'), { scaleX: 0 });
    const pace = o.introPace && o.introPace > 0 ? o.introPace : 1;
    const d = Math.max(0, ((o.startAt ?? 0) - performance.now()) / 1000) * pace;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      card.hidden = true;
      done();
    };
    const tl = gsap.timeline({ onComplete: finish });
    tl.timeScale(pace);
    tl.fromTo(q('.er-foe-img'), { scale: 1.1 }, { scale: 1, duration: d + 2.6, ease: 'power2.out' }, 0)
      .to(q('.er-f-skip'), { opacity: 1, duration: 0.3 }, d)
      .fromTo(q('.er-f-eye'), { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.25 }, d + 0.05)
      .fromTo(
        q('.er-f-name'),
        { opacity: 0, scale: 1.5 },
        { opacity: 1, scale: 1, duration: 0.2, ease: 'power3.in' },
        d + 0.15,
      )
      .call(
        () => {
          audio();
          thud(0.4);
          tone(150, 0.4, 'sawtooth', 0.06, 0.5);
        },
        undefined,
        d + 0.35,
      )
      .fromTo(card, { x: 7 }, { x: 0, duration: 0.45, ease: 'elastic.out(1.6,.2)' }, d + 0.35)
      .fromTo(q('.er-f-title'), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25 }, d + 0.45)
      .fromTo(
        [q('.er-f-hp'), q('.er-f-row')],
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.22, stagger: 0.06 },
        d + 0.6,
      )
      .to(q('.er-f-hp i'), { scaleX: 1, duration: 0.6, ease: 'power1.out' }, d + 0.68)
      .call(() => tone(220, 0.6, 'triangle', 0.06, 2), undefined, d + 0.68)
      .to(
        cnt,
        {
          hp: V.hp,
          duration: 0.6,
          ease: 'none',
          onUpdate: () => {
            hpText.textContent = `${Math.round(cnt.hp).toLocaleString('en')} HP`;
          },
        },
        d + 0.68,
      )
      .set([q('.er-f-moves'), q('.er-f-rage')], { opacity: 1 }, d + 1.2)
      .fromTo(chips, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.18, stagger: 0.08 }, d + 1.25)
      .call(() => tone(520, 0.12, 'triangle', 0.05), undefined, d + 1.25)
      .fromTo(q('.er-f-rage'), { opacity: 0 }, { opacity: 1, duration: 0.3 }, d + 1.55)
      // held so it can be read, then the plate drops and the fight shows through
      .to([plate, q('.er-f-skip')], { opacity: 0, y: 30, duration: 0.3, ease: 'power2.in' }, d + 2.9)
      .to(card, { opacity: 0, duration: 0.35 }, d + 3.05);
    // a tap skips her lines (not before the host's entrance is over)
    card.addEventListener('pointerdown', () => {
      if (performance.now() < (o.startAt ?? 0)) return;
      tl.kill();
      gsap.to(card, { opacity: 0, duration: 0.25, onComplete: finish });
    });
  }

  start(true);
  const afterCard = () => (o.intro ? intro() : void begin());
  if (o.introCard && !reduce && !CL) foeCard(afterCard);
  else afterCard();

  return {
    destroy() {
      dead = true;
      gsap.ticker.remove(burnReady);
      ro?.disconnect();
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      cancelAnimationFrame(raf);
      gsap.killTweensOf(root.querySelectorAll('*'));
      gsap.killTweensOf([...orbs, ...arrows, ...slashes, ...walls]);
      calls.forEach((t) => t.kill());
      calls.clear();
      gsap.globalTimeline.timeScale(prevScale);
      dice?.dispose();
      sheets.dispose();
      WAKE.forEach((t) => window.removeEventListener(t, wake, { capture: true }));
      if (ac && ac !== hostAc) void ac.close();
      root.innerHTML = '';
      root.classList.remove('er-root');
    },
    debug: {
      get state() {
        return S;
      },
      get types() {
        return types();
      },
      get sheets() {
        return sheets.held();
      },
      playSwap,
      rollDie,
      power,
      place(r, c, what) {
        if (what === 'bolt' || what === 'row' || what === 'storm' || what === 'plus' || what === 'shard')
          return charge(r, c, what);
        const t = tile(r, c);
        t.el.remove();
        grid[r][c] = isRune(what)
          ? makeTile(what, r, c)
          : makeTile(what, r, c, isDie(t.type) ? t.rune : (t.type as Rune));
        render();
      },
    },
  };
}
