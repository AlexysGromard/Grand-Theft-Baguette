// Essai de chaque mission de la campagne (sauf la Joconde et la finale, qui ont leur script), en solo et à deux.
//   node tools/missions/campagne.mjs              toutes, solo puis duo
//   node tools/missions/campagne.mjs solo p3 d1   ou duo, avec les missions voulues
// Le script se téléporte et abat les vagues d'un coup : il prouve que les étapes s'enchaînent, que chacun voit ce
// qu'il faut et que la paie tombe. Pas que c'est amusant, ni qu'un joueur y arrive.
import { withGame } from './harness.mjs';
import { actor, bringBoat, calm, kill, near, stepOf, waitStep } from './helpers.mjs';

/** Un joueur prêt pour `id` : les missions précédentes de l'histoire faites, sans étoile ni délai. */
const ready = async ({ pl, load }, id) => {
  const { STORIES, findMission } = await load('src/missions/registry.js'),
    { story } = findMission(id);
  for (const s of STORIES)
    for (const m of s.missions) {
      if (m.id === id) break;
      if (s === story || story.id === 'dede') pl.story.done[m.id] = true;
    }
  Object.assign(pl, { money: 5000, hp: 100, tuto: true, wanted: 0 });
  pl.story.cd = {};
  return story.at;
};
/** Écran et serveur d'accord sur le texte de l'étape. */
const textOf = async (g, i = 0) => (await g.serverState(i)).mission?.text || '';
const untilText = (g, part, timeout = 20_000) =>
  g.until(async () => (await textOf(g)).includes(part), { label: `texte « ${part} »`, timeout });
const pos = (g, key) => g.sim(actor, 0, key);

/** Tout près d'un personnage, à portée de E, du côté que laisse libre le mobilier. */
async function close(g, i, at) {
  for (const [dx, dy] of [
    [0, 20],
    [0, -20],
    [20, 0],
    [-20, 0],
    [0, 32],
    [0, -32],
    [32, 0],
    [-32, 0],
  ])
    try {
      return await g.teleport(i, at.x + dx, at.y + dy);
    } catch {
      // place prise : la suivante
    }
  throw new Error('personnage inaccessible');
}

async function start(g, id, shot) {
  const at = await g.sim(ready, 0, id);
  await g.sim(({ S }) => void (S.clock = 14));
  await close(g, 0, at);
  await g.look(0, at.x, at.y);
  await shot('0-personnage', 600);
  await g.press(0, 'e');
  await g.until(async () => (await g.serverState(0)).mission?.id === id, { label: `${id} lancée` });
  if (g.count < 2) return;
  await g.sim(ready, 1, id);
  await close(g, 1, at);
  await g.until(() => g.sim(({ pl }) => !!pl.invite, 1), { label: 'invitation' });
  await g.press(1, 'e');
  await g.until(async () => (await g.serverState(1)).mission?.id === id, { label: 'équipier dans l’équipe' });
}
/** Se pose sur `p`, ou tout près si la place est prise, et maintient E. */
async function use(g, p, ms) {
  await g.teleport(0, p).catch(() => close(g, 0, p));
  await g.press(0, 'e', ms);
}
/** Monte dans le véhicule de mission `key`. */
async function board(g, key) {
  await near(g, 0, { ...(await pos(g, key)), y: (await pos(g, key)).y + 26 });
  await g.press(0, 'f');
  await g.until(async () => (await g.serverState(0)).car, { label: `au volant de ${key}` });
}
async function leave(g) {
  await g.press(0, 'f');
  await g.until(async () => !(await g.serverState(0)).car, { label: 'descendu' });
}
/** Abat `prefix` jusqu'à ce que `done()` soit vrai (les renforts arrivent au fil de l'eau). */
const clear = (g, prefix, done, timeout = 60_000) =>
  g.until(
    async () => {
      await g.sim(calm);
      await g.sim(kill, 0, prefix);
      return done();
    },
    { label: `${prefix} au tapis`, every: 400, timeout },
  );
const past = (g, step) => async () => (await stepOf(g)) !== step;

/* ---------- Josiane ---------- */
async function j1(g, shot) {
  const at = await g.sim(async ({ load }) => (await load('src/missions/josiane/j1.js')).CLIENTS);
  await use(g, await pos(g, 'moby'), 2200);
  await waitStep(g, 'pichon');
  for (const key of ['pichon', 'bertrand', 'roger']) {
    const c = at[key];
    await board(g, 'moby');
    await g.teleport(0, { x: c.curb.x, y: c.curb.y });
    await shot(`${key}-route`, 1200);
    await leave(g);
    await g.sim(calm);
    await near(g, 0, c);
    if (key === 'roger') {
      await g.until(async () => (await g.state(0)).choice, { label: 'choix des gros bras' });
      await shot('gros-bras');
      await g.press(0, 'Digit1');
      await g.until(() => g.sim(({ S }) => S.runs[0].vars.goons === 'offert'), { label: 'pain offert' });
      await g.wait(4000);
      await near(g, 0, c);
    }
    await g.press(0, 'e', 1200);
    if (key !== 'roger') await g.until(past(g, key), { label: `${key} livré` });
  }
}
async function j2(g, shot) {
  const at = await g.sim(async ({ S }) => {
    const p = (k) => S.missionProps.find((o) => o.actor?.key === k);
    return { gate: { x: p('porte2').x + 28, y: p('porte2').y }, pal: p('palette1'), cold: p('froid') };
  });
  await g.sim(({ S }) => S.players.forEach((q) => (q.look = 'bleu'))); // le bleu de la friperie : la méthode douce
  await use(g, at.gate, 3600);
  await shot('portail');
  await g.sim(calm);
  await near(g, 0, { x: at.pal.x + 27, y: at.pal.y + 28 });
  await waitStep(g, 'photo');
  await g.look(0, at.pal.x, at.pal.y);
  await shot('palettes');
  await g.press(0, 'e', 3000);
  await waitStep(g, 'froid');
  await g.sim(calm);
  await use(g, { x: at.cold.x, y: at.cold.y - 26 }, 3600);
  await waitStep(g, 'sortir');
  await shot('sortie', 600);
  await g.sim(calm);
  const t = (await g.serverState(0)).mission.target;
  await near(g, 0, t);
}
async function j3(g, shot) {
  await board(g, 'clio');
  await waitStep(g, 'route');
  await g.until(async () => (await textOf(g)).includes('Sème'), { label: 'fourgons', timeout: 15_000 });
  await shot('fourgons', 1500);
  const jury = (await g.serverState(0)).mission.target;
  await near(g, 0, { x: jury.x - 60, y: jury.y + 46 });
  await waitStep(g, 'theo', 0, 30_000);
  await shot('theo', 800);
  await g.sim(({ S }) => void (S.cars.find((c) => c.actor?.key === 'theo').hp = 1));
  const theo = await pos(g, 'theo');
  await near(g, 0, { x: theo.x - 60, y: theo.y });
  await g.sim(({ S, pl }) => {
    const c = S.cars.find((q) => q.actor?.key === 'theo');
    if (c) Object.assign(c, { hp: 0, lastHitBy: pl });
  });
  await waitStep(g, 'reprendre');
  await leave(g);
  await use(g, (await g.serverState(0)).mission.target, 1500);
  await waitStep(g, 'jury');
  await board(g, 'clio');
  await g.wait(4000); // Josiane remonte
  await near(g, 0, { x: jury.x - 60, y: jury.y + 46 });
  await leave(g);
  await near(g, 0, jury);
  await shot('jury', 1500);
  await g.press(0, 'e', 1600);
}

/* ---------- Pastis ---------- */
async function p1(g, shot) {
  for (const n of [1, 2, 3]) {
    await near(g, 0, (await g.serverState(0)).mission.target);
    await waitStep(g, `accueil${n}`);
    const t = (await g.serverState(0)).mission.target;
    await near(g, 0, { x: t.x, y: t.y + 24 });
    await g.look(0, t.x, t.y);
    await shot(`boutique${n}`, 500);
    await g.press(0, 'e', 700);
    await waitStep(g, `action${n}`);
    await shot(`service${n}`, 900);
    if ((await textOf(g)).includes('neveu')) {
      // il court : on l'attrape au passage
      await g.until(
        async () => {
          const v = await pos(g, 'voleur');
          if (v) await near(g, 0, v).catch(() => {});
          return (await stepOf(g)) !== `action${n}`;
        },
        { label: 'neveu rattrapé', timeout: 30_000 },
      );
    } else await clear(g, '', past(g, `action${n}`));
  }
  await waitStep(g, 'rapporter');
  await use(g, (await g.serverState(0)).mission.target, 1000);
}
/** Reste derrière `key`, à `d` de lui, dans le sens opposé à sa marche. */
async function tail(g, key, d, done, timeout) {
  let last = await pos(g, key);
  await g.until(
    async () => {
      const q = await pos(g, key);
      if (q && Math.hypot(q.x - last.x, q.y - last.y) > 40) {
        const a = Math.atan2(q.y - last.y, q.x - last.x);
        await near(g, 0, { x: q.x - Math.cos(a) * d, y: q.y - Math.sin(a) * d }).catch(() => {});
        await g.look(0, q.x, q.y);
        last = q;
      }
      return done();
    },
    { label: `filature de ${key}`, timeout, every: 500 },
  );
}
async function p2(g, shot) {
  const from = (await g.serverState(0)).mission.target;
  await near(g, 0, { x: from.x + 320, y: from.y });
  await waitStep(g, 'filer');
  await shot('filature', 1500);
  await tail(g, 'lorgnon', 260, past(g, 'filer'), 150_000);
  await waitStep(g, 'rouler');
  await board(g, 'scooter');
  await shot('c5', 1500);
  if (g.count < 2) {
    await tail(g, 'c5', 330, past(g, 'rouler'), 200_000); // en douce
    await waitStep(g, 'cafe');
    await leave(g);
    const f = (await g.serverState(0)).mission.target;
    await near(g, 0, { x: f.x + 12, y: f.y });
    await shot('terrasse');
    await g.until(() => g.sim(({ S }) => S.runs[0].vars.state === 'read' && S.runs[0].vars.t > 130), {
      label: 'elle lit',
      every: 50,
    });
    await g.press(0, 'e', 2000);
  } else {
    // garée, elle encaisse et part en trombe : on attend qu'elle roule
    await g.until(() => g.sim(({ S }) => S.runs[0].vars.going), { label: 'C5 partie', timeout: 30_000 });
    await g.sim(({ S, pl }) => {
      const c = S.cars.find((q) => q.actor?.key === 'c5');
      Object.assign(c, { hp: 50, lastHitBy: pl });
    });
    await waitStep(g, 'ramasser');
    await leave(g);
    await use(g, (await g.serverState(0)).mission.target, 1000);
  }
  await waitStep(g, 'semer');
  await shot('dossier', 500);
  await g.sim(calm);
  const p = await g.serverState(0);
  await near(g, 0, { x: p.x + 1500, y: p.y });
  await g.sim(calm);
}
async function p3(g, shot) {
  await near(g, 0, await pos(g, 'gege'));
  await waitStep(g, 'planque');
  await board(g, 'deuche');
  await g.until(() => g.sim(({ S }) => S.peds.some((p) => p.actor?.key === 'gege' && p.state === 'ride')), {
    label: 'Gégé à bord',
  });
  await shot('gege-a-bord', 500);
  const p = await g.serverState(0),
    planque = p.mission.target;
  await near(g, 0, { x: p.car.x - 1000, y: p.car.y });
  await waitStep(g, 'embuscade');
  await shot('embuscade', 800);
  await clear(g, 'truand', past(g, 'embuscade'));
  await waitStep(g, 'abri');
  await near(g, 0, { x: planque.x, y: planque.y - 40 });
  await waitStep(g, 'choisir');
  await shot('choisir', 800);
  const solo = g.count < 2,
    to = await pos(g, solo ? 'client0' : 'lorgnon');
  await near(g, 0, solo ? { x: to.x - 40, y: to.y + 30 } : { x: to.x, y: to.y + 44 });
  await leave(g);
  await g.wait(1500); // Gégé descend
  const door = solo ? { x: to.x - 40, y: to.y + 30 } : to;
  await use(g, door, 1500);
  await waitStep(g, solo ? 'fuite' : 'vengeance');
  await shot('suite', 1500);
  if (!solo) {
    // une Clio chacun : on se laisse rattraper, puis on les sème
    await g.until(
      async () => {
        await g.sim(calm);
        return g.sim(({ S }) => S.runs[0]?.vars.met);
      },
      { label: 'Clio aux trousses', timeout: 40_000, every: 300 },
    );
    const q = await g.serverState(0); // toute l'équipe doit les avoir semés
    await Promise.all([0, 1].map((i) => near(g, i, { x: q.x - 1800, y: q.y + i * 40 })));
  }
  await g.until(
    async () => {
      await g.sim(calm);
      return !(await stepOf(g));
    },
    { label: 'fin de P3', timeout: 30_000 },
  );
}

/* ---------- Rocco ---------- */
async function r2(g, shot) {
  const at = await g.sim(async ({ load }) => (await load('src/world/louvreHeist.js')).FENCE);
  await g.teleport(0, { x: at.x, y: at.y, low: true });
  await waitStep(g, 'embuscade');
  await shot('embuscade', 900);
  await clear(g, 'quai', past(g, 'embuscade'));
  await waitStep(g, 'poursuite');
  await g.sim(({ S }) => void (S.runs[0].vars.s ??= { track: {} }));
  const spot = await g.sim(bringBoat, 0, 4000);
  await g.sim(({ S }) => void (S.runs[0].vars.left = Infinity));
  await g.teleport(0, { ...spot, by: undefined });
  await g.look(0, spot.x, spot.by);
  await shot('peniche', 600);
  if (g.count < 2) {
    await g.teleport(0, await g.sim(bringBoat, 0, 4000));
    await g.press(0, 'Space');
    await untilText(g, 'Nettoie');
    await shot('a-bord', 400);
  }
  await clear(g, '', past(g, 'poursuite'), 90_000);
  await waitStep(g, 'toile');
  if (g.count < 2) await g.press(0, 'e', 1200);
  else {
    const t = (await g.serverState(0)).mission.target;
    await g.teleport(0, { x: t.x, y: t.y, low: true });
    await g.press(0, 'e', 1200);
  }
  await waitStep(g, 'rocco');
  await g.eval(0, ({ pl }) => void (pl.boat = null));
  await g.sim(calm);
  const r = (await g.serverState(0)).mission.target;
  await near(g, 0, { x: r.x, y: r.y + 18 });
  await g.press(0, 'e');
  await g.until(async () => (await g.state(0)).choice, { label: 'aveu de Rocco' });
  await shot('aveu');
  await g.press(0, g.count < 2 ? 'Digit2' : 'Digit1');
}

/* ---------- Dédé ---------- */
async function d1(g, shot) {
  const at = await g.sim(async ({ load }) => {
    const { BARRAGE, DROP, TRUCK } = await load('src/missions/dede/d1.js');
    return { BARRAGE, DROP, TRUCK };
  });
  if (g.count < 2) {
    await g.until(async () => (await g.state(0)).choice, { label: 'jour ou nuit' });
    await g.press(0, 'Digit2');
  }
  await near(g, 0, { x: at.TRUCK.x + 260, y: at.TRUCK.y });
  await waitStep(g, 'voler');
  await shot('vitry', 1000);
  await board(g, 'camion');
  await waitStep(g, 'barrage');
  await g.sim(({ S }) => void (S.runs[0].vars.alerte = false));
  await g.teleport(0, { x: at.BARRAGE.x + 36, y: at.BARRAGE.y + 150, a: -Math.PI / 2 });
  await shot('controle', 800);
  await g.until(() => g.sim(({ S }) => S.runs[0].vars.passage), { label: 'contrôle passé' });
  await near(g, 0, { x: at.BARRAGE.x + 20, y: at.BARRAGE.y - 420, a: -Math.PI / 2 });
  await waitStep(g, 'livrer');
  await shot('livraison', 6000);
  await g.sim(calm);
  await g.sim(({ S }) => void (S.cars.find((c) => c.actor?.key === 'camion').hp = 100));
  await near(g, 0, { ...at.DROP, a: 0 });
}
async function d2(g, shot) {
  const at = await g.sim(async ({ load }) => {
    const { DEDE, MORTARS, ZONE } = await load('src/missions/dede/d2.js');
    return { DEDE, MORTARS, ZONE };
  });
  for (const m of at.MORTARS) await use(g, { x: m.x, y: m.y + 14 }, g.count < 2 ? 1900 : 3200);
  await waitStep(g, 'preparer');
  const barred = g.count < 2; // seul : pont barré ; à deux : de face
  const bar = ({ S }, z) => {
    [0, 1, 2].forEach((i) => {
      const c = S.cars.find((q) => q.actor?.key === `camionnette${i}`);
      const x = z.x0 + ((z.x1 - z.x0) * (i + 0.5)) / 3;
      if (c) Object.assign(c, { x, y: z.y0 + 60, a: 0, vx: 0, vy: 0, fwd: 0 });
    });
  };
  const go = async () => use(g, { x: at.DEDE.x + 16, y: at.DEDE.y }, 1500);
  if (barred) await g.sim(bar, 0, at.ZONE);
  await near(g, 0, { x: at.DEDE.x, y: at.DEDE.y - 30 });
  await g.look(0, at.ZONE.x0 + 60, at.ZONE.y0);
  await shot('pont-pret', 800);
  await go();
  for (const n of [1, 2, 3]) {
    await waitStep(g, `vague${n}`, 0, 30_000);
    await near(g, 0, { x: at.DEDE.x + 30, y: at.DEDE.y - 80 });
    await g.until(() => g.sim(({ S }) => S.runs[0].vars.wave.keys.length > 0), {
      label: `vague ${n} en vue`,
      timeout: 40_000,
    });
    if (n === 3) {
      await clear(g, 'f3.', async () => (await pos(g, 'kevin')) && (await g.state(0)).choice, 90_000);
      await shot('kevin');
      await g.press(0, barred ? 'Digit1' : 'Digit2');
    } else {
      const f = await g.sim(({ S }) => {
        const p = S.peds.find((q) => q.actor?.role === 'foe');
        return p && { x: p.x, y: p.y };
      });
      if (f) await g.look(0, f.x, f.y);
      await shot(`vague${n}`, 1500);
    }
    await clear(g, '', async () => !(await stepOf(g)).startsWith('vague'), 100_000);
    if (n === 3) break;
    await waitStep(g, `pause${n + 1}`);
    if (barred) await g.sim(bar, 0, at.ZONE);
    await go();
  }
  await waitStep(g, 'allumer');
  const t = (await g.serverState(0)).mission.target;
  await use(g, t, 3200);
  await waitStep(g, 'bouquet');
  await g.look(0, at.MORTARS[1].x, at.MORTARS[1].y - 300, -0.5);
  await shot('bouquet', 3500);
}

const MISSIONS = { j1, j2, j3, p1, p2, p3, r2, d1, d2 };

async function play(id, mode) {
  const out = `campagne-${mode}`,
    began = Date.now();
  await withGame({ online: mode === 'duo' ? 2 : 0, out, timeout: 480_000 }, async (g) => {
    // chaque capture montre aussi ce que voit l'équipier
    const shot = async (name, delay = 300) => {
      if (g.count > 1) {
        const p = await g.serverState(0);
        await near(g, 1, { x: p.x + 60, y: p.y + 50, low: p.low }).catch(() => {});
        await g.look(1, p.x, p.y);
      }
      for (let i = 0; i < g.count; i++) await g.shot(i, `${id}-${name}`, i ? 0 : delay);
    };
    await start(g, id, shot);
    const money = await Promise.all(
      [...Array(g.count).keys()].map(async (i) => (await g.serverState(i)).money),
    );
    try {
      await MISSIONS[id](g, shot);
      await g.until(async () => !(await g.serverState(0)).mission, {
        label: `fin de ${id}`,
        timeout: 40_000,
      });
    } catch (err) {
      await shot('echec', 0);
      throw err;
    }
    await shot('fin', 700);
    for (let i = 0; i < g.count; i++) {
      const s = await g.serverState(i);
      if (!s.story.done[id]) throw new Error(`${id} ratée : ${(await g.state(i)).log.slice(-6).join(' | ')}`);
      console.log(
        `  ${id} ${mode} j${i + 1} : réussie, ${Math.round(s.money - money[i])} €, drapeaux ${JSON.stringify(s.story.flags)}`,
      );
    }
    console.log(`  ${Math.round((Date.now() - began) / 1000)} s, ${g.errors.length} erreur(s) de console`);
  });
}

const args = process.argv.slice(2),
  modes = args.filter((a) => a === 'solo' || a === 'duo'),
  ids = args.filter((a) => MISSIONS[a]);
const failed = [];
for (const mode of modes.length ? modes : ['solo', 'duo'])
  for (const id of ids.length ? ids : Object.keys(MISSIONS)) {
    console.log(`${id}, ${mode}`);
    await play(id, mode).catch((err) => {
      failed.push(`${id} ${mode}`);
      console.log(`  ÉCHEC : ${err.message.slice(0, 600)}`);
    });
  }
console.log(failed.length ? `Ratées : ${failed.join(', ')}` : 'Toutes réussies');
process.exitCode = failed.length ? 1 : 0;
