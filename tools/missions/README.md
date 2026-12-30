# Banc d'essai des missions

`npm run essai` (ou `-- solo`, `-- duo`) joue le début de la Joconde ; images dans `captures/`.
Nouveau script : `node tools/missions/<nom>.mjs`. Chacun ses ports : `ESSAI_PORT`, `ESSAI_SERVER_PORT`
(défaut 5215 et 2615). Navigateur à installer une fois : `npx playwright install chromium --no-shell`.

```js
import { withGame } from './harness.mjs';
await withGame({ online: 2, out: 'ma-mission' }, async (g) => {
  // online: 0 pour le solo
  await g.teleport(0, 1500, 1500); // ou { x, y, low } ; placé par le serveur en ligne
  await g.press(0, 'e'); // press(i, 'KeyW', 2000) maintient la touche
  await g.until(async () => (await g.serverState(0)).mission?.step === 'livrer');
  const donner = ({ pl }, n) => (pl.money = n);
  await g.sim(donner, 0, 5000); // sim(fn, i, arg) : là où la partie est jugée
  await g.look(0, 1600, 1500); // tourne la caméra
  await g.shot(0, 'nom');
  console.log((await g.state(1)).log); // ce que voit le joueur 2, messages compris
});
```

Les fonctions de `sim` et `eval(i, fn, arg)` sont recopiées : pas de variable du script dedans, passer `arg`.
Elles reçoivent `{ S, pl, i, load }` ; `await load('src/world/city.js')` importe un module du jeu.
`sim` s'exécute sur le serveur en ligne (et reçoit aussi `room`), dans la page en solo.
