import { describe, expect, it } from 'vitest';
import {
  BODY,
  STEERING,
  carPhysics,
  damageEffect,
  smoothInput,
  updBody,
  updEngine,
} from '../src/entities/carPhysics.js';
import { RC } from '../src/world/layout.js';

const makeTestCar = (m = {}) => ({
  x: RC(1),
  y: RC(2),
  a: 0,
  vx: 0,
  vy: 0,
  m: { acc: 0.12, max: 6, turn: 0.05, grip: 0.2, ...m },
});
const run = (c, n, thr, steer = 0, hb = false) => {
  for (let i = 0; i < n; i++) carPhysics(c, thr, steer, hb, 1);
};

describe('carPhysics', () => {
  it("accélère jusqu'à la vitesse max sans la dépasser", () => {
    const c = makeTestCar();
    run(c, 600, 1);
    expect(c.fwd).toBeLessThanOrEqual(c.m.max);
    expect(c.fwd).toBeGreaterThan(c.m.max * 0.95);
    expect(c.x).toBeGreaterThan(RC(1));
  });

  it('pousse fort au démarrage et s’essouffle près de la vitesse max', () => {
    const c = makeTestCar();
    run(c, 1, 1);
    const start = c.fwd;
    run(c, 300, 1);
    const before = c.fwd;
    run(c, 1, 1);
    expect(start).toBeGreaterThan(0);
    expect(c.fwd - before).toBeLessThan(start / 2);
  });

  it('la marche arrière est limitée à 38 % de la vitesse max', () => {
    const c = makeTestCar();
    run(c, 600, -1);
    expect(c.fwd).toBeGreaterThanOrEqual(-c.m.max * 0.38);
    expect(c.fwd).toBeLessThan(0);
  });

  it('freiner en roulant allume les feux stop', () => {
    const c = makeTestCar();
    run(c, 60, 1);
    carPhysics(c, -1, 0, false, 1);
    expect(c.brake).toBe(true);
  });

  it("on ne tourne pas à l'arrêt", () => {
    const c = makeTestCar();
    carPhysics(c, 0, 1, false, 1);
    expect(c.a).toBe(0);
  });

  it('on braque moins à pleine vitesse qu’en ville', () => {
    const turnAt = (v) => {
      const c = makeTestCar();
      c.vx = v;
      carPhysics(c, 0, 1, false, 1);
      return c.a;
    };
    const city = turnAt(2.5),
      top = turnAt(6);
    expect(top).toBeLessThan(city * 0.7);
    expect(top).toBeGreaterThan(city * 0.4);
  });

  it('un petit glissement est effacé par le grip', () => {
    const c = makeTestCar();
    c.vx = 0.01;
    c.vy = 0.8;
    carPhysics(c, 0, 0, false, 1);
    expect(Math.abs(c.lat)).toBeCloseTo(0.8 * (1 - c.m.grip), 1);
  });

  it('au-delà de la limite, les pneus décrochent et la voiture glisse', () => {
    const c = makeTestCar();
    c.vy = 4; // dérapage pur
    carPhysics(c, 0, 0, false, 1);
    expect(Math.abs(c.lat)).toBeGreaterThan(4 * (1 - c.m.grip));
    expect(Math.abs(c.lat)).toBeLessThan(4);
  });

  it('le frein à main réduit le grip (dérapage)', () => {
    const a = makeTestCar(),
      b = makeTestCar();
    a.vy = b.vy = 4;
    carPhysics(a, 0, 0, false, 1);
    carPhysics(b, 0, 0, true, 1);
    expect(Math.abs(b.lat)).toBeGreaterThan(Math.abs(a.lat));
    expect(b.brake).toBe(true);
  });

  it('sans commande, une voiture qui glisse se remet droite sans tête-à-queue', () => {
    const c = makeTestCar();
    c.a = 0.6; // nez tourné de 35 degrés par rapport à la trajectoire
    c.vx = 5;
    run(c, 90, 0);
    expect(Math.abs(c.lat)).toBeLessThan(0.1);
    expect(Math.abs(c.a)).toBeLessThan(0.6); // le nez est revenu vers la trajectoire
    expect(c.fwd).toBeGreaterThan(0);
  });

  it('un virage serré à pleine vitesse fait glisser un peu, sans perdre le contrôle', () => {
    const c = makeTestCar({ max: 8.6, acc: 0.17, turn: 0.052 });
    run(c, 300, 1);
    run(c, 60, 1, 1);
    expect(Math.abs(c.lat)).toBeGreaterThan(0.3);
    expect(Math.abs(c.lat)).toBeLessThan(c.fwd);
  });

  it('au pas et sans commande, la voiture finit par s’arrêter', () => {
    const c = makeTestCar();
    c.vx = 0.2;
    run(c, 60, 0);
    expect(Math.abs(c.fwd)).toBeLessThan(0.01);
  });
});

describe('commandes progressives', () => {
  it('la direction monte en quelques images au lieu de sauter', () => {
    const c = {};
    const [, s1] = smoothInput(c, 0, 1, 1);
    expect(s1).toBeLessThan(0.2);
    for (let i = 0; i < 15; i++) smoothInput(c, 0, 1, 1);
    expect(c.inSteer).toBe(1);
  });

  it('le volant revient au centre plus vite qu’il ne braque', () => {
    const c = { inSteer: 1 };
    let n = 0;
    while (c.inSteer > 0 && n < 50) {
      smoothInput(c, 0, 0, 1);
      n++;
    }
    expect(n).toBeLessThan(10);
  });

  it('le contre-braquage repart immédiatement du centre', () => {
    const c = { inSteer: 1 };
    const [, s] = smoothInput(c, 0, -1, 1);
    expect(s).toBeLessThanOrEqual(0);
  });

  it('le frein répond tout de suite, l’accélérateur progressivement', () => {
    const c = {};
    expect(smoothInput(c, 1, 0, 1)[0]).toBeLessThan(0.2);
    expect(smoothInput(c, -1, 0, 1)[0]).toBe(-1);
  });
});

describe('régime moteur', () => {
  it('ralenti à l’arrêt, rapports qui montent avec la vitesse', () => {
    const c = makeTestCar();
    for (let i = 0; i < 30; i++) updEngine(c, 1);
    expect(c.rpm).toBeLessThan(0.05);
    expect(c.gear).toBe(1);
    const gears = new Set();
    for (let i = 0; i < 600; i++) {
      carPhysics(c, 1, 0, false, 1);
      updEngine(c, 1);
      gears.add(c.gear);
    }
    expect(gears.size).toBeGreaterThanOrEqual(4);
    // dernier rapport long : à vitesse max, le moteur reste à mi-régime au lieu de hurler
    expect(c.rpm).toBeGreaterThan(0.4);
    expect(c.rpm).toBeLessThan(0.8);
  });

  it('le régime chute au passage du rapport supérieur', () => {
    const c = makeTestCar();
    let prev = { gear: 1, rpm: 0 },
      drops = 0;
    for (let i = 0; i < 600; i++) {
      carPhysics(c, 1, 0, false, 1);
      updEngine(c, 1);
      if (c.gear > prev.gear) {
        for (let k = 0; k < 10; k++) {
          carPhysics(c, 1, 0, false, 1);
          updEngine(c, 1);
        }
        if (c.rpm < prev.rpm) drops++;
      }
      prev = { gear: c.gear, rpm: c.rpm };
    }
    expect(drops).toBeGreaterThanOrEqual(2);
  });
});

describe('mouvements de caisse', () => {
  const drive = (thr, steer, n) => {
    const c = makeTestCar({ max: 8.6, acc: 0.17, turn: 0.052 });
    c.player = true;
    run(c, 200, 1);
    let maxRoll = 0,
      minPitch = 0;
    for (let i = 0; i < n; i++) {
      const [t, s] = smoothInput(c, thr, steer, 1);
      carPhysics(c, t, s, false, 1);
      updBody(c, 1);
      maxRoll = Math.max(maxRoll, Math.abs(c.roll));
      minPitch = Math.min(minPitch, c.pitch);
    }
    return { c, maxRoll, minPitch };
  };

  it('en virage, la caisse penche vers l’extérieur, sans exagération', () => {
    const { c, maxRoll } = drive(1, 1, 60); // virage du côté où le cap augmente
    expect(c.roll).toBeLessThan(0); // la caisse penche à l'opposé du centre du virage
    expect(maxRoll).toBeLessThanOrEqual(BODY.maxRoll * 1.3);
    expect(maxRoll).toBeGreaterThan(0.02);
  });

  it('au freinage, le nez plonge', () => {
    const { minPitch } = drive(-1, 0, 20);
    expect(minPitch).toBeLessThan(-0.01);
  });

  it('en roue libre en ligne droite, la caisse se remet presque à plat', () => {
    const { c } = drive(0, 0, 120);
    expect(Math.abs(c.roll)).toBeLessThan(0.002);
    expect(Math.abs(c.pitch)).toBeLessThan(0.015); // léger plongeon dû au frein moteur
  });

  it('les roues avant braquent et les roues tournent', () => {
    const { c } = drive(1, 1, 20);
    expect(c.wheelSteer).toBeGreaterThan(0.3);
    expect(c.wheelSpin).not.toBe(0);
  });
});

describe('réglage de la direction', () => {
  const framesToFull = (k) => {
    const c = {};
    let n = 0;
    while ((c.inSteer || 0) < 1 && n < 100) {
      smoothInput(c, 0, 1, 1, k);
      n++;
    }
    return n;
  };

  it('douce braque plus lentement, vive plus vite, normale ne change rien', () => {
    expect(framesToFull(STEERING.normal)).toBe(framesToFull(1));
    expect(framesToFull(STEERING.soft)).toBeGreaterThan(framesToFull(STEERING.normal) * 1.4);
    expect(framesToFull(STEERING.sharp)).toBeLessThan(framesToFull(STEERING.normal) * 0.75);
  });
});

describe('comportements propres aux véhicules', () => {
  const corner = (m) => {
    const c = makeTestCar({ max: 8, acc: 0.17, turn: 0.06, ...m });
    c.player = true;
    run(c, 200, 1);
    let maxRoll = 0;
    for (let i = 0; i < 60; i++) {
      const [t, s] = smoothInput(c, 1, 1, 1);
      carPhysics(c, t, s, false, 1);
      updBody(c, 1);
      if (Math.abs(c.roll) > Math.abs(maxRoll)) maxRoll = c.roll;
    }
    return maxRoll;
  };

  it('le scooter se couche vers l’intérieur du virage, nettement plus qu’une voiture ne penche', () => {
    const lean = corner({ scooter: true });
    expect(lean).toBeGreaterThan(0.15); // vers l'intérieur : signe opposé au roulis d'une voiture
    expect(lean).toBeLessThanOrEqual(BODY.maxLean * 1.2);
    expect(corner({})).toBeLessThan(0);
  });

  it('la 2CV prend beaucoup plus de roulis qu’une voiture normale', () => {
    expect(Math.abs(corner({ roll: 2.2 }))).toBeGreaterThan(Math.abs(corner({})) * 1.6);
  });
});

describe('dégâts', () => {
  const topSpeed = (hp) => {
    const c = makeTestCar();
    c.hp = hp;
    run(c, 1500, 1);
    return c.fwd;
  };

  it('une voiture neuve ou peu abîmée garde toute sa vitesse', () => {
    expect(topSpeed(100)).toBeCloseTo(topSpeed(70), 5);
  });

  it('une voiture très abîmée perd de la vitesse, sans être bloquée', () => {
    const v = topSpeed(10);
    expect(v).toBeLessThan(topSpeed(100) * 0.85);
    expect(v).toBeGreaterThan(topSpeed(100) * 0.6);
  });

  it('sous 50 %, la voiture tire d’un côté ; une réparation corrige', () => {
    const c = makeTestCar();
    c.hp = 20;
    run(c, 200, 1);
    expect(Math.abs(c.a)).toBeGreaterThan(0.05);
    c.hp = 100;
    damageEffect(c);
    expect(c.pull).toBe(0);
  });

  it('même abîmée, elle reste conduisible : un léger contre-braquage la garde droite', () => {
    const c = makeTestCar();
    c.hp = 5;
    damageEffect(c); // tire le côté où la voiture part
    run(c, 200, 1, -0.2 * c.pull);
    expect(Math.abs(c.a)).toBeLessThan(0.15);
  });
});

describe('glisse', () => {
  it('lancée, la voiture fait un demi-tour au frein à main', () => {
    const c = makeTestCar({ l: 40 });
    run(c, 120, 1);
    run(c, 60, 0, 1, true); // une seconde
    expect(Math.abs(c.a)).toBeGreaterThan(Math.PI * 0.8);
    expect(Math.abs(c.a)).toBeLessThan(Math.PI * 1.4);
  });

  it('sans frein à main, la même manoeuvre ne fait pas de tête-à-queue', () => {
    const c = makeTestCar({ l: 40 });
    run(c, 120, 1);
    run(c, 60, 0, 1);
    expect(Math.abs(c.a)).toBeLessThan(Math.PI * 0.8);
  });
});

describe('burn et wheeling', () => {
  it('frein à main + accélérateur à l’arrêt : la voiture patine sur place puis part plus vite', () => {
    const c = makeTestCar({ l: 40 });
    run(c, 90, 1, 0, true);
    expect(c.burn).toBe(true);
    expect(Math.hypot(c.x - RC(1), c.y - RC(2))).toBeLessThan(1);
    run(c, 1, 1);
    const plain = makeTestCar({ l: 40 });
    run(plain, 1, 1);
    expect(c.fwd).toBeGreaterThan(plain.fwd + 0.5);
  });

  it('en burn, braquer fait tourner la voiture autour de son train avant', () => {
    const c = makeTestCar({ l: 40 });
    run(c, 60, 1, 1, true);
    expect(Math.abs(c.a)).toBeGreaterThan(1);
    expect(Math.hypot(c.x - RC(1), c.y - RC(2))).toBeLessThan(40);
  });

  it('une moto lancée lève la roue avant tant qu’on tient la touche, puis retombe', () => {
    const c = makeTestCar({ moto: 'sport', l: 30 });
    run(c, 60, 1);
    for (let i = 0; i < 60; i++) carPhysics(c, 1, 0, false, 1, true);
    expect(c.wheelie).toBeGreaterThan(0.6);
    run(c, 60, 1);
    expect(c.wheelie).toBe(0);
  });
});
