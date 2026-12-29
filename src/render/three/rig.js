// Squelette des personnages (pur : ni DOM ni three.js) : lecture du fichier préparé par tools/people/, mélange des
// animations, et bras ou jambes amenés à un point précis. Repère d'un personnage : x vers l'avant, y vers le haut,
// z à droite, pieds en 0. Au repos (bras en croix) toutes les rotations sont nulles.
const { abs, floor, hypot, min, max, sqrt } = Math;

/** Lit people.bin : en-tête JSON, puis tableaux. */
function openPeople(buffer) {
  const size = new DataView(buffer).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))),
    kinds = { int8: Int8Array, uint8: Uint8Array, int16: Int16Array, uint16: Uint16Array },
    read = ({ at, n, type }) => new kinds[type](buffer, 4 + size + at, n);
  const real = (ref, scale) => Float32Array.from(read(ref), (v) => (v / 32767) * scale);
  const index = Object.fromEntries(head.bones.map((b, i) => [b, i]));
  return {
    ...head,
    index,
    joint: { m: Float32Array.from(head.joint.m.flat()), f: Float32Array.from(head.joint.f.flat()) },
    quats: real(head.quats, 1),
    hips: real(head.hips, 32),
    read,
  };
}

/* ----- quaternions rangés à plat : (tableau, indice) */

const T = new Float32Array(64); // brouillons
/** out[o] = a[i] x b[j] */
function qmul(out, o, a, i, b, j) {
  const ax = a[i],
    ay = a[i + 1],
    az = a[i + 2],
    aw = a[i + 3],
    bx = b[j],
    by = b[j + 1],
    bz = b[j + 2],
    bw = b[j + 3];
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** out[o] = le vecteur (x, y, z) tourné par q[i], plus p[j] */
function turn(out, o, q, i, x, y, z, p, j) {
  const qx = q[i],
    qy = q[i + 1],
    qz = q[i + 2],
    qw = q[i + 3],
    tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  out[o] = p[j] + x + qw * tx + qy * tz - qz * ty;
  out[o + 1] = p[j + 1] + y + qw * ty + qz * tx - qx * tz;
  out[o + 2] = p[j + 2] + z + qw * tz + qx * ty - qy * tx;
}
/** Rotation d'angle a autour d'un axe unitaire. */
function axis(out, o, x, y, z, a) {
  const s = Math.sin(a / 2);
  out[o] = x * s;
  out[o + 1] = y * s;
  out[o + 2] = z * s;
  out[o + 3] = Math.cos(a / 2);
}
/** Rotation qui amène x sur d, y sur n et z sur d x n (d et n unitaires et perpendiculaires). */
function basis(out, o, dx, dy, dz, nx, ny, nz) {
  const cx = dy * nz - dz * ny,
    cy = dz * nx - dx * nz,
    cz = dx * ny - dy * nx,
    t = dx + ny + cz;
  if (t > 0) {
    const s = 2 * sqrt(1 + t);
    out[o] = (nz - cy) / s;
    out[o + 1] = (cx - dz) / s;
    out[o + 2] = (dy - nx) / s;
    out[o + 3] = s / 4;
  } else if (dx > ny && dx > cz) {
    const s = 2 * sqrt(1 + dx - ny - cz);
    out[o] = s / 4;
    out[o + 1] = (nx + dy) / s;
    out[o + 2] = (cx + dz) / s;
    out[o + 3] = (nz - cy) / s;
  } else if (ny > cz) {
    const s = 2 * sqrt(1 + ny - dx - cz);
    out[o] = (nx + dy) / s;
    out[o + 1] = s / 4;
    out[o + 2] = (cy + nz) / s;
    out[o + 3] = (cx - dz) / s;
  } else {
    const s = 2 * sqrt(1 + cz - dx - ny);
    out[o] = (cx + dz) / s;
    out[o + 1] = (cy + nz) / s;
    out[o + 2] = s / 4;
    out[o + 3] = (dy - nx) / s;
  }
}

/* ----- poses */

// os ajoutés à l'affichage après ceux du corps : le personnage lui-même (poussette, canne), le chien, ses quatre
// pattes, et l'objet tenu en main
const EXTRA = 7;
/** Une pose : rotations locales q et bassin hip ; place() en tire les rotations Q et positions P du personnage. */
const makePose = (n) => ({
  q: new Float32Array(n * 4),
  hip: new Float32Array(3),
  Q: new Float32Array((n + EXTRA) * 4),
  P: new Float32Array((n + EXTRA) * 3),
});

/**
 * Mélange une animation dans la pose. frame : image (30 par seconde ; une boucle reprend au début), w : part de
 * l'animation, mask : part propre à chaque os (le haut du corps seul, par exemple), hipW : celle du bassin.
 */
function blend(rig, pose, name, frame, w = 1, mask = null, hipW = w) {
  const c = rig.clips[name],
    last = c.n - 1;
  let f = c.loop ? frame % last : min(max(frame, 0), last);
  if (f < 0) f += last;
  const i = min(floor(f), last - 1),
    k = f - i,
    { quats, hips } = rig,
    { q, hip } = pose,
    n = q.length / 4;
  let a = (c.at + i) * n * 4;
  for (let b = 0, o = 0; b < n; b++, o += 4, a += 4) {
    const s = mask ? w * mask[b] : w;
    if (s <= 0) continue;
    let x = quats[a] + (quats[a + n * 4] - quats[a]) * k,
      y = quats[a + 1] + (quats[a + n * 4 + 1] - quats[a + 1]) * k,
      z = quats[a + 2] + (quats[a + n * 4 + 2] - quats[a + 2]) * k,
      v = quats[a + 3] + (quats[a + n * 4 + 3] - quats[a + 3]) * k;
    if (s < 1) {
      const d = x * q[o] + y * q[o + 1] + z * q[o + 2] + v * q[o + 3] < 0 ? -s : s;
      x = q[o] * (1 - s) + x * d;
      y = q[o + 1] * (1 - s) + y * d;
      z = q[o + 2] * (1 - s) + z * d;
      v = q[o + 3] * (1 - s) + v * d;
    }
    const l = 1 / sqrt(x * x + y * y + z * z + v * v);
    q[o] = x * l;
    q[o + 1] = y * l;
    q[o + 2] = z * l;
    q[o + 3] = v * l;
  }
  a = (c.at + i) * 3;
  if (hipW > 0)
    for (let j = 0; j < 3; j++) {
      const h = hips[a + j] + (hips[a + 3 + j] - hips[a + j]) * k;
      hip[j] += (h - hip[j]) * hipW;
    }
}

/** Ajoute une rotation à un os, dans le repère de son parent. */
function twist(pose, bone, x, y, z, a) {
  axis(T, 0, x, y, z, a);
  qmul(pose.q, bone * 4, T, 0, pose.q, bone * 4);
}

/** Rotations et positions de tous les os (ou d'une partie : de l'os `from` à `to`). */
function place(rig, sex, pose, from = 0, to = rig.parent.length) {
  const J = rig.joint[sex],
    { parent } = rig,
    { q, Q, P, hip } = pose;
  for (let b = from; b < to; b++) {
    const p = parent[b];
    if (p < 0) {
      for (let j = 0; j < 4; j++) Q[j] = q[j];
      for (let j = 0; j < 3; j++) P[j] = J[j] + hip[j];
      continue;
    }
    qmul(Q, b * 4, Q, p * 4, q, b * 4);
    turn(
      P,
      b * 3,
      Q,
      p * 4,
      J[b * 3] - J[p * 3],
      J[b * 3 + 1] - J[p * 3 + 1],
      J[b * 3 + 2] - J[p * 3 + 2],
      P,
      p * 3,
    );
  }
}

/**
 * Plie un membre (a : épaule ou hanche, a + 1 : coude ou genou, end : poignet ou cheville) pour amener son bout en
 * (x, y, z). pole : côté vers lequel sort le coude ou le genou. Renvoie la distance qui manque si c'est trop loin.
 * Seuls les os a et a + 1 et leurs positions sont à jour ensuite : appeler place() pour la suite du membre.
 */
function reach(rig, sex, pose, a, end, x, y, z, px, py, pz) {
  const J = rig.joint[sex],
    { Q, P } = pose,
    b = a + 1,
    A = a * 3,
    B = b * 3,
    E = end * 3;
  const ux = J[B] - J[A],
    uy = J[B + 1] - J[A + 1],
    uz = J[B + 2] - J[A + 2],
    vx = J[E] - J[B],
    vy = J[E + 1] - J[B + 1],
    vz = J[E + 2] - J[B + 2],
    l1 = hypot(ux, uy, uz),
    l2 = hypot(vx, vy, vz);
  let dx = x - P[A],
    dy = y - P[A + 1],
    dz = z - P[A + 2];
  const far = hypot(dx, dy, dz) || 1e-4,
    d = min(max(far, abs(l1 - l2) + 0.6), (l1 + l2) * 0.997);
  dx /= far;
  dy /= far;
  dz /= far;
  // la part du côté choisi qui est perpendiculaire au membre
  const along = px * dx + py * dy + pz * dz;
  px -= along * dx;
  py -= along * dy;
  pz -= along * dz;
  const lp = hypot(px, py, pz) || 1;
  px /= lp;
  py /= lp;
  pz /= lp;
  const c = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    s = sqrt(max(l1 * l1 - c * c, 0));
  // la charnière du coude ou du genou
  const nx = py * dz - pz * dy,
    ny = pz * dx - px * dz,
    nz = px * dy - py * dx,
    arm = abs(uz) > abs(uy),
    side = arm ? Math.sign(uz) : -1;
  const set = (o, rx, ry, rz, l, wx, wy, wz) => {
    // au repos : l'os suit (rx, ry, rz), la charnière est l'axe y d'un bras, l'axe z d'une jambe
    let hx = 0,
      hy = arm ? side : 0,
      hz = arm ? 0 : side;
    const k = (hy * ry + hz * rz) / (l * l);
    hx -= k * rx;
    hy -= k * ry;
    hz -= k * rz;
    const h = hypot(hx, hy, hz);
    basis(T, 8, rx / l, ry / l, rz / l, hx / h, hy / h, hz / h);
    T[8] = -T[8];
    T[9] = -T[9];
    T[10] = -T[10];
    basis(T, 12, wx, wy, wz, nx, ny, nz);
    qmul(Q, o * 4, T, 12, T, 8);
  };
  const ex = dx * c + px * s,
    ey = dy * c + py * s,
    ez = dz * c + pz * s;
  set(a, ux, uy, uz, l1, ex / l1, ey / l1, ez / l1);
  P[B] = P[A] + ex;
  P[B + 1] = P[A + 1] + ey;
  P[B + 2] = P[A + 2] + ez;
  set(b, vx, vy, vz, l2, (dx * d - ex) / l2, (dy * d - ey) / l2, (dz * d - ez) / l2);
  P[E] = P[A] + dx * d;
  P[E + 1] = P[A + 1] + dy * d;
  P[E + 2] = P[A + 2] + dz * d;
  return max(0, far - d);
}

/** Avant-bras : sa moitié basse suit la moitié de la rotation de la main, comme un vrai poignet. */
function wrist(pose, lower, half, hand) {
  const { Q, P } = pose;
  T[0] = -Q[lower * 4];
  T[1] = -Q[lower * 4 + 1];
  T[2] = -Q[lower * 4 + 2];
  T[3] = Q[lower * 4 + 3];
  qmul(T, 4, T, 0, Q, hand * 4);
  let z = T[6],
    w = T[7];
  if (w < 0) {
    z = -z;
    w = -w;
  }
  const l = hypot(z, w) || 1;
  w = w / l + 1;
  z /= l;
  const m = hypot(z, w) || 1;
  T[0] = T[1] = 0;
  T[2] = z / m;
  T[3] = w / m;
  qmul(Q, half * 4, Q, lower * 4, T, 0);
  // au milieu de l'avant-bras
  for (let j = 0; j < 3; j++) P[half * 3 + j] = (P[lower * 3 + j] + P[hand * 3 + j]) / 2;
}

/**
 * Allure d'un pas : cycle, distance parcourue en deux pas, et part de chaque animation, pour une vitesse en
 * unités par seconde. Les quatre allures ont la même phase : on mélange les deux qui l'encadrent.
 */
const GAITS = [
  ['walk', 18],
  ['stride', 46],
  ['jog', 126],
  ['sprint', 198],
];
function gaitAt(rig, speed) {
  let i = 0;
  while (i < GAITS.length - 2 && speed > GAITS[i + 1][1]) i++;
  const [a, va] = GAITS[i],
    [b, vb] = GAITS[i + 1],
    k = min(max((speed - va) / (vb - va), 0), 1);
  return { a, b, k, cycle: rig.clips[a].cycle * (1 - k) + rig.clips[b].cycle * k };
}

export { EXTRA, axis, basis, blend, gaitAt, makePose, openPeople, place, qmul, reach, turn, twist, wrist };
