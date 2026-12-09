// Dessin 2D du plan de la ville (sert de texture au sol 3D et aux toits).
import { ctx } from '../core/canvas.js';
import { TAU, mulberry } from '../core/utils.js';
import { HALF_ROAD, LANE, NB, NR, RC, WORLD } from '../world/layout.js';
import { blocks } from '../world/city.js';
import {
  AXIS,
  DIPS,
  DIP_HALF,
  LANES,
  LOOP,
  MEDIAN,
  RAMP_HALF,
  RAMP_PTS,
  ROAD,
  WALL0,
  WALL1,
  ringPoint,
  toWorld,
} from '../world/periph.js';
import { AVENUE, AV_HALF, AV_ROAD, ETOILE_C, ISLAND, RING_R, RO } from '../world/etoile.js';
import { PEDESTRIAN, pedestrianRect, roadOpen } from '../world/roads.js';
import { BRIDGES, RIVER, SEINE_ROW } from '../world/seine.js';
import { RADARS, ROUNDS, SHOPSTYLE } from '../world/places.js';

/* ================= RENDU ================= */
function rrPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function circ(x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
function otext(s, x, y, font, fill, stroke, lw) {
  ctx.font = font;
  ctx.lineJoin = 'round';
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 4;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
}
const AF = '"Anton",Impact,"Arial Black",sans-serif';
function drawTree(x, y, r) {
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  circ(x + 5, y + 6, r);
  ctx.fillStyle = '#3f7a35';
  circ(x, y, r);
  ctx.fillStyle = '#57963f';
  circ(x - r * 0.25, y - r * 0.25, r * 0.65);
  ctx.fillStyle = '#6fae4f';
  circ(x - r * 0.35, y - r * 0.4, r * 0.3);
}
function drawHausRoof(b, roof) {
  const I = b.in,
    w = I.x1 - I.x0,
    h = I.y1 - I.y0,
    cI = 110;
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(I.x0 + 9, I.y0 + 9, w, h);
  ctx.fillStyle = '#d9c8a5';
  ctx.fillRect(I.x0, I.y0, w, h);
  ctx.fillStyle = roof;
  ctx.fillRect(I.x0 + 6, I.y0 + 6, w - 12, h - 12);
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(I.x0 + 58, I.y0 + 58, w - 116, h - 116);
  ctx.fillStyle = '#d9c8a5';
  ctx.fillRect(I.x0 + cI - 6, I.y0 + cI - 6, w - 2 * cI + 12, h - 2 * cI + 12);
  ctx.fillStyle = '#c4b596';
  ctx.fillRect(I.x0 + cI, I.y0 + cI, w - 2 * cI, h - 2 * cI);
  ctx.strokeStyle = 'rgba(0,0,0,.08)';
  ctx.lineWidth = 1;
  for (let x = I.x0 + cI + 20; x < I.x1 - cI; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, I.y0 + cI);
    ctx.lineTo(x, I.y1 - cI);
    ctx.stroke();
  }
  drawTree((I.x0 + I.x1) / 2, (I.y0 + I.y1) / 2, 30);
  ctx.strokeStyle = 'rgba(0,0,0,.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [x, y] of b.cuts) {
    ctx.moveTo(x, I.y0 + 6);
    ctx.lineTo(x, I.y0 + cI - 6);
    ctx.moveTo(x, I.y1 - cI + 6);
    ctx.lineTo(x, I.y1 - 6);
    ctx.moveTo(I.x0 + 6, y);
    ctx.lineTo(I.x0 + cI - 6, y);
    ctx.moveTo(I.x1 - cI + 6, y);
    ctx.lineTo(I.x1 - 6, y);
  }
  ctx.stroke();
  for (const [x, y, big] of b.chim) {
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(x - 2, y, big ? 12 : 9, 7);
    ctx.fillStyle = '#a5553b';
    ctx.fillRect(x - 4, y - 3, big ? 12 : 9, 7);
    ctx.fillStyle = '#5b2c1e';
    ctx.fillRect(x - 2, y - 1, 2, 2);
    ctx.fillRect(x + 2, y - 1, 2, 2);
    if (big) ctx.fillRect(x + 5, y - 1, 2, 2);
  }
}
// détails du sol : tirages déterministes (même carte à chaque chargement)
// tirages du décor peint au sol ; remis à zéro avant chaque dessin pour que les tuiles se raccordent
let gSeed = mulberry(4242);
const GR = () => gSeed();
function resetGroundRng() {
  gSeed = mulberry(4242);
}

/** Trottoir : dalles, bordure en pierre claire côté rue. */
function drawSidewalk(b) {
  const I = b.in;
  ctx.fillStyle = '#bab5aa';
  ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  // joints des dalles, perpendiculaires à la rue
  ctx.strokeStyle = 'rgba(0,0,0,.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = b.x0 + 26; x < b.x1; x += 26) {
    ctx.moveTo(x, b.y0);
    ctx.lineTo(x, I.y0);
    ctx.moveTo(x, I.y1);
    ctx.lineTo(x, b.y1);
  }
  for (let y = b.y0 + 26; y < b.y1; y += 26) {
    ctx.moveTo(b.x0, y);
    ctx.lineTo(I.x0, y);
    ctx.moveTo(I.x1, y);
    ctx.lineTo(b.x1, y);
  }
  ctx.stroke();
  // bordure : bande de pierre claire, puis l'arête sombre du caniveau
  ctx.strokeStyle = '#d6d0c3';
  ctx.lineWidth = 5;
  ctx.strokeRect(b.x0 + 4.5, b.y0 + 4.5, b.x1 - b.x0 - 9, b.y1 - b.y0 - 9);
  ctx.strokeStyle = '#8c877d';
  ctx.lineWidth = 2;
  ctx.strokeRect(b.x0 + 1, b.y0 + 1, b.x1 - b.x0 - 2, b.y1 - b.y0 - 2);
}

/** Rues : taches d'asphalte, caniveaux, bouches d'égout (dessiné une fois dans la texture du sol). */
function drawStreetDetails() {
  for (let k = 0; k < NR; k++)
    for (let sg = 0; sg < NB; sg++)
      for (const horiz of [true, false]) {
        if (horiz ? !roadOpen(sg, k, sg + 1, k) : !roadOpen(k, sg, k, sg + 1)) continue;
        // tronçon de rue entre deux carrefours ; (along, across) -> (x, y)
        const a0 = RC(sg) + HALF_ROAD,
          a1 = RC(sg + 1) - HALF_ROAD,
          c = RC(k);
        const pt = (along, across) => (horiz ? [along, c + across] : [c + across, along]);
        for (let i = 0; i < 7; i++) {
          const [x, y] = pt(a0 + GR() * (a1 - a0), (GR() - 0.5) * HALF_ROAD * 1.6);
          ctx.fillStyle = GR() < 0.6 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.04)';
          ctx.beginPath();
          const r1 = 18 + GR() * 40,
            r2 = 7 + GR() * 14;
          ctx.ellipse(x, y, horiz ? r1 : r2, horiz ? r2 : r1, 0, 0, TAU);
          ctx.fill();
        }
        // caniveaux le long des trottoirs
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        for (const s of [-1, 1]) {
          const [x, y] = pt(a0, s * (HALF_ROAD - 4));
          if (horiz) ctx.fillRect(x, y - 1.5, a1 - a0, 3);
          else ctx.fillRect(x - 1.5, y, 3, a1 - a0);
        }
        // deux bouches d'égout sur les voies
        for (let i = 0; i < 2; i++) {
          const [x, y] = pt(a0 + 60 + GR() * (a1 - a0 - 120), (GR() < 0.5 ? -1 : 1) * LANE);
          ctx.fillStyle = '#2e2f33';
          circ(x, y, 5.5);
          ctx.strokeStyle = '#5a5c62';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, 5.5, 0, TAU);
          ctx.moveTo(x - 4, y);
          ctx.lineTo(x + 4, y);
          ctx.moveTo(x, y - 4);
          ctx.lineTo(x, y + 4);
          ctx.stroke();
        }
      }
}

/** Pavés en rangées décalées, teintes légèrement variées. */
function drawPaves(x0, y0, x1, y1) {
  ctx.fillStyle = '#bdb4a2';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  const PAVES = ['#d6cfbf', '#d1c9b8', '#dbd4c5', '#cec5b2'];
  for (let y = y0, row = 0; y < y1; y += 7, row++)
    for (let x = x0 - (row % 2) * 6; x < x1; x += 12) {
      ctx.fillStyle = PAVES[Math.floor(GR() * PAVES.length)];
      ctx.fillRect(Math.max(x, x0), y, Math.min(11, x1 - x), Math.min(6, y1 - y));
    }
}

/** Quais et tabliers des ponts, peints avant le marquage des rues. */
function drawQuays() {
  const qy0 = RC(SEINE_ROW) + HALF_ROAD,
    qy1 = RC(SEINE_ROW + 1) - HALF_ROAD;
  for (const [y0, y1] of [
    [qy0, RIVER.y0],
    [RIVER.y1, qy1],
  ]) {
    ctx.fillStyle = '#bab5aa';
    ctx.fillRect(-200, y0, WORLD + 400, y1 - y0);
    ctx.fillStyle = '#d6d0c3'; // bordure côté rue
    ctx.fillRect(-200, y0 === qy0 ? y0 : y1 - 5, WORLD + 400, 5);
  }
  for (const br of BRIDGES) {
    if (br.kind === 'periph') continue; // peint avec le périph
    if (br.cars) {
      ctx.fillStyle = '#bab5aa';
      ctx.fillRect(br.x - br.half, qy0, 2 * br.half, qy1 - qy0);
      ctx.fillStyle = '#3c3d42';
      ctx.fillRect(br.x - HALF_ROAD, qy0, 2 * HALF_ROAD, qy1 - qy0);
    } else drawPaves(br.x - br.half, RIVER.y0, br.x + br.half, RIVER.y1);
  }
}

// points de l'anneau, calculés une fois par décalage (le sol est dessiné en plusieurs tuiles)
const STEP = 8,
  RING_PTS = new Map();
function ringPts(off) {
  if (!RING_PTS.has(off)) {
    const pts = [];
    for (let s = 0; s <= LOOP; s += STEP) pts.push(ringPoint(s, off));
    RING_PTS.set(off, pts);
  }
  return RING_PTS.get(off);
}

/** Le périphérique : talus, chaussée, marquages et losanges de la voie de covoiturage. */
function drawPeriph() {
  const { x0, y0, x1, y1 } = AXIS;
  ctx.fillStyle = '#6f8f4f';
  for (const row of blocks)
    for (const b of row) if (b.type === 'periph') ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  // les rues qui butaient sur le périph s'arrêtent au boulevard : de l'herbe à la place
  for (const row of blocks)
    for (const b of row) for (const r of b.talus || []) ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  // chaussée (bandes droites ; les coins sont des carrés que les voies traversent en courbe)
  for (const [w, c] of [
    [WALL1, '#8d8a83'], // bas-côtés jusqu'aux glissières
    [ROAD, '#3a3b40'],
  ]) {
    ctx.fillStyle = c;
    ctx.fillRect(x0 - w, y0 - w, x1 - x0 + 2 * w, 2 * w);
    ctx.fillRect(x0 - w, y1 - w, x1 - x0 + 2 * w, 2 * w);
    ctx.fillRect(x0 - w, y0 - w, 2 * w, y1 - y0 + 2 * w);
    ctx.fillRect(x1 - w, y0 - w, 2 * w, y1 - y0 + 2 * w);
  }
  // marquages le long de l'anneau : lignes de rive continues, séparations de voies en tirets
  const along = (off, dash, gap, width) => {
    const pts = ringPts(off);
    ctx.beginPath();
    for (let i = 0; i < pts.length - 1; i++) {
      if (dash && (i * STEP) % (dash + gap) > dash) continue;
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    }
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  for (const sg of [-1, 1]) {
    along(sg * (ROAD - 5), 0, 0, 3);
    along(sg * (MEDIAN + 6), 0, 0, 3);
    for (const k of [0, 1]) along(sg * (LANES[k] + 20), 24, 30, 3);
  }
  drawRamps(ctx);
  // losanges de la voie réservée au covoiturage (la plus proche du terre-plein)
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const sg of [-1, 1])
    for (let s = 0; s < LOOP; s += 260) {
      const p = ringPoint(s, sg * LANES[0]);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(0, -7);
      ctx.lineTo(22, 0);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  // aux portes, l'avenue passe sur un pont : sa chaussée recouvre le périph et le bout des bretelles
  ctx.fillStyle = '#3c3d42';
  for (const f of DIPS) {
    const [x0, y0] = toWorld(f, -HALF_ROAD, -2 * WALL1),
      [x1, y1] = toWorld(f, HALF_ROAD, 2 * WALL1);
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  }
}

/** Bretelles du périph : bas-côtés, chaussée et lignes de rive (aussi sur la minimap). */
function drawRamps(g, edge = '#8d8a83', road = '#3a3b40') {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [w, c] of [
    [2 * RAMP_HALF + 8, edge],
    [2 * RAMP_HALF - 4, road],
  ]) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    for (const pts of RAMP_PTS) {
      g.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts) g.lineTo(x, y);
    }
    g.stroke();
  }
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
}
/** Descentes de la tranchée, sous chaque porte : le sol s'y ouvre sur la chaussée en contrebas (rendu 3D). */
function cutDips() {
  for (const f of DIPS)
    for (const s of [-1, 1]) {
      const [x0, y0] = toWorld(f, s * HALF_ROAD, -WALL0),
        [x1, y1] = toWorld(f, s * DIP_HALF, WALL0);
      ctx.clearRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    }
}

/** Place de l'Étoile et Champs-Élysées : anneau, terre-plein en étoile, voies et trottoirs plantés. */
function drawEtoile() {
  const { x, y } = ETOILE_C,
    xe = RC(AVENUE.i1) - HALF_ROAD;
  // avenue : chaussée large, trottoirs plantés de part et d'autre
  // trottoirs coupés aux carrefours avec les rues qui traversent l'avenue
  ctx.fillStyle = '#bab5aa';
  for (let k = AVENUE.i0; k < AVENUE.i1; k++) {
    const a = Math.max(x, RC(k) + HALF_ROAD),
      b = RC(k + 1) - HALF_ROAD;
    for (const s of [-1, 1]) ctx.fillRect(a, s < 0 ? y - AV_HALF : y + AV_ROAD, b - a, AV_HALF - AV_ROAD);
  }
  ctx.fillStyle = '#3c3d42';
  ctx.fillRect(x, y - AV_ROAD, xe - x, 2 * AV_ROAD);
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  for (let ax = x + RO + 20; ax < xe - 20; ax += 38) {
    for (const o of [-100, -50, 50, 100]) ctx.fillRect(ax, y + o - 1.5, 20, 3);
  }
  ctx.fillRect(x + RO, y - 5, xe - x - RO, 3); // double ligne au milieu
  ctx.fillRect(x + RO, y + 2, xe - x - RO, 3);
  // place : grand rond d'asphalte, lignes de l'anneau
  ctx.fillStyle = '#3c3d42';
  circ(x, y, RO);
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 18]);
  ctx.beginPath();
  ctx.arc(x, y, RING_R, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, RO - 6, 0, TAU);
  ctx.stroke();
  // terre-plein pavé, rayons de l'étoile
  ctx.fillStyle = '#cfc6b3';
  circ(x, y, ISLAND);
  ctx.strokeStyle = '#b3aa96';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let k = 0; k < 12; k++) {
    const t = (k / 12) * TAU;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(t) * ISLAND, y + Math.sin(t) * ISLAND);
  }
  ctx.stroke();
}

/** Rues piétonnes : pavées d'un trottoir à l'autre, sans marquage. */
function drawPedestrian() {
  for (const e of PEDESTRIAN) {
    const r = pedestrianRect(e);
    drawPaves(r.x0, r.y0, r.x1, r.y1);
  }
}

/** La Seine : un trou dans le sol, l'eau coule plus bas (en 3D). */
function cutRiver() {
  let x = -200;
  for (const br of [...BRIDGES].sort((a, b) => a.x - b.x)) {
    ctx.clearRect(x, RIVER.y0, br.x - br.half - x, RIVER.y1 - RIVER.y0);
    x = br.x + br.half;
  }
  ctx.clearRect(x, RIVER.y0, WORLD + 200 - x, RIVER.y1 - RIVER.y0);
}

function drawBlock(b) {
  drawSidewalk(b);
  const I = b.in,
    w = I.x1 - I.x0,
    h = I.y1 - I.y0,
    cx = (I.x0 + I.x1) / 2,
    cy = (I.y0 + I.y1) / 2;
  if (b.type === 'haus') drawHausRoof(b, b.roof);
  else if (b.type === 'hopital') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(I.x0 + 9, I.y0 + 9, w, h);
    ctx.fillStyle = '#e9ecef';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#d3d8dc';
    ctx.fillRect(I.x0 + 14, I.y0 + 14, w - 28, h - 28);
    ctx.fillStyle = '#d63031';
    ctx.fillRect(cx - 70, cy - 22, 140, 44);
    ctx.fillRect(cx - 22, cy - 70, 44, 140);
    ctx.fillStyle = '#9aa3aa';
    circ(I.x0 + 110, I.y0 + 110, 48);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(I.x0 + 110, I.y0 + 110, 40, 0, TAU);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext('H', I.x0 + 110, I.y0 + 112, '50px ' + AF, '#fff');
    otext('HÔPITAL SAINTE-BAGUETTE', cx, I.y1 - 50, '30px ' + AF, '#d63031');
  } else if (b.type === 'police') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(I.x0 + 9, I.y0 + 9, w, h);
    ctx.fillStyle = '#4b5d82';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#56698f';
    ctx.fillRect(I.x0 + 16, I.y0 + 16, w - 32, h - 32);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext('COMMISSARIAT', cx, cy - 20, '52px ' + AF, '#fff');
    otext('POLICE NATIONALE', cx, cy + 34, '26px ' + AF, '#cfd8ea');
    ctx.fillStyle = '#000091'; // Bleu France (Marque État)
    ctx.fillRect(I.x1 - 120, I.y0 + 40, 26, 54);
    ctx.fillStyle = '#fff';
    ctx.fillRect(I.x1 - 94, I.y0 + 40, 26, 54);
    ctx.fillStyle = '#ef4135';
    ctx.fillRect(I.x1 - 68, I.y0 + 40, 26, 54);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#8ea0c4';
      ctx.fillRect(I.x0 + 50 + i * 30, I.y1 - 80, 18, 18);
    }
  } else if (b.type === 'garage') {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(I.x0 + 9, I.y0 + 9, w, h);
    ctx.fillStyle = '#9b3434';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = I.y0 + 8; y < I.y1; y += 12) {
      ctx.moveTo(I.x0, y);
      ctx.lineTo(I.x1, y);
    }
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext('GARAGE', cx, cy - 30, '64px ' + AF, '#f1c40f', '#3a1010', 6);
    otext('DU ROND-POINT', cx, cy + 34, '36px ' + AF, '#f1c40f', '#3a1010', 5);
    ctx.fillStyle = '#2b2b2b';
    for (let i = 0; i < 4; i++) circ(I.x0 + 80 + i * 36, I.y0 + 80, 12);
  } else if (b.type === 'bois') {
    ctx.fillStyle = '#4f8a3c';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#c9b68a'; // allée cavalière
    ctx.fillRect(I.x0, cy - 14, w, 28);
  } else if (b.type === 'usine') {
    ctx.fillStyle = '#5a5d63';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#e1b12c'; // quais de chargement
    for (let x = I.x0 + 40; x < I.x1 - 40; x += 46) ctx.fillRect(x, I.y1 - 140, 3, 36);
  } else if (b.type === 'parc') {
    ctx.fillStyle = '#6aa84f';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#d9caa2';
    ctx.fillRect(cx - 18, I.y0, 36, h);
    ctx.fillRect(I.x0, cy - 18, w, 36);
    ctx.fillStyle = '#78b65a';
    ctx.fillRect(cx - 150, cy - 150, 300, 300);
    drawEiffel(cx, cy);
  } else if (b.type === 'jardin') {
    ctx.fillStyle = '#6aa84f';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#d9caa2'; // allées en croix et rond-point autour du bassin
    ctx.fillRect(cx - 18, I.y0, 36, h);
    ctx.fillRect(I.x0, cy - 18, w, 36);
    circ(cx, cy, 80);
    ctx.fillStyle = '#78b65a';
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) circ(cx + sx * 170, cy + sy * 170, 60);
  } else if (b.type === 'pavillons') {
    ctx.fillStyle = '#7fb35e'; // jardins
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#b9ab8f'; // allées
    for (const { r } of b.houses) ctx.fillRect((r[0] + r[2]) / 2 - 6, r[3], 12, 30);
    ctx.strokeStyle = 'rgba(60,90,40,.5)'; // haies entre les jardins
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const t of [1, 2]) {
      ctx.moveTo(I.x0 + (w * t) / 3, I.y0);
      ctx.lineTo(I.x0 + (w * t) / 3, I.y1);
      ctx.moveTo(I.x0, I.y0 + (h * t) / 3);
      ctx.lineTo(I.x1, I.y0 + (h * t) / 3);
    }
    ctx.stroke();
  } else if (b.type === 'entrepot') {
    ctx.fillStyle = '#5b5c60'; // cour bitumée
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = 'rgba(255,214,0,.8)'; // marquage jaune devant les quais de chargement
    for (const hg of b.hangars)
      for (let x = hg[0] + 20; x < hg[2] - 20; x += 50) ctx.fillRect(x, hg[3] + 4, 30, 4);
  } else if (b.type === 'mall') {
    const [lx0, ly0, lx1, ly1] = b.lot;
    ctx.fillStyle = '#4a4b50';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; // places de parking
    for (let row = 0; row < 3; row++) {
      const y = ly0 + 10 + row * 80;
      for (let x = lx0 + 3; x < lx1 - 20; x += 34) ctx.fillRect(x, y, 2.5, 52);
    }
    ctx.fillStyle = '#6aa84f'; // terre-pleins plantés
    ctx.fillRect(lx0, ly1 - 12, lx1 - lx0, 6);
  } else if (b.type === 'notredame') {
    const N = b.nd;
    drawPaves(I.x0, I.y0, N.fx, I.y1); // parvis
    ctx.fillStyle = '#cfc6b3';
    ctx.fillRect(N.fx, I.y0, I.x1 - N.fx, h);
    ctx.fillStyle = '#6aa84f'; // square derrière le chevet
    ctx.fillRect(N.apse[2] + 4, I.y0 + 40, I.x1 - N.apse[2] - 4, h - 80);
    ctx.fillStyle = '#9c7a3c'; // point zéro des routes de France
    circ((I.x0 + N.fx) / 2, N.cz, 9);
  } else if (b.type === 'trocadero') {
    const T = b.troca,
      [bx0, by0, bx1, by1] = T.basin;
    drawPaves(I.x0, I.y0, I.x1, I.y1);
    ctx.fillStyle = '#6aa84f'; // jardins en pente vers la Seine, de part et d'autre du bassin
    ctx.fillRect(I.x0 + 110, by0 - 10, bx0 - I.x0 - 140, I.y1 - by0);
    ctx.fillRect(bx1 + 30, by0 - 10, I.x1 - bx1 - 140, I.y1 - by0);
    ctx.fillStyle = '#cfc6b3';
    for (const r of T.wings) ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    ctx.fillStyle = '#bfb6a3';
    ctx.fillRect(bx0 - 6, by0 - 6, bx1 - bx0 + 12, by1 - by0 + 12);
    ctx.fillStyle = '#4a90c2';
    ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
  } else if (b.type === 'place') {
    drawPaves(I.x0, I.y0, I.x1, I.y1);
    ctx.fillStyle = '#bfb6a3';
    circ(cx, cy, 64);
    ctx.fillStyle = '#a89f8a';
    circ(cx, cy, 40);
    ctx.fillStyle = '#4f7a6a';
    circ(cx, cy, 16);
    ctx.fillStyle = '#6a9a87';
    circ(cx - 4, cy - 4, 8);
    ctx.fillStyle = '#7a5b3a';
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        ctx.fillRect(cx + sx * 110 - 20, cy + sy * 110 - 5, 40, 10);
      }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext(b.name.toUpperCase(), cx, I.y1 - 40, '26px ' + AF, 'rgba(90,80,60,.5)');
  } else if (b.type === 'cite') {
    const L = b.cite;
    ctx.fillStyle = '#a8a59b';
    ctx.fillRect(I.x0, I.y0, w, h);
    ctx.fillStyle = '#7fa65a';
    for (const g of L.grass || []) ctx.fillRect(g[0], g[1], g[2] - g[0], g[3] - g[1]);
    if (L.stade) {
      const s = L.stade;
      ctx.fillStyle = '#3f8f4a';
      ctx.fillRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(s[0] + 8, s[1] + 8, s[2] - s[0] - 16, s[3] - s[1] - 16);
      ctx.beginPath();
      ctx.moveTo((s[0] + s[2]) / 2, s[1] + 8);
      ctx.lineTo((s[0] + s[2]) / 2, s[3] - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, 22, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#666';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
      ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      otext('CITY STADE', (s[0] + s[2]) / 2, s[1] - 12, '16px ' + AF, '#444');
    }
    if (L.basket) {
      const s = L.basket;
      ctx.fillStyle = '#c0653a';
      ctx.fillRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect(s[0] + 5, s[1] + 5, s[2] - s[0] - 10, s[3] - s[1] - 10);
      ctx.beginPath();
      ctx.arc((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, 14, 0, TAU);
      ctx.stroke();
    }
    for (const g of b.graf) {
      ctx.strokeStyle = g[2];
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const horiz = g[3] === 0 || g[3] === 2;
      for (let k = 0; k < 6; k++) {
        const px = g[0] + (horiz ? k * 5 - 12 : Math.sin(k) * 3),
          py = g[1] + (horiz ? Math.sin(k * 1.7) * 3 : k * 5 - 12);
        k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (const r of L.bars) {
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(r[0] + 12, r[1] + 12, r[2] - r[0], r[3] - r[1]);
      ctx.fillStyle = '#cdc7bb';
      ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      ctx.strokeStyle = '#958e80';
      ctx.lineWidth = 3;
      ctx.strokeRect(r[0] + 1.5, r[1] + 1.5, r[2] - r[0] - 3, r[3] - r[1] - 3);
      ctx.fillStyle = '#8f887b';
      const mx = (r[0] + r[2]) / 2,
        my = (r[1] + r[3]) / 2;
      ctx.fillRect(mx - 14, my - 10, 28, 20);
    }
    for (const [x, y] of b.dishes) {
      ctx.fillStyle = 'rgba(0,0,0,.2)';
      circ(x + 2, y + 2, 4.5);
      ctx.fillStyle = '#f4f4f4';
      circ(x, y, 4.5);
      ctx.fillStyle = '#bbb';
      circ(x + 1, y + 1, 1.6);
    }
    if (L.shop) {
      const s = L.shop;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.fillRect(s[0] + 8, s[1] + 8, s[2] - s[0], s[3] - s[1]);
      ctx.fillStyle = '#3a3a3a';
      ctx.fillRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
      ctx.fillStyle = '#4a4a4a';
      ctx.fillRect(s[0] + 8, s[1] + 8, s[2] - s[0] - 16, s[3] - s[1] - 16);
    }
  }
  for (const t of b.ptrees) drawTree(t[0], t[1], t[2]);
}
function drawEiffel(cx, cy) {
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.moveTo(cx - 110, cy + 110);
  ctx.lineTo(cx + 110, cy - 110);
  ctx.lineTo(cx + 330, cy + 150);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#6b4f36';
  ctx.lineCap = 'round';
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(cx + sx * 104, cy + sy * 104);
      ctx.lineTo(cx + sx * 44, cy + sy * 44);
      ctx.stroke();
    }
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#8a6a4a';
  ctx.beginPath();
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      ctx.moveTo(cx + sx * 100, cy + sy * 100);
      ctx.lineTo(cx - sx * 48, cy + sy * 48);
    }
  ctx.stroke();
  ctx.fillStyle = '#7a5a3e';
  ctx.fillRect(cx - 50, cy - 50, 100, 100);
  ctx.fillStyle = '#8c6b4b';
  ctx.fillRect(cx - 32, cy - 32, 64, 64);
  ctx.fillStyle = '#9d7c5a';
  ctx.fillRect(cx - 18, cy - 18, 36, 36);
  ctx.fillStyle = '#b18f6b';
  ctx.fillRect(cx - 9, cy - 9, 18, 18);
  ctx.strokeStyle = 'rgba(60,40,20,.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 50, cy - 50);
  ctx.lineTo(cx + 50, cy + 50);
  ctx.moveTo(cx + 50, cy - 50);
  ctx.lineTo(cx - 50, cy + 50);
  ctx.stroke();
  ctx.fillStyle = '#d9c27a';
  circ(cx, cy, 4);
  ctx.lineCap = 'butt';
}
function drawShopFront(s) {
  const st = SHOPSTYLE[s.kind],
    I = s.b.in;
  let ax, ay, aw, ah, tx, ty;
  if (s.kind === 'armurerie') {
    const L = s.b.cite.shop;
    ax = L[0];
    ay = s.dy - 36;
    aw = 12;
    ah = 72;
    tx = (L[0] + L[2]) / 2;
    ty = s.dy;
  } else if (s.side === 'S') {
    ax = s.dx - 38;
    ay = I.y1 - 12;
    aw = 76;
    ah = 12;
    tx = s.dx;
    ty = I.y1 - 30;
  } else if (s.side === 'N') {
    ax = s.dx - 38;
    ay = I.y0;
    aw = 76;
    ah = 12;
    tx = s.dx;
    ty = I.y0 + 30;
  } else if (s.side === 'W') {
    ax = I.x0;
    ay = s.dy - 38;
    aw = 12;
    ah = 76;
    tx = I.x0 + 70;
    ty = s.dy;
  } else {
    ax = I.x1 - 12;
    ay = s.dy - 38;
    aw = 12;
    ah = 76;
    tx = I.x1 - 70;
    ty = s.dy;
  }
  ctx.fillStyle = st.c;
  ctx.fillRect(ax, ay, aw, ah);
  ctx.fillStyle = st.c2;
  const n = 6;
  for (let i = 0; i < n; i += 2) {
    if (aw > ah) ctx.fillRect(ax + (i * aw) / n, ay, aw / n, ah);
    else ctx.fillRect(ax, ay + (i * ah) / n, aw, ah / n);
  }
  if (s.kind === 'tabac') {
    ctx.save();
    ctx.translate(tx, ty - 24);
    ctx.fillStyle = '#d62828';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(26, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(-26, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (s.kind === 'armurerie') {
    otext('ARMURERIE', tx, ty, '15px ' + AF, '#ff5a4f', '#000', 4);
  } else if (s.kind !== 'hopital' && s.kind !== 'garage')
    otext(st.t, tx, ty, '20px ' + AF, '#fff', '#000', 5);
}
function drawRoads(vx0, vy0, vx1, vy1) {
  ctx.fillStyle = 'rgba(255,255,255,.78)';
  for (let k = 0; k < NR; k++) {
    const y = RC(k);
    if (y < vy0 - 80 || y > vy1 + 80) continue;
    for (let sg = 0; sg < NB; sg++) {
      const xa = RC(sg) + HALF_ROAD,
        xb = RC(sg + 1) - HALF_ROAD;
      if (xb < vx0 || xa > vx1 || !roadOpen(sg, k, sg + 1, k)) continue;
      for (let x = xa + 34; x < xb - 34; x += 38) ctx.fillRect(x, y - 1.5, 20, 3);
      for (let yy = y - HALF_ROAD + 8; yy < y + HALF_ROAD - 14; yy += 13) {
        ctx.globalAlpha = 0.65 + GR() * 0.35; // peinture plus ou moins usée
        ctx.fillRect(xa + 5, yy, 17, 8);
        ctx.fillRect(xb - 22, yy, 17, 8);
        ctx.globalAlpha = 1;
      }
    }
  }
  for (let k = 0; k < NR; k++) {
    const x = RC(k);
    if (x < vx0 - 80 || x > vx1 + 80) continue;
    for (let sg = 0; sg < NB; sg++) {
      const ya = RC(sg) + HALF_ROAD,
        yb = RC(sg + 1) - HALF_ROAD;
      if (yb < vy0 || ya > vy1 || !roadOpen(k, sg, k, sg + 1)) continue;
      for (let y = ya + 34; y < yb - 34; y += 38) ctx.fillRect(x - 1.5, y, 3, 20);
      for (let xx = x - HALF_ROAD + 8; xx < x + HALF_ROAD - 14; xx += 13) {
        ctx.globalAlpha = 0.65 + GR() * 0.35;
        ctx.fillRect(xx, ya + 5, 8, 17);
        ctx.fillRect(xx, yb - 22, 8, 17);
        ctx.globalAlpha = 1;
      }
    }
  }
  for (const [i, j] of ROUNDS) {
    const x = RC(i),
      y = RC(j);
    if (x < vx0 - 80 || x > vx1 + 80 || y < vy0 - 80 || y > vy1 + 80) continue;
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#6aa84f';
    circ(x, y, 19);
    ctx.fillStyle = '#e84393';
    circ(x - 6, y - 5, 3);
    ctx.fillStyle = '#fdcb6e';
    circ(x + 6, y + 3, 3);
    ctx.fillStyle = '#fff';
    circ(x + 1, y - 8, 2.5);
    ctx.fillStyle = '#e17055';
    circ(x - 3, y + 8, 3);
  }
  for (const r of RADARS) {
    const bx = r.ax === 'h' ? r.x : r.x + r.off,
      by = r.ax === 'h' ? r.y + r.off : r.y;
    if (bx < vx0 - 60 || bx > vx1 + 60 || by < vy0 - 60 || by > vy1 + 60) continue;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.fillRect(bx - 5, by - 5, 14, 14);
    ctx.fillStyle = '#4b4f57';
    ctx.fillRect(bx - 7, by - 7, 14, 14);
    ctx.fillStyle = r.cd > 0 ? '#fff' : '#111';
    circ(bx, by, 3.5);
    const sx = r.ax === 'h' ? bx - 24 : bx,
      sy = r.ax === 'h' ? by : by - 24;
    ctx.fillStyle = '#fff';
    circ(sx, sy, 10);
    ctx.strokeStyle = '#d62828';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 9, 0, TAU);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    otext(String(r.lim), sx, sy + 0.5, 'bold 10px system-ui', '#111');
  }
}

export {
  AF,
  circ,
  cutRiver,
  drawBlock,
  drawEtoile,
  drawPedestrian,
  cutDips,
  drawPeriph,
  drawRamps,
  drawQuays,
  drawRoads,
  drawShopFront,
  drawStreetDetails,
  otext,
  resetGroundRng,
  rrPath,
};
