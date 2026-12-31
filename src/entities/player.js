// Joueur : armes, tir, déplacements, voitures et interactions.
import { sfxFor, sfxNear } from '../core/sfx.js';
import { emit } from '../core/events.js';
import { S, posOf } from '../core/state.js';
import { angDiff, clamp, hyp, octant, pick, rand, rnd } from '../core/utils.js';
import { copsNear, hitPed, makePed, say } from './peds.js';
import { addActions } from '../game/actions.js';
import { toast } from '../game/objectives.js';
import { busted, wasted } from '../game/update.js';
import { FLASH_COL, backblast, lightFlash, popText, spawnBullet, throwNade } from '../systems/effects.js';
import { MUZZLE, climb, floorUnder } from '../systems/ballistics.js';
import { launchFirework } from '../systems/fireworks.js';
import { collideCircle, nearestBlock } from '../world/city.js';
import { posAt } from '../systems/rewind.js';
import { FIGHT, alarm } from '../systems/danger.js';
import { hushed, portalOf } from '../systems/venues.js';
import { homeDoorOf } from '../systems/homes.js';
import { heistSpot } from '../systems/heist.js';
import { missionSpot } from '../systems/missions.js';
import { homeSpotAt } from '../world/homes.js';
import { endStep, fallDamage, fallOf, feetOf, ground, startStep } from './jump.js';
import { GUINGUETTES } from '../world/berges.js';
import { SHOPS } from '../world/places.js';
import { STATIONS } from '../world/props.js';
import { MODES } from '../systems/petanque.js';
import { DISPATCH, HEAT_PER, HEAT_STARS, MAX_WANTED, starsOf } from '../systems/wanted.js';
import { drunkLevel, wobble } from '../systems/drunk.js';
import { damageCut, startEating } from '../systems/inventory.js';
import { danceHeading } from '../systems/emotes.js';
import { tutoSpot } from '../systems/tutorial.js';
import { crewOf } from './police.js';
import { lightsOn } from './vehicles.js';
import { meleeActors, pushOutOfProps } from '../systems/actors.js';
import { inFight } from '../systems/actorCrew.js';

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
const BOUL_LABEL = { pointer: '🎯 Tu pointes', tirer: '💥 Tu tires', cochonnet: '🟠 Lancer du cochonnet' };
/** Touche T avec la pétanque : pointer, tirer ou lancer le cochonnet. */
function cycleBoulMode(pl) {
  if (pl.weapon !== 'petanque' || pl.car) return;
  pl.boulMode = MODES[(MODES.indexOf(pl.boulMode) + 1) % MODES.length];
  toast(BOUL_LABEL[pl.boulMode], pl);
}
/** Touches 1 à 5 : une catégorie, appuyer encore passe à l'arme suivante de la catégorie. */
function selectCategory(pl, n) {
  const own = WEAP.filter((w) => WDEF[w].cat === n && pl.owned[w]);
  if (!own.length) return;
  pl.weapon = own[(own.indexOf(pl.weapon) + 1) % own.length];
  pl.held = ''; // choisir une arme range l'objet du sac
}
function selectWeapon(pl, w) {
  if (pl.owned[w]) {
    pl.weapon = w;
    pl.held = '';
  }
}
function cycleWeapon(pl, d) {
  // l'objet en main se range d'abord : l'arme qu'on avait revient
  if (pl.held) return void (pl.held = '');
  const own = WEAP.filter((w) => pl.owned[w]);
  let i = own.indexOf(pl.weapon);
  i = (i + d + own.length) % own.length;
  pl.weapon = own[i];
}
function heal(pl, n) {
  pl.hp = Math.min(100, pl.hp + n);
}
/**
 * by : le joueur qui a porté le coup (en ligne), pour le signaler au tireur et lui attribuer la mort. x, y : sens du
 * coup, pour le geste ; sans eux, il vient de celui qui l'a porté.
 */
function hurtPlayer(pl, d, quiet, by = null, x = by ? pl.x - by.x : 0, y = by ? pl.y - by.y : 0) {
  if (pl.over || !S.running) return;
  const foe = by && by !== pl && S.players.includes(by) ? by : null;
  d *= 1 - damageCut(pl); // pastis, calvados
  if (pl.armor > 0) {
    const a = Math.min(pl.armor, d * 0.7);
    pl.armor -= a;
    if (pl.armor <= 0) pl.vest = false; // le gilet est fichu
    d -= a;
  }
  pl.hp -= d;
  if (!quiet) {
    pl.hurtT = 20;
    pl.hitN = (pl.hitN || 0) + 1; // compteur envoyé aux autres joueurs : ils le voient encaisser
    pl.hitDir = octant(x, y);
  }
  // le tireur entend qu'il a touché (une seule fois pour les plombs d'une même cartouche)
  if (foe && S.time - (foe.markT ?? -Infinity) > 6) {
    foe.markT = S.time;
    sfxFor(foe, 'hit');
  }
  if (pl.hp <= 0) {
    pl.hp = 0;
    wasted(pl, foe);
  }
}
/**
 * Délit : n = gravité (1 = délit simple). Les étoiles suivent la chaleur accumulée, sauf min qui impose
 * un niveau d'emblée (braquage, Joconde). Le délit révèle la position du joueur.
 */
function addWanted(pl, n, why, min = 0) {
  if (pl.over || !S.running) return;
  n *= S.event?.wanted ?? 1; // manif : la police a d'autres chats à fouetter
  const b = pl.wanted;
  // étoiles retirées ailleurs (garage, préfecture, fouille ratée) : la chaleur repart du bas du niveau
  if (starsOf(pl.heat) > pl.wanted) pl.heat = HEAT_STARS[pl.wanted];
  pl.heat = Math.max(pl.heat + n * HEAT_PER, HEAT_STARS[min]);
  pl.wanted = Math.max(pl.wanted, starsOf(pl.heat));
  pl.calm = 0;
  pl.search = false;
  const P = posOf(pl);
  pl.lkx = P.x;
  pl.lky = P.y;
  if (pl.wanted > b) {
    toast('🚨 ' + why, pl);
    toast(DISPATCH[pl.wanted].label, pl);
    sfxFor(pl, 'alert');
  }
}
/** Passage à la 6e étoile, cachée : l'armée remplace la police (quête du bouton rouge, ou 5 étoiles tenues longtemps). */
function goArmy(pl, why) {
  if (pl.over || !S.running || pl.wanted >= MAX_WANTED) return;
  pl.wanted = MAX_WANTED;
  pl.heat = Math.max(pl.heat, HEAT_STARS[5]);
  pl.calm = 0;
  pl.search = false;
  pl.hot5 = 0;
  pl.copT = 0;
  pl.blockT = 200;
  const P = posOf(pl);
  pl.lkx = P.x;
  pl.lky = P.y;
  toast('🚨 ' + why, pl);
  toast(DISPATCH[MAX_WANTED].label, pl);
  sfxFor(pl, 'alert');
  pl.shake = Math.max(pl.shake || 0, 10);
}
const MELEE_WORDS = {
  fists: ['PAF !', 'POW !', 'BIM !'],
  baguette: ['CRAC !', 'CROUSTI !', 'SHBLAM !'],
  opinel: ['TCHAK !', 'SCHLIC !', 'ZIP !'],
};
/** Point visé par le joueur (viseur ou souris), sinon devant lui. */
function aimPoint(pl) {
  const c = pl.cmd;
  return c.look
    ? { x: c.lookX, y: c.lookY }
    : { x: pl.x + Math.cos(pl.a) * 200, y: pl.y + Math.sin(pl.a) * 200 };
}
// le cochonnet est gratuit et réutilisable : il ne consomme pas de boule
const freeShot = (pl) => pl.weapon === 'petanque' && pl.boulMode === 'cochonnet';
/**
 * Un clic commencé avec un aliment en main ne tire pas une fois celui-ci avalé : il faut relâcher. Vrai tant que le
 * tir est retenu ; à appeler à chaque pas, clic ou non.
 */
function holdsFire(pl) {
  if (!pl.cmd.fire) pl.fireLock = false;
  else if (pl.held) pl.fireLock = true;
  return !!pl.fireLock;
}
/**
 * En ligne, dans le navigateur : joue tout de suite le geste (coup, recul, lancer) au rythme du serveur, qui
 * décide seul de ce qui est tiré et touché.
 */
function predictFire(pl) {
  const def = WDEF[pl.weapon];
  if (pl.held || pl.cd > 0 || hushed(pl) || (!def.melee && !freeShot(pl) && !(pl.ammo[pl.weapon] > 0)))
    return;
  pl.cd = def.cd;
  pl.actN = (pl.actN || 0) + 1;
}
/** À portée de bras en hauteur : pas du trottoir jusqu'au quai d'en bas. */
const inReach = (pl, o) => Math.abs(feetOf(o) - feetOf(pl)) < 26;
/**
 * Montée du tir. En 3e personne, celle du viseur. Vue du dessus, à plat, sauf vers un autre niveau (du quai haut
 * au quai bas) : le tir descend jusqu'à hauteur d'homme de ce qu'on pointe.
 */
function aimUp(pl, z) {
  const c = pl.cmd;
  if (c.up !== null && c.up !== undefined) return c.up;
  const t = aimPoint(pl),
    here = floorUnder(pl.x, pl.y, feetOf(pl)),
    there = floorUnder(t.x, t.y, 0);
  return Math.abs(here - there) < 20 ? 0 : climb(z, there + MUZZLE, hyp(t.x - pl.x, t.y - pl.y) - 12);
}
function tryFire(pl) {
  const w = pl.weapon;
  if (pl.cd > 0 || hushed(pl)) return;
  const a = pl.a,
    fx = Math.cos(a),
    fy = Math.sin(a);
  const def = WDEF[w];
  if (def.melee) {
    pl.cd = def.cd;
    pl.actN = (pl.actN || 0) + 1; // compteur envoyé aux autres joueurs : ils voient le geste
    let hit = false;
    const reach = def.reach,
      dmg = def.melee * (w === 'fists' && pl.buffs?.punch > 0 ? 1.5 : 1); // sauce samouraï
    for (const p of S.peds) {
      if (p.state === 'dead' || p.state === 'ride') continue;
      const dx = p.x - pl.x,
        dy = p.y - pl.y,
        d = hyp(dx, dy);
      if (d < reach && d > 0 && inReach(pl, p) && Math.abs(angDiff(a, Math.atan2(dy, dx))) < 1) {
        hitPed(p, dmg, (dx / d) * 3, (dy / d) * 3, 'player', 0, pl);
        hit = true;
        popText(p.x, p.y - 16, pick(MELEE_WORDS[w]), '#ffd93b', 18);
      }
    }
    // les autres joueurs, là où le tireur les voyait (voir systems/rewind.js)
    for (const o of S.players) {
      if (o === pl || o.over || o.car) continue;
      const q = posAt(o, pl.rewind, S.time),
        dx = q.x - pl.x,
        dy = q.y - pl.y,
        d = hyp(dx, dy);
      if (d < reach && d > 0 && inReach(pl, o) && Math.abs(angDiff(a, Math.atan2(dy, dx))) < 1) {
        hurtPlayer(o, dmg, false, pl);
        hit = true;
        popText(q.x, q.y - 16, pick(MELEE_WORDS[w]), '#ffd93b', 18);
      }
    }
    if (meleeActors(pl, reach, def.melee)) hit = true;
    if (hit) {
      sfxNear(pl.x, pl.y, 400, 'noise', 0.08, 0.3, 700);
      alarm(pl.x, pl.y, FIGHT);
    } else sfxNear(pl.x, pl.y, 400, 'weapon', w);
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
  const free = freeShot(pl);
  if (!free && pl.ammo[w] <= 0) {
    pl.cd = 20;
    sfxFor(pl, 'beep', 200, 0.05, 'square', 0.1);
    toast("Plus de munitions ! Direction l'armurerie de la Cité.", pl);
    return;
  }
  if (!free) pl.ammo[w]--;
  pl.cd = def.cd;
  pl.actN = (pl.actN || 0) + 1;
  sfxNear(pl.x, pl.y, 900, 'weapon', w);
  const gun = { x: pl.x + fx * 12, y: pl.y + fy * 12, z: feetOf(pl) + MUZZLE };
  if (def.sky) {
    // sans viser en hauteur, elle part vers le ciel
    launchFirework(pl.x + fx * 8, pl.y + fy * 8, a, pl.cmd.up ?? undefined, gun.z + 11);
    return;
  }
  if (def.toss) {
    // lancer en cloche vers le viseur, à portée limitée
    const t = aimPoint(pl),
      d = clamp(hyp(t.x - pl.x, t.y - pl.y), 60, def.range);
    const mode = w === 'petanque' ? pl.boulMode : null;
    // visé en l'air, le lancer monte, et va d'autant moins loin
    const up = Math.max(0, pl.cmd.up ?? 0),
      r = d * Math.cos(up);
    throwNade(pl, pl.x + fx * 10, pl.y + fy * 10, pl.x + fx * r, pl.y + fy * r, def.toss, mode, pl, up);
    return;
  }
  const up = aimUp(pl, gun.z),
    spread = def.spread * (pl.buffs?.precision > 0 ? 0.4 : 1); // petit noir
  lightFlash(gun.x, gun.y, def.boom ? 70 : 45, def.boom ? 9 : 5, FLASH_COL.muzzle, 1, gun.z);
  for (let i = 0; i < (def.n || 1); i++)
    spawnBullet(
      gun,
      a + rand(-spread, spread),
      up + rand(-spread, spread) * 0.6,
      def.n ? rand(def.sp - 1.5, def.sp + 1.5) : def.sp,
      { owner: 'player', dmg: def.dmg, life: def.life || 45, by: pl, rw: pl.rewind, boom: def.boom },
    );
  if (def.boom) backblast(pl.x, pl.y, fx, fy, gun.z + 4);
  if (def.shake) pl.shake = Math.max(pl.shake, def.shake);
  S.parts.push({
    x: pl.x + fx * 16,
    y: pl.y + fy * 16,
    z: gun.z + 1 + 4 * Math.sin(up),
    vx: 0,
    vy: 0,
    life: 4,
    max: 4,
    size: 9,
    type: 'muzzle',
  });
  alarm(pl.x, pl.y);
  if (copsNear(pl, 550)) {
    if (pl.wanted >= 1) pl.calm = 0;
    else if (!inFight(pl) || longShootout(pl)) addWanted(pl, 1, 'Coups de feu signalés !');
  }
}
// contre les truands d'une mission, la police laisse le temps de se défendre : une fusillade qui dure l'attire
const SELF_DEFENCE = 8 * 60,
  CEASEFIRE = 10 * 60;
function longShootout(pl) {
  if (!(S.time - pl.shotAt < CEASEFIRE)) pl.shootoutAt = S.time;
  pl.shotAt = S.time;
  return S.time - pl.shootoutAt > SELF_DEFENCE;
}
/**
 * Déplacement à pied et saut, selon les commandes. En ligne, ils sont calculés par le navigateur du joueur ;
 * others : les voitures des autres joueurs, qui n'y sont pas dans S.cars.
 */
function walk(pl, dt, others = []) {
  const cars = others.length ? S.cars.concat(others) : S.cars,
    from = startStep(pl, dt);
  const cmd = pl.cmd,
    { aiming } = cmd,
    dance = danceHeading(pl);
  let { mx, my } = cmd;
  if (dance !== null) mx = my = 0; // on danse sur place
  const run = cmd.run && !aiming,
    sp =
      (run ? 3.3 * (pl.buffs?.sprint > 0 ? 1.1 : 1) : 2.1) * (aiming ? 0.65 : 1) * (pl.gasOn > 0 ? 0.7 : 1);
  const lvl = drunkLevel(pl.drunk.alc);
  if (lvl > 0 && (mx || my)) {
    // ivre : on ne marche plus droit, et ivre mort on titube
    const r = wobble(lvl, S.time / 60) * 0.9,
      c = Math.cos(r),
      s = Math.sin(r);
    [mx, my] = [mx * c - my * s, mx * s + my * c];
    if (lvl > 0.7 && rnd() < 0.01 * dt) {
      pl.kx += rand(-1.5, 1.5);
      pl.ky += rand(-1.5, 1.5);
    }
  }
  if (mx || my) {
    // stick à peine poussé : on marche doucement (au clavier, la longueur vaut toujours au moins 1)
    const l = hyp(mx, my),
      k = l > 0.99 ? 1 : 0.35 + 0.65 * l;
    pl.x += (mx / l) * sp * k * dt;
    pl.y += (my / l) * sp * k * dt;
    pl.walk += dt * (run ? 1.4 : 1) * k;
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
  pushOutOfProps(pl, 8);
  endStep(pl, dt, from, cars);
  // le personnage regarde vers le point visé (viseur en 3e personne, souris en vue du dessus) ; en dansant, il tourne
  if (dance !== null) pl.a = dance;
  else if (cmd.look) pl.a = Math.atan2(cmd.lookY - pl.y, cmd.lookX - pl.x);
}
const LAW = new Set(['cop', 'raid', 'mil']);
/** pl.remote : joueur en ligne, dont le navigateur calcule les déplacements (le serveur les vérifie). */
function updatePlayer(pl, dt) {
  pl.cd = Math.max(0, pl.cd - dt);
  pl.hitCd = Math.max(0, pl.hitCd - dt);
  const cmd = pl.cmd,
    press = cmd.fire && !pl.fireHeld,
    locked = holdsFire(pl);
  pl.fireHeld = cmd.fire;
  if (pl.car) {
    if (cmd.fire && pl.cd <= 0) {
      honkPlayer(pl);
      pl.cd = 30;
    }
  } else {
    if (!pl.remote) walk(pl, dt);
    const h = fallOf(pl, S.cars),
      hurt = fallDamage(h);
    if (hurt > 0) {
      hurtPlayer(pl, hurt);
      sfxNear(pl.x, pl.y, 300, 'thump');
      popText(pl.x, pl.y - 16, 'AÏE !', '#ff6b6b');
    }
    // objet en main : un clic le mange ou le boit, sans rien tirer
    if (pl.held) {
      if (press) startEating(pl);
    } else if (cmd.fire && !locked) tryFire(pl);
  }
  let near = false;
  if (pl.wanted > 0 && pl.wanted <= 2 && !pl.search && (!pl.car || Math.abs(pl.car.fwd) < 0.4)) {
    const P = posOf(pl),
      r = pl.car ? 40 : 24;
    for (const p of S.peds)
      if (LAW.has(p.type) && p.state === 'chase' && p.target === pl && hyp(p.x - P.x, p.y - P.y) < r) {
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
  // en ligne : le conducteur est un autre joueur, on le sort de force
  const victim = c.player && c.player !== pl ? c.player : null;
  if (victim) {
    exitCar(victim);
    victim.hurtT = 20;
    toast(`😤 ${pl.name || 'Un joueur'} t'a sorti de ta voiture !`, victim);
    popText(c.x, c.y - 20, 'DEHORS !', '#ff6b6b', 18);
    sfxNear(c.x, c.y, 400, 'thump');
  }
  if (c.actor && c.driver && !c.player)
    c.actor.eject(c, pl); // véhicule de mission
  else if (c.driver && !c.player) {
    const lx = Math.sin(c.a),
      ly = -Math.cos(c.a),
      out = c.m.w / 2 + 22; // jeté hors de portée de la portière : le voleur a la place de monter
    if (c.cop || c.m.police) {
      addWanted(pl, c.m.crs || c.m.raid ? 2 : 1, "Vol d'un véhicule de police !");
      const p = makePed(crewOf(c.m), c.x + lx * out, c.y + ly * out);
      p.van = true;
      p.state = 'chase';
      p.target = pl;
      collideCircle(p, 0, 0, 7);
      S.peds.push(p);
    } else {
      const p = makePed('civ', c.x + lx * out, c.y + ly * out);
      p.blk = nearestBlock(p.x, p.y);
      p.state = 'return';
      p.fleeT = 200;
      collideCircle(p, 0, 0, 7);
      say(p, pick(['Ma voiture !', 'Au voleur !', "Mais c'est pas vrai !", 'Mon crédit auto !']));
      S.peds.push(p);
      if (copsNear(c, 450)) addWanted(pl, 1, "Vol de voiture sous le nez d'un flic !");
    }
  } else if (c.m.police) addWanted(pl, c.m.crs || c.m.raid ? 2 : 1, "Vol d'un véhicule de police !");
  if (c.owner !== pl && !c.stolen && !c.mission && c.m.tier >= 3) {
    // une sportive se remarque, une voiture de luxe a une alarme et un traceur
    if (c.m.tier >= 4) {
      addWanted(pl, 2, 'Alarme ! Vol de voiture de luxe signalé !');
      c.flagged = true;
    } else addWanted(pl, 1, 'Vol de sportive signalé !');
  }
  c.stolen = c.owner !== pl;
  c.ai = false;
  c.cop = false;
  c.block = false;
  c.siren = false;
  c.driver = true;
  c.player = pl;
  c.angry = 0;
  c.parked = false;
  pl.car = c;
  ground(pl);
  emit('vehicleChange', pl);
  toast(`🚗 ${c.m.name} - « ${c.m.nick} »`, pl);
  sfxFor(pl, 'beep', 300, 0.06, 'square', 0.08);
}
function exitCar(pl) {
  const camYaw = pl.cmd.yaw,
    c = pl.car,
    lx = Math.sin(c.a),
    ly = -Math.cos(c.a);
  pl.x = c.x + lx * (c.m.w / 2 + 11);
  pl.y = c.y + ly * (c.m.w / 2 + 11);
  ground(pl);
  // on descend au niveau de la voiture : sous un pont, pas sur le pont (le joueur gardait son niveau d'avant)
  pl.low = !!c.low;
  collideCircle(pl, 0, 0, 8);
  c.player = false;
  c.driver = false;
  c.skid = null;
  pl.car = null;
  pl.a = camYaw;
  emit('vehicleChange', pl, camYaw);
}
/** Boutique (ou bouche de métro, à pied) devant laquelle se tient le joueur. */
function nearDoor(pl) {
  const P = posOf(pl);
  // chez soi, les meubles se servent comme des boutiques (lit, frigo, ordinateur...)
  const spot = !pl.car && homeSpotAt(P.x, P.y);
  if (spot) return spot;
  // les guinguettes sont sur les quais bas : du trottoir, juste au-dessus, on ne les atteint pas
  const places = pl.car ? SHOPS : pl.low ? GUINGUETTES : [...SHOPS, ...STATIONS];
  for (const sh of places) {
    const d = hyp(sh.dx - P.x, sh.dy - P.y);
    if (d < (pl.car ? 80 : 36) && (!pl.car || sh.kind === 'garage')) return sh;
  }
  return null;
}
// au-dessus (unités par image, ~18 km/h), on ne sort pas un autre joueur de sa voiture : il faut qu'il ralentisse
const EJECT_SPEED = 1.2;
function nearCar(pl) {
  let best = null,
    bd = 50; // portée pour monter, depuis l'axe du véhicule (un bus fait 170 de long)
  for (const c of S.cars) {
    if (c.wreck || (c.player && (c.player === pl || hyp(c.vx, c.vy) > EJECT_SPEED))) continue;
    const fx = Math.cos(c.a),
      fy = Math.sin(c.a),
      o = c.m.l / 2 - c.m.w / 2,
      t = Math.max(-o, Math.min(o, (pl.x - c.x) * fx + (pl.y - c.y) * fy)),
      d = hyp(c.x + fx * t - pl.x, c.y + fy * t - pl.y);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
function interact(pl) {
  if (!S.running || pl.over || S.paused) return;
  // le tutoriel : parler à Josiane (systems/tutorial.js)
  if (tutoSpot(pl)) return void emit('tutoTalk', pl);
  // E = personnages des missions et boutiques (les voitures, c'est F : voir vehicleAction)
  const ms = missionSpot(pl);
  if (ms) {
    // l'action d'une étape se fait en maintenant E (cmd.use), rien à déclencher ici
    if (ms.kind !== 'use') emit('mission', ms, pl);
    return;
  }
  const sh = nearDoor(pl),
    door = sh ? 'shop' : heistSpot(pl) ? 'heist' : portalOf(pl) ? 'portal' : homeDoorOf(pl) ? 'home' : null;
  if (!door) return;
  if (!pl.car) pl.doorN = (pl.doorN || 0) + 1; // le geste d'ouvrir, que voient aussi les autres joueurs
  if (sh) emit(door, sh, pl);
  else emit(door, pl);
}

/** Touche F : monter dans la voiture la plus proche, ou en descendre. */
function vehicleAction(pl) {
  if (!S.running || pl.over || S.paused) return;
  if (pl.car) exitCar(pl);
  else {
    const c = nearCar(pl);
    if (c && c.locked && c.owner !== pl)
      toast("🔒 Verrouillée. Celle-là, elle s'achète à la concession.", pl);
    else if (c) enterCar(pl, c);
  }
}

/** Clignotants (-1 gauche, 1 droite) et warnings (2) : la même touche les coupe. */
function toggleSignal(pl, s) {
  const c = pl.car;
  if (!c) return;
  c.sig = c.sig === s ? 0 : s;
  c.sigA = c.a;
  if (s === 2) toast(c.sig ? '⚠️ Warnings allumés' : '⚠️ Warnings éteints', pl);
}
/** Touche X : allumer ou éteindre les phares (sinon, ils s'allument seuls la nuit). */
function toggleLights(pl) {
  const c = pl.car;
  if (!c) return;
  c.lights = !lightsOn(c);
  if (!c.lights) c.beam = false;
  toast(c.lights ? '💡 Phares allumés' : '🌑 Phares éteints', pl);
}
/** Touche W (Z en QWERTY) : pleins phares, qui allument aussi les phares. */
function toggleBeam(pl) {
  const c = pl.car;
  if (!c) return;
  c.beam = !c.beam;
  if (c.beam) c.lights = true;
  toast(c.beam ? '💡 Pleins phares' : '💡 Feux de croisement', pl);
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

addActions({
  signal: { ok: (v) => v === -1 || v === 1 || v === 2, run: (pl, v) => toggleSignal(pl, v) },
  lights: { run: (pl) => toggleLights(pl) },
  beam: { run: (pl) => toggleBeam(pl) },
  boulMode: { run: (pl) => cycleBoulMode(pl) },
});

export {
  AMMO,
  BOUL_LABEL,
  WDEF,
  WEAP,
  WLABEL,
  addWanted,
  cycleBoulMode,
  cycleWeapon,
  enterCar,
  exitCar,
  goArmy,
  heal,
  holdsFire,
  honkPlayer,
  hurtPlayer,
  interact,
  nearCar,
  nearDoor,
  predictFire,
  selectCategory,
  selectWeapon,
  toggleBeam,
  toggleLights,
  toggleSignal,
  updatePlayer,
  vehicleAction,
  walk,
};
