// Manette (API Gamepad du navigateur). Elle n'envoie pas d'événements : on lit son état à chaque image, et on le
// traduit en commandes du joueur (pad.drive, lu par game/local.js) ou en actions, comme input.js pour le clavier.
import { H, W } from './core/canvas.js';
import { emit } from './core/events.js';
import {
  fillButtons,
  idle,
  kindOf,
  lookCurve,
  makeRepeat,
  makeTracker,
  pad,
  readPad,
  rumbleFor,
  stickDir,
} from './core/pad.js';
import { settings } from './core/settings.js';
import { S, mouse, player } from './core/state.js';
import { clamp, hyp } from './core/utils.js';
import { WDEF, cycleWeapon, interact } from './entities/player.js';
import { act } from './game/act.js';
import { toast } from './game/objectives.js';
import { cycleView, isThirdPerson, padLook, view } from './game/view.js';
import { boardBoat, toggleCar } from './input.js';
import { isOnline } from './net/client.js';
import { closeMap, mapDown, mapHome, mapPan, mapUp, mapWheel, openMap } from './ui/bigmap.js';
import { CALL, callKey, inCall } from './ui/call.js';
import { setPaused } from './ui/menu.js';
import { menuPad, openMenu, resetFocus } from './ui/padMenu.js';
import { closePhone, openPhone, phoneBack, phoneHandsFree, phoneKey, phoneOpen } from './ui/phone.js';
import { closeWheel, openWheel, pointWheel, releaseWheel, wheelOpen } from './ui/wheel.js';
import { choosePad } from './ui/story.js';

const LONG_MS = 350; // appui long : Select ouvre la carte, croix bas allume les pleins phares
const HANG_MS = 700; // croix du haut maintenue : raccrocher
const RING_MS = 600; // juste après la sonnerie, la croix du haut visait encore le jeu
const TAKEOVER_MS = 500; // la souris et le clavier ne reprennent la main que si la manette se repose un peu

const track = makeTracker(),
  repeat = makeRepeat();
let current = null, // place de la manette utilisée dans navigator.getGamepads()
  where = 'away', // écran que pilote la manette
  usedAt = -Infinity,
  wheelKind = null, // roue ouverte par LB
  okAt = -Infinity, // dernier A donné au téléphone
  busy = new Set(), // manettes dont un bouton était enfoncé à l'image d'avant
  rested = {}, // sticks revenus au centre depuis l'ouverture de la carte
  refused = false; // manette sans disposition standard : on ne le dit qu'une fois

/* ---------- branchement ---------- */

/** Manettes branchées ; aucune si le navigateur n'en gère pas ou si la page n'y a pas droit. */
function connected() {
  try {
    return [...(navigator.getGamepads?.() ?? [])].filter((p) => p && p.connected !== false);
  } catch {
    return [];
  }
}
const pressed = (p) => [...(p.buttons ?? [])].some((b) => b?.pressed);

const REFUSED = "🎮 Cette manette n'est pas reconnue par ton navigateur. Essaie avec Chrome ou Edge.";
/** Manette à lire : on garde la même, et on passe à une autre dès qu'on appuie dessus. */
function choose() {
  const all = connected(),
    ok = all.filter((p) => p.mapping === 'standard'),
    cur = ok.find((p) => p.index === current);
  if (!refused && all.some((p) => p.mapping !== 'standard' && pressed(p))) {
    refused = true;
    if (S.running) toast(REFUSED);
    else if (!pad.on) {
      // les notifications se dessinent sous l'écran titre
      const note = document.getElementById('solonote');
      note.textContent = REFUSED;
      note.classList.add('warn');
    }
  }
  // seulement un nouvel appui : un bouton coincé sur l'autre manette la ferait revenir sans arrêt
  const woke = ok.find((p) => p !== cur && pressed(p) && !busy.has(p.index));
  busy = new Set(ok.filter(pressed).map((p) => p.index));
  return cur && (pressed(cur) || !woke) ? cur : (woke ?? null);
}

/** Textes de la page qui citent des touches : data-pad donne leur version manette. */
function swapTexts() {
  for (const e of document.querySelectorAll('[data-pad]')) {
    e.dataset.keys ??= e.textContent;
    e.textContent = pad.on ? fillButtons(e.dataset.pad) : e.dataset.keys;
  }
}
function setOn(on, kind = pad.kind) {
  if (pad.on === on && pad.kind === kind) return;
  pad.on = on;
  pad.kind = kind;
  document.body.classList.toggle('pad', on);
  if (!on) resetFocus();
  swapTexts();
  emit('padChange');
}
function handBack() {
  if (pad.on && performance.now() - usedAt > TAKEOVER_MS) setOn(false);
}
// en capture : la saisie d'un message garde ses touches pour elle
addEventListener('keydown', handBack, true);
addEventListener('mousedown', handBack, true);
addEventListener('mousemove', (e) => {
  if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) handBack();
});

function lost() {
  const playing = pad.on && S.running && !S.over && (where === 'foot' || where === 'car');
  current = null;
  where = 'away';
  track.update([], 0);
  letGo();
  setOn(false);
  if (S.running) toast('🎮 Manette débranchée');
  if (playing && !isOnline()) setPaused(true);
}

/* ---------- commandes maintenues ---------- */

// état partagé avec la souris (tir, visée, regard derrière) : on n'y touche que lorsque la manette change, pour
// ne pas relâcher un bouton de souris tenu
const held = { fire: false, aim: false, back: false };
function hold(fire, aim, back) {
  if (fire !== held.fire) mouse.down = held.fire = fire;
  if (aim !== held.aim) view.aiming = held.aim = aim;
  if (back !== held.back) view.lookBack = held.back = back;
}
function letGo() {
  pad.drive = idle();
  hold(false, false, false);
  if (wheelKind) closeWheel();
  wheelKind = null;
}

/* ---------- vibrations ---------- */

let felt = null,
  strongUntil = 0,
  strength = 0;
function updRumble(raw, now) {
  const gun = !player.car && !WDEF[player.weapon].melee,
    is = { shake: S.shake, hurtT: S.hurtT, cd: player.cd, gun },
    r = felt && rumbleFor(felt, is);
  felt = is;
  if (!r || !pad.on || !settings.rumble) return;
  const power = Math.max(r.strong, r.weak);
  if (now < strongUntil && power < strength) return; // un tir ne coupe pas la secousse d'une explosion
  strongUntil = now + r.ms;
  strength = power;
  try {
    raw.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: r.ms, strongMagnitude: r.strong, weakMagnitude: r.weak })
      ?.catch?.(() => {}); // page cachée, manette sans moteur : tant pis
  } catch {
    /* type d'effet inconnu du navigateur */
  }
}

/* ---------- en jeu ---------- */

/**
 * Croix du haut : sort et range le téléphone. Un appel arrive à l'improviste et décrocher ouvre le micro : elle
 * seule y répond, les autres boutons restent au jeu.
 */
function phoneButton(now) {
  if (!phoneOpen()) {
    if (track.hit('up')) {
      openPhone();
      track.eat('up');
    }
  } else if (!phoneHandsFree()) return;
  else if (!inCall()) {
    if (track.hit('up')) {
      phoneBack();
      track.eat('up');
    }
  } else if (performance.now() - CALL.since < RING_MS) track.eat('up');
  else if (track.up('up')) {
    if (CALL.state !== 'in') closePhone();
    else if (!CALL.wait) {
      callKey('ArrowLeft');
      callKey('Enter');
    }
  } else if (track.heldFor('up', now) > HANG_MS) {
    track.eat('up');
    callKey('Backspace');
  }
}

/** Téléphone sorti : la croix, A et B sont à lui. Renvoie true tant qu'il les garde. */
function phonePad(now, walking) {
  if (!phoneOpen() || phoneHandsFree()) return false;
  const dir = repeat.step(['up', 'down', 'left', 'right'].find(track.hold) ?? null, now);
  if (dir) phoneKey({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir]);
  // en marchant, A fait courir ; et deux appuis trop proches ne confirment pas un achat
  if (track.hit('a') && !walking && now - okAt > LONG_MS) {
    okAt = now;
    phoneKey('Enter');
  }
  if (track.hit('b')) phoneBack();
  return true;
}

function wheelPad(s, car) {
  // à pied, RB maintenu ouvre le sac (appui bref : arme <-> objet) ; LB la roue des armes ou de la radio
  if (!wheelOpen()) {
    if (track.hit('lb')) wheelKind = car ? 'radio' : 'weapon';
    else if (!car && track.hit('rb')) wheelKind = 'bag';
    else wheelKind = null;
    if (wheelKind) openWheel(wheelKind);
  }
  if (!wheelKind) return;
  if (hyp(s.right.x, s.right.y) > 0.5) pointWheel(s.right.x, s.right.y);
  if (track.hold(wheelKind === 'bag' ? 'rb' : 'lb')) return;
  releaseWheel(wheelKind);
  wheelKind = null;
}

function crossOnFoot() {
  if (track.hit('left')) cycleWeapon(player, -1);
  if (track.hit('right')) cycleWeapon(player, 1);
  if (track.hit('down')) act('beer');
}
function crossInCar(now) {
  if (track.hit('left')) act('signal', -1);
  if (track.hit('right')) act('signal', 1);
  if (track.up('down')) act('lights');
  else if (track.heldFor('down', now) > LONG_MS) {
    track.eat('down');
    act('beam');
  }
}

function playPad(s, now, dt) {
  const car = !!player.car,
    walking = !car && hyp(s.left.x, s.left.y) > 0;
  if (track.hit('start')) return setPaused(true);
  if (track.up('select')) cycleView();
  else if (track.heldFor('select', now) > LONG_MS) {
    closePhone();
    return openMap();
  }
  // choix d'un dialogue : la croix répond, avant les armes et l'ouverture du téléphone ; téléphone sorti, elle
  // reste à lui. En appel, le haut n'est pas une réponse : il décroche et raccroche
  if (!phoneOpen() || phoneHandsFree())
    for (const b of ['left', 'up', 'down', 'right']) if (track.hit(b) && choosePad(b)) track.eat(b);
  phoneButton(now);
  const phone = phonePad(now, walking);
  wheelPad(s, car);
  if (!phone) {
    if (track.hit('b')) interact(player);
    if (car) crossInCar(now);
    else crossOnFoot();
  }
  if (track.hit('y')) toggleCar();
  if (car) {
    if (track.hit('x')) act('signal', 2);
  } else {
    if (track.hit('x') && boardBoat()) track.eat('x');
    if (track.hit('l3') && player.weapon === 'petanque') act('boulMode');
  }

  // une roue ouverte garde le stick droit ; le tir reprend quand elle se ferme
  const free = !wheelOpen(),
    look = free ? lookCurve(s.right) : { x: 0, y: 0 };
  if ((look.x || look.y) && isThirdPerson()) padLook(look.x, look.y, dt);
  hold(free && track.hold(car ? 'l3' : 'rt'), free && !car && track.hold('lt'), car && track.hold('r3'));
  pad.drive = {
    use: !phone && track.hold('b'),
    x: s.left.x,
    y: s.left.y,
    gas: s.rt - s.lt,
    steer: s.steer,
    aimX: free ? s.right.x : 0,
    aimY: free ? s.right.y : 0,
    run: (!phone || walking) && track.hold('a'),
    jump: track.hold('x'),
    brake: track.hold('rb'),
  };
}

/* ---------- carte et plan du métro : le stick gauche mène un curseur ---------- */

function mapPad(s, dt) {
  if (['b', 'select', 'start'].some(track.hit)) return closeMap();
  // un stick encore poussé (on marchait) ne déplace rien tant qu'il n'est pas revenu au centre
  for (const k of ['left', 'right']) rested[k] ||= hyp(s[k].x, s[k].y) < 0.3;
  const still = { x: 0, y: 0 },
    v = rested.left ? lookCurve(s.left) : still,
    r = rested.right ? s.right : still,
    step = Math.min(W, H) * 0.018 * dt,
    x = mouse.x + v.x * step,
    y = mouse.y + v.y * step;
  mouse.x = clamp(x, 0, W);
  mouse.y = clamp(y, 0, H);
  // au bord de l'écran, c'est le plan qui avance
  const px = x - mouse.x + r.x * step,
    py = y - mouse.y + r.y * step;
  if (px || py) mapPan(px, py);
  const zoom = (track.hold('rt') ? s.rt : 0) - (track.hold('lt') ? s.lt : 0);
  if (zoom) mapWheel({ deltaY: -zoom * 14 * dt, deltaMode: 0, ctrlKey: false });
  if (track.hit('a')) {
    mapDown(0);
    mapUp(0);
  } else if (track.hit('x')) mapDown(2);
}

/* ---------- à chaque image ---------- */

/** Écran que pilote la manette. Fenêtre au second plan : elle sert peut-être à un autre jeu, on l'ignore. */
function screenNow() {
  if (!document.hasFocus()) return 'away';
  const m = openMenu();
  if (m) return m.id;
  if (S.mapOpen) return 'map';
  if (!S.running || S.over) return 'none';
  return player.car ? 'car' : 'foot';
}

function updPad(now, dt) {
  const raw = choose();
  if (!raw) {
    if (current !== null) lost();
    return;
  }
  const first = current === null,
    arrived = raw.index !== current;
  current = raw.index;
  const s = readPad(raw, 0.05 + settings.padDead * 0.3, track.down());
  track.update(s.held, now);
  const at = screenNow(),
    playing = at === 'foot' || at === 'car';
  let fresh = arrived || at !== where;
  if (at !== 'away') {
    const used = track.fresh() || hyp(s.left.x, s.left.y) > 0.4 || hyp(s.right.x, s.right.y) > 0.4;
    if (used || track.down().size) usedAt = now;
    if (used) {
      // dans un menu, le premier appui montre seulement ce qui est choisi
      fresh ||= !playing && !pad.on;
      setOn(true, kindOf(raw.id));
    }
  }
  if (first && S.running) toast('🎮 Manette connectée');
  if (fresh) {
    // au volant, on peut garder le pied sur l'accélérateur en sortant d'un menu ; une manette branchée en jeu
    // n'apparaît qu'au premier appui, qui doit servir
    if (!arrived || !playing) track.drop(at === 'car' ? ['lt', 'rt'] : []);
    repeat.hush(stickDir(s.left), now);
    letGo();
    if (!openMenu()) resetFocus();
    rested = {};
    if (at === 'map' && pad.on) mapHome();
    where = at;
  }
  if (!pad.on) {
    // on joue au clavier : un stick usé, posé sur le bureau, ne doit ni marcher ni tourner la caméra
    felt = null;
    return letGo();
  }
  if (playing) {
    updRumble(raw, now);
    return playPad(s, now, dt);
  }
  felt = null;
  if (at === 'map') mapPad(s, dt);
  else if (at !== 'away' && at !== 'none') menuPad(track, repeat, s, now, dt);
}

export { updPad };
