// Grande carte plein écran (touche G) : quartiers, légende, repère GPS posé au clic. Le jeu est en pause.
import { H, W, ctx, cv } from '../core/canvas.js';
import { S, cam, mouse, player, pp, releaseInput } from '../core/state.js';
import { TAU, fmt, hyp } from '../core/utils.js';
import { act } from '../game/act.js';
import { ROUTE_COLOR, clearWaypoint, distText, followPlayer, gps, setWaypoint } from '../game/gps.js';
import { legsText, ticket } from '../game/metro.js';
import { toast } from '../game/objectives.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { blocks } from '../world/city.js';
import { CELL, SEG, WORLD } from '../world/layout.js';
import { LANDMARKS } from '../world/etoile.js';
import {
  CATEGORIES,
  MAPC,
  allPois,
  copDots,
  drawCopSight,
  drawMetroLines,
  drawRoute,
  icon,
  mapFilter,
  nameTag,
  playerArrow,
  pois,
  porteXY,
  remoteArrows,
  selfHalo,
} from './minimap.js';
import { remotes } from '../net/client.js';
import { searchResults, syncSearch } from './mapSearch.js';
import { nearestPlace } from './placeSearch.js';
import { STATIONS } from '../world/props.js';
import { LINES, metroRoute } from '../world/metro.js';
import { PORTES } from '../world/periph.js';
import { dateText } from '../systems/daynight.js';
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

// repères non filtrables, sous les catégories
const LEGEND_FIXED = [
  ['🛣️', '#ffd23f', 'Porte du périph'],
  ['📍', '#7a3fd1', 'Ton repère'],
];
let legendHits = [],
  legendBox = null;

function layout() {
  const size = Math.max(200, Math.min(H - 130, W - 40));
  return { size, x: (W - size) / 2, y: (H - size) / 2 + 18, k: size / WORLD };
}

function openMap() {
  if (!S.running || S.over || S.shop || S.paused) return;
  closeWheel();
  releaseInput();
  S.mapOpen = true;
}
function closeMap() {
  S.mapOpen = false;
  S.metroFrom = null;
  syncSearch(null);
  cv.style.cursor = '';
}

/** Joueur en ligne sous la souris (à moins de 16 px de sa flèche). */
function hoveredPlayer() {
  const { x, y, k } = layout();
  let best = null,
    bd = 16;
  for (const [id, r] of remotes) {
    if (!r.view) continue;
    const d = hyp(x + r.view.x * k - mouse.x, y + r.view.y * k - mouse.y);
    if (d < bd) [best, bd] = [{ id, r }, d];
  }
  return best;
}

const poiR = (p) => (p.big ? 12 : p.small ? 7 : 10);
/** Lieu affiché sous la souris, le plus proche de son centre. */
function hoveredPoi() {
  const { x, y, k } = layout();
  let best = null,
    bd = Infinity;
  for (const p of pois()) {
    const d = hyp(x + p.x * k - mouse.x, y + p.y * k - mouse.y);
    if (d < poiR(p) + 4 && d < bd) [best, bd] = [p, d];
  }
  return best;
}
const onLegend = () =>
  legendBox &&
  mouse.x >= legendBox.x &&
  mouse.x < legendBox.x + legendBox.w &&
  mouse.y >= legendBox.y &&
  mouse.y < legendBox.y + legendBox.h;
const legendHit = () =>
  legendHits.find((h) => mouse.x >= h.x && mouse.x < h.x + h.w && mouse.y >= h.y && mouse.y < h.y + h.h);

function stopGps() {
  if (!gps.waypoint && !gps.follow) return;
  toast(gps.follow ? '📍 GPS coupé' : '📍 Repère effacé');
  clearWaypoint();
}
function goTo(p, how = '') {
  setWaypoint(p.x, p.y, p.label);
  toast(`📍 GPS vers ${p.label}${how}`);
}

/**
 * Clic sur la grande carte, à gauche : un joueur ou un lieu pour y aller, le repère pour l'effacer, sinon un
 * repère à cet endroit. À droite : couper le GPS.
 */
function mapClick(button) {
  if (S.metroFrom) {
    const s = button === 0 && hoveredStation();
    if (s) ride(s);
    return;
  }
  const hit = legendHit();
  if (hit) {
    if (hit.go) {
      const P = pp(),
        n = nearestPlace(allPois(), hit.go, P.x, P.y);
      if (n) goTo(n.p, ', le plus proche');
    } else if (hit.cat === '*') mapFilter.clear();
    else if (!mapFilter.delete(hit.cat)) mapFilter.add(hit.cat);
    return;
  }
  if (onLegend()) return;
  if (button === 2) return stopGps();
  if (button !== 0) return;
  const friend = hoveredPlayer();
  if (friend) {
    if (gps.follow === friend.id) stopGps();
    else {
      followPlayer(friend.id);
      toast(`📍 GPS vers ${friend.r.name}`);
    }
    return;
  }
  const spot = hoveredPoi();
  if (spot) return spot.waypoint ? stopGps() : goTo(spot);
  const { x, y, k } = layout(),
    wx = (mouse.x - x) / k,
    wy = (mouse.y - y) / k;
  if (wx < 0 || wy < 0 || wx > WORLD || wy > WORLD) return;
  setWaypoint(wx, wy);
  toast('📍 Repère placé : suis le GPS');
}

/**
 * Légende en une ou plusieurs colonnes ; un clic sur une catégorie la filtre (sur les deux cartes), un clic sur
 * la distance mène au lieu le plus proche.
 */
const COL_W = 250;
function legendSize(maxH) {
  const rowH = 21,
    rows = CATEGORIES.length + LEGEND_FIXED.length + 2,
    perCol = Math.max(8, Math.floor((maxH - 46) / rowH)),
    cols = Math.ceil(rows / perCol);
  return { rowH, perCol, cols, w: cols * COL_W, h: Math.min(rows, perCol) * rowH + 46 };
}
function drawLegend(lx, ly, inside, maxH) {
  const { rowH, perCol, w, h } = legendSize(maxH);
  legendBox = { x: lx, y: ly, w, h };
  ctx.fillStyle = inside ? 'rgba(12,13,19,.82)' : 'rgba(22,24,33,.92)';
  rrPath(lx, ly, w, h, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext('LÉGENDE', lx + 12, ly + 15, `15px ${AF}`, '#ffd23f');
  otext('clic : filtrer · distance : y aller', lx + 86, ly + 16, '600 11px system-ui', '#9aa');
  const P = pp(),
    all = allPois(),
    hit = legendHit(); // zones de l'image précédente : la souris n'a pas bougé depuis
  legendHits = [];
  const rows = [
    ...(mapFilter.size ? [['*', '✖', '#555', 'Tout afficher']] : [['', '🔎', '#333', 'Choisis des lieux']]),
    ...CATEGORIES,
    ...LEGEND_FIXED.map(([e, bg, l]) => ['', e, bg, l]),
  ];
  rows.forEach(([cat, e, bg, label], i) => {
    const rx = lx + Math.floor(i / perCol) * COL_W,
      ry = ly + 36 + (i % perCol) * rowH,
      on = mapFilter.has(cat),
      near = cat && cat !== '*' && nearestPlace(all, cat, P.x, P.y);
    if (on) {
      ctx.fillStyle = 'rgba(255,210,63,.22)';
      rrPath(rx + 6, ry - rowH / 2 + 1, COL_W - 12, rowH - 2, 6);
      ctx.fill();
    }
    if (near) {
      const go = { x: rx + COL_W - 66, y: ry - rowH / 2, w: 60, h: rowH, go: cat },
        hot = hit?.go === cat;
      if (hot) {
        ctx.fillStyle = 'rgba(54,197,240,.3)';
        rrPath(go.x, go.y + 1, go.w, rowH - 2, 6);
        ctx.fill();
      }
      ctx.textAlign = 'right';
      otext(`${distText(near.d)} ›`, rx + COL_W - 10, ry, '600 11.5px system-ui', hot ? '#fff' : '#8fd8f0');
      legendHits.push(go);
    }
    icon(rx + 20, ry, e, bg, 8);
    ctx.textAlign = 'left'; // icon() recentre le texte
    otext(
      label,
      rx + 36,
      ry,
      `${on ? 700 : 600} 12.5px system-ui`,
      mapFilter.size && !on && cat ? '#888' : '#e8e8e8',
    );
    if (cat) legendHits.push({ x: rx, y: ry - rowH / 2, w: COL_W - 4, h: rowH, cat });
  });
  const ry = ly + 36 + (rows.length % perCol) * rowH;
  if (rows.length % perCol) {
    const rx = lx + Math.floor(rows.length / perCol) * COL_W;
    ctx.fillStyle = 'rgba(61,123,255,.35)';
    ctx.beginPath();
    ctx.arc(rx + 20, ry, 8, 0, TAU);
    ctx.fill();
    ctx.textAlign = 'left';
    otext('Vue des flics', rx + 36, ry, '600 12.5px system-ui', '#e8e8e8');
  }
}

/* ---------- le métro : le plan s'ouvre à la station, un clic sur une autre y emmène ---------- */
// étiquettes à gauche du point là où deux stations se touchent
const LABEL_LEFT = new Set(['Opéra', 'Châtelet', 'Pigalle', 'Montparnasse']);
function openMetro(station) {
  if (!S.running || S.over) return;
  if (S.event?.metro === false)
    return toast(
      `${S.event.icon} Grève : station fermée. Un agent te conseille la marche, « c'est bon pour la santé ».`,
    );
  closeWheel();
  mouse.down = false;
  S.metroFrom = station;
  S.mapOpen = true;
}
/** Station sous la souris (à moins de 18 px), sauf celle de départ. */
function hoveredStation() {
  const { x, y, k } = layout();
  let best = null,
    bd = 18;
  for (const s of STATIONS) {
    const d = Math.hypot(x + s.dx * k - mouse.x, y + s.dy * k - mouse.y);
    if (d < bd && s.station !== S.metroFrom.station) [best, bd] = [s, d];
  }
  return best;
}
/** Trajet jusqu'à la station `to` : la simulation (en ligne, le serveur) fait payer et déplace le joueur. */
async function ride(to) {
  closeMap();
  const r = await act('metro', STATIONS.indexOf(to));
  if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return;
  player.x = cam.x = r.x;
  player.y = cam.y = r.y;
}
function drawMetro(x, y, size, k) {
  ctx.fillStyle = 'rgba(8,9,14,.55)';
  ctx.fillRect(x, y, size, size);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  drawMetroLines(Math.max(4, 7 * (size / 870)) / k);
  ctx.restore();
  const hov = hoveredStation();
  ctx.textBaseline = 'middle';
  for (const s of STATIONS) {
    const sx = x + s.dx * k,
      sy = y + s.dy * k,
      here = s.station === S.metroFrom.station,
      hot = s === hov;
    ctx.fillStyle = here ? '#ffd23f' : '#fff';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx, sy, hot || here ? 9 : 6.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    const left = LABEL_LEFT.has(s.station);
    ctx.textAlign = left ? 'right' : 'left';
    otext(
      here ? s.station + ' (tu es ici)' : s.station,
      sx + (left ? -12 : 12),
      sy,
      `${hot || here ? 700 : 600} ${hot ? 15 : 12.5}px system-ui`,
      here ? '#ffd23f' : '#fff',
      '#000',
      3,
    );
  }
  // les lignes, en légende
  LINES.forEach((l, i) => {
    const lx = x + 14,
      ly = y + 16 + i * 26;
    ctx.fillStyle = l.c;
    rrPath(lx, ly, 44, 20, 10);
    ctx.fill();
    ctx.textAlign = 'center';
    otext('M' + l.id, lx + 22, ly + 10, `14px ${AF}`, '#fff', '#000', 3);
    ctx.textAlign = 'left';
    otext(l.stops[0] + ' - ' + l.stops.at(-1), lx + 52, ly + 10, '600 12px system-ui', '#eee', '#000', 3);
  });
  ctx.textAlign = 'center';
  const r = hov && metroRoute(S.metroFrom.station, hov.station);
  otext(
    r
      ? `${legsText(r)} · ${r.stops} arrêt${r.stops > 1 ? 's' : ''} · ~${r.stops * 2} min · ticket ${fmt(ticket().ttc)} € (clic)`
      : 'Clique sur une station pour y aller · Échap : rester ici',
    W / 2,
    y + size + 20,
    '600 14px system-ui',
    r ? '#ffd23f' : '#ddd',
    '#000',
    3,
  );
}

function drawBigMap() {
  if (!S.mapOpen) return;
  const { x, y, size, k } = layout();
  ctx.fillStyle = 'rgba(8,9,14,.9)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  otext(S.metroFrom ? 'PLAN DU MÉTRO' : 'PLAN DE PANAME', W / 2, y - 26, `30px ${AF}`, '#fff', '#000', 5);
  ctx.textAlign = 'right';
  otext(
    (S.clock >= 7 && S.clock < 20 ? '☀️ ' : '🌙 ') +
      dateText(S.day, S.clock) +
      (S.event ? `  ${S.event.icon} ${S.event.name}` : ''),
    x + size,
    y - 26,
    `18px ${AF}`,
    '#ffd23f',
    '#000',
    4,
  );
  ctx.textAlign = 'center';

  ctx.save();
  rrPath(x, y, size, size, 12);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.drawImage(MAPC, 0, 0, WORLD, WORLD);
  if (S.metroFrom) {
    ctx.restore();
    syncSearch(null);
    cv.style.cursor = '';
    return drawMetro(x, y, size, k);
  }
  drawCopSight();
  ctx.globalAlpha = 0.45;
  drawMetroLines(4 / k);
  ctx.globalAlpha = 1;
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
  for (const p of pois()) icon(...toScreen(p.x, p.y), p.icon, p.bg, poiR(p));
  copDots(toScreen, 4.5);
  const onMap = !onLegend() && mouse.x > x && mouse.x < x + size && mouse.y > y && mouse.y < y + size,
    friend = onMap && hoveredPlayer(),
    spot = onMap && !friend && hoveredPoi();
  remoteArrows(toScreen, 10, true, friend?.r);
  const P = pp();
  selfHalo(x + P.x * k, y + P.y * k, 15);
  playerArrow(x + P.x * k, y + P.y * k, player.car ? player.car.a : player.a, 13);

  // résultats de la recherche : cerclés, même ceux que la légende cache
  const t = (performance.now() % 1000) / 1000;
  for (const { p } of searchResults()) {
    const [sx, sy] = toScreen(p.x, p.y);
    ctx.strokeStyle = `rgba(255,210,63,${(1 - t).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, poiR(p) + 4 + t * 10, 0, TAU);
    ctx.stroke();
    icon(sx, sy, p.icon, p.bg, poiR(p) + 2);
  }

  const room = W - (x + size);
  if (room >= legendSize(size).w + 16) drawLegend(x + size + 16, y, false, size);
  else drawLegend(x + 10, y + 10, true, size - 20);

  // bulle sur ce que vise la souris, sinon le viseur du repère
  const tip = (name, color, detail) =>
    nameTag(mouse.x + 14, mouse.y - 18, name, color, { detail, align: 'left', fs: 13 });
  if (friend) {
    const { r } = friend;
    tip(
      r.name,
      r.color,
      `${distText(hyp(r.view.x - P.x, r.view.y - P.y))} · clic : ${gps.follow === friend.id ? 'couper le GPS' : 'y aller'}`,
    );
  } else if (spot) {
    tip(
      spot.label,
      '#ffd23f',
      `${distText(hyp(spot.x - P.x, spot.y - P.y))} · clic : ${spot.waypoint ? 'effacer' : 'y aller'}`,
    );
  } else if (onMap) {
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
  cv.style.cursor = friend || spot || legendHit() ? 'pointer' : '';
  syncSearch({ x, y: y - 44, w: Math.max(160, Math.min(280, size / 2 - 120)) });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const to = {
    job: 'à la livraison',
    waypoint: gps.waypoint?.label ? `à ${gps.waypoint.label}` : 'au repère',
    player: `à ${remotes.get(gps.follow)?.name}`,
  };
  const info = gps.route ? `GPS : ${distText(gps.route.len)} jusqu'${to[gps.route.kind]} · ` : '';
  otext(
    `${info}Clic : y aller ou poser un repère · clic droit : couper le GPS · G ou Échap : fermer`,
    W / 2,
    y + size + 20,
    '600 14px system-ui',
    '#ddd',
    '#000',
    3,
  );
}

export { closeMap, drawBigMap, mapClick, openMap, openMetro };
