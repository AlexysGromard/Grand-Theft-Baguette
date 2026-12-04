// Test de fumée du serveur de jeu (lancé par la CI sur le conteneur Docker).
// Usage : node tools/smoke-server.mjs http://127.0.0.1:2567 https://origine-autorisee.fr
import http from 'node:http';
import { Callbacks, Client } from '@colyseus/sdk';

const [url = 'http://127.0.0.1:2567', allowed] = process.argv.slice(2);
let failed = 0;
function check(ok, label) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failed++;
}
const post = (path, origin) =>
  fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
    body: '{}',
  });

/** Statut HTTP de la poignée de main WebSocket (101 = acceptée), sans place réservée. */
function upgradeStatus(origin) {
  return new Promise((resolve) => {
    const req = http.request(url + '/paris', {
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
        origin,
      },
    });
    req.on('response', (res) => resolve(res.statusCode));
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on('error', () => resolve(0));
    req.end();
  });
}

// deux joueurs se voient
const a = await new Client(url).joinById('paris', { name: 'Smoke A' });
const b = await new Client(url).joinById('paris', { name: 'Smoke A' });
let seen = null;
Callbacks.get(b).onAdd('players', (p, id) => {
  if (id === a.sessionId) seen = p;
});
a.send('s', { t: 1, x: 5000, y: 5000, a: 0, car: 'clio', color: '#ff0000' });
await new Promise((r) => setTimeout(r, 400));
check(seen?.x === 5000 && seen?.car === 'clio', 'un joueur voit la position et le véhicule de l autre');
check(b.state.players.get(b.sessionId)?.name === 'Smoke A 2', 'pseudo en double renommé');

// personne ne crée de salle par HTTP
for (const m of ['create', 'joinOrCreate', 'join'])
  check((await post(`/matchmake/${m}/paris`)).status >= 400, `méthode ${m} refusée`);

// rien à apprendre sur la page d'accueil (version de Colyseus)
const home = await fetch(url + '/');
check(home.status === 404 && !(await home.text()).includes('Colyseus'), 'page d accueil muette');

// origines
if (allowed) {
  const evil = await post('/matchmake/joinById/paris', 'https://pirate.example');
  check(evil.status === 403, `autre site refusé (${evil.status})`);
  check(!evil.headers.get('access-control-allow-origin'), 'aucune autorisation CORS pour un autre site');
  const ok = await post('/matchmake/joinById/paris', allowed);
  check(
    ok.status === 200 && ok.headers.get('access-control-allow-origin') === allowed,
    'site du jeu accepté (CORS)',
  );
  check(!ok.headers.get('access-control-allow-credentials'), 'pas de cookies autorisés en CORS');
  const bad = await upgradeStatus('https://pirate.example'),
    good = await upgradeStatus(allowed);
  check(bad === 403 && good !== 403, `WebSocket depuis un autre site refusé (${bad}, site du jeu : ${good})`);
}

await a.leave();
await b.leave();
console.log(failed ? `${failed} échec(s)` : 'Serveur de jeu OK');
process.exit(failed ? 1 : 0);
