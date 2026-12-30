// Rendu d'une frame : 3D puis surcouche 2D (bulles, textes, HUD).
import { DPR, H, W, ctx } from '../core/canvas.js';
import { breathe, progress } from '../core/loading.js';
import { S, player } from '../core/state.js';
import { AF, otext, rrPath } from './draw2d.js';
import { drawHUD } from './hud.js';
import { cam3D, occlude, project } from './three/camera.js';
import { camLook, camera, renderer, sun } from './three/engine.js';
import { sync3D } from './three/entities3d.js';
import { drawWheel } from '../ui/wheel.js';
import { syncGps3D } from './three/gps3d.js';
import { drawBigMap } from '../ui/bigmap.js';
import { gpuBegin, gpuEnd, recordRenderInfo, recordTimes, qualityLabel, stats } from './quality.js';
import { dateText } from '../systems/daynight.js';
import { compileScene, renderPost } from './three/postfx.js';
import { remotes } from '../net/client.js';
import { updateSky } from './three/sky.js';
import { updateDayNight } from './three/daynight.js';
import { cullStatic } from './three/nearOnly.js';
import { syncHomes } from './three/home3d.js';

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
/** Met la scène à jour d'après la partie, avant de la dessiner. */
function syncScene() {
  syncGps3D();
  syncHomes(camera.position.y);
  updateDayNight(); // avant cam3D, qui place le soleil selon SUN_DIR
  cam3D();
  camera.updateMatrixWorld();
  sync3D(); // après la caméra : véhicules et personnages hors champ sont écartés d'après elle
  cullStatic(camera.position.x, camera.position.z);
  occlude();
  updateSky();
}
/** Pendant le chargement : prépare les shaders et envoie la ville à la carte graphique. */
async function warmUp() {
  syncScene();
  await compileScene();
  progress('shaders', 0.6);
  for (let i = 0; i < 3; i++) {
    render();
    progress('shaders', 0.7 + i * 0.1);
    await breathe();
  }
}
let frameNo = 0;
function render() {
  // carte d'ombres une image sur deux : le décor ne bouge pas, seules les ombres des voitures ont une image de retard
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = !sun.shadow.map || (sun.shadow.intensity > 0 && (frameNo++ & 1) === 0);
  const t0 = performance.now();
  renderer.info.reset();
  const q = gpuBegin();
  syncScene();
  renderPost();
  gpuEnd(q);
  recordRenderInfo();
  const t1 = performance.now();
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
  drawBigMap();
  recordTimes(stats.updNow || 0, t1 - t0, performance.now() - t1);
  drawPerfOverlay();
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

/** Mode debug (F3) : images par seconde, temps CPU et GPU, appels de dessin, mémoire, entités. */
function drawPerfOverlay() {
  if (!stats.visible) return;
  const info = renderer.info,
    gl = renderer.getContext(),
    heap = performance.memory?.usedJSHeapSize,
    cops = S.peds.reduce((n, p) => n + (p.type === 'cop' || p.type === 'crs'), 0),
    ms = (v) => v.toFixed(1);
  const lines = [
    ['DEBUG · F3', '#ffd23f'],
    [
      `${stats.fps.toFixed(0)} i/s · ${ms(stats.ms)} ms · pire ${ms(stats.worst)} ms`,
      stats.fps < 40 ? '#ff8a80' : '#7fe08a',
    ],
    [`CPU  jeu ${ms(stats.upd)} · 3D ${ms(stats.r3d)} · 2D ${ms(stats.r2d)} ms`],
    [stats.gpu === null ? 'GPU  n/d (navigateur)' : `GPU  ${ms(stats.gpu)} ms (rendu 3D)`],
    [
      `${stats.calls} appels · ${(stats.triangles / 1000).toFixed(0)} k triangles`,
      stats.calls > 160 ? '#ff8a80' : null,
    ],
    [`${info.programs.length} shaders · ${info.memory.geometries} géom. · ${info.memory.textures} textures`],
    [`${qualityLabel()} · ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`],
    [`Voitures ${S.cars.length} · passants ${S.peds.length} · flics ${cops}`],
    [`Effets ${S.parts.length} · débris ${S.debris.length} · objets ${S.pickups.length}`],
    [`${heap ? `JS ${(heap / 1048576).toFixed(0)} Mo · ` : ''}x ${player.x | 0} y ${player.y | 0}`],
    [`${dateText(S.day, S.clock)}${S.event ? ' · ' + S.event.name : ''}`],
  ];
  const x = 16,
    y = 124,
    w = 290,
    gh = 46,
    h = lines.length * 16 + gh + 22;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,.72)';
  rrPath(x, y, w, h, 8);
  ctx.fill();
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach(([l, c], i) => {
    ctx.fillStyle = c || '#e8e8e8';
    ctx.fillText(l, x + 10, y + 8 + i * 16);
  });
  // durée des dernières images : repères à 60 et 30 i/s
  const gy = y + h - gh - 8,
    n = stats.hist.length,
    bw = (w - 20) / n,
    k = gh / 50;
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  ctx.fillRect(x + 10, gy, w - 20, gh);
  for (let i = 0; i < n; i++) {
    const v = stats.hist[(stats.histI + i) % n];
    ctx.fillStyle = v > 33.4 ? '#ff6b6b' : v > 17.5 ? '#ffd23f' : '#7fe08a';
    const bh = Math.min(gh, v * k);
    ctx.fillRect(x + 10 + i * bw, gy + gh - bh, Math.max(1, bw - 0.3), bh);
  }
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.fillRect(x + 10, gy + gh - 16.7 * k, w - 20, 1);
  ctx.fillRect(x + 10, gy + gh - 33.3 * k, w - 20, 1);
}

export { render, warmUp };
