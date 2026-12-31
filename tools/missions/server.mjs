// Le vrai serveur de jeu, lancé par harness.mjs avec un canal IPC : le banc d'essai lit et modifie la partie
// du serveur (il est le seul à pouvoir déplacer un joueur, le navigateur ne le peut pas).
import { S } from '../../src/core/state.js';
import { ParisRoom } from '../../server/room.js';
import { place, plain, playerState } from './shared.js';

let room;
const onCreate = ParisRoom.prototype.onCreate;
ParisRoom.prototype.onCreate = function (...args) {
  room = this;
  return onCreate.apply(this, args);
};
// le banc d'essai a disparu (même tué) : on ne laisse pas de serveur derrière
process.on('disconnect', () => process.exit(0));
await import('../../server/index.js');

const load = (path) => import(new URL(`../../${path}`, import.meta.url).href);
const find = (name) => [...room.sims].find(([, pl]) => pl.name === name) || [];

async function handle({ op, name, i, code, arg }) {
  const [sid, pl] = find(name);
  if (op === 'has') return !!pl;
  if (!pl) throw new Error(`joueur « ${name} » absent du serveur`);
  if (op === 'state') return playerState(pl);
  if (op === 'place') {
    place(pl, arg);
    const c = pl.car,
      pos = c ? { x: c.x, y: c.y, a: c.a, car: c.id } : { x: pl.x, y: pl.y, z: pl.z, low: pl.low };
    room.clients.find((client) => client.sessionId === sid)?.send('pos', pos);
    return null;
  }
  const fn = (0, eval)(`(${code})`);
  return plain(await fn({ S, pl, i, load, room, online: true }, arg));
}

process.on('message', async (m) => {
  try {
    process.send({ id: m.id, value: await handle(m) });
  } catch (err) {
    process.send({ id: m.id, error: err.stack || String(err) });
  }
});
process.send({ ready: true });
