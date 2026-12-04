// Joueur : armes, tir, déplacements, voitures et interactions.
import { sfxFor, sfxNear } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { S, posOf } from '../core/state.js';
import { angDiff, hyp, pick, rand, rnd } from '../core/utils.js';
import { copsNear, hitPed, makePed, say } from './peds.js';
import { obj, toast } from '../game/objectives.js';
import { busted, wasted } from '../game/update.js';
import { popText, spawnBullet } from '../systems/effects.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { SHOPS } from '../world/places.js';

/* ================= JOUEUR ================= */
const WEAP = ['fists', 'baguette', 'pistol', 'shotgun'];
// armes de mêlée : délai entre deux coups (images à 60 i/s)
const MELEE_CD = { fists: 20, baguette: 26 };
const WLABEL = {
  fists: '👊 Poings',
  baguette: '🥖 Baguette',
  pistol: '🔫 Pistolet',
  shotgun: '💥 Fusil à pompe',
};
function selectWeapon(pl, w) {
  if (pl.owned[w]) {
    pl.weapon = w;
  }
}
function cycleWeapon(pl, d) {
  const own = WEAP.filter((w) => pl.owned[w]);
  let i = own.indexOf(pl.weapon);
  i = (i + d + own.length) % own.length;
  pl.weapon = own[i];
}
function heal(pl, n) {
  pl.hp = Math.min(100, pl.hp + n);
}
function hurtPlayer(pl, d, quiet) {
  if (pl.over || !S.running) return;
  if (pl.armor > 0) {
    const a = Math.min(pl.armor, d * 0.7);
    pl.armor -= a;
    d -= a;
  }
  pl.hp -= d;
  if (!quiet) pl.hurtT = 20;
  if (pl.hp <= 0) {
    pl.hp = 0;
    wasted(pl);
  }
}
function addWanted(pl, n, why) {
  if (pl.over || !S.running) return;
  const b = pl.wanted;
  pl.wanted = Math.min(5, pl.wanted + n);
  pl.calm = 0;
  if (pl.wanted > b) {
    toast('🚨 ' + why, pl);
    sfxFor(pl, 'alert');
  }
  if (pl.wanted >= 3) obj('w3', pl);
}
function tryFire(pl) {
  const w = pl.weapon;
  if (pl.cd > 0) return;
  const a = pl.a,
    fx = Math.cos(a),
    fy = Math.sin(a);
  if (w === 'fists' || w === 'baguette') {
    pl.cd = MELEE_CD[w];
    pl.swing = 10;
    let hit = false;
    const reach = w === 'baguette' ? 38 : 28;
    for (const p of S.peds) {
      if (p.state === 'dead') continue;
      const dx = p.x - pl.x,
        dy = p.y - pl.y,
        d = hyp(dx, dy);
      if (d < reach && d > 0 && Math.abs(angDiff(a, Math.atan2(dy, dx))) < 1) {
        hitPed(p, w === 'baguette' ? 28 : 14, (dx / d) * 3, (dy / d) * 3, 'player', 0, pl);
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
    sfxNear(pl.x, pl.y, 400, 'noise', 0.08, hit ? 0.3 : 0.08, hit ? 700 : 2500);
    if (w === 'baguette' && hit) {
      pl.bagDur--;
      if (pl.bagDur <= 0) {
        pl.owned.baguette = false;
        pl.weapon = 'fists';
        toast('🥖 Ta baguette a cassé. Elle était rassie de toute façon.', pl);
      }
    }
    return;
  }
  if (pl.ammo[w] <= 0) {
    pl.cd = 20;
    sfxFor(pl, 'beep', 200, 0.05, 'square', 0.1);
    toast("Plus de munitions ! Direction l'armurerie de la Cité.", pl);
    return;
  }
  pl.ammo[w]--;
  if (w === 'pistol') {
    pl.cd = 13;
    spawnBullet(pl.x + fx * 12, pl.y + fy * 12, a + rand(-0.04, 0.04), 15, 'player', 26, 0, pl);
    sfxNear(pl.x, pl.y, 900, 'gun', 1);
  } else {
    pl.cd = 48;
    for (let i = 0; i < 7; i++)
      spawnBullet(pl.x + fx * 12, pl.y + fy * 12, a + rand(-0.22, 0.22), rand(12, 15), 'player', 15, 22, pl);
    sfxNear(pl.x, pl.y, 900, 'shotgun');
    pl.shake = Math.max(pl.shake, 4);
  }
  S.parts.push({
    x: pl.x + fx * 16,
    y: pl.y + fy * 16,
    vx: 0,
    vy: 0,
    life: 4,
    max: 4,
    size: 9,
    type: 'muzzle',
  });
  S.noise = { x: pl.x, y: pl.y, t: S.time };
  if (copsNear(pl, 550)) {
    if (pl.wanted < 1) addWanted(pl, 1, 'Coups de feu signalés !');
    else pl.calm = 0;
  }
}
/** Déplacement à pied selon les commandes. En ligne, il est calculé par le navigateur du joueur. */
function walk(pl, dt) {
  const cmd = pl.cmd,
    { mx, my, aiming } = cmd;
  const run = cmd.run && !aiming,
    sp = (run ? 3.3 : 2.1) * (aiming ? 0.65 : 1) * (pl.gasOn > 0 ? 0.7 : 1);
  if (mx || my) {
    const l = hyp(mx, my);
    pl.x += (mx / l) * sp * dt;
    pl.y += (my / l) * sp * dt;
    pl.walk += dt * (run ? 1.4 : 1);
    pl.moving = true;
    // sans viser, le personnage se tourne dans le sens de la marche
    if (cmd.turn) pl.a += angDiff(pl.a, Math.atan2(my, mx)) * Math.min(1, 0.25 * dt);
  } else pl.moving = false;
  pl.x += pl.kx * dt;
  pl.y += pl.ky * dt;
  const f = Math.pow(0.88, dt);
  pl.kx *= f;
  pl.ky *= f;
  collideCircle(pl, 0, 0, 8);
  // le personnage regarde vers le point visé (viseur en 3e personne, souris en vue du dessus)
  if (cmd.look) pl.a = Math.atan2(cmd.lookY - pl.y, cmd.lookX - pl.x);
}
/** pl.remote : joueur en ligne, dont le navigateur calcule les déplacements (le serveur les vérifie). */
function updatePlayer(pl, dt) {
  pl.cd = Math.max(0, pl.cd - dt);
  pl.hitCd = Math.max(0, pl.hitCd - dt);
  if (pl.swing > 0) pl.swing -= dt;
  const cmd = pl.cmd;
  if (pl.car) {
    if (cmd.fire && pl.cd <= 0) {
      honkPlayer(pl);
      pl.cd = 30;
    }
  } else {
    if (!pl.remote) walk(pl, dt);
    if (cmd.fire) tryFire(pl);
  }
  let near = false;
  if (pl.wanted > 0 && pl.wanted <= 2 && (!pl.car || Math.abs(pl.car.fwd) < 0.4)) {
    const P = posOf(pl),
      r = pl.car ? 40 : 24;
    for (const p of S.peds)
      if (p.type === 'cop' && p.state === 'chase' && p.target === pl && hyp(p.x - P.x, p.y - P.y) < r) {
        near = true;
        break;
      }
  }
  if (near) {
    pl.arrest += dt;
    if (pl.arrest > 100) busted(pl);
  } else pl.arrest = Math.max(0, pl.arrest - dt * 2);
}
function enterCar(pl, c) {
  if (c.driver && !c.player) {
    const lx = Math.sin(c.a),
      ly = -Math.cos(c.a);
    if (c.cop || c.m.police) {
      addWanted(pl, c.m.crs ? 2 : 1, "Vol d'un véhicule de police !");
      const p = makePed(c.m.crs ? 'crs' : 'cop', c.x + lx * (c.m.w / 2 + 12), c.y + ly * (c.m.w / 2 + 12));
      p.van = true;
      p.state = 'chase';
      p.target = pl;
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
      if (copsNear(c, 450)) addWanted(pl, 1, "Vol de voiture sous le nez d'un flic !");
    }
  } else if (c.m.police) addWanted(pl, c.m.crs ? 2 : 1, "Vol d'un véhicule de police !");
  c.ai = false;
  c.cop = false;
  c.siren = false;
  c.driver = true;
  c.player = pl;
  c.angry = 0;
  c.parked = false;
  pl.car = c;
  emit('vehicleChange', pl);
  toast(`🚗 ${c.m.name} — « ${c.m.nick} »`, pl);
  obj('vol', pl);
  sfxFor(pl, 'beep', 300, 0.06, 'square', 0.08);
}
function exitCar(pl) {
  const camYaw = pl.cmd.yaw,
    c = pl.car,
    lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  pl.x = c.x + lx * (c.m.w / 2 + 11);
  pl.y = c.y + ly * (c.m.w / 2 + 11);
  collideCircle(pl, 0, 0, 8);
  c.player = false;
  c.driver = false;
  c.skid = null;
  pl.car = null;
  pl.a = camYaw;
  emit('vehicleChange', pl, camYaw);
}
function nearDoor(pl) {
  const P = posOf(pl);
  for (const sh of SHOPS) {
    const d = hyp(sh.dx - P.x, sh.dy - P.y);
    if (d < (pl.car ? 80 : 36) && (!pl.car || sh.kind === 'garage')) return sh;
  }
  return null;
}
function nearCar(pl) {
  let best = null,
    bd = 60; // portée pour monter : les voitures font ~50 de long
  for (const c of S.cars) {
    if (c.wreck || (c.player && c.player !== pl)) continue;
    const d = hyp(c.x - pl.x, c.y - pl.y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
function interact(pl) {
  if (!S.running || pl.over || S.paused) return;
  // E = boutiques uniquement (les voitures, c'est F : voir vehicleAction)
  const sh = nearDoor(pl);
  if (sh) emit('shop', sh, pl);
}

/** Touche F : monter dans la voiture la plus proche, ou en descendre. */
function vehicleAction(pl) {
  if (!S.running || pl.over || S.paused) return;
  if (pl.car) exitCar(pl);
  else {
    const c = nearCar(pl);
    if (c) enterCar(pl, c);
  }
}

function honkPlayer(pl) {
  const c = pl.car;
  sfxNear(c.x, c.y, 600, 'honk', 1);
  c.say = 'POUET POUET !';
  c.sayT = 50;
  for (const p of S.peds)
    if (p.type === 'civ' && hyp(p.x - c.x, p.y - c.y) < 120 && rnd() < 0.5)
      say(p, pick(['Oh ça va hein !', 'On se calme !', 'Klaxonne pas !']));
}

export {
  MELEE_CD,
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
  walk,
};
