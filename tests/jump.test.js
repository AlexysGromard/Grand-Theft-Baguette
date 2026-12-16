import { beforeEach, describe, expect, it } from 'vitest';
import { S, makePlayer } from '../src/core/state.js';
import { carHeight } from '../src/entities/carLooks.js';
import { APEX, feetOf } from '../src/entities/jump.js';
import { updatePlayer, walk } from '../src/entities/player.js';
import { carPeds, makeCar, pushOutOfCars } from '../src/entities/vehicles.js';
import { moveFromClient } from '../server/world.js';
import { PROPS } from '../src/world/props.js';
import { PERIPH_LO, periphSolids } from '../src/world/periph.js';
import { STRIPS } from '../src/world/quais.js';
import { SEINE_ROW } from '../src/world/seine.js';
import { insideSolid, landBlocks } from '../src/world/city.js';

/** Joueur seul, à (x, y), dans une rue vidée de ses voitures et de ses passants. */
function at(x, y, low = false) {
  const pl = makePlayer(x, y);
  pl.low = low;
  S.players.length = 0;
  S.players.push(pl);
  S.running = true;
  S.cars.length = S.peds.length = 0;
  return pl;
}
/** Avance `n` images dans la direction (mx, my) ; jump : touche tenue pendant les premières images. */
function go(pl, n, mx, my, jump = 0, each = () => {}) {
  for (let i = 0; i < n; i++) {
    Object.assign(pl.cmd, { mx, my, jump: i < jump, run: true });
    walk(pl, 1);
    pushOutOfCars(pl, S.cars);
    each(pl, i);
  }
  return pl;
}

const N = STRIPS[0],
  S_ = STRIPS[1];
const QX = 4900; // un parapet sans rampe ni pont autour

describe('saut', () => {
  it("monte d'un peu plus d'un mètre, plus haut que la touche est tenue, et retombe au même endroit", () => {
    const apex = (hold) => {
      const pl = at(QX, N.y0 - 60);
      let top = 0;
      go(pl, 60, 0, 0, hold, () => (top = Math.max(top, pl.z)));
      expect(pl.z).toBe(0);
      expect(pl.air).toBe(false);
      return top;
    };
    expect(apex(60)).toBeGreaterThan(APEX - 3);
    expect(apex(60)).toBeLessThan(APEX + 1);
    expect(apex(2)).toBeLessThan(APEX * 0.6);
  });

  it('saute une fois par appui, même un peu avant de toucher le sol', () => {
    const pl = at(QX, N.y0 - 60);
    let n = 0,
      was = false;
    go(pl, 120, 0, 0, 120, () => {
      if (pl.air && !was) n++;
      was = pl.air;
    });
    expect(n).toBe(1);
  });

  it('passe le parapet, tombe sur le quai bas et se fait mal ; sans sauter, le parapet arrête', () => {
    const pl = at(QX, N.y0 - 30);
    go(pl, 60, 0, 1);
    expect(pl.low).toBeFalsy();
    expect(pl.y).toBeLessThan(N.y0);
    const hp = pl.hp;
    Object.assign(pl.cmd, { mx: 0, my: 1, run: true });
    for (let i = 0; i < 90; i++) {
      pl.cmd.jump = i < 20;
      if (pl.low) pl.cmd.my = 0;
      updatePlayer(pl, 1);
    }
    expect(pl.low).toBe(true);
    expect(pl.z).toBe(0);
    expect(feetOf(pl)).toBeLessThan(-50);
    expect(pl.hp).toBeLessThan(hp - 5);
    expect(pl.hp).toBeGreaterThan(hp - 40);
  });

  it('un saut ordinaire ne blesse pas', () => {
    const pl = at(QX, N.y0 - 60);
    for (let i = 0; i < 80; i++) {
      pl.cmd.jump = i < 20;
      updatePlayer(pl, 1);
    }
    expect(pl.hp).toBe(100);
  });

  it('passe par-dessus la glissière du périphérique, dans les deux sens', () => {
    // un tronçon droit du périph ouest, loin des portes et des rampes
    const w = periphSolids(PERIPH_LO, PERIPH_LO + 1, false).find((o) => o.wall),
      y = (w.y0 + w.y1) / 2;
    for (const side of [-1, 1]) {
      const from = side < 0 ? w.x0 - 20 : w.x1 + 20,
        walked = go(at(from, y), 40, -side, 0);
      expect(Math.sign(walked.x - (w.x0 + w.x1) / 2)).toBe(side);
      const jumped = go(at(from, y), 40, -side, 0, 20);
      expect(Math.sign(jumped.x - (w.x0 + w.x1) / 2)).toBe(-side);
    }
  });

  it("ne mène jamais dans l'eau ni à travers un immeuble", () => {
    const pl = at(QX, S_.y0 + 30, true);
    for (let k = 0; k < 4; k++) {
      go(pl, 60, 0, -1, 20);
      expect(pl.y).toBeGreaterThan(S_.y0);
      expect(pl.low).toBe(true);
    }
    const b = landBlocks.find((o) => o.type === 'haus' && o.j !== SEINE_ROW),
      e = at(b.x0 - 4, (b.y0 + b.y1) / 2);
    for (let k = 0; k < 4; k++) {
      go(e, 60, 1, 0, 20);
      expect(insideSolid(e.x, e.y)).toBe(false);
    }
  });

  it('une borne de métro, une fontaine ou un lampadaire ne se traversent pas en sautant', () => {
    for (const type of ['lamp', 'wallace', 'morris', 'metro']) {
      const p = PROPS.find((o) => o.type === type && o.solid),
        s = p.solid,
        y = (s.y0 + s.y1) / 2,
        pl = at(s.x0 - 30, y);
      go(pl, 45, 1, 0, 45, () => {
        const inside = pl.x > s.x0 && pl.x < s.x1 && pl.y > s.y0 && pl.y < s.y1;
        expect(inside).toBe(false);
      });
    }
  });
});

describe('saut et voitures', () => {
  const car = (x, y, a = 0) => {
    const c = makeCar('clio', x, y, a);
    c.parked = true;
    c.driver = false;
    S.cars.push(c);
    return c;
  };

  it('on monte sur une voiture garée et on en redescend', () => {
    const pl = at(QX, N.y0 - 60),
      c = car(QX + 60, N.y0 - 60);
    c.a = Math.PI / 2; // de travers
    go(pl, 20, 1, 0, 20);
    go(pl, 20, 0, 0);
    expect(pl.onCar).toBe(c);
    expect(pl.z).toBeGreaterThan(8);
    expect(pl.z).toBeCloseTo(carHeight(c, (pl.x - c.x) * Math.cos(c.a) + (pl.y - c.y) * Math.sin(c.a)), 3);
    go(pl, 40, -1, 0);
    expect(pl.onCar).toBe(null);
    expect(pl.z).toBe(0);
  });

  it('sans sauter, la voiture reste un obstacle', () => {
    const pl = at(QX, N.y0 - 60),
      c = car(QX + 60, N.y0 - 60, Math.PI / 2);
    go(pl, 60, 1, 0);
    expect(pl.x).toBeLessThan(c.x - c.m.w / 2);
    expect(pl.z).toBe(0);
  });

  it("une voiture basse qui passe sous un joueur en l'air ne le renverse pas", () => {
    const hit = (z) => {
      const pl = at(QX, N.y0 - 60),
        c = car(QX - 5, N.y0 - 60);
      c.parked = false;
      c.driver = true;
      c.vx = c.fwd = 6;
      pl.z = z;
      pl.air = z > 0;
      carPeds(c, 1);
      return pl.hp < 100;
    };
    expect(hit(0)).toBe(true);
    expect(hit(30)).toBe(false);
  });
});

describe('saut en ligne', () => {
  let t = 0;
  const send = (pl, o) => {
    t += 66;
    pl.movedAt = performance.now() - 66;
    return moveFromClient(pl, {
      t,
      x: pl.x,
      y: pl.y,
      a: 0,
      car: '',
      vx: 0,
      vy: 0,
      moving: true,
      low: !!pl.low,
      z: 0,
      ...o,
    });
  };
  beforeEach(() => (t = 1000));

  it('le serveur suit un vrai saut, parapet compris', () => {
    const me = at(QX, N.y0 - 30),
      srv = makePlayer(QX, N.y0 - 30);
    srv.remote = true;
    S.players.push(srv);
    let refused = 0;
    go(me, 90, 0, 1, 20, (pl, i) => {
      if (i % 4 === 0 && send(srv, { x: me.x, y: me.y, z: me.z, low: !!me.low })) refused++;
    });
    expect(refused).toBe(0);
    expect(me.low).toBe(true);
    expect(srv.low).toBe(true);
    expect(feetOf(srv)).toBeCloseTo(feetOf(me), 0);
  });

  it('il ramène au sol un joueur qui vole ou qui plane', () => {
    const pl = at(QX, N.y0 - 60);
    expect(send(pl, { z: 60 })).toMatchObject({ x: QX, y: N.y0 - 60, z: 0 });
    expect(pl.z).toBe(0);
    let back = null;
    for (let i = 0; i < 60 && !back; i++) back = send(pl, { z: 20 });
    expect(back).toMatchObject({ z: 0 });
  });

  it('il refuse de passer un immeuble en annonçant une hauteur', () => {
    const b = landBlocks.find((o) => o.type === 'haus' && o.j !== SEINE_ROW),
      y = (b.y0 + b.y1) / 2;
    let x = b.x0;
    while (!insideSolid(x, y)) x++; // la façade, derrière le trottoir
    const pl = at(x - 10, y);
    expect(send(pl, { x: x + 10, z: 25 })).toMatchObject({ x: x - 10, z: 0 });
  });
});
