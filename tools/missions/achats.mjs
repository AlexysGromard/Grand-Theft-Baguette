// Essai des achats à deux en ligne : même boutique au même moment, refus sans débit, tenue et gestes vus par l'autre.
//   node tools/missions/achats.mjs
import { withGame } from './harness.mjs';

const door = async ({ load }, kind) => {
  const { SHOPS } = await load('src/world/places.js'),
    sh = SHOPS.find((s) => s.kind === kind);
  return { x: sh.dx, y: sh.dy, low: !!sh.low, along: sh.side === 'N' || sh.side === 'S' ? [12, 0] : [0, 12] };
};
const purse = ({ pl }) => ({ money: pl.money, bank: pl.bank, inv: { ...pl.inv }, wanted: pl.wanted });
const seen = async ({ load }) => {
  const { remoteBodies } = await load('src/net/client.js'),
    r = remoteBodies()[0];
  return r && { look: r.outfit, emote: r.emote };
};
const check = (ok, what) => {
  console.log(`  ${ok ? 'ok' : 'ÉCHEC'} : ${what}`);
  if (!ok) process.exitCode = 1;
};

await withGame({ online: 2, out: 'achats-duo', timeout: 400_000 }, async (g) => {
  const reset = (money = 1000) =>
    Promise.all(
      [0, 1].map((i) =>
        g.sim(
          ({ pl, S }, m) => {
            Object.assign(pl, { money: m, bank: 0, wanted: 0, hp: 50, armor: 0, inv: {}, tuto: true });
            Object.assign(S, { event: null, day: 3 });
          },
          i,
          money,
        ),
      ),
    );
  const enter = async (kind, who = [0, 1]) => {
    const { along, ...at } = await g.sim(door, 0, kind);
    for (const i of who) await g.teleport(i, { ...at, x: at.x + i * along[0], y: at.y + i * along[1] });
    for (const i of who) {
      await g.press(i, 'e');
      await g.until(async () => (await g.state(i)).shop, { label: `${kind} ouverte pour j${i + 1}` });
    }
  };
  const item = (i, text) => g.pages[i].locator('#slist button').filter({ hasText: text }).first();
  const quit = async (i) => {
    if ((await g.state(i)).shop) await g.press(i, 'Escape');
  };

  // les deux achètent la même chose au même moment : chacun paie et reçoit la sienne, une seule fois
  await reset();
  await enter('boulangerie');
  await Promise.all([0, 1].map((i) => item(i, 'roissant').click()));
  await g.wait(800);
  await g.shot(0, '1-boulangerie', 0);
  const two = await Promise.all([0, 1].map((i) => g.sim(purse, i)));
  check(
    two.every((p) => p.inv.croissant === 1 && p.money < 1000 && p.money > 990),
    `un croissant chacun, payé une fois (${two.map((p) => p.money).join(' et ')} €)`,
  );
  await Promise.all([0, 1].map(quit));

  // sans le sou : l'article est grisé, rien n'est donné
  await reset(0);
  await enter('boulangerie', [1]);
  check(await item(1, 'roissant').isDisabled(), 'sans argent, l’article est grisé');
  await quit(1);

  // une arme achetée par l'un n'arrive pas chez l'autre
  await reset(20_000);
  await enter('armurerie');
  await g.pages[0].locator('#shop .tab').filter({ hasText: 'Protection' }).click();
  await item(0, 'Gilet pare-balles').click();
  await g.wait(800);
  const armor = await Promise.all([0, 1].map((i) => g.sim(({ pl }) => pl.armor, i)));
  check(armor[0] > 0 && armor[1] === 0, `gilet pour un seul joueur (${armor.join(' et ')})`);
  await Promise.all([0, 1].map(quit));

  // la tenue se voit chez l'autre
  await reset();
  await enter('fripes', [0]);
  await item(0, 'Gilet jaune').click();
  await g.wait(800);
  await quit(0);
  const p = await g.serverState(0);
  await g.teleport(1, p.x + 50, p.y + 30).catch(() => g.teleport(1, p.x - 50, p.y + 30));
  await g.look(1, p.x, p.y, 0.15);
  await g.shot(1, '2-tenue', 800);
  check((await g.eval(1, seen))?.look === 'gilet', 'la nouvelle tenue est vue par l’autre joueur');

  // tournée générale : une étoile de moins, et l'autre voit le verre levé
  await reset();
  await enter('cafe', [0]);
  const bar = await g.serverState(0);
  await g.teleport(1, bar.x + 60, bar.y - 20).catch(() => g.teleport(1, bar.x - 60, bar.y - 20));
  await g.look(1, bar.x, bar.y, 0.15);
  await g.sim(({ pl, S }) => {
    pl.wanted = 1;
    S.peds = S.peds.filter((q) => q.type !== 'cop');
  });
  await g.wait(400);
  await item(0, 'plaît').click(); // sans le mot magique, le serveur n'entend rien
  await g.wait(400);
  await item(0, 'Tournée').click();
  await g.until(async () => (await g.eval(1, seen))?.emote === 'toast', {
    label: 'verre levé vu par j2',
    timeout: 4000,
  });
  await g.shot(1, '3-tournee', 300);
  check((await g.sim(({ pl }) => pl.wanted)) === 0, 'tournée générale : une étoile de moins');
  await quit(0);
  console.log(`  ${g.errors.length} erreur(s) de console`);
});
