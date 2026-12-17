import { RuneBattle, type Difficulty, type FigureFraming, type HeroId } from '../index';
import eddaImg from './assets/edda.webp';
import eddaHurtImg from './assets/edda-angry.webp';
import ghoulImg from './assets/drowned-ghoul.webp';
import ghoulArt from './assets/drowned-ghoul-art.webp';

// The demo page: the solo fight (?wards for the Ash and Hex wards), ?difficulty=easy|normal|hard|brutal, ?seed=123, ?card for the enemy
// card, ?dev for the test buttons, ?painting for Vexa's painting in place of the figure, ?edda for Edda in place of the drowned ghoul, ?framing=full|auto (default close), ?party=mara,elin for who fights beside Kael.
const q = new URLSearchParams(location.search);
const difficulty = (q.get('difficulty') ?? 'normal') as Difficulty;
const seed = q.has('seed') ? Number(q.get('seed')) : undefined;
const figure = !q.has('painting');
// ?comic plays a clip in a comic panel when she drops to half (?comic=<url> for another clip; a build with
// VITE_COMIC=1 has it on, with Edda, for the test page). The clip is not in git: put one at public/comic.mp4.
const comic = q.has('comic') || import.meta.env.VITE_COMIC === '1';
const edda = q.has('edda') || comic;

// On the comic test page: a button that drops her to just over half, so the next match plays the panel.
function toHalf() {
  const er = (window as unknown as { __er?: { state: { foes: { vexa: { hp: number; max: number } } } } }).__er;
  const v = er?.state.foes.vexa;
  if (v && v.hp > v.max / 2) v.hp = Math.ceil(v.max / 2) + 3;
}

export function App() {
  return (
    <>
      {comic && (
        <button type="button" className="demo-half" onClick={toHalf}>
          Skip to half health
        </button>
      )}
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
        comicPanel={
          comic
            ? {
                src: q.get('comic') || 'comic.mp4',
                caption: 'Steel meets steel in the old square...',
                sfx: 'CLANG!',
                sfxAt: 2.4,
              }
            : undefined
        }
        onEnd={(r) => console.info('[ember-runes] fight over', r)}
        handleRef={(h) => ((window as unknown as { __er: unknown }).__er = h?.debug)}
      />
    </>
  );
}
