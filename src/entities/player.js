// Joueur : armes, tir, déplacements, voitures et interactions.
import { sfxAlert, sfxBeep, sfxGun, sfxHonk, sfxNoise, sfxShotgun } from '../audio/audio.js';
import { K, S, mouse, player, pp } from '../core/state.js';
import { angDiff, hyp, pick, rand } from '../core/utils.js';
import { isThirdPerson, moveYaw, onVehicleChange, view, viewYaw } from '../game/view.js';
import { copsNear, hitPed, makePed, say } from './peds.js';
import { obj, toast } from '../game/objectives.js';
import { busted, wasted } from '../game/update.js';
import { aimTarget, mouseGround } from '../render/three/camera.js';
import { popText, spawnBullet } from '../systems/effects.js';
import { openShop } from '../ui/shop.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { SHOPS } from '../world/places.js';

/* ================= JOUEUR ================= */
const WEAP = ['fists', 'baguette', 'pistol', 'shotgun'];
const WLABEL = {
  fists: '👊 Poings',
  baguette: '🥖 Baguette',
  pistol: '🔫 Pistolet',
  shotgun: '💥 Fusil à pompe',
};
function selectWeapon(w) {
  if (player.owned[w]) {
    player.weapon = w;
  }
}
function cycleWeapon(d) {
  const own = WEAP.filter((w) => player.owned[w]);
  let i = own.indexOf(player.weapon);
  i = (i + d + own.length) % own.length;
  player.weapon = own[i];
}
function heal(n) {
  player.hp = Math.min(100, player.hp + n);
}
function hurtPlayer(d, quiet) {
  if (S.over || !S.running) return;
  if (player.armor > 0) {
    const a = Math.min(player.armor, d * 0.7);
    player.armor -= a;
    d -= a;
  }
  player.hp -= d;
  if (!quiet) S.hurtT = 20;
  if (player.hp <= 0) {
    player.hp = 0;
    wasted();
  }
}
function addWanted(n, why) {
  if (S.over || !S.running) return;
  const b = S.wanted;
  S.wanted = Math.min(5, S.wanted + n);
  S.calm = 0;
  if (S.wanted > b) {
    toast('🚨 ' + why);
    sfxAlert();
  }
  if (S.wanted >= 3) obj('w3');
}
function tryFire() {
  const w = player.weapon;
  if (player.cd > 0) return;
  const a = player.a,
    fx = Math.cos(a),
    fy = Math.sin(a);
  if (w === 'fists' || w === 'baguette') {
    player.cd = w === 'baguette' ? 26 : 20;
    player.swing = 10;
    let hit = false;
    const reach = w === 'baguette' ? 38 : 28;
    for (const p of S.peds) {
      if (p.state === 'dead') continue;
      const dx = p.x - player.x,
        dy = p.y - player.y,
        d = hyp(dx, dy);
      if (d < reach && d > 0 && Math.abs(angDiff(a, Math.atan2(dy, dx))) < 1) {
        hitPed(p, w === 'baguette' ? 28 : 14, (dx / d) * 3, (dy / d) * 3, 'player');
        hit = true;
        popText(
          p.x,
          p.y - 16,
          w === 'baguette' ? pick(['CRAC !', 'CROUSTI !', 'SHBLAM !']) : pick(['PAF !', 'POW !', 'BIM !']),
          '#ffd93b',
          18,
        );
      }
    }
    sfxNoise(0.08, hit ? 0.3 : 0.08, hit ? 700 : 2500);
    if (w === 'baguette' && hit) {
      player.bagDur--;
      if (player.bagDur <= 0) {
        player.owned.baguette = false;
        player.weapon = 'fists';
        toast('🥖 Ta baguette a cassé. Elle était rassie de toute façon.');
      }
    }
    return;
  }
  if (player.ammo[w] <= 0) {
    player.cd = 20;
    sfxBeep(200, 0.05, 'square', 0.1);
    toast("Plus de munitions ! Direction l'armurerie de la Cité.");
    return;
  }
  player.ammo[w]--;
  if (w === 'pistol') {
    player.cd = 13;
    spawnBullet(player.x + fx * 12, player.y + fy * 12, a + rand(-0.04, 0.04), 15, 'player', 26);
    sfxGun(1);
  } else {
    player.cd = 48;
    for (let i = 0; i < 7; i++)
      spawnBullet(
        player.x + fx * 12,
        player.y + fy * 12,
        a + rand(-0.22, 0.22),
        rand(12, 15),
        'player',
        15,
        22,
      );
    sfxShotgun();
    S.shake = Math.max(S.shake, 4);
  }
  S.parts.push({
    x: player.x + fx * 16,
    y: player.y + fy * 16,
    vx: 0,
    vy: 0,
    life: 4,
    max: 4,
    size: 9,
    type: 'muzzle',
  });
  S.noise = { x: player.x, y: player.y, t: S.time };
  if (copsNear(player, 550)) {
    if (S.wanted < 1) addWanted(1, 'Coups de feu signalés !');
    else S.calm = 0;
  }
}
function updatePlayer(dt) {
  player.cd = Math.max(0, player.cd - dt);
  player.hitCd = Math.max(0, player.hitCd - dt);
  if (player.swing > 0) player.swing -= dt;
  if (player.car) {
    if (mouse.down && player.cd <= 0) {
      honkPlayer();
      player.cd = 30;
    }
  } else {
    const fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0),
      strafe = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    const tps = isThirdPerson(),
      aiming = tps && (view.aiming || mouse.down);
    let mx, my;
    if (tps) {
      // 3e personne : avancer = vers où regarde la caméra
      const yaw = moveYaw(fwd, strafe),
        fx = Math.cos(yaw),
        fy = Math.sin(yaw);
      mx = fx * fwd - fy * strafe;
      my = fy * fwd + fx * strafe;
    } else {
      // vue du dessus : avancer = vers le haut de l'écran (le nord)
      mx = strafe;
      my = -fwd;
    }
    const run = (K.ShiftLeft || K.ShiftRight) && !aiming,
      sp = (run ? 3.3 : 2.1) * (aiming ? 0.65 : 1) * (S.gasOn > 0 ? 0.7 : 1);
    if (mx || my) {
      const l = hyp(mx, my);
      player.x += (mx / l) * sp * dt;
      player.y += (my / l) * sp * dt;
      player.walk += dt * (run ? 1.4 : 1);
      player.moving = true;
      // sans viser, le personnage se tourne dans le sens de la marche
      if (tps && !aiming) player.a += angDiff(player.a, Math.atan2(my, mx)) * Math.min(1, 0.25 * dt);
    } else player.moving = false;
    player.x += player.kx * dt;
    player.y += player.ky * dt;
    const f = Math.pow(0.88, dt);
    player.kx *= f;
    player.ky *= f;
    collideCircle(player, 0, 0, 8);
    if (aiming) {
      // en visée (ou en tirant), le personnage regarde vers le viseur au centre de l'écran
      const t = aimTarget();
      player.a = Math.atan2(t.y - player.y, t.x - player.x);
    } else if (!tps) {
      const hp = mouseGround();
      if (hp) player.a = Math.atan2(hp.z - player.y, hp.x - player.x);
    }
    if (mouse.down) tryFire();
  }
  let near = false;
  if (S.wanted > 0 && S.wanted <= 2 && (!player.car || Math.abs(player.car.fwd) < 0.4)) {
    const P = pp(),
      r = player.car ? 40 : 24;
    for (const p of S.peds)
      if (p.type === 'cop' && p.state === 'chase' && hyp(p.x - P.x, p.y - P.y) < r) {
        near = true;
        break;
      }
  }
  if (near) {
    player.arrest += dt;
    if (player.arrest > 100) busted();
  } else player.arrest = Math.max(0, player.arrest - dt * 2);
}
function enterCar(c) {
  if (c.driver && !c.player) {
    const lx = Math.sin(c.a),
      ly = -Math.cos(c.a);
    if (c.cop || c.m.police) {
      addWanted(c.m.crs ? 2 : 1, "Vol d'un véhicule de police !");
      const p = makePed(c.m.crs ? 'crs' : 'cop', c.x + lx * (c.m.w / 2 + 12), c.y + ly * (c.m.w / 2 + 12));
      p.van = true;
      p.state = 'chase';
      collideCircle(p, 0, 0, 7);
      S.peds.push(p);
    } else {
      const p = makePed('civ', c.x + lx * (c.m.w / 2 + 12), c.y + ly * (c.m.w / 2 + 12));
      p.blk = nearestBlock(p.x, p.y);
      p.state = 'return';
      p.fleeT = 200;
      collideCircle(p, 0, 0, 7);
      say(p, pick(['Ma voiture !', 'Au voleur !', "Mais c'est pas vrai !", 'Mon crédit auto !']));
      S.peds.push(p);
      if (copsNear(c, 450)) addWanted(1, "Vol de voiture sous le nez d'un flic !");
    }
  } else if (c.m.police) addWanted(c.m.crs ? 2 : 1, "Vol d'un véhicule de police !");
  if (!c.owned && !c.stolen && c.m.tier >= 3) {
    // une sportive se remarque, une voiture de luxe a une alarme et un traceur
    if (c.m.tier >= 4) {
      addWanted(2, 'Alarme ! Vol de voiture de luxe signalé !');
      c.flagged = true;
    } else addWanted(1, 'Vol de sportive signalé !');
  }
  c.stolen = !c.owned;
  c.ai = false;
  c.cop = false;
  c.siren = false;
  c.driver = true;
  c.player = true;
  c.angry = 0;
  c.parked = false;
  player.car = c;
  onVehicleChange();
  toast(`🚗 ${c.m.name} — « ${c.m.nick} »`);
  obj('vol');
  sfxBeep(300, 0.06, 'square', 0.08);
}
function exitCar() {
  const camYaw = viewYaw(),
    c = player.car,
    lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  player.x = c.x + lx * (c.m.w / 2 + 11);
  player.y = c.y + ly * (c.m.w / 2 + 11);
  collideCircle(player, 0, 0, 8);
  c.player = false;
  c.driver = false;
  c.skid = null;
  player.car = null;
  player.a = camYaw;
  onVehicleChange(camYaw);
}
function nearDoor() {
  const P = pp();
  for (const sh of SHOPS) {
    const d = hyp(sh.dx - P.x, sh.dy - P.y);
    if (d < (player.car ? 80 : 36) && (!player.car || sh.kind === 'garage')) return sh;
  }
  return null;
}
function nearCar() {
  let best = null,
    bd = 60; // portée pour monter : les voitures font ~50 de long
  for (const c of S.cars) {
    if (c.wreck) continue;
    const d = hyp(c.x - player.x, c.y - player.y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
function interact() {
  if (!S.running || S.over || S.paused) return;
  // E = boutiques uniquement (les voitures, c'est F : voir vehicleAction)
  const sh = nearDoor();
  if (sh) openShop(sh);
}

/** Touche F : monter dans la voiture la plus proche, ou en descendre. */
function vehicleAction() {
  if (!S.running || S.over || S.paused) return;
  if (player.car) exitCar();
  else {
    const c = nearCar();
    if (c && c.locked) toast("🔒 Verrouillée. Celle-là, elle s'achète à la concession.");
    else if (c) enterCar(c);
  }
}

function honkPlayer() {
  sfxHonk(1);
  const c = player.car;
  c.say = 'POUET POUET !';
  c.sayT = 50;
  for (const p of S.peds)
    if (p.type === 'civ' && hyp(p.x - c.x, p.y - c.y) < 120 && Math.random() < 0.5)
      say(p, pick(['Oh ça va hein !', 'On se calme !', 'Klaxonne pas !']));
}

export {
  WEAP,
  WLABEL,
  addWanted,
  cycleWeapon,
  exitCar,
  heal,
  honkPlayer,
  hurtPlayer,
  interact,
  nearCar,
  nearDoor,
  selectWeapon,
  updatePlayer,
  vehicleAction,
};
