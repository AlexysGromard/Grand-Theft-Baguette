// Coups de pouce communs aux essais de missions : lire l'étape, trouver un acteur, abattre une vague, se poser à
// côté d'un point. Les fonctions passées à g.sim sont recopiées dans la partie : pas de variable d'ici dedans.
const stepOf = async (g, i = 0) => (await g.serverState(i)).mission?.step;
const waitStep = (g, step, i = 0, timeout = 20_000) =>
  g.until(async () => (await stepOf(g, i)) === step, { label: `étape ${step}`, timeout });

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
    [0, 100],
    [-140, 0],
    [140, 0],
    [0, -200],
    [0, 200],
    [-260, 0],
    [260, 0],
  ])
    try {
      return await g.teleport(i, { ...p, x: p.x + dx, y: p.y + dy });
    } catch {
      // place prise : la suivante
    }
  throw new Error(`aucune place libre près de ${Math.round(p.x)}, ${Math.round(p.y)}`);
}

export { actor, bringBoat, calm, kill, near, stepOf, waitStep };
