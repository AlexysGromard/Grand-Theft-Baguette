// F « 14 Juillet » : les deux entrées, la poursuite de Rocco, la vague, Vasselin en berline puis en bateau, le choix
// final, les échecs, la reprise par acte, le rejeu et l'équipe (server/world.js, sans navigateur).
import { beforeEach, describe, expect, it, vi } from 'vitest';

let world, S, update, runAction, progressOf, BOATS, jumpBoat, PATH, fromWall, FINALE_AT, FINALE_CD, FAIL_CD;
beforeEach(async () => {
  vi.resetModules();
  calm = true;
  world = await import('../server/world.js');
  ({ S } = await import('../src/core/state.js'));
  ({ update } = await import('../src/game/update.js'));
  ({ runAction } = await import('../src/game/actions.js'));
  ({ progressOf } = await import('../src/game/progress.js'));
  ({ BOATS, jumpBoat } = await import('../src/systems/boats.js'));
  ({ PATH, fromWall } = await import('../src/world/quais.js'));
  ({ FINALE_AT } = await import('../src/missions/finale/spot.js'));
  ({ FINALE_CD, FAIL_CD } = await import('../src/missions/progress.js'));
  // les quatre histoires ne sont pas sur cette branche : une mission faite chacune suffit à ouvrir la finale
  const { STORIES } = await import('../src/missions/registry.js');
  for (const s of STORIES) if (!s.missions.length) s.missions = [{ id: `x${s.id}`, title: 'x', steps: {} }];
  storyIds = STORIES.flatMap((s) => s.missions.map((m) => m.id));
  S.running = true;
});
let storyIds;

/**
 * Les joueurs sont invulnérables ici, et la police ne les arrête pas (sauf `calm = false`) : la difficulté se juge
 * à la main.
 */
let calm = true;
function run(frames, team = S.players) {
  for (let i = 0; i < frames; i++) {
    for (const pl of team) {
      pl.hp = 100;
      if (calm) pl.wanted = 0;
    }
    update(1);
  }
}
const go = (pl, p) => Object.assign(pl, { x: p.x, y: p.y, low: !!p.low, boat: null });
function player(name, flags = {}) {
  const pl = world.addPlayer(name);
  for (const id of storyIds) pl.story.done[id] = true;
  Object.assign(pl.story.flags, flags);
  go(pl, FINALE_AT);
  return pl;
}
const act = (pl, k, id, n) => runAction(pl, 'mission', { k, id, n });
const ped = (key) => S.peds.find((p) => p.actor?.key === key && !p.remove);
const car = (key) => S.cars.find((c) => c.actor?.key === key && !c.remove);
const run0 = () => S.runs[0];
const hurt = (pl, prefix) => {
  for (const p of S.peds)
    if (p.actor?.key.startsWith(prefix) && p.actor.role === 'foe' && p.hp > 0)
      p.actor.hit(p, 999, 0, 0, 'player', 0, pl);
};
function hold(pl, frames) {
  pl.cmd.use = true;
  run(frames);
  pl.cmd.use = false;
  run(1);
}
/** Prime annoncée par le moteur à la réussite (l'argent bouge aussi pour d'autres raisons pendant la partie). */
const paid = (pl) => Number(pl.big.s.match(/\+([\d\s\u202f]+) €/)[1].replace(/\D/g, ''));
const choose = (pl, id) => expect(act(pl, 'choose', id, pl.choice.n)).toBe(true);

/** Acte 1 : le plan, puis deux renforts sur trois. */
function plan(pl, help = 'jd', how = 'invite') {
  expect(act(pl, 'start', 'f')).toBe(true);
  run(1);
  expect(pl.mission).toMatchObject({ step: 'bande', n: 1, total: 8 });
  hold(pl, 32);
  choose(pl, help);
  run(1);
  expect(pl.mission.step).toBe('entree');
  choose(pl, how);
  run(1);
  expect(pl.mission.step).toBe('embarquer');
}
/** Le bateau de l'étape, poussé au milieu de Paris comme si on l'avait attendu. */
function boat() {
  const b = BOATS[run0().vars.boat];
  b.x = 4600;
  run0().vars.s.track.left = Infinity;
  return b;
}
/** Le saut depuis le quai bas, comme avec Espace. */
function board(pl, b) {
  go(pl, { x: b.x, y: fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid), low: true });
  expect(jumpBoat(pl)).toBeTruthy();
  expect(pl.boat).toBe(b);
  run(1);
}
/** Actes 2 et 3 : à bord, puis E maintenue à côté de Vasselin ; Rocco coupe la lumière. */
function contract(pl, aboard = () => {}) {
  const b = boat();
  board(pl, b);
  expect(pl.mission.step).toBe('gala');
  aboard();
  const v = ped('vasselin');
  Object.assign(pl, { x: v.x + 10, y: v.y });
  hold(pl, 92);
  expect(pl.mission.step).toBe('rocco');
}
/** Acte 3 bis : Rocco couché, puis E à côté de lui. */
function rocco(pl) {
  const s = car('fuyard');
  go(pl, { x: s.x + 30, y: s.y });
  run(2);
  s.hp = 5; // percuté
  run(2);
  expect(pl.mission.text).toBe('Reprends le contrat à Rocco');
  const r = ped('rocco');
  go(pl, { x: r.x + 10, y: r.y });
  hold(pl, 32);
  expect(pl.mission.step).toBe('vague');
}
/** Les fourgons arrivent sur l'équipe et leur équipage descend. */
function deploy(pl, prefix) {
  const vans = S.cars.filter((c) => c.actor?.key.startsWith(prefix));
  vans.forEach((c, i) => {
    Object.assign(c, { x: pl.x + 120, y: pl.y + (i ? 90 : -90), vx: 0, vy: 0, fwd: 0 });
    c.actor.mode = 'parked';
  });
  for (let i = 0; i < 200 && vans.some((c) => c.actor.troop); i++) run(1);
}
/** L'équipage descend et tombe. */
function repel(pl, prefix) {
  deploy(pl, prefix);
  hurt(pl, prefix);
  run(2);
}
/** Acte 4 : vigiles puis CRS. */
function wave(pl) {
  expect(pl.mission.text).toBe('Repousse les vigiles de Vasselin');
  repel(pl, 'vig');
  expect(pl.mission.text).toBe('Tiens bon : les CRS chargent');
  repel(pl, 'crs');
  expect(pl.mission.step).toBe('fuite');
}
/** Actes 5 : la berline arrêtée, le bateau-mouche nettoyé, la mallette prise. */
function vasselin(pl) {
  car('berline').hp = 30;
  run(1);
  expect(pl.mission.step).toBe('bateau');
  const b = boat();
  run0().vars.s.left0 = Infinity;
  board(pl, b);
  hurt(pl, 'garde');
  run(2);
  expect(pl.mission.step).toBe('mallette');
  const v = ped('vasselin');
  Object.assign(pl, { x: v.x, y: v.y });
  hold(pl, 47);
  expect([pl.mission.step, pl.carry]).toEqual(['final', 'mallette']);
}
/** Acte 6 : au Trocadéro, le choix. */
function decide(pl, id) {
  go(pl, FINALE_AT);
  run(1);
  hold(pl, 32);
  expect(pl.choice.options.map((o) => o.id)).toEqual(['bruler', 'vendre']);
  choose(pl, id);
  run(1);
}

describe('F, 14 Juillet', { timeout: 120_000 }, () => {
  it('en invité, Josiane et Dédé : contrat brûlé, 40 000 €, feu d’artifice et 30 min de délai', () => {
    const pl = player('Arsène', { josiane: 'claque', kevin: 'battu', gege: 'sauve' });
    pl.look = 'mariniere';
    plan(pl, 'jd', 'invite');
    expect(run0().vars).toMatchObject({ farine: true, flics: false, diversion: true, how: 'invite' });
    expect(pl.look).toBe('costard'); // prêté
    // jamais enregistré : ni comme tenue portée, ni dans l'armoire
    expect([progressOf(pl).look, pl.looks.includes('costard')]).toEqual(['mariniere', false]);
    // deux vigiles (un est parti voir la diversion de Dédé), et ils ne tirent pas sur des invités
    expect(S.peds.filter((p) => p.actor?.key.startsWith('garde'))).toHaveLength(2);
    expect(ped('garde0').actor.aggressive).toBe(false);
    // Vasselin se souvient de la claque de Josiane (J3)
    contract(pl, () => expect(pl.talk.some((l) => l.text.includes('Ma joue aussi'))).toBe(true));
    expect(pl.wanted).toBe(0);
    rocco(pl);
    expect(ped('gege')?.actor.role).toBe('ally'); // sauvé en P3, il revient tirer avec nous
    // Kevin, battu en D2, est dans un fourgon de vigiles
    expect(car('vig1').actor.troop.some((o) => o.look.shirt === '#3fa7d6')).toBe(true);
    wave(pl);
    vasselin(pl);
    decide(pl, 'bruler');
    expect(pl.mission.step).toBe('feu');
    expect(S.clock).toBeGreaterThan(21); // seul, le bouquet se tire de nuit
    run(5 * 60);
    expect(S.fw.filter((f) => f.fuse !== undefined).length).toBeGreaterThan(0); // fusées en l'air
    run(9 * 60 + 2);
    expect(paid(pl)).toBe(40000);
    expect(pl.story).toMatchObject({ done: { f: true }, flags: { contrat: 'brule' } });
    expect(pl.story.cd.f).toBeGreaterThan(FINALE_CD - 60);
    expect(pl.story.at.f).toBeUndefined();
    expect([pl.mission, pl.carry, pl.look]).toEqual([null, null, 'mariniere']);
    expect(S.peds.some((p) => p.type === 'actor')).toBe(false);
  });

  it('à l’abordage avec Pastis : la farine aveugle les vigiles, pas d’étoiles ; vendu 60 000 €, une seule fois', () => {
    const pl = player('Lupin');
    plan(pl, 'jp', 'abordage');
    expect(S.peds.filter((p) => p.actor?.key.startsWith('garde'))).toHaveLength(3);
    expect(ped('garde0').actor.aggressive).toBe(true);
    const b = boat();
    board(pl, b);
    expect(pl.mission.step).toBe('gala');
    expect(ped('garde0').actor.aggressive).toBe(false); // farine
    run(6 * 60 + 2);
    expect(ped('garde0').actor.aggressive).toBe(true);
    const v = ped('vasselin');
    Object.assign(pl, { x: v.x + 10, y: v.y });
    hold(pl, 92);
    rocco(pl);
    calm = false;
    wave(pl);
    // Pastis a renvoyé la moitié des CRS, sans étoiles
    expect(pl.wanted).toBe(0);
    calm = true;
    vasselin(pl);
    decide(pl, 'vendre');
    expect(paid(pl)).toBe(60000);
    expect(pl.story.flags.contrat).toBe('vendu');
    expect(pl.talk.slice(-5).some((l) => l.text.includes('boud') || l.kind === 'news')).toBe(true);

    // rejouée (délai écoulé) : 15 000 € tout rond, même en revendant
    delete pl.story.cd.f;
    expect(act(pl, 'replay', 'f')).toBeTruthy();
    go(pl, FINALE_AT);
    expect(act(pl, 'start', 'f')).toBe(true);
    run(1);
    expect(pl.talk.some((l) => l.text.includes('banquier'))).toBe(true); // ils boudent encore
    run0().m.next('final');
    run(1);
    decide(pl, 'vendre');
    expect(paid(pl)).toBe(15000);
  });

  it('autres méthodes : collé à Rocco, collé à la berline, ses gardes abattus depuis la berge', () => {
    const pl = player('Arsène');
    plan(pl, 'jp', 'invite');
    contract(pl);
    // collé au scooter de Rocco jusqu'à ce qu'il renonce
    const sc = car('fuyard');
    for (let i = 0; i < 12 * 60 && !run0().vars.s.caught; i++) {
      go(pl, { x: sc.x + 40, y: sc.y });
      run(1);
    }
    expect(pl.mission.text).toBe('Reprends le contrat à Rocco');
    expect(car('fuyard')).toBeUndefined();
    const r = ped('rocco');
    go(pl, { x: r.x + 10, y: r.y });
    hold(pl, 32);
    wave(pl);
    // collé à la berline sans la casser : le chauffeur prend peur, mais les gardes de Vasselin sont tous à bord
    for (let i = 0; i < 15 * 60 && pl.mission.step === 'fuite'; i++) {
      const c = car('berline');
      c.hp = c.maxHp;
      Object.assign(pl, { x: c.x - 60, y: c.y });
      run(1);
    }
    expect(pl.mission.step).toBe('bateau');
    expect(S.peds.filter((p) => p.actor?.key.startsWith('garde') && p.hp > 0)).toHaveLength(3);
    boat();
    run0().vars.s.left0 = Infinity;
    hurt(pl, 'garde');
    run(2);
    // personne à bord : Vasselin jette la mallette sur le quai
    expect(pl.mission.step).toBe('mallette');
    const t = pl.mission.target;
    go(pl, { ...t, low: true });
    hold(pl, 47);
    expect([pl.mission.step, pl.carry]).toEqual(['final', 'mallette']);
  });

  it('le costard prêté est rendu à l’équipier qui abandonne, ou que la partie perd', () => {
    const a = player('Arsène'),
      b = player('Lupin');
    a.look = 'gilet';
    b.look = 'survet';
    go(b, { x: FINALE_AT.x + 20, y: FINALE_AT.y });
    act(a, 'start', 'f');
    run(1);
    act(b, 'join', 'f');
    hold(a, 32);
    choose(a, 'jd');
    run(1);
    choose(a, 'invite');
    run(1);
    expect([a.look, b.look]).toEqual(['costard', 'costard']);
    expect(progressOf(b).look).toBe('survet');
    expect(act(b, 'abort')).toBe(true);
    expect(b.look).toBe('survet');
    // déconnexion du meneur seul : la partie est perdue, la tenue rendue
    world.removePlayer(a);
    run(2);
    expect([S.runs.length, a.look, a.lentLook]).toEqual([0, 'gilet', null]);
  });

  it('les équipages des fourgons partent avec leur phase, et Rocco doit être protégé', () => {
    const pl = player('Arsène');
    plan(pl, 'jd', 'invite');
    contract(pl);
    rocco(pl);
    expect(pl.owned.pistol).toBe(true); // prêté par Rocco
    repel(pl, 'vig');
    expect(pl.mission.text).toBe('Tiens bon : les CRS chargent');
    expect(S.peds.some((p) => p.actor?.key.startsWith('vig'))).toBe(false);
    expect(S.cars.some((c) => c.actor?.key.startsWith('vig'))).toBe(false);
    // attendre ne suffit plus : tant qu'un CRS est debout (insensible aux tirs de Rocco ici), il faut le protéger
    const rocco1 = ped('rocco');
    deploy(pl, 'crs');
    hurt(pl, 'crs1');
    for (let i = 0; i < 240 && pl.mission; i++) {
      for (const p of S.peds) if (p.actor?.key.startsWith('crs0')) p.actor.hit = () => {};
      rocco1.hp = 600;
      run(60);
    }
    expect(pl.mission?.step).toBe('vague');
    // Rocco tombe : c'est perdu, et tout le monde est retiré
    const r = ped('rocco');
    r.hp = 0;
    r.state = 'dead';
    run(2);
    expect(pl.mission).toBe(null);
    expect(pl.toasts.some((o) => o.s.includes('Rocco est à terre'))).toBe(true);
    expect(S.peds.some((p) => p.type === 'actor')).toBe(false);
  });

  it('laisser Rocco seul pendant la vague, c’est perdu', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    rocco(pl);
    go(pl, { x: pl.x + 3000, y: pl.y });
    run(21 * 60);
    expect(pl.mission).toBe(null);
  });

  it('dans fuite, plus aucun vigile ni CRS ; la berline qui rejoint son bateau, c’est perdu', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    rocco(pl);
    wave(pl);
    expect(S.peds.some((p) => /^(vig|crs)/.test(p.actor?.key || ''))).toBe(false);
    for (let i = 0; i < 70 * 60 && pl.mission; i++) {
      const c = car('berline');
      c.hp = c.maxHp;
      Object.assign(c, c.actor.route[0]);
      Object.assign(pl, { x: c.x - 600, y: c.y });
      run(1);
    }
    expect(pl.mission).toBe(null);
    expect(pl.toasts.some((t) => t.s.includes('bateau privé'))).toBe(true);
    expect(pl.story.at.f.step).toBe('fuite');
  });

  it('au gala, la péniche qui quitte Paris sans qu’on ait le contrat, c’est perdu', () => {
    const pl = player('Arsène');
    plan(pl, 'jd', 'invite');
    const b = boat();
    board(pl, b);
    expect(pl.mission.step).toBe('gala');
    run0().vars.s.track.left = 300;
    b.x = b.dir > 0 ? 7840 + 5 : 1536 - 5;
    run(2);
    expect(pl.mission).toBe(null);
  });

  it('le contrat en main, un échec reprend à la berline, pas au Trocadéro ; pas de reprise pour un simple renfort', () => {
    const a = player('Arsène'),
      b = world.addPlayer('Renfort'); // n'a pas fini les quatre histoires
    go(b, { x: FINALE_AT.x + 20, y: FINALE_AT.y });
    act(a, 'start', 'f');
    run(1);
    expect(act(b, 'join', 'f')).toBe(true);
    hold(a, 32);
    choose(a, 'pd');
    run(1);
    expect(a.story.at.f.step).toBe('entree');
    expect(b.story.at?.f).toBeUndefined();
    choose(a, 'invite');
    run(1);
    contract(a);
    rocco(a);
    go(b, a);
    wave(a);
    vasselin(a);
    run0().time = 2;
    run(3);
    expect(a.mission).toBe(null);
    expect(a.story.at.f.step).toBe('fuite');
    delete a.story.cd.f;
    go(a, FINALE_AT);
    act(a, 'start', 'f');
    run(1);
    expect(a.mission.step).toBe('fuite');
    expect(car('berline')).toBeTruthy();
  });

  it('Rocco semé : échec, puis reprise à la poursuite (point de reprise)', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    const cd = pl.story.cd.f;
    expect(pl.story.at.f).toMatchObject({ step: 'rocco' });
    // Rocco attend de voir arriver l'équipe pour démarrer, puis on le perd de vue
    const sc = car('fuyard');
    go(pl, { x: sc.x - 200, y: sc.y });
    run(2);
    go(pl, { x: FINALE_AT.x - 4000, y: FINALE_AT.y - 3000 });
    run(16 * 60);
    expect(pl.mission).toBe(null);
    expect(pl.story.cd.f).toBeGreaterThanOrEqual(Math.min(cd, FAIL_CD) - 16 * 60);
    expect(pl.talk.at(-1).text).toBeTruthy();
    // le délai passé, le personnage relance la partie à la poursuite
    delete pl.story.cd.f;
    go(pl, FINALE_AT);
    expect(act(pl, 'start', 'f')).toBe(true);
    run(1);
    expect(pl.mission.step).toBe('rocco');
    expect(car('fuyard')).toBeTruthy();
    expect(run0().vars).toMatchObject({ flics: true, diversion: true, how: 'invite' });
    rocco(pl);
  });

  it('échoue au temps écoulé avant d’être monté à bord, et rend le costard', () => {
    const pl = player('Arsène');
    pl.look = 'survet';
    plan(pl, 'jd', 'invite');
    run0().time = 2;
    run(3);
    expect([pl.mission, S.runs.length, pl.look]).toEqual([null, 0, 'survet']);
    expect(pl.story.cd.f).toBeGreaterThan(0);
  });

  it('les invités qui courent arme au poing sont démasqués', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    const b = boat();
    board(pl, b);
    pl.weapon = 'pistol';
    pl.owned.pistol = true;
    Object.assign(pl.cmd, { run: true });
    pl.moving = true;
    for (let i = 0; i < 400 && !run0().vars.s.alarm; i++) {
      pl.moving = true;
      run(1);
    }
    expect(run0().vars.s.alarm).toBe(true);
    expect(ped('garde0').actor.aggressive).toBe(true);
  });

  it('à deux : l’équipier rejoint au Trocadéro, monte à bord et touche la moitié', () => {
    const a = player('Arsène'),
      b = player('Lupin');
    go(b, { x: FINALE_AT.x + 20, y: FINALE_AT.y });
    expect(act(a, 'start', 'f')).toBe(true);
    run(1);
    expect(b.invite).toMatchObject({ id: 'f', name: 'Arsène' });
    expect(act(b, 'join', 'f')).toBe(true);
    hold(a, 32);
    choose(a, 'jd');
    run(1);
    expect(b.choice.wait).toBe('Arsène');
    choose(a, 'abordage');
    run(1);
    // un vigile de plus pour un équipier de plus (moins un pour la diversion)
    expect(S.peds.filter((p) => p.actor?.key.startsWith('garde'))).toHaveLength(3);
    const boatB = boat();
    board(b, boatB); // l'équipier saute, le meneur reste sur le quai
    expect(a.mission.step).toBe('gala');
    const v = ped('vasselin');
    Object.assign(b, { x: v.x + 10, y: v.y });
    hold(b, 92);
    expect(a.mission.step).toBe('rocco');
    rocco(a);
    go(b, a);
    wave(a);
    vasselin(a);
    decide(a, 'bruler');
    run(14 * 60 + 2);
    expect([paid(a), paid(b)]).toEqual([40000, 20000]);
    expect(b.story.flags.contrat).toBe('brule');
  });

  it('la diversion et la farine ne démasquent pas les invités', () => {
    const pl = player('Arsène');
    plan(pl, 'jd', 'invite');
    const b = boat();
    go(pl, { x: b.x + 100, y: fromWall(b.dir > 0 ? 'S' : 'N', PATH.mid), low: true });
    run(2);
    expect(run0().vars.s.boom).toBe(true); // la diversion part quand la péniche est là
    board(pl, b);
    pl.weapon = 'fists';
    run(13 * 60);
    expect(run0().vars.s.daze).toBe(null);
    expect(ped('garde0').actor.aggressive).toBe(false);
    run0().vars.s.sus = 0.75;
    run(1);
    expect(run0().vars.s.flour).toBe(true);
    run(6 * 60);
    expect(ped('garde0').actor.aggressive).toBe(false);
    expect(run0().vars.s.alarm).toBeFalsy();
  });

  it('avec Pastis et Dédé, il reste un fourgon de CRS à combattre', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    rocco(pl);
    repel(pl, 'vig');
    expect(S.cars.filter((c) => c.actor?.key.startsWith('crs'))).toHaveLength(2);
  });

  it('les fourgons s’arrêtent près de Rocco sans l’écraser', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    rocco(pl);
    const r = ped('rocco'),
      hit = r.actor.hit,
      by = [];
    r.actor.hit = (p, dmg, kx, ky, src, ...rest) => (by.push(src), hit(p, dmg, kx, ky, src, ...rest));
    for (let i = 0; i < 40 * 60 && !ped('vig0.0'); i++) run(1);
    expect(ped('vig0.0')).toBeTruthy(); // venus par la route, l'équipage descend
    run(3 * 60);
    expect(by).not.toContain('car');
  });

  it('reprise à la vague : les fourgons attendent que l’équipe ait rejoint Rocco', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    contract(pl);
    rocco(pl);
    run0().time = 2;
    ped('rocco').hp = 0;
    ped('rocco').state = 'dead';
    run(3);
    expect(pl.mission).toBe(null);
    delete pl.story.cd.f;
    pl.story.at.f.vars.vx = FINALE_AT.x + 1500;
    go(pl, FINALE_AT);
    act(pl, 'start', 'f');
    run(30 * 60);
    expect(pl.mission).toMatchObject({ step: 'vague', text: 'Rejoins Rocco, les vigiles arrivent' });
    expect(car('vig0')).toBeUndefined();
    go(pl, ped('rocco'));
    run(2);
    expect(car('vig0')).toBeTruthy();
  });

  it('mort à bord, on se réveille à l’hôpital et pas sur le bateau', () => {
    const pl = player('Arsène');
    plan(pl, 'pd', 'invite');
    const b = boat();
    board(pl, b);
    pl.over = { type: 'dead', t: 1 };
    run(3);
    expect([pl.over, pl.boat, pl.low]).toEqual([null, null, false]);
    expect(Math.abs(pl.y - b.y)).toBeGreaterThan(60);
  });

  it('un renfort qui n’en est pas à la finale ne garde pas le choix du contrat', () => {
    const a = player('Arsène'),
      b = world.addPlayer('Renfort');
    go(b, { x: FINALE_AT.x + 20, y: FINALE_AT.y });
    act(a, 'start', 'f');
    run(1);
    act(b, 'join', 'f');
    run0().m.next('final');
    run(1);
    decide(a, 'vendre');
    expect(a.story.flags.contrat).toBe('vendu');
    expect(b.story.flags.contrat).toBeUndefined();
  });
});
