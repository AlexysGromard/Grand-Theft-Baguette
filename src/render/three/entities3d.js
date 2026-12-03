// Modèles 3D dynamiques (voitures, piétons, effets) et synchro avec l'état du jeu.
import * as T from 'three';
import { M, S, player } from '../../core/state.js';
import { PI, hyp, shade } from '../../core/utils.js';
import { nearDoor } from '../../entities/player.js';
import { shopRings } from './city3d.js';
import { box, camLook, ctex, mat, scene } from './engine.js';

/* objets dynamiques */
const WHEEL = new T.CylinderGeometry(3.6, 3.6, 3, 12).rotateX(PI / 2),
  mTire = mat('#151515'),
  mGlass = mat('#1c2a38');
const mB = (c) => new T.MeshBasicMaterial({ color: c });
const mHead = mB(0xfff6c2),
  mTailOff = mB(0x7a1515),
  mTailOn = mB(0xff2a2a),
  mBlueOn = mB(0x4d8bff),
  mBlueOff = mB(0x1d2f66),
  mRedOn = mB(0xff3030),
  mRedOff = mB(0x5a1010);
const mNeon = new T.MeshBasicMaterial({
  color: 0x00ffd0,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
});
function buildCar(c, col) {
  const m = c.m,
    L = m.l,
    Wd = m.w,
    g = new T.Group(),
    van = !!m.crs,
    bh = van ? 17 : 8,
    base = 3;
  const add = (geo, mt, x, y, z, sh) => {
    const me = new T.Mesh(geo, mt);
    me.position.set(x, y, z);
    if (sh) me.castShadow = true;
    g.add(me);
    return me;
  };
  add(box(L, bh, Wd), mat(col), 0, base + bh / 2, 0, true);
  if (van) add(box(4, 8, Wd - 1.5), mGlass, L / 2 - 2.5, base + bh - 4.5, 0);
  else {
    const rl = L * 0.46,
      rx = -L * 0.06;
    add(box(rl + 6, 6.5, Wd - 2.4), mGlass, rx, base + bh + 3.2, 0, true);
    add(box(rl, 1.6, Wd - 3), mat(c.wreck ? '#1a1716' : shade(col, -0.12)), rx, base + bh + 7.2, 0);
    if (m.cv) add(box(rl * 0.7, 0.6, Wd - 5), mat('#3b3b3b'), rx, base + bh + 8.2, 0);
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) add(WHEEL, mTire, sx * (L / 2 - 7), 3.6, sz * (Wd / 2 - 0.5));
  if (!c.wreck) {
    for (const sz of [-1, 1]) add(box(1, 2.5, 4), mHead, L / 2 + 0.3, base + bh - 2.5, sz * (Wd / 2 - 3.5));
    g.userData.tail = [-1, 1].map((sz) =>
      add(box(1, 2.5, 4), mTailOff, -L / 2 - 0.3, base + bh - 2.5, sz * (Wd / 2 - 3.5)),
    );
    if (m.police && !m.crs) {
      add(box(L - 8, 2.2, Wd + 0.4), mat('#1d3f8f'), 0, base + 3, 0);
      add(box(L - 8, 0.8, Wd + 0.5), mat('#d62828'), 0, base + 4.6, 0);
    }
    if (m.crs || m.poste)
      add(box(L - 4, 1.6, Wd + 0.4), mat(m.poste ? '#1d3f8f' : '#ffffff'), 0, base + bh * 0.55, 0);
    if (m.police) {
      const rx = van ? L * 0.25 : -L * 0.06,
        ry = van ? base + bh + 1.2 : base + bh + 8.9;
      g.userData.bar = [
        add(box(3, 1.8, Wd * 0.36), mBlueOff, rx, ry, -Wd * 0.19),
        add(box(3, 1.8, Wd * 0.36), mRedOff, rx, ry, Wd * 0.19),
      ];
    }
    if (m.spoiler) {
      add(box(2, 1.2, Wd + 1), mat('#111'), -L / 2 + 1, base + bh + 5, 0);
      for (const sz of [-1, 1])
        add(box(1.5, 4, 1.5), mat('#111'), -L / 2 + 1.5, base + bh + 2, sz * (Wd / 2 - 3));
    }
    if (c.tuned) {
      const n = new T.Mesh(box(L + 6, 0.3, Wd + 6), mNeon);
      n.position.y = 0.5;
      g.add(n);
    }
  }
  return g;
}
const PG = {
  leg: box(3, 8, 3),
  torso: box(5, 9, 10),
  arm: box(2.6, 8, 2.6),
  head: new T.SphereGeometry(3.6, 10, 8),
  beret: new T.CylinderGeometry(4.3, 4.3, 1.6, 12),
  hair: new T.SphereGeometry(3.8, 10, 8),
  helmet: new T.SphereGeometry(4.6, 10, 8),
  shield: box(1, 15, 11),
  bag: new T.CylinderGeometry(1.1, 1.1, 18, 6),
  gun: box(7, 2, 2),
  shot: box(14, 2.2, 2.2),
  cap: new T.CylinderGeometry(4, 3.8, 2.2, 12),
  stick: new T.CylinderGeometry(0.6, 0.6, 16, 5),
};
const mStripe = new T.MeshLambertMaterial({
  map: ctex(
    16,
    16,
    (g) => {
      g.fillStyle = '#f5f5f5';
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#1d3f8f';
      for (let y = 0; y < 16; y += 5) g.fillRect(0, y, 16, 2);
    },
    true,
  ),
});
const mShield = new T.MeshLambertMaterial({ color: 0xaac4dc, transparent: true, opacity: 0.55 });
const SIGNM = {};
const signMat = (s) =>
  SIGNM[s] ||
  (SIGNM[s] = new T.SpriteMaterial({
    map: ctex(s.length * 15 + 24, 44, (g, w, h) => {
      g.fillStyle = '#fdfdf6';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#999';
      g.lineWidth = 3;
      g.strokeRect(1, 1, w - 2, h - 2);
      g.fillStyle = '#c0392b';
      g.font = 'bold 24px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(s, w / 2, h / 2 + 1);
    }),
  }));
function buildPed(p, weapon) {
  const g = new T.Group(),
    pants = mat(p.pants || '#2c3440'),
    skin = mat(p.skin),
    shirt = p.stripes ? mStripe : mat(p.shirt),
    legs = [];
  for (const s of [-1, 1]) {
    const lg = new T.Group();
    lg.position.set(0, 8, s * 2.4);
    const m = new T.Mesh(PG.leg, pants);
    m.position.y = -4;
    lg.add(m);
    g.add(lg);
    legs.push(lg);
  }
  const add = (geo, m, x, y, z) => {
    const me = new T.Mesh(geo, m);
    me.position.set(x, y, z);
    g.add(me);
    return me;
  };
  add(PG.torso, shirt, 0, 12.5, 0).castShadow = true;
  const arms = [add(PG.arm, shirt, 0, 12.5, -6.3), add(PG.arm, shirt, 0, 12.5, 6.3)];
  add(PG.head, skin, 0, 20.5, 0);
  if (p.type === 'crs') {
    add(PG.helmet, mat('#1b2740'), 0, 21.3, 0);
    add(PG.shield, mShield, 6, 12, 0);
  } else if (p.type === 'cop') {
    add(PG.cap, mat('#1a2547'), 0, 23.6, 0);
    add(box(3, 0.8, 6), mat('#111'), 3.6, 22.8, 0);
  } else if (p.hat === 'beret') {
    add(PG.beret, mat('#151515'), -0.4, 23.6, 0).rotation.z = 0.15;
  } else add(PG.hair, mat(p.hair || '#2b1d12'), -0.8, 21.4, 0).scale.set(1, 0.8, 1);
  if (p.baguette || weapon === 'baguette') add(PG.bag, mat('#d39b4a'), 4, 11, 6.6).rotation.z = PI / 2;
  if (weapon === 'pistol') add(PG.gun, mat('#222'), 5, 12, 6.6);
  if (weapon === 'shotgun') add(PG.shot, mat('#2a2a2a'), 5, 12, 6.6);
  if (p.sign) {
    add(PG.stick, mat('#6b4a2a'), 1, 27, 0);
    const sp = new T.Sprite(signMat(p.sign));
    sp.scale.set(p.sign.length * 3.4 + 8, 10, 1);
    sp.position.y = 38;
    g.add(sp);
    g.userData.sign = sp;
  }
  g.userData.legs = legs;
  g.userData.arms = arms;
  return g;
}
const EMO = {};
const emoMat = (e) =>
  EMO[e] ||
  (EMO[e] = new T.SpriteMaterial({
    map: ctex(64, 64, (g) => {
      g.font = '48px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(e, 32, 36);
    }),
  }));
function mkPts(size, color, add, op) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(800 * 3), 3));
  const pts = new T.Points(
    geo,
    new T.PointsMaterial({
      size,
      color,
      transparent: true,
      opacity: op,
      depthWrite: false,
      blending: add ? T.AdditiveBlending : T.NormalBlending,
    }),
  );
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}
const PT = {
  fire: mkPts(10, 0xff8a2a, true, 0.9),
  smoke: mkPts(17, 0x555555, false, 0.35),
  spark: mkPts(3, 0xffe066, true, 1),
  gas: mkPts(18, 0xe3f0da, false, 0.3),
  bullet: mkPts(4, 0xfff2a0, true, 1),
};
function fillPts(pts, list, fn) {
  const a = pts.geometry.attributes.position.array;
  let n = 0;
  for (const o of list) {
    if (n >= 800) break;
    fn(o, a, n * 3);
    n++;
  }
  pts.geometry.setDrawRange(0, n);
  pts.geometry.attributes.position.needsUpdate = true;
}
const skidGeo = new T.BufferGeometry();
skidGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(1500 * 3), 3));
const skidLines = new T.LineSegments(
  skidGeo,
  new T.LineBasicMaterial({ color: 0x151515, transparent: true, opacity: 0.5 }),
);
skidLines.frustumCulled = false;
scene.add(skidLines);
const GASGEO = new T.SphereGeometry(1, 14, 10),
  gasPool = [],
  nadePool = [];
const jobBeam = new T.Mesh(
  new T.CylinderGeometry(14, 14, 170, 18, 1, true),
  new T.MeshBasicMaterial({
    color: 0x2ee86b,
    transparent: true,
    opacity: 0.35,
    side: T.DoubleSide,
    depthWrite: false,
  }),
);
jobBeam.visible = false;
scene.add(jobBeam);
const banner = new T.Mesh(
  new T.PlaneGeometry(1, 13),
  new T.MeshLambertMaterial({
    side: T.DoubleSide,
    map: ctex(512, 64, (g, w, h) => {
      g.fillStyle = '#fffdf2';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#c0392b';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#c0392b';
      g.font = 'bold 40px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('LA RUE EST À NOUS !', w / 2, h / 2 + 2);
    }),
  }),
);
banner.visible = false;
scene.add(banner);
const PLOOK = {
  type: 'player',
  skin: '#f1c9a5',
  shirt: '#f5f5f5',
  stripes: true,
  hat: 'beret',
  pants: '#1f2a44',
};
const dyn = new Set();
let FR = 0;
function syncObj(o, key, build) {
  let g = o.__g;
  if (!g || g.userData.key !== key || !dyn.has(g)) {
    if (g) {
      scene.remove(g);
      dyn.delete(g);
    }
    g = build();
    g.userData.key = key;
    o.__g = g;
    scene.add(g);
    dyn.add(g);
  }
  g.userData.fr = FR;
  return g;
}
function posePed(g, p, t, moving, down) {
  g.position.set(p.x, down ? 2.6 : 0, p.y);
  g.rotation.set(0, -p.a, down ? -PI / 2 : 0);
  const sw = moving && !down ? Math.sin(t * 0.35) * 0.6 : 0;
  g.userData.legs[0].rotation.z = sw;
  g.userData.legs[1].rotation.z = -sw;
}

function sync3D() {
  FR++;
  const blink = Math.floor(S.time / 8) % 2;
  for (const c of S.cars) {
    const col = c.wreck ? '#2b2623' : c.color,
      g = syncObj(c, col + (c.tuned ? 't' : ''), () => buildCar(c, col));
    g.visible = Math.abs(c.x - camLook.x) < 1400 && Math.abs(c.y - camLook.z) < 1400;
    if (!g.visible) continue;
    g.position.set(c.x, 0, c.y);
    g.rotation.y = -c.a;
    if (g.userData.tail) {
      const tm = c.brake ? mTailOn : mTailOff;
      g.userData.tail[0].material = tm;
      g.userData.tail[1].material = tm;
    }
    if (g.userData.bar) {
      const on = c.siren;
      g.userData.bar[0].material = on && blink ? mBlueOn : mBlueOff;
      g.userData.bar[1].material = on && !blink ? mRedOn : mRedOff;
    }
  }
  for (const p of S.peds) {
    const g = syncObj(p, 'p', () => buildPed(p));
    g.visible = Math.abs(p.x - camLook.x) < 1100 && Math.abs(p.y - camLook.z) < 1100;
    if (!g.visible) continue;
    posePed(g, p, p.t, p.moving, p.state === 'dead' || p.state === 'knock');
    if (g.userData.sign) g.userData.sign.visible = p.state === 'march';
  }
  if (!player.car) {
    const dead = S.over && S.over.type === 'dead',
      g = syncObj(player, player.weapon, () => buildPed(PLOOK, player.weapon));
    posePed(g, player, player.walk, player.moving, dead);
    g.userData.arms[1].rotation.z = player.swing > 0 ? -1.3 : 0;
  }
  for (const k of S.pickups) {
    const e = k.kind === 'cash' ? (k.v >= 100 ? '💰' : '💶') : k.kind === 'merguez' ? '🌭' : '📦';
    const g = syncObj(k, e, () => {
      const s = new T.Sprite(emoMat(e));
      s.scale.set(15, 15, 1);
      return s;
    });
    g.position.set(k.x, 9 + Math.sin(k.t * 0.1) * 2.5, k.y);
  }
  for (const g of dyn)
    if (g.userData.fr !== FR) {
      scene.remove(g);
      dyn.delete(g);
    }
  const bk = { fire: [], smoke: [], spark: [], gas: [] };
  for (const p of S.parts) {
    const b = bk[p.type === 'muzzle' ? 'fire' : p.type];
    if (b) b.push(p);
  }
  fillPts(PT.fire, bk.fire, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = p.type === 'muzzle' ? 12 : 6 + (p.max - p.life) * 0.5;
    a[i + 2] = p.y;
  });
  fillPts(PT.smoke, bk.smoke, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = 10 + (p.max - p.life) * 0.8;
    a[i + 2] = p.y;
  });
  fillPts(PT.spark, bk.spark, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = 7;
    a[i + 2] = p.y;
  });
  fillPts(PT.gas, bk.gas, (p, a, i) => {
    a[i] = p.x;
    a[i + 1] = 14;
    a[i + 2] = p.y;
  });
  fillPts(PT.bullet, S.bullets, (b, a, i) => {
    a[i] = b.x;
    a[i + 1] = 12;
    a[i + 2] = b.y;
  });
  {
    const a = skidGeo.attributes.position.array,
      n = Math.min(S.skids.length, 750);
    for (let i = 0; i < n; i++) {
      const s = S.skids[S.skids.length - n + i],
        j = i * 6;
      a[j] = s[0];
      a[j + 1] = 0.5;
      a[j + 2] = s[1];
      a[j + 3] = s[2];
      a[j + 4] = 0.5;
      a[j + 5] = s[3];
    }
    skidGeo.setDrawRange(0, n * 2);
    skidGeo.attributes.position.needsUpdate = true;
  }
  S.gas.forEach((g, i) => {
    const m =
      gasPool[i] ||
      (gasPool[i] = (() => {
        const x = new T.Mesh(
          GASGEO,
          new T.MeshBasicMaterial({ color: 0xe3f0da, transparent: true, depthWrite: false }),
        );
        scene.add(x);
        return x;
      })());
    m.visible = true;
    m.position.set(g.x, 6, g.y);
    m.scale.set(g.r, g.r * 0.5, g.r);
    m.material.opacity = Math.min(1, g.life / 120) * 0.4;
  });
  for (let i = S.gas.length; i < gasPool.length; i++) gasPool[i].visible = false;
  S.nades.forEach((n, i) => {
    const m =
      nadePool[i] ||
      (nadePool[i] = (() => {
        const x = new T.Mesh(new T.SphereGeometry(2.5, 8, 6), mat('#556'));
        scene.add(x);
        return x;
      })());
    const t = n.t / n.dur;
    m.visible = true;
    m.position.set(n.x0 + (n.x1 - n.x0) * t, 8 + Math.sin(t * PI) * 60, n.y0 + (n.y1 - n.y0) * t);
    if (Math.random() < 0.5)
      S.parts.push({
        x: m.position.x,
        y: m.position.z,
        vx: 0,
        vy: 0,
        life: 20,
        max: 20,
        size: 4,
        type: 'gas',
      });
  });
  for (let i = S.nades.length; i < nadePool.length; i++) nadePool[i].visible = false;
  const nd = nearDoor(),
    pu = 1 + 0.15 * Math.sin(S.time * 0.12);
  for (const [s, r] of shopRings) {
    r.scale.set(pu, pu, pu);
    r.material.opacity = s === nd ? 1 : 0.6;
  }
  if (S.job) {
    jobBeam.visible = true;
    jobBeam.position.set(S.job.x, 85, S.job.y);
    jobBeam.rotation.y += 0.02;
  } else jobBeam.visible = false;
  const ms = S.peds.filter((p) => p.type === 'manif' && p.state === 'march'),
    f0 = ms.find((p) => p.slot === 0),
    f4 = ms.find((p) => p.slot === 4);
  if (f0 && f4) {
    const dx = f4.x - f0.x,
      dz = f4.y - f0.y;
    banner.visible = true;
    banner.position.set((f0.x + f4.x) / 2 + (M.dir > 0 ? 7 : -7), 24, (f0.y + f4.y) / 2);
    banner.rotation.set(0, -Math.atan2(dz, dx), 0);
    banner.scale.x = hyp(dx, dz) + 10;
  } else banner.visible = false;
}

export { sync3D };
