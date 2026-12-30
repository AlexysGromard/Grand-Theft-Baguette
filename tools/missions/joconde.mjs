// Exemple : le début du casse de la Joconde, en solo puis à deux en ligne (npm run essai).
//   npm run essai            les deux
//   npm run essai -- solo    ou duo
import { withGame } from './harness.mjs';

/** Prend le coup auprès de Rocco, comme un joueur : E devant lui. */
async function accept(g, i, rocco) {
  await g.teleport(i, rocco.x, rocco.y + 20);
  await g.look(i, rocco.x, rocco.y);
  await g.press(i, 'e');
  await g.until(async () => (await g.serverState(i)).heist, { label: 'coup accepté' });
}

async function heist(g) {
  const at = await g.sim(async ({ load }) => {
    const { ROCCO } = await load('src/missions/rocco/spot.js'),
      { HIDEOUT, NIGHT, RUN } = await load('src/world/louvreHeist.js'),
      { JOCONDE, SERVICE_DOOR } = await load('src/world/louvre.js');
    return { rocco: ROCCO, hide: HIDEOUT, stand: JOCONDE.stand, door: SERVICE_DOOR, NIGHT, RUN };
  });
  const heistOf = async (i) => (await g.state(i)).heist;

  await accept(g, 0, at.rocco);
  await g.shot(0, '1-contrat');

  await g.teleport(0, at.hide);
  await g.press(0, 'e');
  await g.until(async () => (await heistOf(0))?.step === at.NIGHT, { label: 'fermeture du musée' });
  await g.look(0, at.hide.x + 100, at.hide.y);
  await g.shot(0, '2-nuit', 1500);

  if (g.count > 1) {
    // un seul voleur : chez Rocco, l'autre voit que c'est pris
    await g.teleport(1, at.rocco.x, at.rocco.y + 20);
    await g.look(1, at.rocco.x, at.rocco.y);
    await g.press(1, 'e');
    await g
      .until(async () => (await g.serverState(1)).log?.some((s) => s.includes('dessus')), {
        label: 'second voleur refusé',
      })
      .catch(() => console.log('  (pas de message de refus vu par le second joueur)'));
    if ((await g.serverState(1)).heist) throw new Error('deux voleurs à la fois');
    await g.shot(1, '3-refus');
  }

  // les rondes ne sont pas le sujet de cet essai
  await g.sim(({ S }) => void (S.peds = S.peds.filter((p) => !p.night)));
  await g.teleport(0, at.stand);
  await g.look(0, at.stand.x, at.stand.y - 40, 0);
  await g.press(0, 'e');
  await g.until(async () => (await heistOf(0))?.art, { label: 'tableau décroché' });
  await g.shot(0, '4-tableau');

  if (g.count > 1) {
    await g.teleport(1, at.stand.x, at.stand.y + 60);
    await g.look(1, at.stand.x, at.stand.y);
    await g.shot(1, '5-complice', 1000);
  }

  await g.teleport(0, at.door);
  await g.press(0, 'e');
  await g.until(async () => (await heistOf(0))?.step === at.RUN, { label: 'sortie du musée' });
  await g.press(0, 'KeyW', 1200); // on marche vers le quai, comme un joueur
  await g.shot(0, '6-fuite', 1000);

  const s = await g.serverState(0);
  console.log(`  ${s.job.label} (${Math.round(s.job.t / 60)} s)`);
}

const modes = process.argv[2] ? [process.argv[2]] : ['solo', 'duo'];
for (const mode of modes) {
  console.log(`Joconde, ${mode}`);
  await withGame({ online: mode === 'duo' ? 2 : 0, out: `joconde-${mode}` }, async (g) => {
    await heist(g);
    console.log(`  réussi, captures dans ${g.dir}`);
  });
}
