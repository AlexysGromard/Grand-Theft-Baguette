// Aides chargées dans la page par le serveur de dev : elles partagent les modules du jeu (voir scenes.js).
import { S, cam, player, pp } from '/src/core/state.js';
import { view } from '/src/game/view.js';
import { place, plain, playerState } from './shared.js';

// les messages à l'écran disparaissent vite : on les garde pour les vérifier après coup
const log = [],
  seen = new WeakSet();
let talked = 0;
const note = (o, text) => {
  if (!o || seen.has(o)) return;
  seen.add(o);
  log.push(text);
  if (log.length > 100) log.shift();
};
setInterval(() => {
  for (const t of player.toasts) note(t, t.s);
  note(player.big, player.big && `${player.big.t} : ${player.big.s}`);
  for (const t of player.talk || [])
    if (t.n > talked) {
      talked = t.n;
      log.push(`${t.name} : ${t.text}`);
    }
}, 50);

const load = (path) => import(/* @vite-ignore */ `/${path}`);

/** Exécute une fonction du script dans la page. */
async function run(code, i, arg) {
  const fn = (0, eval)(`(${code})`);
  return plain(await fn({ S, pl: player, i, load, online: false }, arg));
}

/** Ce que ce navigateur sait de son joueur. */
const state = () => ({
  ...playerState(player),
  running: S.running,
  paused: S.paused,
  shop: S.shop?.name ?? null,
  mapOpen: !!S.mapOpen,
  clock: S.clock,
  log: log.slice(-30),
});

/** La caméra saute avec le joueur au lieu de le rattraper. */
function snap(x, y) {
  cam.x = x;
  cam.y = y;
}

/** Téléportation en solo (en ligne, c'est le serveur qui place le joueur). */
function teleport(p) {
  place(player, p);
  snap(p.x, p.y);
}

/** Tourne le joueur et la caméra vers le point (x, y). */
function look(x, y, pitch) {
  const P = pp(),
    a = Math.atan2(y - P.y, x - P.x);
  if (player.car) {
    view.carYaw = a - (view.chaseYaw ?? player.car.a);
    view.idle = 0;
  } else {
    player.a = view.yaw = a;
    view.footIdle = 0;
  }
  if (pitch !== undefined) view.pitch = pitch;
}

export { look, run, snap, state, teleport };
