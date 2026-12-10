// Appartements (#151) : plans praticables, portes, parking, voiturier, et surtout rien d'acheté ne se perd.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { insideSolid } from '../src/world/city.js';
import { HOME_KINDS, PLANS, SLOTS, homeSpotAt, locate, toWorld } from '../src/world/homes.js';
import { HOME_SITES } from '../src/world/homeSites.js';
import { HOMES } from '../src/systems/poi.js';

/** Cases libres pour un piéton (rayon r) en partant de `from` : remplissage sur une grille de 4 unités. */
function reachable(kind, part, from, r = 8) {
  const step = 4,
    seen = new Set(),
    key = (x, y) => `${Math.round(x / step)},${Math.round(y / step)}`,
    free = (x, y) =>
      [
        [0, 0],
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].every(([dx, dy]) => !insideSolid(x + dx, y + dy));
  const q = [[from.x, from.y]];
  seen.add(key(from.x, from.y));
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [
      [step, 0],
      [-step, 0],
      [0, step],
      [0, -step],
    ]) {
      const nx = x + dx,
        ny = y + dy,
        k = key(nx, ny);
      if (seen.has(k) || !free(nx, ny)) continue;
      const L = locate(nx, ny);
      if (!L || L.kind !== kind || L.part !== part) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return (p) => {
    for (let dx = -12; dx <= 12; dx += 4)
      for (let dy = -12; dy <= 12; dy += 4) if (seen.has(key(p.x + dx, p.y + dy))) return true;
    return false;
  };
}

describe('appartements : plans', () => {
  for (const kind of HOME_KINDS)
    it(`${kind} : chaque meuble, la porte et l'ascenseur sont accessibles depuis l'entrée`, () => {
      const p = PLANS[kind],
        w = (u, v) => toWorld(kind, 5, 'flat', u, v),
        start = w(p.arrival.u, p.arrival.v);
      expect(insideSolid(start.x, start.y)).toBe(false);
      const ok = reachable(kind, 'flat', start);
      for (const s of p.spots) expect(ok(w(s.u, s.v)), s.key).toBe(true);
      expect(ok(w(p.door.u, p.door.v))).toBe(true);
      expect(ok(w(p.lift.u, p.lift.v))).toBe(true);
      // un meuble se trouve bien depuis sa place
      for (const s of p.spots) expect(homeSpotAt(w(s.u, s.v).x, w(s.u, s.v).y)?.key).toBe(s.key);
    });

  for (const kind of HOME_KINDS)
    it(`${kind} : au parking, l'ascenseur, la sortie et chaque place sont accessibles`, () => {
      const g = PLANS[kind].garage,
        w = (s) => toWorld(kind, 2, 'garage', s.u, s.v),
        ok = reachable(kind, 'garage', w(g.liftIn));
      expect(ok(w(g.lift))).toBe(true);
      expect(ok(w(g.gateFoot))).toBe(true);
      expect(ok(w(g.carIn))).toBe(true);
      // une voiture (rayon ~18) passe de chaque place à la rampe
      const car = reachable(kind, 'garage', w(g.carIn), 18);
      for (const pl of g.places) expect(car({ ...w(pl), y: w(pl).y + 20 })).toBe(true);
      expect(car(toWorld(kind, 2, 'garage', g.gate.u0 + 10, (g.gate.v0 + g.gate.v1) / 2))).toBe(true);
      expect(g.places.length).toBe(PLANS[kind].places);
    });

  it('chaque joueur a sa case, loin de la ville et des autres', () => {
    const seen = new Set();
    for (const kind of HOME_KINDS)
      for (let s = 0; s < SLOTS; s++) {
        const c = toWorld(kind, s, 'flat', 10, 10),
          L = locate(c.x, c.y);
        expect(L).toMatchObject({ kind, slot: s, part: 'flat' });
        seen.add(`${kind}${s}`);
      }
    expect(seen.size).toBe(HOME_KINDS.length * SLOTS);
  });

  it('les portes des immeubles sont sur un trottoir libre, la sortie du garage sur la chaussée', () => {
    for (const h of Object.values(HOME_SITES)) {
      expect(insideSolid(h.door.x, h.door.y)).toBe(false);
      expect(insideSolid(h.garage.x, h.garage.y)).toBe(false);
      expect(insideSolid(h.gate.x, h.gate.y)).toBe(false);
      expect(insideSolid(h.exit.x, h.exit.y)).toBe(false);
    }
  });
});

describe('appartements : la simulation', () => {
  let S, pl, homes, shops, update, progress, updCar;
  beforeEach(async () => {
    vi.resetModules();
    ({ S } = await import('../src/core/state.js'));
    homes = await import('../src/systems/homes.js');
    shops = await import('../src/systems/shops.js');
    update = await import('../src/game/update.js');
    progress = await import('../src/game/progress.js');
    ({ updCar } = await import('../src/entities/vehicles.js'));
    pl = S.players[0];
    pl.money = 1e7;
    S.running = true;
  });
  let SHOPS;
  beforeEach(async () => {
    ({ SHOPS } = await import('../src/world/places.js'));
  });
  const atDoor = (kind) =>
    Object.assign(pl, { x: HOME_SITES[kind].door.x, y: HOME_SITES[kind].door.y, car: null });
  const buy = (kind, pred) => {
    const sh = SHOPS.find((s) => s.kind === kind),
      i = shops.shopItems(pl, kind).findIndex(pred);
    return shops.purchase(pl, sh, i);
  };

  it("on entre chez soi seulement si l'on est propriétaire", () => {
    atDoor('studio');
    expect(homes.crossHome(pl)).toBe(null); // personne ne répond à l'interphone
    expect(buy('immo', (it) => it.ownHome === 'studio').ok).toBe(true);
    const r = homes.crossHome(pl);
    expect(r).not.toBe(null);
    expect(locate(pl.x, pl.y)).toMatchObject({ kind: 'studio', part: 'flat' });
  });

  it('une voiture achetée va au garage, en sort en roulant et y revient', () => {
    buy('immo', (it) => it.ownHome === 'studio');
    expect(buy('concession', (it) => it.ownCar === 'clio').ok).toBe(true);
    expect(pl.garage.studio).toEqual(['clio']);
    expect(homes.carsOut(pl)).toEqual([]);
    // au parking : la voiture l'attend sur sa place
    atDoor('studio');
    homes.crossHome(pl);
    const p = PLANS.studio;
    const lift = toWorld('studio', pl.slot, 'flat', p.lift.u, p.lift.v);
    Object.assign(pl, lift);
    homes.crossHome(pl);
    expect(locate(pl.x, pl.y).part).toBe('garage');
    update.update(1);
    const c = S.cars.find((o) => o.owner === pl && o.model === 'clio');
    expect(c).toBeTruthy();
    expect(c.home).toBe('studio');
    // comme dans GTA : on remonte dedans sur sa place, et dès qu'on avance, on ressort dans la rue
    pl.car = c;
    c.player = pl;
    const g = p.garage,
      place = toWorld('studio', pl.slot, 'garage', g.places[0].u, g.places[0].v);
    expect(Math.hypot(c.x - place.x, c.y - place.y)).toBeLessThan(1);
    pl.cmd.fwd = 1;
    let gate = null,
      frames = 0;
    for (; frames < 400 && !gate; frames++) {
      updCar(c, 1);
      gate = homes.carGateOf(pl);
    }
    pl.cmd.fwd = 0;
    expect(gate?.type).toBe('out');
    expect(frames).toBeLessThan(30); // pas besoin de rouler jusqu'à la rampe
    const r = homes.crossHome(pl);
    expect(r.car.id).toBe(c.id);
    expect(locate(c.x, c.y)).toBe(null);
    expect(Math.hypot(c.vx, c.vy)).toBeCloseTo(1.5); // elle débouche en roulant
    expect(pl.garage.studio).toEqual([]);
    expect(homes.carsOut(pl)).toEqual(['clio']);
    // retour cabossé : on s'arrête devant la porte du garage, elle est réparée et garée, on en descend
    S.time += 1000;
    const h = HOME_SITES.studio;
    Object.assign(c, { x: h.gate.x, y: h.gate.y, vx: 0, vy: 0, fwd: 0.5, hp: 63, burning: 30 });
    const back = homes.crossHome(pl);
    expect(back.foot).toBe(true);
    expect(pl.car).toBe(null);
    expect(c.player).toBeFalsy();
    expect([c.hp, c.burning, c.parked, c.home]).toEqual([100, 0, true, 'studio']);
    expect(Math.hypot(c.x - place.x, c.y - place.y)).toBeLessThan(1);
    expect(locate(pl.x, pl.y).part).toBe('garage');
    expect(pl.garage.studio).toEqual(['clio']);
    // on remonte à l'appartement : elle est rangée, réparée
    Object.assign(pl, toWorld('studio', pl.slot, 'garage', g.lift.u, g.lift.v));
    homes.crossHome(pl);
    update.update(1);
    expect(c.remove).toBe(true);
    expect(pl.carSt.clio.hp).toBe(100);
  });

  it('garage plein : la voiture attend devant la concession, le voiturier la ramène', () => {
    buy('immo', (it) => it.ownHome === 'studio');
    buy('concession', (it) => it.ownCar === 'clio');
    buy('concession', (it) => it.ownCar === 'twingo');
    expect(pl.garage.studio).toEqual(['clio']);
    expect(homes.carsOut(pl)).toEqual(['twingo']);
    // le voiturier refuse d'aller chercher ce qui est juste à côté, et quand on a des étoiles
    const cs = SHOPS.find((s) => s.kind === 'concession');
    Object.assign(pl, { x: cs.dx, y: cs.dy });
    expect(homes.valetRefusal(pl, 'twingo')).toMatch(/à côté/);
    pl.wanted = 2;
    expect(homes.valetRefusal(pl, 'clio')).toMatch(/fugitif/);
    pl.wanted = 0;
    expect(shops.shopItems(pl, 'concession').some((it) => /Sortir/.test(it.l))).toBe(false);
    // dans la rue, le voiturier amène la Clio du garage en quelques secondes, contre un pourboire
    S.cars = S.cars.filter((c) => c.owner === pl);
    const money = pl.money,
      r = homes.callValet(pl, 'clio');
    expect(r.ok).toBe(true);
    expect(pl.money).toBe(money - homes.VALET_TIP);
    for (let t = 0; t < 400; t++) update.update(1);
    const c = S.cars.find((o) => o.owner === pl && o.model === 'clio' && !o.remove);
    expect(c).toBeTruthy();
    expect(Math.hypot(c.x - pl.x, c.y - pl.y)).toBeLessThan(500);
    expect(pl.garage.studio).toEqual([]);
    expect(homes.carsOut(pl).sort()).toEqual(['clio', 'twingo']);
    // loin de la Twingo cabossée laissée devant la concession : il la ramène, dans son état
    const tw = S.cars.find((o) => o.owner === pl && o.model === 'twingo');
    tw.hp = 41;
    atDoor('studio');
    expect(homes.callValet(pl, 'twingo').ok).toBe(true);
    for (let t = 0; t < 400; t++) update.update(1);
    const back = S.cars.filter((o) => o.owner === pl && o.model === 'twingo' && !o.remove);
    expect(back.length).toBe(1);
    expect(back[0]).not.toBe(tw);
    expect(back[0].hp).toBe(41);
    expect(Math.hypot(back[0].x - pl.x, back[0].y - pl.y)).toBeLessThan(500);
  });

  it("les voitures achetées avant l'appartement emménagent dans son parking", () => {
    buy('concession', (it) => it.ownCar === 'clio');
    buy('concession', (it) => it.ownCar === 'twingo');
    buy('concession', (it) => it.ownCar === 'p911');
    // la Clio est au dépôt (partie rechargée) ; la Twingo, cabossée, attend devant la concession ;
    // on roule en Porsche : elle reste avec nous
    S.cars = S.cars.filter((c) => c.owner !== pl || c.model !== 'clio');
    const tw = S.cars.find((c) => c.owner === pl && c.model === 'twingo'),
      p911 = S.cars.find((c) => c.owner === pl && c.model === 'p911');
    tw.hp = 55;
    Object.assign(p911, { player: pl });
    pl.car = p911;
    expect(buy('immo', (it) => it.ownHome === 'batignolles').msg).toMatch(/parking \(2\)/);
    expect(pl.garage.batignolles.sort()).toEqual(['clio', 'twingo']);
    expect(tw.remove).toBe(true);
    expect(pl.carSt.twingo.hp).toBe(55);
    expect(homes.carsOut(pl)).toEqual(['p911']);
  });

  it("Century 22 : les habitables d'abord, et une revente qui ne perd rien", () => {
    const tabs = [...new Set(shops.shopItems(pl, 'immo').map((it) => it.tab))];
    expect(tabs).toEqual(['🔑 Habitables', '📈 Investissement']);
    buy('immo', (it) => it.ownHome === 'studio');
    buy('immo', (it) => it.ownHome === 'batignolles');
    buy('concession', (it) => it.ownCar === 'clio');
    buy('concession', (it) => it.ownCar === 'twingo');
    buy('concession', (it) => it.ownCar === 'kangoo');
    expect(pl.garage).toEqual({ studio: ['clio'], batignolles: ['twingo', 'kangoo'] });
    pl.safe = 5000;
    const sell = (kind) => buy('immo', (it) => it.tab === '💰 Revendre' && it.l.includes(HOMES[kind].l));
    // premier appui : confirmation, rien ne change
    const money = pl.money;
    expect(sell('batignolles')).toMatchObject({ ok: false, msg: expect.stringMatching(/Appuie encore/) });
    expect(pl.homes).toContain('batignolles');
    expect(pl.money).toBe(money);
    // deuxième appui : vendu ; le studio n'a pas de place, les deux voitures vont au dépôt
    expect(sell('batignolles').ok).toBe(true);
    expect(pl.homes).not.toContain('batignolles');
    expect(pl.money).toBe(money + homes.sellPrice('batignolles'));
    expect(pl.cars.sort()).toEqual(['clio', 'kangoo', 'twingo']);
    expect(pl.garage).toEqual({ studio: ['clio'] });
    expect(pl.safe).toBe(5000); // il reste le studio et son coffre
    // le dernier logement : le coffre revient dans la poche, la Clio part au dépôt
    sell('studio');
    const before = pl.money;
    expect(sell('studio').ok).toBe(true);
    expect(pl.safe).toBe(0);
    expect(pl.money).toBe(before + homes.sellPrice('studio') + 5000);
    expect(pl.garage).toEqual({});
    expect(homes.valetRefusal(pl, 'clio')).not.toMatch(/pas ta voiture/);
  });

  it('le voiturier qui ne peut pas livrer rend le pourboire', () => {
    buy('concession', (it) => it.ownCar === 'clio');
    S.cars = S.cars.filter((c) => c.owner !== pl);
    expect(homes.callValet(pl, 'clio').ok).toBe(true);
    pl.wanted = 3;
    pl.valet.t = 0.5; // il arrive à la prochaine image
    const money = pl.money;
    homes.updHomes(1);
    expect(pl.valet).toBe(null);
    expect(pl.money).toBe(money + homes.VALET_TIP);
    expect(S.cars.some((c) => c.owner === pl && c.model === 'clio' && !c.remove)).toBe(false);
  });

  it('progression en ligne : garage, état des voitures, tenues et coffre survivent à une reconnexion', () => {
    buy('immo', (it) => it.ownHome === 'foch');
    buy('concession', (it) => it.ownCar === 'clio');
    pl.carSt.clio = { hp: 40, color: '#c8102e', tuned: true };
    pl.safe = 1234.5;
    pl.looks.push('costard');
    const saved = JSON.parse(JSON.stringify(progress.progressOf(pl)));
    const d = progress.readProgress(saved);
    expect(d.garage).toEqual({ foch: ['clio'] });
    expect(d.carSt.clio).toEqual({ hp: 40, color: '#c8102e', tuned: true });
    expect(d.safe).toBe(1234.5);
    expect(d.looks).toContain('costard');
  });
});
