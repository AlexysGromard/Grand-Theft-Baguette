// Panneau du tutoriel « Premier jour à Paname », à la place des anciens objectifs (règles : systems/tutorial.js).
import { ctx } from '../core/canvas.js';
import { keyName, pad } from '../core/pad.js';
import { player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import josiane from '../missions/josiane/index.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { TUTO_REWARD, eatStep } from '../systems/tutorial.js';
import { UNITS_PER_METER } from '../world/layout.js';

const STEPS = {
  gps: {
    text: 'Mets le GPS sur Josiane',
    hint: () =>
      pad.on
        ? `${keyName('', 'select')} maintenu : ta carte, puis sa boulangerie`
        : 'G : la carte, puis clique sur sa boulangerie',
    target: josiane.at,
  },
  talk: {
    text: 'Va parler à Josiane',
    hint: () => `${keyName('E', 'b')} devant elle, à côté de sa boulangerie`,
    target: josiane.at,
  },
  buy: {
    text: 'Achète un croissant',
    hint: () => `Entre chez Josiane (${keyName('E', 'b')})`,
    target: josiane.at,
  },
  eat: {
    text: 'Mange ton croissant',
    hint: () => {
      const click = pad.on ? keyName('', 'rt') : 'clic gauche',
        step = eatStep(player);
      if (step === 'bite') return `${click[0].toUpperCase()}${click.slice(1)} pour le manger`;
      return step === 'draw'
        ? `${keyName('R', 'rb')} pour le sortir, puis ${click}`
        : `${keyName('R', 'rb')} maintenu : choisis le croissant`;
    },
  },
};
const ORDER = Object.keys(STEPS);
const W = 310;

/** Dessine le panneau en haut à gauche, à `m` du bord. */
function drawTuto(m) {
  const s = !player.tuto && STEPS[player.tutoStep];
  if (!s) return;
  ctx.fillStyle = 'rgba(10,12,18,.72)';
  rrPath(m, m, W, 92, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  otext(
    `PREMIER JOUR À PANAME · ${ORDER.indexOf(player.tutoStep) + 1}/${ORDER.length}`,
    m + 12,
    m + 10,
    '14px ' + AF,
    '#ffd23f',
  );
  otext(s.text, m + 12, m + 32, '700 16px system-ui', '#fff');
  otext(s.hint(), m + 12, m + 54, '13px system-ui', '#d5d8e0');
  const t = s.target,
    P = pp(),
    d = t && hyp(t.x - P.x, t.y - P.y);
  otext(
    `Récompense : ${TUTO_REWARD} €${d ? ` · ${Math.round(d / UNITS_PER_METER)} m` : ''}`,
    m + 12,
    m + 72,
    '12px system-ui',
    '#8ee38f',
  );
}

export { drawTuto };
