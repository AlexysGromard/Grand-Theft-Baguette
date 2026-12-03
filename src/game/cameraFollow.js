// Caméra qui suit le personnage quand on joue au clavier (pur : pas de DOM, testable).
//
// Les déplacements sont relatifs à la caméra. Si la caméra tournait pendant qu'on maintient « reculer »,
// la direction de « reculer » tournerait avec elle et le personnage courrait en rond. On fige donc le
// repère des déplacements tant que les mêmes touches restent enfoncées : le personnage court tout droit
// et la caméra a le temps de repasser dans son dos.
import { angDiff } from '../core/utils.js';

const FOLLOW_AFTER = 60; // frames sans bouger la souris avant que la caméra suive (~1 s)
const MOUSE_ACTIVE = 20; // frames : la souris vient de bouger, les déplacements suivent la caméra en direct
const FOLLOW_RATE = 0.985; // par frame : la caméra rattrape ~1,5 % de l'écart (demi-tour en ~1 s)

/** Rapproche progressivement le cap de la caméra du cap visé (en tenant compte du passage à ±π). */
function followStep(yaw, targetYaw, dt, rate = FOLLOW_RATE) {
  return yaw + angDiff(yaw, targetYaw) * (1 - Math.pow(rate, dt));
}

/**
 * Repère des déplacements. `frame` garde l'état entre deux frames ({ yaw, keys }).
 * keys : combinaison de touches enfoncées ; live : vrai quand le repère doit suivre la caméra en direct
 * (visée, souris en mouvement). On reprend le cap de la caméra dès que la combinaison change.
 */
function movementYaw(frame, keys, camYaw, live) {
  if (live || keys !== frame.keys) frame.yaw = camYaw;
  frame.keys = keys;
  return frame.yaw;
}

/*
 * Caméra de poursuite en voiture. Attachée au nez de la voiture, elle faisait pivoter tout l'écran à
 * chaque coup de frein à main : c'est le monde qui tournait, pas la voiture, et ça donne la nausée.
 * Elle suit maintenant la trajectoire avec un léger retard et une vitesse de rotation plafonnée :
 * on voit la voiture tourner et glisser devant soi.
 */
const CHASE = {
  rate: 0.9, // par frame : part de l'écart conservée (rattrapage en ~0,3 s)
  maxTurn: 0.028, // rad par frame : ~96 degrés par seconde au plus
  lead: 0.1, // anticipation du côté où l'on braque (rad, à pleine vitesse)
  travel: 1.5, // vitesse au-delà de laquelle on suit la trajectoire plutôt que le nez
};

/** Cap visé par la caméra de poursuite : la direction du mouvement en roulant, le nez à l'arrêt ou en marche arrière. */
function chaseTarget(c, steer) {
  const speed = Math.hypot(c.vx, c.vy);
  if (speed < CHASE.travel || (c.fwd || 0) < 0.5) return c.a;
  const k = Math.min(1, (speed - CHASE.travel) / 2); // transition douce entre nez et trajectoire
  const travel = Math.atan2(c.vy, c.vx);
  const base = c.a + angDiff(c.a, travel) * k;
  return base + steer * CHASE.lead * Math.min(1, speed / 6);
}

/** Un pas de la caméra de poursuite vers sa cible, avec rotation plafonnée. */
function chaseStep(yaw, c, steer, dt) {
  let step = angDiff(yaw, chaseTarget(c, steer)) * (1 - Math.pow(CHASE.rate, dt));
  const max = CHASE.maxTurn * dt;
  if (step > max) step = max;
  else if (step < -max) step = -max;
  return yaw + step;
}

export { CHASE, FOLLOW_AFTER, MOUSE_ACTIVE, chaseStep, chaseTarget, followStep, movementYaw };
