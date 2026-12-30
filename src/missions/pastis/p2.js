// P2. Le dossier Lorgnon : filer l'inspectrice de la police des polices, à pied puis en voiture, et lui prendre son
// dossier, en douce à la terrasse du café ou en emboutissant sa C5. Le dossier dit que Pastis travaille pour les
// truands.
import { SHOPS, curbSpot } from '../../world/places.js';
import { dist, posOf, teamDist } from './common.js';

const PREF = SHOPS.find((s) => s.kind === 'prefecture');
const ZINC = SHOPS.find((s) => s.name.includes('Le Zinc'));
const { x0, y1 } = PREF.b;
const EXIT = { x: PREF.dx - 10, y: PREF.dy + 4 };
/** Son trajet à pied : des haltes, des demi-tours et une traversée, avant de rejoindre sa C5 au sud. */
const LEGS = [
  { path: [{ x: x0 + 20, y: y1 - 140 }], wait: 3 * 60, say: 'Mince, mon parapluie !' },
  { path: [{ x: x0 + 20, y: y1 - 240 }], wait: 2 * 60, say: 'Ah non, il fait beau.', speed: 0.9 },
  {
    path: [
      { x: x0 + 20, y: y1 - 20 },
      { x: x0 + 182, y: y1 - 20 },
    ],
    wait: 4 * 60,
    say: 'Une religieuse ou un éclair ? Les deux. Non.',
  },
  {
    path: [
      { x: x0 + 182, y: y1 + 180 },
      { x: x0 + 432, y: y1 + 180 },
    ],
    wait: 4 * 60,
    say: 'Allô maman ? Non, je travaille.',
  },
  { path: [{ x: x0 + 312, y: y1 + 180 }], wait: 90, say: 'J’ai oublié quoi, déjà ?', speed: 0.9 },
  { path: [{ x: x0 + 332, y: y1 + 48 }], wait: 0 }, // à sa portière
];
const C5 = { x: x0 + 332, y: y1 + 18, a: Math.PI };
const SCOOTER = { x: C5.x + 170, y: C5.y, a: Math.PI };
const PARK_AT = curbSpot(ZINC);
// en voiture : un détour par la boulangerie, puis demi-tour vers l'Opéra
const DRIVES = [
  { to: { x: PREF.b.x1 + 300, y: y1 + 80 }, wait: 6 * 60, say: 'Une tradition bien cuite, vite !' },
  { to: PARK_AT },
];
const TABLE = { x: ZINC.dx + 56, y: ZINC.dy - 6 };
const SEAT = { x: TABLE.x + 18, y: TABLE.y };

const LORGNON = { name: 'Inspectrice Lorgnon', emoji: '🕵️', color: '#6b4c9a' };
const FOLDER = { name: 'Dossier Lorgnon', emoji: '📁', color: '#8a6d3b' };
const LOOK = { shirt: '#6b4c9a', pants: '#20202a', hair: '#222', hairStyle: 'long', size: 0.98 };
const LOOKBACK = [
  'Ça sent la baguette chaude...',
  'Je vérifie mes arrières.',
  'Tiens, encore le même type ?',
];
const WALK = 0.7; // unités par image
const DRIVE = 38; // km/h : une conductrice qui respecte la limite, ça se suit

/** Jauge de méfiance : ce qu'elle voit (ses coups d'oeil en arrière) et le fait de la coller. */
const gauge = (m) => ({ label: 'Méfiance', value: Math.max(m.vars.sus, m.spotted('lorgnon')) });

/** La méfiance monte quand on colle ; pleine (ou vu trop longtemps), c'est perdu. */
function suspect(m, dt, gain) {
  m.vars.sus = Math.max(0, Math.min(1, m.vars.sus + (gain ? gain * dt : -dt / (6 * 60))));
  if (gauge(m).value < 1) return false;
  m.say(LORGNON, 'Vous ! Arrêtez de me suivre, je suis de la police des polices !');
  m.fail('Repéré : l’inspectrice a mis son dossier au coffre.');
  return true;
}

/** Trop loin trop longtemps : on l'a perdue. */
function lost(m, dt, d, far) {
  m.vars.lost = d > far ? m.vars.lost + dt : 0;
  m.vars.far = d > far * 0.75;
  if (m.vars.lost <= 8 * 60) return false;
  m.fail('Cible perdue : elle a disparu dans Paris.');
  return true;
}

/** Elle s'arrête (pour se retourner) : on le devine à sa position qui ne bouge plus. */
function stopped(m, w) {
  const p = m.vars.prev;
  m.vars.still = p && dist(p, w) < 0.05 ? m.vars.still + 1 : 0;
  m.vars.prev = { x: w.x, y: w.y };
  return m.vars.still > 4;
}

function intact(m, w) {
  if (w.alive && w.hp >= w.maxHp) return true;
  m.fail('Tu as agressé une inspectrice. Même Pastis trouve ça trop.');
  return false;
}

/** La suite de son trajet à pied : halte, puis l'étape suivante ; faux quand elle est au volant. */
function walkOn(m, w, dt) {
  const leg = LEGS[m.vars.leg];
  if (!w.arrived) return true;
  if (m.vars.waiting === null) {
    m.vars.waiting = leg.wait;
    if (leg.say) m.order('lorgnon', { say: leg.say });
  }
  if ((m.vars.waiting -= dt) > 0) return true;
  const next = LEGS[++m.vars.leg];
  if (!next) return false;
  m.vars.waiting = null;
  m.order('lorgnon', { path: next.path, speed: next.speed || WALK });
  return true;
}

const folderAt = (m) => m.get('dossier') || TABLE;

/** La C5 cède (chocs ou vol) : la mallette tombe sur la chaussée et la police s'en mêle. */
function drop(m, c, stolen) {
  m.order('c5', { stop: true });
  m.remove('c5.pilote');
  m.prop('dossier', { at: { x: c.x, y: c.y + 30 }, kind: 'briefcase' });
  // 3 délits : deux étoiles
  m.wanted(3, stolen ? 'Vol de la voiture d’une inspectrice' : 'Une C5 de la police emboutie');
  m.say(
    LORGNON,
    stolen ? 'Au voleur ! Ma C5 ! J’appelle mes collègues !' : 'Ma C5 ! Sans une rayure depuis 2009 !',
  );
  m.say('pastis', 'La mallette est par terre ! Ramasse-la et file !');
  m.next('ramasser');
}

function takeFolder(m, rammed) {
  m.vars.rammed = rammed;
  const f = folderAt(m);
  Object.assign(m.vars, { fromX: Math.round(f.x), fromY: Math.round(f.y) });
  m.remove('dossier');
  m.carry('dossier');
  m.next('semer');
}

export default {
  id: 'p2',
  title: 'Le dossier Lorgnon',
  pitch: 'La police des polices a un dossier sur le commandant. Il voudrait bien qu’elle l’égare.',
  reward: 4000,
  risk: 'moyen',
  coop: true,
  total: 4,
  first: 'rejoindre',
  setup(m) {
    Object.assign(m.vars, { sus: 0, lost: 0, lookT: 0, looking: false, wait: 0, still: 0, rammed: false });
    m.car('scooter', { model: 'scooter', at: SCOOTER, angle: SCOOTER.a, driver: false });
    if (m.resume) return m.say('pastis', 'Elle n’a pas fini de le lire. Retourne-y, et fais mieux.');
    m.walker('lorgnon', { at: EXIT, speed: WALK, look: LOOK });
    m.car('c5', { model: 'c5', at: C5, angle: C5.a, driver: false, locked: true });
    m.call('pastis', [
      'L’inspectrice Lorgnon a un dossier sur moi. Un tissu de mensonges, évidemment.',
      'Suis-la. Pas trop près, elle a du flair. Et prends-lui ce dossier.',
    ]);
  },
  cleanup(m, issue) {
    if (issue === 'win') return;
    const holding = m.step === 'semer';
    m.sms(
      'pastis',
      issue === 'arrest'
        ? 'Arrêté par ses collègues ? Ne prononce pas mon nom. Ni mon grade.'
        : holding
          ? 'Tu avais le dossier. TU L’AVAIS. Je vais brûler mes relevés de compte.'
          : 'Raté ? Bon. Je vais brûler mes relevés de compte. Tous. Un par un.',
    );
  },
  steps: {
    rejoindre: {
      n: 1,
      text: 'Rejoins la préfecture sans te faire voir',
      hint: 'Elle téléphone sur le trottoir. Prépare-toi à la suivre.',
      target: () => ({ x: EXIT.x, y: EXIT.y, label: 'Inspectrice Lorgnon' }),
      time: 3 * 60 * 60,
      update(m, dt) {
        const w = m.get('lorgnon');
        if (!w || !intact(m, w)) return;
        m.vars.wait += dt;
        if (teamDist(m, w) < 400 || m.vars.wait > 90 * 60) {
          // elle raccroche et se met en route, sur ses gardes
          m.walker('lorgnon', { at: w, path: LEGS[0].path, speed: WALK, look: LOOK, wary: true });
          m.say(LORGNON, 'Oui, le dossier Pastis. Je passe au Zinc le relire avec un café.');
          m.next('filer');
        }
      },
    },
    filer: {
      n: 1,
      text: (m) =>
        m.vars.looking
          ? 'Elle se retourne : sors de sa vue !'
          : m.vars.far
            ? 'Rapproche-toi, tu vas la perdre'
            : m.vars.waiting > 0
              ? 'Elle s’arrête : garde tes distances'
              : 'File l’inspectrice à pied',
      hint: 'Reste derrière : elle flâne, revient sur ses pas, se retourne. Un scooter attend près de sa C5.',
      target: (m) => {
        const w = m.get('lorgnon');
        return w && { x: w.x, y: w.y, label: 'Inspectrice Lorgnon' };
      },
      gauge,
      time: 5 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { lost: 0, still: 0, prev: null, leg: 0, waiting: null });
      },
      update(m, dt) {
        const w = m.get('lorgnon');
        if (!w || !intact(m, w)) return;
        const d = teamDist(m, w);
        const looking = stopped(m, w) && !(m.vars.waiting > 0) && !w.arrived;
        // en bulle : la file des répliques aurait du retard sur son coup d'oeil
        if (looking && !m.vars.looking && d < 340)
          m.order('lorgnon', { say: LOOKBACK[m.vars.lookT++ % LOOKBACK.length] });
        m.vars.looking = looking;
        if (suspect(m, dt, d < 70 ? 1 / 120 : 0) || lost(m, dt, d, 650)) return;
        if (!walkOn(m, w, dt)) {
          m.remove('lorgnon');
          m.car('c5', { model: 'c5', at: C5, angle: C5.a, driver: true });
          m.next('rouler');
        }
      },
    },
    rouler: {
      n: 2,
      checkpoint: true,
      text: (m) => (m.vars.far ? 'Ne perds pas la C5 !' : 'Suis sa C5 sans la coller'),
      hint: 'En douce : reste à distance. En force : emboutis la C5 jusqu’à ce que la mallette tombe.',
      target: (m) => {
        const c = m.get('c5');
        return c && { x: c.x, y: c.y, label: 'C5 de Lorgnon' };
      },
      gauge,
      time: 5 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { lost: 0, wait: 0, going: false, far: false, drive: 0, stop: null, sus: 0 });
        // au point de reprise, elle est déjà au volant
        if (!m.get('c5')) m.car('c5', { model: 'c5', at: C5, angle: C5.a, driver: true });
      },
      update(m, dt) {
        const c = m.get('c5');
        if (!c) return;
        // elle démarre quand on a un véhicule, ou après avoir fini son coup de fil
        if (!m.vars.going) {
          m.vars.wait += dt;
          if (m.vars.wait > 25 * 60 || (m.vars.wait > 4 * 60 && m.team.some((pl) => pl.car))) {
            m.vars.going = true;
            m.order('c5', { route: [DRIVES[0].to], mode: 'route', speed: DRIVE });
          }
        }
        if (!c.alive) return drop(m, c, !c.car.wreck);
        if (c.hp < 65 && m.team.includes(c.car.lastHitBy)) return drop(m, c, false);
        const d = teamDist(m, c);
        if (suspect(m, dt, m.vars.going && d < 120 ? 1 / 180 : 0)) return;
        if (!m.vars.going || lost(m, dt, d, 1100)) return;
        const leg = DRIVES[m.vars.drive];
        if (m.vars.stop !== null) {
          if ((m.vars.stop -= dt) > 0) return;
          m.vars.stop = null;
          m.order('c5', { route: [DRIVES[++m.vars.drive].to], mode: 'route' });
        } else if (c.arrived && leg.wait) {
          m.vars.stop = leg.wait;
          m.order('c5', { stop: true, say: leg.say });
        } else if (c.arrived) {
          m.order('c5', { stop: true });
          m.say(LORGNON, 'Un allongé, s’il vous plaît. Et qu’on me fiche la paix.');
          m.next('cafe');
        }
      },
    },
    cafe: {
      n: 3,
      checkpoint: true,
      text: (m) =>
        m.vars.looking ? 'Elle lève le nez : ne t’approche pas !' : 'Échange le dossier pendant qu’elle lit',
      hint: 'À pied, maintiens E à sa table quand elle a le nez dans son café.',
      target: () => ({ x: TABLE.x, y: TABLE.y, label: 'Terrasse du Zinc' }),
      gauge,
      time: 3 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { lookT: 0, looking: false, far: false, sus: 0 });
        m.walker('lorgnon', { at: SEAT, path: [SEAT], look: LOOK });
        m.prop('dossier', { at: TABLE, kind: 'briefcase' });
      },
      update(m, dt) {
        const w = m.get('lorgnon');
        if (w && !intact(m, w)) return;
        // toutes les 6 s, elle lève les yeux pendant 2 s
        m.vars.lookT += dt;
        const looking = m.vars.lookT % (6 * 60) > 4 * 60;
        const close = m.team.some((pl) => dist(posOf(pl), TABLE) < 100);
        if (looking && !m.vars.looking) m.order('lorgnon', { say: close ? 'C’est pour l’addition ?' : '👀' });
        m.vars.looking = looking;
        suspect(m, dt, looking && close ? 1 / 60 : 0);
      },
      use: {
        at: () => TABLE,
        hint: 'E - Échanger le dossier',
        hold: 100,
        do(m) {
          m.call('pastis', ['Tu l’as échangé ? Contre quoi ?', 'Un menu de grec ? Parfait. Parfait !']);
          takeFolder(m, false);
        },
      },
    },
    ramasser: {
      n: 3,
      text: 'Ramasse le dossier',
      hint: 'Descends de ton véhicule et maintiens E sur la mallette.',
      target: (m) => ({ x: folderAt(m).x, y: folderAt(m).y, label: 'Mallette' }),
      time: 3 * 60 * 60,
      use: {
        at: folderAt,
        hint: 'E - Ramasser le dossier',
        hold: 40,
        do: (m) => takeFolder(m, true),
      },
    },
    semer: {
      n: 4,
      text: 'Disparais avec le dossier',
      hint: 'Éloigne-toi et sème la police, le temps de feuilleter.',
      target: () => null,
      time: 6 * 60 * 60,
      enter(m) {
        m.remove('lorgnon');
        m.say(FOLDER, 'Pièce 12 : le commandant Pastis trinquant avec les frères Moretti, rois du racket.');
        m.say(FOLDER, 'Pièce 13 : virements mensuels, libellé « retraite à La Baule ».');
        m.call('pastis', ['Tu ne l’as pas lu, hein ?', 'Dis-moi que tu ne l’as pas lu.']);
      },
      update(m) {
        if (teamDist(m, { x: m.vars.fromX, y: m.vars.fromY }) < 1300 || m.pl.wanted > 0) return;
        const { rammed } = m.vars;
        m.news(
          rammed
            ? 'Une C5 de l’IGPN emboutie en plein Paris. « Aucun dossier à bord », jure le commissariat.'
            : 'Au tribunal, l’IGPN lit un menu de grec à voix haute. Affaire classée.',
        );
        m.sms(
          'pastis',
          m.stats?.civHits > 0
            ? 'Des passants renversés pour un dossier ? Tu es pire que moi.'
            : rammed
              ? 'Bon travail, un peu bruyant. Mes amis Moretti ont apprécié le spectacle.'
              : 'Du grand art. Mes amis... mes relations te remercient. On reparle bientôt.',
        );
        m.win({ note: rammed ? 'Dossier arraché à la tôle' : 'Ni vu ni connu' });
      },
    },
  },
};
