// Essai à la manette (simulée : le navigateur croit en voir une) : tutoriel, roue du sac, manger, mission lancée,
// E maintenue, véhicule, choix à la croix. Aucune touche du clavier.
//   node tools/missions/manette.mjs
import { withGame } from './harness.mjs';
import { actor, near, waitStep } from './helpers.mjs';

const BUTTONS = 'a b x y lb rb lt rt select start l3 r3 up down left right'.split(' ');

await withGame({ out: 'manette', timeout: 240_000 }, async (g) => {
  await g.eval(0, () => {
    const raw = {
      id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    window.manette = raw;
    navigator.getGamepads = () => [raw, null, null, null];
  });
  const set = (name, down) =>
    g.eval(
      0,
      (_, [i, on]) => void Object.assign(window.manette.buttons[i], { pressed: on, touched: on, value: +on }),
      [BUTTONS.indexOf(name), down],
    );
  const press = async (name, ms = 120) => {
    await set(name, true);
    await g.wait(ms);
    await set(name, false);
    await g.wait(120);
  };
  const stick = (...axes) => g.eval(0, (_, v) => void (window.manette.axes = v), axes);
  const done = (what) => console.log(`  ok : ${what}`);

  const at = await g.sim(async ({ load, S }) => {
    S.clock = 14;
    const { STORIES } = await load('src/missions/registry.js');
    return Object.fromEntries(STORIES.map((s) => [s.id, s.at]));
  });
  const step = () => g.eval(0, ({ pl }) => pl.tutoStep);

  // tutoriel : B parle, RB ouvre la roue du sac, RT mange
  await near(g, 0, { x: at.josiane.x, y: at.josiane.y + 20 });
  await g.look(0, at.josiane.x, at.josiane.y);
  await press('b');
  await g.until(async () => (await step()) === 'buy', { label: 'Josiane parle' });
  await g.shot(0, '1-tutoriel');
  await press('b');
  if ((await g.state(0)).mission) throw new Error('un B de trop a lancé la mission');
  done('tutoriel : B parle, un B de trop ne lance rien');
  await g.sim(({ pl }) => void Object.assign(pl, { inv: { croissant: 1, demi: 1 }, hp: 50 }));
  await set('rb', true);
  await g.wait(600);
  await stick(0, 0, 0, -1);
  await g.shot(0, '2-roue', 300);
  await set('rb', false);
  await stick(0, 0, 0, 0);
  await g.until(() => g.eval(0, ({ pl }) => pl.held), { label: 'objet en main' });
  done('RB et stick droit : objet en main');
  await g.eval(0, ({ pl }) => void (pl.held = 'croissant'));
  await press('rt', 250);
  await g.until(() => g.eval(0, ({ pl }) => pl.tuto), { label: 'croissant mangé' });
  done('RT : croissant mangé, tutoriel fini');

  // mission : B la lance, B maintenu agit, Y monte
  await press('b');
  await g.until(async () => (await g.state(0)).mission?.id === 'j1', { label: 'J1 lancée' });
  await g.shot(0, '3-mission', 600);
  const moby = await g.sim(actor, 0, 'moby');
  // à portée de main : plus loin, B ne prend pas la mobylette
  await g.teleport(0, moby.x, moby.y).catch(() => g.teleport(0, moby.x, moby.y - 24));
  await press('b', 2200);
  await waitStep(g, 'pichon');
  await near(g, 0, { x: moby.x, y: moby.y + 26 });
  await press('y');
  await g.until(async () => (await g.state(0)).car, { label: 'sur la mobylette' });
  const from = (await g.state(0)).car;
  await set('rt', true);
  await g.wait(1500);
  await g.shot(0, '4-mobylette', 0);
  await set('rt', false);
  const to = (await g.state(0)).car;
  if (Math.hypot(to.x - from.x, to.y - from.y) < 60) throw new Error('la mobylette n’avance pas');
  done('B lance et agit, Y monte, RT accélère');

  await g.until(
    async () => {
      await press('y');
      await g.wait(700);
      return !(await g.state(0)).car;
    },
    { label: 'descendu' },
  );

  // choix : la croix répond
  await g.sim(({ pl, S }) => {
    S.runs[0].m.fail('essai');
    Object.assign(pl.story, { cd: {}, done: { ...pl.story.done, a: true, b: true, c: true } });
  });
  await g.wait(1500);
  await near(g, 0, { x: at.dede.x, y: at.dede.y - 20 });
  await press('b');
  await g.until(async () => (await g.state(0)).choice, { label: 'question de Dédé' });
  await g.shot(0, '5-choix', 500);
  await press('left');
  await g.until(async () => !(await g.state(0)).choice, { label: 'réponse à la croix' });
  done('la croix répond au choix');
  console.log(`  ${g.errors.length} erreur(s) de console`);
});
