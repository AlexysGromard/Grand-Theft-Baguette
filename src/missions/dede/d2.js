// D2 « Le Siège du pont d'Iéna » : poser 3 mortiers, préparer le pont, tenir 3 vagues des gorilles de Vasselin,
// puis allumer. Deux méthodes. De face : les gorilles remontent le pont jusqu'aux mortiers. Barrage de véhicules à
// l'entrée nord : des casseurs s'acharnent dessus (s'il saute, tout le monde passe) et les autres font le tour par le
// quai, plus tard. On le répare entre les vagues. Kevin, l'ancien apprenti, mène la dernière : le battre ou le
// rallier, ce que la finale relit (flags.kevin).
import { sfxNear } from '../../core/sfx.js';
import { S } from '../../core/state.js';
import { hyp } from '../../core/utils.js';
import { HALF_ROAD, LANE, PARK, RC } from '../../world/layout.js';
import { BRIDGES, SEINE_ROW } from '../../world/seine.js';
import { blockers, coverage, extent } from './barricade.js';
import { bouquet } from './bouquet.js';

const bridge = BRIDGES.find((b) => b.kind === 'iena');
const NORTH = RC(SEINE_ROW) + HALF_ROAD, // bouts du tablier
  SOUTH = RC(SEINE_ROW + 1) - HALF_ROAD;
const MORTARS = [-60, 0, 60].map((dx) => ({ x: bridge.x + dx, y: SOUTH - 96 }));
const DEDE = { x: bridge.x, y: SOUTH - 40 };
const MOUTH = { x: bridge.x, y: NORTH + 60 };
const ZONE = { x0: bridge.x - bridge.half, x1: bridge.x + bridge.half, y0: NORTH + 4, y1: NORTH + 200 };
const QUAY = { x: bridge.x - 520, y: SOUTH - 20 }; // trottoir du quai rive gauche, à l'ouest
// par le trottoir jusqu'au pont, puis en le remontant (points rapprochés : tout droit, sans détour par les rues)
const QUAY_PATH = [-350, -200, -60]
  .map((dx) => ({ x: bridge.x + dx, y: SOUTH - 20 }))
  .concat({ x: bridge.x - 60, y: SOUTH - 70 });
const BARRED = 0.45, // part de la largeur à couvrir pour que le pont soit barré
  PREP = 90 * 60,
  PAUSE = 30 * 60, // entre deux vagues
  BREATHER = 5 * 60,
  DETOUR = 15 * 60, // retard de ceux qui font le tour d'un pont barré
  SMASH = 100 / (25 * 60), // un casseur vient à bout d'un véhicule en 25 s
  GIVE_UP = 100 * 60, // une vague coincée quelque part finit par se débiner
  MORTAR_HP = 260,
  DEDE_HP = 300,
  KEVIN_HP = 160;

const VILLAGE = { shirt: '#7a5cc7', pants: '#22242c', stripes: false, hairStyle: 'court' };
const KEVIN = { shirt: '#3fa7d6', pants: '#2b2b2b', hair: '#e3b23c', stripes: false, size: 0.95 };
const KEV = { name: 'Kevin', emoji: '🧢', color: '#3fa7d6' };
const GORILLE = { name: 'Gorille de Vasselin', emoji: '🕶️', color: '#7a5cc7' };

const night = () => S.clock >= 20 || S.clock < 6;
const clock = (f) => `${Math.floor(f / 3600)}:${String(Math.floor(f / 60) % 60).padStart(2, '0')}`;
// les fourgons des gorilles ne font pas partie de notre barrage
const barrierCars = () => S.cars.filter((c) => !c.actor?.key?.startsWith('van'));
const cover = () => coverage(barrierCars(), ZONE);
const wall = () => blockers(barrierCars(), ZONE);
const mortarsGauge = (m) => ({
  label: 'Mortiers',
  value: MORTARS.reduce((s, _, i) => s + (m.get(`mortier${i}`)?.hp || 0), 0) / (3 * MORTAR_HP),
});
const barredGauge = () => ({ label: 'Pont barré', value: Math.min(1, cover() / BARRED) });

/** Les camionnettes de Dédé, côté Trocadéro. `lost` : seulement rafistoler, et remplacer celles qui ont brûlé. */
function spawnTrucks(m, lost = false) {
  for (const [i, [model, dx]] of [
    ['master', -200],
    ['trafic', 200],
    ['kangoo', 300],
  ].entries()) {
    const key = `camionnette${i}`,
      a = lost && m.get(key);
    if (a && a.alive && !a.car.burning) {
      m.order(key, { hp: 100 });
      continue;
    }
    m.car(key, {
      model,
      at: { x: bridge.x + dx, y: RC(SEINE_ROW) + PARK },
      angle: 0,
      driver: false,
      color: '#c0392b',
      marker: 'prop',
    });
  }
}

/** Dédé sur le pont, avec son vieux pétard : il se défend. Faux si le plafond d'acteurs est atteint. */
const spawnDede = (m) =>
  !!m.ally('dede', {
    at: { ...DEDE, a: -Math.PI / 2 },
    look: { shirt: '#c0392b', pants: '#3b4a6b', hair: '#888', hairStyle: 'court', stripes: false },
    hp: DEDE_HP,
    weapon: 'pistol',
    follow: false,
  });

/** Dédé à terre ou plus un mortier : c'est fini. */
function lost(m) {
  if (!m.vars.dede) {
    m.vars.dede = spawnDede(m);
    return false;
  }
  if (!m.get('dede')?.alive) {
    m.news(
      "Pont d'Iéna : un artificier à terre. Les drones de Vasselin paradent au-dessus de la tour Eiffel.",
    );
    m.fail('Dédé est à terre.');
    return true;
  }
  const left = m.vars.posed === 3 ? m.alive('mortier') : 3;
  // retenu même après une reprise, où les mortiers sont rafistolés : la prime est pour qui n'en perd aucun
  if (left < 3 && left > 0 && !m.vars.perdu) {
    m.vars.perdu = true;
    m.say('dede', 'MA GINETTE ! Le mortier de mon grand-père ! Il en reste. Garde-les, bon sang !');
  }
  if (!left) {
    m.news(
      "Pont d'Iéna : le feu d'artifice tombe à l'eau. Paris Village offre un spectacle de drones « artisanaux ».",
    );
    m.fail('Les trois mortiers sont en miettes.');
    return true;
  }
  return false;
}

/* ---------- les assaillants ---------- */
/**
 * Un gorille en `at`, qui s'en prend à un mortier ('mortier'), à Dédé ('dede'), au meneur (true) ou au barrage
 * ('barrage'), après `delay` images. Il attend aussi son tour tant que le plafond d'acteurs est atteint : la vague
 * n'est pas vaincue sans s'être montrée.
 */
const goon = (m, at, weapon, goal, opts, delay = 0) =>
  m.vars.wave.queue.push({ at, weapon, goal, opts, delay });
/** Un gorille qui arrive par le quai : il suit le trottoir, puis attaque une fois sur le pont. */
const flank = (m, at, weapon, goal, delay = 0) =>
  goon(m, at, weapon, goal, { aggressive: false, path: [QUAY, ...QUAY_PATH] }, delay);
/** Il fait le tour d'un pont barré : par le quai, et plus tard. */
const detour = (m, i, weapon, goal) => flank(m, detourAt(i), weapon, goal, DETOUR);
/** Un casseur va cogner un véhicule du barrage. */
const smasher = (m, at) => goon(m, at, 'bat', 'barrage');

function muster(m, dt) {
  const w = m.vars.wave;
  w.queue = w.queue.filter((s) => {
    if (s.delay > 0) {
      s.delay -= dt;
      return true;
    }
    const { at, weapon, goal } = s,
      key = `f${w.n}.${w.keys.length}`,
      cars = wall(),
      car = goal === 'barrage' && cars[w.smashers.length % cars.length],
      // un seul point : avec un chemin, un ennemi ferait des allers et retours
      opts = car ? { aggressive: false, path: [stand(car)] } : s.opts,
      ped = m.foe(key, { at, weapon, look: VILLAGE, hp: weapon === 'shotgun' ? 80 : 60, ...opts });
    if (!ped) return true;
    w.keys.push(key);
    if (weapon === 'shotgun') w.big = key;
    if (car) w.smashers.push({ key, ped, car, hit: 0 });
    else if (opts) w.coming.push({ key, goal });
    else attack(m, key, goal === 'barrage' ? 'mortier' : goal);
    return false;
  });
  if (w.kevin) w.kevin = !spawnKevin(m);
}
function attack(m, key, goal) {
  if (goal === 'mortier') {
    const left = MORTARS.map((_, i) => `mortier${i}`).filter((k) => m.get(k)?.alive);
    m.order(key, { attack: left[Number(key.split('.')[1]) % (left.length || 1)] || true });
  } else m.order(key, { attack: goal });
}
function onBridge(m) {
  const w = m.vars.wave;
  w.coming = w.coming.filter(({ key, goal }) => {
    const a = m.get(key);
    if (a?.alive && a.x < bridge.x - 90) return true;
    if (a?.alive) attack(m, key, goal);
    return false;
  });
}

/** Où se plante un casseur : contre le flanc nord du véhicule. */
const stand = (c) => ({ x: c.x, y: c.y - extent(c).y / 2 - 10 });
/** Les casseurs cognent le barrage ; quand il cède, toute la bande se rue sur les mortiers. */
function smash(m, dt) {
  const w = m.vars.wave;
  w.smashing = false;
  if (!w.smashers.length) return;
  if (cover() < BARRED) {
    for (const s of w.smashers) attack(m, s.key, 'mortier');
    w.smashers = [];
    m.say(GORILLE, 'Le barrage a sauté ! Foncez sur les mortiers !');
    m.say('dede', 'Mon bouchon ! Ils ont fait sauter mon bouchon !');
    return;
  }
  const cars = wall().filter((c) => !c.burning);
  w.smashers = w.smashers.filter(({ ped }) => ped.hp > 0 && ped.state !== 'dead');
  for (const s of w.smashers) {
    if (!cars.includes(s.car)) {
      if (!cars.length) continue;
      s.car = cars[0];
      m.order(s.key, { path: [stand(s.car)] });
    }
    const { ped, car } = s;
    // à terre ou pris dans la bagarre, il ne cogne pas
    if (ped.state !== 'hold' || hyp(ped.x - car.x, ped.y - car.y) > car.m.l / 2 + 30) continue;
    w.smashing = true;
    ped.a = Math.atan2(car.y - ped.y, car.x - ped.x);
    car.hp -= SMASH * dt;
    if ((s.hit += dt) > 45) {
      s.hit = 0;
      ped.actN = (ped.actN || 0) + 1; // le coup de batte, vu par tous
      sfxNear(car.x, car.y, 500, 'crash', 1.5);
    }
    if (car.hp <= 0 && !car.burning) Object.assign(car, { hp: 0, burning: 150 });
  }
}
const barrierGauge = () => ({
  label: 'Barrage : on le défonce !',
  value: Math.max(0, Math.min(1, ...wall().map((c) => c.hp / 100))),
});
const north = (dx) => ({ x: bridge.x + dx, y: NORTH - 90 });
const quayAt = (i) => ({ x: QUAY.x - i * 30, y: QUAY.y });
const detourAt = (i) => ({ x: QUAY.x - 150 - i * 30, y: QUAY.y });
/** Deux gorilles de plus par équipier, là où la vague arrive. */
function extra(m, send) {
  for (let i = 1; i <= 2 * (m.team.length - 1); i++) send(i);
}

function onFoot(m) {
  if (m.vars.barre) {
    smasher(m, north(-20));
    smasher(m, north(20));
    detour(m, 0, 'bat', 'mortier');
    detour(m, 1, 'pistol', true);
    extra(m, (i) => detour(m, i + 1, 'pistol', true));
    m.say(GORILLE, 'Le pont est bouché ! Vous deux, cassez-moi ça ! Les autres, on fait le tour !');
  } else {
    goon(m, north(-60), 'bat', 'mortier');
    goon(m, north(-20), 'bat', 'mortier');
    goon(m, north(20), 'fists', 'mortier');
    goon(m, north(60), 'pistol', true);
    extra(m, (i) => goon(m, north(i * 25), 'pistol', true));
    m.say(GORILLE, 'Le maire veut des drones ! Cassez-moi ces pétoires !');
  }
}

/** Fourgons venant des bouts du quai, côté Trocadéro ; devant un pont barré, ils s'arrêtent net. */
function sendVans(m, sides) {
  const stop = m.vars.barre ? NORTH - 20 : NORTH + 110;
  for (const side of sides) {
    const key = side < 0 ? 'van0' : 'van1';
    m.car(key, {
      model: 'fourgon',
      at: { x: bridge.x + side * 900, y: RC(SEINE_ROW) - side * LANE },
      angle: side < 0 ? 0 : Math.PI,
      color: '#7a5cc7',
      route: [{ x: bridge.x + side * 50, y: stop }],
      speed: 55,
      marker: 'foe',
    });
    m.vars.wave.vans.push({ key, side, t: 0 });
  }
}

function fourgons(m) {
  sendVans(m, [-1, 1]);
  if (m.vars.barre) {
    detour(m, 0, 'bat', 'mortier');
    detour(m, 1, 'fists', 'mortier');
    extra(m, (i) => detour(m, i + 1, 'pistol', true));
  } else extra(m, (i) => flank(m, quayAt(i), 'pistol', true));
  m.say('dede', "Des camionnettes violettes ! Des deux côtés ! Je les reconnais à l'oreille. La bonne.");
}

/** Les gorilles descendent quand leur fourgon s'arrête (arrivé, détruit, ou coincé trop longtemps). */
function unload(m, dt) {
  const w = m.vars.wave;
  w.vans = w.vans.filter((v) => {
    const a = m.get(v.key);
    v.t += dt;
    if (a?.alive && v.t < 12 * 60 && !(a.arrived && Math.abs(a.car.fwd) < 0.6)) return true;
    const c = a?.car;
    m.order(v.key, { stop: true });
    // par les portières, des deux côtés du fourgon
    const door = (k) =>
      c
        ? {
            x: c.x - Math.sin(c.a) * k * (c.m.w / 2 + 16),
            y: c.y + Math.cos(c.a) * k * (c.m.w / 2 + 16),
          }
        : north(k * 60);
    if (m.vars.barre) smasher(m, door(1));
    else {
      goon(m, door(1), 'pistol', true);
      goon(m, door(-1), 'bat', 'mortier');
    }
    return false;
  });
}

function spawnKevin(m) {
  // tant qu'il hésite, un passant : ni gorille ni protégé, personne ne l'alerte ni ne lui tire dessus
  const k = m.walker('kevin', {
    at: QUAY,
    weapon: 'pistol',
    look: KEVIN,
    hp: KEVIN_HP,
    speed: 1.4,
    path: QUAY_PATH,
  });
  if (!k) return false;
  Object.assign(m.vars, { kevin: 'attend', asked: false });
  m.say(KEV, 'Salut patron ! Désolé, chez Vasselin y a la mutuelle et les tickets-resto !');
  m.say('dede', 'KEVIN ? Mon apprenti ? Le petit qui confondait la mèche et le lacet ?');
  return true;
}

/** Dernière vague : Kevin par le quai, et un fourgon par le Trocadéro. */
function kevinWave(m) {
  flank(m, quayAt(1), 'pistol', 'dede');
  flank(m, quayAt(2), 'bat', 'mortier');
  if (!m.vars.barre) flank(m, quayAt(3), 'shotgun', true);
  sendVans(m, [1]);
  extra(m, (i) => flank(m, quayAt(i + 3), 'pistol', true));
  m.vars.wave.kevin = true;
  m.vars.kevin = 'absent';
}

/* ---------- Kevin ---------- */
/** Il a choisi son camp : le passant devient un gorille armé, là où il est. */
function fightKevin(m, line) {
  const a = m.get('kevin');
  m.vars.kevin = 'combat';
  m.remove('kevin');
  if (m.foe('kevin', { at: { x: a.x, y: a.y }, weapon: 'pistol', look: KEVIN, hp: KEVIN_HP }))
    m.order('kevin', { hp: a.hp, attack: true });
  m.say(KEV, line);
}

function rally(m) {
  const a = m.get('kevin');
  m.vars.kevin = 'rallie';
  m.remove('kevin');
  m.ally('kevin', { at: { x: a.x, y: a.y }, look: KEVIN, hp: 200, weapon: 'pistol', follow: false });
  m.order('kevin', { go: { x: DEDE.x + 40, y: DEDE.y } });
  // ses collègues perdent le moral : le plus gros s'en va
  const { big } = m.vars.wave;
  if (big && m.get(big)?.alive) m.remove(big);
  m.say(KEV, 'Ma blouse... Avec mon prénom brodé ? Bon. Les gars, je démissionne !');
  m.say(GORILLE, 'Et mes tickets-resto ?! Kevin ! KEVIN !');
  m.say('dede', "Mon petit ! Viens là. Non, pas là, à gauche, j'entends rien de ce côté.");
}

/** Le combat a commencé sans réponse : une nouvelle étape efface la question de l'écran. */
const unask = (m) => m.vars.asked && m.step === 'vague3' && m.next('vague3b');

function kevinStep(m) {
  const v = m.vars,
    k = m.get('kevin');
  if (v.kevin === 'absent' || v.kevin === 'rallie' || v.kevin === 'battu') return;
  if (!k?.alive) {
    if (v.kevin === 'attend') unask(m);
    v.kevin = 'battu';
    m.say(KEV, 'Aïe... Dites à Vasselin que je pose un arrêt maladie.');
    m.say('dede', 'Il a toujours eu la tête dure. Pas assez, visiblement.');
    return;
  }
  if (v.kevin !== 'attend') return;
  if (k.hp < KEVIN_HP) {
    unask(m);
    return fightKevin(m, "TU M'AS TIRÉ DESSUS ! La mutuelle va prendre cher !");
  }
  if (v.asked) return;
  if (m.near(k, 240) || hyp(k.x - DEDE.x, k.y - DEDE.y) < 160) {
    v.asked = true;
    m.order('kevin', { path: [{ x: k.x, y: k.y }] });
    m.choice(
      'Kevin hésite, le doigt sur la télécommande des drones.',
      [
        { id: 'rallie', label: '« Dédé a gardé ta blouse. Reviens. »' },
        { id: 'battu', label: '« Tes drones, tu vas les bouffer. »' },
      ],
      (ctx, id) => {
        const kev = ctx.get('kevin');
        if (ctx.vars.kevin !== 'attend' || !kev?.alive) return;
        if (id === 'rallie' && kev.hp >= KEVIN_HP) rally(ctx);
        else fightKevin(ctx, "Très bien. Moi aussi, j'ai appris à faire des étincelles !");
      },
      // sans réponse, il se vexe
      { default: 'battu', time: 15 * 60 },
    );
  }
}

/** Ce que Dédé retient de la manière. */
function methodLine(v, st) {
  if (st.civHits > 0) return 'Superbe. Les passants touchés sont priés de ne pas porter plainte.';
  if (v.tenu) return "Boucher un pont et attendre ? C'est ça, le génie parisien.";
  if (st.damageTaken < 20) return "Pas une égratignure ? T'étais sûr d'être là ?";
  if (st.kills >= 10)
    return `${st.kills} gorilles au tapis ! HEIN ? Moi je n'en ai compté que trois et demi.`;
  return 'Tu tiens un pont comme un taulier tient son comptoir. Chapeau.';
}

/* ---------- les vagues ---------- */
/** Le temps de se préparer : avant la première vague, entre deux, et à la reprise. */
function countdown(m, dt, next) {
  if (lost(m)) return;
  if (cover() >= BARRED && !m.vars.bouchon) {
    m.vars.bouchon = true;
    m.say('dede', "Ça, c'est un bouchon ! Le périph un vendredi soir. Bravo.");
  }
  if ((m.vars.prep -= dt) <= 0) m.next(next);
}
const ready = (next) => ({
  at: () => DEDE,
  hint: "E - On est prêts, qu'ils viennent !",
  hold: 60,
  do: (m) => m.next(next),
});
const prepTarget = () =>
  cover() >= BARRED ? { ...DEDE, label: 'Dédé' } : { ...MOUTH, label: 'Entrée nord du pont' };

/** Pause avant la vague `n` : on y reprend après un échec, avec le temps de refaire le barrage. */
function pause(n) {
  const next = `vague${n}`;
  return {
    n: 3,
    checkpoint: true,
    text: (m) => `La vague ${n}/3 approche (${clock(m.vars.prep)})`,
    hint: () =>
      cover() >= BARRED
        ? 'Barrage en place. E près de Dédé pour lancer.'
        : "Refais le barrage à l'entrée nord, ou E près de Dédé pour les attendre de face.",
    target: prepTarget,
    gauge: barredGauge,
    use: ready(next),
    enter(m) {
      m.vars.prep = m.resume === `pause${n}` ? PREP : PAUSE;
      // les fourgons abandonnés dégagent le pont ; le cousin de Dédé rafistole ou remplace les camionnettes
      m.remove('van0');
      m.remove('van1');
      spawnTrucks(m, true);
      m.say(
        'dede',
        'Ils reprennent leur souffle. Mon cousin rafistole les camionnettes au gros scotch. Vite !',
      );
    },
    update: (m, dt) => countdown(m, dt, next),
  };
}

function wave(n, label, spawn, next) {
  return {
    n: 3,
    text: `Vague ${n}/3 : ${label}`,
    hint: (m) => {
      const w = m.vars.wave;
      if (w.wait > 0) return 'Ils arrivent ! Mets-toi à couvert et vise.';
      if (w.smashers.length) return 'Descends les casseurs avant que le barrage saute !';
      if (n === 3 && m.vars.kevin === 'rallie') return 'Kevin est avec nous : finis ses anciens collègues.';
      if (n === 3 && (m.vars.kevin === 'combat' || m.vars.kevin === 'battu'))
        return 'Kevin a choisi Vasselin : protège les mortiers.';
      if (n === 3) return "Kevin arrive par le quai, à l'ouest. Ne le touche pas si tu veux lui parler.";
      return m.vars.barre
        ? "Le barrage tient : les autres font le tour par le quai, à l'ouest."
        : 'Ils foncent sur les mortiers : arrête-les sur le pont.';
    },
    target: (m) =>
      m.vars.wave.smashing ? { ...MOUTH, label: 'Le barrage' } : { ...MORTARS[1], label: 'Les mortiers' },
    gauge: (m) => (m.vars.wave.smashing ? barrierGauge() : mortarsGauge(m)),
    enter(m) {
      m.vars.wave = { n, wait: BREATHER, t: 0, keys: [], queue: [], vans: [], coming: [], smashers: [] };
    },
    update(m, dt) {
      if (lost(m)) return;
      const w = m.vars.wave;
      if (w.wait > 0) {
        if ((w.wait -= dt) <= 0) {
          m.vars.barre = cover() >= BARRED;
          m.vars.tenu ||= m.vars.barre;
          spawn(m);
        }
        return;
      }
      unload(m, dt);
      muster(m, dt);
      onBridge(m);
      smash(m, dt);
      if (n === 3) kevinStep(m);
      // le temps ne compte qu'une fois la vague arrivée
      if (w.keys.length && (w.t += dt) > GIVE_UP) {
        w.keys.forEach((k) => m.remove(k));
        Object.assign(w, { queue: [], vans: [], smashers: [], kevin: false });
        if (n === 3 && m.vars.kevin !== 'rallie') {
          m.remove('kevin');
          m.vars.kevin = 'battu';
        }
        m.say(GORILLE, "Il est tard, j'ai un métro à prendre. On se rappelle !");
      }
      const done =
        w.keys.length && !w.vans.length && !w.queue.length && w.keys.every((k) => !m.get(k)?.alive);
      if (done && (n < 3 || m.vars.kevin === 'rallie' || m.vars.kevin === 'battu')) m.next(next);
    },
  };
}
const lastWave = wave(3, 'Kevin, par le quai', kevinWave, 'allumer');

export default {
  id: 'd2',
  title: "Le Siège du pont d'Iéna",
  pitch: 'Poser les mortiers sur le pont, et tenir tête aux gorilles de Vasselin le temps de tout allumer.',
  reward: 10000,
  risk: 'élevé',
  coop: true,
  place: 'pont_iena',
  total: 4,
  first: 'poser',
  setup(m) {
    Object.assign(m.vars, { posed: 0, kevin: 'battu', barre: false, dede: spawnDede(m) });
    // trois camionnettes à Dédé, garées côté Trocadéro : de quoi barrer le pont
    spawnTrucks(m);
    if (S.players.length === 1 && !night()) {
      S.clock = 22;
      m.say(
        'dede',
        "Un feu d'artifice en plein jour ? HEIN ? On attend la nuit. ... Voilà, il est 22 heures.",
      );
    }
    // de quoi tenir : le matériel de Dédé, repris à la fin
    m.lend('pistol', 150);
    m.lend('grenade', 4);
    if (m.resume) {
      // reprise : les mortiers sont restés sur le pont
      m.vars.posed = 3;
      MORTARS.forEach((at, i) => m.prop(`mortier${i}`, { at, kind: 'mortar', hp: MORTAR_HP }));
      m.say('dede', 'Te revoilà ! Mes mortiers ont tenu, par miracle. Tiens, mon pétard. On reprend.');
      return;
    }
    m.carry('mallette');
    m.say('dede', 'Ce soir, Vasselin répète son spectacle de drones. On va lui montrer un VRAI bouquet.');
    m.say('dede', 'Pose mes trois mortiers sur le pont. Le pétard et les grenades, je les veux de retour.');
  },
  cleanup(m, issue) {
    if (issue === 'win') return;
    if (issue === 'death') m.sms('dede', 'Tu es mort pendant MON spectacle ? Quel manque de tenue.');
    else if (issue === 'abort') m.sms('dede', "Tu te barres ? Même Kevin n'a pas fait ça. Enfin, si.");
    else m.sms('dede', 'Raté. Les drones ont gagné. HEIN ? Ne me le répète pas, justement.');
  },
  steps: {
    poser: {
      n: 1,
      text: (m) => `Pose les mortiers sur le pont (${m.vars.posed}/3)`,
      hint: 'Va sur le repère et maintiens E',
      target: (m) => ({ ...MORTARS[Math.min(2, m.vars.posed)], label: `Mortier ${m.vars.posed + 1}` }),
      use: {
        at: (m) => MORTARS[m.vars.posed],
        hint: 'E - Poser le mortier',
        hold: 80,
        do(m) {
          const i = m.vars.posed;
          if (!m.prop(`mortier${i}`, { at: MORTARS[i], kind: 'mortar', hp: MORTAR_HP })) return;
          m.vars.posed++;
          if (i < 2) return;
          m.carry(null);
          m.next('preparer');
        },
      },
      update: (m) => {
        lost(m);
      },
    },
    preparer: {
      n: 2,
      text: (m) => `Prépare le pont (${clock(m.vars.prep)})`,
      hint: () =>
        cover() >= BARRED
          ? 'Pont barré ! E près de Dédé pour lancer quand tu veux.'
          : "Gare les camionnettes en travers de l'entrée nord, ou E près de Dédé pour te battre de face.",
      target: prepTarget,
      gauge: barredGauge,
      use: ready('vague1'),
      enter(m) {
        m.vars.prep = PREP;
        m.say(
          'dede',
          'Ils arrivent dans une minute et demie. De face : tiens-les à coups de pétard, devant mes mortiers.',
        );
        m.say(
          'dede',
          'Ou barre le pont avec mes camionnettes : ils devront les casser ou faire le tour. Toi, tu les cueilles.',
        );
      },
      update: (m, dt) => countdown(m, dt, 'vague1'),
    },
    vague1: wave(1, 'les gorilles à pied', onFoot, 'pause2'),
    pause2: pause(2),
    vague2: wave(2, 'les fourgons', fourgons, 'pause3'),
    pause3: pause(3),
    vague3: lastWave,
    // la même vague, Kevin ayant choisi son camp sans attendre la réponse
    vague3b: { ...lastWave, text: 'Vague 3/3 : Kevin a choisi son camp', enter() {} },
    allumer: {
      n: 4,
      text: 'Allume les mortiers',
      hint: 'Place-toi juste devant les tubes',
      target: () => ({ x: MORTARS[1].x, y: MORTARS[1].y + 24, label: 'Allumage' }),
      use: {
        at: () => ({ x: MORTARS[1].x, y: MORTARS[1].y + 24 }),
        hint: 'E - Allumer le bouquet',
        hold: 150,
        do: (m) => m.next('bouquet'),
      },
      enter(m) {
        m.say(
          'dede',
          'Ils se débinent ! Allume ! Mon briquet ? Dans ma veste. Ma veste ? À Vitry. Débrouille-toi !',
        );
      },
      update: (m) => {
        lost(m);
      },
    },
    bouquet: {
      n: 4,
      text: 'Admire le bouquet !',
      hint: "Regarde en l'air",
      target: () => null,
      enter(m) {
        m.vars.show = 0;
        m.say(
          'dede',
          "OH... OH ! J'entends ! J'ENTENDS TOUT ! C'est le plus beau jour de mes trois doigts !",
        );
        m.news("Feu d'artifice géant au pont d'Iéna : les drones de Vasselin pleuvent dans la Seine.");
      },
      update(m, dt) {
        const v = m.vars,
          before = Math.floor(v.show / 14);
        v.show += dt;
        if (Math.floor(v.show / 14) > before)
          MORTARS.forEach((p, i) => {
            if (m.get(`mortier${i}`)?.alive) bouquet(p, 1, 6);
          });
        if (v.show < 6 * 60) return;
        const whole = m.alive('mortier') === 3 && !v.perdu,
          rallied = v.kevin === 'rallie';
        m.say('dede', methodLine(v, m.stats));
        m.win({
          bonus: (whole ? 1000 : 0) + (rallied ? 500 : 0),
          note: `${whole ? 'Aucun mortier perdu' : 'Bouquet un peu dégarni'}, Kevin ${rallied ? 'est rentré au bercail' : 'est en arrêt maladie'}`,
          flags: { kevin: v.kevin }, // la finale relit ce choix
        });
      },
    },
  },
};
export { BARRED, DEDE, MORTARS, ZONE };
