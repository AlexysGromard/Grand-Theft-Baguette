// Tracé du GPS au sol (ruban sur la chaussée) et colonne lumineuse sur le repère.
import * as T from 'three';
import { pp } from '../../core/state.js';
import { gps } from '../../game/gps.js';
import { scene } from './engine.js';

const MAX_SEG = 64,
  HALF_W = 4, // demi-largeur du ruban
  Y = 0.9; // juste au-dessus du sol

const geo = new T.BufferGeometry();
geo.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX_SEG * 6 * 3), 3));
// opaque : les recouvrements aux virages ne se voient pas
const mRoute = new T.MeshBasicMaterial({ color: 0xc58cff, side: T.DoubleSide });
const ribbon = new T.Mesh(geo, mRoute);
ribbon.frustumCulled = false;
ribbon.visible = false;
scene.add(ribbon);

const beam = new T.Mesh(
  new T.CylinderGeometry(14, 14, 170, 18, 1, true),
  new T.MeshBasicMaterial({
    color: 0xc58cff,
    transparent: true,
    opacity: 0.35,
    side: T.DoubleSide,
    depthWrite: false,
  }),
);
beam.visible = false;
scene.add(beam);

let builtVersion = -1;
function rebuild(pts) {
  const a = geo.attributes.position.array;
  let n = 0;
  const put = (x, y) => {
    a[n * 3] = x;
    a[n * 3 + 1] = Y;
    a[n * 3 + 2] = y;
    n++;
  };
  for (let k = 0; k + 1 < pts.length && n < MAX_SEG * 6; k++) {
    const p = pts[k],
      q = pts[k + 1],
      dx = q.x - p.x,
      dy = q.y - p.y,
      len = Math.hypot(dx, dy);
    if (len < 1) continue;
    // on prolonge chaque tronçon d'une demi-largeur pour que les virages soient pleins
    const ux = dx / len,
      uy = dy / len,
      nx = -uy * HALF_W,
      ny = ux * HALF_W;
    const ax = p.x - ux * HALF_W,
      ay = p.y - uy * HALF_W,
      bx = q.x + ux * HALF_W,
      by = q.y + uy * HALF_W;
    put(ax + nx, ay + ny);
    put(bx + nx, by + ny);
    put(ax - nx, ay - ny);
    put(ax - nx, ay - ny);
    put(bx + nx, by + ny);
    put(bx - nx, by - ny);
  }
  geo.setDrawRange(0, n);
  geo.attributes.position.needsUpdate = true;
}

function syncGps3D() {
  const r = gps.route;
  ribbon.visible = !!r;
  beam.visible = !!gps.waypoint;
  if (gps.waypoint) {
    beam.position.set(gps.waypoint.x, 85, gps.waypoint.y);
    beam.rotation.y += 0.02;
  }
  if (!r || builtVersion === gps.version) return;
  builtVersion = gps.version;
  mRoute.color.set(r.kind === 'job' ? 0x2ee86b : 0xc58cff);
  const P = pp();
  rebuild([{ x: P.x, y: P.y }, ...r.road, r.to]);
}

export { syncGps3D };
