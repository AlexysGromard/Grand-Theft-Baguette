// J1, la fournée de 6 h : livrer trois clients avant que le pain refroidisse, malgré les scooters PainPain.
import { hyp } from '../../core/utils.js';
import {
  CURB,
  GROS_BRAS,
  JE,
  PAINPAIN,
  frontOf,
  grumble,
  holdWhileOnFoot,
  nearestDist,
  pincers,
  placeOf,
  shaken,
} from './common.js';

const BREAD = 6,
  MIN_BREAD = 2,
  STEP_TIME = 90 * 60, // le pain refroidit : 1 min 30 par client
  PARKED = 220, // la mobylette doit être près de la porte
  MOBY_HP = 300, // légère, la mobylette exploserait au premier bus
  CHASER_FAR = 800, // au-delà, les scooters sont semés au bout de 4 s
  // la mobylette plafonne à 50 : ils la rattrapent dès qu'elle freine, mais la perdent en ligne droite
  CHASER_KMH = 47,
  CHARGE_KMH = 62, // jusqu'au premier contact : sinon, partis de l'arrêt, ils ne le rattrapent jamais
  CONTACT = 170,
  SHOCK_CD = 4 * 60, // une baguette au plus toutes les 4 s
  GOON_BLOCK = 90;

// portes sur le trottoir, à quelques pâtés de la boulangerie (curb : où s'arrêter en face)
const CLIENTS = {
  pichon: {
    ...frontOf('Garage du Rond-Point', 'S'),
    label: 'Mme Pichon',
    who: { name: 'Mme Pichon', emoji: '👵', color: '#b48ad8' },
    look: { shirt: '#b48ad8', pants: '#3b3346', hair: '#d9d9d9', hairStyle: 'long', size: 0.92 },
  },
  bertrand: {
    ...frontOf('Hôpital Sainte-Baguette', 'E'),
    label: 'M. Bertrand',
    who: { name: 'M. Bertrand', emoji: '👨‍⚕️', color: '#8fbf7f' },
    look: { shirt: '#f2f2f2', pants: '#555', hair: '#444', hairStyle: 'court', size: 1 },
  },
  roger: {
    ...frontOf('Gare du Nord', 'N'),
    label: 'Roger',
    who: { name: 'Roger', emoji: '🧔', color: '#c9a227' },
    look: { shirt: '#7a4a1f', pants: '#222', hair: '#777', hairStyle: 'chauve', size: 1.05 },
  },
};

const moby = (m) => m.get('moby');
const bikeNear = (m, c) => {
  const b = moby(m);
  return !!b && hyp(b.x - c.x, b.y - c.y) < PARKED;
};
/** Un gros bras encore debout devant la porte de Roger (partis, ils ne comptent plus). */
const blocked = (m) =>
  m.vars.goons !== 'offert' &&
  ['gros1', 'gros2'].some((k) => {
    const g = m.get(k);
    return g?.alive && hyp(g.x - CLIENTS.roger.x, g.y - CLIENTS.roger.y) < GOON_BLOCK;
  });

/** La caisse : chaque gros choc de la mobylette casse une baguette. */
function cargo(m, dt) {
  const v = m.vars,
    b = moby(m);
  if (!b) return;
  if (!b.alive) {
    v.why = 'mobylette';
    return m.fail('La mobylette est en miettes, et le pain avec.');
  }
  const drop = v.hp - b.hp,
    rams = ['scoot1', 'scoot2'].reduce((n, k) => n + (m.get(k)?.car.actor?.rams || 0), 0),
    // un coup de scooter ne fait que 2 PV : on le compte à part des gros chocs
    hit = drop >= 3 || rams > v.rams;
  v.hp = b.hp;
  v.rams = rams;
  if (v.shock > 0) v.shock -= dt;
  else if (hit) {
    v.shock = SHOCK_CD;
    v.bread--;
    m.say(
      'josiane',
      v.bread >= MIN_BREAD
        ? ['CRAC ! Une de moins.', 'Mes croûtes ! Doucement !', "J'ai entendu. J'entends TOUT."][v.bread % 3]
        : 'Des miettes... Il ne reste que des miettes !',
    );
  }
  if (v.bread < MIN_BREAD) {
    v.why = 'miettes';
    m.fail('Il ne reste presque que des miettes.');
  }
}

function sendChasers(m) {
  const P = placeOf(m.pl);
  pincers(P, CLIENTS.bertrand).forEach((at, i) =>
    m.car(`scoot${i + 1}`, {
      model: 'scooter',
      at,
      angle: at.a,
      mode: 'chase',
      speed: CHARGE_KMH,
      hp: 60,
      color: '#7fc7e0',
      rider: PAINPAIN,
    }),
  );
  m.vars.chase = 'on';
  m.call(JE, [
    'Ici Jean-Eudes, de PainPain. Votre pain est chaud.',
    'C’est très mauvais pour Paris Village. Mes livreurs arrivent.',
  ]);
  m.say('josiane', 'Des scooters PainPain ! Sème-les, ou couche-les à la baguette !');
  m.news('Des livreurs PainPain en scooter prennent en chasse une mobylette de boulangerie.');
}

function chasers(m, dt) {
  const v = m.vars;
  if (v.chase !== 'on') return;
  if (!m.alive('scoot')) {
    v.chase = 'couches';
    m.say('josiane', 'Couchés ! Comme de la pâte au frigo. Continue !');
    return;
  }
  holdWhileOnFoot(m, ['scoot1', 'scoot2']);
  for (const k of ['scoot1', 'scoot2']) {
    const s = m.get(k);
    if (!s || v.met.includes(k) || nearestDist(m, s) > CONTACT) continue;
    v.met.push(k);
    m.order(k, { speed: CHASER_KMH });
  }
  if (!shaken(m, ['scoot1', 'scoot2'], CHASER_FAR, dt)) return;
  v.chase = 'semes';
  m.remove('scoot1');
  m.remove('scoot2');
  m.say('josiane', 'Semés ! Tu roules comme mon défunt mari : n’importe comment, mais vite.');
}

function deliveryUpdate(m, dt) {
  cargo(m, dt);
  chasers(m, dt);
}

/** Étape de livraison : E à la porte, mobylette garée à côté. */
function delivery(n, key, done, extra = {}) {
  const c = CLIENTS[key];
  return {
    n,
    time: STEP_TIME,
    text: (m) => `${bikeNear(m, c) ? 'Porte le pain à' : 'Roule à mobylette chez'} ${c.label} (${n - 1}/3)`,
    hint: (m) =>
      key === 'roger' && blocked(m)
        ? 'Les gros bras bloquent la porte : cogne-les, ou attire-les plus loin.'
        : 'Gare la mobylette près de la porte, descends, puis E à la porte.',
    // à pied, loin de la mobylette : c'est elle qu'on cherche
    target: (m) =>
      m.pl.car || bikeNear(m, c) || !moby(m)
        ? { x: c.x, y: c.y, label: c.label }
        : { x: moby(m).x, y: moby(m).y, label: 'Mobylette' },
    gauge: (m) => ({ label: `Baguettes intactes : ${m.vars.bread}/${BREAD}`, value: m.vars.bread / BREAD }),
    update: deliveryUpdate,
    use: {
      at: (m) => (key === 'roger' && blocked(m) ? null : c),
      r: 40,
      hold: 45,
      hint: 'E - Livrer le pain',
      do(m) {
        if (!bikeNear(m, c))
          return m.say('josiane', 'Et le pain, il vient à pied ? Rapproche la mobylette !');
        done(m);
      },
    },
    ...extra,
  };
}

function finish(m) {
  const v = m.vars;
  m.say(
    CLIENTS.roger.who,
    'Bon... J’ai signé chez PainPain. Le maire Vasselin m’offrait la vitrine. Mais ce pain... je déchire tout !',
  );
  if (v.goons === 'offert') m.say('josiane', 'Tu as converti ses gorilles à la mie ? Je t’embauche.');
  else if (v.chase === 'couches')
    m.say('josiane', 'Trois clients livrés et deux scooters couchés. Du grand art.');
  else if (v.chase === 'semes') m.say('josiane', 'Livré, pas rattrapé. Vasselin va en avaler son écharpe.');
  else m.say('josiane', 'Livré, et avec la cavalerie surgelée au train. Respect, mon grand.');
  if (m.stats.civHits)
    m.say('josiane', 'Par contre, les passants que tu as fauchés ne viendront plus acheter.');
  m.win({ note: v.bread === BREAD ? 'Pas une miette perdue' : '' });
}

export { CLIENTS };

export default {
  id: 'j1',
  title: 'La fournée de 6 h',
  pitch: 'Trois clients à livrer à mobylette avant que le pain refroidisse.',
  reward: 900,
  risk: 'faible',
  coop: true,
  total: 4,
  first: 'charger',
  setup(m) {
    Object.assign(m.vars, { bread: BREAD, shock: 0, rams: 0, chase: null, away: 0, met: [], goons: null });
    const b = m.car('moby', {
      model: 'mobylette',
      at: CURB,
      angle: CURB.a,
      mode: 'parked',
      driver: false,
      hp: MOBY_HP,
      color: '#c0392b',
    });
    m.vars.hp = b ? b.hp : MOBY_HP;
    m.say('josiane', 'Six heures pile ! La mobylette est devant. Trois clients, et PainPain qui rôde.');
  },
  steps: {
    charger: {
      n: 1,
      time: 4 * 60 * 60,
      text: 'Charge la caisse sur la mobylette',
      hint: 'Devant la boulangerie, E à côté de la mobylette rouge.',
      target: (m) => ({ ...(moby(m) || CURB), label: 'Mobylette' }),
      update(m) {
        const b = moby(m);
        if (!b) return;
        if (!b.alive) {
          m.vars.why = 'mobylette';
          return m.fail('La mobylette est en miettes, avant même le pain.');
        }
        m.vars.hp = b.hp; // à vide, les chocs ne cassent rien
      },
      use: {
        at: (m) => moby(m),
        r: 42,
        hold: 90,
        hint: 'E - Charger les baguettes',
        do(m) {
          // de quoi se défendre : la baguette de secours, reprise à la fin
          m.lend('baguette');
          m.say('josiane', 'Six baguettes, un croûton, et ta baguette de secours. Rassie. Elle cogne.');
          m.next('pichon');
        },
      },
    },
    pichon: delivery(
      2,
      'pichon',
      (m) => {
        m.say(CLIENTS.pichon.who, 'Encore tiède ! À mon âge, c’est la seule chose qui le soit.');
        m.next('bertrand');
      },
      {
        enter(m) {
          const c = CLIENTS.pichon;
          m.walker('pichon', { at: { x: c.x + 16, y: c.y }, look: c.look });
          m.say('josiane', 'Mme Pichon, M. Bertrand, puis Roger. Pain tiède, je te tue. Tendrement.');
        },
      },
    ),
    bertrand: delivery(
      3,
      'bertrand',
      (m) => {
        m.say(CLIENTS.bertrand.who, 'Du vrai pain ! Chez PainPain, ma baguette sonnait comme un tibia.');
        m.next('roger');
      },
      {
        enter(m) {
          const c = CLIENTS.bertrand;
          m.walker('bertrand', { at: { x: c.x, y: c.y + 16 }, look: c.look });
          sendChasers(m);
        },
      },
    ),
    roger: delivery(4, 'roger', finish, {
      enter(m) {
        const c = CLIENTS.roger;
        m.walker('roger', { at: { x: c.x + 18, y: c.y - 2 }, look: c.look });
        for (const [k, dx, weapon] of [
          ['gros1', -36, 'bat'],
          ['gros2', 50, 'fists'],
        ])
          m.foe(k, {
            at: { x: c.x + dx, y: c.y + 2, a: Math.PI / 2 },
            look: GROS_BRAS,
            weapon,
            hp: 60,
            aggressive: false,
            say: ['Ici, c’est surgelé.', 'PainPain te salue !', 'Pas de levain chez nous.'],
          });
        m.say('josiane', 'Roger commande chez moi depuis 1987. Il a intérêt à ouvrir.');
      },
      update(m, dt) {
        deliveryUpdate(m, dt);
        const v = m.vars,
          c = CLIENTS.roger;
        if (v.goons || !m.alive('gros') || nearestDist(m, c) > 320) return;
        v.goons = 'attente';
        const options = [{ id: 'baston', label: 'Leur expliquer avec les mains' }];
        if (v.bread >= MIN_BREAD + 2) options.unshift({ id: 'offrir', label: 'Leur offrir 2 baguettes' });
        m.choice(
          'Deux gros bras PainPain gardent la porte de Roger.',
          options,
          (m, id) => {
            // une baguette a pu casser pendant qu'on hésitait : offrir ne doit pas faire perdre
            if (id === 'offrir' && m.vars.bread >= MIN_BREAD + 2) {
              m.vars.goons = 'offert';
              m.vars.bread -= 2;
              m.say(
                { name: 'Gros bras', emoji: '💪', color: '#7fc7e0' },
                'Oh... de la mie. De la vraie. On démissionne.',
              );
              for (const k of ['gros1', 'gros2'])
                m.order(k, { path: [{ x: c.x + (k === 'gros1' ? -600 : 600), y: c.y + 4 }] });
            } else {
              m.vars.goons = 'baston';
              for (const k of ['gros1', 'gros2']) m.order(k, { attack: true });
            }
          },
          { default: 'baston', time: 25 * 60 }, // à force d'attendre, les gorilles s'impatientent
        );
      },
    }),
  },
  cleanup(m, issue) {
    grumble(m, issue, {
      miettes: 'Des miettes ! Même les pigeons en voudraient pas. On refera une fournée.',
      mobylette: 'Ma Motobécane... Elle avait fait Mai 68. Reviens quand j’aurai pleuré.',
      timeout: 'Pain froid, client perdu. Reviens, je refais une fournée. Et toi, réveille-toi.',
    });
  },
};
