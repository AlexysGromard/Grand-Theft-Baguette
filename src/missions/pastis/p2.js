// P2. Le dossier Lorgnon : filer l'inspectrice de la police des polices, à pied puis en voiture, et lui prendre son
// dossier, en douce à la terrasse du café ou en emboutissant sa C5. Le dossier dit que Pastis travaille pour les
// truands.
import { RC } from '../../world/layout.js';
import { SHOPS, curbSpot } from '../../world/places.js';
import { dist, posOf, teamDist } from './common.js';

const PREF = SHOPS.find((s) => s.kind === 'prefecture');
const ZINC = SHOPS.find((s) => s.name.includes('Le Zinc'));
const { x0, y1 } = PREF.b;
const EXIT = { x: PREF.dx - 10, y: PREF.dy + 4 };
/** Son trajet à pied : des haltes, des demi-tours et une traversée, avant de rejoindre sa C5 au sud. */
const LEGS = [
  { path: [{ x: x0 + 20, y: y1 - 140 }], wait: 3 * 60, say: 'Mince, mon parapluie ! J’y retourne.' },
  // demi-tours courts : à bonne distance, on a le temps de la voir venir
  { path: [{ x: x0 + 20, y: y1 - 200 }], wait: 60, say: 'Ah non, il fait beau.', speed: 0.9, back: true },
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
    say: 'Allô maman ? Ton pain ? Bon, j’y retourne.',
  },
  { path: [{ x: x0 + 372, y: y1 + 180 }], wait: 60, say: 'Et puis non.', speed: 0.9, back: true },
  { path: [{ x: x0 + 332, y: y1 + 48 }], wait: 0 }, // à sa portière
];
const C5 = { x: x0 + 332, y: y1 + 18, a: Math.PI };
const SCOOTER = { x: C5.x + 170, y: C5.y, a: Math.PI };
const PARK_AT = curbSpot(ZINC);
// en voiture : un détour par la boulangerie, puis demi-tour vers l'Opéra
const DRIVES = [
  { to: [{ x: PREF.b.x1 + 300, y: y1 + 80 }], wait: 6 * 60, say: 'Une tradition bien cuite, vite !' },
  { to: [{ x: RC(6), y: RC(5) }, { x: RC(6), y: RC(4) }, PARK_AT] },
];
// suivie, elle fait le tour d'un pâté de maisons : qui le fait aussi se trahit
const LOOP = [
  { x: RC(6), y: RC(4) },
  { x: RC(7), y: RC(4) },
  { x: RC(7), y: RC(3) },
  { x: RC(6), y: RC(3) },
];
const LOOP_FAR = { x: RC(7), y: (RC(3) + RC(4)) / 2 };
const LOOP_END = LOOP.at(-1);
// elle lit face à l'ouest ; son dossier est posé derrière elle
const SEAT = { x: ZINC.dx + 74, y: ZINC.dy - 6 };
const FILE_AT = { x: SEAT.x + 36, y: SEAT.y };
const WEST = Math.PI;
const SEE = 170; // ~12 m : à 200, une filature tranquille passe inaperçue
const READ = 170,
  GLANCE = 70;

const LORGNON = { name: 'Inspectrice Lorgnon', emoji: '🕵️', color: '#6b4c9a' };
const FOLDER = { name: 'Dossier Lorgnon', emoji: '📁', color: '#8a6d3b' };
const LOOK = { shirt: '#6b4c9a', pants: '#20202a', hair: '#222', hairStyle: 'long', size: 0.98 };
const LOOKBACK = [
  'Ça sent la baguette chaude...',
  'Je vérifie mes arrières.',
  'Tiens, encore le même type ?',
];
const HUNCH = [
  'Vous attendez une table, monsieur ?',
  'Je vous ai déjà vu, vous. Ne me dites rien.',
  'Encore vous ? Cette fois, je note.',
];
const WALK = 0.7; // unités par image
const DRIVE = 38; // km/h : une conductrice qui respecte la limite, ça se suit
const HURRY = 62; // ... sauf quand elle se croit suivie

/** Jauge de méfiance : ce qu'elle voit (ses coups d'oeil en arrière) et le fait de la coller. */
const gauge = (m) => ({ label: 'Méfiance', value: Math.min(1, m.vars.sus + m.spotted('lorgnon')) });

/** La méfiance monte quand on colle ; pleine (ou vu trop longtemps), c'est perdu. `calm` : images pour l'oublier. */
function suspect(m, dt, gain, calm = 6 * 60) {
  m.vars.sus = Math.max(0, Math.min(1, m.vars.sus + (gain ? gain * dt : -dt / calm)));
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
  m.vars.back = !!next.back;
  m.order('lorgnon', { path: next.path, speed: next.speed || WALK });
  return true;
}

const folderAt = (m) => m.get('dossier') || FILE_AT;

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

/** En voiture, elle réagit à qui la suit : elle presse, et vérifie en faisant le tour d'un pâté de maisons. */
function mirror(m, c, d, dt) {
  const v = m.vars;
  if (!v.hurry && v.sus > 0.45) {
    v.hurry = true;
    m.order('c5', { speed: HURRY, say: 'Il me colle, celui-là !' });
  } else if (v.hurry && v.sus < 0.15) {
    v.hurry = false;
    m.order('c5', { speed: DRIVE });
  }
  // une fois, en remontant vers l'Opéra, si quelqu'un est dans son rétroviseur
  if (!v.loop && v.drive === 1 && c.x < RC(6) + 80 && c.y < 3700 && c.y > RC(4) + 250 && d < 500) {
    v.loop = 'on';
    m.order('c5', { route: [...LOOP, PARK_AT], mode: 'route', say: 'Voyons s’il me suit...' });
  }
  if (v.loop !== 'on') return;
  if (!v.caught && m.team.some((pl) => dist(posOf(pl), LOOP_FAR) < 260)) {
    v.caught = true;
    v.sus = Math.min(0.99, v.sus + 0.55);
    m.order('c5', { say: 'Il fait le tour avec moi ?!' });
    m.say(LORGNON, 'Un tour complet, et toujours derrière. Toi, je t’ai à l’oeil.');
  }
  if (dist(c, LOOP_END) < 150) {
    v.loop = 'done';
    if (v.caught) return;
    v.sus = Math.max(0, v.sus - 0.3);
    m.order('c5', { say: 'Personne. Je deviens parano.' });
  }
}

/** La terrasse : elle se tourne vers `a` (on la repose : l'acteur n'a pas d'ordre pour regarder ailleurs). */
function face(m, a, state, time) {
  // l'actrice repart de zéro : ce qu'elle a vu reste en mémoire, deux ou trois coups d'oeil suffisent
  const seen = m.spotted('lorgnon');
  m.vars.sus = Math.min(0.99, m.vars.sus + seen * 0.7);
  if (seen > 0.35) m.say(LORGNON, HUNCH[m.vars.hunch++ % HUNCH.length]);
  Object.assign(m.vars, { state, t: time });
  m.walker('lorgnon', { at: { ...SEAT, a }, path: [SEAT], look: LOOK, guard: { range: SEE } });
}

/** Un moteur, des pas de course, un coup de feu ou une arme braquée tout près. */
const noisy = (pl) => {
  if (pl.over || dist(posOf(pl), SEAT) > 230) return false;
  if (pl.car) return Math.abs(pl.car.fwd) > 0.5;
  if (pl.moving && pl.cmd.run) return true;
  // un aliment en main : le clic mange, sans un bruit
  return !pl.held && (!!pl.cmd.fire || (!!pl.cmd.aimHeld && pl.weapon !== 'fists'));
};

/** Elle lit, jette un oeil derrière elle, et se retourne au moindre bruit. */
function terrace(m, dt) {
  const loud = m.team.find(noisy);
  if (loud && m.vars.state !== 'noise') {
    const P = posOf(loud);
    face(m, Math.atan2(P.y - SEAT.y, P.x - SEAT.x), 'noise', 2 * 60);
    m.order('lorgnon', { say: 'C’est quoi ce raffut ?' });
    return;
  }
  if ((m.vars.t -= dt) > 0) return;
  if (m.vars.state !== 'read') face(m, WEST, 'read', READ);
  else {
    face(m, 0, 'glance', GLANCE);
    m.order('lorgnon', { say: '👀' });
  }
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
          m.walker('lorgnon', { at: w, path: LEGS[0].path, speed: WALK, look: LOOK, guard: { range: SEE } });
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
              : m.vars.back
                ? 'Demi-tour : laisse-lui de la place'
                : 'File l’inspectrice à pied',
      hint: 'Reste à une quinzaine de mètres, hors de son champ de vision. Un scooter attend près de sa C5.',
      target: (m) => {
        const w = m.get('lorgnon');
        return w && { x: w.x, y: w.y, label: 'Inspectrice Lorgnon' };
      },
      gauge,
      time: 5 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { lost: 0, still: 0, prev: null, leg: 0, waiting: null, back: false });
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
          m.car('c5', { model: 'c5', at: C5, angle: C5.a, driver: true, locked: true });
          m.next('rouler');
        }
      },
    },
    rouler: {
      n: 2,
      checkpoint: true,
      text: (m) =>
        m.vars.force
          ? 'Arrête la C5 : emboutis-la encore'
          : m.vars.loop === 'on'
            ? 'Elle fait un tour pour te tester : attends-la'
            : m.vars.stop !== null
              ? 'Elle s’arrête : ne te gare pas derrière elle'
              : m.vars.far
                ? 'Ne perds pas la C5 !'
                : m.vars.hurry
                  ? 'Elle presse : laisse-lui de l’air'
                  : 'Suis sa C5 sans la coller',
      hint: 'En douce : reste à distance et ne fais pas tout ce qu’elle fait. En force : emboutis-la.',
      target: (m) => {
        const c = m.get('c5');
        return c && { x: c.x, y: c.y, label: 'C5 de Lorgnon' };
      },
      gauge: (m) => {
        const c = m.get('c5');
        return m.vars.force && c ? { label: 'C5 de Lorgnon', value: c.hp / c.maxHp } : gauge(m);
      },
      time: 5 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { lost: 0, wait: 0, going: false, far: false, drive: 0, stop: null, sus: 0 });
        Object.assign(m.vars, { hurry: false, loop: null, caught: false, force: false, armor: 0 });
        // au point de reprise, elle est déjà au volant
        if (!m.get('c5')) m.car('c5', { model: 'c5', at: C5, angle: C5.a, driver: true, locked: true });
      },
      update(m, dt) {
        const c = m.get('c5');
        if (!c) return;
        // elle démarre quand on a un véhicule, ou après avoir fini son coup de fil
        if (!m.vars.going) {
          m.vars.wait += dt;
          const hit = c.hp < c.maxHp;
          if (hit || m.vars.wait > 25 * 60 || (m.vars.wait > 4 * 60 && m.team.some((pl) => pl.car))) {
            m.vars.going = true;
            c.car.locked = false; // elle a verrouillé pour téléphoner ; en route, on peut l'en sortir
            m.order('c5', { route: DRIVES[0].to, mode: 'route', speed: hit ? HURRY : DRIVE });
            // attaquée à l'arrêt, elle démarre en trombe : la mallette se gagne en la poursuivant
            if (hit) {
              Object.assign(m.vars, { hurry: true, sus: 0.6, force: true, armor: 6 * 60 });
              m.say(LORGNON, 'On me tire dessus ? Vitres blindées, mon garçon. Et j’ai le permis, moi !');
            }
          }
        }
        if (m.vars.armor > 0) {
          m.vars.armor -= dt;
          m.order('c5', { hp: c.maxHp });
        }
        if (!c.alive) return drop(m, c, !c.car.wreck);
        if (!(m.vars.armor > 0) && c.hp < 65 && m.team.includes(c.car.lastHitBy)) return drop(m, c, false);
        // attaquée, plus question de discrétion : elle file, et on la rattrape ou on la perd
        if (c.hp < c.maxHp && m.team.includes(c.car.lastHitBy)) m.vars.force = true;
        const d = teamDist(m, c);
        // arrêtée, elle regarde dans son rétroviseur ; en route, c'est coller qui l'inquiète
        const parked = m.vars.stop !== null && d < 230,
          close = m.vars.going && d < 120;
        // au volant, elle oublie moins vite
        if (!m.vars.force && suspect(m, dt, parked ? 1 / 360 : close ? 1 / 180 : 0, 20 * 60)) return;
        if (!m.vars.going || lost(m, dt, d, m.vars.loop === 'on' ? 1700 : 1100)) return;
        mirror(m, c, d, dt);
        const leg = DRIVES[m.vars.drive];
        if (m.vars.stop !== null) {
          if (parked && !m.vars.noticed) {
            m.vars.noticed = true;
            m.order('c5', { say: 'Vous, avec le moteur qui tourne...' });
          }
          if ((m.vars.stop -= dt) > 0) return;
          m.vars.stop = null;
          m.order('c5', { route: DRIVES[++m.vars.drive].to, mode: 'route' });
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
        m.vars.state === 'read' ? 'Prends le dossier dans son dos' : 'Elle se retourne : sors de sa vue !',
      hint: 'Approche par derrière, sans courir : moteur et arme la font se retourner. Maintiens E.',
      target: () => ({ ...FILE_AT, label: 'Terrasse du Zinc' }),
      gauge,
      time: 3 * 60 * 60,
      enter(m) {
        Object.assign(m.vars, { far: false, sus: 0, hunch: 0 });
        face(m, WEST, 'read', READ);
        m.prop('dossier', { at: FILE_AT, kind: 'briefcase' });
      },
      update(m, dt) {
        const w = m.get('lorgnon');
        if (w && !intact(m, w)) return;
        terrace(m, dt);
        suspect(m, dt, 0, 20 * 60);
      },
      use: {
        at: () => FILE_AT,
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
        if (dist(posOf(m.pl), { x: m.vars.fromX, y: m.vars.fromY }) < 1300 || m.pl.wanted > 0) return;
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
