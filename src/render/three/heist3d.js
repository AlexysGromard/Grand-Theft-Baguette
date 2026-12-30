// Le casse du Louvre à l'écran (#175) : rideaux laser, lampes des gardiens, mur vide et tableau dans le dos.
// Tout est mobile, donc hors de la fusion du décor ; rien n'est dessiné hors du casse.
import * as T from 'three';
import { S, player } from '../../core/state.js';
import { feetOf } from '../../entities/jump.js';
import { remotes } from '../../net/client.js';
import { CIMAISE, JOCONDE, wy } from '../../world/louvre.js';
import { HALF_CONE, LASERS, SIGHT, NIGHT, laserAt, sightAlong } from '../../world/louvreHeist.js';
import { sightReach } from '../../systems/actorPeds.js';
import { ctex, scene } from './engine.js';
import { jocondeSkin } from './louvre3d.js';
import { lit } from './materials.js';

const add = (mesh) => {
  mesh.frustumCulled = false;
  mesh.userData.keep = true;
  scene.add(mesh);
  return mesh;
};
const _m = new T.Matrix4(),
  _q = new T.Quaternion(),
  _p = new T.Vector3(),
  _s = new T.Vector3(),
  _c = new T.Color(),
  UP = new T.Vector3(0, 1, 0);
const compose = (x, y, z, turn, w = 1, h = 1) =>
  _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, turn), _s.set(w, h, 1));

/* ---------- lasers ---------- */
const beams = ctex(128, 128, (g, w, h) => {
  g.fillStyle = '#300';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  for (let y = 10; y < h; y += 24) g.fillRect(0, y, w, 3);
});
const curtains = add(
  new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: beams,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    LASERS.length,
  ),
);
curtains.count = 0;

function drawLasers(h) {
  curtains.count = h?.step === NIGHT && h.cut <= 0 ? LASERS.length : 0;
  if (!curtains.count) return;
  LASERS.forEach((l, i) => {
    const dx = l.x1 - l.x0,
      dy = l.y1 - l.y0,
      on = laserAt(l, h.clock);
    curtains.setMatrixAt(
      i,
      compose(l.x0 + dx / 2, l.h / 2, l.y0 + dy / 2, -Math.atan2(dy, dx), Math.hypot(dx, dy), l.h),
    );
    curtains.setColorAt(i, _c.setRGB(3.2 * on, 0.12 * on, 0.1 * on));
  });
  curtains.instanceMatrix.needsUpdate = true;
  curtains.instanceColor.needsUpdate = true;
}

/* ---------- ce que voient les gardiens ---------- */
const RAYS = 20,
  GUARDS = 10, // gardiens du Louvre et des missions
  RING = RAYS + 2; // l'oeil, puis un point par rayon
const conePos = new T.BufferAttribute(new Float32Array(GUARDS * RING * 3), 3);
const coneGeo = new T.BufferGeometry().setAttribute('position', conePos);
coneGeo.setIndex(
  Array.from({ length: GUARDS }, (_, g) =>
    Array.from({ length: RAYS }, (_, k) => [g * RING, g * RING + k + 2, g * RING + k + 1]).flat(),
  ).flat(),
);
const cones = add(
  new T.Mesh(
    coneGeo,
    new T.MeshBasicMaterial({
      color: '#ffe9a0',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  ),
);

function drawCones(h) {
  let n = 0;
  for (const p of S.peds) {
    // gardien du Louvre pendant un casse (sans alarme), ou gardien et filé méfiant d'une mission
    const range = p.night ? (h && !h.alarm ? SIGHT : 0) : p.cone;
    if (!range || p.state === 'knock' || p.state === 'dead' || n === GUARDS) continue;
    const base = n++ * RING,
      half = (!p.night && p.coneHalf) || HALF_CONE;
    conePos.setXYZ(base, p.x, 0.7, p.y);
    for (let k = 0; k <= RAYS; k++) {
      const a = p.a - half + (2 * half * k) / RAYS,
        d = p.night ? sightAlong(p, a) : sightReach(p, a, range);
      conePos.setXYZ(base + k + 1, p.x + Math.cos(a) * d, 0.7, p.y + Math.sin(a) * d);
    }
  }
  cones.visible = n > 0;
  coneGeo.setDrawRange(0, n * RAYS * 3);
  conePos.needsUpdate = n > 0;
}

/* ---------- le tableau ---------- */
// le mur vide, devant la toile restée sur la cimaise
const blank = add(new T.Mesh(new T.PlaneGeometry(15.8, 20.2), lit({ color: '#24314d', roughness: 0.9 })));
blank.position.set(JOCONDE.x, JOCONDE.h, wy(CIMAISE.v1) + 1.4);
blank.visible = false;

const CARRIERS = 16;
let loot = null; // créé au premier besoin : la toile est peinte pendant le chargement
function lootMeshes() {
  const { geometry, material } = jocondeSkin(7, 9);
  const pool = (geo, mat) => add(new T.InstancedMesh(geo, mat, CARRIERS));
  return [
    pool(geometry, material),
    pool(new T.BoxGeometry(8.4, 10.4, 0.7), lit({ color: '#b98b35', roughness: 0.45, metalness: 0.5 })),
  ];
}
function carry(o, n) {
  const fx = Math.cos(o.a),
    fy = Math.sin(o.a),
    turn = -o.a - Math.PI / 2,
    y = feetOf(o) + 14;
  loot ??= lootMeshes();
  loot[0].setMatrixAt(n, compose(o.x - fx * 4.4, y, o.y - fy * 4.4, turn));
  loot[1].setMatrixAt(n, compose(o.x - fx * 3.9, y, o.y - fy * 3.9, turn));
}

function drawLoot() {
  let n = 0;
  if (player.heist?.art && !player.car && !player.over) carry(player, n++);
  let gone = !!player.heist?.art;
  for (const { view } of remotes.values()) {
    if (!view?.art) continue;
    gone = true;
    if (!view.car && !view.dead && n < CARRIERS) carry(view, n++);
  }
  blank.visible = gone;
  if (loot)
    for (const m of loot) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
}

function drawHeist3d() {
  drawLasers(player.heist);
  drawCones(player.heist);
  drawLoot();
}

export { drawHeist3d };
