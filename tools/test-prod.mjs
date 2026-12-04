// Test « comme en production » : build du site, serveur de jeu et nginx en conteneurs, avec les fichiers
// d'exemple nginx du VPS, puis test de fumée à travers nginx.
// Usage : npm run test:prod (démarre, vérifie, laisse tourner) ; npm run test:prod -- stop (arrête tout).
import { spawnSync } from 'node:child_process';

const PORT = process.env.LOCAL_PORT || '8088';
const ORIGIN = `http://localhost:${PORT}`;
const env = {
  ...process.env,
  LOCAL_PORT: PORT,
  ALLOWED_ORIGINS: `${ORIGIN},http://127.0.0.1:${PORT}`,
  PROXY_NETWORK: 'gtb-local',
};
const COMPOSE = ['compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.local.yml'];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (process.argv[2] === 'stop') {
  run('docker', [...COMPOSE, 'down']);
  process.exit(0);
}

run('npm', ['run', 'build']);
run('docker', [...COMPOSE, 'build', '--pull']);
run('docker', [...COMPOSE, 'up', '-d', '--wait']);
run('node', ['tools/smoke-server.mjs', `${ORIGIN}/ws`, ORIGIN]);
console.log(`\nLe jeu tourne comme en production : ${ORIGIN} (plusieurs onglets, « Jouer en ligne »)`);
console.log(`Faux joueurs : GTB_SERVER=${ORIGIN}/ws npm run bot -- 2`);
console.log('Logs : docker logs -f gtb_game  |  Arrêt : npm run test:prod -- stop');
