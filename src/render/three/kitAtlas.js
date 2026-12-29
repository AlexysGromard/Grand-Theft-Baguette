// Images du mobilier dans une seule texture : enseignes, affiches, fresques, rayures, panneaux.
import { TAU } from '../../core/utils.js';
import { GUINGUETTES } from '../../world/berges.js';
import { PERIPH_LIMIT } from '../../world/periph.js';
import { ctex } from './engine.js';

const W = 1024,
  H = 1024,
  WHITE = [8, 8], // pixel blanc des pièces peintes, qui n'ont pas d'image
  FONT = 'Anton, Impact, sans-serif';
const COLORS = {
  blanc: '#efece2',
  rouge: '#b3342a',
  jaune: '#e0a62a',
  bleu: '#2c5f8a',
  turquoise: '#2f8f86',
};
const barge = (g) => g.name.replace(/^.*«\s*|\s*»$/g, '');

// nom -> [x, y, largeur, hauteur] en pixels, et le dessin de la case
const AREAS = {},
  DRAW = {};
function area(name, x, y, w, h, draw) {
  AREAS[name] = [x, y, w, h];
  DRAW[name] = draw;
}
const text = (g, s, x, y, size, color, max, font = FONT, style = '') => {
  g.font = `${style} ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(s, x, y, max);
};
const fill = (g, color, x, y, w, h) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

[
  ...GUINGUETTES.map((g) => [barge(g), g.barge ? '#22384a' : '#7a2320', '#f7e3a8']),
  ['PANAME PLAGES', '#2f6f9f', '#ffffff'],
  ['↓  BERGES DE SEINE  ↓', '#17406b', '#ffffff'],
].forEach(([t, bg, fg], i) =>
  area(t, 0, 64 + i * 52, 512, 52, (g, w, h) => {
    fill(g, bg, 0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 3;
    g.strokeRect(6, 6, w - 12, h - 12);
    text(g, t, w / 2, h / 2 + 2, 32, fg, w - 34);
  }),
);
const MURALS = ['plouf', 'baguette', 'pigeon', 'vagues', 'sourire', 'metro'];
MURALS.forEach((m, i) =>
  area(m, 512 + (i % 2) * 256, 64 + (i >> 1) * 128, 256, 128, (g, w, h) => drawMural(g, m, w, h)),
);
['rouge', 'bleu', 'jaune', 'turquoise'].forEach((c, k) =>
  area('raye-' + c, 512 + k * 128, 448, 128, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) fill(g, COLORS[i % 2 ? 'blanc' : c], (i * w) / 8, 0, w / 8, h);
  }),
);

/* affiches des colonnes Morris et des kiosques, avec un liseré de papier */
const POSTERS = [
  ['#a5312a', '#f3dfae', 'BAGUETTE 2', 'LE RETOUR', 'baguette'],
  ['#1f2f40', '#e8c069', 'OPÉRA', 'LA GRÈVE', 'lune'],
  ['#d99a2b', '#6b1d1a', 'CIRQUE', 'DE PANAME', 'chapiteau'],
  ['#e7dcc2', '#1f5a4c', 'CROISSANT', 'EXPRESS', 'croissant'],
];
POSTERS.forEach(([bg, ink, l1, l2, motif], i) =>
  area('affiche' + i, i * 170, 520, 170, 250, (g, w, h) => {
    fill(g, '#ece6d6', 0, 0, w, h);
    fill(g, bg, 8, 8, w - 16, h - 16);
    g.save();
    g.translate(w / 2, h * 0.42);
    g.fillStyle = g.strokeStyle = ink;
    if (motif === 'baguette')
      for (const s of [-1, 1]) {
        g.save();
        g.rotate(s * 0.7);
        g.beginPath();
        g.ellipse(0, 0, 62, 11, 0, 0, TAU);
        g.fill();
        g.restore();
      }
    else if (motif === 'lune') {
      g.beginPath();
      g.arc(0, 0, 44, 0, TAU);
      g.fill();
      g.fillStyle = bg;
      g.beginPath();
      g.arc(16, -10, 38, 0, TAU);
      g.fill();
    } else if (motif === 'chapiteau')
      for (let k = -3; k < 3; k++) {
        if (k & 1) continue;
        g.beginPath();
        g.moveTo(0, -52);
        g.lineTo(k * 20, 44);
        g.lineTo(k * 20 + 20, 44);
        g.fill();
      }
    else {
      g.lineWidth = 26;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 26, 40, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    }
    g.restore();
    text(g, l1, w / 2, h - 66, 31, ink, w - 30);
    text(g, l2, w / 2, h - 34, 21, ink, w - 40);
    text(g, 'THÉÂTRE DE LA VILLE', w / 2, 24, 11, ink, w - 30, 'system-ui');
  }),
);
/* présentoir de journaux */
area('presse', 688, 520, 208, 250, (g, w, h) => {
  fill(g, '#2a2c2b', 0, 0, w, h);
  const C = ['#c9463a', '#e9e3d2', '#3b6ea5', '#e0b23c', '#4f8a5b', '#d7cfc0', '#7a3f6b', '#dd7f3c'];
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++) {
      const x = 6 + c * 40,
        y = 8 + r * 48,
        k = (r * 5 + c * 3 + r) % C.length;
      fill(g, C[k], x, y, 35, 43);
      fill(g, k === 1 || k === 5 ? '#23262a' : '#f4efe2', x + 3, y + 3, 29, 8);
      fill(g, 'rgba(0,0,0,.35)', x + 6, y + 17, 23, 15);
      fill(g, 'rgba(255,255,255,.6)', x + 3, y + 36, 20, 2);
    }
});
area('kiosque', 512, 782, 384, 46, (g, w, h) => {
  fill(g, '#1b3f2f', 0, 0, w, h);
  for (let k = 0; k < 3; k++)
    text(g, 'JOURNAUX', (k + 0.5) * (w / 3), h / 2 + 2, 26, '#e2c98a', 120, 'Georgia, serif');
});
area('metropolitain', 0, 782, 400, 62, (g, w, h) => {
  fill(g, '#e4d6a4', 0, 0, w, h);
  g.strokeStyle = '#2a5a41';
  g.lineWidth = 4;
  g.strokeRect(4, 4, w - 8, h - 8);
  text(g, 'MÉTROPOLITAIN', w / 2, h / 2 + 2, 42, '#24523a', w - 36, 'Georgia, serif');
});
/* escalier du métro : les marches s'enfoncent dans l'ombre */
area('marches', 0, 852, 256, 128, (g, w, h) => {
  const N = 9;
  for (let i = 0; i < N; i++) {
    const x = w - ((i + 1) * w) / N,
      k = 1 - i / N;
    fill(g, `rgb(${[122, 116, 106].map((c) => Math.round(c * k * k))})`, x, 0, w / N, h);
    fill(g, `rgba(0,0,0,.55)`, x, 0, 4, h);
    fill(g, `rgba(235,225,200,${0.45 * k * k})`, x + w / N - 5, 0, 3, h);
  }
});
area('limite', 400, 852, 128, 128, (g, w) => {
  const disc = (r, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(w / 2, w / 2, r, 0, TAU);
    g.fill();
  };
  fill(g, '#c8272b', 0, 0, w, w);
  disc(48, '#f3f1ea');
  text(g, String(PERIPH_LIMIT), w / 2, w / 2 + 4, 56, '#15171a', 80, 'system-ui', 'bold');
});
area('radar', 536, 852, 170, 128, (g, w, h) => {
  fill(g, '#f3f1ea', 0, 0, w, h);
  g.strokeStyle = '#15171a';
  g.lineWidth = 6;
  g.strokeRect(7, 7, w - 14, h - 14);
  fill(g, '#15171a', w / 2 - 24, 20, 48, 32);
  g.fillStyle = '#f3f1ea';
  g.beginPath();
  g.arc(w / 2, 36, 10, 0, TAU);
  g.fill();
  text(g, 'CONTRÔLE', w / 2, 74, 25, '#15171a', w - 30, 'system-ui', 'bold');
  text(g, 'RADAR', w / 2, 101, 25, '#15171a', w - 30, 'system-ui', 'bold');
});
area('ardoise', 714, 852, 90, 128, (g, w, h) => {
  fill(g, '#23282a', 0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.05)';
  for (let k = 0; k < 14; k++) g.fillRect((k * 37) % w, (k * 53) % h, 30, 12);
  text(g, 'Plat du jour', w / 2, 20, 15, '#efe9da', w - 12, 'Georgia, serif', 'italic');
  ['Moules frites', 'Jambon beurre', 'Œuf mayo', 'Crème brûlée', 'Pichet de rosé'].forEach((t, i) =>
    text(g, t, w / 2, 44 + i * 17, 11, i === 4 ? '#eeb0b0' : '#d8d2c2', w - 14, 'Georgia, serif', 'italic'),
  );
});
area('drapeau', 812, 852, 96, 64, (g, w, h) => {
  ['#1f3a86', '#efece2', '#c22a30'].forEach((c, i) => fill(g, c, (i * w) / 3, 0, w / 3 + 1, h));
});
area('damier', 812, 920, 96, 60, (g, w, h) => {
  // tissage du cannage des chaises de bistrot
  for (let x = 0; x < w; x += 6)
    for (let y = 0; y < h; y += 6) {
      const k = ((x + y) / 6) % 2;
      fill(g, k ? '#efe6cf' : '#8a2f2a', x, y, 6, 6);
      fill(g, 'rgba(0,0,0,.18)', x, y + 4, 6, 2);
    }
});

function drawMural(g, name, w, h) {
  const txt = (s, x, y, size, col) => text(g, s, x, y, size, col, w - 20);
  const bg = {
    plouf: '#2f6f9f',
    baguette: '#f0b429',
    pigeon: '#e58fa4',
    vagues: '#f4f1e8',
    sourire: '#35a79c',
  };
  g.fillStyle = bg[name] || '#22201f';
  g.fillRect(0, 0, w, h);
  if (name === 'plouf') {
    txt('PLOUF !', w / 2, h / 2, 74, '#fff');
    g.fillStyle = '#9cd3ee';
    for (let i = 0; i < 9; i++) g.fillRect(8 + i * 28, h - 16 - (i % 2) * 8, 20, 7);
  } else if (name === 'baguette') {
    g.save();
    g.translate(w / 2, h / 2 - 14);
    g.rotate(-0.2);
    g.fillStyle = '#8a4f1d';
    g.beginPath();
    g.ellipse(0, 0, 104, 20, 0, 0, TAU);
    g.fill();
    g.strokeStyle = '#f6d49b';
    g.lineWidth = 6;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(i * 26 - 8, -11);
      g.lineTo(i * 26 + 8, 11);
      g.stroke();
    }
    g.restore();
    txt('LIBERTÉ, ÉGALITÉ, BAGUETTE', w / 2, h - 20, 22, '#5b2d0c');
  } else if (name === 'pigeon') {
    // pigeon façon jeu d'arcade, en gros carreaux
    const P = [
      '..XXX.....',
      '.XXoXX....',
      'YXXXXX....',
      '..XXXXXXX.',
      '..XXXXXXXX',
      '...XXXXX..',
      '....Y.Y...',
    ];
    P.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === '.') return;
        g.fillStyle = c === 'X' ? '#3b4250' : c === 'o' ? '#fff' : '#e07b39';
        g.fillRect(w / 2 - 75 + x * 15, 11 + y * 15, 14, 14);
      }),
    );
  } else if (name === 'vagues') {
    ['#2f6f9f', '#35a79c', '#22384a'].forEach((c, k) => {
      g.strokeStyle = c;
      g.lineWidth = 12;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, 34 + k * 30 + Math.sin(x / 20 + k) * 11);
      g.stroke();
    });
  } else if (name === 'sourire') {
    txt('SOURIEZ,', w / 2, 38, 44, '#fff');
    txt("C'EST MARÉE BASSE", w / 2, 90, 34, '#f7e3a8');
  } else {
    txt('MÉTRO', w / 2, 26, 32, '#e07b39');
    txt('BOULOT', w / 2, 64, 32, '#f0b429');
    txt('PÉNICHE', w / 2, 102, 32, '#35a79c');
  }
}

const atlas = ctex(W, H, (g) => {
  fill(g, '#fff', 0, 0, W, H);
  for (const [name, [x, y, w, h]] of Object.entries(AREAS)) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    DRAW[name](g, w, h);
    g.restore();
  }
});

/** Place les UV d'une forme (0 à 1) dans la case d'une image, ou sur le pixel blanc si elle est peinte. */
function mapUV(geo, name) {
  const uv = geo.attributes.uv;
  if (!name) {
    for (let i = 0; i < uv.count; i++) uv.setXY(i, WHITE[0] / W, 1 - WHITE[1] / H);
    return geo;
  }
  const [x, y, w, h] = AREAS[name],
    pad = 2; // les versions réduites de la texture débordent un peu sur la case voisine
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (x + pad + uv.getX(i) * (w - 2 * pad)) / W,
      1 - (y + pad + (1 - uv.getY(i)) * (h - 2 * pad)) / H,
    );
  return geo;
}

export { MURALS, atlas, barge, mapUV };
