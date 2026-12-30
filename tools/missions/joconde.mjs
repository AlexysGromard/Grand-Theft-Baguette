// Exemple : le début du casse de la Joconde, en solo puis à deux en ligne (npm run essai).
//   npm run essai            les deux
//   npm run essai -- solo    ou duo
import { withGame } from './harness.mjs';

/** Accepte le coup à la billetterie, comme un joueur : E, puis le troisième article. */
async function accept(g, i, tickets) {
  await g.teleport(i, tickets.x, tickets.y);
  await g.look(i, tickets.x, tickets.y - 40);
  await g.press(i, 'e');
  await g.until(async () => (await g.state(i)).shop, { label: 'billetterie ouverte' });
  await g.press(i, 'Digit3');
  await g.until(async () => (await g.serverState(i)).heist, { label: 'coup accepté' });
  if ((await g.state(i)).shop) await g.press(i, 'Escape');
}

async function heist(g) {
  const at = await g.sim(async ({ load }) => {
    const { LOUVRE } = await load('src/world/city.js'),
      { HIDEOUT, NIGHT, RUN } = await load('src/world/louvreHeist.js'),
      { JOCONDE, SERVICE_DOOR } = await load('src/world/louvre.js');
    return { tickets: LOUVRE.tickets, hide: HIDEOUT, stand: JOCONDE.stand, door: SERVICE_DOOR, NIGHT, RUN };
  });
  const heistOf = async (i) => (await g.state(i)).heist;

  await accept(g, 0, at.tickets);
  if (g.count > 1) await accept(g, 1, at.tickets);
  await g.shot(0, '1-contrat');

  await g.teleport(0, at.hide);
  await g.press(0, 'e');
  await g.until(async () => (await heistOf(0))?.step === at.NIGHT, { label: 'fermeture du musée' });
  await g.look(0, at.hide.x + 100, at.hide.y);
  await g.shot(0, '2-nuit', 1500);

  if (g.count > 1) {
    await g.teleport(1, at.hide.x + 20, at.hide.y);
    await g.press(1, 'e');
    await g.until(async () => (await g.state(1)).log.some((s) => s.includes('déjà')), {
      label: 'second voleur refusé',
    });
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
