// Tableaux du Louvre-Baguette, peints par le code : des parodies, aucune image externe. Toutes les toiles tiennent sur
// une seule image, donc un seul appel de dessin pour tout le musée.
import { PI, TAU, mulberry } from '../../core/utils.js';
import { ctex } from './engine.js';

const WIDE = 2048,
  TALL = 2304;
/** Place de chaque toile dans l'image : x, y, largeur, hauteur. */
const CANVAS = {
  radeau: [0, 0, 1024, 512],
  noces: [1024, 0, 1024, 512],
  sacre: [0, 512, 1024, 512],
  joconde: [1024, 512, 400, 512],
  croissantiere: [1424, 512, 400, 512],
  roi: [0, 1024, 384, 512],
  liberte: [384, 1024, 640, 512],
  camembert: [1024, 1024, 512, 512],
  seine: [1536, 1024, 512, 512],
  pigeon: [0, 1536, 384, 512],
  tricheur: [384, 1536, 640, 512],
  marine: [1024, 1536, 512, 512],
  chat: [1536, 1536, 512, 512],
  ...Object.fromEntries(
    Array.from({ length: 8 }, (_, k) => [
      k < 4 ? `paysage${k}` : `portrait${k - 4}`,
      [k * 256, 2048, 256, 256],
    ]),
  ),
};

/* ---------- pinceaux ---------- */
const poly = (g, color, ...pts) => {
  g.fillStyle = color;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.fill();
};
const oval = (g, color, x, y, rx, ry = rx, turn = 0) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, turn, 0, TAU);
  g.fill();
};
const line = (g, color, width, ...pts) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
};
/** Courbe lisse qui passe près des points. */
const curve = (g, color, width, ...pts) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++)
    g.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  g.lineTo(...pts.at(-1));
  g.stroke();
};
/** Dégradé vertical sur tout ou partie de la toile. */
const wash = (g, w, y0, y1, ...colors) => {
  const s = g.createLinearGradient(0, y0, 0, y1);
  colors.forEach((c, i) => s.addColorStop(i / (colors.length - 1), c));
  g.fillStyle = s;
  g.fillRect(0, y0, w, y1 - y0);
};
/** Boule modelée : une lumière en haut à gauche, une ombre en bas à droite. */
const orb = (g, light, dark, x, y, rx, ry = rx, turn = 0) => {
  const s = g.createRadialGradient(x - rx * 0.35, y - ry * 0.35, rx * 0.1, x, y, Math.max(rx, ry) * 1.1);
  s.addColorStop(0, light);
  s.addColorStop(1, dark);
  oval(g, s, x, y, rx, ry, turn);
};
/** Une baguette, dorée et grignée. */
function baguette(g, x, y, len, thick, turn) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  orb(g, '#efbe6c', '#8a4d1a', 0, 0, len / 2, thick / 2);
  for (let k = -3; k <= 3; k++)
    line(
      g,
      '#f7dfa6',
      thick * 0.13,
      [k * len * 0.12 - thick * 0.3, thick * 0.2],
      [k * len * 0.12 + thick * 0.3, -thick * 0.25],
    );
  g.restore();
}
/** Visage de trois quarts. h : hauteur de la tête. */
function face(
  g,
  x,
  y,
  h,
  {
    skin = '#e2b48c',
    shade = '#94603e',
    hair = '#33211a',
    smile = 0.3,
    beard = false,
    eyes = '#2b1c14',
  } = {},
) {
  const u = h / 100;
  orb(g, skin, shade, x, y, 35 * u, 49 * u);
  // le côté dans l'ombre, fondu
  const side = g.createLinearGradient(x - 5 * u, 0, x + 36 * u, 0);
  side.addColorStop(0, 'rgba(100,52,30,0)');
  side.addColorStop(1, 'rgba(84,42,26,.6)');
  oval(g, side, x, y, 35 * u, 49 * u);
  for (const s of [-1, 1]) {
    const ex = x + (s * 14 - 3) * u,
      ey = y - 5 * u;
    oval(g, 'rgba(90,50,35,.4)', ex, ey, 9 * u, 5.5 * u);
    oval(g, '#f0e6d2', ex, ey + 0.6 * u, 6.4 * u, 3 * u);
    oval(g, eyes, ex + 0.8 * u, ey + 0.4 * u, 2.9 * u, 3 * u);
    oval(g, '#fff', ex + 0.1 * u, ey - 0.6 * u, 0.8 * u);
    curve(
      g,
      'rgba(70,38,26,.8)',
      1.5 * u,
      [ex - 7 * u, ey - 1 * u],
      [ex, ey - 4.6 * u],
      [ex + 7 * u, ey - 1 * u],
    );
    curve(g, hair, 1.6 * u, [ex - 8 * u, ey - 10 * u], [ex, ey - 14 * u], [ex + 8 * u, ey - 10 * u]);
  }
  curve(
    g,
    'rgba(120,68,42,.75)',
    2 * u,
    [x + 1 * u, y - 6 * u],
    [x + 3 * u, y + 8 * u],
    [x - 5 * u, y + 13 * u],
    [x - 8 * u, y + 11 * u],
  );
  oval(g, 'rgba(255,235,205,.5)', x - 5 * u, y + 5 * u, 2 * u, 8 * u);
  if (beard) {
    oval(g, hair, x, y + 34 * u, 24 * u, 20 * u);
    oval(g, hair, x - 2 * u, y + 20 * u, 17 * u, 5 * u);
  }
  curve(
    g,
    '#8d3f34',
    2.8 * u,
    [x - 13 * u, y + (25 - 5 * smile) * u],
    [x - 3 * u, y + (26 + 7 * smile) * u],
    [x + 9 * u, y + (25 - 8 * smile) * u],
  );
  oval(g, 'rgba(190,95,75,.4)', x - 3 * u, y + 29 * u, 6 * u, 2 * u);
}
/** Petite silhouette drapée, pour les scènes de foule. */
function extra(g, x, y, h, robe, { skin = '#d8a67e', hair = '#2c1d17', arm = 0, lean = 0 } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(lean);
  const w = h * 0.17;
  poly(
    g,
    robe,
    [-w, 0],
    [-w * 0.9, -h * 0.5],
    [-w * 0.6, -h * 0.8],
    [w * 0.6, -h * 0.8],
    [w * 0.95, -h * 0.5],
    [w * 1.1, 0],
  );
  for (const k of [-0.5, 0.1, 0.6])
    line(g, 'rgba(0,0,0,.28)', h * 0.018, [w * k, -h * 0.72], [w * k * 1.5, -2]);
  line(g, 'rgba(255,240,205,.35)', h * 0.02, [-w * 0.75, -h * 0.7], [-w * 0.9, -h * 0.1]);
  if (arm) {
    line(g, robe, h * 0.075, [w * 0.45, -h * 0.75], [w * 1.5, -h * (0.74 + arm * 0.14)]);
    line(g, skin, h * 0.05, [w * 1.5, -h * (0.74 + arm * 0.14)], [w * 2.1, -h * (0.74 + arm * 0.34)]);
  }
  orb(g, skin, '#8a583a', 0, -h * 0.89, h * 0.066, h * 0.085);
  g.fillStyle = hair;
  g.beginPath();
  g.ellipse(0, -h * 0.92, h * 0.075, h * 0.075, 0, PI, TAU);
  g.fill();
  g.restore();
}
/** Lointains bleutés : crêtes de plus en plus sombres. */
function hills(g, w, y, step, colors, r) {
  colors.forEach((c, k) => {
    const a = r() * 9,
      base = y + k * step;
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, base + step * 6);
    for (let x = 0; x <= w; x += 8)
      g.lineTo(
        x,
        base - Math.abs(Math.sin(x * 0.011 + a) * step * 0.9 + Math.sin(x * 0.037 + a * 3) * step * 0.35),
      );
    g.lineTo(w, base + step * 6);
    g.fill();
  });
}
function tree(g, x, y, h, r, light = '#6f7a3a', dark = '#27301b') {
  line(g, '#33241a', h * 0.05, [x, y], [x + h * 0.03, y - h * 0.5], [x - h * 0.02, y - h * 0.7]);
  for (let k = 0; k < 46; k++) {
    const a = r() * TAU,
      d = Math.sqrt(r()) * h * 0.3;
    oval(
      g,
      k < 28 ? dark : light,
      x + Math.cos(a) * d - (k < 28 ? 0 : h * 0.05),
      y - h * 0.68 + Math.sin(a) * d * 0.9 - (k < 28 ? 0 : h * 0.05),
      h * 0.07,
      h * 0.05,
      a,
    );
  }
}

/* ---------- les toiles ---------- */
const PAINT = {
  /** La Joconde à la baguette. */
  joconde(g, w, h, r) {
    wash(g, w, 0, h * 0.62, '#8fa596', '#a9b089', '#8d8a58');
    hills(g, w, h * 0.23, 17, ['#7f9a94', '#6b8a82', '#66785f', '#6a6a42'], r);
    // la route en lacets à gauche, le fleuve et son pont à droite
    curve(g, '#a08c58', 6, [20, 300], [84, 280], [30, 250], [76, 232], [44, 214]);
    curve(g, '#8ea594', 8, [w, 268], [w - 74, 254], [w - 20, 226], [w - 60, 200]);
    line(g, '#6d5b3d', 5, [w - 78, 246], [w - 4, 240]);
    wash(g, w, h * 0.6, h, '#5b4a2c', '#2b2015');
    // parapet et fauteuil
    line(g, '#4a3a22', 10, [0, h * 0.6], [w, h * 0.6]);
    oval(g, '#231811', 196, 188, 92, 124); // chevelure et voile
    poly(g, '#231811', [106, 190], [92, 350], [150, 360], [250, 360], [308, 350], [288, 190]);
    // robe sombre, épaules rondes
    g.fillStyle = '#2d2a1b';
    g.beginPath();
    g.moveTo(34, h);
    g.bezierCurveTo(40, 350, 96, 318, 150, 306);
    g.lineTo(246, 306);
    g.bezierCurveTo(312, 318, 366, 350, 376, h);
    g.fill();
    g.fillStyle = '#d3a478';
    g.beginPath();
    g.moveTo(146, 306);
    g.bezierCurveTo(166, 262, 166, 250, 166, 230);
    g.lineTo(224, 230);
    g.bezierCurveTo(226, 262, 232, 280, 252, 306);
    g.bezierCurveTo(238, 362, 164, 362, 146, 306);
    g.fill();
    oval(g, 'rgba(105,60,34,.45)', 206, 256, 30, 15);
    face(g, 194, 178, 150, { skin: '#ecc496', shade: '#a06d42', smile: 0.75, eyes: '#3a2415' });
    // raie au milieu, mèches le long des joues
    g.fillStyle = '#2a1c13';
    g.beginPath();
    g.moveTo(192, 98);
    g.bezierCurveTo(140, 96, 126, 150, 136, 226);
    g.bezierCurveTo(116, 210, 108, 88, 192, 84);
    g.bezierCurveTo(284, 86, 280, 200, 260, 232);
    g.bezierCurveTo(264, 160, 248, 100, 192, 98);
    g.fill();
    for (let k = 0; k < 7; k++) {
      curve(
        g,
        'rgba(120,80,46,.5)',
        1.6,
        [126 - k * 2, 190],
        [114 - k * 2, 250],
        [128 - k * 3, 312],
        [116, 352],
      );
      curve(g, 'rgba(120,80,46,.4)', 1.6, [270 + k * 2, 190], [284 + k, 250], [272 + k * 3, 312], [284, 352]);
    }
    for (let k = 0; k < 15; k++)
      curve(g, 'rgba(164,136,72,.35)', 2, [146 + k * 7.4, 324], [140 + k * 8, 400], [120 + k * 11, h]);
    curve(g, '#8a7440', 4, [144, 308], [198, 352], [254, 308]);
    // manches plissées, baguette au creux du bras, mains croisées par-dessus
    for (const s of [-1, 1])
      curve(g, '#6b4f25', 52, [200 + s * 146, 392], [200 + s * 132, 452], [200 + s * 44, 458]);
    for (let k = 0; k < 8; k++) {
      curve(
        g,
        'rgba(214,168,84,.5)',
        2.5,
        [40 + k * 14, 412 + k * 3],
        [54 + k * 14, 446],
        [50 + k * 15, 476],
      );
      curve(
        g,
        'rgba(214,168,84,.35)',
        2.5,
        [360 - k * 13, 412 + k * 3],
        [346 - k * 13, 446],
        [350 - k * 14, 476],
      );
    }
    baguette(g, 214, 404, 316, 40, -0.42);
    for (const [x, y, t] of [
      [170, 452, 0.16],
      [226, 440, -0.2],
    ]) {
      orb(g, '#e8bd90', '#9a683f', x, y, 40, 19, t);
      for (let k = 0; k < 4; k++)
        curve(g, '#e3b586', 9, [x + 10, y - 12 + k * 8], [x + 36, y - 10 + k * 8], [x + 54, y - 2 + k * 6]);
      for (let k = 0; k < 3; k++)
        curve(
          g,
          'rgba(110,64,38,.55)',
          1.6,
          [x + 12, y - 8 + k * 8],
          [x + 36, y - 6 + k * 8],
          [x + 54, y + k * 6],
        );
    }
  },
  /** Le Radeau de la Grève. */
  radeau(g, w, h, r) {
    wash(g, w, 0, h * 0.62, '#4b5148', '#a08a5c', '#d3b778');
    for (let k = 0; k < 40; k++)
      oval(
        g,
        `rgba(${r() < 0.5 ? '45,48,46' : '214,186,130'},.16)`,
        r() * w,
        r() * h * 0.4,
        60 + r() * 110,
        14 + r() * 26,
        r() - 0.5,
      );
    wash(g, w, h * 0.55, h, '#4d5f52', '#22342f', '#101a19');
    for (let k = 0; k < 30; k++) {
      const x = r() * w,
        y = h * (0.58 + r() * 0.4);
      curve(
        g,
        r() < 0.4 ? 'rgba(196,204,176,.5)' : 'rgba(20,34,32,.6)',
        3 + r() * 6,
        [x - 80, y + 14],
        [x - 20, y - 18],
        [x + 80, y + 10],
      );
    }
    poly(g, '#2c4a42', [0, 300], [90, 240], [190, 330], [260, 420], [0, 470]);
    poly(g, '#5a3d22', [210, 408], [800, 372], [880, 432], [280, 486]);
    for (let k = 0; k < 9; k++)
      line(g, k % 2 ? '#7d5a35' : '#3a2716', 7, [230 + k * 66, 412 - k * 4], [300 + k * 66, 480 - k * 6]);
    line(g, '#4a3220', 13, [410, 420], [430, 70]);
    poly(g, '#b8a47c', [424, 84], [300, 250], [330, 330], [426, 300]);
    line(g, '#8f7b55', 2, [430, 74], [250, 420]);
    line(g, '#8f7b55', 2, [430, 74], [700, 390]);
    // la pyramide des naufragés, du plus abattu au plus motivé
    const crew = [
      [300, 440, 90, '#7a6a50', 1.25],
      [380, 452, 96, '#93402e', 0.7],
      [450, 440, 128, '#3e4a55', 0.2],
      [512, 436, 142, '#a78b5e', 0.12],
      [566, 424, 156, '#6a2f26', 0.1],
      [622, 414, 172, '#4c5a48', 0.08],
      [676, 400, 186, '#b59b6c', 0.04],
      [742, 416, 120, '#554436', 0.35],
    ];
    for (const [x, y, s, c, lean] of crew) extra(g, x, y, s, c, { arm: lean < 0.15 ? 1.6 : 0, lean });
    line(g, '#5d4326', 7, [694, 260], [742, 62]);
    poly(
      g,
      '#b5281f',
      [742, 62],
      [820, 74],
      [900, 48],
      [966, 78],
      [958, 150],
      [890, 126],
      [816, 150],
      [726, 132],
    );
    g.save();
    g.translate(842, 106);
    g.rotate(-0.04);
    g.fillStyle = '#f4e6c4';
    g.font = 'bold 54px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('GRÈVE', 0, 14);
    g.restore();
    baguette(g, 340, 470, 120, 16, 0.12);
    baguette(g, 790, 440, 96, 14, -0.3);
    // le bateau-mouche, tout petit à l'horizon, ne s'arrête pas
    poly(g, '#ece2c8', [920, 282], [992, 282], [984, 294], [928, 294]);
    line(g, '#ece2c8', 2, [934, 276], [980, 276]);
  },
  /** Les Noces de Canapé : un très long buffet. */
  noces(g, w, h, r) {
    wash(g, w, 0, h * 0.5, '#5f8fbd', '#a9c4d6', '#e4dcc4');
    for (let k = 0; k < 14; k++)
      oval(g, 'rgba(250,246,234,.5)', 340 + r() * 380, 30 + r() * 90, 50 + r() * 40, 12 + r() * 14);
    line(g, '#d9cdb4', 40, [512, 300], [512, 60]);
    poly(g, '#e6dbc3', [484, 70], [512, 14], [540, 70]);
    // portiques de marbre des deux côtés
    for (const s of [-1, 1])
      for (let k = 0; k < 5; k++) {
        const x = 512 + s * (210 + k * 74),
          top = 120 - k * 24;
        line(g, '#d8c7a5', 26, [x, 330], [x, top]);
        line(g, '#f3e8cf', 7, [x - 7, 330], [x - 7, top]);
        line(g, '#a58f6b', 6, [x + 10, 330], [x + 10, top]);
        line(g, '#b99e6f', 15, [x - 38, top - 6], [x + 38, top - 6]);
      }
    for (const s of [-1, 1])
      poly(g, '#cdb88f', [512 + s * 180, 112], [512 + s * 512, 0], [512 + s * 512, 26], [512 + s * 180, 128]);
    line(g, '#c9b48b', 12, [0, 262], [w, 262]);
    for (let x = 10; x < w; x += 20) line(g, '#e2d3b2', 7, [x, 266], [x, 292]);
    line(g, '#c9b48b', 8, [0, 296], [w, 296]);
    poly(g, '#a8987c', [0, 300], [w, 300], [w, h], [0, h]);
    for (let k = -12; k <= 12; k++) line(g, 'rgba(70,58,44,.45)', 2, [512 + k * 40, 300], [512 + k * 120, h]);
    for (let y = 320; y < h; y += 26 + (y - 320) * 0.2) line(g, 'rgba(70,58,44,.4)', 2, [0, y], [w, y]);
    const cloths = ['#8e2b28', '#2f5a86', '#c08a2e', '#3e6b48', '#e3d6bb', '#7a3f6d', '#c4643a'];
    for (let k = 0; k < 34; k++)
      extra(g, 26 + k * 29.6, 372 + (k % 3) * 5, 92 + r() * 22, cloths[(k * 5) % 7], {
        arm: r() < 0.25 ? 1 : 0,
      });
    // la nappe, et dessus canapés, bouteilles et baguettes
    poly(g, '#efe7d6', [20, 372], [w - 20, 372], [w - 4, 398], [4, 398]);
    poly(g, '#d6cab4', [4, 398], [w - 4, 398], [w - 10, 446], [10, 446]);
    for (let x = 14; x < w; x += 23) line(g, 'rgba(130,112,86,.4)', 3, [x, 400], [x - 3, 444]);
    for (let k = 0; k < 44; k++) {
      const x = 34 + k * 22;
      if (k % 6 === 2) {
        line(g, '#24402c', 9, [x, 386], [x, 362]);
        line(g, '#24402c', 4, [x, 362], [x, 350]);
      } else if (k % 6 === 5) baguette(g, x, 382, 50, 9, -0.1);
      else {
        poly(g, '#c98f45', [x - 7, 388], [x + 7, 388], [x + 6, 381], [x - 6, 381]);
        oval(g, ['#c3352b', '#e8c25a', '#d98a78'][k % 3], x, 380, 6, 3);
      }
    }
    for (let k = 0; k < 11; k++)
      extra(g, 70 + k * 88 + r() * 26, 506, 118 + r() * 24, cloths[(k * 3 + 1) % 7], {
        arm: k % 3 ? 0 : 1,
        lean: (r() - 0.5) * 0.2,
      });
    oval(g, '#d8c7a5', 600, 494, 40, 14);
    orb(g, '#e6e0d2', '#6d665b', 600, 486, 20, 9);
  },
  /** Le Sacre du Boulanger. */
  sacre(g, w, h, r) {
    wash(g, w, 0, h, '#3b3327', '#6a5a41', '#3a2c1e');
    for (let k = 0; k < 9; k++) {
      const x = 40 + k * 118;
      line(g, '#8f7f62', 32, [x, 330], [x, 40]);
      line(g, '#b8a784', 8, [x - 9, 330], [x - 9, 40]);
      g.fillStyle = 'rgba(24,20,16,.75)';
      g.beginPath();
      g.arc(x + 59, 130, 34, PI, TAU);
      g.lineTo(x + 93, 290);
      g.lineTo(x + 25, 290);
      g.fill();
    }
    poly(g, '#3f5a3b', [560, 0], [1024, 0], [1024, 90], [820, 40], [620, 66]);
    for (let k = 0; k < 46; k++)
      extra(
        g,
        14 + k * 22.4,
        318 + r() * 10,
        74 + r() * 12,
        ['#5a4632', '#7c2a24', '#d9cdb0', '#2c3440', '#8d7444'][(k * 7) % 5],
      );
    poly(g, '#8a2320', [0, 400], [w, 380], [w, h], [0, h]);
    poly(g, '#b98d3c', [360, 420], [860, 404], [900, 428], [340, 446]);
    poly(g, '#7e6a45', [340, 446], [900, 428], [920, 456], [326, 476]);
    for (let k = 0; k < 14; k++)
      extra(g, 20 + k * 25, 452 + (k % 2) * 14, 128, ['#a02a26', '#e2d8c0', '#1f2a44', '#c79a45'][k % 4]);
    for (let k = 0; k < 7; k++)
      extra(g, 850 + k * 27, 440 + (k % 2) * 10, 136, ['#e8dcc0', '#a02a26', '#c79a45'][k % 3]);
    // la boulangère s'agenouille, le boulanger lève la toque
    poly(g, '#7a1c22', [330, 470], [430, 440], [560, 452], [470, 486], [310, 500]);
    extra(g, 500, 440, 104, '#efe6d0', { lean: 0.3 });
    extra(g, 640, 424, 176, '#f3ead6', { arm: 0 });
    poly(g, '#8e1f24', [616, 292], [600, 424], [690, 440], [664, 290]);
    line(g, '#f3ead6', 13, [628, 292], [580, 262]);
    line(g, '#d8a67e', 9, [580, 262], [560, 236]);
    line(g, '#f3ead6', 13, [654, 292], [596, 280]);
    for (const [x, y, q] of [
      [544, 214, 15],
      [560, 206, 17],
      [576, 214, 15],
    ])
      orb(g, '#fffaf0', '#c9bfa8', x, y, q);
    poly(g, '#efe7d8', [544, 220], [578, 220], [574, 238], [548, 238]);
    extra(g, 730, 420, 150, '#d8c08a', { hair: '#d8d2c4' });
    line(g, '#d6a83e', 5, [760, 424], [768, 230]);
    baguette(g, 768, 226, 62, 13, -1.4);
  },
  /** La Croissantière. */
  croissantiere(g, w, h) {
    wash(g, w, 0, h, '#b9ad93', '#a3967b', '#6f6350');
    poly(g, '#d9d6c4', [0, 40], [70, 70], [70, 220], [0, 210]);
    for (const y of [92, 142, 190]) line(g, '#5a5140', 4, [0, y - 8], [70, y]);
    line(g, '#5a5140', 4, [36, 54], [36, 216]);
    poly(g, '#3f6a4f', [0, 410], [w, 392], [w, h], [0, h]);
    // jupe bleue, corsage jaune, coiffe blanche
    poly(g, '#27466f', [150, 316], [262, 316], [322, h], [104, h]);
    for (let k = 0; k < 6; k++) line(g, 'rgba(12,24,46,.6)', 5, [168 + k * 17, 330], [134 + k * 34, h]);
    poly(g, '#c79a3c', [148, 214], [262, 214], [270, 322], [142, 322]);
    line(g, '#8d6a24', 3, [206, 220], [206, 320]);
    for (const s of [-1, 1]) {
      curve(g, '#c79a3c', 38, [206 + s * 50, 228], [206 + s * 78, 276], [206 + s * 58, 312]);
      curve(g, '#d8a981', 24, [206 + s * 62, 306], [206 + s * 40, 338], [206 + s * 8, 344]);
    }
    poly(g, '#d8a981', [184, 184], [228, 184], [238, 222], [176, 222]);
    face(g, 200, 148, 100, { skin: '#eec8a2', smile: 0.15 });
    g.fillStyle = '#f0ead9';
    g.beginPath();
    g.moveTo(158, 168);
    g.bezierCurveTo(142, 70, 258, 62, 250, 172);
    g.bezierCurveTo(240, 120, 176, 108, 158, 168);
    g.fill();
    // la corbeille de croissants à la place du pot de lait
    oval(g, '#6a4522', 204, 366, 62, 20);
    for (let k = 0; k < 7; k++) {
      const x = 162 + k * 14,
        y = 350 - (k % 2) * 14;
      g.strokeStyle = k % 2 ? '#e0a04a' : '#c57f30';
      g.lineWidth = 13;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(x, y + 9, 12, PI * 1.05, PI * 1.95);
      g.stroke();
    }
    poly(g, '#8c5f32', [142, 366], [266, 366], [250, 408], [158, 408]);
    for (let y = 374; y < 408; y += 9) line(g, '#5d3c1c', 3, [146, y], [262, y]);
    baguette(g, 76, 420, 130, 22, -0.1);
    oval(g, '#e9e1cd', 330, 414, 36, 11);
    orb(g, '#f0c884', '#9a6428', 330, 402, 24, 16);
  },
  /** Le Roi Soldes. */
  roi(g, w, h, r) {
    wash(g, w, 0, h, '#5a1f1c', '#7c2f22', '#3a2016');
    for (let k = 0; k < 9; k++)
      curve(
        g,
        k % 2 ? 'rgba(180,70,46,.5)' : 'rgba(30,8,8,.5)',
        15,
        [k * 46, 0],
        [k * 40 + 20, 110],
        [k * 52 - 16, 230],
      );
    line(g, '#b9a98a', 44, [44, 420], [44, 70]);
    poly(g, '#7b6a4c', [0, 430], [w, 420], [w, h], [0, h]);
    // manteau d'hermine et de fleurs de lys, étiquettes de prix comprises
    poly(g, '#1f2f6b', [130, 184], [250, 184], [316, 330], [366, 496], [120, 500], [96, 330]);
    for (let k = 0; k < 36; k++) oval(g, '#d9b14c', 122 + r() * 200, 220 + r() * 260, 3.4, 5);
    poly(g, '#efe7d5', [250, 186], [290, 260], [250, 380], [330, 500], [382, 500], [320, 330]);
    for (let k = 0; k < 16; k++)
      line(g, '#231b17', 4, [270 + r() * 70, 240 + r() * 240], [271 + r() * 70, 250 + r() * 240]);
    for (const [a, b] of [
      [164, 146],
      [214, 240],
    ]) {
      line(g, '#ece4d2', 25, [a, 350], [b, 470]);
      poly(g, '#a8241f', [b - 22, 470], [b + 16, 466], [b + 24, 486], [b - 26, 488]);
    }
    poly(g, '#d8c9a4', [140, 200], [240, 200], [250, 340], [130, 340]);
    line(g, '#f4eee0', 15, [190, 196], [190, 250]);
    face(g, 190, 126, 92, { smile: -0.1 });
    for (let k = 0; k < 60; k++) {
      const s = k % 2 ? 1 : -1,
        y = 62 + r() * 130;
      orb(g, '#6d4a30', '#20130c', 190 + s * (30 + r() * 30 + (y - 60) * 0.12), y, 9);
    }
    for (let k = 0; k < 18; k++) orb(g, '#6d4a30', '#20130c', 146 + r() * 88, 62 + r() * 22, 12);
    line(g, '#d9b14c', 7, [92, 470], [100, 240]);
    baguette(g, 101, 214, 84, 16, -1.52);
    g.save();
    g.translate(302, 396);
    g.rotate(0.2);
    g.fillStyle = '#e8c83a';
    g.fillRect(-46, -26, 92, 52);
    g.fillStyle = '#a8141a';
    g.font = 'bold 36px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('-50 %', 0, 13);
    g.restore();
  },
  /** La Liberté guidant la queue de la boulangerie. */
  liberte(g, w, h, r) {
    wash(g, w, 0, h, '#6c7c86', '#d8bf87', '#8a6a42', '#2c211a');
    for (let k = 0; k < 40; k++)
      oval(
        g,
        `rgba(${r() < 0.5 ? '240,222,176' : '90,92,96'},.2)`,
        r() * w,
        r() * 260,
        50 + r() * 60,
        26 + r() * 30,
      );
    poly(
      g,
      '#6f6a62',
      [520, 300],
      [520, 210],
      [544, 196],
      [544, 150],
      [566, 150],
      [566, 196],
      [584, 196],
      [584, 150],
      [606, 150],
      [606, 210],
      [640, 214],
      [640, 300],
    );
    poly(g, '#3a2c20', [0, 430], [130, 386], [330, 400], [520, 380], [640, 420], [640, h], [0, h]);
    for (let k = 0; k < 16; k++)
      line(g, k % 2 ? '#5f4830' : '#1f1712', 10, [r() * w, 420 + r() * 80], [r() * w, 420 + r() * 80]);
    for (let k = 0; k < 9; k++)
      extra(g, 30 + k * 27, 420, 130 + r() * 26, ['#30343a', '#6a4a30', '#8c8272'][k % 3], {
        arm: k % 3 === 0 ? 1.4 : 0,
      });
    // l'homme au haut-de-forme et le gamin, chacun avec son pain
    extra(g, 178, 452, 190, '#23252b');
    poly(g, '#17181c', [160, 292], [196, 292], [194, 250], [162, 250]);
    line(g, '#17181c', 6, [150, 292], [206, 292]);
    baguette(g, 214, 352, 150, 18, -0.8);
    extra(g, 470, 454, 160, '#4b4234', { arm: 1.4 });
    baguette(g, 526, 292, 90, 14, -1.1);
    // la Liberté : robe jaune, bonnet rouge, drapeau
    poly(g, '#d9b765', [284, 250], [352, 244], [374, 330], [420, 456], [250, 462], [280, 340]);
    for (let k = 0; k < 7; k++) line(g, 'rgba(110,78,30,.5)', 5, [296 + k * 9, 270], [264 + k * 24, 456]);
    line(g, '#a8322a', 9, [282, 300], [366, 292]);
    line(g, '#dcae86', 20, [344, 252], [374, 190], [384, 130]);
    line(g, '#dcae86', 18, [292, 258], [262, 318]);
    baguette(g, 252, 336, 130, 18, -1.1);
    face(g, 316, 206, 62, { smile: 0.1 });
    poly(g, '#b3271f', [288, 196], [294, 158], [330, 150], [352, 176], [346, 192]);
    line(g, '#4a331e', 8, [378, 210], [400, 24]);
    poly(g, '#29407c', [400, 26], [452, 44], [446, 132], [390, 114]);
    poly(g, '#efe6d2', [452, 44], [506, 32], [502, 124], [446, 132]);
    poly(g, '#b3271f', [506, 32], [566, 54], [556, 146], [502, 124]);
    for (const [x, t] of [
      [90, 0.2],
      [330, -0.1],
      [560, 0.3],
    ])
      baguette(g, x, 486, 100, 15, t);
  },
  /** Nature morte au camembert. */
  camembert(g, w, h) {
    wash(g, w, 0, h, '#2b2119', '#3f2f20', '#1a120d');
    poly(g, '#6e4a28', [0, 352], [w, 340], [w, h], [0, h]);
    poly(g, '#d8d0bc', [60, 346], [330, 342], [390, 470], [310, h], [110, 480]);
    for (let k = 0; k < 6; k++)
      curve(g, 'rgba(110,98,80,.5)', 5, [110 + k * 40, 352], [130 + k * 34, 410], [120 + k * 44, 480]);
    // bouteille et verre
    g.fillStyle = '#16261a';
    g.beginPath();
    g.roundRect(356, 150, 82, 220, 22);
    g.fill();
    g.fillRect(382, 74, 30, 90);
    line(g, 'rgba(180,220,180,.55)', 7, [370, 190], [370, 340]);
    poly(g, '#e3d8ba', [362, 238], [432, 238], [432, 304], [362, 304]);
    orb(g, '#7a1a22', '#2c0509', 292, 262, 34, 42);
    line(g, '#b8b4a6', 5, [292, 304], [292, 356]);
    oval(g, '#b8b4a6', 292, 360, 28, 7);
    // le camembert entamé et sa part qui coule
    oval(g, '#8d6b3c', 186, 398, 118, 44);
    oval(g, '#cbb98c', 186, 388, 116, 42);
    oval(g, '#f1e8d0', 186, 366, 116, 42);
    poly(g, '#f2d47a', [186, 366], [296, 354], [298, 380], [270, 404], [186, 390]);
    poly(g, '#2b2119', [186, 362], [300, 340], [302, 356]);
    curve(g, '#f2d47a', 14, [262, 398], [290, 420], [312, 424]);
    baguette(g, 402, 432, 210, 40, 0.16);
    for (const [x, y] of [
      [62, 430],
      [92, 446],
      [74, 462],
      [104, 420],
      [48, 454],
    ])
      orb(g, '#8a5a9a', '#2a1433', x, y, 16);
    line(g, '#c9ccd0', 9, [176, 470], [258, 448]);
    line(g, '#3a2112', 14, [120, 486], [176, 470]);
  },
  /** La Seine au couchant, avec sa trottinette. */
  seine(g, w, h, r) {
    wash(g, w, 0, 270, '#5b6f9c', '#e3a86d', '#f6dc9a');
    oval(g, '#fff2c0', 330, 226, 26);
    hills(g, w, 262, 7, ['#8d7f92', '#6f667c'], r);
    for (let k = 0; k < 20; k++) {
      const x = k * 27,
        t = 210 + r() * 34;
      poly(g, '#584f63', [x, 280], [x, t], [x + 11, t - 11], [x + 24, t], [x + 24, 280]);
    }
    line(g, '#4d4456', 7, [122, 280], [134, 118]);
    line(g, '#4d4456', 7, [150, 280], [138, 118]);
    line(g, '#4d4456', 5, [120, 236], [152, 236]);
    wash(g, w, 278, h, '#d99a68', '#6b6a84', '#2c3550');
    for (let k = 0; k < 90; k++) {
      const y = 286 + r() * 220,
        x = r() * w;
      line(
        g,
        Math.abs(x - 330) < 60
          ? 'rgba(255,236,170,.8)'
          : `rgba(${r() < 0.5 ? '240,190,130' : '40,46,74'},.5)`,
        3 + (y - 280) * 0.02,
        [x, y],
        [x + 24 + r() * 30, y],
      );
    }
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = '#6a5a5c';
      g.lineWidth = 13;
      g.beginPath();
      g.arc(64 + k * 128, 322, 50, PI, TAU);
      g.stroke();
    }
    line(g, '#7d6a66', 19, [0, 268], [w, 268]);
    poly(g, '#2a2430', [0, 460], [190, 474], [240, h], [0, h]);
    line(g, '#1b1820', 6, [92, 420], [80, 486], [144, 488]);
    line(g, '#1b1820', 5, [80, 420], [104, 418]);
    oval(g, '#1b1820', 80, 492, 10);
    oval(g, '#1b1820', 146, 494, 10);
  },
  /** La Dame au pigeon. */
  pigeon(g, w, h) {
    wash(g, w, 0, h, '#15120f', '#211b16', '#100c0a');
    poly(g, '#8a2a24', [60, h], [96, 340], [160, 300], [230, 300], [300, 344], [336, h]);
    for (let k = 0; k < 6; k++) line(g, 'rgba(230,180,90,.45)', 4, [150 + k * 18, 310], [120 + k * 28, h]);
    poly(g, '#d9aa80', [164, 230], [220, 230], [236, 306], [150, 306]);
    face(g, 194, 172, 128, { skin: '#f0cda4', smile: 0.35 });
    g.fillStyle = '#5a3822';
    g.beginPath();
    g.moveTo(144, 200);
    g.bezierCurveTo(116, 70, 270, 66, 246, 210);
    g.bezierCurveTo(250, 120, 170, 112, 144, 200);
    g.fill();
    line(g, '#18120e', 3, [146, 136], [246, 134]);
    for (let k = 0; k < 9; k++) oval(g, '#1b1512', 152 + k * 10.6, 262 + Math.sin((k / 8) * PI) * 24, 5);
    // le pigeon, tenu comme une hermine
    orb(g, '#a9b0b8', '#4a5058', 232, 402, 66, 40, -0.35);
    poly(g, '#3f454d', [176, 424], [104, 468], [130, 480], [206, 440]);
    orb(g, '#5f8a7a', '#33384a', 284, 362, 24, 27);
    oval(g, '#e88b2c', 291, 356, 6);
    oval(g, '#111', 291, 356, 3);
    poly(g, '#d8c8a0', [304, 360], [326, 368], [304, 372]);
    for (let k = 0; k < 3; k++)
      line(g, 'rgba(40,44,52,.7)', 6, [196 + k * 18, 388 + k * 4], [184 + k * 20, 424]);
    curve(g, '#ecc49a', 21, [150, 470], [200, 452], [262, 424]);
    for (let k = 0; k < 4; k++)
      curve(g, '#ecc49a', 9, [236 + k * 6, 440 - k * 8], [262 + k * 5, 424 - k * 8], [284, 420 - k * 9]);
  },
  /** Le Tricheur au bonneteau. */
  tricheur(g, w, h) {
    wash(g, w, 0, h, '#17120f', '#241a14', '#120d0a');
    const people = [
      [116, 210, '#7a2a28', { smile: 0.6 }],
      [290, 176, '#2d4a5c', { smile: 0, skin: '#efc9a0' }],
      [420, 206, '#a8803a', { smile: 0.2, hair: '#5c3a1e' }],
      [560, 190, '#4f2c4a', { smile: -0.4, beard: true }],
    ];
    for (const [x, y, c, o] of people) {
      poly(
        g,
        c,
        [x - 92, h],
        [x - 76, y + 96],
        [x - 30, y + 62],
        [x + 34, y + 62],
        [x + 80, y + 96],
        [x + 96, h],
      );
      for (const k of [-46, 4, 48]) line(g, 'rgba(0,0,0,.35)', 7, [x + k * 0.8, y + 90], [x + k * 1.2, h]);
      poly(g, '#d8a981', [x - 17, y + 34], [x + 19, y + 34], [x + 26, y + 74], [x - 24, y + 74]);
      face(g, x, y, 104, o);
      g.fillStyle = o.hair || '#33211a';
      g.beginPath();
      g.ellipse(x, y - 24, 41, 34, 0, PI, TAU);
      g.fill();
    }
    oval(g, '#b2322a', 292, 134, 64, 15, -0.1);
    poly(g, '#b2322a', [252, 134], [264, 98], [318, 96], [332, 130]);
    curve(g, '#efe6d0', 11, [324, 108], [372, 74], [392, 98]);
    poly(g, '#6d3a24', [0, 404], [w, 390], [w, h], [0, h]);
    // les trois gobelets, et l'as de trèfle dans le dos
    for (const x of [214, 312, 410]) {
      poly(g, '#c79a3c', [x - 30, 452], [x + 30, 452], [x + 20, 388], [x - 20, 388]);
      line(g, '#f0d488', 6, [x - 15, 396], [x - 22, 446]);
    }
    orb(g, '#f0c884', '#a86c2c', 362, 456, 12);
    curve(g, '#e6ba8e', 20, [180, 372], [214, 366], [236, 382]);
    curve(g, '#e6ba8e', 20, [486, 380], [450, 372], [424, 384]);
    g.save();
    g.translate(48, 340);
    g.rotate(-0.4);
    g.fillStyle = '#f3ecd9';
    g.fillRect(-20, -30, 40, 60);
    g.fillStyle = '#1a1a1a';
    g.font = '38px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('\u2663', 0, 13);
    g.restore();
  },
  /** Tempête sur le bateau-mouche. */
  marine(g, w, h, r) {
    wash(g, w, 0, 300, '#39434e', '#7d7f78', '#c9b88e');
    for (let k = 0; k < 40; k++)
      oval(
        g,
        `rgba(${r() < 0.6 ? '44,50,60' : '220,206,166'},.22)`,
        r() * w,
        r() * 220,
        50 + r() * 70,
        18 + r() * 24,
        r() - 0.5,
      );
    wash(g, w, 270, h, '#5d7470', '#2a4448', '#13242c');
    for (let row = 0; row < 7; row++)
      for (let k = 0; k < 6; k++) {
        const y = 286 + row * 34,
          x = k * 100 + (row % 2) * 50 - 30;
        poly(
          g,
          row % 2 ? '#375a5c' : '#27454c',
          [x - 60, y + 40],
          [x - 10, y - 10 - row * 2],
          [x + 20, y],
          [x + 80, y + 44],
        );
        curve(
          g,
          'rgba(230,236,222,.8)',
          3 + row * 0.7,
          [x - 30, y + 8],
          [x - 8, y - 10 - row * 2],
          [x + 20, y + 2],
        );
      }
    g.save();
    g.translate(264, 300);
    g.rotate(-0.2);
    poly(g, '#e9e0cb', [-140, 0], [150, 0], [120, 40], [-120, 40]);
    poly(g, '#8a2a24', [-128, 24], [134, 24], [120, 40], [-120, 40]);
    poly(g, '#8fb0b8', [-104, -34], [96, -34], [112, 0], [-116, 0]);
    for (let x = -96; x <= 96; x += 24) line(g, '#efe6d2', 4, [x, -34], [x * 1.1, 0]);
    line(g, '#efe6d2', 6, [-108, -36], [100, -36]);
    line(g, '#4a3a2c', 4, [0, -36], [0, -80]);
    poly(g, '#29407c', [0, -80], [14, -78], [14, -60], [0, -62]);
    poly(g, '#efe6d2', [14, -78], [28, -76], [28, -58], [14, -60]);
    poly(g, '#b3271f', [28, -76], [42, -80], [42, -62], [28, -58]);
    g.restore();
    poly(g, '#2f5054', [60, 372], [180, 320], [300, 352], [430, 318], [500, 366], [512, 420], [40, 420]);
    curve(g, 'rgba(236,240,228,.9)', 7, [70, 366], [180, 318], [300, 350], [430, 316], [504, 364]);
  },
  /** Le Chat du gardien. */
  chat(g, w, h) {
    wash(g, w, 0, h, '#54361f', '#7a5230', '#3a2414');
    poly(g, '#7e1f26', [36, 330], [476, 330], [500, 470], [12, 470]);
    poly(g, '#a53038', [36, 330], [476, 330], [462, 366], [52, 366]);
    for (const x of [28, 484]) orb(g, '#e0b04a', '#7a5218', x, 440, 15, 26);
    orb(g, '#e39a4a', '#8a4a16', 262, 300, 160, 78);
    curve(g, '#c87a2c', 34, [404, 320], [468, 350], [440, 392], [352, 384]);
    for (let k = 0; k < 6; k++)
      curve(
        g,
        'rgba(110,52,14,.7)',
        9,
        [240 + k * 28, 232 + Math.abs(k - 2) * 5],
        [250 + k * 28, 270],
        [244 + k * 28, 306],
      );
    poly(g, '#d88a38', [90, 190], [98, 124], [146, 168]);
    poly(g, '#d88a38', [218, 190], [214, 124], [164, 168]);
    poly(g, '#e8b0a0', [102, 176], [106, 144], [132, 168]);
    poly(g, '#e8b0a0', [206, 176], [206, 144], [178, 168]);
    orb(g, '#eda85a', '#a85e20', 154, 226, 78, 68);
    for (const s of [-1, 1]) {
      oval(g, '#cfd860', 154 + s * 30, 218, 16, 12);
      oval(g, '#16110c', 154 + s * 30, 218, 4, 11);
      for (const k of [-1, 0, 1])
        line(g, '#f4ead4', 2, [154 + s * 26, 254 + k * 4], [154 + s * 92, 250 + k * 13]);
    }
    poly(g, '#c4605a', [146, 240], [162, 240], [154, 250]);
    curve(g, '#5a2c12', 3, [136, 260], [146, 264], [154, 252], [164, 264], [174, 260]);
    // la casquette de gardien
    poly(g, '#1d2a44', [92, 170], [216, 170], [204, 122], [104, 122]);
    oval(g, '#10182a', 154, 174, 72, 11);
    oval(g, '#d9b14c', 154, 146, 11);
    orb(g, '#f0c884', '#9a6428', 352, 372, 32, 18);
  },
};
/** Paysage de maître mineur : vallée, arbres, étang et trois moutons. */
function landscape(g, w, h, r) {
  const warm = r() < 0.5;
  wash(g, w, 0, h * 0.6, warm ? '#7a8fa8' : '#5d7f9c', warm ? '#e6c48a' : '#cfd6c4');
  for (let k = 0; k < 10; k++)
    oval(g, 'rgba(250,240,214,.35)', r() * w, r() * h * 0.35, 30 + r() * 30, 7 + r() * 9);
  hills(g, w, h * 0.5, 13, ['#7f94a0', '#76897a', '#69743f', '#4d5528', '#3a4020'], r);
  oval(g, '#a9bdb8', w * (0.3 + r() * 0.4), h * 0.84, 54, 11);
  tree(g, w * (r() < 0.5 ? 0.14 : 0.86), h * 0.98, h * 0.95, r);
  tree(g, w * (0.4 + r() * 0.25), h * 0.78, h * 0.34, r);
  for (let k = 0; k < 3; k++)
    orb(g, '#f3ecd8', '#8f866f', w * (0.3 + r() * 0.45), h * (0.88 + r() * 0.07), 8, 6);
}
/** Portrait d'un illustre inconnu sur fond sombre. */
function portrait(g, w, h, r) {
  const cx = w / 2,
    coat = ['#26303f', '#5a1f22', '#2e3d2a', '#4a3a2a'][Math.floor(r() * 4)],
    hair = ['#2b1c14', '#8a6a42', '#c9c2b4', '#5a2e18'][Math.floor(r() * 4)];
  wash(g, w, 0, h, '#1c1713', '#3a2d20', '#15100d');
  poly(
    g,
    coat,
    [22, h],
    [44, h * 0.76],
    [cx - 28, h * 0.64],
    [cx + 28, h * 0.64],
    [w - 44, h * 0.76],
    [w - 22, h],
  );
  oval(g, hair, cx, h * 0.38, 56, 66);
  poly(g, '#d2a27a', [cx - 16, h * 0.52], [cx + 16, h * 0.52], [cx + 22, h * 0.7], [cx - 22, h * 0.7]);
  poly(g, '#eee6d4', [cx - 32, h * 0.65], [cx + 32, h * 0.65], [cx + 12, h * 0.86], [cx - 12, h * 0.86]);
  face(g, cx, h * 0.41, 112, { hair, smile: r() - 0.3, beard: r() < 0.4 });
  g.fillStyle = hair;
  g.beginPath();
  g.ellipse(cx, h * 0.3, 46, 42, 0, PI, TAU);
  g.fill();
  if (r() < 0.6) baguette(g, w * 0.76, h * 0.8, 96, 15, -1.1);
}

/** Coups de pinceau dans les couleurs de la toile, puis le vernis jauni et ses bords sombres. */
function varnish(g, x, y, w, h, r) {
  const n = 128,
    small = document.createElement('canvas');
  small.width = small.height = n;
  const s = small.getContext('2d', { willReadFrequently: true });
  s.drawImage(g.canvas, x, y, w, h, 0, 0, n, n);
  const px = s.getImageData(0, 0, n, n).data;
  g.lineCap = 'round';
  for (let k = 0; k < (w * h) / 110; k++) {
    const a = r() * w,
      b = r() * h,
      i = (Math.floor((b / h) * n) * n + Math.floor((a / w) * n)) * 4,
      j = 0.82 + r() * 0.4,
      t = 0.5 + r() * 0.9,
      l = 3 + r() * 6;
    g.strokeStyle = `rgba(${px[i] * j},${px[i + 1] * j},${px[i + 2] * j},.16)`;
    g.lineWidth = 1.5 + r() * 3;
    g.beginPath();
    g.moveTo(a - Math.cos(t) * l, b - Math.sin(t) * l);
    g.lineTo(a + Math.cos(t) * l, b + Math.sin(t) * l);
    g.stroke();
  }
  g.fillStyle = 'rgba(150,104,40,.1)';
  g.fillRect(0, 0, w, h);
  const v = g.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.35,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.56,
  );
  v.addColorStop(0, 'rgba(30,18,8,0)');
  v.addColorStop(1, 'rgba(30,18,8,.5)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}

/** Peint toutes les toiles, une par une : pause() est attendue entre deux. Renvoie la texture. */
async function paintAll(pause) {
  let g;
  const tex = ctex(WIDE, TALL, (c) => (g = c));
  for (const [k, [name, [x, y, w, h]]] of Object.entries(CANVAS).entries()) {
    const r = mulberry(1503 + k);
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    (PAINT[name] ?? (name.startsWith('paysage') ? landscape : portrait))(g, w, h, r);
    varnish(g, x, y, w, h, r);
    g.restore();
    await pause();
  }
  tex.needsUpdate = true;
  return tex;
}
/** Cadre les UV (0 à 1) d'une géométrie sur une toile. */
function showCanvas(geo, name) {
  const [x, y, w, h] = CANVAS[name],
    uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + 2 + uv.getX(i) * (w - 4)) / WIDE, 1 - (y + h - 2 - uv.getY(i) * (h - 4)) / TALL);
  return geo;
}
/** Largeur d'une toile pour une hauteur de 1. */
const ratioOf = (name) => CANVAS[name][2] / CANVAS[name][3];

export { paintAll, ratioOf, showCanvas };
