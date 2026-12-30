// Minimap (centrée sur le joueur) et éléments partagés avec la grande carte :
// plan précalculé, icônes des lieux, tracé du GPS, flèche du joueur.
import { W, ctx } from '../core/canvas.js';
import { M, S, player, pp } from '../core/state.js';
import { PI, TAU, angDiff, clamp, fmt, hyp } from '../core/utils.js';
import { ROUTE_COLOR, distText, gps, gpsHint } from '../game/gps.js';
import { FOUNTAIN, blocks } from '../world/city.js';
import { ACCESSES, ACCESS_W, BARGES, STRIPS } from '../world/quais.js';
import { GUINGUETTES } from '../world/berges.js';
import { HALF_ROAD, NB, NR, ORIGIN, RC, RING, WORLD } from '../world/layout.js';
import { ARC, ETOILE_C, ISLAND, RO } from '../world/etoile.js';
import { PEDESTRIAN, pedestrianRect } from '../world/roads.js';
import { AXIS, CORNER_R, PORTES, ROAD, WALL1 } from '../world/periph.js';
import { BRIDGES, RIVER, SEINE_ROW } from '../world/seine.js';
import { POLICE_DOOR, RADARS, ROUNDS, SHOPS, SHOPSTYLE } from '../world/places.js';
import { drawRamps, rrPath } from '../render/draw2d.js';
import { isThirdPerson, viewYaw } from '../game/view.js';
import { PROPS, STATIONS } from '../world/props.js';
import { LINES } from '../world/metro.js';
import { dateText } from '../systems/daynight.js';
import { remotes } from '../net/client.js';
import { venueAt } from '../world/interiors.js';
import { CHAIRS, wx, wy } from '../world/notredame.js';
import { PLANS, homeSolidsOf, locate } from '../world/homes.js';
import { HOME_SITES } from '../world/homeSites.js';
import { HOMES } from '../systems/poi.js';
import { missionMarkers } from '../missions/progress.js';
import { missionTarget, storyOf } from './story.js';

const COP_SIGHT = 840; // portée de copSees() (peds.js) : hors de vue, les étoiles finissent par retomber

/* ---------- plan de la ville, dessiné une fois en haute définition ---------- */
const MAP_PX = 2048;
const MAPC = document.createElement('canvas');
MAPC.width = MAPC.height = MAP_PX;
{
  const m = MAPC.getContext('2d'),
    s = MAP_PX / WORLD;
  m.scale(s, s);
  m.fillStyle = '#3b3e45'; // chaussée
  m.fillRect(0, 0, WORLD, WORLD);
  const ground = {
    haus: '#c4b796',
    parc: '#5f9e48',
    jardin: '#5f9e48',
    seine: '#4a82b0',
    periph: '#6f8f4f',
    trocadero: '#d8d0c0',
    notredame: '#d8d0c0',
    louvre: '#d8d0c0',
    pavillons: '#8fbf6e',
    entrepot: '#6b6c70',
    mall: '#55565b',
    place: '#d8d0c0',
    cite: '#a8a59b',
    hopital: '#eef1f3',
    police: '#5a6f96',
    garage: '#b04848',
    bois: '#3f7a35',
    usine: '#5f6268',
  };
  for (const row of blocks)
    for (const b of row) {
      const I = b.in;
      m.fillStyle = '#8f8b83'; // trottoir
      m.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      m.fillStyle = ground[b.type];
      m.fillRect(I.x0, I.y0, I.x1 - I.x0, I.y1 - I.y0);
      if (b.type === 'haus') {
        m.fillStyle = '#d6cbb0'; // cour intérieure
        m.fillRect(I.x0 + 110, I.y0 + 110, I.x1 - I.x0 - 220, I.y1 - I.y0 - 220);
      } else if (b.type === 'usine') {
        m.fillStyle = '#868c94'; // hangars
        for (const s of b.sheds) m.fillRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
      } else if (b.type === 'parc') {
        const [cx, cy] = b.eif;
        m.fillStyle = '#cdbf96';
        m.fillRect(cx - 18, I.y0, 36, I.y1 - I.y0);
        m.fillRect(I.x0, cy - 18, I.x1 - I.x0, 36);
        m.fillStyle = '#6b4f36';
        m.fillRect(cx - 50, cy - 50, 100, 100);
      } else if (b.type === 'jardin') {
        const [cx, cy] = b.fountain;
        m.fillStyle = '#cdbf96';
        m.fillRect(cx - 18, I.y0, 36, I.y1 - I.y0);
        m.fillRect(I.x0, cy - 18, I.x1 - I.x0, 36);
        m.fillStyle = '#4a90c2';
        m.fillRect(cx - FOUNTAIN, cy - FOUNTAIN, 2 * FOUNTAIN, 2 * FOUNTAIN);
      } else if (b.type === 'pavillons') {
        m.fillStyle = '#b0503a';
        for (const { r } of b.houses) m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      } else if (b.type === 'entrepot') {
        m.fillStyle = '#9aa1a8';
        for (const r of b.hangars) m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      } else if (b.type === 'mall') {
        m.fillStyle = '#d9d4c8';
        const r = b.mall;
        m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      } else if (b.type === 'notredame') {
        const N = b.nd;
        m.fillStyle = '#e8e0cc';
        for (const r of [...N.towers, N.front, N.nave, ...N.aisles, N.transept, N.apse])
          m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      } else if (b.type === 'louvre') {
        const L = b.louvre;
        m.fillStyle = '#e8e0cc';
        for (const r of [...L.wings, ...L.pavilions]) m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        m.fillStyle = '#4a90c2';
        for (const t of L.pools) {
          m.beginPath();
          for (const p of t) m.lineTo(...p);
          m.fill();
        }
        m.fillStyle = '#8fb4c4'; // pyramides de verre
        for (const p of [L.pyramid, ...L.smalls])
          m.fillRect(p.x - p.half, p.y - p.half, 2 * p.half, 2 * p.half);
      } else if (b.type === 'trocadero') {
        const [bx0, by0, bx1, by1] = b.troca.basin;
        m.fillStyle = '#e8e0cc';
        for (const r of b.troca.wings) m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
        m.fillStyle = '#4a90c2';
        m.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
      } else if (b.type === 'place') {
        const [cx, cy] = b.statue;
        m.fillStyle = '#bfb6a3';
        m.beginPath();
        m.arc(cx, cy, 64, 0, TAU);
        m.fill();
      } else if (b.type === 'hopital') {
        const cx = (I.x0 + I.x1) / 2,
          cy = (I.y0 + I.y1) / 2;
        m.fillStyle = '#d63031';
        m.fillRect(cx - 70, cy - 22, 140, 44);
        m.fillRect(cx - 22, cy - 70, 44, 140);
      } else if (b.type === 'cite') {
        const L = b.cite;
        m.fillStyle = '#7fa65a';
        for (const g of L.grass || []) m.fillRect(g[0], g[1], g[2] - g[0], g[3] - g[1]);
        for (const r of [L.stade, L.basket].filter(Boolean)) {
          m.fillStyle = r === L.stade ? '#3f8f4a' : '#c0653a';
          m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
        }
        m.fillStyle = '#77726a'; // barres et tours
        for (const r of L.bars) m.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
        if (L.shop) m.fillRect(L.shop[0], L.shop[1], L.shop[2] - L.shop[0], L.shop[3] - L.shop[1]);
      }
    }
  // axe des rues en pointillés
  m.strokeStyle = 'rgba(255,255,255,.35)';
  m.lineWidth = 4;
  m.setLineDash([22, 22]);
  m.beginPath();
  for (let k = 0; k < NR; k++) {
    m.moveTo(RC(0), RC(k));
    m.lineTo(RC(NB), RC(k));
    m.moveTo(RC(k), RC(0));
    m.lineTo(RC(k), RC(NB));
  }
  m.stroke();
  m.setLineDash([]);
  // la Seine par-dessus le quadrillage, puis les ponts
  m.fillStyle = '#8f8b83';
  m.fillRect(0, RC(SEINE_ROW) + HALF_ROAD, WORLD, RC(SEINE_ROW + 1) - RC(SEINE_ROW) - 2 * HALF_ROAD);
  m.fillStyle = '#4a82b0';
  m.fillRect(0, RIVER.y0, WORLD, RIVER.y1 - RIVER.y0);
  // quais bas, péniches amarrées, et de quoi repérer les descentes
  m.fillStyle = '#cfc3a4';
  for (const s of STRIPS) m.fillRect(ORIGIN, s.y0, WORLD - 2 * ORIGIN, s.y1 - s.y0);
  m.fillStyle = '#8a5a2b';
  for (const b of BARGES) m.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  for (const r of ACCESSES) {
    const y = r.bank === 'N' ? RIVER.y0 : RIVER.y1 - ACCESS_W;
    m.fillStyle = '#fff7df';
    m.fillRect(r.x0, y, r.x1 - r.x0, ACCESS_W);
    m.fillStyle = '#7d7361';
    for (let x = r.x0 + 6; x < r.x1; x += 22) m.fillRect(x, y, 9, ACCESS_W);
  }
  for (const br of BRIDGES) {
    m.fillStyle = '#8f8b83';
    m.fillRect(br.x - br.half, RIVER.y0 - 2, 2 * br.half, RIVER.y1 - RIVER.y0 + 4);
    m.fillStyle = br.cars ? '#3b3e45' : '#cdbf96';
    m.fillRect(
      br.x - HALF_ROAD,
      RIVER.y0 - (br.cars ? 40 : 0),
      2 * HALF_ROAD,
      RIVER.y1 - RIVER.y0 + (br.cars ? 80 : 0),
    );
  }
  // rues piétonnes
  m.fillStyle = '#cdbf96';
  for (const e of PEDESTRIAN) {
    const r = pedestrianRect(e);
    m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  }
  // place de l'Étoile : anneau et terre-plein de l'Arc
  m.fillStyle = '#3b3e45';
  m.beginPath();
  m.arc(ETOILE_C.x, ETOILE_C.y, RO, 0, TAU);
  m.fill();
  m.fillStyle = '#cdbf96';
  m.beginPath();
  m.arc(ETOILE_C.x, ETOILE_C.y, ISLAND, 0, TAU);
  m.fill();
  m.fillStyle = '#e8e0cc';
  m.fillRect(ETOILE_C.x - ARC.hx, ETOILE_C.y - ARC.hz, 2 * ARC.hx, 2 * ARC.hz);
  // les rues qui butaient sur le périph s'arrêtent au boulevard
  m.fillStyle = '#6f8f4f';
  for (const row of blocks)
    for (const b of row) for (const r of b.talus || []) m.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  // le périph : un anneau d'asphalte, glissières claires
  for (const [w, c] of [
    [WALL1, '#8f8b83'],
    [ROAD, '#3b3e45'],
  ]) {
    m.strokeStyle = c;
    m.lineWidth = 2 * w;
    m.beginPath();
    m.roundRect(AXIS.x0, AXIS.y0, AXIS.x1 - AXIS.x0, AXIS.y1 - AXIS.y0, CORNER_R);
    m.stroke();
  }
  drawRamps(m);
  // les portes : l'avenue passe sur un pont, des bretelles montent et descendent du périph
  for (const p of PORTES) {
    const { x, y } = porteXY(p),
      vertical = p.side === 'N' || p.side === 'S',
      w = 2 * HALF_ROAD,
      h = 2 * (WALL1 + 30);
    m.fillStyle = '#3b3e45';
    if (vertical) m.fillRect(x - w / 2, y - h / 2, w, h);
    else m.fillRect(x - h / 2, y - w / 2, h, w);
    m.fillStyle = '#ffd23f';
    m.beginPath();
    m.arc(x, y, 34, 0, TAU);
    m.fill();
  }
  m.fillStyle = '#5f9e48';
  for (const [i, j] of ROUNDS) {
    m.beginPath();
    m.arc(RC(i), RC(j), 22, 0, TAU);
    m.fill();
  }
}

/* ---------- éléments partagés ---------- */
/** Carrefour d'une porte du périph : l'avenue croise l'axe de l'anneau. */
function porteXY(p) {
  const axis = { N: AXIS.y0, S: AXIS.y1, W: AXIS.x0, E: AXIS.x1 }[p.side];
  return p.side === 'N' || p.side === 'S' ? { x: RC(p.k), y: axis } : { x: axis, y: RC(p.k) };
}
/** Lieux affichés sur les cartes. `edge` : reste visible au bord de la minimap quand il est hors champ. */
const SHOP_LABEL = {
  boulangerie: 'Boulangerie',
  tabac: 'Tabac-presse',
  armurerie: 'Armurerie',
  garage: 'Garage',
  grec: 'Grec',
  hopital: 'Hôpital',
  concession: 'Concession',
  casino: 'Casino',
  bonneteau: 'Bonneteau',
  cafe: 'Café',
  guinguette: 'Guinguette',
  pharmacie: 'Pharmacie',
  autoecole: 'Auto-école',
  fripes: 'Fripes',
  immo: 'Immobilier',
  musee: 'Musée',
  interim: 'Agence de boulots',
  fromagerie: 'Fromagerie',
  prefecture: 'Préfecture',
  caviste: 'Caviste',
  velib: "Vélib'",
  banque: 'Banque et Bourse',
  impots: 'Impôts',
  offshore: 'Conseil « fiscal »',
  services: 'France Services (guide)',
};
const PLACES = [...SHOPS, ...GUINGUETTES];
/** Catégories filtrables : [id, icône, couleur, libellé]. Les missions restent affichées quel que soit le filtre. */
const CATEGORIES = [
  ['mission', '❗', '#ffd23f', 'Missions'],
  ...Object.keys(SHOPSTYLE)
    .filter((k) => PLACES.some((s) => s.kind === k))
    .map((k) => [k, SHOPSTYLE[k].ic, SHOPSTYLE[k].c, SHOP_LABEL[k] || k]),
  ['metro', '🚇', '#1f4a33', 'Métro'],
  ['radar', '📸', '#3a3d44', 'Radar'],
  ['police', '🚔', '#22305a', 'Commissariat'],
  ['manif', '✊', '#ef4135', 'Manif'],
  ['home', '🏠', '#8a5a2b', 'Chez toi'],
  ['invest', '📈', '#0b5d3b', 'Tes biens loués'],
];
/** Catégories cochées sur la grande carte ; vide = tout afficher. */
const mapFilter = new Set();

const STATION_AT = Object.fromEntries(STATIONS.map((s) => [s.station, s]));
/** Lignes de métro, en coordonnées du monde (le contexte est déjà à l'échelle de la carte). */
function drawMetroLines(w) {
  ctx.save();
  ctx.lineWidth = w;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const l of LINES) {
    ctx.strokeStyle = l.c;
    ctx.beginPath();
    l.stops.forEach((n, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, STATION_AT[n].dx, STATION_AT[n].dy));
    ctx.stroke();
  }
  ctx.restore();
}

const TYPE = Object.fromEntries(CATEGORIES.map(([id, , , label]) => [id, label]));

/** Tous les lieux à montrer, sans le filtre de la légende. `type` : libellé de la catégorie (pour la recherche). */
function allPois() {
  const list = PLACES.map((s) => ({
    cat: s.kind,
    x: s.dx,
    y: s.dy,
    icon: SHOPSTYLE[s.kind].ic,
    bg: SHOPSTYLE[s.kind].c,
    label: s.name,
  }));
  for (const r of RADARS)
    list.push({
      cat: 'radar',
      x: r.x,
      y: r.y,
      icon: '📸',
      bg: '#3a3d44',
      label: `Radar ${r.lim}`,
      small: true,
    });
  for (const m of PROPS)
    if (m.type === 'metro')
      list.push({ cat: 'metro', x: m.x, y: m.y, icon: '🚇', bg: '#1f4a33', label: `Métro ${m.name}` });
  list.push({
    cat: 'police',
    x: POLICE_DOOR.x,
    y: POLICE_DOOR.y,
    icon: '🚔',
    bg: '#22305a',
    label: 'Commissariat central',
  });
  list.push({ cat: 'manif', x: M.x, y: RC(RING + 2), icon: '✊', bg: '#ef4135', label: 'La manif' });
  // pendant une mission, sa destination est la seule mission affichée (elle remplace le boulot en cours)
  const goal = player.mission && missionTarget();
  if (goal) {
    const s = storyOf(player.mission.story);
    list.push({
      x: goal.x,
      y: goal.y,
      icon: s?.emoji ?? '📍',
      bg: s?.color ?? '#7a3fd1',
      label: goal.label || player.mission.title,
      edge: true,
      mission: 'live',
    });
  }
  if (S.job && !goal)
    list.push({
      x: S.job.x,
      y: S.job.y,
      icon: S.job.icon,
      bg: '#1f9e4f',
      label: S.job.label,
      edge: true,
      big: true,
    });
  for (const c of S.cars)
    if (c.owner === player && c !== player.car)
      list.push({ x: c.x, y: c.y, icon: '🔑', bg: '#c9a227', label: c.m.name, small: true });
  if (S.job?.next)
    list.push({
      x: S.job.next.x,
      y: S.job.next.y,
      icon: '🏁',
      bg: '#666',
      label: 'Checkpoint suivant',
      edge: true,
    });
  if (gps.waypoint)
    list.push({
      x: gps.waypoint.x,
      y: gps.waypoint.y,
      icon: '📍',
      bg: '#7a3fd1',
      label: gps.waypoint.label || 'Repère',
      waypoint: true,
      edge: true,
      big: true,
    });
  // ses appartements habitables, à la porte cochère
  for (const k of player.homes)
    if (HOME_SITES[k])
      list.push({
        cat: 'home',
        x: HOME_SITES[k].door.x,
        y: HOME_SITES[k].door.y,
        icon: '🏠',
        bg: '#8a5a2b',
        label: `Chez toi : ${PLANS[k].label}`,
      });
    else if (HOMES[k]?.at) {
      // bien loué : au milieu de son quartier, on n'y entre pas
      const b = blocks[RING + HOMES[k].at[1]][RING + HOMES[k].at[0]];
      list.push({
        cat: 'invest',
        x: (b.x0 + b.x1) / 2,
        y: (b.y0 + b.y1) / 2,
        icon: HOMES[k].ic,
        bg: '#0b5d3b',
        label: `${HOMES[k].l} : à toi, loué ${fmt(HOMES[k].rent)} €/min`,
      });
    }
  for (const p of list) if (p.cat) p.type = TYPE[p.cat];
  // le personnage de chaque mission disponible ou bientôt ; la recherche trouve aussi le titre
  for (const m of missionMarkers(player))
    list.push({
      cat: 'mission',
      x: m.x,
      y: m.y,
      icon: m.emoji,
      bg: m.locked ? '#5f646e' : m.color,
      label: m.name,
      type: `${TYPE.mission} ${m.title}`,
      edge: true,
      mission: m,
    });
  return list;
}

/** Lieux affichés : tous, ou seulement les catégories cochées dans la légende (et toujours les missions). */
function pois() {
  const list = allPois();
  if (!mapFilter.size) return list;
  // filtre : seulement les catégories choisies, accrochées au bord de la minimap pour montrer la direction
  return list
    .filter((p) => !p.cat || p.cat === 'mission' || mapFilter.has(p.cat))
    .map((p) => (p.cat ? { ...p, edge: true } : p));
}

/**
 * Marqueur « ! » au-dessus d'une mission dont l'icône fait `r` de rayon : jaune, gris si elle est indisponible.
 * `live` (mission en cours) : un halo qui pulse autour de l'icône. À dessiner avant l'icône pour le halo.
 */
function questHalo(x, y, r) {
  const t = (performance.now() % 1200) / 1200;
  ctx.fillStyle = `rgba(255,210,63,${(0.65 - 0.45 * t).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(x, y, r + 3 + 5 * t, 0, TAU);
  ctx.fill();
}
function questMark(x, y, r, locked = false) {
  const s = r * 0.8,
    cy = y - r - s * 1.3;
  ctx.fillStyle = locked ? '#9298a1' : '#ffd23f';
  ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, cy, s, PI * 0.75, PI * 2.25);
  ctx.lineTo(x, cy + s * 1.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.font = `900 ${Math.round(s * 1.6)}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', x, cy + 0.5);
}

/** Petite pastille de texte sur la minimap. */
function pill(x, y, s, align = 'left') {
  ctx.font = '600 11px system-ui';
  const w = ctx.measureText(s).width + 10;
  ctx.fillStyle = 'rgba(0,0,0,.62)';
  rrPath(align === 'left' ? x : x - w, y, w, 17, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, (align === 'left' ? x : x - w) + 5, y + 9);
}

function icon(x, y, emoji, bg, r = 9) {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = `${Math.round(r * 1.15)}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, x, y + 0.5);
}

function playerArrow(x, y, a, size = 7, fill = '#fff') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, -size * 0.65);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.7, size * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Halo jaune qui pulse sous ta flèche : on se retrouve d'un coup d'oeil. */
function selfHalo(x, y, r) {
  const t = (performance.now() % 1400) / 1400;
  ctx.fillStyle = 'rgba(255,210,63,.4)';
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,210,63,${(1 - t).toFixed(2)})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r * (1 + t), 0, TAU);
  ctx.stroke();
}

/**
 * Étiquette d'un joueur : son nom à sa couleur, puis un détail en blanc. `align` comme textAlign.
 * `taken` : étiquettes déjà posées ; celle-ci se décale (vers le bas, ou le haut si `up`) pour ne pas les couvrir.
 */
function nameTag(x, y, name, color, { detail = '', align = 'center', fs = 11, taken = [], up = false } = {}) {
  ctx.font = `700 ${fs}px system-ui`;
  const wn = ctx.measureText(name).width;
  ctx.font = `600 ${fs}px system-ui`;
  const wd = detail ? ctx.measureText(' ' + detail).width : 0,
    w = wn + wd + 10,
    h = fs + 7,
    x0 = clamp(align === 'left' ? x : align === 'right' ? x - w : x - w / 2, 4, W - w - 4);
  const hits = (t) => x0 < t.x + t.w && t.x < x0 + w && y - h / 2 < t.y + t.h && t.y < y + h / 2;
  while (taken.some(hits)) y += up ? -(h + 2) : h + 2;
  taken.push({ x: x0, y: y - h / 2, w, h });
  ctx.fillStyle = 'rgba(0,0,0,.72)';
  rrPath(x0, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fs}px system-ui`;
  ctx.fillStyle = color;
  ctx.fillText(name, x0 + 5, y + 0.5);
  if (detail) {
    ctx.font = `600 ${fs}px system-ui`;
    ctx.fillStyle = '#fff';
    ctx.fillText(' ' + detail, x0 + 5 + wn, y + 0.5);
  }
}

/** Trace l'itinéraire dans le repère courant (coordonnées du monde). `px` = épaisseur en unités du monde. */
function drawRoute(px) {
  if (!gps.route) return;
  const P = pp(),
    pts = [P, ...gps.route.road, gps.route.to];
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [w, c] of [
    [px * 1.6, 'rgba(0,0,0,.55)'],
    [px, ROUTE_COLOR[gps.route.kind]],
  ]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

/** Cercles de vision des forces de l'ordre qui te poursuivent (seulement quand tu es recherché). */
function drawCopSight() {
  if (S.wanted <= 0) return;
  ctx.fillStyle = 'rgba(61,123,255,.13)';
  ctx.beginPath();
  for (const c of S.cars)
    if (c.cop && !c.wreck) {
      ctx.moveTo(c.x + COP_SIGHT, c.y);
      ctx.arc(c.x, c.y, COP_SIGHT, 0, TAU);
    }
  for (const p of S.peds)
    if (
      (p.type === 'cop' ||
        p.type === 'raid' ||
        p.type === 'mil' ||
        (p.type === 'crs' && p.state === 'chase')) &&
      p.state !== 'dead'
    ) {
      ctx.moveTo(p.x + COP_SIGHT, p.y);
      ctx.arc(p.x, p.y, COP_SIGHT, 0, TAU);
    }
  ctx.fill('nonzero');
}

/** Flèches des autres joueurs en ligne, à leur couleur, avec leur nom si `named` (sauf `quiet`, déjà affiché). */
function remoteArrows(toScreen, size, named = false, quiet = null) {
  const taken = [];
  for (const r of remotes.values()) {
    if (!r.view) continue;
    const [x, y] = toScreen(r.view.x, r.view.y);
    playerArrow(x, y, r.view.a, size, r.color);
    if (named && r !== quiet) nameTag(x + size + 5, y, r.name, r.color, { align: 'left', fs: 12, taken });
  }
}

/**
 * Autres joueurs sur la minimap : à leur place s'ils sont dans le cadre, sinon une flèche accrochée au bord
 * qui pointe vers eux, avec leur nom et la distance.
 */
function minimapPlayers(toScreen, box, P) {
  const { x, y, size, cx, cy, inner, rot } = box,
    taken = [];
  for (const r of remotes.values()) {
    if (!r.view) continue;
    const [sx, sy] = toScreen(r.view.x, r.view.y),
      dx = sx - cx,
      dy = sy - cy,
      m = Math.max(Math.abs(dx), Math.abs(dy));
    if (m <= inner) {
      playerArrow(sx, sy, r.view.a + rot, 6, r.color);
      continue;
    }
    const ex = cx + (dx * inner) / m,
      ey = cy + (dy * inner) / m;
    playerArrow(ex, ey, Math.atan2(dy, dx), 7, r.color);
    // l'étiquette se tourne vers l'intérieur de la minimap
    const tx = clamp(ex - (dx / m) * 20, x + 4, x + size - 4),
      ty = clamp(ey - (dy / m) * 20, y + 10, y + size - 10),
      align = dx / m > 0.5 ? 'right' : dx / m < -0.5 ? 'left' : 'center';
    const detail = distText(hyp(r.view.x - P.x, r.view.y - P.y));
    nameTag(tx, ty, r.name, r.color, { detail, align, fs: 10, taken, up: dy > 0 });
  }
}

function copDots(toScreen, r) {
  const blink = Math.floor(S.time / 8) % 2;
  ctx.fillStyle = blink ? '#3d7bff' : '#ff3b3b';
  for (const c of S.cars)
    if (c.cop && !c.wreck) {
      const [x, y] = toScreen(c.x, c.y);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
}

/* ---------- plan des monuments ---------- */
// L'intérieur est hors de la carte : sur la minimap, on dessine son plan à la place de la campagne.
const venuePlans = {};
function drawVenuePlan({ id, bounds: B, solids }) {
  const w = B.x1 - B.x0,
    h = B.y1 - B.y0;
  let plan = venuePlans[id];
  if (!plan) {
    const sc = 0.5;
    plan = venuePlans[id] = document.createElement('canvas');
    plan.width = w * sc;
    plan.height = h * sc;
    const g = plan.getContext('2d');
    g.scale(sc, sc);
    g.translate(-B.x0, -B.y0);
    g.fillStyle = '#cbbfa8';
    g.fillRect(B.x0, B.y0, w, h);
    g.fillStyle = '#7a6d5c';
    if (id === 'notredame') for (const c of CHAIRS) g.fillRect(wx(c.u) - 3, wy(c.v) - 3, 6, 6);
    g.fillStyle = '#3b342c';
    for (const r of solids) g.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  }
  ctx.drawImage(plan, B.x0, B.y0, w, h);
}

/** Chez soi : le sol de l'appartement (ou du parking), ses murs et ses meubles. */
function drawHomePlan(P) {
  const L = locate(P.x, P.y);
  if (!L) return;
  const p = PLANS[L.kind],
    [w, h, top] =
      L.part === 'garage' ? [p.garage.w, p.garage.h, 0] : [p.w, p.h, p.balcony ? p.balcony.v0 : 0];
  ctx.fillStyle = L.part === 'garage' ? '#8d8f92' : '#c9a57a';
  ctx.fillRect(L.ox, L.oy + top, w, h - top);
  ctx.fillStyle = '#3b342c';
  for (const r of homeSolidsOf(L)) ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
}

/* ---------- minimap ---------- */
// La minimap suit la caméra : nord en haut en vue du dessus, cap de la voiture en haut en caméra poursuite.
const view = { rot: 0, r: 420 };

function drawMinimap(x, y, size) {
  const P = pp(),
    car = player.car;
  const targetRot = isThirdPerson() ? -(viewYaw() + PI / 2) : 0;
  view.rot += angDiff(view.rot, targetRot) * 0.12;
  const targetR = car ? 480 + clamp(Math.abs(car.fwd) / 7, 0, 1) * 420 : 380; // dézoom avec la vitesse
  view.r += (targetR - view.r) * 0.05;
  const k = size / 2 / view.r,
    cx = x + size / 2,
    cy = y + size / 2,
    cos = Math.cos(view.rot),
    sin = Math.sin(view.rot);
  const toScreen = (wx, wy) => {
    const dx = (wx - P.x) * k,
      dy = (wy - P.y) * k;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  };

  ctx.fillStyle = 'rgba(0,0,0,.55)';
  rrPath(x - 4, y - 4, size + 8, size + 8, 12);
  ctx.fill();
  ctx.save();
  rrPath(x, y, size, size, 9);
  ctx.clip();
  ctx.fillStyle = '#56664a'; // campagne autour de la ville
  ctx.fillRect(x, y, size, size);
  ctx.translate(cx, cy);
  ctx.rotate(view.rot);
  ctx.scale(k, k);
  ctx.translate(-P.x, -P.y);
  ctx.drawImage(MAPC, 0, 0, WORLD, WORLD);
  const venue = venueAt(P.x, P.y);
  if (venue) drawVenuePlan(venue);
  drawHomePlan(P);
  drawCopSight();
  if (mapFilter.has('metro')) drawMetroLines(5 / k);
  drawRoute(7 / k);
  ctx.restore();

  // icônes (toujours droites, quelle que soit la rotation)
  const inner = size / 2 - 11;
  const place = (p) => {
    let [sx, sy] = toScreen(p.x, p.y);
    const dx = sx - cx,
      dy = sy - cy,
      out = Math.max(Math.abs(dx), Math.abs(dy)) > inner;
    if (out && !p.edge) return null;
    if (out) {
      const t = inner / Math.max(Math.abs(dx), Math.abs(dy));
      sx = cx + dx * t;
      sy = cy + dy * t;
    }
    return [sx, sy, p.big ? 9 : p.small ? 6 : 7.5];
  };
  const list = pois();
  for (const p of list) {
    const at = !p.mission && place(p);
    if (at) icon(at[0], at[1], p.icon, p.bg, at[2]);
  }
  ctx.save();
  rrPath(x, y, size, size, 9);
  ctx.clip();
  copDots(toScreen, 3);
  ctx.restore();
  minimapPlayers(toScreen, { x, y, size, cx, cy, inner, rot: view.rot }, P);

  // nord, quand la carte tourne
  if (Math.abs(angDiff(view.rot, 0)) > 0.05) {
    const nx = cx + Math.sin(view.rot) * inner,
      ny = cy - Math.cos(view.rot) * inner;
    ctx.fillStyle = 'rgba(0,0,0,.7)';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }

  pill(x + 5, y + 5, (S.clock >= 7 && S.clock < 20 ? '☀️ ' : '🌙 ') + dateText(S.day, S.clock));
  if (S.event) pill(x + 5, y + 25, `${S.event.icon} ${S.event.name}`);
  if (mapFilter.size)
    pill(
      x + size - 5,
      y + size - 22,
      '🔎 ' +
        CATEGORIES.filter(([c]) => mapFilter.has(c))
          .map(([, ic]) => ic)
          .join(' '),
      'right',
    );

  // prochaine consigne du GPS
  if (gps.turn && gps.route) {
    const txt = gpsHint();
    ctx.font = 'bold 13px system-ui';
    const w = ctx.measureText(txt).width + 16;
    ctx.fillStyle = ROUTE_COLOR[gps.route.kind];
    rrPath(x + 6, y + 6, w, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x + 14, y + 17.5);
  }
  // les missions par-dessus les pastilles ; accrochées en haut, elles gardent leur « ! » dans le cadre
  for (const p of list) {
    const at = p.mission && place(p);
    if (!at) continue;
    const [sx, , r] = at,
      sy = Math.max(at[1], y + 3 * r);
    if (p.mission === 'live') questHalo(sx, sy, r);
    icon(sx, sy, p.icon, p.bg, r);
    questMark(sx, sy, r, !!p.mission.locked);
  }
  selfHalo(cx, cy, 11);
  playerArrow(cx, cy, (car ? car.a : player.a) + view.rot, 9);
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = 1.5;
  rrPath(x, y, size, size, 9);
  ctx.stroke();
}

export {
  CATEGORIES,
  allPois,
  MAPC,
  copDots,
  drawCopSight,
  drawMetroLines,
  drawMinimap,
  drawRoute,
  icon,
  mapFilter,
  nameTag,
  playerArrow,
  pois,
  porteXY,
  questHalo,
  questMark,
  remoteArrows,
  selfHalo,
};
