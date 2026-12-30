// Grande carte plein écran (touche G) : quartiers, légende, repère GPS posé au clic. Le jeu est en pause.
import { H, W, ctx, cv } from '../core/canvas.js';
import { fillButtons, pad } from '../core/pad.js';
import { S, cam, mouse, player, pp, releaseInput } from '../core/state.js';
import { TAU, clamp, fmt, hyp } from '../core/utils.js';
import { act } from '../game/act.js';
import {
  ROUTE_COLOR,
  clearWaypoint,
  distText,
  goToPlace,
  gps,
  setWaypoint,
  toggleFollow,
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
  mapFilter,
  nameTag,
  playerArrow,
  pois,
  porteXY,
  questHalo,
  questMark,
  remoteArrows,
  selfHalo,
} from './minimap.js';
import { drawMissionCard, drawMissionList, listClick, listHit, onList } from './missionMap.js';
import { remotes } from '../net/client.js';
import { searchResults, syncSearch } from './mapSearch.js';
import { drawLegend, legendClick, legendHit, legendSize, onLegend } from './maplegend.js';
import { STATIONS } from '../world/props.js';
import { LINES, metroRoute } from '../world/metro.js';
import { PORTES } from '../world/periph.js';
import { dateText } from '../systems/daynight.js';
import { closeWheel } from './wheel.js';
import { streetPos } from '../systems/homes.js';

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

// La carte prend tout l'écran : bandeaux en haut (titre, recherche) et en bas (aide), légende à droite.
// Zoom : z = 1 montre toute la ville dans la place libre ; (cx, cy) est le point du monde au centre de celle-ci.
const view = { z: 1, cx: WORLD / 2, cy: WORLD / 2 };
const Z_MAX = 4; // au-delà, le plan précalculé (MAPC) devient flou
const LABELS_AT = 2.2; // zoom à partir duquel les lieux affichent leur nom
const SHOPS_AT = 1.5; // zoom à partir duquel les boutiques reprennent toute leur couleur
const TOP = 70,
  BOTTOM = 46,
  SIDE = 16;
let drag = null;

/**
 * Place libre pour la ville, centrée sur l'écran : entre les bandeaux, avec de chaque côté la largeur de la
 * légende pour ne pas passer dessous. Sur un écran étroit, la ville garde toute la hauteur et la légende la
 * recouvre un peu.
 */
function area() {
  const h = H - TOP - BOTTOM,
    lw = S.metroFrom ? 0 : legendSize(h).w + SIDE,
    side = SIDE + (W - 2 * (SIDE + lw) >= h ? lw : 0);
  return { x0: side, x1: W - side, y0: TOP, y1: H - BOTTOM };
}
/** Échelle (pixels par unité du monde) et origine (ox, oy) : un point du monde est à l'écran en ox + x * k. */
function layout() {
  const a = area(),
    k = (Math.max(200, Math.min(a.x1 - a.x0, a.y1 - a.y0)) / WORLD) * view.z;
  return { a, k, ox: (a.x0 + a.x1) / 2 - view.cx * k, oy: (a.y0 + a.y1) / 2 - view.cy * k };
}
function resetView() {
  view.z = 1;
  view.cx = view.cy = WORLD / 2;
  drag = null;
}
/**
 * Pas de vide inutile : sur un axe où la ville dépasse la place libre, ses bords ne peuvent pas entrer dedans ;
 * sur un axe où elle tient, elle reste centrée.
 */
function clampView() {
  const { a, k } = layout(),
    axis = (c, lo, hi) => {
      const half = (hi - lo) / 2 / k; // demi-largeur visible, en unités du monde
      return WORLD <= 2 * half ? WORLD / 2 : clamp(c, half, WORLD - half);
    };
  view.cx = axis(view.cx, a.x0, a.x1);
  view.cy = axis(view.cy, a.y0, a.y1);
}
/** Souris sur le plan (hors de la légende) et sur la ville. */
function onCity() {
  const { ox, oy, k } = layout(),
    wx = (mouse.x - ox) / k,
    wy = (mouse.y - oy) / k;
  return !onLegend() && !onList() && wx >= 0 && wy >= 0 && wx <= WORLD && wy <= WORLD;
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
/** Lieu affiché sous la souris, le plus proche de son centre ; les missions d'abord (marqueur « ! » compris). */
function hoveredPoi() {
  const { ox, oy, k } = layout();
  let best = null,
    bd = Infinity;
  for (const p of pois()) {
    const r = poiR(p),
      sx = ox + p.x * k - mouse.x,
      sy = oy + p.y * k - mouse.y,
      d = p.mission ? Math.min(hyp(sx, sy), hyp(sx, sy - r * 1.8)) - 100 : hyp(sx, sy);
    if (d < (p.mission ? r + 4 - 100 : r + 4) && d < bd) [best, bd] = [p, d];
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
  if (legendClick() || listClick()) return;
  if (button === 2) return stopGps();
  if (button !== 0 || !onCity()) return;
  const friend = hoveredPlayer();
  if (friend) return toggleFollow(friend.id);
  const spot = hoveredPoi();
  if (spot) return spot.waypoint ? stopGps() : goToPlace(spot);
  const { ox, oy, k } = layout();
  setWaypoint((mouse.x - ox) / k, (mouse.y - oy) / k);
  toast('📍 Repère placé : suis le GPS');
}

/** Bouton enfoncé sur la carte : le clic gauche attend le relâchement, pour pouvoir faire glisser le plan. */
function mapDown(button) {
  if (button === 0 && !S.metroFrom && !onLegend() && !onList()) {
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
  const { a, ox, oy, k } = layout(),
    wx = (mouse.x - ox) / k,
    wy = (mouse.y - oy) / k,
    dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 5 : 1),
    z = clamp(view.z * Math.exp(-dy * 0.002), 1, Z_MAX),
    k2 = (k / view.z) * z;
  view.z = z;
  view.cx = wx - (mouse.x - (a.x0 + a.x1) / 2) / k2;
  view.cy = wy - (mouse.y - (a.y0 + a.y1) / 2) / k2;
  clampView();
}

/** Déplace le plan de (dx, dy) pixels (manette). */
function mapPan(dx, dy) {
  if (S.metroFrom) return;
  const { k } = layout();
  view.cx += dx / k;
  view.cy += dy / k;
  clampView();
}
/** Pose le curseur de la manette sur le joueur (ou la station de départ). */
function mapHome() {
  const { ox, oy, k } = layout(),
    s = S.metroFrom,
    P = s ? { x: s.dx, y: s.dy } : streetPos(pp());
  mouse.x = clamp(ox + P.x * k, 0, W);
  mouse.y = clamp(oy + P.y * k, 0, H);
}
/** Curseur dessiné à la manette, là où le viseur du repère ne s'affiche pas (celui de la souris est caché). */
function drawPadCursor() {
  if (!pad.on) return;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(mouse.x, mouse.y, 5, 0, TAU);
  ctx.fill();
  ctx.stroke();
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
  const { ox, oy, k } = layout();
  let best = null,
    bd = 18;
  for (const s of STATIONS) {
    const d = Math.hypot(ox + s.dx * k - mouse.x, oy + s.dy * k - mouse.y);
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
      ? `${legsText(r)} · ${r.stops} arrêt${r.stops > 1 ? 's' : ''} · ~${r.stops * 2} min · ticket ${fmt(ticket().ttc)} € (${pad.on ? fillButtons('{a}') : 'clic'})`
      : pad.on
        ? fillButtons('Stick gauche : choisir une station · {a} : y aller · {b} : rester ici')
        : 'Clique sur une station pour y aller · Échap : rester ici',
    W / 2,
    H - BOTTOM / 2,
    '600 14px system-ui',
    r ? '#ffd23f' : '#ddd',
    '#000',
    3,
  );
  drawPadCursor();
}

/** Bandeaux en dégradé sur le plan : titre et date en haut, place pour l'aide en bas. */
function drawBands(title) {
  let g = ctx.createLinearGradient(0, 0, 0, TOP + 20);
  g.addColorStop(0, 'rgba(8,9,14,.92)');
  g.addColorStop(1, 'rgba(8,9,14,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, TOP + 20);
  g = ctx.createLinearGradient(0, H - BOTTOM - 20, 0, H);
  g.addColorStop(0, 'rgba(8,9,14,0)');
  g.addColorStop(1, 'rgba(8,9,14,.92)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H - BOTTOM - 20, W, BOTTOM + 20);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  otext(title, W / 2, 36, `30px ${AF}`, '#fff', '#000', 5);
  ctx.textAlign = 'right';
  otext(
    (S.clock >= 7 && S.clock < 20 ? '☀️ ' : '🌙 ') +
      dateText(S.day, S.clock) +
      (S.event ? `  ${S.event.icon} ${S.event.name}` : ''),
    W - SIDE,
    36,
    `18px ${AF}`,
    '#ffd23f',
    '#000',
    4,
  );
}

function drawBigMap() {
  if (!S.mapOpen) return;
  const { k, ox, oy } = layout(),
    city = WORLD * k;
  ctx.fillStyle = '#56664a'; // campagne autour de la ville, comme sur la minimap
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(k, k);
  ctx.drawImage(MAPC, 0, 0, WORLD, WORLD);
  if (S.metroFrom) {
    ctx.restore();
    syncSearch(null);
    cv.style.cursor = '';
    drawBands('PLAN DU MÉTRO');
    return drawMetro(ox, oy, city, k);
  }
  drawCopSight();
  ctx.globalAlpha = 0.45;
  drawMetroLines(4 / k);
  ctx.globalAlpha = 1;
  drawRoute(5 / k);
  ctx.restore();

  const base = city / view.z; // côté de la ville dézoomée : les textes gardent leur taille en zoomant
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // les noms tiennent dans la largeur d'un pâté : coupés en deux lignes, puis réduits si besoin ;
  // zoomé, ils s'effacent un peu derrière les noms des lieux
  const named = view.z >= LABELS_AT,
    bw = (SEG - CELL) * k * 0.94;
  for (const d of DISTRICTS) {
    const lines = splitName(d.name.toUpperCase());
    let fs = Math.max(10, Math.round(base * 0.021));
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
  const ps = Math.max(8, Math.round(base * 0.011));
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
    shown = pois(),
    onMap = onCity() && !drag?.moved,
    friend = onMap && hoveredPlayer(),
    spot = onMap && !friend && hoveredPoi();
  // les boutiques s'effacent derrière les missions, jusqu'au zoom ou au filtre de la légende
  const dim = view.z < SHOPS_AT && !mapFilter.size;
  for (const p of shown) {
    if (p.mission) continue;
    ctx.globalAlpha = dim && p.cat && !(spot && spot.x === p.x && spot.y === p.y) ? 0.4 : 1;
    icon(...toScreen(p.x, p.y), p.icon, p.bg, poiR(p));
  }
  ctx.globalAlpha = 1;
  // zoomé, chaque lieu affiche son nom sous son icône, sauf s'il en couvrirait un autre
  if (named) {
    const taken = [];
    ctx.font = '600 11px system-ui';
    for (const p of shown) {
      const [sx, sy] = toScreen(p.x, p.y),
        w = ctx.measureText(p.label).width + 6,
        r = { x: sx - w / 2, y: sy + poiR(p) + 2, w, h: 13 };
      if (p.mission || sx < -w || sx > W + w || sy < -20 || sy > H + 20) continue;
      if (taken.some((t) => r.x < t.x + t.w && t.x < r.x + r.w && r.y < t.y + t.h && t.y < r.y + r.h))
        continue;
      taken.push(r);
      otext(p.label, sx, r.y + 6.5, '600 11px system-ui', '#fff', 'rgba(0,0,0,.85)', 3);
    }
  }
  // les personnages de mission par-dessus, avec leur marqueur et leur nom
  const taken = [];
  for (const p of shown) {
    if (!p.mission) continue;
    const [sx, sy] = toScreen(p.x, p.y),
      r = poiR(p) + 1;
    if (p.mission === 'live') questHalo(sx, sy, r);
    icon(sx, sy, p.icon, p.bg, r);
    questMark(sx, sy, r, !!p.mission.locked);
    nameTag(sx, sy + r + 10, p.label, p.mission.locked ? '#b9bdc6' : '#ffd23f', { taken });
  }
  copDots(toScreen, 4.5);
  remoteArrows(toScreen, 10, true, friend?.r);
  const P = streetPos(pp()),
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

  drawBands('PLAN DE PANAME');
  const lh = H - TOP - BOTTOM;
  drawMissionList(SIDE, TOP);
  drawLegend(W - SIDE - legendSize(lh).w, TOP, lh);

  // bulle sur ce que vise la souris, sinon le viseur du repère
  const click = pad.on ? fillButtons('{a}') : 'clic';
  const tip = (name, color, detail) =>
    nameTag(mouse.x + 14, mouse.y - 18, name, color, { detail, align: 'left', fs: 13 });
  if (friend) {
    const { r } = friend;
    tip(
      r.name,
      r.color,
      `${distText(hyp(r.view.x - P.x, r.view.y - P.y))} · ${click} : ${gps.follow === friend.id ? 'couper le GPS' : 'y aller'}`,
    );
  } else if (spot?.mission && spot.mission !== 'live') {
    drawMissionCard(spot);
  } else if (spot) {
    tip(
      spot.label,
      '#ffd23f',
      `${distText(hyp(spot.x - P.x, spot.y - P.y))} · ${click} : ${spot.waypoint ? 'effacer' : 'y aller'}`,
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
  if (friend || spot || !onMap) drawPadCursor();
  cv.style.cursor = drag?.moved ? 'grabbing' : friend || spot || legendHit() || listHit() ? 'pointer' : '';
  syncSearch({ x: SIDE, y: 18, w: clamp(W / 2 - 140 - SIDE, 160, 300) });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const to = {
    job: player.mission?.target ? `à ${player.mission.target.label || 'la mission'}` : 'à la livraison',
    waypoint: gps.waypoint?.label ? `à ${gps.waypoint.label}` : 'au repère',
    player: `à ${remotes.get(gps.follow)?.name}`,
  };
  const info = gps.route ? `GPS : ${distText(gps.route.len)} jusqu'${to[gps.route.kind]} · ` : '';
  otext(
    info +
      (pad.on
        ? fillButtons(
            '{a} : y aller · sticks : curseur et plan · {lt} {rt} : zoom · {x} : couper le GPS · {b} : fermer',
          )
        : 'Clic : y aller · glisser, molette : se déplacer, zoomer · clic droit : couper le GPS · G : fermer'),
    W / 2,
    H - BOTTOM / 2,
    '600 14px system-ui',
    '#ddd',
    '#000',
    3,
  );
}

export { closeMap, drawBigMap, mapDown, mapHome, mapMove, mapPan, mapUp, mapWheel, openMap, openMetro };
