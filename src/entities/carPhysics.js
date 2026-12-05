// Physique d'une voiture (pure : pas de DOM, testable). Unités : dt = 1 par image à 60 i/s,
// vitesses en unités par image. Conduite arcade : facile à prendre en main, la voiture glisse un peu
// quand on la pousse et se rattrape seule.
import { clamp } from '../core/utils.js';
import { blockAt } from '../world/city.js';

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Réglages communs (les différences entre véhicules viennent de leur modèle : acc, max, turn, grip). */
const TUNE = {
  lowSpeed: 2.5, // en dessous, on braque proportionnellement à la vitesse (pas de rotation à l'arrêt)
  latG: 0.5, // accélération latérale max en virage (x grip) : ~2,5 g, rayon ~8 m à 50 km/h et ~50 m à 130 km/h
  power: 0.27, // échelle de la poussée : 0 à 100 km/h en 3 à 4 s pour une citadine
  launch: 1.2, // poussée au démarrage (x acc x power)
  topEnd: 0.8, // perte de poussée à la vitesse max : il reste 40 %
  brake: 0.013, // décélération au freinage (x vitesse max) : 130 km/h -> 0 en 1,5 s environ
  coast: 0.994, // frein moteur quand on lâche l'accélérateur
  slipStart: 0.4, // glissement latéral toléré avant que les pneus décrochent
  slipFull: 2.4, // glissement où l'adhérence est au plus bas
  slideGrip: 0.45, // adhérence restante en pleine glisse (x grip)
  brakeGrip: 0.8, // freiner allège l'arrière
  throttleGrip: 1.05,
  handbrakeGrip: 0.035,
  hbYaw: 1.9, // rotation au frein à main (x braquage du modèle) : un demi-tour en un peu plus d'une demi-seconde
  slideYawK: 0.1, // inertie de la rotation en glisse (plus petit = la voiture continue de tourner)
  driftGrip: 0.72, // en glisse, accélérer fait encore décrocher l'arrière (drift)
  align: 0.05, // la voiture se remet dans l'axe de sa trajectoire quand on ne braque pas
  sickFrom: 60, // en dessous de cet état (sur 100), le moteur perd de la puissance
  pullFrom: 50, // en dessous, la voiture tire d'un côté
  burnSpeed: 1.5, // burn : frein à main + accélérateur sous cette vitesse
  burnTurn: 0.045, // rotation en burn quand on braque (donut autour du train avant)
  burnLaunch: 0.16, // élan au lâcher du frein à main, moteur monté en régime (x vitesse max), complet en 0,75 s
  wheelieMax: 0.7, // cabrage maximal d'une moto (rad)
  wheelieUp: 0.02,
  wheelieDown: 0.035,
};

/**
 * Effet des dégâts sur la conduite : puissance et vitesse max réduites sous 60 % d'état (jusqu'à -40 %
 * et -25 % pour une épave), et la voiture tire d'un côté sous 50 %. Le côté est tiré une fois pour toutes
 * (c.pull) et remis à zéro par une réparation.
 */
function damageEffect(c) {
  const hp = c.hp ?? 100;
  const sick = clamp(1 - hp / TUNE.sickFrom, 0, 1);
  if (hp >= TUNE.pullFrom) c.pull = 0;
  else if (!c.pull) c.pull = (c.x * 7 + c.y * 13) % 2 < 1 ? -1 : 1; // côté stable pour une même voiture
  return {
    power: 1 - 0.4 * sick,
    max: 1 - 0.25 * sick,
    pull: (c.pull || 0) * clamp(1 - hp / TUNE.pullFrom, 0, 1),
  };
}

/** Vrai sur les pavés des places (intérieur des blocs « place »). */
function onCobbles(b, x, y) {
  return !!b && b.type === 'place' && x > b.in.x0 && x < b.in.x1 && y > b.in.y0 && y < b.in.y1;
}

function carPhysics(c, thr, steer, hb, dt, lift = false) {
  const m = c.m;
  const dmg = damageEffect(c);
  const f0 = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
  const s = Math.abs(f0) / m.max; // vitesse relative 0..1

  // burn : les roues patinent sur place ; en braquant, l'arrière tourne autour du train avant
  c.burn = hb && thr > 0.3 && Math.abs(f0) < TUNE.burnSpeed && m.moto !== 'velo';
  if (c.burn) {
    const r = (m.l || 40) * 0.35,
      px = c.x + Math.cos(c.a) * r,
      py = c.y + Math.sin(c.a) * r;
    c.a += steer * TUNE.burnTurn * dt;
    const k = Math.pow(0.8, dt);
    c.vx *= k;
    c.vy *= k;
    c.x = px - Math.cos(c.a) * r + c.vx * dt;
    c.y = py - Math.sin(c.a) * r + c.vy * dt;
    c.burnT = (c.burnT || 0) + dt;
    c.fwd = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
    c.lat = 0;
    c.thr = thr;
    c.hb = true;
    c.brake = true;
    c.wheelie = 0;
    c.av = 0;
    return;
  }
  // au lâcher du frein à main, le burn se transforme en départ canon
  const launch = !hb && thr > 0 && c.burnT > 12 ? Math.min(c.burnT / 45, 1) * m.max * TUNE.burnLaunch : 0;
  c.burnT = 0;

  // wheeling (motos) : maintenu avec l'accélérateur, la roue avant décolle et ne dirige presque plus
  if (m.moto) {
    const want = lift && thr > 0 && f0 > 0.6,
      w = c.wheelie || 0,
      max = TUNE.wheelieMax * (m.moto === 'velo' ? 0.7 : 1);
    c.wheelie = want ? Math.min(max, w + TUNE.wheelieUp * dt) : Math.max(0, w - TUNE.wheelieDown * dt);
    c.wheelieT = c.wheelie > 0.25 ? (c.wheelieT || 0) + dt : 0;
  }
  const frontGrip = 1 - (c.wheelie || 0) * 1.2;

  // braquage : proportionnel à la vitesse au ralenti, puis limité par ce que les pneus tiennent
  // (rotation max = accélération latérale / vitesse), donc de plus en plus doux en allant vite
  const lowK = clamp(f0 / TUNE.lowSpeed, -1, 1);
  const yawMax = (TUNE.latG * m.grip) / Math.max(Math.abs(f0), 0.1);
  const yaw = Math.min(m.turn * Math.abs(lowK), yawMax) * Math.sign(lowK);
  // frein à main : l'arrière décroche, la voiture pivote bien plus que ce que les pneus permettraient
  // (demi-tour au frein à main). La rotation a de l'inertie en glisse : une voiture lancée en travers
  // continue de tourner, il faut contre-braquer pour la tenir.
  // en travers, la vitesse vers l'avant tombe à zéro : la rotation suit la vitesse totale
  const l0 = -c.vx * Math.sin(c.a) + c.vy * Math.cos(c.a),
    back = f0 < 0 && -f0 > 2 * Math.abs(l0) && Math.abs(c.av || 0) < 0.02 ? -1 : 1, // marche arrière, pas une toupie
    yawHb = m.turn * TUNE.hbYaw * clamp(Math.hypot(c.vx, c.vy) / TUNE.lowSpeed, 0, 1) * back;
  // une voiture abîmée tire d'un côté (jusqu'à ~1/5 du braquage), sans devenir inconduisible
  const yawT = (steer + dmg.pull * 0.2) * (hb ? yawHb : yaw) * Math.max(0.1, frontGrip),
    sliding = hb || Math.abs(c.lat || 0) > TUNE.slipStart * 2;
  c.av = (c.av || 0) + (yawT - (c.av || 0)) * Math.min(1, (sliding ? TUNE.slideYawK : 0.6) * dt);
  c.a += c.av * dt;

  const fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  let fwd = c.vx * fx + c.vy * fy,
    lat = -c.vx * fy + c.vy * fx;

  // sans braquer, le nez revient vers la trajectoire (rattrapage d'une glisse)
  if (!steer && !hb && Math.abs(fwd) > 0.5) {
    const slip = Math.atan2(lat, Math.abs(fwd));
    const da = slip * TUNE.align * Math.sign(fwd) * dt;
    c.a += da;
    const cs = Math.cos(da),
      sn = Math.sin(da);
    [fwd, lat] = [fwd * cs + lat * sn, lat * cs - fwd * sn];
  }

  c.brake = false;
  fwd += launch;
  if (thr > 0) fwd += m.acc * TUNE.power * dmg.power * thr * (TUNE.launch - TUNE.topEnd * s * s) * dt;
  else if (thr < 0) {
    if (fwd > 0.2) {
      fwd -= Math.min(fwd, m.max * TUNE.brake * -thr * dt);
      c.brake = true;
    } else if (fwd > -m.max * 0.38) fwd -= m.acc * TUNE.power * 0.8 * -thr * dt;
  }
  // marche arrière limitée par la poussée, pas par un plafond : après un demi-tour, la voiture qui
  // glisse en arrière garde son élan au lieu de s'arrêter net
  fwd = Math.min(fwd, m.max * dmg.max);
  if (fwd < -m.max * 0.38) fwd *= Math.pow(thr < 0 ? 0.99 : 0.985, dt);
  let drag = thr === 0 ? TUNE.coast : 0.998;
  const b = blockAt(c.x, c.y);
  c.cobbles = onCobbles(b, c.x, c.y);
  if (
    b &&
    (b.type === 'parc' || b.type === 'jardin' || b.type === 'cite') &&
    c.x > b.x0 + 20 &&
    c.x < b.x1 - 20 &&
    c.y > b.y0 + 20 &&
    c.y < b.y1 - 20
  )
    drag *= 0.975;
  fwd *= Math.pow(drag, dt);
  // au pas et sans commande, la voiture finit par s'arrêter au lieu de ramper
  if (thr === 0 && Math.abs(fwd) < 0.25) fwd *= Math.pow(0.85, dt);
  if (hb) {
    fwd *= Math.pow(0.985, dt);
    c.brake = true;
  }

  // adhérence latérale : les pneus tiennent, puis décrochent progressivement au-delà d'une limite
  let grip = m.grip * (1 - (1 - TUNE.slideGrip) * smooth(TUNE.slipStart, TUNE.slipFull, Math.abs(lat)));
  if (c.brake && !hb) grip *= TUNE.brakeGrip;
  else if (thr > 0) grip *= Math.abs(lat) > TUNE.slipStart * 2 ? TUNE.driftGrip : TUNE.throttleGrip;
  if (hb) grip = TUNE.handbrakeGrip;
  lat *= Math.pow(1 - Math.min(grip, 0.9), dt);

  c.vx = fx * fwd - fy * lat;
  c.vy = fy * fwd + fx * lat;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  c.fwd = fwd;
  c.lat = lat;
  c.thr = thr;
  c.hb = !!hb;
}

/**
 * Commandes progressives du joueur au clavier : la direction et l'accélérateur rejoignent leur cible
 * en une fraction de seconde. Le volant revient au centre plus vite qu'il ne braque, et le contre-braquage
 * repart du centre immédiatement.
 */
const INPUT = { steerIn: 0.085, steerOut: 0.16, thrIn: 0.1, thrOut: 0.25 };
/** Réglage « Direction » du menu : multiplie la vitesse à laquelle le volant braque et revient au centre. */
const STEERING = { soft: 0.6, normal: 1, sharp: 1.6 };
function smoothInput(c, thrTarget, steerTarget, dt, steerK = 1) {
  const toward = (v, t, up, down) => {
    if (t !== 0 && Math.sign(t) !== Math.sign(v) && v !== 0) v = 0; // contre-braquage immédiat
    const rate = Math.abs(t) > Math.abs(v) ? up : down;
    return v < t ? Math.min(t, v + rate * dt) : Math.max(t, v - rate * dt);
  };
  c.inSteer = toward(c.inSteer || 0, steerTarget, INPUT.steerIn * steerK, INPUT.steerOut * steerK);
  // freiner doit répondre tout de suite ; seul l'accélérateur monte progressivement
  c.inThr =
    thrTarget < 0 ? thrTarget : toward(Math.max(c.inThr || 0, 0), thrTarget, INPUT.thrIn, INPUT.thrOut);
  return [c.inThr, c.inSteer];
}

/**
 * Régime moteur simulé pour le son : rapports de boîte choisis selon la vitesse, régime 0 (ralenti) à 1
 * (rupteur), charge (accélérateur) lissée. Un passage de rapport fait chuter le régime et couper brièvement les gaz.
 */
const GEARS = [0, 0.16, 0.34, 0.55, 0.78]; // vitesse relative où commence chaque rapport
function updEngine(c, dt) {
  const s = Math.abs(c.fwd || 0) / c.m.max;
  let g = c.gear || 1;
  const n = GEARS.length;
  if (g < n && s > GEARS[g] + 0.02) g++;
  else if (g > 1 && s < GEARS[g - 1] - 0.04) g--;
  if (g !== (c.gear || 1)) c.shift = 8;
  c.gear = g;
  const lo = GEARS[g - 1],
    hi = g < n ? GEARS[g] : 1.45; // dernier rapport long : à vitesse max, le moteur reste à mi-régime
  const inGear = clamp((s - lo) / (hi - lo), 0, 1);
  const target = c.burn ? 0.93 : s < 0.02 ? 0 : 0.25 + 0.75 * inGear;
  // le moteur monte vite en régime et redescend un peu plus lentement
  const k = target > (c.rpm || 0) ? 0.25 : 0.12;
  c.rpm = (c.rpm || 0) + (target - (c.rpm || 0)) * Math.min(1, k * dt);
  if (c.shift > 0) c.shift -= dt;
  const load = c.burn ? 1 : c.shift > 0 ? 0.1 : Math.max(0, c.thr || 0);
  c.load = (c.load || 0) + (load - (c.load || 0)) * Math.min(1, 0.2 * dt);
}

/**
 * Mouvements de caisse pour le rendu : roulis en virage (penche vers l'extérieur), tangage au freinage
 * (le nez plonge) et à l'accélération (il se relève), braquage visible des roues avant et rotation des roues.
 * Ressorts amortis : un léger rebond, sans balancement interminable. Angles en radians.
 */
const BODY = {
  lean: 0.11, // deux-roues : inclinaison vers l'intérieur du virage
  maxLean: 0.45,
  roll: 0.022,
  maxRoll: 0.085,
  pitch: 0.5,
  maxPitch: 0.045,
  spring: 0.09,
  damp: 0.72,
  wheelR: 3.6,
};
function updBody(c, dt) {
  const fwd = c.fwd || 0;
  const yawRate = c.prevA === undefined ? 0 : (c.a - c.prevA) / Math.max(dt, 0.001);
  const accel = c.prevFwd === undefined ? 0 : (fwd - c.prevFwd) / Math.max(dt, 0.001);
  c.prevA = c.a;
  c.prevFwd = fwd;
  const k = c.m.roll || 1;
  // accélération centripète = vitesse x vitesse de rotation ; la caisse penche à l'opposé.
  // Un deux-roues, lui, se couche vers l'intérieur du virage (jusqu'à ~25 degrés).
  const lat = fwd * yawRate * 60;
  const rollT = c.m.scooter
    ? clamp(lat * BODY.lean, -BODY.maxLean, BODY.maxLean)
    : clamp(-lat * BODY.roll * k, -BODY.maxRoll * k, BODY.maxRoll * k);
  const pk = c.m.scooter ? 0.4 : k;
  const pitchT = clamp(accel * BODY.pitch * pk, -BODY.maxPitch * pk, BODY.maxPitch * pk);
  const spring = (v, x, t) => {
    v = (v + (t - x) * BODY.spring * dt) * Math.pow(BODY.damp, dt);
    return [v, x + v * dt];
  };
  [c.rollV, c.roll] = spring(c.rollV || 0, c.roll || 0, rollT);
  [c.pitchV, c.pitch] = spring(c.pitchV || 0, c.pitch || 0, pitchT);
  // braquage des roues avant : la commande du joueur, ou déduit de la rotation pour les autres voitures
  const steer = c.player ? c.inSteer || 0 : clamp(yawRate * 12, -1, 1);
  c.wheelSteer = steer * 0.5;
  c.wheelSpin = ((c.wheelSpin || 0) + ((c.burn ? 2.5 : fwd) * dt) / BODY.wheelR) % (Math.PI * 2);
}

export { BODY, GEARS, STEERING, TUNE, carPhysics, damageEffect, smoothInput, updBody, updEngine };
