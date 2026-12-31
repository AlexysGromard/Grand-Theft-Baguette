// P1. La tournée des étrennes : la « cotisation » de trois commerçants, à encaisser arme au poing ou en négociant.
// Braquer (viser avec l'arme prêtée) intimide : plein tarif, mais la police. E pour parler : ils demandent un
// service, et il manquera une partie de l'enveloppe. L'accueil dépend du commerçant et de ceux qu'on a déjà visités,
// qui préviennent les suivants.
import { SHOPS } from '../../world/places.js';
import { PASTIS_AT, aimsAt, dist, posOf } from './common.js';

const shopAt = (word) => SHOPS.find((x) => x.name.includes(word));
/** Ce qu'il manque dans l'enveloppe quand on a négocié, retenu sur la prime. */
const COST = 200;
const THUG = { shirt: '#20262e', pants: '#111', hairStyle: 'chauve', size: 1.18 };
/** Les amis des commerçants qui peuvent se mettre entre eux et toi. */
const GOONS = ['bras0', 'bras1', 'bras2', 'mari'];

/** Gros bras ou autres : créés déjà en colère. */
function thug(m, key, at, weapon, hp = 55, look = THUG) {
  m.foe(key, { at, weapon, hp, look });
  m.order(key, { attack: true });
}
const clear = (m, prefix, n) => {
  for (let i = 0; i < n; i++) m.remove(`${prefix}${i}`);
};
/** Les boutiques déjà encaissées, dans l'ordre : une chaîne, pour le point de reprise. */
const visited = (m) => (m.vars.route ? m.vars.route.split('_') : []);
/** Un service à rendre (ou un combat à finir) avant d'être payé. */
function task(m, spec) {
  m.vars.task = spec;
  m.next(`action${visited(m).length + 1}`);
}

/* ---------- les trois commerçants ---------- */
// lines : accueil selon le nombre de visites déjà faites (0, 1, 2), avec le nom de celui qui a prévenu
const GREC = {
  id: 'grec',
  name: 'Kostas',
  emoji: '🥙',
  color: '#2a7a3b',
  label: 'Le Grec',
  him: 'le',
  look: { shirt: '#2a7a3b', pants: '#222', hair: '#111', size: 1.05 },
  lines: [
    () => 'Des étrennes ? Assieds-toi, mon frère, on discute. Ou pas.',
    (prev) => `${prev} m’a appelé. Mon cousin est passé dire bonjour, au cas où.`,
    (prev) => `${prev} m’a appelé, puis l’autre. Toute la famille est là.`,
  ],
  talk(m, w) {
    m.say(
      this,
      w
        ? 'Parler ? Parle avec eux d’abord.'
        : 'Vire mes deux soûlards, ils font fuir les clients. Après, on voit.',
    );
    m.remove('shop');
    const k = this.keeper;
    const n = 2 + (w > 1);
    for (let i = 0; i < n; i++)
      thug(
        m,
        `bras${i}`,
        { x: k.x + (i % 2 ? -1 : 1) * (90 + i * 20), y: k.y + 4 },
        w === 2 && i === 2 ? 'bat' : 'fists',
        w === 1 ? 55 : 42,
      );
    task(m, {
      text: w ? 'Survis à la « discussion » de famille' : 'Vire les deux soûlards de la terrasse',
      hint: 'Cogne ou tire. Le pistolet fait peur aux voisins, les poings moins.',
      at: k,
      done: (m) => !m.alive('bras'),
      line: 'Voilà ta part. Moins les chaises cassées, évidemment.',
      cost: COST,
    });
  },
  holdAim: 3 * 60,
  aim(m, w) {
    const k = this.keeper;
    m.order('shop', { say: 'Baisse ça ! Les gars !' });
    for (let i = 0; i <= w; i++)
      thug(
        m,
        `bras${i}`,
        { x: k.x + (i % 2 ? -1 : 1) * (100 + i * 30), y: k.y + 4 },
        i === 2 ? 'bat' : 'fists',
      );
  },
  aimDone(m) {
    if (m.alive('bras')) m.say(this, 'Stop, les gars ! On paie ! Il a l’air sérieux, celui-là.');
    clear(m, 'bras', 3);
    return 'Tiens, tout y est. Dis au commandant qu’il ne mange plus jamais chez moi.';
  },
};

const TABAC = {
  id: 'tabac',
  name: 'Mme Rocher',
  emoji: '🚬',
  color: '#c0392b',
  label: 'Le Tabac',
  him: 'la',
  look: { shirt: '#c0392b', pants: '#333', hair: '#b08060', hairStyle: 'long', size: 0.96 },
  lines: [
    () => 'Des étrennes en plein été ? Tu as vu le prix du tabac, mon grand ?',
    (prev) => `${prev} m’a prévenue. J’ai le doigt sur l’alarme, mon grand.`,
    (prev) => `${prev} m’a tout raconté. Gérard est dans l’arrière-boutique avec sa batte.`,
  ],
  talk(m, w) {
    m.say(this, 'Mon neveu vient de filer avec la caisse des Morpions ! Ramène-le, et je paie.');
    m.remove('shop'); // elle rentre surveiller le magasin
    const b = shopAt('Le Narval').b;
    const k = this.keeper;
    // il fait le tour du pâté de maisons, à fond
    const round = [
      { x: b.x1 - 20, y: b.y1 - 20 },
      { x: b.x1 - 20, y: b.y0 + 20 },
      { x: b.x0 + 20, y: b.y0 + 20 },
      { x: b.x0 + 20, y: b.y1 - 20 },
    ];
    m.walker('voleur', {
      at: { x: k.x + 50, y: k.y },
      path: round,
      loop: true,
      speed: [2.2, 2.5, 2.8][w],
      look: { shirt: '#f4d03f', pants: '#24507a', size: 0.9 },
    });
    m.order('voleur', { say: 'Jamais de la vie, tata !' });
    if (w === 2) thug(m, 'mari', { x: b.x0 + 20, y: b.y1 - 100 }, 'bat');
    task(m, {
      text: 'Rattrape le neveu de Mme Rocher',
      hint: 'Il fait le tour du pâté de maisons : cours (Maj) ou coupe-lui la route.',
      at: null,
      target: 'voleur',
      done(m) {
        const v = m.get('voleur');
        if (!v) return false;
        if (v.hp <= 0) return (m.fail('Tu as envoyé le neveu à l’hôpital. Mme Rocher ne paie pas.'), false);
        if (teamNear(m, v, 26) || v.hp < v.maxHp) {
          m.say(this.who, 'Aïe ! C’est bon, c’est bon, je rends tout !');
          m.remove('voleur');
          return true;
        }
        return false;
      },
      who: { name: 'Le neveu', emoji: '🏃', color: '#f4d03f' },
      line: 'Il a déjà gratté deux tickets. Je les retiens sur ta part.',
      cost: COST,
    });
  },
  holdAim: 4 * 60,
  aim(m, w) {
    const k = this.keeper;
    m.order('shop', { say: 'Je compte... lentement...' });
    if (w >= 1) {
      // 3 délits : deux étoiles
      m.wanted(3, 'Mme Rocher a déclenché l’alarme');
      m.news('Alarme dans un bureau de tabac : « un monsieur très impoli », selon la buraliste.');
    }
    if (w === 2) {
      thug(m, 'mari', { x: k.x - 130, y: k.y + 4 }, 'bat', 70);
      m.order('mari', { say: 'Touche pas à ma femme !' });
    }
  },
  aimDone(m) {
    if (m.alive('mari')) m.say(this, 'Laisse, Gérard. Donne-lui l’enveloppe et qu’il parte.');
    m.remove('mari');
    return 'Voilà tout. Et le commandant, je ne lui vends plus de cigarettes.';
  },
};

const CAVISTE = {
  id: 'caviste',
  name: 'M. Fernand',
  emoji: '🍷',
  color: '#6b1d2a',
  label: 'Le Caviste',
  him: 'le',
  look: { shirt: '#6b1d2a', pants: '#2b2b2b', hair: '#ddd', size: 1.04 },
  lines: [
    () => 'Des étrennes ? Pour ce prix-là, je vous offre un Pomerol. Ou rien.',
    (prev) => `${prev} m’a téléphoné. J’ai dit à mes neveux de venir goûter un vin.`,
    (prev) => `${prev} m’a tout dit. J’ai sorti la cuvée spéciale : calibre 12.`,
  ],
  talk(m, w) {
    m.say(this, 'Les Moretti veulent la même enveloppe que vous. Réglez ça, et je paie le vainqueur.');
    m.remove('shop');
    const k = this.keeper;
    for (let i = 0; i < 2 + (w > 1); i++)
      thug(m, `moretti${i}`, { x: k.x - 330 - i * 40, y: k.y + 4 }, 'pistol', w ? 52 : 40);
    m.news('Règlement de comptes devant un caviste. Le commissariat central « n’a rien entendu ».');
    task(m, {
      text: 'Fais fuir les Moretti (au pistolet)',
      hint: 'Ils tirent : bouge, abrite-toi derrière les voitures, vise le haut.',
      at: k,
      done: (m) => !m.alive('moretti'),
      line: 'Beau travail. Voici la part des Moretti... moins la vitrine.',
      cost: COST,
    });
  },
  holdAim: 1,
  // il ne se laisse pas braquer : il sort le fusil, et ses neveux avec
  aim(m, w) {
    const k = this.keeper;
    m.say(this, 'Une arme ? Chez moi ? À la tienne !');
    m.remove('shop');
    thug(m, 'cav0', k, 'shotgun', 70, this.look);
    for (let i = 1; i <= w; i++) thug(m, `cav${i}`, { x: k.x + (i % 2 ? -1 : 1) * 170, y: k.y + 4 }, 'bat');
    m.news('Coups de fusil chez un caviste. Le commissariat central « n’a rien entendu ».');
    m.vars.brutal++;
    task(m, {
      text: 'Désarme le caviste',
      hint: 'Mets-le au tapis. Son fusil porte loin de près, et mal de loin.',
      at: k,
      done: (m) => !m.alive('cav'),
      line: 'Aïe... La caisse est sous le comptoir. Servez-vous, brute.',
      cost: 0,
    });
  },
};

const SHOPKEEPERS = [GREC, TABAC, CAVISTE];
for (const s of SHOPKEEPERS) {
  const shop = shopAt(s === GREC ? 'Sandwich-Frites' : s === TABAC ? 'Le Narval' : "Le Pinard d'Or");
  s.door = { x: shop.dx, y: shop.dy };
  s.keeper = { x: shop.dx + 46, y: shop.dy + 4 };
}

const teamNear = (m, p, r) => m.team.some((pl) => !pl.over && dist(posOf(pl), p) < r);
const byId = (id) => SHOPKEEPERS.find((s) => s.id === id);
const shopOf = (m) => byId(m.vars.shop);
const left = (m) => SHOPKEEPERS.filter((s) => !visited(m).includes(s.id));
const nearest = (m) => {
  const me = posOf(m.pl);
  return left(m).reduce((a, b) => (dist(me, b.door) < dist(me, a.door) ? b : a));
};
const atShop = (m) => ({ ...shopOf(m).keeper, label: shopOf(m).label });

/** L'enveloppe est encaissée : la boutique suivante, ou retour chez Pastis. */
function collect(m, line, cost = 0) {
  const shop = shopOf(m),
    done = [...visited(m), shop.id];
  m.remove('shop');
  // les amis encore debout ne suivent pas jusqu'à la boutique suivante
  for (const key of GOONS) if (m.get(key)?.alive) m.remove(key);
  m.vars.route = done.join('_');
  m.vars.spent += cost;
  if (line) m.say(shop, line);
  const n = done.length;
  if (n === 1) m.say('pastis', 'Il a déjà le téléphone à l’oreille. Les autres sont prévenus.');
  m.next(n < 3 ? `v${n + 1}` : 'rapporter');
}

/* ---------- étapes ---------- */

/** Aller vers une boutique, dans l'ordre qu'on veut. */
const visit = (n) => ({
  n,
  checkpoint: n > 1,
  text: `Va encaisser la cotisation (${n}/3)`,
  hint: (m) =>
    `Dans l’ordre que tu veux : ${left(m)
      .map((s) => s.label)
      .join(', ')}. Les suivants seront prévenus.`,
  target: (m) => {
    const s = nearest(m);
    return { ...s.door, label: s.label };
  },
  time: 6 * 60 * 60,
  update(m) {
    const shop = left(m).find((s) => teamNear(m, s.door, 220));
    if (!shop) return;
    m.vars.shop = shop.id;
    m.next(`accueil${n}`);
  },
});

/** Devant la porte : braquer (l'arme en main, viser sans tirer) ou E pour parler. */
const greet = (n) => ({
  n,
  text: (m) => `Braque-${shopOf(m).him} ou parle-lui`,
  hint: 'Sors le pistolet (touche 2) et maintiens la visée (clic droit ou LT) sans tirer. Ou parle avec E.',
  target: atShop,
  time: 3 * 60 * 60,
  gauge: (m) => (m.vars.aim > 0 ? { label: 'Intimidation', value: m.vars.aim } : null),
  enter(m) {
    const shop = shopOf(m),
      prev = byId(visited(m).at(-1))?.name;
    Object.assign(m.vars, { aim: 0, aimed: false, held: 0, hp: null });
    m.walker('shop', { at: shop.keeper, path: [shop.keeper], look: shop.look });
    m.say(shop, shop.lines[visited(m).length](prev));
  },
  use: {
    at: (m) => (m.vars.aimed ? null : shopOf(m).keeper),
    r: 56,
    hint: 'E - Parler',
    hold: 20,
    do: (m) => shopOf(m).talk(m, visited(m).length),
  },
  update(m, dt) {
    const shop = shopOf(m),
      w = visited(m).length,
      k = m.get('shop');
    if (!k) return;
    if (k.hp <= 0) return m.fail('Un commerçant mort ne cotise plus. Pastis nie te connaître.');
    // une fois les gros bras sortis, les tenir en joue intimide aussi (ils se mettent devant)
    const goons = m.vars.aimed ? GOONS.map((key) => m.get(key)).filter((a) => a?.alive) : [];
    const aiming = m.team.some((pl) => [shop.keeper, ...goons].some((t) => aimsAt(pl, t)));
    // il faut tenir en joue une demi-seconde : un coup de viseur au passage ne compte pas
    m.vars.held = aiming ? m.vars.held + dt : 0;
    // une balle perdue dans le commerçant : il comprend le message
    if ((m.vars.held >= 30 || k.hp < k.maxHp) && !m.vars.aimed) {
      m.vars.aimed = true;
      shop.aim(m, w);
      if (m.step !== `accueil${n}`) return;
    }
    const pressing = m.vars.aimed && aiming;
    // un coup presse le mouvement sans remplacer le braquage : ses amis ont le temps de s'en mêler
    if (k.hp < (m.vars.hp ?? k.maxHp)) m.vars.aim += 0.3;
    m.vars.hp = k.hp;
    m.vars.aim = Math.max(0, Math.min(1, m.vars.aim + (pressing ? dt / shop.holdAim : -dt / (8 * 60))));
    if (m.vars.aim < 1) return;
    m.vars.brutal++;
    m.wanted(1, 'Un racket à main armée');
    collect(m, shop.aimDone(m, w));
  },
});

/** Le service demandé, ou le combat : ses détails sont dans m.vars.task. */
const action = (n) => ({
  n,
  text: (m) => m.vars.task.text,
  hint: (m) => m.vars.task.hint,
  target: (m) => {
    const t = m.vars.task,
      p = t.target ? m.get(t.target) : t.at;
    return p && { x: p.x, y: p.y, label: shopOf(m).label };
  },
  time: 4 * 60 * 60,
  update(m) {
    const t = m.vars.task;
    if (t.done(m)) collect(m, t.line, t.cost);
  },
});

/** Ce que Pastis envoie selon la façon de rater. */
const FAILS = {
  death: 'Mort pour deux cents euros ? Les fleurs, c’est toi qui les paies.',
  arrest: 'Arrêté ? Tu ne me connais pas. Tu ne m’as jamais vu. Je suis en vacances.',
  timeout: 'Tu as mis le temps d’une tournée de facteur. Les commerçants ont fermé.',
  abort: 'Tu abandonnes ? Même moi, j’ai tenu trente ans dans la police.',
};
const reaction = (m) => {
  const { spent, brutal } = m.vars;
  if (m.stats?.civHits > 0)
    return 'Des passants à l’hôpital ? Je t’ai demandé des enveloppes, pas un film d’action.';
  if (brutal === 3)
    return 'Plein tarif partout ? Trois plaintes en une tournée. Tu es un artiste. La Baule approche.';
  if (brutal === 0)
    return 'Négocié de bout en bout ? C’est gentil. Stupide, mais gentil. Je retiens ce qui manque.';
  return spent ? 'Des gnons et de la causette. Le métier rentre.' : 'Presque tout y est. Le métier rentre.';
};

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
    m.lend('pistol', 30);
    if (m.resume) return m.say('pastis', 'On reprend où tu t’es planté. Mon arme, et sans bavures.');
    Object.assign(m.vars, { route: '', spent: 0, brutal: 0 });
    m.call('pastis', [
      'Trois commerces, trois enveloppes. Tiens, mon arme de service. Enfin, l’une d’elles.',
      'Braque-les ou fais la causette, je ne veux rien savoir. Je prépare ma retraite.',
    ]);
  },
  cleanup(m, issue) {
    if (issue === 'win') return;
    m.sms(
      'pastis',
      FAILS[issue] ||
        (visited(m).length
          ? 'Des enveloppes à moitié vides... Ma retraite sera un mobil-home à Pornichet.'
          : 'Même pas une enveloppe. Ma retraite sera un banc à la gare.'),
    );
  },
  steps: {
    v1: visit(1),
    accueil1: greet(1),
    action1: action(1),
    v2: visit(2),
    accueil2: greet(2),
    action2: action(2),
    v3: visit(3),
    accueil3: greet(3),
    action3: action(3),
    rapporter: {
      n: 4,
      checkpoint: true,
      text: 'Rapporte l’enveloppe à Pastis',
      hint: 'Maintiens E devant le commandant, au commissariat central.',
      target: () => ({ ...PASTIS_AT, label: 'Pastis' }),
      time: 6 * 60 * 60,
      use: {
        at: () => PASTIS_AT,
        hint: 'E - Remettre l’enveloppe',
        hold: 40,
        do(m) {
          const { spent } = m.vars;
          m.say('pastis', reaction(m));
          m.win({ bonus: -spent, note: spent ? `Il manquait ${spent} €, retenus` : 'Enveloppe complète' });
        },
      },
    },
  },
};
