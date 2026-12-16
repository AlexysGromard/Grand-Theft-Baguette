// Ce qui ne concerne que le joueur de ce navigateur : ses commandes, lues au clavier, à la souris et à la
// caméra, et les réactions aux événements de la simulation.
import { sfxBeep, sfxBoom, updAudio } from '../audio/audio.js';
import { on } from '../core/events.js';
import { settings } from '../core/settings.js';
import { K, S, cam, mouse, player, pp } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { aimTarget, mouseGround } from '../render/three/camera.js';
import { openShop } from '../ui/shop.js';
import { KMH, ORIGIN } from '../world/layout.js';
import { RADAR_WARN, radarAhead } from '../world/places.js';
import { act } from './act.js';
import { updGps } from './gps.js';
import { saveGame, updSave } from './save.js';
import { isThirdPerson, moveYaw, onVehicleChange, updView, view, viewYaw } from './view.js';
import { predictFire, walk } from '../entities/player.js';
import { carPairs, pushOutOfCars, updCar } from '../entities/vehicles.js';
import { updEffects } from '../net/mirror.js';
import { leaveCar, remoteBodies, remoteCars } from '../net/client.js';
import { feetOf } from '../entities/jump.js';
import { MUZZLE, climb } from '../systems/ballistics.js';
import { updBoats } from '../systems/boats.js';
import { updDebris, updParts } from '../systems/effects.js';
import { updPigeons } from '../systems/pigeons.js';
import { carGateOf } from '../systems/homes.js';
import { updPersonal, updZone } from './update.js';

/** Remplit player.cmd une fois par image, avant la simulation. */
function readInput() {
  const c = player.cmd,
    // les flèches sont au téléphone : on se déplace seulement avec ZQSD (WASD en QWERTY)
    fwd = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0),
    strafe = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
  c.fwd = fwd;
  c.strafe = strafe;
  c.fire = mouse.down;
  c.brake = !!K.Space;
  c.run = !!(K.ShiftLeft || K.ShiftRight);
  c.steering = settings.steering;
  c.yaw = viewYaw();
  c.look = c.aiming = c.turn = c.jump = false;
  c.up = null;
  c.mx = c.my = 0;
  // moveYaw garde un repère d'une image à l'autre : on ne l'appelle que lorsque le joueur marche
  if (!S.running || S.over || player.car) return;
  c.jump = !!K.Space;
  const tps = isThirdPerson();
  c.aiming = tps && (view.aiming || mouse.down);
  c.turn = tps && !c.aiming;
  if (tps) {
    // 3e personne : avancer = vers où regarde la caméra
    const yaw = moveYaw(fwd, strafe),
      fx = Math.cos(yaw),
      fy = Math.sin(yaw);
    c.mx = fx * fwd - fy * strafe;
    c.my = fy * fwd + fx * strafe;
  } else {
    // vue du dessus : avancer = vers le haut de l'écran (le nord)
    c.mx = strafe;
    c.my = -fwd;
  }
  // en visée (ou en tirant), le personnage regarde vers le viseur au centre de l'écran ; vue du dessus : la souris
  if (c.aiming) {
    const t = aimTarget(remoteBodies(), remoteCars());
    c.look = true;
    c.lookX = t.x;
    c.lookY = t.y;
    // montée depuis le canon, 12 unités devant le joueur (voir tryFire)
    c.up = climb(feetOf(player) + MUZZLE, t.z, hyp(t.x - player.x, t.y - player.y) - 12);
  } else if (!tps) {
    const hp = mouseGround();
    if (hp) {
      c.look = true;
      c.lookX = hp.x;
      c.lookY = hp.z;
    }
  }
}

function updCamera(dt) {
  const P = pp();
  let tx = P.x,
    ty = P.y;
  if (player.car) {
    const c = player.car;
    tx += c.vx * 14;
    ty += c.vy * 14;
  }
  if (!S.running) {
    const t = S.time * 0.004;
    tx = 1900 + ORIGIN + Math.cos(t) * 260;
    ty = 1700 + ORIGIN + Math.sin(t * 0.8) * 200;
  }
  const k = 1 - Math.pow(0.9, dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
}
/**
 * Pas de simulation en ligne : la ville vient du serveur (net/mirror.js). On ne calcule ici que nos
 * déplacements et le décor qui ne compte pas pour le jeu (pigeons, bateaux recalés par le serveur, particules).
 */
function predict(dt) {
  S.time += dt;
  player.cd = Math.max(0, player.cd - dt);
  if (S.running && !S.over) {
    if (!player.car && player.cmd.fire) predictFire(player);
    // les voitures des autres joueurs ne sont pas dans S.cars (dessinées à part) : obstacles en plus
    const others = remoteCars();
    if (!player.car) {
      walk(player, dt, others);
      pushOutOfCars(player, S.cars);
      pushOutOfCars(player, others);
    } else {
      updCar(player.car, dt);
      carPairs(player.car, others);
    }
  }
  updPigeons(dt);
  updBoats(dt);
  updParts(dt);
  updDebris(dt);
  updEffects(dt, remoteBodies());
  updPersonal(player, dt, true);
  if (S.running) updZone(player, dt);
}

// réglage « Impôts prélevés » : la simulation (en ligne, le serveur) le reçoit comme une action du joueur
let taxAsked = null,
  taxRetry = 0;
function syncTaxEvery() {
  const want = Number(settings.taxEvery);
  if (player.taxEvery === want || taxAsked === want || S.time < taxRetry) return;
  taxAsked = want;
  act('taxEvery', want).then((r) => {
    if (r) player.taxEvery = want;
    // refusé (mort, arrêté) : on redemande plus tard plutôt qu'à chaque réponse
    else taxRetry = S.time + 120;
    taxAsked = null;
  });
}

/** Après la simulation : caméra, vue, sons continus, GPS et sauvegarde du joueur local. */
// avertisseur radar : un bip en entrant dans la zone, puis des bips de plus en plus serrés en approchant
// tant qu'on roule au-dessus de la limite
let radarZone = null,
  radarBeepT = 0;
function updRadarBeep(dt) {
  const c = player.car,
    ahead = c && !S.over ? radarAhead(c.x, c.y, c.a) : null;
  if (!ahead) {
    radarZone = null;
    return;
  }
  if (ahead.r !== radarZone) {
    radarZone = ahead.r;
    radarBeepT = 0;
    sfxBeep(988, 0.12, 'sine', 0.1);
    return;
  }
  if (Math.abs(c.fwd) * KMH <= ahead.r.lim + (S.event?.radar || 0)) {
    radarBeepT = 0;
    return;
  }
  radarBeepT -= dt;
  if (radarBeepT <= 0) {
    sfxBeep(1568, 0.07, 'square', 0.07);
    radarBeepT = 8 + (40 * ahead.d) / RADAR_WARN; // en images : ~0,8 s à 300 m, ~0,13 s sous le radar
  }
}

function updLocal(dt) {
  syncTaxEvery();
  updRadarBeep(dt);
  if (S.running && !S.over) updGarageGate();
  updCamera(dt);
  updView(dt);
  updAudio(dt);
  if (S.running) {
    updGps(dt);
    updSave();
  }
}

on('vehicleChange', (pl, fromYaw) => {
  if (pl === player) onVehicleChange(fromYaw);
});
on('shop', (shop, pl) => {
  if (pl === player) openShop(shop);
});
// portail de Notre-Dame : la simulation (en ligne, le serveur) fait passer le joueur, puis fondu au noir
on('cathedral', async (pl) => {
  if (pl !== player || S.fadeT > 0) return;
  const r = await act('cathedral');
  if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return;
  player.x = cam.x = r.x;
  player.y = cam.y = r.y;
  if (Number.isFinite(r.a)) player.a = view.yaw = r.a;
  S.fadeT = 1;
});
// appartements : portes et ascenseurs à pied (touche E), rampe et porte du garage en voiture (on y roule)
function applyMove(r, fade) {
  if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return;
  // garée au parking par le serveur (en ligne) : on en descend ici aussi, sans attendre l'instantané
  if (r.foot && player.car) leaveCar(r.x, r.y);
  const c = player.car;
  if (r.car && c && c.id === r.car.id) {
    Object.assign(c, { x: r.car.x, y: r.car.y, a: r.car.a, vx: r.car.vx, vy: r.car.vy });
    c.fwd = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
    c.lat = 0;
  }
  player.x = cam.x = r.x;
  player.y = cam.y = r.y;
  if (Number.isFinite(r.a)) player.a = view.yaw = r.a;
  S.fadeT = fade;
}
let homeBusy = false;
async function goHome(fade) {
  if (homeBusy) return;
  homeBusy = true;
  try {
    applyMove(await act('home'), fade);
  } finally {
    homeBusy = false;
  }
}
on('home', (pl) => {
  if (pl === player && !(S.fadeT > 0)) goHome(1);
});
/** En voiture, à chaque image : on passe la rampe ou la porte du garage sans s'arrêter (court fondu). */
function updGarageGate() {
  if (player.car && !homeBusy && carGateOf(player)) goHome(0.45);
}
// le lit enregistre la partie (en ligne, c'est le serveur qui garde la progression)
on('slept', (pl) => {
  if (pl === player) saveGame();
});
// mort ou arrestation : il faudra recliquer pour tirer
on('playerDown', (pl) => {
  if (pl === player) mouse.down = false;
});
on('respawn', (pl) => {
  if (pl !== player) return;
  cam.x = player.x;
  cam.y = player.y;
});
// explosion : secousse et volume selon la distance à la caméra
on('explosion', (x, y, z = 0) => {
  const d = hyp(hyp(x - cam.x, y - cam.y), z);
  if (d >= 900) return;
  S.shake = Math.max(S.shake, 14 * (1 - d / 900));
  sfxBoom(1 - d / 900);
});

export { predict, readInput, updLocal };
