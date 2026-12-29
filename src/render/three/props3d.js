// Modèles low-poly du mobilier parisien (voir world/props.js pour le placement).
// Tout est statique : construit avant la fusion de la ville (city3d.js), donc quelques appels GPU seulement.
import * as T from 'three';
import { TAU } from '../../core/utils.js';
import { PROPS, STREET_PROPS, TOUGH } from '../../world/props.js';
import { ctex, mat } from './engine.js';
import { lit } from './materials.js';

const VERT = '#1f4a33', // vert « mobilier parisien »
  FONTE = '#1c2621',
  OR = '#c9a227';

// géométries partagées (taille 1 : la taille réelle est donnée par l'échelle de chaque morceau)
const G = {
  box: new T.BoxGeometry(1, 1, 1),
  cyl8: new T.CylinderGeometry(1, 1, 1, 8),
  cyl16: new T.CylinderGeometry(1, 1, 1, 16),
  hex: new T.CylinderGeometry(1, 1, 1, 6),
  cone8: new T.ConeGeometry(1, 1, 8),
  cone6: new T.ConeGeometry(1, 1, 6),
  cone4: new T.ConeGeometry(1, 1, 4),
  sphere: new T.SphereGeometry(1, 8, 6),
};

/* textures dessinées */
const POSTERS = [
  ['#c0392b', 'BAGUETTE 2', 'LE RETOUR'],
  ['#2c3e50', 'OPÉRA', 'LA GRÈVE'],
  ['#e1a730', 'CIRQUE', 'DE PANAME'],
  ['#16a085', 'CROISSANT', 'EXPRESS'],
];
const posterMat = lit({
  map: ctex(256, 64, (g, w, h) => {
    const pw = w / POSTERS.length;
    POSTERS.forEach(([bg, l1, l2], i) => {
      g.fillStyle = bg;
      g.fillRect(i * pw + 2, 2, pw - 4, h - 4);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = 'bold 13px system-ui';
      g.fillText(l1, i * pw + pw / 2, 28);
      g.font = '11px system-ui';
      g.fillText(l2, i * pw + pw / 2, 46);
    });
  }),
});
const metroSign = new T.MeshBasicMaterial({
  side: T.DoubleSide,
  map: ctex(256, 40, (g, w, h) => {
    g.fillStyle = '#e8dcae';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1f4a33';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
    g.fillStyle = '#1f4a33';
    g.font = 'bold 22px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MÉTROPOLITAIN', w / 2, h / 2 + 1);
  }),
});
const lampGlass = new T.MeshBasicMaterial({ color: 0xfff1c4 });
const metroLamp = new T.MeshBasicMaterial({ color: 0xff9a3c });
// éteintes le jour : un matériau qui ignore l'éclairage, allumé en plein midi, brillait en blanc fluo
const LIT = {
    glass: new T.Color(0xffd9a0).multiplyScalar(5),
    metro: new T.Color(0xff7a1c).multiplyScalar(4),
  },
  OFF = { glass: new T.Color(0x9da29c), metro: new T.Color(0x8a5a36) };
/** Lanternes des réverbères et globes du métro : k = 0 éteints (jour), 1 allumés (nuit). */
function lightLamps(k) {
  lampGlass.color.copy(OFF.glass).lerp(LIT.glass, k);
  metroLamp.color.copy(OFF.metro).lerp(LIT.metro, k);
}

/** Ajoute un morceau à un groupe : forme, matériau (couleur ou matériau), position, échelle, rotation y. */
function part(g, geo, m, x, y, z, sx, sy, sz, ry = 0) {
  const me = new T.Mesh(geo, typeof m === 'string' ? mat(m) : m);
  me.position.set(x, y, z);
  me.scale.set(sx, sy, sz);
  me.rotation.y = ry;
  me.castShadow = true;
  g.add(me);
  return me;
}

// Dans chaque modèle, +x pointe vers la rue et z longe le trottoir.
const BUILD = {
  lamp(g) {
    part(g, G.cyl8, FONTE, 0, 3, 0, 2.6, 6, 2.6);
    part(g, G.cyl8, FONTE, 0, 36, 0, 1.1, 66, 1.1);
    part(g, G.box, lampGlass, 0, 73, 0, 6, 8, 6);
    part(g, G.cone4, FONTE, 0, 80, 0, 5.5, 5, 5.5, Math.PI / 4);
  },
  morris(g) {
    part(g, G.cyl16, VERT, 0, 3, 0, 9.5, 6, 9.5);
    part(g, G.cyl16, posterMat, 0, 21, 0, 9, 30, 9);
    part(g, G.cyl16, VERT, 0, 38, 0, 9.6, 4, 9.6);
    part(g, G.cone8, VERT, 0, 45, 0, 11, 10, 11);
    part(g, G.sphere, OR, 0, 51, 0, 1.6, 1.6, 1.6);
  },
  wallace(g) {
    part(g, G.cyl8, VERT, 0, 3, 0, 6, 6, 6);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      part(g, G.cyl8, VERT, Math.cos(a) * 3.2, 15, Math.sin(a) * 3.2, 0.9, 18, 0.9);
    }
    part(g, G.cyl8, VERT, 0, 25, 0, 6.5, 2, 6.5);
    part(g, G.cone8, VERT, 0, 30, 0, 6.5, 8, 6.5);
    part(g, G.sphere, VERT, 0, 35, 0, 1.4, 1.4, 1.4);
  },
  kiosque(g) {
    part(g, G.hex, VERT, 0, 15, 0, 10, 30, 10);
    part(g, G.hex, '#e3b23c', 0, 27, 0, 10.3, 4, 10.3);
    part(g, G.cone6, VERT, 0, 36, 0, 12.5, 10, 12.5);
    part(g, G.sphere, OR, 0, 42, 0, 1.6, 1.6, 1.6);
  },
  banc(g) {
    part(g, G.box, '#2d5a3d', 0, 6, 0, 7, 1.4, 26);
    part(g, G.box, '#2d5a3d', -3.4, 10, 0, 1.2, 7, 26);
    for (const z of [-11, 11]) part(g, G.box, FONTE, 0, 3, z, 6, 6, 1.2);
  },
  poubelle(g) {
    part(g, G.cyl8, '#cfd6d2', 0, 6, 0, 3.2, 10, 3.2);
    part(g, G.cyl8, VERT, 0, 11, 0, 3.6, 1, 3.6);
    part(g, G.cyl8, VERT, 0, 5.5, 0, 0.6, 11, 0.6);
  },
  terrasse(g) {
    part(g, G.cyl16, '#3b3b3b', 0, 11, 0, 5, 0.8, 5);
    part(g, G.cyl8, '#3b3b3b', 0, 5.5, 0, 0.6, 11, 0.6);
    for (const [z, c] of [
      [-8, '#b5793a'],
      [8, '#b0302b'],
    ]) {
      part(g, G.box, c, 0, 7, z, 4.5, 1, 4.5);
      part(g, G.box, c, 0, 10, z + Math.sign(z) * 2.2, 4.5, 6, 0.8);
    }
  },
  metro(g) {
    // trémie de l'escalier (sombre), bordée d'une balustrade sur trois côtés
    part(g, G.box, '#141414', 0, 0.3, 0, 14, 0.6, 32);
    part(g, G.box, VERT, -7, 4.5, 0, 1, 9, 32);
    for (const z of [-16, 16]) part(g, G.box, VERT, 0, 4.5, z, 14, 9, 1);
    // les deux mâts Art nouveau, leurs lampes orange et l'enseigne
    for (const z of [-15, 15]) {
      part(g, G.cyl8, VERT, 6, 26, z, 1.2, 52, 1.2);
      part(g, G.sphere, metroLamp, 6, 53, z, 2.6, 3.4, 2.6);
    }
    part(g, G.box, VERT, 6, 46, 0, 2, 2, 31);
    const sign = new T.Mesh(new T.PlaneGeometry(26, 5), metroSign);
    sign.position.set(6.2, 42, 0);
    sign.rotation.y = Math.PI / 2;
    g.add(sign);
  },
};

/** Construit tout le mobilier dans la scène (à appeler avant la fusion de la ville). */
function buildProps(scene) {
  [...PROPS, ...STREET_PROPS].forEach((p, i) => {
    const g = new T.Group();
    BUILD[p.type](g);
    if (p.type in TOUGH) g.userData.breakId = i; // cassable : effacé du décor fusionné quand on le renverse
    g.position.set(p.x, 0, p.y);
    g.rotation.y = -p.a; // +x du modèle vers la rue
    scene.add(g);
  });
  return PROPS.length;
}

export { buildProps, lampGlass, lightLamps };
