import { CLASH_ENEMIES, RuneBattle, type Difficulty, type EnemyDef, type FigureFraming, type HeroId } from '../index';
import eddaImg from './assets/edda.webp';
import eddaHurtImg from './assets/edda-angry.webp';
import ghoulImg from './assets/drowned-ghoul.webp';
import ghoulArt from './assets/drowned-ghoul-art.webp';
import duelistSheet from './assets/velvet-duelist.webp';
import moonHall from './assets/moon-hall.webp';
import breastplate from './assets/armor/steel-breastplate.webp';
import skirt from './assets/armor/plated-skirt.webp';
import pauldron from './assets/armor/sword-side-pauldron.webp';
import swordVambrace from './assets/armor/sword-arm-vambrace.webp';
import hipVambrace from './assets/armor/hip-arm-vambrace.webp';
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
      // Hadar's armor sheets, in the order they break (one for each of her armor healths in the engine)
      armor: [
        { src: pauldron, at: [51, 12], name: 'Pauldron', frames: 7, box: [36.74, 21.95, 13.23, 32.78] },
        { src: swordVambrace, at: [53.5, 17.8], name: 'Vambrace', frames: 7, box: [32.29, 32.33, 12.08, 33.67] },
        { src: hipVambrace, at: [58.1, 13.9], name: 'Vambrace', frames: 7, box: [52.21, 30.82, 12.95, 33.12] },
        { src: skirt, at: [49, 23.3], name: 'Plated skirt', frames: 7, box: [36.07, 37.35, 31.36, 48.71] },
        { src: breastplate, at: [54.5, 21.6], name: 'Breastplate', frames: 7, box: [37.25, 22.56, 24.25, 50.5] },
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
        skipToBoss
        shatterStyle={(q.get('shatter') ?? undefined) as 'focus' | 'cinema' | 'torn' | undefined}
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
