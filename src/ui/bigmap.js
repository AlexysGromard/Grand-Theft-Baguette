// Grande carte plein écran (touche G) : quartiers, légende, repère GPS posé au clic. Le jeu est en pause.
import { H, W, ctx, cv } from '../core/canvas.js';
import { S, cam, mouse, player, pp, releaseInput } from '../core/state.js';
import { TAU, clamp, fmt, hyp } from '../core/utils.js';
import { act } from '../game/act.js';
import {
  ROUTE_COLOR,
  clearWaypoint,
  distText,
  followPlayer,
  goToPlace,
  gps,
  setWaypoint,
} from '../game/gps.js';
import { legsText, ticket } from '../game/metro.js';
import { toast } from '../game/objectives.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { blocks } from '../world/city.js';
import { CELL, SEG, WORLD } from '../world/layout.js';
import { LANDMARKS } from '../world/etoile.js';
import {
  MAPC,
  copDots,
  drawCopSight,
  drawMetroLines,
  drawRoute,
  icon,
  nameTag,
  playerArrow,
  pois,
  porteXY,
  remoteArrows,
  selfHalo,
} from './minimap.js';
import { remotes } from '../net/client.js';
import { searchResults, syncSearch } from './mapSearch.js';
import { drawLegend, legendClick, legendHit, legendSize, onLegend } from './maplegend.js';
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

// zoom : z = 1 montre toute la ville, (cx, cy) est le point du monde au centre du cadre
const view = { z: 1, cx: WORLD / 2, cy: WORLD / 2 };
const Z_MAX = 4; // au-delà, le plan précalculé (MAPC) devient flou
const LABELS_AT = 2.2; // zoom à partir duquel les lieux affichent leur nom
let drag = null;

/** Cadre du plan à l'écran. */
function frame() {
  const size = Math.max(200, Math.min(H - 130, W - 40));
  return { size, x: (W - size) / 2, y: (H - size) / 2 + 18 };
}
/** Cadre, échelle (pixels par unité du monde) et origine (ox, oy) : un point du monde est en ox + x * k. */
function layout() {
  const f = frame(),
    k = (f.size / WORLD) * view.z;
  return { ...f, k, ox: f.x + f.size / 2 - view.cx * k, oy: f.y + f.size / 2 - view.cy * k };
}
function resetView() {
  view.z = 1;
  view.cx = view.cy = WORLD / 2;
  drag = null;
}
/** Le cadre reste dans la ville. */
function clampView() {
  const half = WORLD / 2 / view.z;
  view.cx = clamp(view.cx, half, WORLD - half);
  view.cy = clamp(view.cy, half, WORLD - half);
}
function onFrame() {
  const { x, y, size } = frame();
  return !onLegend() && mouse.x > x && mouse.x < x + size && mouse.y > y && mouse.y < y + size;
}

function openMap() {
  if (!S.running || S.over || S.shop || S.paused) return;
  closeWheel();
  releaseInput();
  resetView();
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
  const { ox, oy, k } = layout();
  let best = null,
    bd = 16;
  for (const [id, r] of remotes) {
    if (!r.view) continue;
    const d = hyp(ox + r.view.x * k - mouse.x, oy + r.view.y * k - mouse.y);
    if (d < bd) [best, bd] = [{ id, r }, d];
  }
  return best;
}

const poiR = (p) => (p.big ? 12 : p.small ? 7 : 10);
/** Lieu affiché sous la souris, le plus proche de son centre. */
function hoveredPoi() {
  const { ox, oy, k } = layout();
  let best = null,
    bd = Infinity;
  for (const p of pois()) {
    const d = hyp(ox + p.x * k - mouse.x, oy + p.y * k - mouse.y);
    if (d < poiR(p) + 4 && d < bd) [best, bd] = [p, d];
  }
  return best;
}
function stopGps() {
  if (!gps.waypoint && !gps.follow) return;
  toast(gps.follow ? '📍 GPS coupé' : '📍 Repère effacé');
  clearWaypoint();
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
  if (legendClick()) return;
  if (button === 2) return stopGps();
  if (button !== 0 || !onFrame()) return;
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
  if (spot) return spot.waypoint ? stopGps() : goToPlace(spot);
  const { ox, oy, k } = layout();
  setWaypoint((mouse.x - ox) / k, (mouse.y - oy) / k);
  toast('📍 Repère placé : suis le GPS');
}

/** Bouton enfoncé sur la carte : le clic gauche attend le relâchement, pour pouvoir faire glisser le plan. */
function mapDown(button) {
  if (button === 0 && !S.metroFrom && onFrame()) {
    drag = { x: mouse.x, y: mouse.y, cx: view.cx, cy: view.cy, moved: false };
    return;
  }
  mapClick(button);
}
function mapMove() {
  if (!drag) return;
  const dx = mouse.x - drag.x,
    dy = mouse.y - drag.y;
  if (!drag.moved && hyp(dx, dy) < 5) return; // un clic qui tremble reste un clic
  drag.moved = true;
  const { k } = layout();
  view.cx = drag.cx - dx / k;
  view.cy = drag.cy - dy / k;
  clampView();
}
function mapUp(button) {
  if (button !== 0 || !drag) return;
  const click = !drag.moved;
  drag = null;
  if (click) mapClick(0);
}
/** Molette (ou pincement du pavé tactile) : zoom autour du point sous la souris. */
function mapWheel(e) {
  if (S.metroFrom) return;
  const { ox, oy, k } = layout(),
    wx = (mouse.x - ox) / k,
    wy = (mouse.y - oy) / k,
    dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 5 : 1),
    f = frame();
  view.z = clamp(view.z * Math.exp(-dy * 0.002), 1, Z_MAX);
  const k2 = (f.size / WORLD) * view.z;
  view.cx = wx - (mouse.x - f.x - f.size / 2) / k2;
  view.cy = wy - (mouse.y - f.y - f.size / 2) / k2;
  clampView();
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
  resetView();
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
  const { x, y, size, k, ox, oy } = layout();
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

  // tout ce qui est sur le plan reste dans son cadre, même zoomé
  ctx.save();
  rrPath(x, y, size, size, 12);
  ctx.clip();
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(k, k);
  ctx.drawImage(MAPC, 0, 0, WORLD, WORLD);
  if (S.metroFrom) {
    ctx.restore();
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
  // les noms tiennent dans la largeur d'un pâté : coupés en deux lignes, puis réduits si besoin ;
  // zoomé, ils s'effacent un peu derrière les noms des lieux
  const named = view.z >= LABELS_AT,
    bw = (SEG - CELL) * k * 0.94;
  for (const d of DISTRICTS) {
    const lines = splitName(d.name.toUpperCase());
    let fs = Math.max(10, Math.round(size * 0.021));
    ctx.font = `${fs}px ${AF}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (widest > bw) fs = Math.max(8, Math.floor((fs * bw) / widest));
    const top = oy + d.y * k - (SEG - CELL) * k * 0.3 - ((lines.length - 1) * fs) / 2;
    lines.forEach((l, i) =>
      otext(
        l,
        ox + d.x * k,
        top + i * fs,
        `${fs}px ${AF}`,
        named ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.9)',
        named ? 'rgba(0,0,0,.25)' : 'rgba(0,0,0,.75)',
        4,
      ),
    );
  }

  // le périph et ses portes, en petit sur l'anneau
  const ps = Math.max(8, Math.round(size * 0.011));
  for (const p of PORTES) {
    const q = porteXY(p);
    otext(
      p.name.toUpperCase(),
      ox + q.x * k,
      oy + q.y * k + (p.side === 'N' ? -ps : ps),
      `${ps}px ${AF}`,
      '#ffd23f',
      'rgba(0,0,0,.85)',
      3,
    );
  }

  const toScreen = (wx, wy) => [ox + wx * k, oy + wy * k],
    shown = pois();
  for (const p of shown) icon(...toScreen(p.x, p.y), p.icon, p.bg, poiR(p));
  // zoomé, chaque lieu affiche son nom sous son icône, sauf s'il en couvrirait un autre
  if (named) {
    const taken = [];
    ctx.font = '600 11px system-ui';
    for (const p of shown) {
      const [sx, sy] = toScreen(p.x, p.y),
        w = ctx.measureText(p.label).width + 6,
        r = { x: sx - w / 2, y: sy + poiR(p) + 2, w, h: 13 };
      if (sx < x - w || sx > x + size + w || sy < y - 20 || sy > y + size + 20) continue;
      if (taken.some((t) => r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h))
        continue;
      taken.push(r);
      otext(p.label, sx, r.y + 6.5, '600 11px system-ui', '#fff', 'rgba(0,0,0,.85)', 3);
    }
  }
  copDots(toScreen, 4.5);
  const onMap = onFrame() && !drag?.moved,
    friend = onMap && hoveredPlayer(),
    spot = onMap && !friend && hoveredPoi();
  remoteArrows(toScreen, 10, true, friend?.r);
  const P = pp(),
    [px, py] = toScreen(P.x, P.y);
  selfHalo(px, py, 15);
  playerArrow(px, py, player.car ? player.car.a : player.a, 13);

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
  ctx.restore();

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
  cv.style.cursor = drag?.moved ? 'grabbing' : friend || spot || legendHit() ? 'pointer' : '';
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
    `${info}Clic : y aller · glisser, molette : se déplacer, zoomer · clic droit : couper le GPS · G : fermer`,
    W / 2,
    y + size + 20,
    '600 14px system-ui',
    '#ddd',
    '#000',
    3,
  );
}

export { closeMap, drawBigMap, mapDown, mapMove, mapUp, mapWheel, openMap, openMetro };
