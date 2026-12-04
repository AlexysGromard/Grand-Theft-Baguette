// Grande carte plein écran (touche G) : quartiers, légende, repère GPS posé au clic. Le jeu est en pause.
import { H, W, ctx } from '../core/canvas.js';
import { S, mouse, player, pp } from '../core/state.js';
import { TAU } from '../core/utils.js';
import { clearWaypoint, gps, setWaypoint } from '../game/gps.js';
import { toast } from '../game/objectives.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { blocks } from '../world/city.js';
import { CELL, SEG, UNITS_PER_METER, WORLD } from '../world/layout.js';
import { LANDMARKS } from '../world/etoile.js';
import {
  MAPC,
  ROUTE_COLOR,
  copDots,
  drawCopSight,
  drawRoute,
  icon,
  playerArrow,
  pois,
  porteXY,
} from './minimap.js';
import { PORTES } from '../world/periph.js';
import { closeWheel } from './wheel.js';

/** Coupe un nom long en deux lignes, à l'espace ou au tiret le plus proche du milieu. */
function splitName(n) {
  if (n.length < 12) return [n];
  let best = -1;
  for (let i = 0; i < n.length; i++)
    if (
      (n[i] === ' ' || n[i] === '-') &&
      (best < 0 || Math.abs(i - n.length / 2) < Math.abs(best - n.length / 2))
    )
      best = i;
  if (best < 0) return [n];
  return [n.slice(0, n[best] === '-' ? best + 1 : best), n.slice(best + 1)];
}

// un nom par quartier, au centre de ses blocs (la Cité des Tilleuls couvre 4 blocs)
const DISTRICTS = (() => {
  const m = new Map();
  for (const row of blocks)
    for (const b of row) {
      if (b.type === 'periph') continue; // l'anneau entoure tout : pas d'étiquette au milieu de Paris
      const e = m.get(b.name) || { x: 0, y: 0, n: 0 };
      e.x += (b.x0 + b.x1) / 2;
      e.y += (b.y0 + b.y1) / 2;
      e.n++;
      m.set(b.name, e);
    }
  return [...m].map(([name, e]) => ({ name, x: e.x / e.n, y: e.y / e.n })).concat(LANDMARKS);
})();

const LEGEND = [
  ['🥖', '#b5651d', 'Boulangerie'],
  ['🚬', '#c0392b', 'Tabac-presse'],
  ['🔫', '#2b2b2b', 'Armurerie'],
  ['🔧', '#f1c40f', 'Garage'],
  ['🥙', '#2a7a3b', 'Grec'],
  ['🏥', '#d63031', 'Hôpital'],
  ['🚔', '#22305a', 'Commissariat'],
  ['✊', '#ef4135', 'Manif'],
  ['📸', '#3a3d44', 'Radar'],
  ['🛣️', '#ffd23f', 'Porte du périph'],
  ['🚇', '#1f4a33', 'Métro (E : voyager)'],
  ['🏦', '#0b5d3b', 'Banque et Bourse'],
  ['🚲', '#3b7dd8', "Vélib'"],
  ['💼', '#e67e22', 'Agence de boulots'],
  ['📍', '#7a3fd1', 'Ton repère'],
];

function layout() {
  const size = Math.max(200, Math.min(H - 130, W - 40));
  return { size, x: (W - size) / 2, y: (H - size) / 2 + 18, k: size / WORLD };
}

function openMap() {
  if (!S.running || S.over || S.shop || S.paused) return;
  closeWheel();
  mouse.down = false;
  S.mapOpen = true;
}
function closeMap() {
  S.mapOpen = false;
}

/** Clic sur la grande carte : gauche = poser le repère (ou l'effacer si on clique dessus), droit = l'effacer. */
function mapClick(button) {
  const { x, y, k } = layout(),
    wx = (mouse.x - x) / k,
    wy = (mouse.y - y) / k;
  const onWaypoint = gps.waypoint && Math.hypot(gps.waypoint.x - wx, gps.waypoint.y - wy) * k < 14;
  if (button === 2 || onWaypoint) {
    if (gps.waypoint) {
      clearWaypoint();
      toast('📍 Repère effacé');
    }
    return;
  }
  if (button !== 0 || wx < 0 || wy < 0 || wx > WORLD || wy > WORLD) return;
  setWaypoint(wx, wy);
  toast('📍 Repère placé : suis le GPS');
}

function drawLegend(lx, ly, inside) {
  const rowH = 24,
    w = 178,
    h = LEGEND.length * rowH + 50;
  ctx.fillStyle = inside ? 'rgba(12,13,19,.82)' : 'rgba(22,24,33,.92)';
  rrPath(lx, ly, w, h, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext('LÉGENDE', lx + 12, ly + 16, `15px ${AF}`, '#ffd23f');
  LEGEND.forEach(([e, bg, label], i) => {
    const ry = ly + 38 + i * rowH;
    icon(lx + 22, ry, e, bg, 8.5);
    ctx.textAlign = 'left'; // icon() recentre le texte
    otext(label, lx + 40, ry, '600 13px system-ui', '#e8e8e8');
  });
  const ry = ly + 38 + LEGEND.length * rowH;
  ctx.fillStyle = 'rgba(61,123,255,.35)';
  ctx.beginPath();
  ctx.arc(lx + 22, ry, 8.5, 0, TAU);
  ctx.fill();
  ctx.textAlign = 'left';
  otext('Vue des flics', lx + 40, ry, '600 13px system-ui', '#e8e8e8');
}

function drawBigMap() {
  if (!S.mapOpen) return;
  const { x, y, size, k } = layout();
  ctx.fillStyle = 'rgba(8,9,14,.9)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  otext('PLAN DE PANAME', W / 2, y - 26, `30px ${AF}`, '#fff', '#000', 5);

  ctx.save();
  rrPath(x, y, size, size, 12);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.drawImage(MAPC, 0, 0, WORLD, WORLD);
  drawCopSight();
  drawRoute(5 / k);
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // les noms tiennent dans la largeur d'un pâté : coupés en deux lignes, puis réduits si besoin
  const bw = (SEG - CELL) * k * 0.94;
  for (const d of DISTRICTS) {
    const lines = splitName(d.name.toUpperCase());
    let fs = Math.max(10, Math.round(size * 0.021));
    ctx.font = `${fs}px ${AF}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest > bw) fs = Math.max(8, Math.floor((fs * bw) / widest));
    const top = y + d.y * k - (SEG - CELL) * k * 0.3 - ((lines.length - 1) * fs) / 2;
    lines.forEach((l, i) =>
      otext(l, x + d.x * k, top + i * fs, `${fs}px ${AF}`, 'rgba(255,255,255,.9)', 'rgba(0,0,0,.75)', 4),
    );
  }

  // le périph et ses portes, en petit sur l'anneau
  const ps = Math.max(8, Math.round(size * 0.011));
  for (const p of PORTES) {
    const q = porteXY(p);
    otext(
      p.name.toUpperCase(),
      x + q.x * k,
      y + q.y * k + (p.side === 'N' ? -ps : ps),
      `${ps}px ${AF}`,
      '#ffd23f',
      'rgba(0,0,0,.85)',
      3,
    );
  }

  const toScreen = (wx, wy) => [x + wx * k, y + wy * k];
  for (const p of pois()) icon(...toScreen(p.x, p.y), p.icon, p.bg, p.big ? 12 : p.small ? 7 : 10);
  copDots(toScreen, 4.5);
  const P = pp();
  playerArrow(x + P.x * k, y + P.y * k, player.car ? player.car.a : player.a, 11);

  // viseur sous la souris
  if (mouse.x > x && mouse.x < x + size && mouse.y > y && mouse.y < y + size) {
    ctx.strokeStyle = ROUTE_COLOR.waypoint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, 11, 0, TAU);
    ctx.moveTo(mouse.x - 17, mouse.y);
    ctx.lineTo(mouse.x - 6, mouse.y);
    ctx.moveTo(mouse.x + 6, mouse.y);
    ctx.lineTo(mouse.x + 17, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - 17);
    ctx.lineTo(mouse.x, mouse.y - 6);
    ctx.moveTo(mouse.x, mouse.y + 6);
    ctx.lineTo(mouse.x, mouse.y + 17);
    ctx.stroke();
  }

  const room = W - (x + size);
  if (room >= 200) drawLegend(x + size + 16, y, false);
  else drawLegend(x + 10, y + 10, true);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const info = gps.route
    ? `GPS : ${Math.round(gps.route.len / UNITS_PER_METER)} m jusqu'${gps.route.kind === 'job' ? 'à la livraison' : 'au repère'} · `
    : '';
  otext(
    `${info}Clic : placer un repère · clic droit : l'effacer · G ou Échap : fermer`,
    W / 2,
    y + size + 20,
    '600 14px system-ui',
    '#ddd',
    '#000',
    3,
  );
}

export { closeMap, drawBigMap, mapClick, openMap };
