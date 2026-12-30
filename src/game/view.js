// Points de vue de la caméra (touche V) et regard à la souris.
// La simulation reste en 2D (x, y) ; la caméra 3D est placée à partir de `yaw` (cap, même convention que
// player.a : atan2(dy, dx)) et `pitch` (inclinaison vers le bas, en radians).
import { pad } from '../core/pad.js';
import { setSetting, settings } from '../core/settings.js';
import { S, mouse, player } from '../core/state.js';
import { PI, angDiff, clamp } from '../core/utils.js';
import { FOLLOW_AFTER, MOUSE_ACTIVE, chaseStep, followStep, movementYaw } from './cameraFollow.js';
import { toast } from './objectives.js';

/**
 * Réglages de chaque vue. dist : recul de la caméra, height : hauteur du point visé (pivot),
 * side : décalage vers l'épaule droite, pitch : inclinaison par défaut, fov : champ de vision.
 */
const VIEWS = {
  foot: [
    { id: 'top', label: 'Vue du dessus' },
    { id: 'shoulder', label: 'Épaule', dist: 48, height: 22, side: 9, pitch: 0.2, fov: 60 },
    { id: 'far', label: 'Épaule éloignée', dist: 92, height: 26, side: 5, pitch: 0.28, fov: 60 },
  ],
  car: [
    { id: 'top', label: 'Vue du dessus' },
    { id: 'chase', label: 'Poursuite', dist: 135, height: 24, side: 0, pitch: 0.2, fov: 60 },
    { id: 'chaseFar', label: 'Poursuite éloignée', dist: 205, height: 30, side: 0, pitch: 0.26, fov: 60 },
    { id: 'hood', label: 'Capot', hood: true, pitch: 0.04, fov: 72 },
  ],
};
// Visée (clic droit maintenu) : la caméra se rapproche par-dessus l'épaule.
const AIM = { dist: 32, height: 24, side: 8, pitch: 0.08, fov: 42 };

const PITCH_MIN = -0.95, // regarder vers le haut
  PITCH_MAX = 1.05; // regarder vers le bas
const RECENTER_AFTER = 75; // frames sans bouger la souris avant que la caméra revienne derrière la voiture
const RECENTER_DRIVING = 50; // pareil en roulant (~0,8 s)

/** État courant de la caméra, lu par le rendu 3D, la minimap et le joueur. */
const view = {
  yaw: 0, // cap de la caméra à pied
  pitch: 0.2,
  chaseYaw: null, // cap de la caméra de poursuite (suit la trajectoire avec retard, voir cameraFollow.js)
  carYaw: 0, // décalage du regard (souris) par rapport à la caméra de poursuite
  carPitch: 0,
  idle: RECENTER_AFTER,
  footIdle: FOLLOW_AFTER, // frames depuis le dernier mouvement de souris, à pied
  move: { yaw: 0, keys: '' }, // repère figé des déplacements (voir cameraFollow.js)
  aiming: false, // clic droit maintenu
  lookBack: false, // C maintenu en voiture
  onTarget: false, // en visée, quelqu'un est sous le viseur
};

const listFor = (inCar) => (inCar ? VIEWS.car : VIEWS.foot);
const settingKey = (inCar) => (inCar ? 'carView' : 'footView');

/** Vue active (objet de VIEWS) selon que le joueur est à pied ou en voiture. */
function currentView() {
  const inCar = !!player.car,
    list = listFor(inCar);
  return list.find((v) => v.id === settings[settingKey(inCar)]) || list[0];
}
const isThirdPerson = () => S.running && currentView().id !== 'top';

function cycleView() {
  const inCar = !!player.car,
    list = listFor(inCar),
    i = list.indexOf(currentView()),
    next = list[(i + 1) % list.length];
  setSetting(settingKey(inCar), next.id);
  if (!inCar && next.id !== 'top') {
    view.yaw = player.a; // on démarre dans le dos du personnage
    view.pitch = next.pitch;
  }
  toast(`🎥 ${next.label}`);
  return next;
}

/** Tourne la caméra de (dyaw, dpitch), en radians. */
function turnView(dyaw, dpitch) {
  if (player.car) {
    view.carYaw += dyaw;
    view.carPitch = clamp(view.carPitch + dpitch, -0.3, 0.6);
    view.idle = 0;
  } else {
    view.yaw += dyaw;
    view.pitch = clamp(view.pitch + dpitch, PITCH_MIN, PITCH_MAX);
    view.footIdle = 0;
  }
}
/** Mouvement de souris (souris capturée) : oriente la caméra. */
function mouseLook(dx, dy) {
  const k = 0.0008 + settings.mouseSens * 0.0044; // sensibilité 0..1 -> 0,0008..0,0052 rad/pixel
  turnView(dx * k, dy * k * (settings.invertY ? -1 : 1));
}
/** Stick droit de la manette (x, y de -1 à 1) : oriente la caméra, plus lentement en visée et sur une cible. */
function padLook(x, y, dt) {
  const aim = !player.car && view.aiming,
    slow = (aim ? 0.5 : 1) * (settings.aimAssist && !player.car && isAiming() && view.onTarget ? 0.45 : 1),
    k = (0.016 + settings.padSens * 0.056) * slow * dt; // 0..1 -> ~55 à ~250 degrés par seconde
  turnView(x * k, y * k * 0.6 * (settings.padInvertY ? -1 : 1));
}

/** Cap de la caméra dans le monde (pour la minimap et les déplacements). */
function viewYaw() {
  const c = player.car;
  if (!c) return view.yaw;
  // la vue capot reste fixée à la voiture ; les autres suivent la trajectoire en douceur
  const base = currentView().hood || view.chaseYaw === null ? c.a : view.chaseYaw;
  return base + view.carYaw + (view.lookBack ? PI : 0);
}

const isAiming = () => view.aiming || (mouse.down && !player.held);

/**
 * Cap de référence des déplacements à pied, pour les touches enfoncées (fwd, strafe).
 * Suit la caméra en direct quand on vise ou qu'on bouge la souris ; sinon il reste figé tant que la
 * combinaison de touches ne change pas, pour que l'auto-suivi de la caméra ne fasse pas tourner en rond.
 */
function moveYaw(fwd, strafe) {
  // au stick, la direction change sans cesse : elle suit toujours la caméra (voir padFollow)
  const live =
    isAiming() || view.footIdle < MOUSE_ACTIVE || !settings.autoCam || !!(pad.drive.x || pad.drive.y);
  return movementYaw(view.move, `${fwd},${strafe}`, view.yaw, live);
}

/**
 * Part de l'auto-suivi au stick : entière vers l'avant, nulle de côté et en arrière, sinon la caméra tournerait
 * avec le personnage et il courrait en rond. Au clavier, c'est le repère figé qui l'évite.
 */
function padFollow() {
  const { x, y } = pad.drive,
    l = Math.hypot(x, y);
  return l ? Math.max(0, -y / l) : 1;
}

/** Appelée à chaque frame : auto-suivi à pied, recentrage en voiture. */
function updView(dt) {
  const c = player.car;
  if (!c) {
    view.footIdle += dt;
    // au clavier : la caméra repasse progressivement dans le dos du personnage quand il marche
    if (settings.autoCam && isThirdPerson() && player.moving && !isAiming() && view.footIdle > FOLLOW_AFTER) {
      view.yaw = followStep(view.yaw, player.a, dt * padFollow());
      const def = currentView().pitch ?? view.pitch;
      view.pitch += (def - view.pitch) * (1 - Math.pow(0.99, dt));
    }
    return;
  }
  view.chaseYaw = view.chaseYaw === null ? c.a : chaseStep(view.chaseYaw, c, c.inSteer || 0, dt);
  view.idle += dt;
  // la caméra revient derrière la voiture quand on ne touche plus la souris (plus tôt et plus vite en
  // roulant) ; tant qu'on bouge la souris, on peut regarder autour de soi, même à pleine vitesse
  const moving = Math.abs(c.fwd) > 3;
  if (view.idle > (moving ? RECENTER_DRIVING : RECENTER_AFTER)) {
    const k = 1 - Math.pow(moving ? 0.94 : 0.96, dt);
    view.carYaw += angDiff(view.carYaw, 0) * k;
    view.carPitch += (0 - view.carPitch) * k;
  }
}

/**
 * Au changement à pied <-> voiture. fromYaw : cap de la caméra juste avant de descendre de voiture,
 * pour que la vue à pied reprenne dans la même direction au lieu de faire un demi-tour.
 */
function onVehicleChange(fromYaw) {
  view.carYaw = view.carPitch = 0;
  view.chaseYaw = player.car ? player.car.a : null;
  view.idle = RECENTER_AFTER;
  view.lookBack = false;
  if (!player.car && fromYaw !== undefined) {
    view.yaw = fromYaw;
    view.pitch = currentView().pitch ?? view.pitch;
  }
}

export {
  AIM,
  currentView,
  cycleView,
  isThirdPerson,
  mouseLook,
  moveYaw,
  onVehicleChange,
  padLook,
  updView,
  view,
  viewYaw,
};
