// P1. La tournée des étrennes : encaisser la « cotisation » de trois commerçants pour Pastis. L'ordre compte : le
// premier marchande, le deuxième, prévenu, sort ses gros bras, le troisième sort son fusil.
import { SHOPS } from '../../world/places.js';
import { PASTIS_AT, dist, gunOf, posOf } from './common.js';

const door = (word) => {
  const s = SHOPS.find((x) => x.name.includes(word));
  return { x: s.dx, y: s.dy };
};

/** Les trois commerçants : leur porte et leurs répliques selon le rang de la visite. */
const SHOPKEEPERS = [
  {
    id: 'grec',
    name: 'Kostas',
    emoji: '🥙',
    color: '#2a7a3b',
    label: 'Le Grec',
    at: door('Sandwich-Frites'),
    lines: [
      'Cinq cents ? À ce prix-là je mets même pas la sauce. Deux cent cinquante, et des frites en plus.',
      'Le tabac m’a prévenu. Les garçons ! Un monsieur veut des étrennes !',
      'Deux appels en dix minutes... J’ai sorti le fusil de mon grand-père. Il a fait Chypre.',
    ],
  },
  {
    id: 'tabac',
    name: 'Mme Rocher',
    emoji: '🚬',
    color: '#c0392b',
    label: 'Le Tabac',
    at: door('Le Narval'),
    lines: [
      'Des étrennes en plein été ? Deux cent cinquante, mon grand, et un Morpion offert.',
      'Le grec m’a appelée. Riton ! Momo ! Venez voir le monsieur !',
      'Ils m’ont tout dit. Recule, mon grand : je tiens ce fusil depuis 1981.',
    ],
  },
  {
    id: 'caviste',
    name: 'M. Bertrand',
    emoji: '🍷',
    color: '#6b1d2a',
    label: 'Le Caviste',
    at: door("Le Pinard d'Or"),
    lines: [
      'Cinq cents euros ? Pour ce prix, c’est un Pomerol, ou je paie la moitié.',
      'On m’a téléphoné. Mes neveux font du rugby, ils descendent.',
      'Toute la rue m’a prévenu. Je vous présente ma cuvée spéciale : calibre 12.',
    ],
  },
];
const byId = (id) => SHOPKEEPERS.find((s) => s.id === id);

/** Ce que coûte chaque façon douce, retenu sur la prime. */
const COST = { nego: 250, tournee: 200, part: 500 };
const THUG = { shirt: '#20262e', pants: '#111', hairStyle: 'chauve', size: 1.18 };

const left = (m) => SHOPKEEPERS.filter((s) => !m.vars.done.includes(s.id));
const nearest = (m) => {
  const me = posOf(m.pl);
  return left(m).reduce((a, b) => (dist(me, b.at) < dist(me, a.at) ? b : a));
};
const shop = (m) => byId(m.vars.shop);
const says = (m, text) => m.say(shop(m), text);
const atShop = (m) => ({ x: shop(m).at.x, y: shop(m).at.y, label: shop(m).label });

/** L'enveloppe de la boutique est encaissée : la suivante, ou retour chez Pastis. */
function collect(m, line) {
  m.vars.done.push(m.vars.shop);
  if (line) says(m, line);
  const n = m.vars.done.length;
  if (n === 1)
    m.say('pastis', 'Il a déjà le téléphone à l’oreille. Les autres sont prévenus, fais attention.');
  m.next(n < 3 ? `v${n + 1}` : 'rapporter');
}

function intimidate(m) {
  const gun = gunOf(m.pl);
  if (gun) m.pl.weapon = gun;
  m.vars.brutal++;
  // 3 délits : deux étoiles
  m.wanted(gun ? 3 : 1, 'Un racket en plein jour');
}

const thugs = (m) => ['bras0', 'bras1'].map((k) => m.get(k)).filter(Boolean);
const hurt = (a) => a.hp < a.maxHp;

/** Une étape « va chercher la cotisation » ; le rang de la visite décide de l'accueil. */
const visit = (n) => ({
  n,
  text: `Encaisse la cotisation (${n}/3)`,
  hint: (m) =>
    `Maintiens E à la porte. Dans l’ordre que tu veux : ${left(m)
      .map((s) => s.label)
      .join(', ')}`,
  target: (m) => {
    const s = nearest(m);
    return { x: s.at.x, y: s.at.y, label: s.label };
  },
  time: 6 * 60 * 60,
  use: {
    at: (m) => nearest(m).at,
    hint: 'E - Réclamer la cotisation',
    hold: 40,
    do(m) {
      m.vars.shop = nearest(m).id;
      m.next(['marchande', 'bras', 'fusil'][n - 1]);
    },
  },
});

export default {
  id: 'p1',
  title: 'La tournée des étrennes',
  pitch: 'Trois commerçants doivent leurs « étrennes » au commandant. Ils ne sont pas tous d’accord.',
  reward: 2000,
  risk: 'moyen',
  coop: true,
  total: 4,
  first: 'v1',
  setup(m) {
    Object.assign(m.vars, { done: [], spent: 0, brutal: 0, shop: null });
    m.say('pastis', 'Trois commerces, trois enveloppes. Le premier discute, les suivants seront prévenus.');
    m.say('pastis', 'Négocie ou fais peur, je ne veux rien savoir. Je prépare ma retraite.');
  },
  cleanup(m) {
    if (!m.vars.won) m.say('pastis', 'Pas d’enveloppe ? Ma retraite, ce sera un mobil-home à Pornichet.');
  },
  steps: {
    v1: visit(1),
    v2: visit(2),
    v3: visit(3),

    marchande: {
      n: 1,
      text: 'Réponds au commerçant',
      hint: 'Choisis ta réponse à l’écran.',
      target: atShop,
      time: 3 * 60 * 60,
      enter(m) {
        says(m, shop(m).lines[0]);
        const force = gunOf(m.pl) ? 'Poser le flingue sur le comptoir' : 'Renverser le présentoir';
        m.choice(
          'Il marchande. Que fais-tu ?',
          [
            { id: 'force', label: `${force} (plein tarif, la police)` },
            { id: 'nego', label: `Couper la poire en deux (tu complètes ${COST.nego} €)` },
          ],
          (m, id) => {
            if (id === 'force') {
              intimidate(m);
              collect(m, 'D’accord, d’accord, prenez tout ! Mais j’appelle la police !');
            } else {
              m.vars.spent += COST.nego;
              collect(m, 'Voilà un homme raisonnable. Embrassez le commandant pour moi. Pas trop fort.');
            }
          },
        );
      },
    },

    bras: {
      n: 2,
      text: 'Réponds au commerçant',
      hint: 'Choisis ta réponse à l’écran.',
      target: atShop,
      time: 3 * 60 * 60,
      enter(m) {
        says(m, shop(m).lines[1]);
        const at = shop(m).at;
        for (const [i, side] of [-1, 1].entries())
          m.foe(`bras${i}`, {
            at: { x: at.x + side * 70, y: at.y + 6 },
            weapon: i ? 'bat' : 'fists',
            hp: 60,
            aggressive: false,
            look: THUG,
          });
        const options = [
          { id: 'cogner', label: 'Les mettre au tapis' },
          { id: 'tournee', label: `Leur payer la tournée (${COST.tournee} €)` },
        ];
        if (gunOf(m.pl)) options.push({ id: 'air', label: 'Tirer en l’air (la police arrive)' });
        m.choice('Deux gros bras sortent du fond. Que fais-tu ?', options, (m, id) => {
          if (id === 'cogner') return m.next('bagarre');
          m.remove('bras0');
          m.remove('bras1');
          if (id === 'tournee') {
            m.vars.spent += COST.tournee;
            collect(m, 'Santé ! Les gars, on le laisse passer, il paie bien.');
          } else {
            intimidate(m);
            collect(m, 'Ils sont partis en courant. L’enveloppe est à vous, partez aussi !');
          }
        });
      },
      // on a cogné avant de répondre : la bagarre est lancée
      update(m) {
        if (thugs(m).some(hurt)) m.next('bagarre');
      },
    },
    bagarre: {
      n: 2,
      text: 'Mets les gros bras au tapis',
      hint: 'Frappe ou tire : ils ne partiront pas tout seuls.',
      target: atShop,
      time: 4 * 60 * 60,
      enter(m) {
        m.order('bras0', { aggressive: true, attack: true, say: 'Viens là que je t’étrenne !' });
        m.order('bras1', { aggressive: true, attack: true });
      },
      update(m) {
        if (!m.alive('bras'))
          collect(m, 'Mes neveux... Bon, voilà l’argent. Ils ne diront rien, ils dorment.');
      },
    },

    fusil: {
      n: 3,
      text: 'Réponds au commerçant',
      hint: 'Choisis ta réponse à l’écran.',
      target: atShop,
      time: 3 * 60 * 60,
      enter(m) {
        says(m, shop(m).lines[2]);
        const at = shop(m).at;
        m.foe('fusil', {
          at: { x: at.x + 90, y: at.y + 6 },
          weapon: 'shotgun',
          hp: 80,
          aggressive: false,
          look: { shirt: shop(m).color, hair: '#ddd', size: 1.05 },
        });
        m.choice(
          'Il épaule son fusil. Que fais-tu ?',
          [
            { id: 'feu', label: 'Riposter' },
            { id: 'part', label: `Lui laisser sa part (${COST.part} € de ta poche)` },
          ],
          (m, id) => {
            if (id === 'feu') return m.next('fusillade');
            m.remove('fusil');
            m.vars.spent += COST.part;
            collect(m, 'Sage décision. On dira que j’ai payé. À la vôtre.');
          },
        );
      },
      update(m) {
        const f = m.get('fusil');
        if (f && hurt(f)) m.next('fusillade');
      },
    },
    fusillade: {
      n: 3,
      text: 'Désarme le commerçant au fusil',
      hint: 'Mets-le au tapis. Fonce sur lui ou garde tes distances.',
      target: atShop,
      time: 4 * 60 * 60,
      enter(m) {
        m.vars.brutal++;
        m.order('fusil', { aggressive: true, attack: true, say: 'Sortez de ma boutique !' });
        m.news('Coups de fusil chez un commerçant. Le commissariat central « n’a rien entendu ».');
      },
      update(m) {
        if (!m.alive('fusil')) collect(m, 'Aïe... La caisse est sous le comptoir. Servez-vous, brute.');
      },
    },

    rapporter: {
      n: 4,
      text: 'Rapporte l’enveloppe à Pastis',
      hint: 'Maintiens E devant le commandant, au commissariat central.',
      target: () => ({ ...PASTIS_AT, label: 'Pastis' }),
      time: 6 * 60 * 60,
      use: {
        at: () => PASTIS_AT,
        hint: 'E - Remettre l’enveloppe',
        hold: 40,
        do(m) {
          const { spent, brutal } = m.vars;
          m.say(
            'pastis',
            !spent
              ? 'Plein tarif partout ? Trois plaintes en une tournée. Tu es un artiste. La Baule approche.'
              : !brutal
                ? 'Tu as payé de ta poche ? C’est gentil. Stupide, mais gentil. Je retiens le complément.'
                : 'Des gnons et de ta poche. Le métier rentre.',
          );
          m.vars.won = true;
          m.win({
            bonus: -spent,
            note: spent ? `Complément de ta poche : ${spent} €` : 'Enveloppe complète',
          });
        },
      },
    },
  },
};
