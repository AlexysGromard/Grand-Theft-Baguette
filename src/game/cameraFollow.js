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

export { FOLLOW_AFTER, MOUSE_ACTIVE, followStep, movementYaw };
