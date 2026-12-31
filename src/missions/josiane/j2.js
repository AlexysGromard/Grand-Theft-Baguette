// J2, décongélation : photographier les palettes de PainPain aux Docks de Saint-Ouen et couper le froid.
// Repéré avant la photo, PainPain charge les palettes et le camion s'en va : il faut le rattraper.
import { GROS_BRAS, JE, VASSELIN, crossing, grumble, nearestDist, placeOf } from './common.js';
import { blocks } from '../../world/city.js';
import { HALF_ROAD, PARK, SIDEWALK } from '../../world/layout.js';

const LOAD = 20 * 60; // alerte donnée : le temps de charger les palettes
const BONUS = 500;
const STOPPED_HP = 65; // cabossé à ce point, le chauffeur abandonne

// les Docks de Saint-Ouen : deux hangars et une cour ; l'allée entre les hangars fait l'entrepôt
const DOCKS = blocks.flat().find((b) => b.type === 'entrepot');
const [NORTH, SOUTH] = DOCKS.hangars; // [x0, y0, x1, y1]
const MID = (NORTH[3] + SOUTH[1]) / 2;
// murée à l'ouest, fermée à l'est par un portail de caisses
const ROOM = { x0: SOUTH[0] + 16, y0: NORTH[3], x1: SOUTH[2] - 28, y1: SOUTH[1] };
const CENTER = { x: (ROOM.x0 + SOUTH[2]) / 2, y: MID };
const GATE = { x: SOUTH[2] - 18, y: MID };
const PALETTES = { x: SOUTH[0] + 91, y: ROOM.y0 + 46 };
const COLD = { x: SOUTH[2] - 68, y: ROOM.y1 - 18 };
const EXIT = { x: DOCKS.x1 + HALF_ROAD, y: SOUTH[3] };
const OUT = 450; // à cette distance de l'allée, on est sorti
const TRUCK = { x: DOCKS.x1 + HALF_ROAD + PARK, y: MID }; // garé dans la rue, face au portail
const WEST = DOCKS.x0 + SIDEWALK - 4; // le trottoir ouest, derrière les hangars
// le camion chargé part par la voie de droite, côté Docks, et traverse Paris vers Rungis
const LOADING = { x: DOCKS.x1 + HALF_ROAD - PARK, y: MID + 140 };
const RUNGIS = [crossing(2, 1), crossing(5, 1), crossing(5, 4)];

const inRoom = (p) => p.x > ROOM.x0 && p.x < ROOM.x1 && p.y > ROOM.y0 && p.y < ROOM.y1;
const GATE_KEYS = ['porte1', 'porte2', 'porte3'];

const VIGILE = { ...GROS_BRAS, shirt: '#35506b', pants: '#1f2a36', hat: 'beret', size: 1.08 };

function guard(m, key, path, extra = {}) {
  m.foe(key, {
    at: path[0],
    look: VIGILE,
    weapon: 'bat',
    hp: 60,
    guard: { path, range: 200, fov: 1.5, disguise: 'bleu' },
    ...extra,
  });
}

/** Arrière du camion : c'est là qu'on photographie son chargement. */
function tail(m) {
  const t = m.get('evac');
  if (!t?.car) return null;
  const c = t.car,
    d = c.m.l / 2 + 14;
  return { x: c.x - Math.cos(c.a) * d, y: c.y - Math.sin(c.a) * d };
}

/** Les palettes chargées, le camion prend la route. */
function leave(m) {
  const v = m.vars;
  v.gone = true;
  for (const k of ['palette1', 'palette2']) m.remove(k);
  m.car('evac', {
    model: 'trafic',
    at: LOADING,
    angle: Math.PI / 2,
    route: RUNGIS,
    mode: 'route',
    speed: 34,
    hp: 100,
    color: '#f2f2f2',
  });
  m.say(
    'josiane',
    'Ils se tirent avec les palettes ! Rattrape ce camion : cogne-le, tire, ou barre-lui la route !',
  );
  m.news('Un camion de surgelés quitte les Docks de Saint-Ouen à toute allure. Les palettes s’agitent.');
  m.next('poursuite');
}

/** La fuite du camion : il abandonne s'il est trop abîmé ou bloqué, et Rungis met fin à la mission. */
function chaseTruck(m, dt) {
  const v = m.vars,
    t = m.get('evac');
  if (!t || v.stopped) return;
  if (t.arrived) {
    v.why = 'evac';
    return m.fail('Les palettes sont arrivées à Rungis. Plus de preuves.');
  }
  // barré, il pousse au pas ou recule pour se dégager : ces à-coups ne remettent pas le blocage à zéro
  const jammed = t.car && Math.abs(t.car.fwd) < 0.8 && nearestDist(m, t) < 160;
  v.jam = Math.max(0, v.jam + (jammed ? dt : -dt / 3));
  if (t.alive && t.hp >= STOPPED_HP && t.car?.driver && v.jam < 3 * 60) return;
  v.stopped = true;
  m.order('evac', { mode: 'parked' });
  m.say('josiane', 'Il cale ! Les palettes ont glissé à l’arrière. Photographie, vite !');
}

/** Alarme, évacuation des preuves et groupe froid : suivis à chaque étape. */
function watch(m, dt) {
  const v = m.vars;
  if (!v.alarm && m.spotted('vig') >= 1) {
    v.alarm = true;
    m.call(JE, ['Une intrusion chez PainPain ?', 'Chargez les palettes dans le camion ! Et la police !']);
    if (!v.photo)
      m.say('josiane', 'Ils embarquent les preuves ! La photo, vite, avant que le camion s’en aille !');
    m.wanted(1, 'PainPain signale une intrusion aux Docks.');
  }
  if (v.alarm && !v.photo) {
    if (!v.gone && (v.load -= dt) <= 0) leave(m);
    if (v.gone) chaseTruck(m, dt);
  }
  if (!v.cold && m.get('froid') && !m.get('froid').alive) {
    v.cold = true;
    m.say('josiane', 'Le froid est coupé ! Ça va ramollir, là-dedans. Comme leur patron.');
    if (m.step === 'froid') m.next('sortir');
  }
}

function gauge(m) {
  const v = m.vars;
  if (!v.alarm || v.photo) return { label: 'Repéré', value: m.spotted('vig') };
  if (!v.gone) return { label: 'Chargement', value: 1 - v.load / LOAD };
  return { label: 'Camion', value: (m.get('evac')?.hp || 0) / 100 };
}

const disguised = (m) => m.pl.look === 'bleu';

function photo(m) {
  const v = m.vars;
  v.photo = true;
  m.say('josiane', 'Pétries à la main en 2019 ! Je l’encadre au-dessus de la caisse.');
  m.say(VASSELIN, 'Allô, PainPain ? Mes 40 000 baguettes pour Paris Village, elles sont prêtes ?');
  m.say(JE, 'Elles sont prêtes depuis 2019, monsieur le maire. Le pain ne vieillit pas, il attend.');
  if (!v.gone) {
    m.carry('dossier');
    return m.next(v.cold ? 'sortir' : 'froid');
  }
  m.say('josiane', 'Saisies en pleine rue ! Leur froid, on s’en fiche : tout Paris a vu leurs palettes.');
  m.news('Des baguettes pétries à la main en 2019 s’étalent sur la chaussée. La mairie ne commente pas.');
  finish(m, 0, 'Preuves saisies sur la route');
}

/** La fin, quelle que soit la route : la police lâche l'affaire, Josiane commente la méthode. */
function finish(m, bonus, note) {
  if (m.vars.alarm) {
    m.clearWanted();
    m.say('josiane', 'J’ai un cousin à la préfecture : avec ces photos, les flics t’oublient.');
  }
  if (m.stats.kills)
    m.say('josiane', 'Et les vigiles que tu as étalés... Je n’ai rien vu. Personne n’a rien vu.');
  m.win({ bonus, note });
}

export default {
  id: 'j2',
  title: 'Décongélation',
  pitch: 'Prouver que PainPain sort ses « artisanales » du congélateur, aux Docks de Saint-Ouen.',
  reward: 2500,
  risk: 'moyen',
  coop: true,
  total: 4,
  first: 'entrer',
  place: 'docks', // Pastis y mène aussi P3 : pas en même temps
  setup(m) {
    Object.assign(m.vars, {
      alarm: false,
      load: LOAD,
      gone: false,
      stopped: false,
      jam: 0,
      photo: false,
      cold: false,
      smashed: false,
    });
    for (const [i, y] of [ROOM.y0 + 22, ROOM.y1 - 22].entries())
      m.prop(`mur${i + 1}`, { at: { x: ROOM.x0 - 10, y }, kind: 'palette', hp: 1e6 });
    GATE_KEYS.forEach((k, i) =>
      m.prop(k, { at: { x: GATE.x, y: MID + (i - 1) * 25 }, kind: 'crate', hp: 60 }),
    );
    for (const [i, dx] of [-27, 23].entries())
      m.prop(`palette${i + 1}`, { at: { x: PALETTES.x + dx, y: ROOM.y0 + 18 }, kind: 'palette', hp: 1e6 });
    m.prop('froid', { at: COLD, kind: 'coldunit', hp: 90 });
    // la ronde de la cour, celui qui surveille le portail et celui qui longe le mur ouest
    const yard = SOUTH[2] + 36;
    guard(m, 'vig1', [
      { x: yard, y: SOUTH[1] + 140 },
      { x: NORTH[2] - 12, y: SOUTH[1] + 60 },
      { x: yard + 40, y: SOUTH[1] + 200 },
    ]);
    guard(m, 'vig2', [
      { x: NORTH[2], y: MID },
      { x: SOUTH[2] + 66, y: MID },
    ]);
    guard(
      m,
      'vig3',
      [
        { x: WEST, y: NORTH[1] },
        { x: WEST, y: SOUTH[3] },
      ],
      { weapon: 'fists' },
    );
    // le camion de livraison PainPain, clés dessus : la méthode forte
    m.car('camion', {
      model: 'porteur',
      at: TRUCK,
      angle: Math.PI,
      mode: 'parked',
      driver: false,
      hp: 300,
      color: '#7fc7e0',
    });
    m.say(
      'josiane',
      'PainPain, aux Docks de Saint-Ouen. Des palettes pétries à la main en 2019. Des preuves !',
    );
    m.say(
      'josiane',
      'En bleu de travail, tu passes pour un intérimaire. Sinon... il paraît qu’un camion attend.',
    );
  },
  steps: {
    entrer: {
      n: 1,
      time: 6 * 60 * 60,
      text: 'Entre dans l’entrepôt PainPain',
      hint: (m) =>
        disguised(m)
          ? 'En bleu : marche, ne cours pas. E au portail, ou fonce dedans avec le camion.'
          : 'E au portail pour le forcer, ou défonce-le au camion. Un bleu de travail (friperie) aide.',
      target: () => ({ x: GATE.x + 30, y: GATE.y, label: 'Entrepôt PainPain' }),
      gauge,
      update(m, dt) {
        watch(m, dt);
        const v = m.vars;
        if (!v.smashed && GATE_KEYS.some((k) => m.get(k) && !m.get(k).alive)) {
          v.smashed = true;
          m.say('josiane', 'Le portail au camion ? Le maire appellera ça de la rénovation participative.');
        }
        if (m.step === 'entrer' && m.team.some((pl) => !pl.over && inRoom(placeOf(pl)))) m.next('photo');
      },
      use: {
        at: (m) => (GATE_KEYS.some((k) => m.get(k)?.alive) ? { x: GATE.x + 28, y: GATE.y } : null),
        r: 34,
        hold: 180,
        hint: 'E - Forcer le portail en douce',
        do(m) {
          for (const k of GATE_KEYS) m.remove(k);
          m.say('josiane', 'Serrure PainPain : surgelée, elle aussi. Entre, et pas un bruit.');
        },
      },
    },
    photo: {
      n: 2,
      time: 3 * 60 * 60,
      text: (m) =>
        m.vars.alarm ? 'Photographie les palettes avant leur départ !' : 'Photographie les palettes',
      hint: 'Au pied des palettes, maintiens E.',
      target: () => ({ x: PALETTES.x, y: PALETTES.y, label: 'Palettes 2019' }),
      gauge,
      update: watch,
      use: {
        at: () => PALETTES,
        r: 42,
        hold: 150,
        hint: 'E - Photographier les palettes',
        do: photo,
      },
    },
    // les palettes sont parties : la poursuite a son propre temps, même si l'alerte est venue tard
    poursuite: {
      n: 2,
      time: 3 * 60 * 60,
      text: (m) =>
        m.vars.stopped ? 'Photographie le chargement du camion' : 'Rattrape le camion de palettes',
      hint: (m) =>
        m.vars.stopped
          ? 'À l’arrière du camion, à pied, maintiens E.'
          : 'Cogne-le, tire dessus ou barre-lui la route : il finira par caler.',
      target: (m) => ({ ...(tail(m) || LOADING), label: 'Camion PainPain' }),
      gauge,
      update: watch,
      use: {
        at: (m) => (m.vars.stopped ? tail(m) : null),
        r: 42,
        hold: 150,
        hint: 'E - Photographier les palettes',
        do: photo,
      },
    },
    froid: {
      n: 3,
      time: 3 * 60 * 60,
      text: 'Coupe le froid',
      hint: 'Au groupe froid, maintiens E. Ou casse-le, c’est permis.',
      target: () => ({ x: COLD.x, y: COLD.y, label: 'Groupe froid' }),
      gauge,
      update: watch,
      use: {
        at: () => ({ x: COLD.x, y: COLD.y - 26 }),
        r: 36,
        hold: 180,
        hint: 'E - Couper le froid',
        do(m) {
          m.order('froid', { sabotage: true });
        },
      },
    },
    sortir: {
      n: 4,
      time: 3 * 60 * 60,
      text: 'Sors de l’entrepôt',
      hint: (m) =>
        m.vars.alarm
          ? 'Les vigiles bloquent la sortie : fonce, ou cogne.'
          : 'Des vigiles rentrent de pause : contourne leur regard.',
      target: () => ({ x: EXIT.x, y: EXIT.y, label: 'Sortie' }),
      gauge: (m) => ({ label: 'Repéré', value: m.spotted('vig') }),
      enter(m) {
        const back = [
          { x: DOCKS.x1 + 18, y: SOUTH[3] + 50 },
          { x: SOUTH[2] + 66, y: SOUTH[1] + 40 },
        ];
        if (m.vars.alarm) {
          guard(m, 'vigchef', back, { weapon: 'pistol', hp: 80, say: ['Personne sort !'] });
          guard(m, 'vig4', [
            { x: WEST, y: SOUTH[1] + 140 },
            { x: WEST, y: MID },
          ]);
          for (const k of ['vigchef', 'vig4']) m.order(k, { attack: true });
          m.say(JE, 'Le chef de la sécurité arrive. Il a un pistolet et aucune pause déjeuner.');
        } else {
          guard(m, 'vig4', back);
          guard(m, 'vig5', [
            { x: NORTH[2] - 50, y: SOUTH[3] + 62 },
            { x: SOUTH[2], y: SOUTH[1] + 120 },
          ]);
          m.sms(JE, 'Tiens, mes vigiles rentrent de pause. Bizarre, ce froid qui ne marche plus...');
        }
      },
      update(m, dt) {
        watch(m, dt);
        const v = m.vars;
        if (nearestDist(m, CENTER) < OUT) return;
        m.say(
          'josiane',
          v.alarm
            ? 'Tout Saint-Ouen t’a entendu. Mais leur surgelé fond, et ça, ça me fait ma journée.'
            : 'Ni vu, ni connu, comme un levain bien élevé. Tiens, 500 de plus pour la discrétion.',
        );
        m.news(
          'Des baguettes pétries à la main en 2019 découvertes à Saint-Ouen. La mairie parle de levain de garde.',
        );
        finish(m, v.alarm ? 0 : BONUS, v.alarm ? '' : 'Sans alarme');
      },
    },
  },
  cleanup(m, issue) {
    grumble(m, issue, {
      evac: 'À Rungis ! Leurs palettes voyagent plus que moi. On recommence, plus discret.',
      timeout: 'Le surgelé gagne une manche, pas la guerre. Reviens quand tu veux.',
    });
  },
};
