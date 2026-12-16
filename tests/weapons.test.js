// Toutes les armes : tir, munitions, dégâts, son, sélection, et ce qu'en reçoivent les autres joueurs en ligne.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { on } from '../src/core/events.js';
import { S, makePlayer, noAmmo, player } from '../src/core/state.js';
import { mulberry, setRandom } from '../src/core/utils.js';
import { makePed } from '../src/entities/peds.js';
import {
  AMMO,
  WDEF,
  WEAP,
  WLABEL,
  cycleWeapon,
  predictFire,
  selectCategory,
  selectWeapon,
  updatePlayer,
} from '../src/entities/player.js';
import { blast, makeCar } from '../src/entities/vehicles.js';
import { STEP } from '../src/game/update.js';
import { collectFx, readFx } from '../src/net/fx.js';
import { sanitizeState } from '../src/net/protocol.js';
import { GUNS, MAX_ARM, SHOULDER_Y, SHOULDER_Z, weaponPose } from '../src/render/three/weapons.js';
import { updBullets, updNades, updParts } from '../src/systems/effects.js';
import { MAX_STARS, SHELLS, addRocket, launchFirework } from '../src/systems/fireworks.js';
import { RC } from '../src/world/layout.js';

const sounds = [];
let booms = 0;
on('sfx', (name, args, at) => sounds.push({ name, args, at }));
on('explosion', () => booms++);

beforeEach(() => {
  setRandom(mulberry(91));
  for (const k of ['cars', 'peds', 'bullets', 'nades', 'parts', 'fw', 'texts', 'boules', 'gas']) S[k] = [];
  S.players = [player];
  S.running = true;
  // au milieu d'une rue, loin de tout mur
  Object.assign(player, makePlayer(RC(8) - 300, RC(6)));
  player.actN = 0;
  sounds.length = 0;
  booms = 0;
});
afterEach(() => setRandom());

/** Un tir bref avec l'arme w, puis `frames` images de vol. */
function shoot(w, frames = 120) {
  player.owned[w] = true;
  player.weapon = w;
  player.cmd.fire = true;
  updatePlayer(player, STEP);
  player.cmd.fire = false;
  for (let i = 0; i < frames / STEP; i++) {
    updBullets(STEP);
    S.bullets = S.bullets.filter((b) => b.life > 0);
    updNades(STEP);
    updParts(STEP);
  }
}
function pedAt(d) {
  const p = makePed('civ', player.x + d, player.y);
  S.peds.push(p);
  return p;
}
const lookAt = (d) => Object.assign(player.cmd, { look: true, lookX: player.x + d, lookY: player.y });

describe('armes en solo', () => {
  it('chaque arme a son nom, ses munitions et sa forme en main', () => {
    expect(Object.keys(WDEF)).toEqual(WEAP);
    expect(Object.keys(noAmmo())).toEqual(AMMO);
    for (const w of WEAP) {
      expect(WLABEL[w], w).toBeTruthy();
      expect(GUNS[w], w).toBeTruthy();
    }
  });

  it.each(WEAP.filter((w) => w !== 'artifice'))('%s touche un passant et fait son bruit', (w) => {
    const d = WDEF[w].melee ? 20 : 120,
      p = pedAt(d),
      hp = p.hp;
    lookAt(d);
    if (!WDEF[w].melee) player.ammo[w] = 2;
    shoot(w);
    expect(p.hp).toBeLessThan(hp);
    if (!WDEF[w].melee) {
      expect(player.ammo[w]).toBe(1);
      expect(sounds.some((s) => s.name === 'weapon' && s.args[0] === w)).toBe(true);
    } else expect(sounds.length).toBeGreaterThan(0);
  });

  it.each(AMMO)('%s sans munitions ne tire pas', (w) => {
    shoot(w, 0);
    expect(player.ammo[w]).toBe(0);
    expect(S.bullets.length + S.nades.length + S.fw.length).toBe(0);
  });

  it.each(['grenade', 'lrac', 'mortier'])('%s explose une seule fois', (w) => {
    player.ammo[w] = 1;
    lookAt(200);
    shoot(w, 200);
    expect(booms).toBe(1);
  });

  it('une roquette met le feu à une voiture', () => {
    const c = makeCar('clio', player.x + 150, player.y, 0);
    S.cars.push(c);
    player.ammo.lrac = 1;
    shoot('lrac');
    expect(c.burning).toBeGreaterThan(0);
  });

  it('une balle touche un bus jusqu au bout, et une explosion aussi', () => {
    const bus = makeCar('bus', player.x + 100, player.y + 70, Math.PI / 2);
    S.cars.push(bus);
    player.ammo.pistol = 1;
    shoot('pistol');
    expect(bus.hp).toBeLessThan(100);
    const before = bus.hp;
    blast(bus.x, bus.y - bus.m.l / 2 - 20, 90);
    expect(before - bus.hp).toBeGreaterThan(20);
  });

  it('les touches et la roue ne donnent que les armes possédées, et toutes', () => {
    selectWeapon(player, 'famas');
    expect(player.weapon).toBe('fists');
    for (const w of WEAP) player.owned[w] = true;
    for (const w of WEAP) {
      selectWeapon(player, w);
      expect(player.weapon).toBe(w);
    }
    const seen = new Set();
    for (let i = 0; i < WEAP.length; i++) {
      cycleWeapon(player, 1);
      seen.add(player.weapon);
    }
    expect(seen.size).toBe(WEAP.length);
    seen.clear();
    for (let cat = 1; cat <= 5; cat++)
      for (let i = 0; i < WEAP.length; i++) {
        selectCategory(player, cat);
        seen.add(player.weapon);
      }
    expect(seen.size).toBe(WEAP.length);
  });
});

describe('armes en ligne', () => {
  const state = { t: 1, x: 100, y: 100, a: 0 };
  it('le serveur reconnaît chaque arme, même avec des chiffres dans son nom', () => {
    for (const w of WEAP) expect(sanitizeState({ ...state, weapon: w }).weapon).toBe(w);
    expect(sanitizeState({ ...state, weapon: '<b>' }).weapon).toBe('fists');
  });

  it('la distance visée est transmise et bornée', () => {
    expect(sanitizeState({ ...state, aim: 480 }).aim).toBe(480);
    expect(sanitizeState({ ...state, aim: 1e9 }).aim).toBe(2500);
    for (const aim of [undefined, NaN, 'x', -5]) expect(sanitizeState({ ...state, aim }).aim).toBe(0);
  });

  const sent = (w) => {
    player.ammo[w] = 1;
    lookAt(300);
    shoot(w, 0);
    const out = [];
    collectFx(S, out);
    return out.map((e) => readFx(JSON.parse(JSON.stringify(e)))).filter(Boolean);
  };
  it.each(['grenade', 'mortier'])('%s arrive chez les autres avec sa forme et sa cloche', (w) => {
    const n = sent(w).find((f) => f.kind === 'nade');
    expect(n.what).toBe(w);
    expect(n.h).toBe(w === 'mortier' ? 120 : 60);
  });
  it('la roquette se distingue d une balle', () => {
    expect(sent('lrac').find((f) => f.kind === 'bullet').rocket).toBe(true);
    S.bullets = [];
    player.cd = 0;
    expect(sent('pistol').find((f) => f.kind === 'bullet').rocket).toBe(false);
  });
  it('la fusée de feu d artifice garde sa couleur et sa forme', () => {
    const f = sent('artifice').find((e) => e.kind === 'rocket');
    expect([f.ci, f.si]).toEqual([S.fw[0].ci, S.fw[0].si]);
  });
  it('un effet trafiqué est refusé', () => {
    expect(readFx(['n', 0, 0, 0, 0, 50, 9, 60])).toBe(null);
    expect(readFx(['n', 0, 0, 0, 0, 0, 1, 60])).toBe(null);
    expect(readFx(['f', 0, 0, 0, 0, 40, 1, 99])).toBe(null);
    expect(readFx(['f', 0, 0, 0, 0, 40, 'constructor', 0])).toBe(null);
  });

  it('le geste se joue tout de suite, au rythme de l arme et seulement avec des munitions', () => {
    player.weapon = 'famas';
    predictFire(player);
    expect(player.actN || 0).toBe(0);
    player.ammo.famas = 5;
    predictFire(player);
    predictFire(player);
    expect(player.actN).toBe(1);
    expect(player.ammo.famas).toBe(5); // seul le serveur compte les balles
  });
});

describe('feux d artifice', () => {
  const fly = (n) => {
    for (let i = 0; i < n / STEP; i++) updParts(STEP);
  };
  it.each(SHELLS.map((s, i) => [s, i]))('%s monte, éclate et s éteint', (name, si) => {
    addRocket({ x: player.x, y: player.y, vx: 2, vy: 0, fuse: 45, ci: 0, si });
    fly(46);
    expect(S.fw.length).toBeGreaterThan(60);
    expect(S.fw.every((s) => Number.isFinite(s.x + s.y + s.z) && s.col)).toBe(true);
    expect(Math.max(...S.fw.map((s) => s.z))).toBeGreaterThan(250);
    fly(260);
    expect(S.fw.length).toBe(0);
  });

  const rocket = (fuse, si) => addRocket({ x: player.x, y: player.y, vx: 0, vy: 0, fuse, ci: 0, si });
  it('un bouquet final reste borné, sans perdre de fusée en vol', () => {
    for (let i = 0; i < 40; i++) rocket(20, i % SHELLS.length);
    for (let i = 0; i < 5; i++) rocket(100, 0);
    fly(30);
    expect(S.fw.length).toBeLessThanOrEqual(MAX_STARS);
    expect(S.fw.filter((s) => s.fuse !== undefined).length).toBe(5);
  });

  it('le serveur ne calcule pas les étoiles et n envoie pas leur son en double', () => {
    player.remote = true;
    launchFirework(player.x, player.y, 0);
    fly(60);
    player.remote = false;
    expect(S.fw.length).toBe(0);
    expect(sounds.filter((s) => s.name === 'firework').every((s) => s.at.own)).toBe(true);
  });
});

describe('poses', () => {
  it.each(Object.keys(GUNS))(
    '%s : les mains restent à portée, au repos, en visée et pendant le geste',
    (w) => {
      for (const [aim, up] of [
        [0, 0],
        [0.5, 0],
        [1, 0],
        [1, 0.9],
        [1, -0.9],
      ])
        for (let f = 0; f < 80; f++) {
          const g = weaponPose(w, aim, f, f, up);
          for (const [hand, from] of [
            [g.right, [0, SHOULDER_Y, SHOULDER_Z]],
            [g.left, g.from || [0, SHOULDER_Y, -SHOULDER_Z]],
          ])
            if (hand) expect(Math.hypot(...hand.map((v, i) => v - from[i]))).toBeLessThanOrEqual(MAX_ARM + 1);
        }
    },
  );
});
