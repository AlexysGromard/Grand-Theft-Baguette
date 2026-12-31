// Campagne à l'écran : panneau d'étape, bandeau « Nouvelle étape », repères de mission et de destination,
// noms des personnages, répliques en bas avec leur portrait, et choix des dialogues.
import { H, W, ctx } from '../core/canvas.js';
import { label as padLabel, pad as gamepad } from '../core/pad.js';
import { S, mouse, player, pp } from '../core/state.js';
import { TAU, clamp, hyp } from '../core/utils.js';
import { distText } from '../game/gps.js';
import { missionMarkers } from '../missions/progress.js';
import { dialogueBottom, edgePoint, keyParts, timeText, words } from '../ui/missionView.js';
import { choice, choiceButtons, missionTarget, othersChoice, storyOf, storyView } from '../ui/story.js';
import { AF, circ, otext, rrPath } from './draw2d.js';
import { project } from './three/camera.js';

const YELLOW = '#ffd23f',
  PANEL = 'rgba(14,16,24,.92)';
const PANEL_W = 430;
let panelBottom = 0, // bas du panneau d'étape : les repères ne passent pas dessous
  choiceRects = [];

/** Lignes de `text` qui tiennent dans `maxW` avec la police courante, au plus `max` (la dernière abrégée). */
function wrap(text, maxW, max = 4) {
  const lines = [''];
  for (const word of words(text)) {
    const cur = lines.at(-1),
      next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  kept[max - 1] += '...';
  return kept;
}

/** Couleur d'histoire éclaircie, lisible en texte sur fond sombre. */
function light(hex, k = 0.4) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

const keyWidth = (key, fs) => {
  ctx.font = `700 ${fs - 2}px ui-monospace, monospace`;
  return Math.max(fs + 4, ctx.measureText(key).width + 12);
};
function keycap(x, y, key, fs) {
  const w = keyWidth(key, fs);
  ctx.fillStyle = '#fff';
  rrPath(x, y - fs / 2 - 2, w, fs + 5, 5);
  ctx.fill();
  ctx.fillStyle = '#14161d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, x + w / 2, y + 1);
  return w;
}

/** Une consigne avec ses touches dessinées, sur plusieurs lignes : mesure (draw false) ou dessine. */
function hintLines(parts, x, y, maxW, fs, draw) {
  const font = `500 ${fs}px system-ui`;
  ctx.font = font;
  const space = ctx.measureText(' ').width,
    lh = fs + 9;
  let cx = 0,
    line = 0;
  for (const p of parts) {
    const words = typeof p === 'string' ? p.split(/(\s+)/).filter(Boolean) : [p];
    for (const w of words) {
      const blank = typeof w === 'string' && !w.trim();
      ctx.font = font;
      const width = blank
        ? space
        : typeof w === 'string'
          ? ctx.measureText(w).width
          : keyWidth(w.key, fs) + 2;
      if (!blank && cx && cx + width > maxW) [cx, line] = [0, line + 1];
      if (blank && !cx) continue;
      if (draw && !blank) {
        const ly = y + line * lh + lh / 2;
        if (typeof w === 'string') {
          ctx.font = font;
          ctx.fillStyle = '#cfd3dc';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(w, x + cx, ly);
        } else keycap(x + cx + 1, ly, w.key, fs);
      }
      cx += width;
    }
  }
  return (line + (cx ? 1 : 0)) * lh;
}

function gauge(x, y, w, v, color) {
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  rrPath(x, y, w, 9, 4);
  ctx.fill();
  ctx.fillStyle = color;
  rrPath(x, y, Math.max(0, w * clamp(v, 0, 1)), 9, 4);
  ctx.fill();
}

/** Panneau d'étape, en haut à gauche à la place de celui du tutoriel, large d'au plus `maxW`. */
function drawStoryPanel(x, y, maxW) {
  const m = player.mission,
    s = storyOf(m.story),
    w = Math.min(PANEL_W, maxW),
    inner = w - 36,
    tx = x + 18,
    target = missionTarget(),
    time = m.time || S.job?.t || 0;
  const head = `${s?.emoji ?? ''} ${(s?.name ?? m.story).toUpperCase()} · ${(m.title ?? '').toUpperCase()}`,
    step = m.total ? ` · ÉTAPE ${m.n}/${m.total}` : '';
  let hs = 17;
  ctx.font = `${hs}px ${AF}`;
  hs = Math.max(13, Math.min(hs, Math.floor((hs * inner) / ctx.measureText(head + step).width)));
  ctx.font = `${hs}px ${AF}`;
  const heads = wrap(head + step, inner, 3); // fenêtre étroite : l'en-tête passe à la ligne
  ctx.font = 'bold 22px system-ui';
  const title = wrap(typeof m.text === 'string' ? m.text : '', inner, 3),
    parts = m.hint ? keyParts(m.hint) : [],
    hintH = parts.length ? hintLines(parts, tx, 0, inner, 16, false) : 0,
    useParts = m.use ? keyParts(m.use.hint) : null,
    meta = (target && target.dist != null) || time > 0;
  const h =
    14 +
    heads.length * 22 +
    2 +
    title.length * 27 +
    (hintH ? hintH + 4 : 0) +
    (m.gauge ? 34 : 0) +
    (useParts ? 40 : 0) +
    (meta ? 34 : 0) +
    12;
  ctx.fillStyle = PANEL;
  rrPath(x, y, w, h, 12);
  ctx.fill();
  panelBottom = y + h;

  let cy = y + 14;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  otext(heads[0], tx, cy + 10, `${hs}px ${AF}`, YELLOW);
  for (const line of heads.slice(1)) otext(line, tx, (cy += 22) + 10, `${hs}px ${AF}`, YELLOW);
  cy += 26;
  for (const line of title) {
    otext(line, tx, cy + 13, 'bold 22px system-ui', '#fff');
    cy += 27;
  }
  if (hintH) {
    hintLines(parts, tx, cy, inner, 16, true);
    cy += hintH + 4;
  }
  if (m.gauge) {
    const v = m.gauge.value;
    ctx.textAlign = 'left'; // les touches dessinées l'ont centré
    ctx.textBaseline = 'middle';
    otext(m.gauge.label, tx, cy + 8, '700 13px system-ui', '#cfd3dc');
    gauge(tx, cy + 18, inner, v, v > 0.7 ? '#ff5a4f' : YELLOW);
    cy += 34;
  }
  if (useParts) {
    hintLines(useParts, tx, cy, inner, 14, true);
    gauge(tx, cy + 26, inner, m.use.progress, '#5ee08a');
    cy += 40;
  }
  if (meta) {
    cy += 18;
    let mx = tx;
    const big = `bold ${inner < 220 ? 17 : 22}px system-ui`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (target && target.dist != null) {
      const d = `📍 ${distText(target.dist)}`;
      otext(d, mx, cy, big, YELLOW);
      mx += ctx.measureText(d).width + 20;
    }
    if (time > 0) otext(`⏱ ${timeText(time)}`, mx, cy, big, time < 30 * 60 ? '#ff8a80' : '#fff');
  }
}

/* ---------- repères ---------- */

/** Zone libre pour un repère : ni sur le panneau, ni sur la minimap, ni sous les répliques. */
function place(p) {
  const at = edgePoint(p, W, H, { l: 60, r: 60, t: 80, b: 190 });
  if (at.x < PANEL_W + 50 && at.y < panelBottom + 50) at.y = panelBottom + 50;
  if (at.x < 260 && at.y > H - 270) at.y = H - 270;
  return at;
}

function arrowHead(x, y, a, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(r + 13, 0);
  ctx.lineTo(r + 3, -9);
  ctx.lineTo(r + 3, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function pill(x, y, text, color, font = 'bold 16px system-ui') {
  ctx.font = font;
  const w = ctx.measureText(text).width + 20,
    x0 = clamp(x - w / 2, 6, W - w - 6);
  ctx.fillStyle = 'rgba(10,12,18,.82)';
  rrPath(x0, y - 12, w, 25, 12);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x0 + w / 2, y + 1);
}

/** Destination de l'étape : pastille avec son nom et les mètres, au bord quand elle est hors champ. */
function drawDestination(t, emoji) {
  const at = place(project(t.x, 44, t.y));
  if (at.off) arrowHead(at.x, at.y, at.angle, 22, YELLOW);
  ctx.fillStyle = YELLOW;
  circ(at.x, at.y, 22);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 22, 0, TAU);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '22px system-ui';
  ctx.fillStyle = '#111';
  ctx.fillText(emoji, at.x, at.y + 1);
  const text = [t.label, t.dist == null ? '' : distText(t.dist)].filter(Boolean).join(' · ');
  if (text) pill(at.x, at.y + 42, text, YELLOW);
}

const MARK = {
  foe: { color: '#ef4135', height: 40, edge: false },
  ally: { color: '#36a2f0', height: 40, edge: true },
  prop: { color: YELLOW, height: 22, edge: false },
  target: { color: YELLOW, height: 40, edge: true },
};
function markIcon(kind, x, y, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (kind === 'foe') {
    ctx.moveTo(x - 9, y - 9);
    ctx.lineTo(x + 9, y - 9);
    ctx.lineTo(x, y + 7);
    ctx.closePath();
  } else if (kind === 'prop') {
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x + 8, y);
    ctx.lineTo(x, y + 9);
    ctx.lineTo(x - 8, y);
    ctx.closePath();
  } else ctx.arc(x, y, 9, 0, TAU);
  ctx.fill();
  ctx.stroke();
  if (kind === 'ally' || kind === 'target') {
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 13px system-ui';
    ctx.fillText(kind === 'ally' ? '+' : '!', x, y + 1);
  }
}

/** Ennemis, alliés et objets de la mission, avec leur barre de vie. */
function drawMarks(markers, target) {
  const P = pp();
  for (const k of markers) {
    const style = MARK[k.kind] ?? MARK.target;
    // déjà montré par la pastille de destination
    if (k.kind === 'target' && target && hyp(k.x - target.x, k.y - target.y) < 30) continue;
    if (!style.edge && hyp(k.x - P.x, k.y - P.y) > 1800) continue;
    const q = project(k.x, style.height, k.y);
    let at = q;
    if (!q.ok) {
      if (!style.edge) continue;
      at = place(q);
      if (at.off) arrowHead(at.x, at.y, at.angle, 8, style.color);
    }
    markIcon(k.kind, at.x, at.y, style.color);
    if (k.hp != null) {
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      rrPath(at.x - 19, at.y + 12, 38, 7, 3);
      ctx.fill();
      ctx.fillStyle = k.kind === 'foe' ? '#ff5a4f' : k.hp < 0.35 ? '#ffb000' : '#5ee08a';
      rrPath(at.x - 17, at.y + 14, 34 * clamp(k.hp, 0, 1), 3, 1.5);
      ctx.fill();
    }
  }
}

/** Nom des personnages de mission, de près (leurs phrases sont des bulles de passants). */
function drawNames() {
  const P = pp();
  for (const f of missionMarkers(player)) {
    if (hyp(f.x - P.x, f.y - P.y) > 260) continue;
    const q = project(f.x, 38, f.y);
    if (q.ok) pill(q.x, q.y - 24, `${f.emoji} ${f.name}`, light(f.color), 'bold 13px system-ui');
  }
}

/** Repères posés sur la ville, sous le reste du HUD. */
function drawStoryMarks() {
  if (S.over) return;
  drawNames();
  const m = player.mission;
  if (!m) return;
  const target = missionTarget();
  drawMarks(m.markers ?? [], target);
  if (target) drawDestination(target, storyOf(m.story)?.emoji ?? '📍');
}

/* ---------- bandeau ---------- */

function drawBanner() {
  const b = storyView.banner,
    m = player.mission;
  if (!b || !m || S.over) return;
  const a = Math.min(1, (180 - b.age) / 25),
    sc = 1 + Math.max(0, (12 - b.age) / 12) * 0.3,
    y = Math.max(200, H * 0.23);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(W / 2, y);
  ctx.scale(sc, sc);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  otext('NOUVELLE ÉTAPE', 0, 0, `${W < 640 ? 32 : 46}px ${AF}`, YELLOW, '#000', 8);
  ctx.font = 'bold 20px system-ui';
  wrap(typeof m.text === 'string' ? m.text : '', Math.min(640, W - 40), 2).forEach((line, i) =>
    otext(line, 0, 40 + i * 25, 'bold 20px system-ui', '#fff', '#000', 5),
  );
  ctx.restore();
}

/* ---------- répliques et choix ---------- */

/** Place de la boîte : centrée, ou poussée à gauche de `right` (bord du téléphone sorti). */
function bottomBox(right) {
  const w = Math.min(640, right - 40, W > 900 ? W - 480 : Infinity);
  return { w, x: Math.min((W - w) / 2, right - w - 12) };
}

/** Réplique en cours, en bas. Renvoie le haut de sa boîte. */
function drawLine(line, { x, w }, bottom) {
  const said = line.kind === 'news' || /^[«"]/.test(line.text) ? line.text : `« ${line.text} »`;
  ctx.font = '500 18px system-ui';
  const lines = wrap(said, w - 118, 4),
    h = Math.max(94, 46 + lines.length * 26),
    y = bottom - h;
  ctx.fillStyle = 'rgba(16,17,24,.92)';
  rrPath(x, y, w, h, 14);
  ctx.fill();
  const color = /^#[0-9a-f]{6}$/i.test(line.color) ? line.color : '#666a75';
  ctx.fillStyle = color;
  circ(x + 50, y + 47, 31);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x + 50, y + 47, 31, 0, TAU);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '32px system-ui';
  ctx.fillStyle = '#fff';
  ctx.fillText(line.emoji ?? '💬', x + 50, y + 49);
  ctx.textAlign = 'left';
  ctx.fillStyle = light(color);
  ctx.font = 'bold 16px system-ui';
  ctx.fillText(`${line.name ?? ''}${{ sms: ' 💬 SMS', call: ' 📞 Appel' }[line.kind] || ''}`, x + 98, y + 24);
  ctx.fillStyle = '#fff';
  ctx.font = '500 18px system-ui';
  lines.forEach((l, i) => ctx.fillText(l, x + 98, y + 50 + i * 26));
  return y;
}

/**
 * Choix d'un dialogue : touches 1, 2, 3, souris ou croix de la manette. Celui du meneur (c.wait) se lit sans
 * touches chez ses équipiers. Renvoie le haut de sa boîte.
 */
function drawChoice(c, { x, w }, bottom) {
  const left = c.time > 0 ? ` (${Math.ceil(c.time / 60)} s)` : '';
  ctx.font = 'bold 17px system-ui';
  const prompt = wrap(
      c.wait ? `${c.wait} choisit${left} : ${c.prompt ?? ''}` : `${c.prompt ?? ''}${left}`,
      w - 36,
      3,
    ),
    h = 24 + prompt.length * 24 + c.options.length * 44 + 4,
    y = bottom - h;
  ctx.fillStyle = 'rgba(16,17,24,.94)';
  rrPath(x, y, w, h, 14);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  prompt.forEach((l, i) => otext(l, x + 18, y + 24 + i * 24, 'bold 17px system-ui', YELLOW));
  const keys = choiceButtons(c.options.length);
  c.options.forEach((o, i) => {
    const r = { x: x + 12, y: y + 20 + prompt.length * 24 + i * 44, w: w - 24, h: 38, i },
      hot = mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h;
    if (!c.wait) choiceRects.push(r);
    ctx.fillStyle = hot && !c.wait ? 'rgba(255,210,63,.28)' : 'rgba(255,255,255,.08)';
    rrPath(r.x, r.y, r.w, r.h, 9);
    ctx.fill();
    const key = gamepad.on ? padLabel(keys[i]) : String(i + 1);
    const kw = c.wait ? 0 : keycap(r.x + 8, r.y + r.h / 2, key, 16);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = '600 16px system-ui';
    ctx.fillText(wrap(o.label, r.w - kw - 30, 1)[0], r.x + kw + 18, r.y + r.h / 2 + 1);
  });
  return y;
}

/** Option du choix sous le point (x, y), ou -1. */
function choiceAt(x, y) {
  const r = choiceRects.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
  return r ? r.i : -1;
}

/**
 * Répliques et choix, empilés en bas, au-dessus de la minimap (`map`) et du compte-tours (`dial`, en voiture)
 * quand la fenêtre est trop étroite pour les mettre entre les deux, et à gauche de `right`. Renvoie le haut de
 * la pile (H s'il n'y a rien), pour que les indices du HUD passent au-dessus.
 */
function drawDialogue(map, dial, right) {
  choiceRects = [];
  if (S.over) return H;
  const box = bottomBox(right),
    c = choice() || othersChoice(),
    line = storyView.line;
  let top = dialogueBottom(W, H, box.x, box.w, map, dial);
  if (line) top = drawLine(line, box, top) - 10;
  if (c) top = drawChoice(c, box, top) - 10;
  return line || c ? top : H;
}

/** Barre d'une action E maintenue (couper le froid...), sous son indice. */
function drawUseBar(y) {
  const p = player.mission?.use?.progress;
  if (p > 0) gauge(W / 2 - 110, y, 220, p, '#5ee08a');
}

export { choiceAt, drawBanner, drawDialogue, drawStoryMarks, drawStoryPanel, drawUseBar, light, wrap };
