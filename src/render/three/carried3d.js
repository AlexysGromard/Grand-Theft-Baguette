// Objets de mission portés par les joueurs (m.carry) : dossier sous le bras, toile dans le dos, mallette à la
// main. Le joueur local comme les autres ; ils passent par les réserves communes, sans appel de dessin en plus.
import * as T from 'three';
import { player } from '../../core/state.js';
import { feetOf } from '../../entities/jump.js';
import { remotes } from '../../net/client.js';
import { color } from './instancing.js';
import { POOL, local } from './pools.js';

const box = (col, x, y, z, sx, sy, sz) => ({ col: color(col), m: local(x, y, z, sx, sy, sz) });
/** Pièces de chaque objet, dans le repère du joueur (x vers l'avant, y vers le haut, depuis les pieds). */
const MODELS = {
  dossier: [box('#d9c49a', 0.5, 13.5, -3.6, 7, 9, 0.8), box('#b0392b', 0.5, 13.5, -3.1, 7.2, 1.2, 0.3)],
  toile: [box('#b98b35', -4.2, 14, 0, 0.8, 10.4, 8.4), box('#4f5b3a', -4.7, 14, 0, 0.3, 9, 7)],
  mallette: [
    box('#3b2416', 0.6, 4.6, 4.4, 9, 6.4, 2.6),
    box('#c9a227', 0.6, 6.4, 5.8, 1.6, 1, 0.3),
    box('#1c1a19', 0.6, 8.3, 4.4, 3.6, 1, 0.8),
  ],
};

const _base = new T.Matrix4(),
  _world = new T.Matrix4(),
  _q = new T.Quaternion(),
  _up = new T.Vector3(0, 1, 0),
  _one = new T.Vector3(1, 1, 1),
  _p = new T.Vector3();

function draw(o, kind) {
  _q.setFromAxisAngle(_up, -o.a);
  _base.compose(_p.set(o.x, feetOf(o), o.y), _q, _one);
  for (const part of MODELS[kind]) POOL.box.push(_world.multiplyMatrices(_base, part.m), part.col);
}

/** À chaque image, entre l'ouverture et la fermeture des réserves. */
function drawCarried() {
  if (MODELS[player.carry] && !player.car && !player.over) draw(player, player.carry);
  for (const { view } of remotes.values())
    if (view && MODELS[view.carry] && !view.car && !view.dead) draw(view, view.carry);
}

export { drawCarried };
