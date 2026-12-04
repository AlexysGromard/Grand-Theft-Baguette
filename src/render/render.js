// Rendu d'une frame : 3D puis surcouche 2D (bulles, textes, HUD).
import { DPR, H, W, ctx } from '../core/canvas.js';
import { S } from '../core/state.js';
import { AF, otext, rrPath } from './draw2d.js';
import { drawHUD } from './hud.js';
import { cam3D, occlude, project } from './three/camera.js';
import { camLook, renderer } from './three/engine.js';
import { sync3D } from './three/entities3d.js';
import { drawWheel } from '../ui/wheel.js';
import { syncGps3D } from './three/gps3d.js';
import { drawBigMap } from '../ui/bigmap.js';
import { recordRenderInfo, qualityLabel, stats } from './quality.js';
import { renderPost } from './three/postfx.js';
import { remotes } from '../net/client.js';
import { updateSky } from './three/sky.js';

function bubbleS(x, y, s, col) {
  ctx.font = 'bold 12px system-ui';
  const w = ctx.measureText(s).width + 14;
  ctx.fillStyle = col || '#fff';
  rrPath(x - w / 2, y - 22, w, 19, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 3.5);
  ctx.lineTo(x + 5, y - 3.5);
  ctx.lineTo(x, y + 3);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y - 12);
}
function render() {
  sync3D();
  syncGps3D();
  cam3D();
  occlude();
  updateSky();
  renderer.info.reset();
  renderPost();
  recordRenderInfo();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const near = (o) => Math.abs(o.x - camLook.x) < 700 && Math.abs(o.y - camLook.z) < 700;
  for (const p of S.peds)
    if (p.sayT > 0 && p.say && near(p)) {
      const q = project(p.x, p.sign && p.state === 'march' ? 46 : 30, p.y);
      if (q.ok)
        bubbleS(
          q.x,
          q.y,
          p.say,
          p.type === 'manif' ? '#ffe0d6' : p.type === 'crs' || p.type === 'cop' ? '#d6e4ff' : '#fff',
        );
    }
  for (const c of S.cars)
    if (c.sayT > 0 && c.say && near(c)) {
      const q = project(c.x, 28, c.y);
      if (q.ok) bubbleS(q.x, q.y, c.say, '#fff7c2');
    }
  drawNames();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of S.texts) {
    const q = project(t.x, 24 + (60 - t.life) * 0.6, t.y);
    if (!q.ok) continue;
    ctx.globalAlpha = Math.min(1, t.life / 20);
    otext(t.s, q.x, q.y, `${t.size + 4}px ${AF}`, t.c, '#000', 4);
  }
  ctx.globalAlpha = 1;
  drawHUD();
  drawWheel();
  drawPerfOverlay();
  drawBigMap();
}

/** Pseudo au-dessus de chaque joueur en ligne, plus petit quand il est loin. */
function drawNames() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const r of remotes.values()) {
    const s = r.view;
    if (!s) continue;
    const d = Math.hypot(s.x - camLook.x, s.y - camLook.z);
    if (d > 1600) continue;
    const q = project(s.x, r.car ? 34 : 32, s.y);
    if (!q.ok) continue;
    const size = Math.round(Math.max(11, 16 - d / 200));
    otext(r.name, q.x, q.y - 10, `${size}px ${AF}`, r.color, '#000', 4);
  }
}

/** Compteur de performances (F3). */
function drawPerfOverlay() {
  if (!stats.visible) return;
  const lines = [
    `${stats.fps.toFixed(0)} i/s · ${stats.ms.toFixed(1)} ms`,
    `${stats.calls} appels de dessin`,
    `${(stats.triangles / 1000).toFixed(0)} k triangles`,
    `Qualité : ${qualityLabel()}`,
  ];
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,.7)';
  rrPath(16, H - 316, 190, 84, 8);
  ctx.fill();
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = stats.fps < 40 ? '#ff8a80' : '#7fe08a';
  lines.forEach((l, i) => {
    ctx.fillText(l, 26, H - 306 + i * 17);
    ctx.fillStyle = '#e8e8e8';
  });
}

export { render };
