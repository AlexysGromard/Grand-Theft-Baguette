// Caméra 3D, transparence des bâtiments qui masquent le joueur, projections écran.
import * as T from 'three';
import { H, W } from '../../core/canvas.js';
import { S, cam, mouse, player, pp } from '../../core/state.js';
import { rand } from '../../core/utils.js';
import { occluders } from './city3d.js';
import { TV, TV2, camLook, camPos, camera, sun } from './engine.js';
import { settings } from '../../core/settings.js';

function cam3D() {
  if (!S.running) {
    const a = S.time * 0.0016;
    TV.set(1950 + Math.cos(a) * 620, 400, 1680 + Math.sin(a) * 620);
    TV2.set(1950, 30, 1650);
    camPos.lerp(TV, 0.05);
    camLook.lerp(TV2, 0.05);
  } else if (S.camMode === 1 && player.car) {
    const c = player.car,
      fx = Math.cos(c.a),
      fz = Math.sin(c.a);
    TV.set(c.x - fx * 115, 58, c.y - fz * 115);
    TV2.set(c.x + fx * 60, 14, c.y + fz * 60);
    camPos.lerp(TV, 0.12);
    camLook.lerp(TV2, 0.2);
  } else {
    const sp = player.car ? Math.abs(player.car.fwd) : 0,
      h = 320 + sp * 32;
    TV.set(cam.x, h, cam.y + h * 0.5);
    TV2.set(cam.x, 0, cam.y);
    camPos.lerp(TV, 0.15);
    camLook.lerp(TV2, 0.25);
  }
  camera.position.copy(camPos);
  if (S.shake && settings.shake) {
    camera.position.x += rand(-S.shake, S.shake);
    camera.position.y += rand(-S.shake, S.shake);
  }
  camera.lookAt(camLook);
  sun.position.set(camLook.x + 380, 720, camLook.z + 260);
  sun.target.position.copy(camLook);
}
const RAY = new T.Raycaster(),
  faded = new Set();
function setOp(o, a) {
  for (const m of o.material) {
    m.transparent = a < 1;
    m.opacity = a;
    m.depthWrite = a >= 1;
  }
}
function occlude() {
  for (const o of faded) setOp(o, 1);
  faded.clear();
  if (!S.running) return;
  const P = pp();
  TV.set(P.x, 12, P.y).sub(camera.position);
  const d = TV.length();
  RAY.set(camera.position, TV.normalize());
  RAY.far = d - 4;
  for (const h of RAY.intersectObjects(occluders, false)) {
    setOp(h.object, 0.25);
    faded.add(h.object);
  }
}
const PLANE = new T.Plane(new T.Vector3(0, 1, 0), -10),
  NDC = new T.Vector2(),
  HIT = new T.Vector3();
function mouseGround() {
  NDC.set((mouse.x / W) * 2 - 1, -(mouse.y / H) * 2 + 1);
  RAY.setFromCamera(NDC, camera);
  return RAY.ray.intersectPlane(PLANE, HIT);
}
const PV = new T.Vector3();
function project(x, h, y) {
  PV.set(x, h, y).project(camera);
  const behind = PV.z > 1;
  return {
    x: ((PV.x + 1) / 2) * W,
    y: ((1 - PV.y) / 2) * H,
    ok: !behind && PV.x > -1.1 && PV.x < 1.1 && PV.y > -1.1 && PV.y < 1.1,
    behind,
  };
}

export { cam3D, mouseGround, occlude, project };
