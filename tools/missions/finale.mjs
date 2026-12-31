// Essai de la finale « 14 Juillet » : toute la partie, en solo puis à deux en ligne (captures dans captures/).
//   node tools/missions/finale.mjs            les deux
//   node tools/missions/finale.mjs solo       ou duo
// La téléportation et les coups de pouce (bateau avancé, ennemis abattus d'un coup) prouvent l'enchaînement des
// étapes et ce que chacun voit, pas que c'est jouable : distances, temps et dégâts se jugent à la main.
import { withGame } from './harness.mjs';

const stepOf = async (g, i = 0) => (await g.serverState(i)).mission?.step;
const waitStep = (g, step, i = 0, timeout = 20_000) =>
  g.until(async () => (await stepOf(g, i)) === step, { label: `étape ${step}`, timeout });

/** Ouvre la finale : une mission faite par histoire (les quatre ne sont pas sur cette branche). */
const unlock = async ({ S, pl, load }) => {
  const { STORIES } = await load('src/missions/registry.js');
  for (const s of STORIES) {
    if (!s.missions.length) s.missions = [{ id: `x${s.id}`, title: 'x', steps: {} }];
    pl.story.done[s.missions[0].id] = true;
  }
  Object.assign(pl.story.flags, { josiane: 'claque', gege: 'sauve', kevin: 'battu', toile: 'louvre' });
  pl.money = Math.max(pl.money, 1000);
  return !!S;
};

/** Le bateau de l'étape, amené au milieu de Paris ; renvoie où l'attendre sur le quai bas. */
const bringBoat = async ({ S, load }, x) => {
  const { BOATS } = await load('src/systems/boats.js'),
    { PATH, fromWall } = await load('src/world/quais.js'),
    run = S.runs[0],
    b = BOATS[run.vars.boat];
  b.x = x;
  run.vars.s.track.left = Infinity;
  if (run.vars.s.left0) run.vars.s.left0 = Infinity;
  return { x: b.x, y: fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid), low: true, by: b.y };
};
const actor = ({ S }, key) => {
  const e = S.peds.find((p) => p.actor?.key === key && !p.remove) || S.cars.find((c) => c.actor?.key === key);
  return e && { x: e.x, y: e.y };
};
const kill = ({ S, pl }, prefix) => {
  for (const p of S.peds)
    if (p.actor?.key.startsWith(prefix) && p.actor.role === 'foe' && p.hp > 0)
      p.actor.hit(p, 999, 0, 0, 'player', 0, pl);
};
/** Les fourgons arrivent tout de suite près du meneur. */
const vansHere = ({ S, pl }, prefix) => {
  S.cars
    .filter((c) => c.actor?.key.startsWith(prefix))
    .forEach((c, k) => {
      Object.assign(c, { x: pl.x + 140, y: pl.y + (k ? 90 : -90), vx: 0, vy: 0, fwd: 0 });
      c.actor.mode = 'parked';
    });
};
const deployed = ({ S }, prefix) =>
  S.cars.filter((c) => c.actor?.key.startsWith(prefix)).every((c) => !c.actor.troop);
const calm = ({ S }) => {
  for (const p of S.players) Object.assign(p, { hp: 100, wanted: 0 });
};

/** Téléportation à côté de p : une voiture garée ou un banc peut occuper la place, on essaie à côté. */
async function near(g, i, p) {
  for (const [dx, dy] of [
    [0, 0],
    [0, -50],
    [0, 50],
    [-60, -50],
    [60, 50],
    [0, -100],
  ])
    try {
      return await g.teleport(i, { ...p, x: p.x + dx, y: p.y + dy });
    } catch {
      // place prise : la suivante
    }
  throw new Error(`aucune place libre près de ${Math.round(p.x)}, ${Math.round(p.y)}`);
}

async function finale(g) {
  const two = g.count > 1;
  await g.sim(unlock, 0);
  if (two) await g.sim(unlock, 1);
  if (g.online) await g.eval(0, unlock); // la page aussi, pour les marqueurs de carte
  const at = await g.sim(async ({ load }) => (await load('src/missions/finale/spot.js')).FINALE_AT);

  await g.teleport(0, at.x, at.y + 30);
  await g.look(0, at.x, at.y - 200);
  await g.press(0, 'e');
  await waitStep(g, 'bande');
  if (two) {
    await g.teleport(1, at.x + 30, at.y + 30);
    await g.until(() => g.sim(({ pl }) => !!pl.invite, 1), { label: 'invitation' });
    await g.press(1, 'e');
    await g.until(async () => (await stepOf(g, 1)) === 'bande', { label: 'équipier dans l’équipe' });
  }
  await g.shot(0, '1-bande', 1500);

  await g.press(0, 'e', 2000);
  await g.until(async () => (await g.state(0)).choice, { label: 'choix des renforts' });
  await g.shot(0, '2-renforts');
  await g.press(0, 'Digit2'); // Josiane et Dédé
  await waitStep(g, 'entree');
  await g.press(0, 'Digit1'); // en invité
  await waitStep(g, 'embarquer');
  const quay = await g.sim(bringBoat, 0, 4400);
  await g.teleport(0, quay);
  await g.look(0, quay.x, quay.by);
  await g.shot(0, '3-quai-en-costard', 800);
  // la péniche a avancé pendant la capture : on se replace à sa hauteur, puis on saute
  await g.teleport(0, await g.sim(bringBoat, 0, 4400));
  await g.press(0, 'Space');
  await waitStep(g, 'gala');
  const v = await g.sim(actor, 0, 'vasselin');
  await g.look(0, v.x, v.y);
  await g.shot(0, '4-gala', 600);
  if (two) {
    await g.teleport(1, { ...quay, x: quay.x + 300 });
    await g.look(1, v.x, v.y);
    await g.shot(1, '4-gala-vu-du-quai', 600);
  }

  // à côté du maire, E maintenue (on marche avec la péniche)
  // déjà à bord (pl.boat) : on marche sur le pont jusqu'au maire, dans la page qui décide de sa position
  const v2 = await g.sim(actor, 0, 'vasselin');
  await g.eval(0, ({ pl }, p) => Object.assign(pl, { x: p.x + 14, y: p.y }), v2);
  await g.press(0, 'e', 3000);
  await waitStep(g, 'rocco');
  await g.shot(0, '5-coupure');

  const sc = await g.sim(actor, 0, 'fuyard');
  await g.eval(0, ({ pl }) => void (pl.boat = null));
  await near(g, 0, { x: sc.x - 150, y: sc.y });
  await g.look(0, sc.x, sc.y);
  await g.shot(0, '6-rocco-scooter', 800);
  await g.sim(({ S }) => {
    const c = S.cars.find((q) => q.actor?.key === 'fuyard');
    if (c) c.hp = 5;
  });
  await g.until(async () => (await g.serverState(0)).mission?.text === 'Reprends le contrat à Rocco', {
    label: 'Rocco couché',
  });
  const r = await g.sim(actor, 0, 'rocco');
  await near(g, 0, { x: r.x + 14, y: r.y });
  await g.press(0, 'e', 700);
  await waitStep(g, 'vague');
  if (two) await near(g, 1, { x: r.x + 40, y: r.y + 20 });

  await g.sim(calm);
  await g.sim(vansHere, 0, 'vig');
  await g.until(() => g.sim(deployed, 0, 'vig'), { label: 'vigiles descendus', timeout: 20_000 });
  const vig = await g.sim(actor, 0, 'vig0');
  await g.look(0, vig.x, vig.y);
  await g.shot(0, '7-vigiles-farine', 600);
  if (two) await g.shot(1, '7-vigiles-vus-par-j2', 0);
  await g.sim(kill, 0, 'vig');
  await g.until(async () => (await g.serverState(0)).mission?.text?.includes('CRS'), { label: 'CRS' });
  await g.sim(calm);
  await g.sim(vansHere, 0, 'crs');
  await g.until(() => g.sim(deployed, 0, 'crs'), { label: 'CRS descendus', timeout: 20_000 });
  await g.shot(0, '8-crs', 400);
  await g.sim(kill, 0, 'crs');
  await waitStep(g, 'fuite');

  await g.sim(calm);
  const car = await g.sim(actor, 0, 'berline');
  await g.look(0, car.x, car.y);
  await g.shot(0, '9-berline', 800);
  await g.sim(({ S }) => {
    const c = S.cars.find((q) => q.actor?.key === 'berline');
    if (c) c.hp = 50;
  });
  await waitStep(g, 'bateau');
  const quay2 = await g.sim(bringBoat, 0, 5000);
  await g.teleport(0, quay2);
  await g.look(0, quay2.x, quay2.by);
  await g.shot(0, '10-bateau-mouche', 800);
  await g.sim(bringBoat, 0, 5000);
  await g.sim(kill, 0, 'garde');
  await waitStep(g, 'mallette');
  const t = (await g.serverState(0)).mission.target;
  await g.teleport(0, { x: t.x, y: t.y, low: true });
  await g.press(0, 'e', 1000);
  await waitStep(g, 'final');

  await g.sim(calm);
  await g.teleport(0, at.x, at.y + 30);
  if (two) await g.teleport(1, at.x + 40, at.y + 40);
  await g.look(0, at.x, at.y - 200);
  await g.press(0, 'e', 700);
  await g.until(async () => (await g.state(0)).choice, { label: 'choix final' });
  await g.shot(0, '11-choix-final');
  await g.press(0, 'Digit1'); // brûler
  await waitStep(g, 'feu');
  const show = await g.sim(async ({ load }) => {
    const { BRIDGES, SEINE_ROW } = await load('src/world/seine.js'),
      { RC } = await load('src/world/layout.js');
    return { x: BRIDGES.find((b) => b.kind === 'iena').x, y: (RC(SEINE_ROW) + RC(SEINE_ROW + 1)) / 2 };
  });
  await g.look(0, show.x, show.y, -0.6);
  if (two) await g.look(1, show.x, show.y, -0.6);
  await g.shot(0, '12-bouquet', 5000);
  if (two) await g.shot(1, '12-bouquet', 0);
  await g.until(async () => !(await g.serverState(0)).mission, {
    label: 'fin de la finale',
    timeout: 20_000,
  });
  const s = await g.serverState(0);
  console.log(
    `  ${(await g.state(0)).log.filter((l) => l.includes('RÉUSSIE') || l.includes('✅')).join(' | ')}`,
  );
  console.log(`  drapeau : ${s.story.flags.contrat}, délai : ${Math.round(s.story.cd.f / 3600)} min`);
  if (two) console.log(`  équipier : ${(await g.state(1)).log.filter((l) => l.includes('✅')).join(' | ')}`);
}

const modes = process.argv[2] ? [process.argv[2]] : ['solo', 'duo'];
for (const mode of modes) {
  console.log(`Finale, ${mode}`);
  await withGame({ online: mode === 'duo' ? 2 : 0, out: `finale-${mode}`, timeout: 600_000 }, async (g) => {
    await finale(g);
    console.log(`  réussi, captures dans ${g.dir}`);
  });
}
