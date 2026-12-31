// Failles d'argent (#153) : ce qui rapportait sans limite, ou en se déconnectant au bon moment.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, SHOPS, shops, setRandom;
beforeEach(async () => {
  vi.resetModules();
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ SHOPS } = await import('../src/world/places.js'));
  shops = await import('../src/systems/shops.js');
  ({ setRandom } = await import('../src/core/utils.js'));
});
const at = (pl, kind) => {
  const sh = SHOPS.find((s) => s.kind === kind);
  pl.x = sh.dx;
  pl.y = sh.dy;
  return sh;
};
const item = (pl, kind, label) => shops.shopItems(pl, kind).findIndex((it) => it.l.includes(label));
/** Monte `pl` dans une voiture neuve du modèle `model`, posée à ses pieds. */
async function drive(pl, model, extra = {}) {
  const { makeCar } = await import('../src/entities/vehicles.js');
  const c = Object.assign(makeCar(model, pl.x, pl.y, 0), extra);
  S.cars.push(c);
  c.player = pl;
  c.driver = true;
  pl.car = c;
  return c;
}

describe("failles d'argent", { timeout: 30_000 }, () => {
  it('la galette des rois rapporte en moyenne moins que son prix', () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'boulangerie'),
      i = item(pl, 'boulangerie', 'Galette'),
      cost = shops.costOf(shops.shopItems(pl, 'boulangerie')[i], 'boulangerie').ttc;
    pl.money = 100;
    setRandom(() => 0); // la fève à coup sûr
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    const win = pl.money - 100 + cost;
    expect(win).toBeGreaterThan(0);
    expect(win / 6).toBeLessThan(cost);
    setRandom();
  });

  it("on ne conteste qu'une amende reçue, une seule fois", async () => {
    const { flashed } = await import('../src/game/objectives.js');
    const pl = world.addPlayer(),
      sh = at(pl, 'prefecture'),
      i = item(pl, 'prefecture', 'Contester');
    pl.money = 1000;
    const r = shops.purchase(pl, sh, i);
    expect(r.ok).toBe(false);
    expect(pl.money).toBe(1000); // rien payé
    flashed(pl, 130, 110);
    const afterFine = pl.money;
    expect(pl.fine).toBe(135);
    setRandom(() => 0); // recours accepté
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    expect(pl.money).toBeCloseTo(afterFine + 135 - 20, 2);
    expect(shops.purchase(pl, sh, i).ok).toBe(false); // déjà contestée
    setRandom();
  });

  it('le garage ne rachète ni un véhicule prêté ou loué, ni un engin sans prix', async () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'garage'),
      i = shops.shopItems(pl, 'garage').findIndex((it) => it.price);
    pl.money = 0;
    await drive(pl, 'master', { owner: pl, loan: true });
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    pl.car = null;
    await drive(pl, 'velib');
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    expect(pl.money).toBe(0);
  });

  it('une voiture volée se revend bien moins cher que la sienne, et moins que le convoyage', async () => {
    const { convoyPay } = await import('../src/systems/jobPay.js');
    const { MODELS } = await import('../src/entities/vehicles.js');
    const pl = world.addPlayer(),
      other = world.addPlayer(),
      sh = at(pl, 'garage'),
      i = shops.shopItems(pl, 'garage').findIndex((it) => it.price);
    pl.money = 0;
    await drive(pl, 'p911');
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    const stolen = pl.money;
    expect(stolen).toBeLessThan(convoyPay(MODELS.p911.price, 100));
    pl.money = 0;
    pl.cars.push('p911');
    await drive(pl, 'p911', { owner: pl });
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    expect(pl.money).toBeGreaterThan(stolen * 2);
    expect(pl.cars).not.toContain('p911');
    expect(other.money).toBe(300);
  });

  it('le garage ne rachète pas une voiture volée après l’autre', async () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'garage'),
      i = shops.shopItems(pl, 'garage').findIndex((it) => it.price);
    pl.money = 0;
    await drive(pl, 'clio');
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    const once = pl.money;
    await drive(pl, 'clio');
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    expect(pl.money).toBe(once);
    // ses propres voitures, elles, se revendent quand on veut
    pl.cars.push('p911');
    await drive(pl, 'p911', { owner: pl });
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    // le délai passe avec le temps de jeu, et survit à un rechargement
    const { readProgress, progressOf, applyProgress } = await import('../src/game/progress.js');
    const back = world.addPlayer();
    applyProgress(back, readProgress(JSON.parse(JSON.stringify(progressOf(pl)))));
    expect(back.fenceT).toBeGreaterThan(0);
    pl.fenceT = 0;
    await drive(pl, 'clio');
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
  });

  it("un Vélib' loué ne s'empile pas sur un autre à la borne", () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'velib'),
      i = item(pl, 'velib', 'Vélib');
    pl.money = 100;
    expect(shops.purchase(pl, sh, i).ok).toBe(true);
    const n = S.cars.length;
    expect(shops.purchase(pl, sh, i).ok).toBe(false);
    expect(S.cars.length).toBe(n);
  });

  it("en ligne, l'écran sait qu'une voiture prêtée ne se revend pas", async () => {
    const { makeCar } = await import('../src/entities/vehicles.js');
    const { readRow } = await import('../src/net/snapshot.js');
    const pl = world.addPlayer(),
      c = Object.assign(makeCar('clio', pl.x + 40, pl.y, 0), { owner: pl, loan: true, parked: true });
    S.cars.push(c);
    const row = world.snapshot(pl, 0).c.find((r) => r[0] === c.id),
      seen = readRow(row, true);
    expect(seen).toMatchObject({ mine: true, loan: true });
    expect(shops.resale({ ...c, ...seen, owner: pl }, pl)).toBe(0);
  });

  it("deux voitures achetées ne sont pas garées l'une sur l'autre", () => {
    const pl = world.addPlayer(),
      sh = at(pl, 'concession'),
      list = shops.shopItems(pl, 'concession');
    pl.money = 1e7;
    const n = S.cars.length;
    for (const k of [0, 1]) expect(shops.purchase(pl, sh, k, list[k].l).ok).toBe(true);
    const [a, b] = S.cars.slice(n);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((a.m.l + b.m.l) / 2);
  });

  it('les tables où un bon joueur gagne à coup sûr ont une mise maximale', async () => {
    const { TABLE_MAX } = await import('../src/systems/casino.js');
    const pl = world.addPlayer();
    at(pl, 'casino');
    pl.money = 1e6;
    for (const op of ['quizStart', 'aimStart'])
      expect(world.action(pl, 'casino', { op, stake: 1e5 }).refused).toMatch(/maximale/);
    expect(pl.money).toBe(1e6);
    expect(world.action(pl, 'casino', { op: 'quizStart', stake: TABLE_MAX.quiz }).refused).toBe(undefined);
    expect(pl.money).toBe(1e6 - TABLE_MAX.quiz);
  });

  it('la table du patron ferme quand on lui a assez pris', async () => {
    const { PATRON } = await import('../src/game/casino.js');
    const pl = world.addPlayer();
    at(pl, 'casino');
    pl.money = 1e5;
    world.action(pl, 'casino', { op: 'unlock', code: 'PASTIS' });
    setRandom(() => 0); // toujours gagnant
    const start = pl.money;
    let t = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    for (let k = 0; k < 100; k++) world.action(pl, 'casino', { op: 'play', game: 'patron', stake: 1000 });
    expect(pl.money - start).toBeLessThanOrEqual(PATRON.cap + 1000);
    expect(pl.money - start).toBeGreaterThan(0);
    // se reconnecter (ou recharger la partie) ne rouvre pas la table
    const { readProgress, progressOf, applyProgress } = await import('../src/game/progress.js');
    const back = world.addPlayer();
    at(back, 'casino');
    applyProgress(back, readProgress(JSON.parse(JSON.stringify(progressOf(pl)))));
    const before = back.money;
    expect(world.action(back, 'casino', { op: 'play', game: 'patron', stake: 1000 }).refused).toBeTruthy();
    expect(back.money).toBe(before);
    now.mockRestore();
    setRandom();
  });

  it("la banque ne prête pas plus que ce que le patrimoine permet, et saisit les livrets en cas d'impayé", async () => {
    const { LOAN } = await import('../src/systems/finance.js');
    const { payLoans } = await import('../src/game/finance.js');
    const pl = world.addPlayer();
    at(pl, 'banque');
    expect(world.action(pl, 'bank', { op: 'loan', v: LOAN.max, n: 4 }).kind).toBe('lose');
    expect(world.action(pl, 'bank', { op: 'loan', v: LOAN.floor, n: 4 }).kind).toBe('win');
    // l'argent emprunté ne fait pas grandir le patrimoine : pas de crédit en chaîne
    expect(world.action(pl, 'bank', { op: 'loan', v: 1000, n: 4 }).kind).toBe('lose');
    pl.money = 0;
    pl.bank = 0;
    pl.livret = 10000;
    payLoans(pl);
    expect(pl.livret).toBeLessThan(10000);
    expect(pl.loans[0].late).toBeFalsy();
  });

  it('les délais de la Joconde et du fourgon survivent à un rechargement', async () => {
    const { readProgress, progressOf, applyProgress } = await import('../src/game/progress.js');
    const pl = world.addPlayer();
    pl.louvreT = 5000;
    pl.vanT = 1234;
    const back = world.addPlayer();
    applyProgress(back, readProgress(JSON.parse(JSON.stringify(progressOf(pl)))));
    expect([back.louvreT, back.vanT]).toEqual([5000, 1234]);
  });

  it('recharger après la Joconde ne fait pas oublier les étoiles', async () => {
    const { readProgress, progressOf, applyProgress } = await import('../src/game/progress.js');
    const { HEAT_STARS } = await import('../src/systems/wanted.js');
    const { NIGHT } = await import('../src/world/louvreHeist.js');
    const { updJob } = await import('../src/systems/jobs.js');
    const { ROCCO } = await import('../src/missions/rocco/spot.js');
    const pl = world.addPlayer();
    S.running = true;
    Object.assign(pl, ROCCO);
    world.action(pl, 'mission', { k: 'start', id: 'r1' });
    expect(pl.heist).toBeTruthy();
    // il sort du musée avec le tableau, alarme donnée
    Object.assign(pl.heist, { step: NIGHT, art: true, alarm: true });
    S.thief = pl;
    updJob(pl, 1);
    expect(pl.wanted).toBe(4);
    const back = world.addPlayer();
    applyProgress(back, readProgress(JSON.parse(JSON.stringify(progressOf(pl)))));
    expect(back.wanted).toBe(4);
    expect(back.heat).toBe(HEAT_STARS[4]);
    // la fouille part de là où il réapparaît, pas d'un coin de la carte
    expect([back.lkx, back.lky]).toEqual([back.x, back.y]);
  });

  it('se déconnecter mort ne rend pas ce qui a été perdu', async () => {
    const { wasted } = await import('../src/game/update.js');
    const victim = world.addPlayer('Victime'),
      killer = world.addPlayer('Tueur');
    victim.money = 1000;
    wasted(victim, killer);
    expect(victim.money).toBe(750);
    world.leaving(victim);
    expect(victim.over).toBe(null);
    expect(victim.money).toBe(650); // et la facture de l'hôpital
  });
});
