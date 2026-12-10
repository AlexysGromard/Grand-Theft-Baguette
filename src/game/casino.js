// Casino et bonneteau : mises, tirages et gains (pur : joué en solo sur le joueur local, en ligne par le
// serveur). L'écran (ui/casino.js) n'anime que les issues décidées ici. Les jeux d'adresse et le coq se
// jouent en temps réel : on mesure le temps à l'horloge murale (performance.now), le jeu étant en pause.
import { S } from '../core/state.js';
import { hyp, pick, rnd } from '../core/utils.js';
import { nearDoor } from '../entities/player.js';
import {
  BONNETEAU,
  QUIZ,
  QUIZ_PAY,
  ROULETTE,
  SLOTS,
  TABLE_MAX,
  blackjackGain,
  bonneteauRound,
  carreauGain,
  coqMult,
  crashPoint,
  dealerPlay,
  gaugePos,
  handValue,
  isBlackjack,
  makeRace,
  newShoe,
  quizShuffle,
  rouletteGain,
  runRace,
  slotGain,
  spinRoulette,
  spinSlot,
  tierceOdds,
} from '../systems/casino.js';
import { addActions } from './actions.js';

// table secrète, réglée en faveur du joueur ; le patron ferme la table quand on lui a pris `cap` € dans le quart
// d'heure de jeu (`every`, en images)
const PATRON = { win: 0.62, pay: 2, cap: 10000, every: 15 * 3600 };
const CODE = 'PASTIS';
const QUIZ_TIME = 10;
const LAG = 1; // secondes de marge pour le trajet réseau (coq, carreau, quiz)
const now = () => performance.now() / 1000;

/** État des parties en cours du joueur (course, sabot, coq, question...), créé à la première mise. */
const cas = (pl) =>
  (pl.cas ??= {
    race: makeRace(rnd),
    shoe: null,
    bj: null,
    bn: null,
    coq: null,
    aim: null,
    qz: null,
    recent: [],
    played: 0,
    patronT: 0,
    patronWon: 0, // gains nets à la table du patron depuis patronFrom
    patronFrom: 0,
  });

/** Table du patron, pour la sauvegarde : gains du quart d'heure en cours et temps qu'il lui reste (images). */
function patronSave(pl) {
  const c = pl.cas,
    left = c ? PATRON.every - (S.time - c.patronFrom) : 0;
  return left > 0 && c.patronWon ? { patronWon: Math.round(c.patronWon), patronLeft: Math.round(left) } : {};
}
/** Sauvegarde relue : recharger la partie ne rouvre pas une table que le patron a fermée. */
function patronLoad(pl, won, left) {
  if (!won || !(left > 0)) return;
  const c = cas(pl);
  c.patronWon = won;
  c.patronFrom = S.time - (PATRON.every - left);
}

/** Encaisse : mult = gain total pour 1 € misé (0 = perdu). Renvoie le gain. */
function pay(pl, stake, mult) {
  const gain = Math.floor(stake * mult);
  pl.money += gain; // le son vient de l'écran, à la fin de l'animation
  return gain;
}
/** Prend la mise, ou renvoie un refus. game : la table, pour sa mise maximale (TABLE_MAX). */
function bet(pl, stake, game) {
  const max = TABLE_MAX[game];
  if (max && stake > max) return { refused: `Mise maximale à cette table : ${max} €.` };
  if (stake > pl.money) return { refused: "T'as pas les moyens, mon grand." };
  pl.money -= stake;
  return null;
}

/** Bonneteur à son carton devant la table, ou null s'il a fui. */
const bonneteurAt = (sh) => S.peds.some((p) => p.bonneteur && hyp(p.x - sh.dx, p.y - sh.dy) < 60);

/* jeux en un coup : la mise est jouée et payée tout de suite, l'écran anime l'issue */
const ONE_SHOT = {
  roulette(pl, a) {
    const n = spinRoulette(rnd);
    return { n, mult: rouletteGain(a.bet, n, a.pick) };
  },
  slots(pl, a) {
    const reels = spinSlot(a.level, rnd);
    return { reels, mult: slotGain(a.level, reels) };
  },
  tierce(pl, a) {
    const c = cas(pl),
      race = c.race,
      order = runRace(race, rnd),
      cote = a.mode === 'gagnant' ? race[a.picks[0]].odds : tierceOdds(race, a.picks),
      won = a.picks.every((h, i) => order[i] === h);
    c.race = makeRace(rnd);
    return { order, mult: won ? cote : 0, next: c.race };
  },
  patron(pl, a) {
    const c = cas(pl),
      t = now();
    if (!pl.patron || t - c.patronT < 0.066) return { refused: '' }; // 15 parties par seconde au plus
    if (S.time - c.patronFrom > PATRON.every) {
      c.patronFrom = S.time;
      c.patronWon = 0;
    }
    if (c.patronWon >= PATRON.cap)
      return { refused: "Le patron range les jetons : « Ça suffit pour aujourd'hui. Reviens plus tard. »" };
    c.patronT = t;
    const won = rnd() < PATRON.win;
    c.patronWon += won ? a.stake * (PATRON.pay - 1) : -a.stake;
    return { mult: won ? PATRON.pay : 0 };
  },
};
const okBet = {
  roulette: (a) =>
    Object.hasOwn(ROULETTE, a.bet) &&
    (a.bet !== 'plein' || (Number.isInteger(a.pick) && a.pick >= 0 && a.pick <= 36)),
  slots: (a) => Object.hasOwn(SLOTS, a.level),
  tierce: (a) =>
    Array.isArray(a.picks) &&
    a.picks.length === (a.mode === 'gagnant' ? 1 : a.mode === 'tierce' ? 3 : -1) &&
    new Set(a.picks).size === a.picks.length &&
    a.picks.every((h) => Number.isInteger(h) && h >= 0 && h < 8),
  patron: () => true,
};

function oneShot(pl, a) {
  // mise vérifiée avant le tirage : un refus ne doit rien jouer (ni compter à la table du patron)
  const max = TABLE_MAX[a.game];
  if ((max && a.stake > max) || a.stake > pl.money) return bet(pl, a.stake, a.game);
  const r = ONE_SHOT[a.game](pl, a);
  if (r.refused !== undefined) return r;
  const no = bet(pl, a.stake, a.game);
  if (no) return no;
  return { ...r, gain: pay(pl, a.stake, r.mult) };
}

/* bonneteau : le joueur voit le départ et les échanges, la place de la dame reste ici jusqu'au choix */
function bnDeal(pl, a) {
  const c = cas(pl),
    no = bet(pl, a.stake, 'bonneteau');
  if (no) return no;
  const R = bonneteauRound(c.played++ === 0, rnd);
  c.bn = { ...R, stake: a.stake };
  return { start: R.start, swaps: R.swaps };
}
function bnPick(pl, { i }) {
  const c = cas(pl),
    R = c.bn;
  if (!R) return { refused: '' };
  c.bn = null;
  const won = R.queen === i;
  return {
    won,
    queen: R.queen,
    seen: R.seen,
    cheat: R.cheat,
    gain: pay(pl, R.stake, won ? BONNETEAU.pay : 0),
  };
}

/* vingt-et-un : le sabot et les mains restent ici ; la carte cachée du croupier n'est montrée qu'à la fin */
function bjView(c, gain) {
  const b = c.bj,
    turn = b.phase === 'turn';
  return { me: b.me, dl: turn ? [b.dl[0], 0] : b.dl, phase: b.phase, stake: b.stake, gain };
}
function bjFinish(pl, c) {
  const b = c.bj;
  if (handValue(b.me) <= 21 && !isBlackjack(b.me)) dealerPlay(b.dl, () => c.shoe.pop());
  b.phase = 'done';
  return bjView(c, pay(pl, b.stake, blackjackGain(b.me, b.dl)));
}
function bjDeal(pl, a) {
  const c = cas(pl);
  if (c.bj?.phase === 'turn') return { refused: 'Finis ta main : Tirer ou Rester.' };
  const no = bet(pl, a.stake);
  if (no) return no;
  if (!c.shoe || c.shoe.length < 60) c.shoe = newShoe(rnd);
  const draw = () => c.shoe.pop();
  c.bj = { me: [draw(), draw()], dl: [draw(), draw()], phase: 'turn', stake: a.stake };
  if (isBlackjack(c.bj.me) || isBlackjack(c.bj.dl)) return bjFinish(pl, c);
  return bjView(c);
}
function bjMove(pl, { move }) {
  const c = cas(pl),
    b = c.bj;
  if (b?.phase !== 'turn') return { refused: '' };
  if (move === 'hit') {
    b.me.push(c.shoe.pop());
    return handValue(b.me) >= 21 ? bjFinish(pl, c) : bjView(c);
  }
  if (move === 'double') {
    if (b.me.length !== 2) return { refused: '' };
    if (pl.money < b.stake) return { refused: 'Pas assez pour doubler.' };
    pl.money -= b.stake;
    b.stake *= 2;
    b.me.push(c.shoe.pop());
  }
  return bjFinish(pl, c);
}

/*
 * le coq : le point de chute reste ici, sinon un écran modifié encaisserait juste avant. Encaisser se juge
 * au temps écoulé : on peut réclamer le multiplicateur atteint (à la marge réseau près), jamais un coq déjà
 * tombé. L'écran demande régulièrement si le coq est tombé ; il ne l'apprend qu'une fois la marge passée.
 */
function coqStart(pl, a) {
  const no = bet(pl, a.stake);
  if (no) return no;
  cas(pl).coq = { t0: now(), crash: crashPoint(rnd()), stake: a.stake };
  return {};
}
const coqFallen = (q) => coqMult(Math.max(0, now() - q.t0 - LAG)) >= q.crash;
function coqPeek(pl) {
  const c = cas(pl),
    q = c.coq;
  if (!q) return { refused: '' };
  if (!coqFallen(q)) return {};
  c.coq = null;
  return { lost: true, crash: q.crash, gain: 0 };
}
function coqCash(pl, { m }) {
  const c = cas(pl),
    q = c.coq;
  if (!q) return { refused: '' };
  c.coq = null;
  if (m >= q.crash || coqFallen(q) || m > coqMult(now() - q.t0 + LAG))
    return { lost: true, crash: q.crash, gain: 0 };
  return { crash: q.crash, m, gain: pay(pl, q.stake, m) };
}

/* le carreau : jeu d'adresse, l'écran envoie l'instant où il a arrêté la jauge ; le terrain est bosselé ici */
function aimStart(pl, a) {
  const no = bet(pl, a.stake, 'aim');
  if (no) return no;
  cas(pl).aim = { t0: now(), stake: a.stake };
  return {};
}
function aimShoot(pl, { t }) {
  const c = cas(pl),
    q = c.aim;
  if (!q) return { refused: '' };
  c.aim = null;
  const tt = Math.min(t, now() - q.t0 + LAG),
    pos = Math.max(0, Math.min(1, gaugePos(tt) + (rnd() - 0.5) * 0.016)),
    d = Math.abs(pos - 0.5),
    mult = carreauGain(d);
  return { pos, mult, gain: pay(pl, q.stake, mult) };
}

/* Questions pour un Champignon : la bonne réponse n'est donnée qu'après le choix */
function quizStart(pl, a) {
  const c = cas(pl),
    no = bet(pl, a.stake, 'quiz');
  if (no) return no;
  const pool = QUIZ.filter((q) => !c.recent.includes(q)),
    item = pick(pool.length ? pool : QUIZ);
  c.recent.push(item);
  if (c.recent.length > 15) c.recent.shift();
  const cur = quizShuffle(item, rnd);
  c.qz = { cur, t0: now(), stake: a.stake };
  return { q: cur.q, a: cur.a };
}
function quizAnswer(pl, { i }) {
  const c = cas(pl),
    q = c.qz;
  if (!q) return { refused: '' };
  c.qz = null;
  const good = i === q.cur.ok && now() - q.t0 <= QUIZ_TIME + LAG;
  return { ok: q.cur.ok, gain: pay(pl, q.stake, good ? QUIZ_PAY : 0) };
}
/** Partir sans répondre rend la moitié de la mise : sinon on ne répondrait qu'aux questions faciles. */
function quizQuit(pl) {
  const c = cas(pl),
    q = c.qz;
  if (!q) return { refused: '' };
  c.qz = null;
  const back = Math.floor(q.stake / 2);
  pl.money += back;
  return { back };
}

const stake = (v) => Number.isInteger(v) && v >= 1 && v <= 1e9;
const intIn = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
// chaque opération : où elle se joue, son contrôle d'argument et sa fonction
const OPS = {
  race: ['casino', () => true, (pl) => ({ race: cas(pl).race })],
  play: ['casino', (a) => Object.hasOwn(okBet, a.game) && stake(a.stake) && okBet[a.game](a), oneShot],
  bnDeal: ['bonneteau', (a) => stake(a.stake), bnDeal],
  bnPick: ['bonneteau', (a) => intIn(a.i, 3), bnPick],
  bjDeal: ['casino', (a) => stake(a.stake), bjDeal],
  bjMove: ['casino', (a) => ['hit', 'stand', 'double'].includes(a.move), bjMove],
  coqStart: ['casino', (a) => stake(a.stake), coqStart],
  coqPeek: ['casino', () => true, coqPeek],
  coqCash: ['casino', (a) => typeof a.m === 'number' && a.m >= 1 && a.m < 1e6, coqCash],
  aimStart: ['casino', (a) => stake(a.stake), aimStart],
  aimShoot: ['casino', (a) => typeof a.t === 'number' && a.t >= 0 && a.t < 600, aimShoot],
  quizStart: ['casino', (a) => stake(a.stake), quizStart],
  quizAnswer: ['casino', (a) => a.i === -1 || intIn(a.i, 4), quizAnswer],
  quizQuit: ['casino', () => true, quizQuit],
  // code secret tapé au casino (aucun indice en jeu) : ouvre la table du patron
  unlock: [
    'casino',
    (a) => typeof a.code === 'string',
    (pl, a) => {
      if (a.code !== CODE) return { refused: '' };
      pl.patron = true;
      return {};
    },
  ],
};

addActions({
  casino: {
    ok: (a) => !!a && typeof a === 'object' && Object.hasOwn(OPS, a.op) && OPS[a.op][1](a),
    run(pl, a) {
      const [where, , f] = OPS[a.op],
        sh = nearDoor(pl);
      if (sh?.kind !== where) return { refused: 'Approche-toi de la table.' };
      if (where === 'bonneteau' && a.op === 'bnDeal' && !bonneteurAt(sh))
        return { refused: '🃏 Le bonneteur a plié bagage. Reviens plus tard.' };
      return f(pl, a);
    },
  },
});

export { PATRON, QUIZ_TIME, patronLoad, patronSave };
