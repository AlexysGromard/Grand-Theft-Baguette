// Essai du sac : tutoriel, objet en main, roue, geste, boutique (solo, ou à deux en ligne avec « duo »).
import { withGame } from './harness.mjs';

const give = ({ pl }) => {
  pl.inv = { croissant: 2, demi: 1, noir: 1, camembert: 1, grec: 1 };
  pl.money = 500;
  pl.hp = 50;
};
/** La caméra passe devant le personnage, sans le faire tourner. */
const front = (g, i) =>
  g.eval(i, async ({ pl, load }) => {
    const { view } = await load('src/game/view.js');
    Object.assign(view, { yaw: pl.a + Math.PI * 0.8, pitch: 0.08, footIdle: 0 });
  });
const click = async (g, i = 0) => {
  await g.pages[i].mouse.move(640, 360);
  await g.pages[i].mouse.down();
  await g.wait(250);
  await g.pages[i].mouse.up();
};

async function solo(g) {
  const at = await g.sim(async ({ load }) => {
    const { SHOPS } = await load('src/world/places.js');
    const sh = SHOPS.find((s) => s.name.includes('Chez Josiane'));
    const josiane = (await load('src/missions/josiane/index.js')).default;
    return { door: { x: sh.dx, y: sh.dy }, josiane: josiane.at };
  });
  const start = await g.state(0);
  await g.shot(0, '1-tuto-gps');
  await g.teleport(0, at.josiane.x + 20, at.josiane.y + 12);
  await g.look(0, at.josiane.x, at.josiane.y);
  await g.shot(0, '2-josiane');
  await g.press(0, 'e');
  await g.until(async () => (await g.eval(0, ({ pl }) => pl.tutoStep)) === 'buy', { label: 'étape achat' });
  await g.shot(0, '3-tuto-achat', 600);
  await g.teleport(0, at.door.x, at.door.y);
  await g.press(0, 'e');
  await g.until(async () => (await g.state(0)).shop, { label: 'boulangerie' });
  await g.press(0, 'Digit3');
  await g.shot(0, '4-boutique-fly', 120);
  await g.press(0, 'Digit4');
  await g.sim(({ pl }) => (pl.hp = 60));
  await g.pages[0].keyboard.down('Shift');
  await g.press(0, 'Digit4');
  await g.pages[0].keyboard.up('Shift');
  await g.shot(0, '5-boutique-vignette', 150);
  await g.press(0, 'Escape');
  console.log(
    'sortie',
    await g.eval(0, ({ pl }) => ({ held: pl.held, inv: pl.inv, step: pl.tutoStep, hp: pl.hp })),
  );
  await g.teleport(0, start.x, start.y);
  await front(g, 0);
  await g.shot(0, '6-en-main', 700);
  await g.eval(0, ({ pl }) => (pl.held = 'croissant'));
  await g.shot(0, '6b-croissant', 700);
  await click(g);
  await g.shot(0, '7-geste', 400);
  await front(g, 0);
  await g.shot(0, '7b-geste-face', 0);
  await g.until(async () => (await g.eval(0, ({ pl }) => pl.tuto)) === true, { label: 'tutoriel fini' });
  await g.shot(0, '8-fin-tuto', 200);
  await g.sim(give);
  await g.pages[0].keyboard.down('r');
  await g.shot(0, '9-roue', 700);
  await g.pages[0].keyboard.up('r');
  for (const [id, name] of [
    ['demi', 'biere'],
    ['noir', 'cafe'],
    ['camembert', 'camembert'],
    ['grec', 'grec'],
  ]) {
    await g.eval(0, ({ pl }, v) => (pl.held = v), id);
    await front(g, 0);
    await g.shot(0, `10-${name}`, 500);
  }
  await click(g);
  await g.shot(0, '11-grec-geste', 900);
  await g.press(0, 'r');
  console.log('après R', await g.eval(0, ({ pl }) => ({ held: pl.held, weapon: pl.weapon, inv: pl.inv })));
}

async function duo(g) {
  await g.sim(give, 0);
  await g.sim(give, 1);
  const p = await g.serverState(0);
  await g.teleport(1, p.x + 30, p.y);
  await g.press(0, 'r');
  await g.until(async () => (await g.eval(0, ({ pl }) => pl.held)) !== '', { label: 'objet en main' });
  await g.look(1, p.x, p.y, 0.15);
  await g.shot(1, '1-voit-en-main', 800);
  await click(g, 0);
  await g.shot(1, '2-voit-geste', 500);
  await g.until(async () => (await g.serverState(0)).hp === 70, { label: 'croissant mangé' });
  console.log('j1', await g.eval(0, ({ pl }) => ({ inv: pl.inv, hp: pl.hp, eating: pl.eating })));
  console.log('serveur', await g.sim(({ pl }) => ({ inv: pl.inv, held: pl.held })));
  // boutique en ligne : le sac revient du serveur
  const door = await g.sim(async ({ load }) => {
    const { SHOPS } = await load('src/world/places.js');
    const sh = SHOPS.find((s) => s.name.includes('Chez Josiane'));
    return { x: sh.dx, y: sh.dy };
  });
  await g.teleport(0, door.x, door.y);
  await g.press(0, 'e');
  await g.until(async () => (await g.state(0)).shop, { label: 'boulangerie' });
  await g.press(0, 'Digit4');
  await g.shot(0, '3-boutique', 500);
  await g.press(0, 'Escape');
  await g.until(async () => (await g.sim(({ pl }) => pl.held)) === 'chocolatine', {
    label: 'dernier achat en main sur le serveur',
  });
  console.log('j1 tient', await g.eval(0, ({ pl }) => ({ held: pl.held, step: pl.tutoStep })));
}

const which = process.argv[2] || 'solo';
if (which === 'solo') await withGame({ out: 'sac' }, solo);
else await withGame({ online: 2, out: 'sac-duo' }, duo);
