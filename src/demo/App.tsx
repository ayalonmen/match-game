import { CLASH_LINEUP, CLASH_BACKGROUND, RuneBattle, type Difficulty, type FigureFraming, type HeroId } from '../index';
import eddaImg from './assets/edda.webp';
import eddaHurtImg from './assets/edda-angry.webp';
import ghoulImg from './assets/drowned-ghoul.webp';
import ghoulArt from './assets/drowned-ghoul-art.webp';

// The demo page: the solo fight (?wards for the Ash and Hex wards), ?difficulty=easy|normal|hard|brutal, ?seed=123, ?card for the enemy
// card, ?dev for the test buttons, ?clash for Clash (three enemies, rune elements), ?painting for Vexa's painting in place of the figure, ?edda for Edda in place of the drowned ghoul, ?framing=full|auto (default close), ?party=mara,elin for who fights beside Kael.
const q = new URLSearchParams(location.search);
const difficulty = (q.get('difficulty') ?? 'normal') as Difficulty;
const seed = q.has('seed') ? Number(q.get('seed')) : undefined;
const figure = !q.has('painting');
const edda = q.has('edda');
const clash = q.has('clash');
const clashEnemies = CLASH_LINEUP;

export function App() {
  if (clash)
    return (
      <RuneBattle
        mode="clash"
        enemies={clashEnemies}
        background={CLASH_BACKGROUND}
        difficulty={difficulty}
        seed={seed}
        introSub="Two waves"
        tutorial={!q.has('notut')}
        devTools={q.has('dev')}
        skipToBoss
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
