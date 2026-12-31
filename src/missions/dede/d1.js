// D1 « La Poudre » : reprendre le camion d'artifices à Vitry et le ramener à Dédé sans le secouer. La cargaison
// (poudre) baisse avec chaque dégât du camion ; à zéro, c'est le bouquet final. Deux méthodes : en douce (la nuit,
// les vigiles voient mal, et on s'arrête au contrôle) ou en force ; les bretelles du périph l'évitent.
import { S } from '../../core/state.js';
import { PI, angDiff, hyp, pick } from '../../core/utils.js';
import { blocks } from '../../world/city.js';
import { snapToRoad } from '../../world/gps.js';
import { HALF_ROAD, LANE, RC, RING, SIDEWALK } from '../../world/layout.js';
import { AXIS, WALL1 } from '../../world/periph.js';
import { bouquet } from './bouquet.js';

const zone = blocks.flat().find((b) => b.name === 'Vitry-sur-Seine' && b.type === 'usine');
// au milieu de la cour de chargement, entre les hangars et les conteneurs
const TRUCK = { x: (zone.x0 + zone.x1) / 2, y: zone.y1 - SIDEWALK - 128 };
// porte d'Italie : les CRS au milieu du pont qui enjambe le périph, côté Paris
const BARRAGE = { x: RC(RING + 6), y: AXIS.y1 - 70 };
const champ = blocks.flat().find((b) => b.name === 'Champ-de-Mars');
// dans la voie qui longe le Champ-de-Mars, devant Dédé
const DROP = { x: (champ.x0 + champ.x1) / 2, y: champ.y0 - HALF_ROAD + LANE };

// part de la cargaison perdue par point de vie du camion : à environ 80 points de dégâts, tout saute
const FRAGILE = 1.2;
const CHECK_R = 320, // arrêté à cette distance du barrage, côté banlieue : contrôle (un bouchon tient à l'écart)
  CHECK_TIME = 3 * 60;
const NIGHT_RANGE = 130,
  DAY_RANGE = 220,
  CONE = 1.3; // ouverture du cône de vue des vigiles (radians)

const VIGILE = { shirt: '#22305c', pants: '#1a1a1a', stripes: false, hairStyle: 'court' };
const CRS = { shirt: '#18213d', pants: '#10151f', helmet: '#10151f', stripes: false };
const SILENT = ['fists', 'baguette', 'opinel']; // de quoi assommer sans bruit
const CHEF = { name: 'Brigadier Moreau', emoji: '👮', color: '#4a6fd0' };
const GARDE = { name: 'Vigile de la mairie', emoji: '🔦', color: '#8a8f9a' };

const isNight = () => S.clock >= 20 || S.clock < 6;
const driverOf = (m, c) => m.team.find((pl) => pl.car === c) || null;
const truck = (m) => m.get('camion');
const truckTarget = (m) => ({ x: truck(m).x, y: truck(m).y, label: "Camion d'artifices" });
/** Descendu, ou le camion volé par un autre : c'est lui qu'il faut retrouver, pas la livraison. */
const manned = (m) => !truck(m) || !!driverOf(m, truck(m).car);
const inParis = (c) =>
  !c.low && c.x > AXIS.x0 + WALL1 && c.x < AXIS.x1 - WALL1 && c.y > AXIS.y0 + WALL1 && c.y < AXIS.y1 - WALL1;
const gauge = (m) => ({ label: 'Poudre', value: Math.max(0, m.vars.poudre / 100) });
const suspicion = (m) => {
  const v = m.spotted('vigile');
  return v > 0.05 && !m.vars.alerte ? { label: 'Repéré', value: v } : null;
};

const spawnTruck = (m) =>
  m.car('camion', {
    model: 'porteur',
    at: TRUCK,
    angle: Math.PI,
    driver: false,
    color: '#c8102e',
    marker: 'target',
  });

/* ---------- Vitry ---------- */
/**
 * Un coup dans le dos d'un vigile qui ne se méfie pas l'assomme : il tombe sans donner l'alerte. Le moteur
 * alerterait dès le premier coup : la mission reprend donc elle-même celui-là.
 */
function dozy(p) {
  if (!p) return;
  const awake = p.actor.hit;
  p.actor.hit = (g, dmg, kx, ky, src, kt, by = null) => {
    const A = g.actor,
      sneak =
        by &&
        !by.car &&
        SILENT.includes(by.weapon) &&
        hyp(by.x - g.x, by.y - g.y) < 60 &&
        Math.abs(angDiff(g.a, Math.atan2(by.y - g.y, by.x - g.x))) > PI / 2 &&
        g.state === 'hold' &&
        !A.engaged &&
        !(A.sus > 0.25);
    if (!sneak) return awake(g, dmg, kx, ky, src, kt, by);
    Object.assign(g, { hp: 0, state: 'knock', timer: 30, vx: kx * 0.4, vy: ky * 0.4, spin: 0, cone: 0 });
  };
}

function guards(m) {
  const night = isNight(),
    range = night ? NIGHT_RANGE : DAY_RANGE,
    guard = (path) => ({ path, range, fov: CONE }),
    y = TRUCK.y;
  // ronde au sud de la cour, ronde à l'entrée ouest, et le chef qui garde un oeil sur le camion
  dozy(
    m.foe('vigile1', {
      at: { x: zone.x0 + 80, y: y + 100 },
      weapon: 'bat',
      look: VIGILE,
      guard: guard([
        { x: zone.x0 + 80, y: y + 100 },
        { x: zone.x1 - 80, y: y + 100 },
      ]),
    }),
  );
  dozy(
    m.foe('vigile2', {
      at: { x: zone.x0 + 30, y: zone.y0 + 100 },
      weapon: 'fists',
      look: VIGILE,
      guard: guard([
        { x: zone.x0 + 30, y: zone.y0 + 100 },
        { x: zone.x0 + 30, y: y + 80 },
      ]),
    }),
  );
  if (!night)
    dozy(
      m.foe('vigile3', {
        at: { x: TRUCK.x + 150, y, a: Math.PI },
        weapon: 'pistol',
        look: VIGILE,
        guard: { range, fov: CONE },
      }),
    );
  m.vars.gardes = true;
}

/** La cargaison suit les dégâts du camion. Vrai si la mission change de cours (tout saute). */
function cargo(m) {
  const a = truck(m),
    v = m.vars;
  if (!a?.alive) {
    m.next('boum');
    return true;
  }
  if (a.hp < v.hp) v.poudre -= (v.hp - a.hp) * FRAGILE;
  v.hp = a.hp; // réparé au garage, la carrosserie remonte, pas la cargaison
  if (v.poudre <= 0) {
    m.next('boum');
    return true;
  }
  if (v.poudre < 60 && !v.warn60) {
    v.warn60 = true;
    m.say('dede', "HEIN ? J'entends crépiter jusqu'ici ! Doucement avec mes bombinettes !");
  }
  if (v.poudre < 30 && !v.warn30) {
    v.warn30 = true;
    m.say('dede', "Encore un pet de travers et c'est le 14 juillet sur tes genoux !");
  }
  return false;
}

/** Surveillance de la cour : les vigiles s'éveillent, et le vol du camion fait passer à la suite. */
function yard(m) {
  const v = m.vars,
    a = truck(m);
  if (!v.gardes && m.near(TRUCK, 1400)) guards(m);
  if (!v.alerte && m.spotted('vigile') >= 1) {
    v.alerte = true;
    m.say(GARDE, 'ALERTE ! On touche au stock de la mairie !');
    m.say('dede', "Ils t'ont vu ? Tant pis, fonce ! Le bruit, ça me connaît.");
  }
  if (a && driverOf(m, a.car)) {
    m.next('barrage');
    return true;
  }
  return false;
}

/* ---------- barrage ---------- */
function setBarrage(m) {
  // deux fourgons en travers du pont : on passe en les bousculant, ou par les bretelles
  for (const [i, dx] of [-36, 36].entries())
    m.car(`herse${i}`, {
      model: 'crs',
      at: { x: BARRAGE.x + dx, y: BARRAGE.y },
      angle: 0,
      driver: false,
      locked: true,
      marker: false,
    });
  // à gauche, derrière le fourgon qui reste : le passage ouvert à droite est libre
  for (const [i, dy] of [40, -40].entries())
    m.foe(`crs${i}`, {
      at: { x: BARRAGE.x - 55, y: BARRAGE.y + dy, a: Math.PI / 2 },
      weapon: 'pistol',
      look: CRS,
      aggressive: false,
      hp: 80,
    });
}

function force(m) {
  const v = m.vars;
  if (v.passage) return;
  v.passage = 'force';
  // 3 délits : deux étoiles d'un coup
  m.wanted(3, "Barrage de la porte d'Italie forcé !");
  for (const i of [0, 1]) m.order(`crs${i}`, { attack: true, say: 'STOP ! POLICE !' });
  m.say(CHEF, 'IL FORCE LE BARRAGE ! Tirez dans les pneus !');
  m.news("Barrage forcé porte d'Italie : un camion crépitant fonce vers Paris.");
}

/** Arrêté au contrôle : au bout de quelques secondes, le brigadier juge le camion et ce qui s'est passé. */
function inspect(m, dt) {
  const v = m.vars,
    a = truck(m),
    stopped =
      !!driverOf(m, a.car) &&
      Math.abs(a.car.fwd) < 0.5 &&
      a.y > BARRAGE.y &&
      hyp(a.x - BARRAGE.x, a.y - BARRAGE.y) < CHECK_R;
  if (!stopped) {
    v.inspect = 0;
    return;
  }
  if (!v.inspect) m.say(CHEF, 'Contrôle. Coupez le moteur. Vous transportez quoi, là ?');
  if ((v.inspect += dt) < CHECK_TIME) return;
  v.inspect = 0;
  if (v.alerte) {
    m.say(CHEF, 'Un camion rouge, comme à la radio. DESCENDEZ DE LÀ !');
    return force(m);
  }
  if (v.poudre < 70) {
    if (m.pl.money < 500) {
      m.say(CHEF, 'Des impacts partout et pas un sou pour la « simplification » ? Au trou !');
      return force(m);
    }
    m.money(-500);
    v.passage = 'amende';
    m.say(CHEF, 'Des impacts pareils ? Ça fera 500 € de simplification administrative. Circulez.');
  } else {
    v.passage = 'bluff';
    m.say(CHEF, '« Mairie, signé Vasselin » ? Monsieur le maire ! Circulez, circulez, mes respects !');
    m.say('dede', "Ils t'ont laissé passer ? Faut que j'essaie le nom de Vasselin à la boulangerie.");
  }
  m.remove('herse1');
}

/* ---------- livraison ---------- */
function spawnChaser(m, c) {
  const back = snapToRoad(c.x - Math.cos(c.a) * 650, c.y - Math.sin(c.a) * 650);
  m.car('gros', {
    model: 'c5',
    at: back,
    angle: c.a,
    mode: 'chase',
    color: '#15171c',
    hp: 55,
    speed: 95,
    weapon: 'bat',
    crew: [{ weapon: 'fists', look: VIGILE }],
  });
  m.call('dede', [
    'HEIN ? Une grosse berline noire te colle aux fesses ?',
    'Les gorilles de Vasselin ! Sème-les ou casse-les !',
  ]);
  m.say(
    { name: 'Gorille de Vasselin', emoji: '🕶️', color: '#7a5cc7' },
    "Rends les pétards, c'est pour le parc !",
  );
}

function arrive(m, c) {
  const v = m.vars,
    st = m.stats,
    whole = v.poudre >= 80,
    nice = whole && v.passage !== 'force';
  bouquet(DROP, 3);
  m.say(
    'dede',
    nice
      ? "Pas une rayure ! T'as des mains de pâtissier. Je peux pleurer, là ?"
      : whole
        ? "La poudre est entière. La porte d'Italie, beaucoup moins."
        : 'Il est tout cabossé... Comme moi. On est frères, lui et moi.',
  );
  m.say('dede', methodLine(v, st));
  if (st.civHits > 0) m.say('dede', "Et le passant sur le capot, c'était compris dans la livraison ?");
  if (m.team.some((pl) => pl.wanted > 0)) {
    m.clearWanted();
    m.say('dede', 'Sous la bâche, ni vu ni connu. Les flics ont perdu ta trace, et moi mes lunettes.');
  }
  m.news('Dédé la Mèche aurait été aperçu avec un camion de la mairie. « HEIN ? » a-t-il déclaré.');
  m.win({
    bonus: nice ? 1000 : 0,
    note: nice ? 'Livré sans une rayure (+1 000 €)' : `Poudre sauvée : ${Math.ceil(v.poudre)} %`,
  });
}

/** Ce que Dédé retient de la manière. */
function methodLine(v, st) {
  if (st.kills >= 4) return `T'as refroidi ${st.kills} types pour des pétards. J'approuve, mais de loin.`;
  if (v.passage === 'force') return "Et la porte d'Italie en miettes. HEIN ? Ah, ça, on l'a entendu !";
  if (!v.alerte && !st.shots && !st.kills) return "Pas un coup de feu. T'es un fantôme qui sait conduire.";
  if (v.passage === 'bretelles') return "Par les bretelles ? Même moi j'ose pas, et j'ai peur de rien.";
  return 'Ni vu ni connu. Enfin, un peu vu. Surtout par les pigeons.';
}

/** Le SMS de Dédé quand ça rate, selon la façon de rater. */
function failLine(m, issue) {
  if (m.vars.boum)
    return "Toutes mes fusées en plein jour... Au moins c'était beau. Reviens, j'en ai d'autres. Non.";
  if (issue === 'death') return 'Mort au volant de MES pétards ? Les jeunes, aucune tenue.';
  if (issue === 'arrest') return "Si les flics demandent, tu m'as jamais vu. Et moi, j'entends rien.";
  if (issue === 'abort') return "Tu me plantes là ? Même mes fusées mouillées ne m'ont jamais fait ça.";
  return 'HEIN ? Raté ? Repasse quand tu sais tenir un volant.';
}

export default {
  id: 'd1',
  title: 'La Poudre',
  pitch: "Reprendre à Vitry le camion d'artifices de Dédé, et le ramener sans le secouer.",
  reward: 4000,
  risk: 'élevé',
  coop: true,
  place: 'vitry',
  total: 4,
  first: 'approcher',
  setup(m) {
    Object.assign(m.vars, { poudre: 100, hp: 100, alerte: false, passage: null });
    spawnTruck(m);
    m.say(
      'dede',
      "Vasselin m'a viré et il a gardé MES fusées. Dans un camion rouge, à Vitry. Va me le chercher !",
    );
    m.say('dede', "Et tu le cognes pas. Un choc de trop et c'est le 14 juillet sur ta tête.");
  },
  cleanup(m, issue) {
    if (issue !== 'win') m.sms('dede', failLine(m, issue));
  },
  steps: {
    approcher: {
      n: 1,
      text: 'Va aux entrepôts de Vitry',
      hint: 'Évite leurs cônes de vue, ou assomme-les : dans le dos, aux poings ou à la baguette.',
      target: () => ({ ...TRUCK, label: 'Entrepôts de Vitry' }),
      gauge: suspicion,
      enter(m) {
        if (S.players.length === 1 && !isNight())
          m.choice(
            'Dédé : « Tu y vas comment ? »',
            [
              { id: 'jour', label: 'Tout de suite (vigiles bien réveillés)' },
              { id: 'nuit', label: 'Attendre la nuit (vigiles à moitié endormis)' },
            ],
            (ctx, id) => {
              if (id !== 'nuit') return ctx.say('dede', "En plein jour ? T'as des tripes. Ou pas de montre.");
              S.clock = 23;
              ctx.say('dede', 'On attend... On attend... HEIN ? Ah, il fait nuit. Vas-y !');
            },
            { default: 'jour', time: 20 * 60 },
          );
      },
      update(m) {
        // plafond d'acteurs atteint au lancement : on réessaie
        if (!truck(m) && !spawnTruck(m)) return;
        if (yard(m) || cargo(m)) return;
        if (m.near(TRUCK, 420)) m.next('voler');
      },
    },
    voler: {
      n: 2,
      text: "Monte dans le camion d'artifices",
      hint: (m) =>
        m.vars.alerte
          ? 'F - Monter dans le camion rouge, et fonce !'
          : 'F - Monter dans le camion rouge. En douce : reste hors des cônes de vue.',
      target: truckTarget,
      gauge: suspicion,
      update(m) {
        if (!yard(m)) cargo(m);
      },
    },
    barrage: {
      n: 3,
      text: (m) => (manned(m) ? "Ramène-le à Paris par la porte d'Italie" : 'Remonte dans le camion'),
      hint: (m) =>
        m.vars.alerte
          ? 'Ils te cherchent : fonce dedans, ou prends les bretelles du périph.'
          : 'Arrête-toi au contrôle, fonce dedans, ou prends les bretelles du périph.',
      target: (m) => (manned(m) ? { ...BARRAGE, label: "Porte d'Italie" } : truckTarget(m)),
      gauge: (m) => (m.vars.inspect ? { label: 'Contrôle', value: m.vars.inspect / CHECK_TIME } : gauge(m)),
      enter(m) {
        const v = m.vars;
        setBarrage(m);
        m.news(
          "Un camion d'artifices a disparu des entrepôts de Vitry. La mairie assure que « c'étaient des confettis ».",
        );
        if (v.alerte) {
          m.wanted(1, 'Les vigiles ont appelé les flics !');
          m.call('dede', [
            'Allô ? HEIN ? Ils ont appelé la cavalerie ?',
            "Barrage porte d'Italie. Reste en vie, et mes fusées aussi !",
          ]);
        } else {
          m.call('dede', [
            "Allô ? T'es au volant ? Du travail d'artiste !",
            "Barrage porte d'Italie, pour les « confettis ». Arrête-toi et fais l'innocent, fonce, ou les bretelles.",
          ]);
        }
      },
      update(m, dt) {
        if (cargo(m)) return;
        const v = m.vars,
          a = truck(m),
          c = a.car,
          driver = driverOf(m, c);
        if (v.gardes && hyp(a.x - TRUCK.x, a.y - TRUCK.y) > 900) {
          for (const k of ['vigile1', 'vigile2', 'vigile3']) m.remove(k);
          v.gardes = false;
        }
        // tirer sur les CRS, c'est aussi forcer le passage
        if ([0, 1].some((i) => m.get(`crs${i}`)?.hp < 80)) force(m);
        if (!v.passage) inspect(m, dt);
        const past = BARRAGE.y - a.y; // franchi vers le nord, sur le pont
        if (driver && past > 30 && past < 300 && Math.abs(a.x - BARRAGE.x) < HALF_ROAD + SIDEWALK) force(m);
        if (driver && inParis(c)) {
          if (!v.passage) {
            v.passage = 'bretelles';
            m.say(
              'dede',
              pick([
                'Par les côtés ! Comme un vrai Parisien au péage.',
                "T'as contourné le barrage ? Vasselin va en faire une jaunisse.",
              ]),
            );
          }
          m.next('livrer');
        }
      },
    },
    livrer: {
      n: 4,
      text: (m) => (manned(m) ? 'Livre le camion à Dédé, au Champ-de-Mars' : 'Remonte dans le camion'),
      hint: 'Arrête-toi dans la rue devant le Champ-de-Mars. Ménage la poudre !',
      target: (m) => (manned(m) ? { ...DROP, label: 'Dédé, Champ-de-Mars' } : truckTarget(m)),
      gauge,
      enter(m) {
        m.vars.chaseT = 4 * 60;
      },
      update(m, dt) {
        if (cargo(m)) return;
        const v = m.vars,
          a = truck(m),
          c = a.car,
          driver = driverOf(m, c);
        if (v.chaseT > 0 && driver && (v.chaseT -= dt) <= 0) spawnChaser(m, c);
        if (driver && m.get('gros')?.alive) m.order('gros', { target: driver });
        if (hyp(a.x - DROP.x, a.y - DROP.y) < 130 && Math.abs(c.fwd) < 0.6) arrive(m, c);
      },
    },
    boum: {
      n: 4,
      text: 'SAUTE ! Tout va péter !',
      hint: 'F - Descendre, et cours !',
      target: () => null,
      enter(m) {
        const a = truck(m);
        m.vars.boumT = 0;
        m.vars.boum = a ? { x: a.x, y: a.y } : { ...TRUCK };
        m.say('dede', 'HEIN ? COMMENT ÇA « ÇA CRÉPITE » ? SAUTE, MALHEUREUX !');
        m.news("Feu d'artifice surprise sur Paris ! La foule applaudit, la préfecture hurle.");
        bouquet(m.vars.boum, 16, 40);
        // le souffle met le feu au camion : deux secondes pour sauter avant qu'il explose
        m.blast(m.vars.boum, 70);
      },
      update(m, dt) {
        const v = m.vars,
          a = truck(m);
        if (a) v.boum = { x: a.x, y: a.y };
        const before = Math.floor(v.boumT / 12);
        v.boumT += dt;
        if (Math.floor(v.boumT / 12) > before) bouquet(v.boum, 2, 40);
        if (v.boumT > 260) m.fail("Le camion est parti en feu d'artifice.");
      },
    },
  },
};
export { BARRAGE, DROP, TRUCK };
