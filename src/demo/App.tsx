import { CLASH_ENEMIES, RuneBattle, type Difficulty, type EnemyDef, type FigureFraming, type HeroId } from '../index';
import eddaImg from './assets/edda.webp';
import eddaHurtImg from './assets/edda-angry.webp';
import ghoulImg from './assets/drowned-ghoul.webp';
import ghoulArt from './assets/drowned-ghoul-art.webp';
import duelistSheet from './assets/velvet-duelist.webp';
import moonHall from './assets/moon-hall.webp';
import cuirass from './assets/armor/moonstone-cuirass.webp';
import swordBracer from './assets/armor/sword-arm-bracer.webp';
import hipBracer from './assets/armor/hip-arm-bracer.webp';
import rapierGreave from './assets/armor/rapier-side-greave.webp';
import farGreave from './assets/armor/far-side-greave.webp';
import percherSheet from './assets/ash-percher.webp';
import prowlerSheet from './assets/ember-prowler.webp';

// The demo page: the solo fight (?wards for the Ash and Hex wards), ?difficulty=easy|normal|hard|brutal, ?seed=123, ?card for the enemy
// card, ?dev for the test buttons, ?clash for Clash (three enemies, rune elements), ?painting for Vexa's painting in place of the figure, ?edda for Edda in place of the drowned ghoul, ?framing=full|auto (default close), ?party=mara,elin for who fights beside Kael.
const q = new URLSearchParams(location.search);
const difficulty = (q.get('difficulty') ?? 'normal') as Difficulty;
const seed = q.has('seed') ? Number(q.get('seed')) : undefined;
const figure = !q.has('painting');
const edda = q.has('edda');
const clash = q.has('clash');
// Clash's line-up with the demo's art (2026-12-16, Hadar's sprite sheets): each one idles on a 6 x 4 sheet of frames.
// The two side sheets share one crop and scale so both demons stand the same size ("make sure they are same size").
const [percher, duelist, prowler] = CLASH_ENEMIES;
const clashEnemies: [EnemyDef, EnemyDef, EnemyDef] = [
  { ...percher, sprite: { src: percherSheet, cols: 6, rows: 4, aspect: 360 / 290, base: 0.94 } },
  {
    ...duelist,
    sprite: {
      src: duelistSheet,
      cols: 6,
      rows: 4,
      aspect: 480 / 348,
      base: 0.6,
      // Hadar's armor sheets, placed over her own (bracers first, then greaves, the cuirass last)
      armor: [
        { src: swordBracer, frames: 7, box: [32.14, 32.76, 12.49, 40.26] },
        { src: hipBracer, frames: 7, box: [51.63, 31.9, 14.01, 40.04] },
        { src: rapierGreave, frames: 7, box: [34.23, 58.71, 15.06, 52.3] },
        { src: farGreave, frames: 7, box: [49.6, 59.99, 14.3, 47.87] },
        { src: cuirass, frames: 7, box: [44.85, 24.3, 14.7, 36.93] },
      ],
    },
  },
  { ...prowler, sprite: { src: prowlerSheet, cols: 6, rows: 4, aspect: 360 / 290, base: 0.94 } },
];

export function App() {
  if (clash)
    return (
      <RuneBattle
        mode="clash"
        enemies={clashEnemies}
        background={moonHall}
        difficulty={difficulty}
        seed={seed}
        introSub="Two waves"
        tutorial={!q.has('notut')}
        devTools={q.has('dev')}
        members={q.has('party') ? (q.get('party')!.split(',').filter(Boolean) as HeroId[]) : undefined}
        onEnd={(r) => console.info('[ember-runes] fight over', r)}
        handleRef={(h) => ((window as unknown as { __er: unknown }).__er = h?.debug)}
      />
    );
  return (
    <RuneBattle
      wards={q.has('wards')}
      difficulty={difficulty}
      seed={seed}
      {...(figure
        ? {
            ...(edda
              ? {
                  enemyName: 'Edda',
                  enemyTitle: 'Huntress of the Pines',
                  enemyFigure: eddaImg,
                  enemyFigureHurt: eddaHurtImg,
                }
              : {
                  enemyName: 'The Drowned',
                  enemyTitle: 'Ghoul of the Black Fen',
                  enemyFigure: ghoulImg,
                  enemyImage: ghoulArt,
                }),
            figureFraming: (q.get('framing') ?? 'close') as FigureFraming,
          }
        : {})}
      introSub={q.has('wards') ? 'Combat demo' : 'Solo fight'}
      tutorial={!q.has('card')}
      introCard={q.has('card')}
      devTools={q.has('dev')}
      members={q.has('party') ? (q.get('party')!.split(',').filter(Boolean) as HeroId[]) : undefined}
      onEnd={(r) => console.info('[ember-runes] fight over', r)}
      handleRef={(h) => ((window as unknown as { __er: unknown }).__er = h?.debug)}
    />
  );
}
