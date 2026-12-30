import { useEffect, useRef } from 'react';
import {
  clashRulesFor,
  rulesFor,
  type ClashWave,
  type Difficulty,
  type EnemyDef,
  type FateId,
  type Rules,
} from '../engine';
import {
  mountBattle,
  type BattleHandle,
  type BattleResult,
  type ComicPanel,
  type FigureFraming,
  type PlayingClip,
  type TestPick,
} from './controller';
import { partyFor, type HeroId, type PartyOverrides } from './heroes';
import { CLASH_BACKGROUND, CLASH_LINEUP } from './clash-lineup';
import vexaImg from './assets/vexa.webp';
import './battle.css';

export interface RuneBattleProps {
  /** The enemy's name and picture (default Vexa, the horned witch). With a figure, the picture is the enemy card's art. */
  enemyName?: string;
  enemyImage?: string;
  /** A cutout of the whole enemy (a Studio full-figure portrait): she stands on the stage in place of the painting. */
  enemyFigure?: string;
  /** The cutout in her hurt mood (same outline), shown for a moment on each hit. */
  enemyFigureHurt?: string;
  /** The scene behind the figure, blurred and darkened (default: enemyImage). */
  stageImage?: string;
  /** A painting behind the whole fight (stage, board and party), sharp and top-aligned: its top shows behind the
   * enemies, its dark lower part behind the board. Replaces the blurred stage scene. */
  background?: string;
  /** Closer (her upper body, the default since 2026-11-25), full body, or auto (full body when the stage has room). */
  figureFraming?: FigureFraming;
  /** Her two wards (Ash and Hex) stand in front of her; false is the solo fight. Default true. */
  wards?: boolean;
  /**
   * 'clash': three enemies over the board, rune elements, every rune attacks (`docs/DESIGN.md`, Clash). Default
   * 'classic', the approved Vexa fight. A host's own `rules` decide by their `clash` field instead.
   */
  mode?: 'classic' | 'clash';
  /** Clash: the three enemies, left to right (default Hadar's line-up, `CLASH_LINEUP`: the Ash Percher, the Velvet
   * Duelist and the Ember Prowler). A `sprite` with one frame is a still picture, such as a miniature on its stand. */
  enemies?: [EnemyDef, EnemyDef, EnemyDef];
  /**
   * Clash: the fight's own waves (2026-12-18, Ayalon's fight setup), wins over `enemies`: up to four, each one to
   * three enemies split over the seven columns (one: the middle five; two: three each; three: 2, 3 and 2). A `boss`
   * wave plays the comic panel ('boss') as it steps in. `enemyOfRank` makes an enemy from a rank.
   */
  waves?: ClashWave[];
  difficulty?: Difficulty;
  /** Every number, for a host that tunes the fight itself; wins over wards / difficulty. */
  rules?: Rules;
  /** Other names or pictures for the party (the powers stay). */
  party?: PartyOverrides;
  /** Who fights: Kael (the story's hero) always, plus these (default all four). */
  members?: HeroId[];
  seed?: number;
  /** The how-to-play card before the fight: true always, false never, left out once per browser. */
  tutorial?: boolean;
  onTutorialEnd?: () => void;
  /** A `performance.now()` time: the board deals in no sooner (the host's entrance plays first). */
  startAt?: number;
  /** Open on the enemy card (art, name, health, clock, moves), the lines waiting for startAt. */
  introCard?: boolean;
  /** The line under her name on the card (default "Demon of the Den"). */
  enemyTitle?: string;
  /** The card's speed (the host's entrance pace; 1 is as designed). */
  introPace?: number;
  introTitle?: string;
  introSub?: string;
  /** With onContinue: also offer Fight again after the fight. */
  allowRetry?: boolean;
  /** A loss only offers Try again. */
  mustWin?: boolean;
  /** The silver d10 (a match of 4): damage per pip, so a roll strikes for roll x this (a 10 doubles). Default 8. */
  d10Damage?: number;
  /** The fates on the gold d20's faces (a match of 5). Default all three: bladeStorm, heroSurge, tempest. */
  d20Fates?: FateId[];
  /** The chance a new rune falls in charged with lightning, 0 to 1. Default 0.05; 0 turns them off. */
  lightningChance?: number;
  /** A short clip in a slanted comic panel that plays over the board once, at its `when` (Clash: the boss stepping in by default). */
  comicPanel?: ComicPanel;
  /** The test buttons (charge the party, restart). */
  devTools?: boolean;
  /** Clash: a small "Skip to boss" button during the first wave (2026-12-17, Hadar: "add a small skip button to get to
   * boss fight"). */
  skipToBoss?: boolean;
  /**
   * Clash test bench (2026-12-17, Ayalon): only this enemy on the board, she never attacks, and a panel of buttons
   * plays her moves (idle, hit, attack, falls) and takes her to each phase mark, playing the change. 'left' / 'right'
   * the first wave's first / last enemy, 'boss' the boss wave's (else the last wave's), a number any enemy, counting
   * through the waves in order. She stands alone over the middle five columns.
   */
  testEnemy?: TestPick;
  /** No sound (follow the host's own sound setting). */
  muted?: boolean;
  /**
   * The host's audio context (e.g. Howler.ctx), already woken by the player's taps, so the fight starts with sound.
   * Left out, the fight makes its own and wakes it on the first touch anywhere on the page.
   */
  audioContext?: AudioContext | null;
  /** Where the fight's sounds go in that context (e.g. Howler.masterGain, so the host's mute covers them). */
  audioOut?: AudioNode | null;
  /**
   * The dice's buzz on phones as they fly and land (only the dice buzz). Pass the host's own haptics (its on/off
   * setting, an iPhone fallback); left out, the fight calls navigator.vibrate itself. A function that does nothing
   * turns it off.
   */
  haptic?: (pattern: number | number[]) => void;
  /** When the fight ends, before the end card. */
  onEnd?: (r: BattleResult) => void;
  /** The end card's Continue button; without it the card offers Fight again. */
  onContinue?: (r: BattleResult) => void;
  /**
   * A cut-in clip (the comic panel, or an enemy phase's `cut`) starts, with its `<video>` and the `id` given on it, and
   * `null` when it is put away. The host draws its own subtitles over it, on the clip's clock.
   */
  onClip?: (clip: PlayingClip | null) => void;
  className?: string;
  /** For tests: the running fight. */
  handleRef?: (h: BattleHandle | null) => void;
}

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not on this device */
  }
}

const SEEN_KEY = 'ember-runes-tutorial-seen';
function showTutorial(t: boolean | undefined) {
  if (t !== undefined) return t;
  try {
    return localStorage.getItem(SEEN_KEY) !== '1';
  } catch {
    return true;
  }
}
function markTutorialSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode: it shows again next time */
  }
}

/** Ember Runes: a match-3 fight. Mounts once per seed / setup; the host owns everything after onContinue. */
export function RuneBattle(props: RuneBattleProps) {
  const host = useRef<HTMLDivElement>(null);
  const cbs = useRef(props);
  useEffect(() => {
    cbs.current = props;
  });
  const {
    enemyName = 'Vexa',
    enemyImage = vexaImg,
    enemyFigure,
    enemyFigureHurt,
    stageImage,
    background,
    figureFraming = 'close',
    wards = true,
    mode = 'classic',
    enemies,
    waves,
    difficulty = 'normal',
    rules,
    party,
    members,
    seed,
    tutorial,
    startAt,
    introCard = false,
    enemyTitle = 'Demon of the Den',
    introPace,
    d10Damage,
    d20Fates,
    lightningChance,
    comicPanel,
  } = props;
  const {
    introTitle = 'Ember Runes',
    introSub,
    allowRetry = false,
    mustWin = false,
    devTools = false,
    skipToBoss = false,
    muted = false,
  } = props;
  const hasContinue = !!props.onContinue;
  const setup = JSON.stringify({
    enemyName,
    enemyImage,
    enemyFigure,
    enemyFigureHurt,
    stageImage,
    background,
    figureFraming,
    wards,
    mode,
    enemies,
    waves,
    difficulty,
    rules,
    party,
    members,
    seed,
    tutorial,
    startAt,
    introCard,
    enemyTitle,
    introPace,
    d10Damage,
    d20Fates,
    lightningChance,
    comicPanel,
    introTitle,
    introSub,
    allowRetry,
    mustWin,
    devTools,
    skipToBoss,
    testEnemy: props.testEnemy,
    muted,
    hasContinue,
    ownArt: props.enemyImage !== undefined,
  });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const s = JSON.parse(setup) as typeof props & { hasContinue: boolean; ownArt: boolean };
    const clash = s.rules ? !!s.rules.clash : s.mode === 'clash';
    const h = mountBattle(el, {
      rules:
        s.rules ??
        (clash
          ? clashRulesFor({ difficulty: s.difficulty, waves: s.waves, enemies: s.enemies ?? CLASH_LINEUP })
          : rulesFor({ wards: s.wards, difficulty: s.difficulty, enemyName: s.enemyName })),
      heroes: partyFor(s.party, s.members),
      enemyName: s.enemyName!,
      enemyImage: s.enemyImage!,
      enemyFigure: s.enemyFigure,
      enemyFigureHurt: s.enemyFigureHurt,
      stageImage: s.stageImage,
      // Clash paints Hadar's moonlit hall unless the host gave a background (or a stage of its own)
      background: s.background ?? (clash && !s.stageImage ? CLASH_BACKGROUND : undefined),
      // the enemy card shows the host's own art when it gave some, else the figure
      cardImage: s.ownArt && s.enemyFigure ? s.enemyImage : undefined,
      figureFraming: s.figureFraming,
      seed: s.seed ?? Math.floor(Math.random() * 2 ** 31),
      intro: showTutorial(s.tutorial),
      startAt: s.startAt,
      introCard: !!s.introCard,
      enemyTitle: s.enemyTitle,
      introPace: s.introPace,
      introTitle: s.introTitle!,
      introSub: s.introSub ?? `Fight ${s.enemyName}`,
      devTools: !!s.devTools,
      skipToBoss: !!s.skipToBoss,
      testEnemy: s.testEnemy,
      muted: !!s.muted,
      // live objects, not settings: read from the props as the fight mounts (JSON would lose them)
      audioContext: cbs.current.audioContext,
      audioOut: cbs.current.audioOut,
      d10Damage: s.d10Damage,
      d20Fates: s.d20Fates,
      lightningChance: s.lightningChance,
      comicPanel: s.comicPanel,
      allowRetry: !!s.allowRetry,
      mustWin: !!s.mustWin,
      hasContinue: s.hasContinue,
      haptic: (p) => (cbs.current.haptic ?? vibrate)(p),
      onEnd: (r) => cbs.current.onEnd?.(r),
      onContinue: (r) => cbs.current.onContinue?.(r),
      onClip: (c) => cbs.current.onClip?.(c),
      onTutorialEnd: () => {
        markTutorialSeen();
        cbs.current.onTutorialEnd?.();
      },
    });
    cbs.current.handleRef?.(h);
    return () => {
      cbs.current.handleRef?.(null);
      h.destroy();
    };
  }, [setup]);

  return (
    <div
      ref={host}
      className={props.className}
      style={props.className ? undefined : { width: '100%', height: '100%' }}
    />
  );
}
