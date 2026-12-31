import { describe, expect, it } from 'vitest';
import { S, makePlayer } from '../src/core/state.js';
import { hurtPlayer, selectCategory, selectWeapon, updatePlayer } from '../src/entities/player.js';
import {
  BAG_MAX,
  FOOD,
  MAX_KINDS,
  addFood,
  buffLines,
  carried,
  countOf,
  hold,
  roomRefusal,
  startEating,
  toggleHeld,
  updInventory,
} from '../src/systems/inventory.js';
import { purchase, shopItems } from '../src/systems/shops.js';
import { armsToSave } from '../src/missions/progress.js';
import { sanitizeInv } from '../src/game/saveFormat.js';
import { buyBeer } from '../src/game/cliches.js';
import { updPersonal } from '../src/game/update.js';
import { SHOPS } from '../src/world/places.js';
import { QUAY_WALKS } from '../src/world/quais.js';

const run = (pl, frames) => {
  for (let i = 0; i < frames; i++) updInventory(pl, 1);
};
const player = () => Object.assign(makePlayer(), { inv: {} });
/** Prend `id` en main et commence à le manger. */
const take = (pl, id) => {
  hold(pl, id);
  return startEating(pl);
};
/** Des images de jeu avec le clic enfoncé ou non, comme en partie. */
const play = (pl, fire, frames = 1) => {
  for (let i = 0; i < frames; i++) {
    pl.cmd.fire = fire;
    updatePlayer(pl, 1);
    updInventory(pl, 1);
  }
};
S.running = true; // les coups ne comptent qu'en partie

describe('sac', () => {
  it('refuse au-delà de la limite de la sorte ou de huit sortes', () => {
    const pl = player();
    for (let i = 0; i < FOOD.croissant.max; i++) addFood(pl, 'croissant');
    expect(roomRefusal(pl, 'croissant')).not.toBe('');
    for (const id of ['noir', 'demi', 'canette', 'bonbon', 'rose', 'saucisson', 'glace']) addFood(pl, id);
    expect(carried(pl).length).toBe(MAX_KINDS);
    expect(roomRefusal(pl, 'camembert')).toMatch(/plein/);
    expect(roomRefusal(pl, 'demi')).toBe('');
  });

  it('manger prend le temps du geste, puis deux secondes avant la prise suivante', () => {
    const pl = Object.assign(player(), { hp: 30 });
    addFood(pl, 'croissant');
    addFood(pl, 'croissant');
    expect(take(pl, 'croissant')).toBe(true);
    run(pl, 30);
    expect(pl.hp).toBe(30);
    run(pl, 31);
    expect(pl.hp).toBe(50);
    expect(countOf(pl, 'croissant')).toBe(1);
    expect(startEating(pl)).toBe(false);
    run(pl, 121);
    expect(startEating(pl)).toBe(true);
  });

  it('un coup reçu coupe le geste, sans rien perdre du sac', () => {
    const pl = Object.assign(player(), { hp: 30 });
    addFood(pl, 'croissant');
    take(pl, 'croissant');
    hurtPlayer(pl, 5);
    run(pl, 90);
    expect(pl.eating).toBe(null);
    expect(countOf(pl, 'croissant')).toBe(1);
  });

  it('un simple soin attend d’avoir mal ; le petit noir sert même à vie pleine', () => {
    const pl = player();
    addFood(pl, 'croissant');
    addFood(pl, 'noir');
    expect(take(pl, 'croissant')).toBe(false);
    pl.eatCd = 0;
    expect(take(pl, 'noir')).toBe(true);
  });

  it('le pastis fait encaisser 15 % de moins, puis l’effet passe', () => {
    const pl = player();
    addFood(pl, 'pastis');
    take(pl, 'pastis');
    run(pl, 100);
    hurtPlayer(pl, 20);
    expect(pl.hp).toBeCloseTo(100 - 17);
    run(pl, 20 * 60);
    hurtPlayer(pl, 20);
    expect(pl.hp).toBeCloseTo(100 - 17 - 20);
  });

  it('la trousse demande trois secondes sans bouger', () => {
    const pl = Object.assign(player(), { hp: 20 });
    addFood(pl, 'trousse');
    take(pl, 'trousse');
    pl.cmd.mx = 1;
    play(pl, false, 2);
    expect([pl.eating, countOf(pl, 'trousse')]).toEqual([null, 1]);
    pl.cmd.mx = 0;
    pl.eatCd = 0;
    play(pl, true);
    play(pl, false, 179);
    expect([pl.hp, countOf(pl, 'trousse')]).toEqual([100, 0]);
  });

  it('le calvados couvre le pastis, et les longs effets se comptent en minutes', () => {
    const pl = player();
    pl.buffs = { resist: 600, tough: 600, protect: 171 * 60 };
    expect(buffLines(pl)).toEqual(['🛡️ Dégâts -25 % · 10 s', "💊 À l'abri de la gueule de bois · 2 min 51"]);
  });

  it('la canette fait courir 10 % plus vite, la sauce samouraï cogner 50 % plus fort', () => {
    const run = (boost) => {
      const pl = player();
      if (boost) pl.buffs = { sprint: 600 };
      const from = pl.x;
      Object.assign(pl.cmd, { mx: 1, run: true });
      play(pl, false, 10);
      return pl.x - from;
    };
    expect(run(true) / run(false)).toBeCloseTo(1.1);

    const punch = (boost) => {
      const pl = Object.assign(player(), { a: 0, weapon: 'fists' }),
        other = Object.assign(player(), { x: pl.x + 15, y: pl.y }),
        before = S.players;
      if (boost) pl.buffs = { punch: 600 };
      S.players = [pl, other];
      play(pl, true);
      S.players = before;
      return 100 - other.hp;
    };
    expect(punch(false)).toBeGreaterThan(0);
    expect(punch(true)).toBeCloseTo(punch(false) * 1.5);
  });

  it('le maroilles fait s’écarter les passants, et l’Alka-Seltzer évite la gueule de bois', () => {
    const pl = Object.assign(player(), { hp: 30 }),
      civ = { type: 'civ', state: 'walk', x: pl.x + 40, y: pl.y, kx: 0, ky: 0 },
      before = S.peds;
    S.peds = [civ];
    addFood(pl, 'maroilles');
    take(pl, 'maroilles');
    run(pl, 100);
    S.peds = before;
    expect(civ.kx).toBeGreaterThan(0);

    pl.eatCd = 0;
    addFood(pl, 'alka');
    take(pl, 'alka');
    run(pl, 100);
    pl.drunk.hang = 500;
    run(pl, 1);
    expect(pl.drunk.hang).toBe(0);
  });

  it('le frigo sert une fois, puis se remplit en dix minutes', () => {
    const fridge = { kind: 'frigo', name: 'Frigo' },
      pl = player();
    expect(purchase(pl, fridge, 0).ok).toBe(true);
    expect(countOf(pl, 'yaourt')).toBe(1);
    delete pl.inv.yaourt;
    expect(purchase(pl, fridge, 0)).toMatchObject({ ok: false });
    run(pl, 10 * 60 * 60);
    expect(purchase(pl, fridge, 0).ok).toBe(true);
  });

  it('la bière du vendeur des quais va dans le sac', () => {
    const { pr } = QUAY_WALKS[0],
      pl = Object.assign(player(), { money: 10, x: (pr.x0 + pr.x1) / 2, y: (pr.y0 + pr.y1) / 2 });
    pl.cliche = { x: pl.x, y: pl.y, inToll: false, vendorT: 0, offer: 60 };
    buyBeer(pl);
    expect([pl.money, countOf(pl, 'biere')]).toEqual([7, 1]);
  });

  it('manger la baguette demande un second clic, puis elle est perdue comme arme', () => {
    const pl = Object.assign(player(), { hp: 30, weapon: 'baguette' });
    pl.owned.baguette = true;
    expect(take(pl, 'baguette')).toBe(false);
    expect(pl.toasts.at(-1).s).toContain('perdre ton arme');
    expect(startEating(pl)).toBe(true);
    run(pl, 200);
    expect(pl.owned.baguette).toBe(false);
    expect(pl.weapon).toBe('fists');
    expect(pl.held).toBe('');
  });

  it('la baguette achetée est une arme, qu’un rachat répare ; refusée avant paiement si le sac est plein', () => {
    const bakery = SHOPS.find((s) => s.kind === 'boulangerie'),
      pl = Object.assign(player(), { money: 50 }),
      at = shopItems(pl, 'boulangerie').findIndex((it) => it.food === 'baguette');
    expect(purchase(pl, bakery, at).ok).toBe(true);
    expect([pl.owned.baguette, pl.bagDur, pl.weapon]).toEqual([true, 15, 'baguette']);
    expect(carried(pl)).toEqual(['baguette']);
    pl.bagDur = 3;
    expect(purchase(pl, bakery, at).ok).toBe(true);
    expect(pl.bagDur).toBe(15);

    const full = Object.assign(player(), { money: 50 });
    for (const id of ['croissant', 'noir', 'demi', 'canette', 'bonbon', 'rose', 'saucisson', 'glace'])
      addFood(full, id);
    expect(purchase(full, bakery, at)).toMatchObject({ ok: false });
    expect([full.money, !!full.owned.baguette]).toEqual([50, false]);
  });

  it('le clic maintenu après la dernière portion ne tire pas avant d’être relâché', () => {
    const pl = Object.assign(player(), { hp: 30, weapon: 'pistol' });
    pl.owned.pistol = true;
    pl.ammo.pistol = 10;
    addFood(pl, 'croissant');
    hold(pl, 'croissant');
    play(pl, true, 120);
    expect([countOf(pl, 'croissant'), pl.held, pl.ammo.pistol]).toEqual([0, '', 10]);
    play(pl, false);
    play(pl, true);
    expect(pl.ammo.pistol).toBe(9);
  });

  it.each([
    ['les touches 1 à 5', (pl) => selectCategory(pl, 2)],
    ['la roue des armes', (pl) => selectWeapon(pl, 'pistol')],
    ['R', toggleHeld],
  ])('reprendre son arme avec %s pendant le geste l’annule sans rien consommer', (_, swap) => {
    const pl = Object.assign(player(), { hp: 30 });
    pl.owned.pistol = true;
    addFood(pl, 'croissant');
    hold(pl, 'croissant');
    play(pl, true);
    play(pl, false, 20);
    expect(pl.eating).not.toBe(null);
    swap(pl);
    play(pl, false, 90);
    expect([pl.eating, pl.hp, countOf(pl, 'croissant')]).toEqual([null, 30, 1]);
  });

  it('R passe de l’arme au dernier objet, et retour', () => {
    const pl = player();
    addFood(pl, 'croissant');
    addFood(pl, 'demi');
    toggleHeld(pl);
    expect(pl.held).toBe('croissant');
    toggleHeld(pl);
    expect(pl.held).toBe('');
  });

  it('l’arrestation confisque alcool et trousse et le dit ; la mort laisse le sac', () => {
    const pl = player();
    for (const id of ['croissant', 'demi', 'trousse']) addFood(pl, id);
    pl.over = { type: 'dead', t: 1 };
    updPersonal(pl, 2);
    expect(carried(pl)).toEqual(['croissant', 'demi', 'trousse']);
    pl.over = { type: 'busted', t: 1 };
    updPersonal(pl, 2);
    expect(carried(pl)).toEqual(['croissant']);
    expect(pl.toasts.at(-1).s).toContain('Confisqué : munitions, alcool, trousse.');
  });
});

describe('sac, prêts et comptoir', () => {
  const bakery = SHOPS.find((s) => s.kind === 'boulangerie');
  const buyNow = (pl, sh, id) => {
    const i = shopItems(pl, sh.kind).findIndex((it) => it.food === id);
    return purchase(pl, sh, i, undefined, { now: true });
  };

  it('au comptoir aussi, une prise à la fois', () => {
    const pl = Object.assign(player(), { hp: 10, money: 500 });
    expect(buyNow(pl, bakery, 'croissant').ok).toBe(true);
    const { hp, money } = pl;
    expect(buyNow(pl, bakery, 'croissant').ok).toBe(false);
    expect([pl.hp, pl.money]).toEqual([hp, money]); // refusé avant de payer
    run(pl, 121);
    expect(buyNow(pl, bakery, 'croissant').ok).toBe(true);
  });

  it('la trousse ne se consomme pas au comptoir', () => {
    const pl = Object.assign(player(), { hp: 10, money: 5000 }),
      sh = SHOPS.find((s) => shopItems(pl, s.kind).some((it) => it.food === 'trousse'));
    expect(buyNow(pl, sh, 'trousse').ok).toBe(false);
    expect([pl.hp, pl.money]).toEqual([10, 5000]);
  });

  it('une baguette achetée pendant un prêt reste à soi', () => {
    const pl = player();
    pl.lent = { baguette: { owned: false, ammo: 0 } };
    pl.owned.baguette = true;
    addFood(pl, 'baguette');
    expect(armsToSave(pl).owned.baguette).toBe(true);
  });

  it('une sauvegarde ne remplit pas le sac au-delà des règles', () => {
    const inv = sanitizeInv({ croissant: 99, caviar: 3, baguette: 1, trousse: 5 }, BAG_MAX);
    expect(inv).toEqual({ croissant: FOOD.croissant.max, trousse: 1 });
    const all = Object.fromEntries(Object.keys(BAG_MAX).map((id) => [id, 1]));
    expect(Object.keys(sanitizeInv(all, BAG_MAX))).toHaveLength(MAX_KINDS);
  });
});
