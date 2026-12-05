// Faux joueur pour tester le multijoueur seul : il se promène en rond près du point de départ, en marchant
// (le serveur refuse qu'il aille plus vite qu'un piéton). Usage : `npm run bot` (serveur lancé), ou
// `npm run bot -- 3` pour trois bots.
import { Client } from '@colyseus/sdk';
import { ROOM, SEND_HZ } from '../src/net/protocol.js';
import { ORIGIN } from '../src/world/layout.js';

const URL = process.env.GTB_SERVER || 'http://127.0.0.1:2567';
const count = Math.max(1, Math.min(9, Number(process.argv[2]) || 1));
// point de départ des joueurs
const CX = 1526 + ORIGIN,
  CY = 1526 + ORIGIN;
const R = 60; // rayon du tour, en unités
const W = 0.04; // vitesse angulaire (rad/s) : ~2,4 unités par seconde, une marche tranquille

for (let i = 0; i < count; i++) {
  const room = await new Client(URL).joinById(ROOM, { name: `Bot ${i + 1}` });
  // la ville et l'état personnel arrivent en continu : le bot les ignore
  for (const type of ['w', 'pos', 'car', 'shop', 'k']) room.onMessage(type, () => {});
  room.onMessage('pi', (n) => room.send('po', n));
  const t0 = performance.now(),
    phase = (i / count) * Math.PI * 2;
  setInterval(() => {
    const now = performance.now(),
      ang = phase + ((now - t0) / 1000) * W;
    room.send('s', {
      t: now,
      x: CX + Math.cos(ang) * R,
      y: CY + Math.sin(ang) * R,
      a: ang + Math.PI / 2,
      weapon: 'fists',
      moving: true,
    });
  }, 1000 / SEND_HZ);
  console.log(`Bot ${i + 1} connecté`);
}
