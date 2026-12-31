// Campagne sur la grande carte : la liste « Missions » à gauche (distances, clic = GPS) et la fiche d'une
// mission au survol de son personnage.
import { H, W, ctx } from '../core/canvas.js';
import { fillButtons, pad } from '../core/pad.js';
import { mouse, player } from '../core/state.js';
import { fmt } from '../core/utils.js';
import { distText, goToPlace } from '../game/gps.js';
import { AF, otext, rrPath } from '../render/draw2d.js';
import { light, wrap } from '../render/missionHud.js';
import { allPois } from './minimap.js';
import { distFrom, missionTarget, storyOf } from './story.js';

const WIDTH = 264,
  ROW = 34;
let rows = [], // { x, y, w, h, p } des lignes de la dernière image
  box = null;

const inside = (r) => r && mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h;
const onList = () => inside(box);
const listHit = () => rows.find(inside);

/** Clic dans la liste : GPS vers la mission ; faux si la souris n'est pas dessus. */
function listClick() {
  const hit = listHit();
  if (hit) goToPlace(hit.p);
  return !!hit || onList();
}

/** Liste des missions : les personnages qui en proposent, ou la mission en cours. */
function drawMissionList(x, y) {
  const m = player.mission,
    list = allPois().filter((p) => p.mission),
    t = m && missionTarget();
  rows = [];
  box = null;
  if (!list.length && !m) return;
  const entries = m
    ? [{ icon: storyOf(m.story)?.emoji ?? '📍', name: t?.label || m.title, p: list[0], d: t?.dist }]
    : list.map((p) => ({ icon: p.icon, name: p.label, p, d: distFrom(p), locked: !!p.mission.locked }));
  const head = m ? 62 : 46,
    h = head + entries.length * ROW + 6;
  box = { x, y, w: WIDTH, h };
  ctx.fillStyle = 'rgba(16,17,24,.9)';
  rrPath(x, y, WIDTH, h, 10);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext(m ? 'MISSION EN COURS' : 'MISSIONS', x + 14, y + 25, `22px ${AF}`, '#ffd23f');
  if (m) {
    ctx.font = '600 12px system-ui';
    otext(
      wrap(typeof m.text === 'string' ? m.text : '', WIDTH - 28, 1)[0],
      x + 14,
      y + 48,
      ctx.font,
      '#cfd3dc',
    );
  }
  entries.forEach((e, i) => {
    const r = { x, y: y + head + i * ROW, w: WIDTH, h: ROW, p: e.p };
    if (e.p) {
      rows.push(r);
      if (inside(r)) {
        ctx.fillStyle = 'rgba(255,255,255,.09)';
        rrPath(x + 6, r.y + 2, WIDTH - 12, ROW - 4, 7);
        ctx.fill();
      }
    }
    const text = [`${e.icon} ${e.name}`, e.d == null ? '' : distText(e.d)].filter(Boolean).join(' · ');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = e.locked ? '#8d9299' : '#fff';
    // un nom long rétrécit plutôt que de perdre la distance
    ctx.font = 'bold 17px system-ui';
    const size = Math.min(17, Math.floor((17 * (WIDTH - 28)) / ctx.measureText(text).width));
    ctx.font = `bold ${size}px system-ui`;
    ctx.fillText(text, x + 14, r.y + ROW / 2);
  });
}

const RISK = { faible: '#5ee08a', moyen: '#ffb84d', élevé: '#ff8a80', maximal: '#ff5252' };

/** Fiche d'une mission (p : son lieu sur la carte) près de la souris. */
function drawMissionCard(p) {
  const m = p.mission,
    w = 310;
  ctx.font = '500 14px system-ui';
  const pitch = m.pitch ? wrap(m.pitch, w - 28, 4) : [];
  ctx.font = '600 13px system-ui';
  const reason = m.locked ? wrap(`🔒 ${m.locked}`, w - 28, 3) : [];
  const h = 90 + pitch.length * 20 + reason.length * 18,
    x = mouse.x + 24 + w > W ? mouse.x - 24 - w : mouse.x + 24,
    y = Math.max(8, Math.min(H - h - 8, mouse.y - 40));
  ctx.fillStyle = 'rgba(16,17,24,.95)';
  rrPath(x, y, w, h, 12);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext(`${m.emoji} ${m.name}`, x + 14, y + 17, '700 13px system-ui', light(m.color));
  let cy = y + 38;
  otext(String(m.title).toUpperCase(), x + 14, cy, `21px ${AF}`, '#fff');
  cy += 24;
  ctx.textAlign = 'left';
  for (const l of pitch) {
    ctx.font = '500 14px system-ui';
    ctx.fillStyle = '#e4e6ec';
    ctx.fillText(l, x + 14, cy);
    cy += 20;
  }
  cy += 4;
  ctx.font = 'bold 14px system-ui';
  const pay = `💶 ${fmt(m.reward)} €`; // déjà réduite par missionMarkers quand on rejoue
  ctx.fillStyle = '#5ee08a';
  ctx.fillText(pay, x + 14, cy);
  if (m.risk) {
    ctx.fillStyle = RISK[m.risk] ?? '#fff';
    ctx.fillText(`⚠️ Risque ${m.risk}`, x + 14 + ctx.measureText(pay).width + 18, cy);
  }
  cy += 20;
  for (const l of reason) {
    ctx.font = '600 13px system-ui';
    ctx.fillStyle = '#ffb84d';
    ctx.fillText(l, x + 14, cy);
    cy += 18;
  }
  ctx.font = '600 12px system-ui';
  ctx.fillStyle = '#8fd8f0';
  ctx.fillText(pad.on ? fillButtons('{a} : GPS') : 'Clic : GPS', x + 14, cy);
}

export { drawMissionCard, drawMissionList, listClick, listHit, onList };
