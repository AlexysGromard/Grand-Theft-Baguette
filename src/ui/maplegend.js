// Légende de la grande carte, rangée par familles (manger, voitures, argent...). Un clic sur une famille
// n'affiche qu'elle (sur les deux cartes) et la déplie ; un clic sur une de ses catégories n'affiche que
// celle-ci. La distance au bout de chaque ligne mène au lieu le plus proche.
import { ctx } from '../core/canvas.js';
import { keyName, pad } from '../core/pad.js';
import { mouse, pp } from '../core/state.js';
import { TAU } from '../core/utils.js';
import { distText, goToPlace } from '../game/gps.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { CATEGORIES, allPois, icon, mapFilter } from './minimap.js';
import { nearestPlace } from './placeSearch.js';
import { streetPos } from '../systems/homes.js';

/** Famille de chaque catégorie ; une catégorie absente (boutique ajoutée plus tard) va dans shop. */
const FAMILY_OF = {
  mission: 'missions',
  boulangerie: 'food',
  grec: 'food',
  cafe: 'food',
  guinguette: 'food',
  fromagerie: 'food',
  caviste: 'food',
  armurerie: 'arms',
  police: 'arms',
  radar: 'arms',
  manif: 'arms',
  garage: 'cars',
  concession: 'cars',
  autoecole: 'cars',
  banque: 'money',
  impots: 'money',
  offshore: 'money',
  casino: 'money',
  bonneteau: 'money',
  prefecture: 'money',
  services: 'money',
  interim: 'money',
  immo: 'money',
  home: 'money',
  invest: 'money',
  metro: 'transport',
  velib: 'transport',
};
/** Familles de la légende ; `cats` : leurs catégories, dans l'ordre de CATEGORIES. */
const FAMILIES = [
  ['missions', '❗', '#ffd23f', 'Missions'],
  ['food', '🍽️', '#b5651d', 'Manger et boire'],
  ['arms', '🔫', '#22305a', 'Armes et police'],
  ['cars', '🚗', '#c9a227', 'Voitures'],
  ['money', '💶', '#0b5d3b', 'Argent et papiers'],
  ['shop', '🛍️', '#8e44ad', 'Shopping et santé'],
  ['transport', '🚇', '#1f4a33', 'Transports'],
].map(([id, ic, c, label]) => ({
  id,
  ic,
  c,
  label,
  cats: CATEGORIES.filter(([cat]) => (FAMILY_OF[cat] || 'shop') === id),
}));

const W_LEGEND = 264;
// repères qu'on ne filtre pas, sous les familles
const FIXED = [
  ['👥', '#36c5f0', 'Autres joueurs'],
  ['🛣️', '#ffd23f', 'Porte du périph'],
  ['📍', '#7a3fd1', 'Ton repère'],
];

let open = null, // famille dépliée
  hits = [],
  box = null;

const ids = (fam) => fam.cats.map(([c]) => c);
const inside = (r) => r && mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h;
/** Zone cliquable sous la souris (ligne ou distance), d'après la dernière image dessinée. */
const legendHit = () => hits.find(inside);
/** Même ligne d'une image à l'autre (les zones sont recréées à chaque image). */
const same = (a, b) => a && !a.go && a.fam === b.fam && a.cat === b.cat && !!a.all === !!b.all;
const onLegend = () => inside(box);

/**
 * Lignes cliquables : les familles (celle ouverte avec ses catégories), puis de quoi tout réafficher. Cette
 * dernière vient en bas : en apparaissant, elle ne décale pas la ligne qu'on vient de cliquer.
 */
function rows() {
  const out = [];
  for (const fam of FAMILIES) {
    out.push({ fam });
    if (open === fam.id) for (const [cat, ic, bg, label] of fam.cats) out.push({ fam, cat, ic, bg, label });
  }
  if (mapFilter.size) out.push({ all: true });
  return out;
}

function legendSize(maxH) {
  const n = rows().length + FIXED.length + 1,
    rowH = Math.max(15, Math.min(22, Math.floor((maxH - 40) / n)));
  return { rowH, w: W_LEGEND, h: n * rowH + 44 };
}

/** Clic dans la légende ; faux si la souris n'est pas dessus. */
function legendClick() {
  const hit = legendHit();
  if (!hit) return onLegend();
  if (hit.go) {
    const P = streetPos(pp()),
      n = nearestPlace(allPois(), hit.go, P.x, P.y);
    if (n) goToPlace(n.p, ', le plus proche');
  } else if (hit.all) {
    open = null;
    mapFilter.clear();
  } else if (!hit.cat) {
    const wasOpen = open === hit.fam.id;
    open = wasOpen ? null : hit.fam.id;
    mapFilter.clear();
    if (!wasOpen) for (const c of ids(hit.fam)) mapFilter.add(c);
  } else {
    // une catégorie seule ; recliquer dessus revient à toute la famille
    const solo = mapFilter.size === 1 && mapFilter.has(hit.cat);
    mapFilter.clear();
    for (const c of solo ? ids(hit.fam) : [hit.cat]) mapFilter.add(c);
  }
  return true;
}

function drawLegend(lx, ly, maxH) {
  const { rowH, w, h } = legendSize(maxH),
    P = streetPos(pp()),
    all = allPois(),
    hot = legendHit(); // zones de l'image précédente : la souris n'a pas bougé depuis
  box = { x: lx, y: ly, w, h };
  hits = [];
  ctx.fillStyle = 'rgba(16,17,24,.88)';
  rrPath(lx, ly, w, h, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext('LÉGENDE', lx + 12, ly + 15, `15px ${AF}`, '#ffd23f');
  otext(
    `${pad.on ? keyName('', 'a') : 'clic'} : afficher · distance : y aller`,
    lx + 86,
    ly + 16,
    '600 11px system-ui',
    '#9aa',
  );

  let ry = ly + 36;
  const line = (r) => {
    const sub = !!r.cat,
      x0 = lx + (sub ? 18 : 0),
      on = sub ? mapFilter.size === 1 && mapFilter.has(r.cat) : r.fam && open === r.fam.id,
      dim = mapFilter.size && r.fam && !(sub ? mapFilter.has(r.cat) : open === r.fam.id),
      cats = r.fam && (sub ? [r.cat] : ids(r.fam)),
      near = cats && nearestPlace(all, cats, P.x, P.y),
      row = { x: lx, y: ry - rowH / 2, w, h: rowH, ...r };
    if (on || same(hot, r)) {
      ctx.fillStyle = on ? 'rgba(255,210,63,.22)' : 'rgba(255,255,255,.08)';
      rrPath(x0 + 6, ry - rowH / 2 + 1, w - (x0 - lx) - 12, rowH - 2, 6);
      ctx.fill();
    }
    if (near) {
      const go = { x: lx + w - 66, y: ry - rowH / 2, w: 60, h: rowH, go: cats },
        sel = hot?.go && hot.go.join() === cats.join();
      if (sel) {
        ctx.fillStyle = 'rgba(54,197,240,.3)';
        rrPath(go.x, go.y + 1, go.w, rowH - 2, 6);
        ctx.fill();
      }
      ctx.textAlign = 'right';
      otext(`${distText(near.d)} ›`, lx + w - 10, ry, '600 11.5px system-ui', sel ? '#fff' : '#8fd8f0');
      hits.push(go);
    }
    const ic = r.all ? '✖' : sub ? r.ic : r.fam.ic,
      bg = r.all ? '#555' : sub ? r.bg : r.fam.c,
      label = r.all ? 'Tout afficher' : sub ? r.label : `${r.fam.label} ${open === r.fam.id ? '▾' : '▸'}`;
    icon(x0 + 20, ry, ic, bg, sub ? 7 : 8.5);
    ctx.textAlign = 'left'; // icon() recentre le texte
    otext(
      label,
      x0 + 36,
      ry,
      `${on || !sub ? 700 : 600} ${sub ? 12 : 13}px system-ui`,
      dim ? '#888' : '#e8e8e8',
    );
    hits.push(row);
    ry += rowH;
  };
  for (const r of rows()) line(r);

  ry += 4;
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  ctx.fillRect(lx + 12, ry - rowH / 2 - 2, w - 24, 1);
  for (const [e, bg, label] of FIXED) {
    icon(lx + 20, ry, e, bg, 8);
    ctx.textAlign = 'left';
    otext(label, lx + 36, ry, '600 12px system-ui', '#bbb');
    ry += rowH;
  }
  ctx.fillStyle = 'rgba(61,123,255,.35)';
  ctx.beginPath();
  ctx.arc(lx + 20, ry, 8, 0, TAU);
  ctx.fill();
  otext('Vue des flics', lx + 36, ry, '600 12px system-ui', '#bbb');
}

export { drawLegend, legendClick, legendHit, legendSize, onLegend };
