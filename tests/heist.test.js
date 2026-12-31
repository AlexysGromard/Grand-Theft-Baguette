// Mission « Vole la Joconde » (#175) : déroulé, gardiens, lasers, échecs et partie à plusieurs.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, H, LV, heist, update, venues, runAction, LOUVRE, RIVER, ROCCO;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  H = await import('../src/world/louvreHeist.js');
  LV = await import('../src/world/louvre.js');
  heist = await import('../src/systems/heist.js');
  venues = await import('../src/systems/venues.js');
  ({ update } = await import('../src/game/update.js'));
  ({ runAction } = await import('../src/game/actions.js'));
  ({ LOUVRE } = await import('../src/world/city.js'));
  ({ RIVER } = await import('../src/world/seine.js'));
  ({ ROCCO } = await import('../src/missions/rocco/spot.js'));
  S.running = true;
});

const SEC = 60;
const at = (u, v) => ({ x: LV.wx(u), y: LV.wy(v) });
const run = (frames) => {
  for (let i = 0; i < frames; i++) update(1);
};
/** Pose le joueur en `p` sans qu'il ait « traversé » ce qui l'en séparait. */
function go(pl, p) {
  Object.assign(pl, { x: p.x, y: p.y, low: !!p.low });
  if (pl.heist) Object.assign(pl.heist, { px: p.x, py: p.y });
}
const act = (pl) => runAction(pl, 'heist');
const guards = () => S.peds.filter((p) => p.night && !p.remove);
/** Sans gardiens, pour les étapes où leur ronde n'est pas le sujet. */
const sendGuardsHome = () => (S.peds = S.peds.filter((p) => !p.night));

/** Lance R1 chez Rocco ; faux si elle est refusée. */
function ask(pl) {
  go(pl, ROCCO);
  return runAction(pl, 'mission', { k: 'start', id: 'r1' });
}
/** Un voleur qui a accepté le coup de Rocco et attend la fermeture dans la réserve. */
function thief(name = 'Arsène') {
  const pl = world.addPlayer(name);
  ask(pl);
  go(pl, H.HIDEOUT);
  return pl;
}
function closed() {
  const pl = thief();
  act(pl);
  return pl;
}
function takePainting(pl) {
  go(pl, LV.JOCONDE.stand);
  act(pl);
  run(heist.TAKE + 1);
}
function outBy(pl, door) {
  go(pl, door);
  venues.crossPortal(pl);
  Object.assign(pl.heist ?? {}, { px: pl.x, py: pl.y });
  run(1);
}
const toFence = (pl) => {
  go(pl, { ...H.FENCE, low: true });
  run(1);
};

describe('le casse', { timeout: 60_000 }, () => {
  it('sans se faire voir : 2 étoiles après 45 s, et 30 000 € chez le receleur', () => {
    const pl = closed();
    expect(S.thief).toBe(pl);
    expect(guards()).toHaveLength(3);
    sendGuardsHome();
    go(pl, H.BOX);
    act(pl);
    expect(pl.heist.cut).toBe(heist.CUT);
    takePainting(pl);
    expect(pl.heist.art).toBe(true);
    expect(pl.louvreT).toBeGreaterThan(heist.COOLDOWN - 5 * SEC);
    outBy(pl, LV.SERVICE_DOOR);
    expect([pl.heist.step, pl.heist.alarm, S.thief]).toEqual([H.RUN, false, null]);
    run(43 * SEC);
    expect(pl.wanted).toBe(0);
    run(3 * SEC);
    expect(pl.wanted).toBe(2);
    const before = pl.money;
    toFence(pl);
    expect(pl.money - before).toBe(30000); // 25 000 € et la prime de discrétion
    expect([pl.heist, pl.job, pl.mission]).toEqual([null, null, null]);
    expect([pl.story.done.r1, pl.story.flags.r1]).toEqual([true, 'discret']);
    expect(ask(pl)).toBe(false);
    expect(heist.startHeist(pl)[0]).toBe('!');
  });

  it('en force : un gardien frappé donne l’alarme, 4 étoiles dehors et 25 000 €', () => {
    const pl = closed();
    guards()[0].hp -= 10;
    run(1);
    expect(pl.heist.alarm).toBe(true);
    expect(pl.louvreT).toBeGreaterThan(0);
    sendGuardsHome();
    takePainting(pl);
    outBy(pl, LV.DOOR);
    expect(pl.wanted).toBe(4);
    const before = pl.money;
    toFence(pl);
    expect(pl.money - before).toBe(25000);
    expect(pl.story.flags.r1).toBe('force');
  });

  it('tirer donne l’alarme', async () => {
    const { alarm } = await import('../src/systems/danger.js');
    const pl = closed();
    alarm(pl.x, pl.y);
    run(1);
    expect(pl.heist.alarm).toBe(true);
  });

  it('les lasers ne pardonnent que éteints ou coupés', () => {
    const l = H.LASERS[1],
      mid = (l.y0 + l.y1) / 2;
    const cross = (on, cut = 0) => {
      const pl = closed();
      sendGuardsHome();
      go(pl, { x: l.x0 - 15, y: mid });
      // le serveur juge aussi ce que voyait le voleur un aller-retour plus tôt : quelques images de marge
      let t = 0;
      while ([-5, -4, -3, -2, -1, 0, 1].some((d) => H.laserOn(l, t + d) !== on) || t < 5) t++;
      Object.assign(pl.heist, { clock: t, cut });
      pl.x = l.x0 + 15;
      run(1);
      const { alarm } = pl.heist;
      world.removePlayer(pl);
      run(1);
      return alarm;
    };
    expect(cross(true)).toBe(true);
    expect(cross(false)).toBe(false);
    expect(cross(true, heist.CUT)).toBe(false);
  });

  it('laisse décrocher le tableau en passant par un côté du cordon', () => {
    const { u, v } = LV.JOCONDE,
      side = H.LASERS[2];
    expect(H.crosses(side, at(1010, v + 20), LV.JOCONDE.stand)).toBe(true);
    expect(H.LASERS.some((l) => H.crosses(l, LV.JOCONDE.stand, at(u, v + 24)))).toBe(false);
  });
});

describe('les gardiens', { timeout: 60_000 }, () => {
  it('voient devant eux, pas derrière ni à travers les murs', () => {
    const g = { ...at(700, 40), a: 0 };
    expect(H.spots(g, at(800, 40))).toBeCloseTo(100);
    expect(H.spots(g, at(600, 40))).toBe(Infinity);
    expect(H.spots(g, at(700, 140))).toBe(Infinity);
    expect(H.spots({ ...at(1090, -352), a: Math.PI / 2 }, LV.JOCONDE.stand)).toBe(Infinity);
    expect(H.spots({ ...at(1262, -240), a: 0 }, at(1340, -240))).toBe(Infinity);
    expect(H.sightAlong(g, 0)).toBe(H.SIGHT);
    expect(H.sightAlong(g, Math.PI / 2)).toBeLessThan(45);
  });

  it('donnent l’alarme en voyant le voleur, pas quand il est caché', () => {
    const pl = closed();
    run(5 * SEC);
    expect([pl.heist.alarm, pl.heist.sus]).toEqual([false, 0]);
    const g = guards()[0];
    go(pl, { x: g.x + Math.cos(g.a) * 60, y: g.y + Math.sin(g.a) * 60 });
    run(10);
    expect(pl.heist.sus).toBeGreaterThan(0);
    run(2 * SEC);
    expect(pl.heist.alarm).toBe(true);
  });

  it('ne se voit pas dans la cachette, même après plusieurs rondes', () => {
    const pl = closed();
    run(90 * SEC);
    expect(pl.heist.alarm).toBe(false);
  });

  it('rattrapent et arrêtent un voleur qui reste là après l’alarme', () => {
    const pl = closed(),
      g = guards()[0];
    g.hp -= 10;
    go(pl, { x: g.x + 30, y: g.y });
    run(3 * SEC);
    expect(pl.over?.type).toBe('busted');
    expect([pl.heist, S.thief]).toEqual([null, null]);
  });
});

describe('les échecs', { timeout: 60_000 }, () => {
  const reopened = (pl) => {
    expect(S.thief).toBe(null);
    expect(guards()).toHaveLength(0);
    expect(pl.louvreT).toBeGreaterThan(0);
  };
  const lost = (pl) => {
    expect([pl.heist, pl.job, pl.mission]).toEqual([null, null, null]);
    expect(pl.story.done.r1).toBeFalsy();
    reopened(pl);
  };
  const loaded = () => {
    const pl = closed();
    sendGuardsHome();
    go(pl, H.BOX);
    act(pl);
    takePainting(pl);
    return pl;
  };

  it('mort, arrestation ou déconnexion : tableau perdu et musée rouvert', async () => {
    const { wasted, busted } = await import('../src/game/update.js');
    for (const fail of [wasted, busted]) {
      const pl = loaded();
      fail(pl);
      run(1);
      lost(pl);
      world.removePlayer(pl);
    }
    const pl = loaded();
    world.removePlayer(pl);
    run(1);
    reopened(pl);
  });

  it('temps écoulé : le receleur s’en va avec sa paie', () => {
    const pl = loaded();
    outBy(pl, LV.SERVICE_DOOR);
    const money = pl.money;
    pl.job.t = 1;
    run(1);
    lost(pl);
    expect(pl.money).toBe(money);
  });

  it('ressorti les mains vides sans alarme, il peut revenir', () => {
    const pl = closed();
    outBy(pl, LV.SERVICE_DOOR);
    expect([pl.heist.step, S.thief, pl.louvreT]).toEqual([H.HIDE, null, 0]);
  });
});

describe('à plusieurs', { timeout: 60_000 }, () => {
  it('un seul voleur dans le musée fermé, et la porte reste close aux autres', () => {
    const a = closed(),
      b = thief('Lupin');
    expect([b.heist, b.mission]).toEqual([null, null]); // une seule partie de Rocco à la fois
    heist.startHeist(b); // et même avec un casse en main, le musée fermé ne prend qu'un voleur
    go(b, H.HIDEOUT);
    expect(act(b)).toBe(true); // refusé : pas de fondu
    expect([b.heist.step, S.thief]).toEqual([H.HIDE, a]);
    go(b, LOUVRE.entry);
    expect(venues.crossPortal(b)).toBe(null);
    world.removePlayer(a);
    run(1);
    expect(venues.crossPortal(b)).toEqual(LV.ARRIVAL);
    go(b, H.HIDEOUT);
    expect(act(b)).toEqual({ fade: true });
    expect(S.thief).toBe(b);
  });

  it('le serveur refuse le geste hors de l’endroit, et envoie au voleur l’état du casse', async () => {
    const { personalOf, readPersonal } = await import('../src/net/personal.js');
    const pl = closed();
    go(pl, at(700, 0));
    act(pl);
    run(1);
    expect(pl.heist.take).toBe(0);
    const me = readPersonal(JSON.parse(JSON.stringify(personalOf(pl))));
    expect(me.heist).toMatchObject({ step: H.NIGHT, art: false, alarm: false });
  });

  it('le receleur attend sur un quai bas, au bord de l’eau', () => {
    expect(H.FENCE.y).toBeGreaterThan(RIVER.y1 - 96);
    expect(H.FENCE.y).toBeLessThan(RIVER.y1);
  });
});
