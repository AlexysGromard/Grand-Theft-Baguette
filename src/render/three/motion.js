// Ce que fait le corps d'un personnage (pur : ni DOM ni three.js) : à partir de ses déplacements et de son état,
// choisit et mélange les animations, pose les pieds au sol et amène les mains où il faut (hands.js).
import { PI, angDiff, clamp } from '../../core/utils.js';
import { axis, blend, gaitAt, makePose, place, qmul, reach, turn, twist, wrist } from './rig.js';

const { abs, cos, hypot, max, min, sin } = Math;
const SEAT_Y = 8, // hauteur du bassin assis : fesses à 6,6, l'assise des chaises
  SEAT_X = 4,
  TELEPORT = 40, // au-delà en une image, ce n'est pas un pas
  FALL_SPEED = 0.95, // images d'animation (30 par seconde) par image du jeu
  RISE_SPEED = 1.3,
  HURRY = 3, // il se relève d'autant plus vite que la simulation le fait déjà marcher
  SOLE = 0.16, // un pied plus bas que cela porte le corps
  LAND = 32, // images pour se redresser après un saut
  TILT = 0.4, // bascule du corps quand il passe de l'arrêt au sprint, en radians
  HIP_Y = 12,
  IDLES = ['arms', 'talk'];

const ease = (k) => k * k * (3 - 2 * k);
const smoother = (v, to, k) => v + (to - v) * min(1, k);
/** Nombre entre 0 et 1 tiré de la graine d'un personnage (0 à 1). */
const draw = (seed, i) => (seed * 9301 + i * 0.618) % 1;

const LEGS = /pelvis|thigh|calf|foot|ball/,
  masks = new WeakMap();
/** Parts de chaque os : tout le haut du corps, ou les doigts seuls. */
function masksOf(rig) {
  let m = masks.get(rig);
  if (!m) {
    const at = (test) => Float32Array.from(rig.bones, (b) => +test(b));
    m = {
      upper: at((b) => !LEGS.test(b)),
      legs: at((b) => LEGS.test(b)),
      r: at((b) => /(arm|hand|clavicle)_r/.test(b)),
      l: at((b) => /(arm|hand|clavicle)_l/.test(b)),
      fingers: at((b) => /finger|thumb/.test(b)),
    };
    masks.set(rig, m);
  }
  return m;
}

/** Longueur des jambes par rapport au corps masculin, pour lequel les cycles de marche sont mesurés. */
const legOf = (rig, sex) =>
  rig.joint[sex][rig.index.thigh_r * 3 + 1] / rig.joint.m[rig.index.thigh_r * 3 + 1];
/** Mémoire d'un personnage d'une image à l'autre. seed : 0 à 1, sa démarche et ses habitudes. */
const makeBody = (rig, sex, seed) => ({
  sex,
  seed,
  leg: legOf(rig, sex),
  pose: makePose(rig.bones.length),
  x: undefined,
  speed: 0,
  walk: 0, // part de la marche
  phase: draw(seed, 1),
  heading: 0, // direction des hanches par rapport au regard
  back: false,
  feet: 0, // cap des pieds quand il ne marche pas
  turning: false,
  sit: 0,
  crouch: 0,
  air: 0,
  airT: 0, // images passées en l'air
  jumped: false, // il a sauté, il n'est pas tombé d'un rebord
  y0: 0, // altitude des pieds à l'image précédente
  vy: 0,
  landT: Infinity, // images depuis qu'il a touché le sol
  impact: 0, // force de cette réception, 0 à 1
  // vitesse suivie de près et de loin : leur écart penche le corps au départ, à l'arrêt et en virage
  vel: [0, 0],
  lag: [0, 0],
  hit: 0, // sursaut en cours à l'image précédente
  jolt: { x: 0, z: 0, vx: 0, vz: 0 }, // buste rejeté par un coup : ressort
  fall: 0, // 0 debout, 1 par terre
  fallT: 0,
  riseT: Infinity,
  clock: draw(seed, 2) * 500,
  soles: [0, 1].map(() => ({ down: false, x: 0, z: 0, dx: 0, dz: 0 })), // appuis au sol, à gauche puis à droite
});

/** Avance le pas : distance parcourue, vitesse, et sens de la marche par rapport au regard. */
function step(rig, b, o, act, dt) {
  const first = b.x === undefined,
    dx = first ? 0 : o.x - b.x,
    dy = first ? 0 : o.y - b.y,
    d = hypot(dx, dy),
    real = act.moving && d < TELEPORT * max(1, dt);
  if (first) b.feet = o.a;
  // plusieurs images par pas de simulation : la distance s'ajoute au pas suivant
  if (!dt && !first) return;
  b.x = o.x;
  b.y = o.y;
  if (!dt) return;
  b.clock += dt / 2;
  if (d >= TELEPORT * max(1, dt)) {
    // il réapparaît ailleurs, debout
    b.fall = b.fallT = 0;
    b.riseT = Infinity;
  }
  const speed = real ? (d / dt) * 60 : 0;
  for (let j = 0; j < 2; j++) {
    b.vel[j] += (real ? ((j ? dy : dx) / dt) * 60 - b.vel[j] : -b.vel[j]) * min(1, 0.3 * dt);
    b.lag[j] += (b.vel[j] - b.lag[j]) * min(1, 0.09 * dt);
  }
  b.speed = smoother(b.speed, speed, (speed > b.speed ? 0.3 : 0.2) * dt);
  const going = b.speed > 4 && real;
  b.walk = clamp(b.walk + (going ? 0.12 : -0.1) * dt, 0, 1);
  if (going && d > 0.02) {
    let h = angDiff(o.a, Math.atan2(dy, dx));
    // à reculons : les hanches restent face au regard et le pas s'inverse
    if (abs(h) > (b.back ? 1.75 : 2)) {
      b.back = true;
      h = angDiff(0, h + PI);
    } else b.back = false;
    b.heading = smoother(b.heading, clamp(h, -1.45, 1.45), 0.2 * dt);
    b.feet = o.a + b.heading;
  } else {
    // sur place, les pieds ne tournent que quand le buste est trop de travers
    const off = angDiff(b.feet, o.a);
    if (abs(off) > 0.75 || act.steady) b.turning = true;
    if (b.turning) {
      b.feet += clamp(off, -0.11 * dt, 0.11 * dt);
      if (abs(off) < 0.06) b.turning = false;
      else if (!act.steady) b.phase += 0.018 * dt;
    }
    b.heading = clamp(angDiff(o.a, b.feet), -1.3, 1.3);
  }
  if (real) {
    const size = act.size * b.leg;
    b.phase += ((b.back ? -1 : 1) * d) / (gaitAt(rig, b.speed / size).cycle * size);
  }
  b.phase -= Math.floor(b.phase);
}

/** Chute et relevé : l'animation avance jusqu'au sol, puis à l'envers du temps quand il se remet debout. */
function tumble(rig, b, { down, moving }, dt, first) {
  const end = rig.clips.death.n - 1;
  if (first && down) {
    b.fall = 1; // déjà au sol quand il entre dans la vue
    b.fallT = end;
  }
  if (down) {
    b.riseT = Infinity;
    b.fall = min(1, b.fall + 0.2 * dt);
    b.fallT = min(end, b.fallT + FALL_SPEED * dt);
  } else if (b.fall > 0) {
    if (b.riseT === Infinity) b.riseT = b.fallT > end * 0.4 ? 0 : 24; // à peine tombé : il se rattrape
    b.riseT += RISE_SPEED * (moving ? HURRY : 1) * dt;
    const left = rig.clips.rise.n - 1 - b.riseT;
    if (left < 10) b.fall = max(0, min(b.fall, left / 10));
    if (!b.fall) {
      b.fallT = 0;
      b.riseT = Infinity;
    }
  }
}

/** Saut : l'impulsion, le vol, puis une réception d'autant plus basse qu'il tombait vite. */
function leap(b, act, dt, first) {
  const y = act.y || 0;
  if (first) b.y0 = y;
  if (!dt) return;
  const vy = (y - b.y0) / dt;
  b.y0 = y;
  if (act.air) {
    if (!b.airT) {
      b.jumped = vy > 0;
      b.vy = 0;
    }
    b.airT += dt;
    b.vy = min(b.vy, vy); // chute la plus rapide : la dernière image est souvent raccourcie par le sol
    b.landT = Infinity;
  } else if (b.airT) {
    b.impact = b.airT < 3 ? 0 : clamp(-b.vy / 7, 0.12, 1);
    b.airT = 0;
    b.landT = 0;
  } else b.landT += dt;
}

/**
 * Coup encaissé : le buste part dans le sens du coup (push, dans le monde) et revient. Sans push, le sens est celui
 * du recul, sinon il est tiré au sort.
 */
function jolt(b, o, act, dt, dx, dy) {
  const s = b.jolt,
    hit = act.flinch || 0;
  // une petite remontée n'est que la gigue du réseau
  if (hit > b.hit + 0.15) {
    let [x, y] = act.push || [dx, dy];
    if (hypot(x, y) < 0.15) {
      const a = draw(b.seed, b.clock) * 2 * PI;
      x = cos(a);
      y = sin(a);
    }
    const l = 0.15 / hypot(x, y),
      c = cos(o.a),
      n = sin(o.a);
    s.vx += (x * c + y * n) * l;
    s.vz += (y * c - x * n) * l;
  }
  b.hit = hit;
  for (let t = dt; t > 0; t--) {
    const k = min(1, t);
    s.vx -= (s.x * 0.03 + s.vx * 0.17) * k;
    s.vz -= (s.z * 0.03 + s.vz * 0.17) * k;
    s.x += s.vx * k;
    s.z += s.vz * k;
  }
}
/** Bascule un os de a radians vers (x, z), dans le plan du sol. */
function tip(pose, bone, x, z, a) {
  const l = hypot(x, z);
  if (l * abs(a) > 1e-4) twist(pose, bone, z / l, 0, -x / l, l * a);
}

/** Le corps penche vers où il accélère, autour de ses pieds qui restent en place ; en l'air, il garde son élan. */
function leanOver(b, o, w) {
  const c = cos(o.a),
    n = sin(o.a),
    k = (TILT / 198) * w,
    vx = (b.vel[0] - b.lag[0]) * k,
    vy = (b.vel[1] - b.lag[1]) * k,
    tx = vx * c + vy * n,
    tz = vy * c - vx * n;
  tip(b.pose, 0, tx, tz, 1);
  b.pose.hip[0] += tx * HIP_Y * 0.35;
  b.pose.hip[2] += tz * HIP_Y * 0.35;
}

const ankles = new Float32Array(14); // cheville et rotation du pied, à gauche puis à droite
/**
 * Pose d'un personnage pour cette image, dans b.pose (Q, P). act : moving, down, sit, crouch, air, flinch, size,
 * steady (les pieds suivent tout de suite le regard), idle (animation au repos), y (altitude des pieds), push (sens
 * d'un coup encaissé, [x, y] du monde), hands (hands.js) avec lean, la bascule du buste en visée (0 à 1), dip, le
 * corps qui se baisse (0 à 1), punch, le coup de poing en cours, et up (montée du regard).
 */
function animate(rig, b, o, act, dt) {
  const { index: I } = rig,
    { pose, sex } = b,
    first = b.x === undefined,
    m = masksOf(rig),
    dx = first ? 0 : o.x - b.x,
    dy = first ? 0 : o.y - b.y;
  step(rig, b, o, act, dt);
  tumble(rig, b, act, dt, first);
  leap(b, act, dt, first);
  jolt(b, o, act, dt, dx, dy);
  const go = (k, on, v) => (b[k] = first ? +!!on : clamp(b[k] + (on ? v : -v) * dt, 0, 1));
  const sit = ease(go('sit', act.sit, 0.08)),
    crouch = ease(go('crouch', act.crouch, 0.12)),
    air = ease(go('air', act.air, 0.25)),
    lean = act.lean || 0,
    dip = act.dip || 0,
    punch = act.punch,
    fight = punch ? punch.w * (1 - max(sit, crouch)) : 0;
  let walk = ease(max(b.walk, b.turning && !act.steady ? 0.45 : 0));
  walk *= 1 - max(sit, crouch);

  const rest = act.idle || (b.seed < 0.62 ? 'idle' : IDLES[+(draw(b.seed, 3) > 0.5)]);
  if (walk < 1) {
    blend(rig, pose, 'idle', b.clock);
    if (rest === 'idle') {
      // bras le long du corps, pris dans la marche au passage de chaque main à la hanche
      blend(rig, pose, 'walk', 23, 0.8, m.r, 0);
      blend(rig, pose, 'walk', 8, 0.8, m.l, 0);
    } else blend(rig, pose, rest, b.clock, 1, m.upper, 0);
  }
  if (walk > 0) {
    const g = gaitAt(rig, b.speed / (act.size * b.leg)),
      k = walk * g.k;
    // les deux allures se partagent la part de la marche
    if (g.k < 1) blend(rig, pose, g.a, b.phase * 32, (walk - k) / (1 - k));
    if (k > 0) blend(rig, pose, g.b, b.phase * 32, k);
  }
  if (crouch > 0) blend(rig, pose, 'crouch', b.clock, crouch);
  if (sit > 0) blend(rig, pose, b.seed < 0.5 ? 'sit' : 'chat', b.clock, sit);
  // au sol il se reçoit, en l'air il quitte l'impulsion pour le vol
  const landing = b.landT < LAND ? b.impact * ease(1 - b.landT / LAND) : 0;
  if (landing > 0) blend(rig, pose, 'land', 3 + b.landT, min(1, landing * 1.6) * (1 - 0.75 * walk));
  if (air > 0) {
    const off = b.jumped ? clamp((34 - b.airT) / 8, 0, 1) : 0;
    if (off < 1) blend(rig, pose, 'air', b.clock, air);
    if (off > 0) blend(rig, pose, 'leap', min(40, 5 + b.airT * 1.1), air * off);
  }
  if (fight > 0) {
    // en marchant, seul le haut du corps se bat
    const legs = 1 - max(walk, air);
    for (const [clip, frame, w, low] of punch.clips) {
      blend(rig, pose, clip, frame, w * fight, m.upper, 0);
      if (legs > 0) blend(rig, pose, clip, frame, w * fight * legs * low, m.legs);
    }
  }
  if (act.flinch > 0)
    blend(rig, pose, b.jolt.x > 0 ? 'head' : 'chest', 2 + 4 * act.flinch, 0.7 * act.flinch, m.upper, 0);
  const { hip, q, Q, P } = pose;
  if (act.grip) blend(rig, pose, 'aim', 5, 1, m.fingers, 0);
  else if (fight < 0.5)
    for (let i = 0; i < m.fingers.length; i++)
      if (m.fingers[i]) {
        // doigts à demi ouverts : les animations de jeu serrent les poings
        q[i * 4 + 3] += 0.9;
        const l = 1 / hypot(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]);
        for (let j = 0; j < 4; j++) q[i * 4 + j] *= l;
      }
  const still = 1 - max(walk, crouch, air, landing, fight);
  hip[0] += still * (1 - sit) * 0.3 + sit * SEAT_X;
  // allure propre à chacun : buste plus ou moins droit, tête plus ou moins haute
  const slouch = (draw(b.seed, 4) - 0.35) * 0.13;
  const yaw = b.heading * (1 - max(sit, b.fall));
  if (yaw) {
    // les hanches vont où l'on marche, le buste et la tête restent dans l'axe du regard
    axis(tmp, 0, 0, 1, 0, -yaw);
    qmul(q, 0, tmp, 0, q, 0);
    for (const s of SPINE) twist(pose, I[s], 0, 1, 0, yaw / 3);
  }
  // réception : les genoux plient vite, puis il se redresse
  const crush = b.landT < LAND ? b.impact * (b.landT / 5) * Math.exp(1 - b.landT / 5) : 0,
    bow = lean * (0.42 - 0.35 * (act.up || 0)) + 0.05 * walk + 0.75 * dip + 0.4 * crush;
  // le buste se penche vers où il regarde, même quand les hanches vont de côté
  twist(pose, I.spine_01, sin(yaw), 0, cos(yaw), -(bow * 0.6 + slouch));
  twist(pose, I.spine_02, sin((yaw * 2) / 3), 0, cos((yaw * 2) / 3), -bow * 0.4);
  twist(pose, I.neck, 0, 0, 1, bow * 0.9 + slouch * 0.6 + 0.1 + (act.up || 0) * 0.4 * lean);
  if (act.twist) for (const s of SPINE) twist(pose, I[s], 0, 1, 0, act.twist / 3);
  const { x: jx, z: jz } = b.jolt;
  for (const s of SPINE) tip(pose, I[s], jx, jz, 0.4);
  tip(pose, I.neck, jx, jz, -0.5); // la tête suit en retard

  const drop = (lean * 1.9 + dip * 3.4 + crush * 2.6) * (1 - max(sit, crouch, air)),
    grounded = walk * (1 - air);
  place(rig, sex, pose);
  if (b.fall < 1 && air < 1) {
    for (const [i, f] of FEET.entries()) {
      const k = I[f] * 3,
        o7 = i * 7;
      for (let j = 0; j < 3; j++) ankles[o7 + j] = P[k + j];
      for (let j = 0; j < 4; j++) ankles[o7 + 3 + j] = Q[I[f] * 4 + j];
      // debout sans marcher : les pieds sous les hanches, l'animation les écarte comme pour un combat
      const near = still * (1 - sit) * (1 - lean * 0.6),
        side = i ? 1 : -1;
      ankles[o7] += (side * (0.25 + 0.5 * draw(b.seed, 5)) - 0.9 - ankles[o7]) * 0.85 * near;
      ankles[o7 + 2] += (side * (1.25 + 0.35 * draw(b.seed, 6)) - ankles[o7 + 2]) * 0.85 * near;
      if (near > 0) {
        axis(tmp, 0, 0, 1, 0, -0.2 * side);
        mixTurn(ankles, o7 + 3, tmp, near);
        ankles[o7 + 1] += (rig.joint[sex][k + 1] - ankles[o7 + 1]) * near;
      }
      plant(rig, b, i, o, act.size, grounded, dt);
      if (sit > 0) ankles[o7 + 1] += (rig.joint[sex][k + 1] - ankles[o7 + 1]) * sit;
    }
    hip[1] -= drop;
    leanOver(b, o, (1 - max(sit, b.fall)) / act.size);
    if (sit > 0) hip[1] += (SEAT_Y / act.size - P[1]) * sit;
    hip[0] -= drop * 0.35;
    hip[1] += 0.38 * still * (1 - sit) * (1 - lean);
    place(rig, sex, pose);
    for (const [i, f] of FEET.entries()) {
      const a = I[f] - 2,
        o7 = i * 7,
        k = I[f];
      // le genou reste du côté où le met l'animation
      const px = P[a * 3 + 3] - (P[a * 3] + P[k * 3]) / 2,
        pz = P[a * 3 + 5] - (P[a * 3 + 2] + P[k * 3 + 2]) / 2;
      reach(
        rig,
        sex,
        pose,
        a,
        k,
        ankles[o7],
        ankles[o7 + 1],
        ankles[o7 + 2],
        px * 2 + cos(yaw),
        0.2,
        pz * 2 + sin(yaw),
      );
      for (let j = 0; j < 4; j++) Q[k * 4 + j] = ankles[o7 + 3 + j];
      place(rig, sex, pose, k + 1, k + 2);
    }
  } else if (air === 1) {
    leanOver(b, o, (1 - b.fall) / act.size);
    place(rig, sex, pose);
  }
  const loose =
    0.65 *
    (1 - max(sit, crouch, air, fight)) *
    clamp((110 - b.speed) / 60, 0, 1) *
    (rest === 'idle' ? 1 : walk);
  for (const s of SIDES) {
    const h = act.hands?.[s];
    if (h?.w > 0) hand(rig, b, s, h);
    if (loose > 0 && !(h?.w >= 1)) hang(rig, sex, pose, s, loose * (1 - (h?.w || 0)));
  }
  if (b.fall > 0) {
    // au sol, l'animation reprend tout le corps
    const w = ease(b.fall);
    if (b.riseT < 6 || b.riseT === Infinity) blend(rig, pose, 'death', b.fallT, w);
    if (b.riseT !== Infinity) blend(rig, pose, 'rise', b.riseT, min(1, b.riseT / 6) * w);
    place(rig, sex, pose);
  }
  for (const s of SIDES) wrist(pose, I['lowerarm_' + s], I['twist_' + s], I['hand_' + s]);
  return pose;
}
/**
 * Un pied qui porte le corps ne bouge plus : on retient où il s'est posé dans le monde et on corrige la cheville de
 * l'écart. En l'air, la correction s'efface.
 */
function plant(rig, b, i, o, size, w, dt) {
  const { Q, P } = b.pose,
    ball = rig.index[i ? 'ball_r' : 'ball_l'],
    s = b.soles[i],
    c = cos(o.a),
    n = sin(o.a);
  turn(tmp, 0, Q, ball * 4, 0.3, -0.25, 0, P, ball * 3);
  const x = o.x + (tmp[0] * c - tmp[2] * n) * size,
    z = o.y + (tmp[0] * n + tmp[2] * c) * size;
  if (w > 0.5 && tmp[1] < SOLE) {
    if (!s.down) {
      s.x = x + s.dx;
      s.z = z + s.dz;
    }
    s.dx = s.x - x;
    s.dz = s.z - z;
    // trop loin (téléportation, demi-tour) : il se repose ailleurs
    s.down = hypot(s.dx, s.dz) < 2.4 * size;
    if (!s.down) s.dx = s.dz = 0;
  } else {
    s.down = false;
    const k = max(0, 1 - 0.18 * dt);
    s.dx *= k;
    s.dz *= k;
  }
  ankles[i * 7] += (s.dx * c + s.dz * n) / size;
  ankles[i * 7 + 2] += (s.dz * c - s.dx * n) / size;
  if (tmp[1] < 0) ankles[i * 7 + 1] -= tmp[1] * w;
}
/** Q[o] se rapproche de la rotation q, d'une part w. */
function mixTurn(Q, o, q, w) {
  let d = 0;
  for (let j = 0; j < 4; j++) d += Q[o + j] * q[j];
  let l = 0;
  for (let j = 0; j < 4; j++) {
    Q[o + j] = Q[o + j] * (1 - w) + (d < 0 ? -w : w) * q[j];
    l += Q[o + j] ** 2;
  }
  for (let j = 0; j < 4; j++) Q[o + j] /= Math.sqrt(l);
}
const tmp = new Float32Array(8),
  SPINE = ['spine_01', 'spine_02', 'spine_03'],
  FEET = ['foot_l', 'foot_r'],
  SIDES = ['l', 'r'];

/** Creux de la main, à partir du poignet, dans le repère de la main au repos (paume vers le bas). */
const PALM = { m: [0.05, -0.4, 1.2], f: [0.05, -0.36, 1.02] };
const palm = new Float32Array(3),
  zero = new Float32Array(3);
/** Amène une main : at, le point tenu, q, l'orientation de la main, w, sa part face à l'animation. */
function hand(rig, b, s, h) {
  if (!h || h.w <= 0) return;
  const { index: I } = rig,
    { Q, P } = b.pose,
    a = I['upperarm_' + s],
    k = I['hand_' + s],
    side = s === 'r' ? 1 : -1,
    [cx, cy, cz] = PALM[b.sex],
    w = h.w;
  for (let j = 0; j < 4; j++) tmp[j] = Q[k * 4 + j];
  mixTurn(tmp, 0, h.q, w);
  turn(palm, 0, h.q, 0, cx, cy, cz * side, zero, 0);
  const to = (j) => P[k * 3 + j] + (h.at[j] - palm[j] - P[k * 3 + j]) * w;
  // le coude sort vers le bas, l'arrière (back) et le côté (out)
  h.miss = reach(rig, b.sex, b.pose, a, k, to(0), to(1), to(2), -h.back, -0.9, h.out * side);
  for (let j = 0; j < 4; j++) Q[k * 4 + j] = tmp[j];
  place(rig, b.sex, b.pose, k + 1, k + 5);
}
// main qui pend : doigts vers le bas, paume contre la cuisse
const HANG = {
  r: Float32Array.of(Math.SQRT1_2, 0, 0, Math.SQRT1_2),
  l: Float32Array.of(-Math.SQRT1_2, 0, 0, Math.SQRT1_2),
};
function hang(rig, sex, pose, s, w) {
  const k = rig.index['hand_' + s];
  mixTurn(pose.Q, k * 4, HANG[s], w);
  place(rig, sex, pose, k + 1, k + 5);
}
/** Creux d'une main dans la pose actuelle. */
function palmOf(rig, b, s, out) {
  const k = rig.index['hand_' + s],
    [x, y, z] = PALM[b.sex];
  turn(out, 0, b.pose.Q, k * 4, x, y, s === 'r' ? z : -z, b.pose.P, k * 3);
  return out;
}

const FLAT_FOOT = Float32Array.of(0, 0, 0, 1);
/**
 * Pose d'un conducteur de deux-roues. at, dans le repère de l'engin (x vers l'avant, y vers le haut, z à droite) :
 * seat [x, y] le dessus de la selle, bars [x, y, z] la poignée droite, pegs [x, y, z] le repose-pied droit, lean
 * la bascule du buste vers l'avant ; hands, les mains sur le guidon (hands.js). Si le guidon est trop loin
 * des bras, le buste se penche davantage.
 */
function ride(rig, b, at, hands, dt) {
  const { index: I } = rig,
    { pose, sex } = b,
    J = rig.joint[sex];
  b.clock += dt / 2;
  blend(rig, pose, 'drive', b.clock);
  blend(rig, pose, 'aim', 5, 1, masksOf(rig).fingers, 0);
  pose.hip[0] = at.seat[0] - J[0];
  pose.hip[1] = at.seat[1] + 1.35 - J[1];
  pose.hip[2] = 0;
  // d'épaule à paume, le coude encore un peu plié
  const arm = I.upperarm_r * 3,
    span = 0.93 * (J[I.hand_r * 3 + 2] - J[arm + 2]) + 0.9,
    bend = (a) => {
      for (const s of ['pelvis', 'spine_01', 'spine_02']) twist(pose, I[s], 0, 0, 1, -a / 3);
      twist(pose, I.neck, 0, 0, 1, a * 0.8);
      place(rig, sex, pose);
    };
  b.bow ??= 0; // ce qu'il a fallu pencher de plus
  bend(at.lean + b.bow);
  while (b.bow < 0.6 && hypot(...hands.r.at.map((v, j) => v - pose.P[arm + j])) > span) {
    b.bow += 0.04;
    bend(0.04);
  }
  for (const f of FEET) {
    const k = I[f],
      side = f === 'foot_r' ? 1 : -1;
    reach(
      rig,
      sex,
      pose,
      k - 2,
      k,
      at.pegs[0] - 0.7,
      at.pegs[1] + J[k * 3 + 1],
      at.pegs[2] * side,
      1,
      0.6,
      0.25 * side,
    );
    pose.Q.set(FLAT_FOOT, k * 4);
    place(rig, sex, pose, k + 1, k + 2);
  }
  for (const s of SIDES) {
    hand(rig, b, s, hands[s]);
    wrist(pose, I['lowerarm_' + s], I['twist_' + s], I['hand_' + s]);
  }
}

/** Pose où un corps passe de l'extérieur d'un véhicule à son siège (settle). */
const makeSettled = (rig) => ({ pose: makePose(rig.bones.length) });
/**
 * Entre debout et assis dans un véhicule, dans le repère de celui-ci. b : le corps debout, posé par animate() en
 * at { x, y, z, a }, à l'échelle du corps (size) ; s : le corps assis, posé par ride(), décalé de z ; k : part
 * assise. Le corps se baisse pour passer sous le toit (duck), ou lance sa jambe par-dessus la selle (astride : côté d'où il monte).
 */
function settle(rig, out, b, at, s, z, k, { size = 1, duck = 0, astride = 0 }) {
  const { index: I, parent } = rig,
    J = rig.joint[b.sex],
    { Q, P } = out.pose,
    bump = sin(PI * k),
    m = masksOf(rig).upper,
    follow = (i) => {
      const o = parent[i] * 3,
        [x, y, z] = [J[i * 3] - J[o], J[i * 3 + 1] - J[o + 1], J[i * 3 + 2] - J[o + 2]];
      turn(P, i * 3, Q, parent[i] * 4, x, y, z, P, o);
    };
  axis(tmp, 0, 0, 1, 0, -at.a);
  const c = cos(at.a),
    n = sin(at.a),
    [x0, y0, z0] = b.pose.P,
    from = [at.x + x0 * c - z0 * n, at.y + y0, at.z + x0 * n + z0 * c],
    to = [s.pose.P[0] / size, s.pose.P[1] / size, (s.pose.P[2] + z) / size];
  // il se plie avant de passer sous le toit, et se redresse une fois assis
  P[0] = from[0] + (to[0] - from[0]) * k;
  P[1] = from[1] + (to[1] - from[1]) * (astride ? k * k : k ** 0.8) + abs(astride) * 2.2 * bump;
  P[2] = from[2] + (to[2] - from[2]) * (astride ? Math.sqrt(k) : k ** 1.3);
  axis(bent, 0, n, 0, -c, duck * sin(PI * k ** 0.6));
  for (let i = 0, o = 0; i < parent.length; i++, o += 4) {
    qmul(Q, o, tmp, 0, b.pose.Q, o);
    // à vitesse constante : les avant-bras font presque un demi-tour
    let d = 0;
    for (let j = 0; j < 4; j++) d += Q[o + j] * s.pose.Q[o + j];
    const w = Math.acos(min(1, abs(d))),
      even = w > 0.05 ? 1 / sin(w) : 0,
      p = even ? sin((1 - k) * w) * even : 1 - k,
      q = (even ? sin(k * w) * even : k) * (d < 0 ? -1 : 1);
    for (let j = 0; j < 4; j++) Q[o + j] = Q[o + j] * p + s.pose.Q[o + j] * q;
    // après le mélange : avant, le chemin le plus court pourrait changer de sens en route
    if (m[i] && duck) qmul(Q, o, bent, 0, Q, o);
    if (parent[i] >= 0) follow(i);
  }
  // objets portés : rangés le temps de passer
  P.fill(-400, parent.length * 3);
  for (const [side, f] of FEET.entries()) {
    const o = I[f] * 3,
      over = astride && (side ? 1 : -1) !== astride ? 1 : 0.25; // la jambe qui passe par-dessus
    if (bump < 0.02) continue;
    const ankle = astride ? -5 * over * bump : 0,
      [hx, hz] = [cos(at.a * (1 - k)), sin(at.a * (1 - k))];
    reach(rig, b.sex, out.pose, I[f] - 2, I[f], P[o] + ankle, P[o + 1] + (astride ? 9 : 7) * over * bump, P[o + 2], hx, 0.4, hz); // prettier-ignore
    follow(I[f] + 1);
  }
  return out;
}
const bent = new Float32Array(4);

export { animate, makeBody, makeSettled, palmOf, ride, settle };
