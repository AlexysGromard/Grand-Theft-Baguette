// Caméra 3D, transparence des bâtiments qui masquent le joueur, projections écran.
import * as T from 'three';
import { venueAt } from '../../world/interiors.js';
import { CEIL, GARAGE_CEIL, inHome, locate } from '../../world/homes.js';
import { H, W } from '../../core/canvas.js';
import { S, cam, mouse, player, pp } from '../../core/state.js';
import { clamp, rand } from '../../core/utils.js';
import { AIM, currentView, isThirdPerson, view, viewYaw } from '../../game/view.js';
import { occluders } from './city3d.js';
import { setSeeThrough } from './seeThrough.js';
import { SUN_DIR, TV, TV2, camLook, camPos, camera, renderer, sun } from './engine.js';
import { drunkLevel, wobble } from '../../systems/drunk.js';
import { settings } from '../../core/settings.js';
import { ORIGIN } from '../../world/layout.js';
import { feetOf } from '../../entities/jump.js';
import { livePeds, traceAim } from '../../systems/ballistics.js';
import { deckY } from '../../systems/boats.js';
import { groundY } from '../../world/quais.js';

/* ---------- 3e personne : épaule, poursuite, capot ---------- */
const PIVOT = new T.Vector3(),
  DIR = new T.Vector3(),
  RIGHT = new T.Vector3(),
  SHOULDER = new T.Vector3(),
  LOOK = new T.Vector3();
// paramètres lissés (zoom de visée, changement de vue)
const cur = { dist: 48, height: 22, side: 9, fov: 50, col: 48 };
const COLLISION_MARGIN = 4;

/** Distance libre depuis `from` dans la direction `dir` (unitaire), bornée à `max` : la caméra ne traverse pas les murs. */
const _ray = new T.Ray(),
  _hit = new T.Vector3();
function freeDistance(from, dir, max) {
  _ray.set(from, dir);
  let best = max + COLLISION_MARGIN;
  for (const box of occluders)
    if (_ray.intersectBox(box, _hit)) {
      const d = _hit.distanceTo(from);
      if (d < best) best = d;
    }
  return best < max + COLLISION_MARGIN ? Math.max(3, best - COLLISION_MARGIN) : max;
}

/** Altitude du sol sous le joueur (ou sa voiture) : quais bas, pont d'un bateau. */
function groundOf(P) {
  if (P.boat) return deckY(P.boat);
  return groundY(P.x, P.y, P.low);
}
/** Altitude de ses pieds : celle du sol, plus le saut. */
const feetY = (P) => groundOf(P) + (P === player ? player.z : 0);

function thirdPerson(v) {
  const c = player.car,
    aim = !c && view.aiming,
    p = aim ? AIM : v,
    k = aim ? 0.3 : 0.18; // l'entrée en visée est plus nerveuse
  const yaw = viewYaw(),
    pitch = c ? v.pitch + view.carPitch : view.pitch;
  DIR.set(Math.cos(pitch) * Math.cos(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
  RIGHT.set(-Math.sin(yaw), 0, Math.cos(yaw));
  const speedFov = c ? clamp(Math.abs(c.fwd) / 8, 0, 1) * 9 : 0; // sensation de vitesse
  cur.fov += (p.fov + speedFov - cur.fov) * k;

  if (v.hood) {
    // vue capot : posée sur l'avant de la voiture
    const fx = Math.cos(c.a),
      fz = Math.sin(c.a),
      fwd = c.m.l * 0.4,
      y = (c.m.bh || 8) + 3 + 7 + groundOf(c); // 3 = garde au sol, 7 = au-dessus du capot
    camPos.set(c.x + fx * fwd, y, c.y + fz * fwd);
    camera.position.copy(camPos);
    LOOK.copy(camPos).addScaledVector(DIR, 100);
  } else {
    // bus et camions : la caméra recule et monte avec la taille du véhicule
    const big = c ? Math.max(0, c.m.l - 60) : 0,
      // chez soi, les pièces font 4 à 6 m : la caméra se rapproche (au parking, les murs suffisent à l'arrêter)
      home = locate(cam.x, cam.y),
      tight = home?.part === 'flat' ? 0.75 : 1;
    cur.dist += ((p.dist + big * 0.9) * tight - cur.dist) * k;
    cur.height += (p.height + big * 0.2 - cur.height) * k;
    cur.side += (p.side - cur.side) * k;
    const P = pp();
    const gy = groundOf(P);
    PIVOT.set(P.x, cur.height + feetY(P), P.y);
    // l'épaule ne doit pas être dans un mur (personnage collé à une façade)
    const side = Math.min(cur.side, freeDistance(PIVOT, RIGHT, cur.side));
    SHOULDER.copy(PIVOT).addScaledVector(RIGHT, side);
    // recul : on rentre tout de suite devant un mur, on ressort en douceur
    TV.copy(DIR).negate();
    // en regardant vers le haut, la caméra descend : elle s'arrête au ras du sol
    const low = TV.y < 0 ? Math.max(8, (SHOULDER.y - gy - 4) / -TV.y) : Infinity,
      free = freeDistance(SHOULDER, TV, Math.min(cur.dist, low));
    cur.col = free < cur.col ? free : cur.col + (free - cur.col) * 0.08;
    camPos.copy(SHOULDER).addScaledVector(TV, Math.min(cur.col, cur.dist));
    if (camPos.y < gy + 3) camPos.y = gy + 3;
    if (home) camPos.y = Math.min(camPos.y, (home.part === 'garage' ? GARAGE_CEIL : CEIL) - 5);
    camera.position.copy(camPos);
    LOOK.copy(SHOULDER).addScaledVector(DIR, 100);
  }
  // centre de la zone visible (visibilité des objets, ombres, bulles) : un peu devant le joueur
  const P = pp();
  camLook.set(P.x + Math.cos(yaw) * 250, groundOf(P), P.y + Math.sin(yaw) * 250);
}

/* ---------- vue du dessus et écran titre ---------- */
function topDown() {
  cur.fov += (50 - cur.fov) * 0.15;
  cur.col = cur.dist; // repart à la bonne distance la prochaine fois
  if (!S.running) {
    const a = S.time * 0.0016;
    TV.set(1950 + ORIGIN + Math.cos(a) * 620, 400, 1680 + ORIGIN + Math.sin(a) * 620);
    TV2.set(1950 + ORIGIN, 30, 1650 + ORIGIN);
    camPos.lerp(TV, 0.05);
    camLook.lerp(TV2, 0.05);
  } else {
    // au-dessus des immeubles (plus hauts depuis la mise à l'échelle) ; dans un monument, au-dessus des voûtes
    const sp = player.car ? Math.abs(player.car.fwd) : 0,
      venue = venueAt(cam.x, cam.y)?.id,
      home = !venue && inHome(cam.x, cam.y),
      h = venue ? { notredame: 820, louvre: 460 }[venue] : home ? 360 : 400 + sp * 32;
    // dans la nef, presque à la verticale : en biais, les murs de 30 m cacheraient le joueur ; chez soi, une
    // maison de poupée vue d'en haut (les plafonds sont cachés)
    TV.set(cam.x, h, cam.y + h * (venue ? 0.1 : home ? 0.18 : 0.5));
    TV2.set(cam.x, 0, cam.y);
    camPos.lerp(TV, 0.15);
    camLook.lerp(TV2, 0.25);
  }
  camera.position.copy(camPos);
  LOOK.copy(camLook);
}

let lastFilter = '';
/** Flou quand on a bien bu, image terne et lumière qui pulse pendant la gueule de bois (filtre CSS du canvas 3D). */
function drunkFilter(lvl, t) {
  const blur = lvl > 0.25 ? (lvl - 0.25) * 2.4 : 0,
    f =
      (blur ? `blur(${blur.toFixed(1)}px) ` : '') +
      (player.drunk.hang > 0
        ? `saturate(0.55) brightness(${(0.84 + 0.08 * Math.sin(t * 2)).toFixed(2)})`
        : '');
  if (f !== lastFilter) renderer.domElement.style.filter = lastFilter = f;
}
function cam3D() {
  const v = currentView();
  if (isThirdPerson()) thirdPerson(v);
  else topDown();
  const lvl = drunkLevel(player.drunk.alc),
    t = S.time / 60,
    fov = cur.fov + lvl * 7 * Math.sin(t * 0.7);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  if (S.shake && settings.shake) {
    camera.position.x += rand(-S.shake, S.shake) * (isThirdPerson() ? 0.3 : 1);
    camera.position.y += rand(-S.shake, S.shake) * (isThirdPerson() ? 0.3 : 1);
  }
  camera.lookAt(LOOK);
  if (lvl > 0) {
    // ivresse : l'horizon tangue et le regard flotte
    camera.rotateZ(wobble(lvl, t * 0.8) * 0.14);
    camera.rotateY(wobble(lvl, t * 0.5 + 3) * 0.05);
  }
  drunkFilter(lvl, t);
  sun.position.copy(SUN_DIR);
}

const RAY = new T.Raycaster();
// Zone ajourée autour du joueur, large en vue du dessus. 3e personne : la caméra évite déjà les murs, on
// n'ajoure que ce qui coupe vraiment la ligne de vue (sinon les façades voisines seraient tramées).
const SEE_THROUGH_TOP = 40,
  SEE_THROUGH_TPS = 10;
const HALF_BODY = 5; // un angle de mur qui ne cache que la moitié du corps compte aussi
/** Un immeuble coupe-t-il la ligne de vue vers le joueur (TV), décalée de `side` ? */
function blocked(side) {
  const dx = TV.x - camera.position.x,
    dz = TV.z - camera.position.z,
    k = side / Math.max(1, Math.hypot(dx, dz)),
    d = TV2.set(dx - dz * k, TV.y - camera.position.y, dz + dx * k).length();
  return freeDistance(camera.position, TV2.divideScalar(d), d) < d;
}
/** Rend ajourés les murs entre la caméra et le joueur (voir seeThrough.js). */
function occlude() {
  if (!S.running) return setSeeThrough(camera.position, camera.position, 0);
  const P = pp();
  TV.set(P.x, 12, P.y);
  // dans toutes les vues, les murs ne sont ajourés que s'ils cachent le joueur : le reste du temps, ils coûtaient
  // plusieurs millisecondes par image (voir seeThrough.js)
  const radius = isThirdPerson() ? SEE_THROUGH_TPS : SEE_THROUGH_TOP;
  setSeeThrough(camera.position, TV, radius, [-HALF_BODY, 0, HALF_BODY].some(blocked));
}
const PLANE = new T.Plane(new T.Vector3(0, 1, 0), -10),
  NDC = new T.Vector2(),
  HIT = new T.Vector3();
function mouseGround() {
  NDC.set((mouse.x / W) * 2 - 1, -(mouse.y / H) * 2 + 1);
  RAY.setFromCamera(NDC, camera);
  return RAY.ray.intersectPlane(PLANE, HIT);
}
const CENTER = new T.Vector2(0, 0);
/**
 * Point { x, y, z } sous le viseur, au centre de l'écran : ce que la caméra montre là, passant, voiture, façade,
 * sol ou ciel. bodies et cars : les autres joueurs en ligne, qui ne sont pas dans S.
 */
function aimTarget(bodies = [], cars = []) {
  RAY.setFromCamera(CENTER, camera);
  const { origin: o, direction: d } = RAY.ray,
    // on ne vise qu'au-delà du joueur : ce qui est entre la caméra et lui ne compte pas
    from = Math.max(0, (player.x - o.x) * d.x + (player.y - o.z) * d.z) / (d.x * d.x + d.z * d.z || 1) + 12;
  return traceAim(
    { x: o.x, y: o.z, z: o.y },
    { x: d.x, y: d.z, z: d.y },
    from,
    livePeds()
      .concat(bodies)
      .map((p) => [p, feetOf(p)]),
    S.cars.concat(cars),
  );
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

export { aimTarget, cam3D, mouseGround, occlude, project };
