// Circulation en ville (pur : ni DOM ni three.js). Chaque voiture suit sa voie, ralentit avant de tourner,
// traverse le carrefour en courbe quand c'est son tour (priorité à droite) et règle sa vitesse sur celle de
// devant (modèle du conducteur intelligent, IDM). Place de l'Étoile : on tourne autour de l'Arc jusqu'à sa sortie.
import { sfxNear } from '../core/sfx.js';
import { S, viewR } from '../core/state.js';
import { hyp, pick, PI, rand, ri, rnd } from '../core/utils.js';
import { ANG, DX, DY, HALF_ROAD, LANE, NB, RC, RING } from '../world/layout.js';
import { ETOILE, ETOILE_C, RING_R, RO, circleEntry, exitPoint, ringPos } from '../world/etoile.js';
import { LOOP, PERIPH_RAMPS, RAMP_R } from '../world/periph.js';
import { roadOpen } from '../world/roads.js';
import { MODELS, TRAFFIC, carCircles, honkAt, makeCar, ringWant } from './vehicles.js';

// Unités par image, images à 60 i/s : 1 unité par image² vaut ~257 m/s².
const ACC = 0.008, // accélération, ~2 m/s²
  DEC = 0.012, // freinage confortable, ~3 m/s²
  DEC_MAX = 0.06, // freinage d'urgence
  GAP0 = 26, // écart à l'arrêt derrière une voiture, ~2 m
  HEADWAY = 60, // temps de suivi : une seconde
  LAT = 0.02, // accélération latérale en virage : ~19 km/h à droite, ~26 km/h à gauche
  LOOK = 260, // portée du regard devant soi
  BOX = HALF_ROAD, // demi-côté d'un carrefour
  DECIDE = 130, // à cette distance du carrefour, on regarde si on peut passer
  COMMIT = 30, // et à celle-ci, on s'engage
  STUCK_GHOST = 300, // bloqué aussi longtemps derrière une voiture : on finit par passer au travers
  WAIT_MAX = 600, // au bout de 10 s d'attente (sortie bouchée par une épave, anneau plein), on s'engage
  ENTER_ETOILE = RO + 15,
  EXIT_LEAD = 0.5; // angle avant la sortie de l'Étoile où l'on commence à rejoindre l'avenue
const HANDLE = 0.5523; // poignées d'un quart de cercle en courbe de Bézier

/* trajectoires en courbe */
/** Courbe de Bézier du point (x0, y0), cap a0, au point (x3, y3), cap a3, poignées k0 et k3. */
function curve(x0, y0, a0, x3, y3, a3, k0, k3) {
  return [
    x0,
    y0,
    x0 + Math.cos(a0) * k0,
    y0 + Math.sin(a0) * k0,
    x3 - Math.cos(a3) * k3,
    y3 - Math.sin(a3) * k3,
    x3,
    y3,
  ];
}
/** Point et tangente de la courbe p à t (0 à 1). */
function onCurve(p, t) {
  const u = 1 - t,
    a = u * u * u,
    b = 3 * u * u * t,
    c = 3 * u * t * t,
    d = t * t * t,
    da = 3 * u * u,
    db = 6 * u * t,
    dc = 3 * t * t;
  return {
    x: a * p[0] + b * p[2] + c * p[4] + d * p[6],
    y: a * p[1] + b * p[3] + c * p[5] + d * p[7],
    dx: da * (p[2] - p[0]) + db * (p[4] - p[2]) + dc * (p[6] - p[4]),
    dy: da * (p[3] - p[1]) + db * (p[5] - p[3]) + dc * (p[7] - p[5]),
  };
}
/** Vitesse la plus haute pour un virage de rayon r. */
const turnSpeed = (r) => Math.sqrt(LAT * r);

/* carrefours */
const sgn = (d) => DX[d] + DY[d]; // +1 vers l'est ou le sud, -1 vers l'ouest ou le nord
const isEtoile = (c) => c.ti === ETOILE.i && c.tj === ETOILE.j;
/** Distance jusqu'à l'entrée du carrefour visé (négative une fois dedans). */
function toBox(c) {
  if (isEtoile(c)) return hyp(c.x - ETOILE_C.x, c.y - ETOILE_C.y) - ENTER_ETOILE;
  const d = c.dir,
    mid = d % 2 ? RC(c.tj) : RC(c.ti),
    pos = d % 2 ? c.y : c.x;
  return (mid - sgn(d) * BOX - pos) * sgn(d);
}
const isRight = (f, t) => t === (f + 1) % 4;
// tout ce qui n'est ni tout droit ni à droite coupe la route d'en face : à gauche, ou demi-tour
const crosses = (f, t) => t !== f && !isRight(f, t);
/** Deux mouvements [entrée, sortie] dans le même carrefour peuvent-ils se faire en même temps ? */
function compatible([f1, t1], [f2, t2]) {
  if (f1 === f2) return true; // même entrée : on se suit
  if ((f1 + 2) % 4 === f2) return !crosses(f1, t1) && !crosses(f2, t2); // face à face
  return isRight(f1, t1) && isRight(f2, t2);
}
const boxKey = (c) => c.ti * 100 + c.tj;
/**
 * Le carrefour est-il libre pour `c` ? Personne d'engagé sur une trajectoire qui croise la sienne, et
 * personne qui arrive de sa droite (priorité à droite). À quatre bloqués, celui qui attend depuis le plus
 * longtemps finit par passer.
 */
function mayEnter(c) {
  const key = boxKey(c),
    mv = [c.dir, c.turn],
    right = (c.dir + 3) % 4;
  for (const o of S.cars) {
    if (o === c || !o.ai || o.ring) continue;
    if (o.box === key) {
      if (!compatible(mv, o.mv)) return false;
      continue;
    }
    if (o.box || o.path || o.dir !== right || o.ti !== c.ti || o.tj !== c.tj || o.ghost > 0) continue;
    const od = toBox(o);
    if (od < 0 || od > DECIDE) continue;
    // arrêtée sans attendre son tour, elle est coincée dans sa file : on ne l'attend pas
    if (o.cur < 0.3 && !o.waitT) continue;
    // à quatre qui attendent, le plus ancien passe ; une voiture qui roule à droite, on la laisse arriver
    if (c.waitT > 90 && (o.waitT ? c.waitT >= o.waitT : od > 70)) continue;
    return false;
  }
  return c.waitT > WAIT_MAX || exitRoom(c);
}
/** Assez de place à la sortie pour ne pas rester planté au milieu du carrefour. */
function exitRoom(c) {
  const nd = c.turn,
    cx = RC(c.ti),
    cy = RC(c.tj),
    room = BOX + c.m.l + GAP0;
  for (const o of S.cars) {
    // vitesse réelle : `cur` n'est tenu à jour que par la circulation, pas pour une épave ou le joueur
    if (o === c || o.path || hyp(o.vx || 0, o.vy || 0) > 0.6) continue;
    const rx = o.x - cx,
      ry = o.y - cy,
      along = rx * DX[nd] + ry * DY[nd],
      across = -rx * DY[nd] + ry * DX[nd] - LANE;
    if (along > BOX - 10 && along < room + o.m.l / 2 && Math.abs(across) < LANE) return false;
  }
  return true;
}
/** Choisit où tourner au prochain carrefour (tout droit deux fois plus souvent), sans demi-tour sauf impasse. */
function planTurn(c) {
  const i = c.ti,
    j = c.tj,
    d = c.dir,
    opts = [];
  for (let nd = 0; nd < 4; nd++) {
    if (nd === (d + 2) % 4) continue;
    const ni = i + DX[nd],
      nj = j + DY[nd];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB) continue;
    if (segBlocked(i, j, nd)) continue;
    opts.push(nd);
    if (nd === d) opts.push(nd, nd);
  }
  c.turn = opts.length ? pick(opts) : (d + 2) % 4;
}
// tronçon de la manif, ou rue fermée (Seine, périph, rue piétonne)
const segBlocked = (i, j, d) =>
  (j === RING + 2 && ((i === RING + 2 && d === 0) || (i === RING + 3 && d === 2))) ||
  !roadOpen(i, j, i + DX[d], j + DY[d]);

/** Trajectoire à travers le carrefour (ti, tj), de la voie de `d` à celle de `nd`, avec sa vitesse. */
function boxPath(c, d, nd) {
  const cx = RC(c.ti),
    cy = RC(c.tj),
    x0 = cx - DX[d] * BOX - DY[d] * LANE,
    y0 = cy - DY[d] * BOX + DX[d] * LANE;
  if (nd === (d + 2) % 4) {
    // demi-tour : un demi-cercle d'une voie à l'autre
    const x3 = x0 + DY[d] * 2 * LANE,
      y3 = y0 - DX[d] * 2 * LANE,
      k = (4 / 3) * LANE;
    return { p: curve(x0, y0, ANG[d], x3, y3, ANG[nd], k, k), v: turnSpeed(LANE) };
  }
  const x3 = cx + DX[nd] * BOX - DY[nd] * LANE,
    y3 = cy + DY[nd] * BOX + DX[nd] * LANE,
    // coin : là où se croisent la voie d'arrivée et celle de sortie ; le rayon du virage en découle
    kx = d % 2 ? x0 : x3,
    ky = d % 2 ? y3 : y0,
    r = hyp(kx - x0, ky - y0);
  return { p: curve(x0, y0, ANG[d], x3, y3, ANG[nd], r * HANDLE, r * HANDLE), v: turnSpeed(r) };
}

/* conduite */
/** Moitié de la longueur de `o` vue le long du cap (fx, fy), et moitié de sa largeur vue en travers. */
function extent(o, fx, fy) {
  const c = Math.abs(Math.cos(o.a) * fx + Math.sin(o.a) * fy),
    s = Math.sqrt(Math.max(0, 1 - c * c));
  return [c * (o.m.l / 2) + s * (o.m.w / 2), s * (o.m.l / 2) + c * (o.m.w / 2)];
}
/** Obstacle le plus proche devant `c` (cap a) : { gap, v, who }, ou null. Les passants et joueurs à pied comptent. */
function leader(c, a) {
  const fx = Math.cos(a),
    fy = Math.sin(a),
    half = c.m.w / 2;
  let gap = Infinity,
    v = 0,
    who = null;
  for (const o of S.cars) {
    if (o === c || !o.low !== !c.low) continue;
    const rx = o.x - c.x,
      ry = o.y - c.y;
    if (Math.abs(rx) > LOOK || Math.abs(ry) > LOOK) continue;
    const ah = rx * fx + ry * fy;
    if (ah <= 0) continue;
    const [along, across] = extent(o, fx, fy),
      s = ah - c.m.l / 2 - along;
    if (s >= gap || Math.abs(-rx * fy + ry * fx) > half + across + 2) continue;
    gap = s;
    v = Math.max(0, (o.vx || 0) * fx + (o.vy || 0) * fy);
    who = o;
  }
  const walker = (p) => {
    const rx = p.x - c.x,
      ry = p.y - c.y;
    if (Math.abs(rx) > 120 || Math.abs(ry) > 120) return;
    const ah = rx * fx + ry * fy,
      s = ah - c.m.l / 2 - 8;
    if (ah > 0 && s < gap && Math.abs(-rx * fy + ry * fx) < half + 6) {
      gap = s;
      v = 0;
      who = p;
    }
  };
  for (const p of S.peds) if (p.state !== 'dead' && !p.low) walker(p);
  for (const pl of S.players) if (!pl.car && !pl.over && !pl.low) walker(pl);
  return gap < LOOK ? { gap, v, who } : null;
}
/**
 * Obstacle le plus proche le long d'une trajectoire courbe : pts = positions successives du centre de `c`
 * [x, y, cap, distance parcourue]. On teste l'avant de la voiture à chaque position : une courbe ne regarde
 * pas droit devant elle, sinon elle verrait les voitures garées au coin de la rue.
 */
function probe(c, pts) {
  const half = c.m.w / 2 + 2,
    reach = pts[pts.length - 1][3] + c.m.l;
  let gap = Infinity,
    v = 0,
    who = null;
  const test = (o, circles, r, vo) => {
    for (const [x, y, a, d] of pts) {
      if (d >= gap) return;
      const fx = x + Math.cos(a) * (c.m.l / 2 - half),
        fy = y + Math.sin(a) * (c.m.l / 2 - half);
      if (circles.some((q) => hyp(q[0] - fx, q[1] - fy) < half + r)) {
        gap = d;
        v = vo;
        who = o;
        return;
      }
    }
  };
  for (const o of S.cars) {
    if (o === c || o.low || Math.abs(o.x - c.x) > reach || Math.abs(o.y - c.y) > reach) continue;
    test(o, carCircles(o), o.m.w / 2, Math.max(0, hyp(o.vx || 0, o.vy || 0)));
  }
  for (const p of S.peds)
    if (p.state !== 'dead' && !p.low && Math.abs(p.x - c.x) < reach && Math.abs(p.y - c.y) < reach)
      test(p, [[p.x, p.y]], 6, 0);
  for (const pl of S.players) if (!pl.car && !pl.over && !pl.low) test(pl, [[pl.x, pl.y]], 6, 0);
  return who ? { gap: Math.max(0, gap - 4), v, who } : null;
}
/** Positions à venir le long de la courbe en cours, puis tout droit dans son prolongement. */
function pathPoints(c) {
  const P = c.path,
    pts = [[c.x, c.y, c.a, 0]];
  let d = 0,
    px = c.x,
    py = c.y;
  for (let k = 1; k <= 8; k++) {
    const q = onCurve(P.p, P.t + ((1 - P.t) * k) / 8);
    d += hyp(q.x - px, q.y - py);
    px = q.x;
    py = q.y;
    pts.push([q.x, q.y, Math.atan2(q.dy, q.dx), d]);
  }
  if (P.next) {
    // la courbe suivante d'une bretelle
    for (let k = 1; k <= 6; k++) {
      const q = onCurve(P.next.p, k / 6);
      d += hyp(q.x - px, q.y - py);
      px = q.x;
      py = q.y;
      pts.push([q.x, q.y, Math.atan2(q.dy, q.dx), d]);
    }
    return pts;
  }
  const a = pts[pts.length - 1][2];
  for (let k = 1; k <= 3; k++)
    pts.push([px + Math.cos(a) * 40 * k, py + Math.sin(a) * 40 * k, a, d + 40 * k]);
  return pts;
}
/** Positions à venir sur l'anneau de l'Étoile. */
function ringPoints(th) {
  const pts = [];
  for (let k = 0; k <= 10; k++) {
    const q = ringPos(th - (k * 22) / RING_R);
    pts.push([q.x, q.y, q.a, k * 22]);
  }
  return pts;
}
/**
 * Accélération selon le modèle du conducteur intelligent : vers la vitesse voulue v0, en gardant ses
 * distances avec l'obstacle de devant (lead) ; brake : freinage imposé par un virage ou un arrêt à venir.
 */
function accel(c, v0, lead, brake = 0) {
  const v = c.cur;
  let a = ACC * (1 - (v / Math.max(v0, 0.05)) ** 4);
  if (lead) {
    const s = Math.max(lead.gap, 0.5),
      want = GAP0 + Math.max(0, v * HEADWAY + (v * (v - lead.v)) / (2 * Math.sqrt(ACC * DEC)));
    a -= ACC * (want / s) ** 2;
  }
  return Math.max(-DEC_MAX, Math.min(a, -brake || Infinity));
}
/** Freinage pour arriver à la vitesse vt dans `dist` unités (0 si on a encore le temps). */
function brakeFor(v, vt, dist) {
  if (v <= vt) return 0;
  const need = (v * v - vt * vt) / (2 * Math.max(dist, 4));
  return need > DEC * 0.4 ? need : 0;
}
/** Bloqué derrière une voiture : klaxon, puis, au bout d'un long moment, on passe au travers. */
function stuckBehind(c, lead, dt) {
  if (!lead || c.cur > 0.1) {
    c.stuck = Math.max(0, c.stuck - dt);
    return;
  }
  c.stuck += dt;
  const car = lead.who?.m;
  // derrière le joueur, le Parisien klaxonne dans la demi-seconde
  if (lead.who?.player && c.stuck > 30 && c.sayT <= 0 && rnd() < 0.15 * dt)
    honkAt(c, pick(["ALLEZ, C'EST VERT !", 'POUET ! On dort ?', 'Avance, toi !']));
  else if (c.stuck > 60 && c.sayT <= 0 && rnd() < 0.03 * dt) honkAt(c);
  if (car && !lead.who.player && c.stuck > STUCK_GHOST) {
    c.ghost = 120;
    c.stuck = 0;
  }
}
/** Avance le long de la courbe en cours ; renvoie vrai à son bout. */
function followPath(c, st) {
  const P = c.path;
  let q = onCurve(P.p, P.t);
  P.t = Math.min(1, P.t + st / Math.max(hyp(q.dx, q.dy), 1e-3));
  q = onCurve(P.p, P.t);
  c.x = q.x;
  c.y = q.y;
  c.a = Math.atan2(q.dy, q.dx);
  return P.t >= 1;
}
/** Le carrefour est derrière : cap sur le suivant. */
function nextBox(c, nd) {
  c.dir = nd;
  c.ti += DX[nd];
  c.tj += DY[nd];
  c.box = null;
  c.mv = null;
  c.path = null;
  c.turnV = undefined;
  if (c.ti < 0 || c.ti > NB || c.tj < 0 || c.tj > NB) c.remove = true;
  else planTurn(c);
}
function setMotion(c, a) {
  c.vx = Math.cos(c.a) * c.cur;
  c.vy = Math.sin(c.a) * c.cur;
  c.fwd = c.cur;
  c.lat = 0;
  c.brake = a < -0.004;
}

function updTraffic(c, dt) {
  if (c.circ) return updCircle(c, dt);
  if (c.ghost > 0) c.ghost -= dt;
  const lead = c.ghost > 0 ? null : c.path ? probe(c, pathPoints(c)) : leader(c, c.a);
  let a;
  if (c.path) {
    // sur une bretelle, on freine à temps pour la courbe suivante
    const P = c.path,
      nx = P.next;
    let front = lead;
    if (nx?.give && !laneClear(c, nx.give)) {
      // au bout de la bretelle, on attend un trou sur l'avenue
      const stop = { gap: (1 - P.t) * P.len + GAP0 - 8, v: 0, who: null };
      if (!front || stop.gap < front.gap) front = stop;
    }
    a = accel(c, Math.min(c.spd, P.v), front, nx ? brakeFor(c.cur, nx.v, (1 - P.t) * P.len) : 0);
  } else {
    const d = toBox(c),
      turning = c.turn !== c.dir;
    let vt = c.spd,
      stop = null;
    if (isEtoile(c)) {
      vt = 1.6;
      // on n'entre sur l'anneau que s'il est libre : ceux qui tournent déjà passent d'abord
      if (d < DECIDE && c.ghost <= 0 && c.waitT <= WAIT_MAX && !ringFree(c)) {
        stop = { gap: d + GAP0 - 6, v: 0, who: null };
        if (c.cur < 0.1) c.waitT = (c.waitT || 0) + dt;
      }
    } else if (turning) vt = c.turnV ??= boxPath(c, c.dir, c.turn).v;
    if (!c.box && !isEtoile(c) && d < DECIDE && d > -1) {
      if (c.ghost > 0 || mayEnter(c)) {
        if (d < COMMIT) {
          c.box = boxKey(c);
          c.mv = [c.dir, c.turn];
          c.waitT = 0;
        }
      } else {
        // on attend au bord du carrefour, comme derrière une voiture arrêtée
        stop = { gap: d + GAP0 - 6, v: 0, who: null };
        if (c.cur < 0.1) c.waitT = (c.waitT || 0) + dt;
      }
    }
    const front = stop && (!lead || stop.gap < lead.gap) ? stop : lead;
    a = accel(c, c.spd, front, brakeFor(c.cur, vt, d));
  }
  c.cur = Math.max(0, c.cur + a * dt);
  stuckBehind(c, lead, dt);
  const st = c.cur * dt;
  if (c.path) {
    if (followPath(c, st)) {
      const P = c.path;
      if (P.next) c.path = P.next;
      else if (P.circ) {
        c.circ = P.circ;
        c.path = null;
      } else if (P.ring) joinRing(c, P.ring);
      else if (P.grid) {
        // descendue de la bretelle : de retour dans les rues
        c.path = null;
        planTurn(c);
      } else nextBox(c, P.nd);
    }
  } else {
    const d = c.dir,
      before = toBox(c);
    c.x += DX[d] * st;
    c.y += DY[d] * st;
    c.a = ANG[d];
    if (takeEntry(c, st)) return setMotion(c, a);
    const left = toBox(c);
    if (before > 0 && left <= 0 && !c.box && !isEtoile(c) && c.ghost <= 0) {
      // pas engagée, donc pas son tour, mais arrivée trop vite pour s'arrêter avant : on pile au bord
      c.x += DX[d] * (left - 0.01);
      c.y += DY[d] * (left - 0.01);
      c.cur = 0;
    } else if (left <= 0 && (before > 0 || isEtoile(c))) enterBox(c);
    // tout droit : le carrefour est traversé une fois passé son autre bord
    else if (!isEtoile(c) && left <= -2 * BOX) nextBox(c, d);
  }
  setMotion(c, a);
}
/** Arrivée au bord du carrefour : on s'y engage (en courbe si l'on tourne). */
function enterBox(c) {
  const d = c.dir;
  if (isEtoile(c)) {
    // vers l'anneau : une courbe jusqu'au milieu de la chaussée, un peu plus loin dans le sens giratoire
    c.waitT = 0;
    const th = mergeAt(c.x, c.y),
      q = ringPos(th),
      k = 0.4 * hyp(q.x - c.x, q.y - c.y),
      { left } = circleEntry(q.x, q.y, c.turn);
    c.path = {
      p: curve(c.x, c.y, ANG[d], q.x, q.y, q.a, k, k),
      t: 0,
      v: 1.6,
      circ: { th, left, nd: c.turn },
    };
    return;
  }
  c.box ??= boxKey(c);
  c.mv ??= [d, c.turn];
  if (c.turn !== d) c.path = { ...boxPath(c, d, c.turn), t: 0, nd: c.turn };
}

/* place de l'Étoile */
/** Angle de l'anneau où rejoint une voiture qui entre depuis (x, y). */
const mergeAt = (x, y) => Math.atan2(y - ETOILE_C.y, x - ETOILE_C.x) - 0.6;
const wrap = (a) => ((a % (2 * PI)) + 2 * PI) % (2 * PI);
/** Personne sur l'anneau n'arrive au point où `c` le rejoindrait (on tourne dans le sens où l'angle baisse). */
function ringFree(c) {
  const th = mergeAt(c.x, c.y);
  for (const o of S.cars) {
    if (o === c) continue;
    const oth = o.circ ? o.circ.th : o.path?.circ ? Math.atan2(o.y - ETOILE_C.y, o.x - ETOILE_C.x) : null;
    if (oth === null) continue;
    // en amont de 1 radian (~250 unités) jusqu'à un peu après le point d'entrée
    const up = wrap(oth - th + 0.25);
    if (up < 1.25) return false;
  }
  return true;
}
const ETOILE_SAY = ['PRIORITÉ À DROITE !', 'AVANCE !', 'POUET POUET !', "C'EST MOI QUI PASSE !"];
function updCircle(c, dt) {
  const k = c.circ;
  if (c.ghost > 0) c.ghost -= dt;
  const lead = c.ghost > 0 ? null : probe(c, ringPoints(k.th)),
    a = accel(c, c.spd * 0.85, lead);
  c.cur = Math.max(0, c.cur + a * dt);
  stuckBehind(c, lead, dt);
  if (c.sayT <= 0 && rnd() < 0.004 * dt) {
    c.say = pick(ETOILE_SAY);
    c.sayT = 70;
    sfxNear(c.x, c.y, 500, 'honk', 0.4);
  }
  const step = (c.cur * dt) / RING_R;
  k.th -= step;
  k.left -= step;
  const q = ringPos(k.th);
  c.x = q.x;
  c.y = q.y;
  c.a = q.a;
  setMotion(c, a);
  if (k.left > EXIT_LEAD) return;
  // sortie : une courbe jusqu'à la voie de droite de la rue choisie, sans à-coup
  const nd = k.nd,
    e = exitPoint(nd),
    h = 0.4 * hyp(e.x - c.x, e.y - c.y);
  c.circ = null;
  c.ti = ETOILE.i;
  c.tj = ETOILE.j;
  c.path = { p: curve(c.x, c.y, q.a, e.x, e.y, ANG[nd], h, h), t: 0, v: 1.8, nd };
}

/* bretelles du périph */
const TAKE_ENTRY = 0.35, // part des voitures de l'avenue qui prennent le périph
  TAKE_EXIT = 0.3, // et de celles du périph qui sortent à une porte
  EXITS = PERIPH_RAMPS.filter((r) => r.exit),
  ENTRIES = new Map(
    PERIPH_RAMPS.filter((r) => !r.exit).map((r) => [`${r.start.dir},${r.start.ti},${r.start.tj}`, r]),
  );
/** Longueur d'une courbe, assez précise pour freiner à temps. */
function curveLen(p) {
  let d = 0,
    q = onCurve(p, 0);
  for (let k = 1; k <= 12; k++) {
    const n = onCurve(p, k / 12);
    d += hyp(n.x - q.x, n.y - q.y);
    q = n;
  }
  return d;
}
/** Les courbes d'une bretelle, prêtes à suivre ; end : ce qui se passe au bout (rejoindre l'anneau ou les rues). */
function rampPath(r, end) {
  const slow = turnSpeed(RAMP_R),
    // sortie : on quitte le périph, on longe le talus, on tourne sur l'avenue ; entrée : l'inverse
    plan = r.exit
      ? [{ v: 3.2, sig: 1 }, { v: 2.4 }, { v: slow, sig: 1 }]
      : [{ v: slow, sig: 1 }, { v: 2.6 }, { v: 4, sig: -1, merge: true }];
  let path = null;
  for (let k = r.segs.length - 1; k >= 0; k--) {
    const p = r.segs[k].p;
    path = { p, t: 0, len: curveLen(p), give: r.segs[k].give, ...plan[k], next: path };
  }
  let last = path;
  while (last.next) last = last.next;
  Object.assign(last, end);
  return path;
}
const mod = (v) => ((v % LOOP) + LOOP) % LOOP;
/** Personne sur la voie de l'avenue (débouché g et son cap) n'arrive au bout de la bretelle. */
function laneClear(c, g) {
  for (const o of S.cars) {
    if (o === c || o.low || o.ring) continue;
    const rx = o.x - g.x,
      ry = o.y - g.y,
      along = rx * g.ax + ry * g.ay;
    if (along < -170 || along > 40 || Math.abs(rx * g.ay - ry * g.ax) > LANE) continue;
    // sur la voie juste devant, ou qui arrive dans le bon sens
    if (along > 0 || (o.vx || 0) * g.ax + (o.vy || 0) * g.ay > 0.2) return false;
  }
  return true;
}
/** Voiture du périph qui vient de passer le début d'une bretelle de sortie : la prend-elle ? */
function ringExit(c, s0) {
  const R = c.ring;
  for (const r of EXITS) {
    if (r.ring.dir !== R.dir || r.ring.off !== R.off) continue;
    // la distance jusqu'à la bretelle repasse par zéro : on vient de l'atteindre
    if (mod((r.ring.s - R.s) * R.dir) <= mod((r.ring.s - s0) * R.dir)) continue;
    if (c.ghost > 0 || rnd() >= TAKE_EXIT) return false;
    c.ring = null;
    c.low = false;
    Object.assign(c, r.grid, {
      spd: rand(2.2, 3),
      box: null,
      mv: null,
      waitT: 0,
      stuck: 0,
      turnV: undefined,
    });
    c.path = rampPath(r, { grid: true });
    return true;
  }
  return false;
}
/** Voiture de l'avenue qui arrive à hauteur d'une bretelle d'entrée : la prend-elle ? */
function takeEntry(c, st) {
  const r = ENTRIES.get(`${c.dir},${c.ti},${c.tj}`);
  if (!r || c.box || c.ghost > 0 || c.m.noRing) return false;
  const fx = DX[c.dir],
    fy = DY[c.dir],
    ahead = (r.start.x - c.x) * fx + (r.start.y - c.y) * fy;
  if (ahead > 0 || ahead <= -st || Math.abs((r.start.x - c.x) * fy - (r.start.y - c.y) * fx) > 8)
    return false;
  if (rnd() >= TAKE_ENTRY) return false;
  c.x = r.start.x;
  c.y = r.start.y;
  c.path = rampPath(r, { ring: r.ring });
  return true;
}
/** Au bout de la bretelle : la voiture roule désormais avec celles du périph. */
function joinRing(c, ring) {
  c.path = null;
  c.box = null;
  c.mv = null;
  c.ring = { s: ring.s, dir: ring.dir, off: ring.off, want: ringWant(c.m) };
}

/** Clignotant du côté du prochain virage, dans le dernier demi-pâté avant le carrefour, et pendant le virage. */
function aiSignal(c) {
  if (c.path?.sig !== undefined) return (c.sig = c.path.sig);
  const mv = c.path && !c.path.circ && c.mv;
  if (mv) return (c.sig = isRight(mv[0], mv[1]) ? 1 : mv[1] === (mv[0] + 3) % 4 ? -1 : 0);
  if (c.circ || c.path || isEtoile(c) || toBox(c) > 380) return (c.sig = 0);
  c.sig = c.turn === (c.dir + 1) % 4 ? 1 : c.turn === (c.dir + 3) % 4 ? -1 : 0;
}

function spawnTraffic(P, init, forced, range) {
  const [lo, hi] = range || [init ? 0 : viewR() + 60, 1500];
  for (let t = 0; t < (forced ? 200 : 20); t++) {
    const i = ri(0, NB),
      j = ri(0, NB),
      d = ri(0, 3),
      ni = i + DX[d],
      nj = j + DY[d];
    if (ni < 0 || ni > NB || nj < 0 || nj > NB || segBlocked(i, j, d)) continue;
    const tt = rand(90, 678),
      x = RC(i) + DX[d] * tt - DY[d] * LANE,
      y = RC(j) + DY[d] * tt + DX[d] * LANE;
    const dd = hyp(x - P.x, y - P.y);
    if (dd < lo || dd > hi) continue;
    // pas au milieu de la place de l'Étoile : on n'y entre que par le bord de l'anneau
    if (hyp(x - ETOILE_C.x, y - ETOILE_C.y) < ENTER_ETOILE + 60) continue;
    const model = forced || pick(TRAFFIC),
      gap = 45 + MODELS[model].l / 2;
    if (S.cars.some((c) => Math.abs(c.x - x) < gap + c.m.l / 2 && Math.abs(c.y - y) < gap + c.m.l / 2))
      continue;
    const c = makeCar(model, x, y, ANG[d]);
    Object.assign(c, {
      ai: true,
      driver: true,
      dir: d,
      ti: ni,
      tj: nj,
      spd: rand(2.2, 3),
      box: null,
      waitT: 0,
    });
    c.cur = c.spd;
    planTurn(c);
    S.cars.push(c);
    return c;
  }
}

export { aiSignal, compatible, ringExit, spawnTraffic, updTraffic };
