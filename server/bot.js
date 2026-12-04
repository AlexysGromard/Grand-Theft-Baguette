// Faux joueur pour tester le multijoueur seul : il tourne en rond près du point de départ, à pied puis
// en voiture. Usage : `npm run bot` (serveur lancé), ou `npm run bot -- 3` pour trois bots.
import { Client } from '@colyseus/sdk';
import { ROOM, SEND_HZ } from '../src/net/protocol.js';
import { ORIGIN } from '../src/world/layout.js';

const URL = process.env.GTB_SERVER || 'http://127.0.0.1:2567';
const count = Math.max(1, Math.min(9, Number(process.argv[2]) || 1));
// carrefour voisin du point de départ du joueur
const CX = 1526 + ORIGIN + 160,
  CY = 1526 + ORIGIN;

for (let i = 0; i < count; i++) {
  const room = await new Client(URL).joinById(ROOM, { name: `Bot ${i + 1}` });
  const t0 = performance.now(),
    phase = (i / count) * Math.PI * 2;
  setInterval(() => {
    const now = performance.now(),
      s = (now - t0) / 1000,
      inCar = Math.floor(s / 15) % 2 === 1, // 15 s à pied, 15 s en voiture
      w = inCar ? 0.5 : 0.12,
      r = inCar ? 260 : 90,
      ang = phase + s * w;
    room.send('s', {
      t: now,
      x: CX + Math.cos(ang) * r,
      y: CY + Math.sin(ang) * r,
      a: ang + Math.PI / 2,
      car: inCar ? (i % 2 ? 'twingo' : 'deuxcv') : '',
      color: inCar ? '#2d6cdf' : '',
      weapon: ['fists', 'baguette', 'pistol', 'shotgun'][i % 4],
      moving: true,
    });
  }, 1000 / SEND_HZ);
  console.log(`Bot ${i + 1} connecté`);
}
