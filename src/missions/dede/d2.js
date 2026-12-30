// D2 « Le Siège du pont d'Iéna » : poser 3 mortiers, préparer le pont, tenir 3 vagues des gorilles de Vasselin,
// puis allumer. Deux méthodes : tenir au combat, ou barrer l'entrée nord avec des véhicules (moins d'assaillants,
// presque tous par le quai). Kevin, l'ancien apprenti, mène la dernière vague : le battre ou le rallier, ce que la
// finale relit (flags.kevin).
import { S } from '../../core/state.js';
import { hyp } from '../../core/utils.js';
import { HALF_ROAD, LANE, PARK, RC } from '../../world/layout.js';
import { BRIDGES, SEINE_ROW } from '../../world/seine.js';
import { coverage } from './barricade.js';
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
  BREATHER = 5 * 60,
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
const cover = () => coverage(S.cars, ZONE);
const mortarsGauge = (m) => ({
  label: 'Mortiers',
  value: MORTARS.reduce((s, _, i) => s + (m.get(`mortier${i}`)?.hp || 0), 0) / (3 * MORTAR_HP),
});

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
  if (m.vars.posed === 3 && !m.alive('mortier')) {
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
 * Un gorille en `at`, qui s'en prend à un mortier ('mortier'), à Dédé ('dede') ou au meneur (true). Il attend son
 * tour dans la file tant que le plafond d'acteurs est atteint : la vague n'est pas vaincue sans s'être montrée.
 */
const goon = (m, at, weapon, goal, opts) => m.vars.wave.queue.push({ at, weapon, goal, opts });
/** Un gorille qui arrive par le quai : il suit le trottoir, puis attaque une fois sur le pont. */
const flank = (m, at, weapon, goal) => goon(m, at, weapon, goal, { aggressive: false, path: QUAY_PATH });
function muster(m) {
  const w = m.vars.wave;
  w.queue = w.queue.filter(({ at, weapon, goal, opts }) => {
    const key = `f${w.n}.${w.keys.length}`;
    if (!m.foe(key, { at, weapon, look: VILLAGE, hp: weapon === 'shotgun' ? 80 : 60, ...opts })) return true;
    w.keys.push(key);
    if (opts) w.coming.push({ key, goal });
    else attack(m, key, goal);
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
const north = (dx) => ({ x: bridge.x + dx, y: NORTH - 90 });
const quayAt = (i) => ({ x: QUAY.x - i * 30, y: QUAY.y });
const extra = (m, at, send = goon) => {
  // un gorille de plus par équipier
  for (let i = 1; i < m.team.length; i++) send(m, at(i), 'pistol', true);
};

function onFoot(m) {
  if (m.vars.barre) {
    goon(m, north(0), 'pistol', true);
    flank(m, quayAt(0), 'bat', 'mortier');
    flank(m, quayAt(1), 'fists', 'mortier');
    m.say(GORILLE, 'Le pont est bouché ! Faites le tour par le quai, bande de cornichons !');
  } else {
    goon(m, north(-60), 'bat', 'mortier');
    goon(m, north(-20), 'bat', 'mortier');
    goon(m, north(20), 'fists', 'mortier');
    goon(m, north(60), 'pistol', true);
    m.say(GORILLE, 'Le maire veut des drones ! Cassez-moi ces pétoires !');
  }
  extra(m, (i) => north(i * 25));
}

function vans(m) {
  const stop = m.vars.barre ? NORTH - 20 : NORTH + 110;
  // un de chaque bout du quai, côté Trocadéro
  for (const [i, side] of [-1, 1].entries()) {
    const key = `van${i}`;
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
    goon(m, door(1), 'pistol', true);
    if (!m.vars.barre) goon(m, door(-1), 'bat', 'mortier');
    else if (v.side < 0) flank(m, quayAt(0), 'bat', 'mortier');
    if (v.side < 0) extra(m, (i) => quayAt(i + 1), flank);
    return false;
  });
}

function spawnKevin(m) {
  const k = m.foe('kevin', {
    at: QUAY,
    weapon: 'pistol',
    look: KEVIN,
    hp: KEVIN_HP,
    aggressive: false,
    path: QUAY_PATH,
  });
  if (!k) return false;
  Object.assign(m.vars, { kevin: 'attend', asked: false });
  m.say(KEV, 'Salut patron ! Désolé, chez Vasselin y a la mutuelle et les tickets-resto !');
  m.say('dede', 'KEVIN ? Mon apprenti ? Le petit qui confondait la mèche et le lacet ?');
  return true;
}

function quay(m) {
  flank(m, quayAt(1), 'pistol', 'dede');
  flank(m, quayAt(2), 'bat', 'mortier');
  flank(m, quayAt(3), 'shotgun', true);
  extra(m, (i) => quayAt(i + 3), flank);
  m.vars.wave.kevin = true;
  m.vars.kevin = 'absent';
}

/* ---------- Kevin ---------- */
function fightKevin(m, line) {
  m.vars.kevin = 'combat';
  m.order('kevin', { aggressive: true, attack: true });
  m.say(KEV, line);
}

function rally(m) {
  const a = m.get('kevin');
  m.vars.kevin = 'rallie';
  m.remove('kevin');
  m.ally('kevin', { at: { x: a.x, y: a.y }, look: KEVIN, hp: 200, weapon: 'pistol', follow: false });
  m.order('kevin', { go: { x: DEDE.x + 40, y: DEDE.y } });
  // ses collègues perdent le moral : le plus gros s'en va
  const big = m.vars.wave.keys.find((k, i) => i === 2 && m.get(k)?.alive);
  if (big) m.remove(big);
  m.say(KEV, 'Ma blouse... Avec mon prénom brodé ? Bon. Les gars, je démissionne !');
  m.say(GORILLE, 'Et mes tickets-resto ?! Kevin ! KEVIN !');
  m.say('dede', "Mon petit ! Viens là. Non, pas là, à gauche, j'entends rien de ce côté.");
}

function kevinStep(m) {
  const v = m.vars,
    k = m.get('kevin');
  if (v.kevin === 'absent' || v.kevin === 'rallie' || v.kevin === 'battu') return;
  if (!k?.alive) {
    v.kevin = 'battu';
    m.say(KEV, 'Aïe... Dites à Vasselin que je pose un arrêt maladie.');
    m.say('dede', 'Il a toujours eu la tête dure. Pas assez, visiblement.');
    return;
  }
  if (v.kevin !== 'attend') return;
  if (k.hp < KEVIN_HP) return fightKevin(m, "TU M'AS TIRÉ DESSUS ! La mutuelle va prendre cher !");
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
  if (v.bouchon) return "Boucher un pont et attendre ? C'est ça, le génie parisien.";
  if (st.damageTaken < 20) return "Pas une égratignure ? T'étais sûr d'être là ?";
  if (st.kills >= 10)
    return `${st.kills} gorilles au tapis ! HEIN ? Moi je n'en ai compté que trois et demi.`;
  return 'Tu tiens un pont comme un taulier tient son comptoir. Chapeau.';
}

/* ---------- les vagues ---------- */
function wave(n, label, spawn, next) {
  return {
    n: 3,
    // une vague perdue se reprend là, mortiers en place
    checkpoint: n > 1,
    text: `Vague ${n}/3 : ${label}`,
    hint: (m) =>
      m.vars.wave.wait > 0
        ? 'Ils arrivent ! Mets-toi à couvert et vise.'
        : n === 3
          ? "Kevin arrive par le quai, à l'ouest. Ne le touche pas si tu veux lui parler."
          : m.vars.barre
            ? "Le barrage tient : surveille le quai, à l'ouest."
            : "Repousse-les avant qu'ils cassent les mortiers.",
    target: () => ({ ...MORTARS[1], label: 'Les mortiers' }),
    gauge: mortarsGauge,
    enter(m) {
      m.vars.wave = { n, wait: BREATHER, t: 0, keys: [], queue: [], vans: [], coming: [] };
    },
    update(m, dt) {
      if (lost(m)) return;
      const w = m.vars.wave;
      if (w.wait > 0) {
        if ((w.wait -= dt) <= 0) {
          m.vars.barre = cover() >= BARRED;
          spawn(m);
        }
        return;
      }
      unload(m, dt);
      muster(m);
      onBridge(m);
      if (n === 3) kevinStep(m);
      // le temps ne compte qu'une fois la vague arrivée
      if (w.keys.length && (w.t += dt) > GIVE_UP) {
        w.keys.forEach((k) => m.remove(k));
        Object.assign(w, { queue: [], vans: [], kevin: false });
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
    for (const [i, [model, dx]] of [
      ['master', -200],
      ['trafic', 200],
      ['kangoo', 300],
    ].entries())
      m.car(`camionnette${i}`, {
        model,
        at: { x: bridge.x + dx, y: RC(SEINE_ROW) + PARK },
        angle: 0,
        driver: false,
        color: '#c0392b',
        marker: 'prop',
      });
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
      hint: (m) =>
        cover() >= BARRED
          ? 'Pont barré ! E près de Dédé pour lancer quand tu veux.'
          : "Gare les camionnettes en travers de l'entrée nord, ou E près de Dédé si tu préfères te battre.",
      target: () =>
        cover() >= BARRED ? { ...DEDE, label: 'Dédé' } : { ...MOUTH, label: 'Entrée nord du pont' },
      gauge: () => ({ label: 'Pont barré', value: Math.min(1, cover() / BARRED) }),
      use: {
        at: () => DEDE,
        hint: "E - On est prêts, qu'ils viennent !",
        hold: 60,
        do: (m) => m.next('vague1'),
      },
      enter(m) {
        m.vars.prep = PREP;
        m.say(
          'dede',
          "Ils arrivent dans une minute et demie. T'as une pétoire ? Une grenade ? N'importe quoi !",
        );
        m.say(
          'dede',
          "Ou tu barres le pont avec mes camionnettes : ils devront passer par le quai, à l'ouest.",
        );
      },
      update(m, dt) {
        if (lost(m)) return;
        if (cover() >= BARRED && !m.vars.bouchon) {
          m.vars.bouchon = true;
          m.say('dede', "Ça, c'est un bouchon ! Le périph un vendredi soir. Bravo.");
        }
        if ((m.vars.prep -= dt) <= 0) m.next('vague1');
      },
    },
    vague1: wave(1, 'les gorilles à pied', onFoot, 'vague2'),
    vague2: wave(2, 'les fourgons', vans, 'vague3'),
    vague3: wave(3, 'Kevin, par le quai', quay, 'allumer'),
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
        const whole = m.alive('mortier') === 3,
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
