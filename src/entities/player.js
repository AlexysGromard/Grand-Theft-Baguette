// Joueur : armes, tir, déplacements, voitures et interactions.
import { sfxAlert, sfxBeep, sfxHonk, sfxNoise, sfxWeapon } from '../audio/audio.js';
import { K, S, mouse, player, pp } from '../core/state.js';
import { angDiff, clamp, hyp, pick, rand } from '../core/utils.js';
import { isThirdPerson, moveYaw, onVehicleChange, view, viewYaw } from '../game/view.js';
import { copsNear, hitPed, makePed, say } from './peds.js';
import { obj, toast } from '../game/objectives.js';
import { busted, wasted } from '../game/update.js';
import { aimTarget, mouseGround } from '../render/three/camera.js';
import {
  FLASH_COL,
  launchFirework,
  lightFlash,
  popText,
  spawnBullet,
  throwNade,
} from '../systems/effects.js';
import { openShop } from '../ui/shop.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { SHOPS } from '../world/places.js';
import { STATIONS } from '../world/props.js';
import { MODES } from '../systems/petanque.js';
import { DISPATCH, HEAT_PER, HEAT_STARS, MAX_WANTED, starsOf } from '../systems/wanted.js';
import { drunkLevel, wobble } from '../systems/drunk.js';
import { crewOf } from './police.js';
import { lightsOn } from './vehicles.js';

/* ================= JOUEUR ================= */
const WEAP = [
  'fists',
  'baguette',
  'opinel',
  'pistol',
  'shotgun',
  'frf2',
  'famas',
  'aa52',
  'petanque',
  'grenade',
  'lrac',
  'mortier',
  'artifice',
];
const WLABEL = {
  fists: '👊 Poings',
  baguette: '🥖 Baguette',
  opinel: '🔪 Opinel',
  pistol: '🔫 Pistolet',
  shotgun: '💥 Fusil à pompe',
  frf2: '🎯 FR-F2',
  famas: '🪖 FAMAS',
  aa52: '🔥 AA-52',
  petanque: '⚪ Pétanque',
  grenade: '💣 Grenades',
  lrac: '🚀 LRAC',
  mortier: '🎆 Mortier du 14 juillet',
  artifice: "🎇 Feux d'artifice",
};
// cat : touche de sélection (1 mêlée, 2 pistolet, 3 fusils, 4 automatiques, 5 lancers et explosifs)
const WDEF = {
  fists: { cat: 1, melee: 14, reach: 28, cd: 20 },
  baguette: { cat: 1, melee: 28, reach: 38, cd: 26 },
  opinel: { cat: 1, melee: 34, reach: 30, cd: 14 },
  pistol: { cat: 2, cd: 13, dmg: 26, sp: 15, spread: 0.04, unit: 'balles' },
  shotgun: { cat: 3, cd: 48, dmg: 15, sp: 13.5, spread: 0.22, n: 7, life: 22, unit: 'cartouches', shake: 4 },
  frf2: { cat: 3, cd: 75, dmg: 130, sp: 28, spread: 0, life: 60, unit: 'balles', shake: 3 },
  famas: { cat: 4, cd: 5, dmg: 18, sp: 17, spread: 0.07, unit: 'balles', shake: 1 },
  aa52: { cat: 4, cd: 4, dmg: 24, sp: 17, spread: 0.12, unit: 'balles', shake: 1.5 },
  petanque: { cat: 5, cd: 30, toss: 'boule', range: 240, unit: 'boules' },
  grenade: { cat: 5, cd: 50, toss: 'grenade', range: 320, unit: 'grenades' },
  lrac: { cat: 5, cd: 90, dmg: 60, sp: 11, spread: 0, life: 90, boom: 130, unit: 'roquettes', shake: 8 },
  mortier: { cat: 5, cd: 60, toss: 'mortier', range: 560, unit: 'fusées' },
  artifice: { cat: 5, cd: 35, sky: true, unit: 'fusées' },
};
const AMMO = WEAP.filter((w) => !WDEF[w].melee);
/** Touche T avec la pétanque : pointer, tirer ou lancer le cochonnet. */
function cycleBoulMode() {
  if (player.weapon !== 'petanque' || player.car) return;
  player.boulMode = MODES[(MODES.indexOf(player.boulMode) + 1) % MODES.length];
  toast(BOUL_LABEL[player.boulMode]);
}
const BOUL_LABEL = { pointer: '🎯 Tu pointes', tirer: '💥 Tu tires', cochonnet: '🟠 Lancer du cochonnet' };
/** Touches 1 à 5 : une catégorie, appuyer encore passe à l'arme suivante de la catégorie. */
function selectCategory(n) {
  const own = WEAP.filter((w) => WDEF[w].cat === n && player.owned[w]);
  if (own.length) player.weapon = own[(own.indexOf(player.weapon) + 1) % own.length];
}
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
/**
 * Délit : n = gravité (1 = délit simple). Les étoiles suivent la chaleur accumulée, sauf min qui impose
 * un niveau d'emblée (braquage, Joconde). Le délit révèle la position du joueur.
 */
function addWanted(n, why, min = 0) {
  if (S.over || !S.running) return;
  n *= S.event?.wanted ?? 1; // manif : la police a d'autres chats à fouetter
  const b = S.wanted;
  // étoiles retirées ailleurs (garage, préfecture, fouille ratée) : la chaleur repart du bas du niveau
  if (starsOf(S.heat) > S.wanted) S.heat = HEAT_STARS[S.wanted];
  S.heat = Math.max(S.heat + n * HEAT_PER, HEAT_STARS[min]);
  S.wanted = Math.max(S.wanted, starsOf(S.heat));
  S.calm = 0;
  S.search = false;
  const P = pp();
  S.lkx = P.x;
  S.lky = P.y;
  if (S.wanted > b) {
    toast('🚨 ' + why);
    toast(DISPATCH[S.wanted].label);
    sfxAlert();
  }
  if (S.wanted >= 3) obj('w3');
}
/** Passage à la 6e étoile, cachée : l'armée remplace la police (quête du bouton rouge, ou 5 étoiles tenues longtemps). */
function goArmy(why) {
  if (S.over || !S.running || S.wanted >= MAX_WANTED) return;
  S.wanted = MAX_WANTED;
  S.heat = Math.max(S.heat, HEAT_STARS[5]);
  S.calm = 0;
  S.search = false;
  S.hot5 = 0;
  S.copT = 0;
  S.blockT = 200;
  const P = pp();
  S.lkx = P.x;
  S.lky = P.y;
  toast('🚨 ' + why);
  toast(DISPATCH[MAX_WANTED].label);
  sfxAlert();
  setTimeout(sfxAlert, 300);
  S.shake = Math.max(S.shake || 0, 10);
}
const MELEE_WORDS = {
  fists: ['PAF !', 'POW !', 'BIM !'],
  baguette: ['CRAC !', 'CROUSTI !', 'SHBLAM !'],
  opinel: ['TCHAK !', 'SCHLIC !', 'ZIP !'],
};
const groundPoint = () => {
  const hp = mouseGround();
  return hp
    ? { x: hp.x, y: hp.z }
    : { x: player.x + Math.cos(player.a) * 200, y: player.y + Math.sin(player.a) * 200 };
};
function tryFire() {
  const w = player.weapon;
  if (player.cd > 0) return;
  const a = player.a,
    fx = Math.cos(a),
    fy = Math.sin(a);
  const def = WDEF[w];
  if (def.melee) {
    player.cd = def.cd;
    player.swing = 10;
    let hit = false;
    const reach = def.reach;
    for (const p of S.peds) {
      if (p.state === 'dead') continue;
      const dx = p.x - player.x,
        dy = p.y - player.y,
        d = hyp(dx, dy);
      if (d < reach && d > 0 && Math.abs(angDiff(a, Math.atan2(dy, dx))) < 1) {
        hitPed(p, def.melee, (dx / d) * 3, (dy / d) * 3, 'player');
        hit = true;
        popText(p.x, p.y - 16, pick(MELEE_WORDS[w]), '#ffd93b', 18);
      }
    }
    if (hit) sfxNoise(0.08, 0.3, 700);
    else sfxWeapon(w);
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
  // le cochonnet est gratuit et réutilisable : il ne consomme pas de boule
  const free = w === 'petanque' && player.boulMode === 'cochonnet';
  if (!free && player.ammo[w] <= 0) {
    player.cd = 20;
    sfxBeep(200, 0.05, 'square', 0.1);
    toast("Plus de munitions ! Direction l'armurerie de la Cité.");
    return;
  }
  if (!free) player.ammo[w]--;
  player.cd = def.cd;
  sfxWeapon(w);
  if (def.sky) {
    launchFirework(player.x + fx * 8, player.y + fy * 8, fx, fy);
    return;
  }
  if (def.toss) {
    // lancer en cloche vers le viseur, à portée limitée
    const t = isThirdPerson() ? aimTarget() : groundPoint(),
      d = clamp(hyp(t.x - player.x, t.y - player.y), 60, def.range);
    const mode = w === 'petanque' ? player.boulMode : null;
    throwNade(player.x + fx * 10, player.y + fy * 10, player.x + fx * d, player.y + fy * d, def.toss, mode);
    return;
  }
  lightFlash(player.x + fx * 14, player.y + fy * 14, def.boom ? 70 : 45, def.boom ? 9 : 5, FLASH_COL.muzzle);
  for (let i = 0; i < (def.n || 1); i++)
    spawnBullet(
      player.x + fx * 12,
      player.y + fy * 12,
      a + rand(-def.spread, def.spread),
      def.n ? rand(def.sp - 1.5, def.sp + 1.5) : def.sp,
      'player',
      def.dmg,
      def.life,
    );
  if (def.boom) S.bullets[S.bullets.length - 1].boom = def.boom;
  if (def.shake) S.shake = Math.max(S.shake, def.shake);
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
    const dk = player.drunk,
      fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0),
      strafe = ((K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0)) * (dk.inv > 0 ? -1 : 1);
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
    const lvl = drunkLevel(dk.alc);
    if (lvl > 0 && (mx || my)) {
      // ivre : on ne marche plus droit, et ivre mort on titube
      const r = wobble(lvl, S.time / 60) * 0.9,
        c = Math.cos(r),
        s = Math.sin(r);
      [mx, my] = [mx * c - my * s, mx * s + my * c];
      if (lvl > 0.7 && Math.random() < 0.01 * dt) {
        player.kx += rand(-1.5, 1.5);
        player.ky += rand(-1.5, 1.5);
      }
    }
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
      if (
        (p.type === 'cop' || p.type === 'raid' || p.type === 'mil') &&
        p.state === 'chase' &&
        !S.search &&
        hyp(p.x - P.x, p.y - P.y) < r
      ) {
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
      addWanted(c.m.crs || c.m.raid ? 2 : 1, "Vol d'un véhicule de police !");
      const p = makePed(crewOf(c.m), c.x + lx * (c.m.w / 2 + 12), c.y + ly * (c.m.w / 2 + 12));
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
  } else if (c.m.police) addWanted(c.m.crs || c.m.raid ? 2 : 1, "Vol d'un véhicule de police !");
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
  c.block = false;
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
  for (const sh of player.car ? SHOPS : [...SHOPS, ...STATIONS]) {
    const d = hyp(sh.dx - P.x, sh.dy - P.y);
    if (d < (player.car ? 80 : 36) && (!player.car || sh.kind === 'garage')) return sh;
  }
  return null;
}
function nearCar() {
  let best = null,
    bd = 50; // portée pour monter, depuis l'axe du véhicule (un bus fait 170 de long)
  for (const c of S.cars) {
    if (c.wreck) continue;
    const fx = Math.cos(c.a),
      fy = Math.sin(c.a),
      o = c.m.l / 2 - c.m.w / 2,
      t = Math.max(-o, Math.min(o, (player.x - c.x) * fx + (player.y - c.y) * fy)),
      d = hyp(c.x + fx * t - player.x, c.y + fy * t - player.y);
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

/** Clignotants (-1 gauche, 1 droite) et warnings (2) : la même touche les coupe. */
function toggleSignal(s) {
  const c = player.car;
  c.sig = c.sig === s ? 0 : s;
  c.sigA = c.a;
  if (s === 2) toast(c.sig ? '⚠️ Warnings allumés' : '⚠️ Warnings éteints');
}
/** Touche X : allumer ou éteindre les phares (sinon, ils s'allument seuls la nuit). */
function toggleLights() {
  const c = player.car;
  c.lights = !lightsOn(c);
  if (!c.lights) c.beam = false;
  toast(c.lights ? '💡 Phares allumés' : '🌑 Phares éteints');
}
/** Touche W (Z en QWERTY) : pleins phares, qui allument aussi les phares. */
function toggleBeam() {
  const c = player.car;
  c.beam = !c.beam;
  if (c.beam) c.lights = true;
  toast(c.beam ? '💡 Pleins phares' : '💡 Feux de croisement');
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
  goArmy,
  toggleBeam,
  toggleLights,
  toggleSignal,
  BOUL_LABEL,
  cycleBoulMode,
  addWanted,
  AMMO,
  cycleWeapon,
  enterCar,
  exitCar,
  heal,
  honkPlayer,
  hurtPlayer,
  interact,
  nearCar,
  nearDoor,
  selectCategory,
  selectWeapon,
  updatePlayer,
  vehicleAction,
  WDEF,
  WEAP,
  WLABEL,
};
