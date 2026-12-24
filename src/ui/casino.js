// Casino de l'avenue Foch (jeux de hasard et jeux d'adresse) et bonneteau de Pigalle : surcouche 2D.
// Le jeu est en pause pendant qu'on joue : S.shop reste posé, comme dans une boutique.
import { sfxBeep, sfxCoin } from '../audio/audio.js';
import { on } from '../core/events.js';
import { keyName, pad } from '../core/pad.js';
import { S, mouse, player } from '../core/state.js';
import { TAU, fmt, hyp, pick } from '../core/utils.js';
import { act } from '../game/act.js';
import { PATRON, QUIZ_TIME } from '../game/casino.js';
import { toast } from '../game/objectives.js';
import {
  BONNETEAU,
  QUIZ_PAY,
  ROULETTE,
  SLOTS,
  SYMBOLS,
  TABLE_MAX,
  WHEEL,
  coqMult,
  gaugePos,
  handValue,
  jackpot,
  rouletteColor,
  tierceOdds,
} from '../systems/casino.js';

const $ = (id) => document.getElementById(id);
const root = $('casino'),
  cv = $('ccanvas'),
  g = cv.getContext('2d'),
  side = $('cside'),
  stakeIn = $('cstake'),
  msg = $('cmsg'),
  W = cv.width,
  H = cv.height;
const C = { open: false, games: [], game: null, busy: false, wait: false, anim: null };

function el(tag, cls, text, on) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  if (on) e.onclick = on;
  return e;
}
const mx = (v) => (v >= 1000 ? fmt(v) : String(v).replace('.', ','));
const ease = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
function say(text, kind = '') {
  msg.textContent = text;
  msg.className = kind;
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const ints = (v, n, max) =>
  Array.isArray(v) && v.length === n && v.every((x) => Number.isInteger(x) && x >= 0 && x <= max);
/**
 * Coup joué par la simulation (game/casino.js), en ligne par le serveur : sa réponse, ou null s'il a refusé
 * (le refus est affiché) ou si l'écran a été fermé entre-temps.
 */
async function ask(a) {
  const r = await act('casino', a);
  if (!C.open) return null;
  if (!r || typeof r !== 'object') {
    say('Le croupier ne répond pas.', 'lose');
    return null;
  }
  if (typeof r.refused === 'string') {
    if (r.refused) say(r.refused, 'lose');
    return null;
  }
  return r;
}
/** Affiche l'issue d'un coup (l'argent a déjà été payé par la simulation) : mult = gain total pour 1 € misé. */
function pay(stake, mult, lose) {
  const gain = Math.floor(stake * mult);
  if (gain > stake) {
    sfxCoin();
    say(`Gagné ! +${fmt(gain)} € (x${mx(mult)})`, 'win');
  } else if (gain === stake) say(`Remboursé : +${fmt(gain)} €`, 'win');
  else if (gain > 0) say(`Tu sauves les meubles : +${fmt(gain)} €`, 'win');
  else say(lose || `Perdu : -${fmt(stake)} €`, 'lose');
  render();
}
const animate = (dur, end) => {
  C.busy = true;
  C.anim = { t0: performance.now(), dur, end };
};

/* ---------- roulette ---------- */
const COLORS = { vert: '#1f8a4c', rouge: '#c8102e', noir: '#151515' };
const R = { bet: 'rouge', pick: 17, n: null, history: [], wa: 0, ba: 0, br: 118, tick: -1 };
const SECTOR = TAU / 37;
const roulette = {
  tab: '🎡 Roulette',
  side() {
    side.append(el('h3', '', 'Ton pari'));
    const grid = el('div', 'chips');
    for (const [k, b] of Object.entries(ROULETTE))
      grid.append(
        el('button', 'chip' + (R.bet === k ? ' on' : ''), `${b.l} x${b.pay}`, () => {
          R.bet = k;
          render();
        }),
      );
    side.append(grid);
    if (R.bet === 'plein') {
      const lab = el('label', 'row', 'Numéro (0-36) ');
      const inp = el('input');
      Object.assign(inp, { type: 'number', min: 0, max: 36, value: R.pick });
      inp.oninput = () => (R.pick = Math.max(0, Math.min(36, Math.floor(+inp.value) || 0)));
      lab.append(inp);
      side.append(lab);
    }
    side.append(
      el('p', 'fine', 'Roulette française, un seul zéro : le zéro fait perdre les chances simples.'),
    );
  },
  async play(stake) {
    const r = await ask({ op: 'play', game: 'roulette', stake, bet: R.bet, pick: R.pick });
    if (!r || !Number.isInteger(r.n) || r.n < 0 || r.n > 36) return;
    const n = r.n,
      k = WHEEL.indexOf(n),
      wa0 = R.wa,
      ba0 = R.ba,
      we = wa0 + TAU * (3 + Math.random());
    let be = we + (k + 0.5) * SECTOR;
    be -= TAU * Math.ceil((be - (ba0 - TAU * 5)) / TAU); // la bille tourne à l'envers, au moins 5 tours
    R.n = null;
    R.spin = { wa0, ba0, we, be };
    animate(4200, () => {
      R.spin = null;
      R.wa = we;
      R.ba = be;
      R.n = n;
      R.history.unshift(n);
      R.history.length = Math.min(R.history.length, 12);
      pay(stake, num(r.mult), `${n} ${rouletteColor(n)}. Perdu : -${fmt(stake)} €`);
    });
  },
  draw(t) {
    if (R.spin) {
      const s = R.spin;
      R.wa = lerp(s.wa0, s.we, ease(t));
      R.ba = lerp(s.ba0, s.be, ease(Math.min(1, t * 1.05)));
      R.br = t < 0.65 ? 122 : lerp(122, 98, (t - 0.65) / 0.35) + Math.sin(t * 60) * 3 * (1 - t);
      const k = Math.floor((R.ba - R.wa) / SECTOR);
      if (k !== R.tick && t < 0.97) {
        R.tick = k;
        sfxBeep(1600 + Math.random() * 300, 0.012, 'square', 0.025);
      }
    } else R.br = 98;
    const cx = 150,
      cy = H / 2;
    g.fillStyle = '#0f3d22';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#5a3a1e';
    g.beginPath();
    g.arc(cx, cy, 140, 0, TAU);
    g.fill();
    WHEEL.forEach((n, k) => {
      const a0 = R.wa + k * SECTOR;
      g.fillStyle = COLORS[rouletteColor(n)];
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, 128, a0, a0 + SECTOR);
      g.fill();
      g.save();
      g.translate(cx, cy);
      g.rotate(a0 + SECTOR / 2);
      g.fillStyle = '#fff';
      g.font = 'bold 10px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.translate(114, 0);
      g.rotate(Math.PI / 2);
      g.fillText(n, 0, 0);
      g.restore();
    });
    g.fillStyle = '#7a5230';
    g.beginPath();
    g.arc(cx, cy, 90, 0, TAU);
    g.fill();
    g.fillStyle = '#c9a227';
    g.beginPath();
    g.arc(cx, cy, 30, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(cx + Math.cos(R.ba) * R.br, cy + Math.sin(R.ba) * R.br, 5.5, 0, TAU);
    g.fill();
    // à droite : dernier numéro et historique
    g.textAlign = 'center';
    g.fillStyle = '#e9e1c8';
    g.font = '400 22px Anton, Impact, sans-serif';
    g.fillText('DERNIER NUMÉRO', 420, 50);
    if (R.n !== null) {
      g.fillStyle = COLORS[rouletteColor(R.n)];
      g.beginPath();
      g.arc(420, 115, 42, 0, TAU);
      g.fill();
      g.fillStyle = '#fff';
      g.font = '400 44px Anton, Impact, sans-serif';
      g.fillText(R.n, 420, 131);
    }
    R.history.forEach((n, i) => {
      const x = 320 + (i % 6) * 40,
        y = 205 + Math.floor(i / 6) * 40;
      g.fillStyle = COLORS[rouletteColor(n)];
      g.beginPath();
      g.arc(x, y, 15, 0, TAU);
      g.fill();
      g.fillStyle = '#fff';
      g.font = 'bold 13px system-ui';
      g.fillText(n, x, y + 5);
    });
  },
};

/* ---------- machine à sous ---------- */
const SL = { level: 'normal', reels: [5, 5, 5, 5], spin: null, stopped: 4 };
const slots = {
  tab: '🎰 Machine à sous',
  side() {
    side.append(el('h3', '', 'Niveau de risque'));
    const grid = el('div', 'chips');
    for (const [k, l] of Object.entries(SLOTS))
      grid.append(
        el('button', 'chip' + (SL.level === k ? ' on' : ''), `${l.l} : jackpot x${mx(jackpot(k))}`, () => {
          if (C.busy) return;
          SL.level = k;
          render();
        }),
      );
    side.append(grid);
    const tb = el('table', 'pays');
    const head = el('tr');
    for (const h of ['', 'x2', 'x3', 'x4'])
      head.append(el('th', '', h ? h.replace('x', '') + ' alignés' : ''));
    tb.append(head);
    SLOTS[SL.level].pays.forEach((row, i) => {
      const tr = el('tr');
      tr.append(el('td', 'sym', SYMBOLS[i]));
      for (const v of row) tr.append(el('td', '', v ? 'x' + mx(v) : '-'));
      tb.append(tr);
    });
    side.append(tb, el('p', 'fine', 'Les symboles comptent à partir du rouleau de gauche.'));
  },
  async play(stake) {
    const level = SL.level,
      r = await ask({ op: 'play', game: 'slots', stake, level });
    if (!r || !ints(r.reels, 4, SYMBOLS.length - 1)) return;
    const res = r.reels;
    SL.spin = res;
    SL.stopped = 0;
    animate(1900, () => {
      SL.reels = res;
      SL.spin = null;
      const m = num(r.mult);
      if (m === jackpot(level)) {
        [523, 659, 784, 1047, 1319].forEach((f, i) =>
          setTimeout(() => sfxBeep(f, 0.18, 'square', 0.08), i * 120),
        );
        toast(`🎰 JACKPOT 7777 ! x${mx(m)}`);
      }
      pay(stake, m, 'Rien. La machine te remercie.');
    });
  },
  draw(t) {
    g.fillStyle = '#2a0a10';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c9a227';
    g.textAlign = 'center';
    g.font = '400 28px Anton, Impact, sans-serif';
    g.fillText('LE BANDIT MANCHOT', W / 2, 40);
    for (let i = 0; i < 4; i++) {
      const x = 40 + i * 122,
        stop = (700 + i * 300) / 1900;
      let s = SL.reels[i];
      if (SL.spin) {
        if (t >= stop) {
          s = SL.spin[i];
          if (SL.stopped <= i) {
            SL.stopped = i + 1;
            sfxBeep(220, 0.06, 'square', 0.08);
          }
        } else s = Math.floor(t * 40 + i * 7) % SYMBOLS.length;
      }
      g.fillStyle = '#f5efe0';
      g.fillRect(x, 70, 110, 140);
      g.strokeStyle = '#c9a227';
      g.lineWidth = 4;
      g.strokeRect(x, 70, 110, 140);
      g.font = '64px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      g.fillStyle = '#111';
      g.fillText(SYMBOLS[s], x + 55, 165);
    }
    g.strokeStyle = 'rgba(200,16,46,.6)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(30, 140);
    g.lineTo(W - 30, 140);
    g.stroke();
    g.fillStyle = '#ffd23f';
    g.font = '400 22px Anton, Impact, sans-serif';
    g.fillText(`7777 = x${mx(jackpot(SL.level))}`, W / 2, 255);
    g.fillStyle = '#9aa1b2';
    g.font = '13px system-ui';
    g.fillText(`Niveau ${SLOTS[SL.level].l}`, W / 2, 280);
  },
};

/* ---------- tiercé PMU ---------- */
const LANE = ['#c8102e', '#1d3f8f', '#f2f2f2', '#2b8a3e', '#e3a21a', '#7b2cbf', '#111', '#ff7aa2'];
const TR = { race: null, next: null, mode: 'gagnant', picks: [], order: null, finish: null };
/** Course venue de la simulation : huit chevaux, chacun avec son nom, sa cote et ses chances. */
const readRace = (v) =>
  Array.isArray(v) &&
  v.length === 8 &&
  v.every((h) => h && typeof h.name === 'string' && num(h.odds) >= 1 && num(h.p) > 0)
    ? v
    : null;
const tierce = {
  tab: '🐎 Tiercé PMU',
  side() {
    if (TR.order) {
      side.append(
        el(
          'p',
          '',
          'Arrivée : ' +
            TR.order
              .slice(0, 3)
              .map((i) => i + 1)
              .join(' - '),
        ),
        el('button', 'chip on', '🐎 Course suivante', () => {
          Object.assign(TR, { race: TR.next, next: null, picks: [], order: null, finish: null });
          render();
        }),
      );
      return;
    }
    if (!TR.race) {
      side.append(el('p', '', 'Les chevaux entrent en piste...'));
      return;
    }
    const modes = el('div', 'chips');
    for (const [k, l] of [
      ['gagnant', 'Simple gagnant'],
      ['tierce', "Tiercé dans l'ordre"],
    ])
      modes.append(
        el('button', 'chip' + (TR.mode === k ? ' on' : ''), l, () => {
          TR.mode = k;
          TR.picks = [];
          render();
        }),
      );
    side.append(modes);
    const need = TR.mode === 'gagnant' ? 1 : 3;
    const list = el('div', 'horses');
    TR.race.forEach((h, i) => {
      const rank = TR.picks.indexOf(i);
      const b = el('button', 'horse' + (rank >= 0 ? ' on' : ''), '', () => {
        if (rank >= 0) TR.picks.splice(rank, 1);
        else if (TR.picks.length < need) TR.picks.push(i);
        else TR.picks = need === 1 ? [i] : TR.picks;
        render();
      });
      b.append(
        el('span', 'num', rank >= 0 && need > 1 ? rank + 1 + 'e' : String(i + 1)),
        el('span', '', h.name),
      );
      b.append(el('span', 'odds', 'x' + mx(h.odds)));
      b.firstChild.style.background = LANE[i];
      list.append(b);
    });
    side.append(list);
    const c = this.odds();
    side.append(
      el(
        'p',
        'fine',
        c
          ? `Cote de ton pari : x${mx(c)}`
          : need === 1
            ? 'Choisis ton cheval.'
            : "Choisis 3 chevaux, dans l'ordre d'arrivée.",
      ),
    );
  },
  odds() {
    if (!TR.race) return 0;
    if (TR.mode === 'gagnant') return TR.picks.length === 1 ? TR.race[TR.picks[0]].odds : 0;
    return TR.picks.length === 3 ? tierceOdds(TR.race, TR.picks) : 0;
  },
  ready() {
    if (TR.order) return 'La course est finie : lance la suivante.';
    if (!TR.race) return 'Les chevaux entrent en piste...';
    return this.odds() ? '' : TR.mode === 'gagnant' ? 'Choisis un cheval.' : 'Choisis 3 chevaux.';
  },
  async play(stake) {
    const r = await ask({ op: 'play', game: 'tierce', stake, mode: TR.mode, picks: TR.picks });
    if (!r || !ints(r.order, 8, 7) || new Set(r.order).size !== 8) return;
    const order = r.order;
    TR.next = readRace(r.next);
    TR.finish = [];
    order.forEach((h, r) => (TR.finish[h] = 0.8 + r * 0.025 + Math.random() * 0.01));
    animate(6500, () => {
      TR.order = order;
      pay(
        stake,
        num(r.mult),
        `Arrivée ${order
          .slice(0, 3)
          .map((i) => i + 1)
          .join(' - ')}. Perdu : -${fmt(stake)} €`,
      );
    });
  },
  draw(t) {
    g.fillStyle = '#3f7d3a';
    g.fillRect(0, 0, W, H);
    const top = 20,
      lh = (H - 40) / 8,
      fin = W - 50;
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k % 2 ? '#4a8a44' : '#447f3e';
      g.fillRect(0, top + k * lh, W, lh);
    }
    for (let y = top; y < H - 20; y += 8) {
      g.fillStyle = (y / 8) % 2 ? '#fff' : '#111';
      g.fillRect(fin, y, 6, 8);
    }
    g.textBaseline = 'middle';
    (TR.race || []).forEach((h, i) => {
      let p = 0;
      if (TR.order) p = 1;
      else if (TR.finish && C.anim)
        p = Math.min(1, t / TR.finish[i] + Math.sin(t * 25 + i * 2) * 0.012 * (1 - t));
      const x = 30 + Math.max(0, p) * (fin - 50),
        y = top + i * lh + lh / 2;
      g.fillStyle = LANE[i];
      g.beginPath();
      g.arc(14, y, 9, 0, TAU);
      g.fill();
      g.fillStyle = i === 2 ? '#111' : '#fff';
      g.font = 'bold 11px system-ui';
      g.textAlign = 'center';
      g.fillText(i + 1, 14, y + 1);
      g.font = '24px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      g.save();
      g.translate(x, y);
      g.scale(-1, 1); // le cheval de l'emoji regarde à gauche
      g.fillText('🏇', 0, 2);
      g.restore();
      if (TR.order) {
        const r = TR.order.indexOf(i);
        g.fillStyle = r < 3 ? '#ffd23f' : '#e9e1c8';
        g.font = 'bold 13px system-ui';
        g.textAlign = 'right';
        g.fillText(`${r + 1}e  ${h.name}`, fin - 46, y + 1);
      }
    });
    g.textBaseline = 'alphabetic';
  },
};

/* ---------- bonneteau ---------- */
// at* : quelle carte (0 = dame, 1 = 7, 2 = 9) occupe chaque place, au départ, après le mélange, et au dévoilement
const BN = {
  phase: 'idle',
  round: null,
  at0: [1, 0, 2],
  atEnd: [1, 0, 2],
  atFinal: [1, 0, 2],
  choice: null,
  stake: 0,
  line: '',
  played: 0,
};
const CARD_X = [130, 280, 430];
const CARD_FACE = [
  ['D ♥', '#c8102e'],
  ['7 ♣', '#111'],
  ['9 ♠', '#111'],
];
const SHOW = 0.3; // part de l'animation où la dame est montrée face visible
const BN_LINES = [
  'Regarde bien, regarde bien...',
  'Elle est où la dame ?',
  'Facile, facile !',
  'Suis la rouge !',
];
const swapAt = (at, [a, b]) => ([at[a], at[b]] = [at[b], at[a]]);
const BN_PAD = ['x', 'a', 'b']; // boutons de la manette, rangés comme les cartes
const bonneteau = {
  tab: '🃏 Bonneteau',
  side() {
    side.append(
      el('h3', '', 'Suis la dame'),
      el(
        'p',
        '',
        `Mise : il te montre la dame de cœur, mélange, et tu montres où elle est. x${BONNETEAU.pay} si tu la trouves.`,
      ),
      el(
        'p',
        'fine',
        `Trois cartes sur un carton, à Pigalle. Le bonneteur a des doigts de fée. Et des copains qui guettent. Mise maximale : ${TABLE_MAX.bonneteau} €.`,
      ),
    );
  },
  ready: () => (BN.phase === 'choose' ? 'Montre une carte (clic ou 1, 2, 3).' : ''),
  // pendant le mélange, les boutons ne font rien : on les presse souvent un peu trop tôt
  pad: () =>
    ['shuffle', 'choose'].includes(BN.phase) && {
      since: BN.phase === 'choose' ? 0 : Infinity,
      keys: { x: 'Digit1', a: 'Digit2', b: 'Digit3' },
    },
  key(e) {
    if (!/^Digit[1-3]$/.test(e.code)) return false;
    bonneteau.choose(+e.code.slice(5) - 1);
    return true;
  },
  click(x) {
    const i = CARD_X.findIndex((cx) => Math.abs(cx - x) < 50);
    if (i >= 0) bonneteau.choose(i);
  },
  abort() {
    if (BN.phase !== 'choose') return;
    BN.phase = 'idle';
    C.busy = false;
    toast('🃏 Le bonneteur garde ta mise. Fallait choisir.');
  },
  async play(stake) {
    const R = await ask({ op: 'bnDeal', stake });
    if (!R || !Number.isInteger(R.start) || R.start < 0 || R.start > 2) return;
    if (!Array.isArray(R.swaps) || !R.swaps.length || !R.swaps.every((w) => ints(w, 2, 2))) return;
    BN.round = R;
    BN.stake = stake;
    BN.phase = 'shuffle';
    BN.choice = null;
    BN.line = 'La voilà, la dame de cœur. ' + pick(BN_LINES);
    BN.at0 = [1, 2].toSpliced(R.start, 0, 0);
    BN.atEnd = [...BN.at0];
    for (const s of R.swaps) swapAt(BN.atEnd, s);
    BN.atFinal = [...BN.atEnd];
    animate(3400, () => {
      BN.phase = 'choose';
      C.busy = true; // la mise est sur le carton tant qu'on n'a pas choisi
      BN.line = pick(BN_LINES);
      say(
        pad.on
          ? `Où est la dame ? ${BN_PAD.map((b) => keyName('', b)).join(', ')} : gauche, milieu, droite.`
          : 'Où est la dame ? Clique sur une carte (1, 2, 3).',
      );
    });
  },
  async choose(i) {
    if (BN.phase !== 'choose') return;
    BN.phase = 'wait';
    const R = await ask({ op: 'bnPick', i });
    if (!R || !Number.isInteger(R.queen) || R.queen < 0 || R.queen > 2) {
      BN.phase = 'idle';
      C.busy = false;
      return;
    }
    const won = R.won === true;
    if (R.cheat === true && Number.isInteger(R.seen)) swapAt(BN.atFinal, [R.seen, R.queen]);
    BN.choice = i;
    BN.phase = 'reveal';
    C.busy = false;
    BN.line = won
      ? 'Ah... bien joué, toi. On rejoue ?'
      : R.cheat === true && i === R.seen
        ? "Tu l'avais bien suivie... mais le bonneteur a un tour de main."
        : pick(['Pas de chance, chef !', 'Elle était juste là !', 'Trop rapide pour toi ?']);
    pay(BN.stake, won ? BONNETEAU.pay : 0, `Raté, la dame était en ${R.queen + 1}. -${fmt(BN.stake)} €`);
  },
  draw(t) {
    g.fillStyle = '#3a2a1a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#b08850';
    g.fillRect(40, 60, W - 80, 200);
    g.fillStyle = '#9a7442';
    g.fillRect(40, 250, W - 80, 10);
    const shuffling = BN.phase === 'shuffle' && C.anim,
      at = [...(BN.phase === 'reveal' ? BN.atFinal : shuffling ? BN.at0 : BN.atEnd)],
      x = [],
      lift = [0, 0, 0];
    let face = BN.phase === 'reveal' || (shuffling && t < SHOW);
    for (let s = 0; s < 3; s++) x[at[s]] = CARD_X[s];
    if (shuffling && t >= SHOW) {
      // les échanges sont les vrais : en suivant la dame des yeux, on sait où elle est (sauf tour de main)
      const sw = BN.round.swaps,
        u = (t - SHOW) / (1 - SHOW),
        k = Math.min(sw.length - 1, Math.floor(u * sw.length)),
        f = ease(u * sw.length - k);
      for (let s = 0; s < k; s++) swapAt(at, sw[s]);
      for (let s = 0; s < 3; s++) x[at[s]] = CARD_X[s];
      const [a, b] = sw[k];
      x[at[a]] = lerp(CARD_X[a], CARD_X[b], f);
      x[at[b]] = lerp(CARD_X[b], CARD_X[a], f);
      lift[at[a]] = -Math.sin(Math.PI * f) * 18;
      lift[at[b]] = Math.sin(Math.PI * f) * 10;
      face = false;
    }
    g.textAlign = 'center';
    for (let c = 0; c < 3; c++) {
      const y = 95 + lift[c],
        slot = at.indexOf(c),
        picked = BN.phase === 'reveal' && BN.choice === slot;
      g.fillStyle = face ? '#fdfaf2' : '#1d3f8f';
      g.fillRect(x[c] - 42, y, 84, 120);
      g.strokeStyle = picked ? '#ffd23f' : '#111';
      g.lineWidth = picked ? 5 : 2;
      g.strokeRect(x[c] - 42, y, 84, 120);
      if (face) {
        g.fillStyle = CARD_FACE[c][1];
        g.font = '400 40px Anton, Impact, sans-serif';
        g.fillText(CARD_FACE[c][0], x[c], y + 72);
      }
    }
    // numéros des places, fixes sous le carton (ce sont eux que l'on montre)
    g.fillStyle = '#e9e1c8';
    g.font = 'bold 16px system-ui';
    for (let s = 0; s < 3; s++) g.fillText(keyName(String(s + 1), BN_PAD[s]), CARD_X[s], 240);
    if (BN.line) {
      g.fillStyle = '#fff';
      g.font = 'italic 16px system-ui';
      g.fillText('« ' + BN.line + ' »', W / 2, 40);
    }
  },
};

/* ---------- vingt-et-un ---------- */
const BJ = { shoe: null, me: [], dl: [], phase: 'idle', stake: 0 };
const RANK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
const SUITS = ['♠', '♥', '♦', '♣'];
function drawCard(x, y, r, i, hidden) {
  g.fillStyle = hidden ? '#1d3f8f' : '#fdfaf2';
  g.fillRect(x, y, 52, 76);
  g.strokeStyle = '#111';
  g.lineWidth = 1.5;
  g.strokeRect(x, y, 52, 76);
  if (hidden) return;
  const s = SUITS[(r + i) % 4];
  g.fillStyle = s === '♥' || s === '♦' ? '#c8102e' : '#111';
  g.textAlign = 'center';
  g.font = '400 24px Anton, Impact, sans-serif';
  g.fillText(RANK[r], x + 26, y + 36);
  g.font = '22px system-ui';
  g.fillText(s, x + 26, y + 64);
}
/** Mains reçues de la simulation (la carte cachée du croupier vaut 0 tant que la main n'est pas finie). */
function bjShow(r) {
  const hand = (v) =>
    Array.isArray(v) && v.length <= 12 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 13);
  if (!r || !hand(r.me) || !hand(r.dl) || (r.phase !== 'turn' && r.phase !== 'done')) {
    BJ.phase = 'idle';
    C.busy = false;
    return render();
  }
  Object.assign(BJ, { me: r.me, dl: r.dl, phase: r.phase, stake: num(r.stake) });
  if (BJ.phase === 'turn') {
    C.busy = true;
    say(`Tirer (${keyName('T', 'x')}), Rester (${keyName('R', 'y')}) ou Doubler${pad.on ? '' : ' (D)'} ?`);
    return render();
  }
  C.busy = false;
  const v = handValue(BJ.me),
    d = handValue(BJ.dl);
  pay(
    BJ.stake,
    num(r.gain) / BJ.stake,
    v > 21 ? `Tu sautes avec ${v}. -${fmt(BJ.stake)} €` : `Le croupier fait ${d}. -${fmt(BJ.stake)} €`,
  );
}
const bjMove = async (move) => {
  if (BJ.phase !== 'turn' || C.wait) return;
  C.wait = true;
  const r = await ask({ op: 'bjMove', move });
  C.wait = false;
  if (r) bjShow(r);
  else if (C.open) render();
};
const vingtEtUn = {
  tab: '🂡 Vingt-et-un',
  side() {
    side.append(el('h3', '', 'Vingt-et-un'));
    if (BJ.phase === 'turn') {
      const row = el('div', 'chips');
      row.append(
        el('button', 'chip', `Tirer (${keyName('T', 'x')})`, vingtEtUn.hit),
        el('button', 'chip', `Rester (${keyName('R', 'y')})`, vingtEtUn.stand),
      );
      if (BJ.me.length === 2)
        row.append(el('button', 'chip', pad.on ? 'Doubler' : 'Doubler (D)', vingtEtUn.double));
      side.append(row);
    }
    side.append(
      el('p', '', 'Approche-toi de 21 sans dépasser. Blackjack payé 3 contre 2, victoire x2.'),
      el('p', 'fine', "Le croupier tire jusqu'à 17. Ici, bien jouer compte vraiment."),
    );
  },
  ready: () => (BJ.phase === 'turn' ? 'Finis ta main : Tirer ou Rester.' : ''),
  pad: () => BJ.phase === 'turn' && { since: 0, keys: { x: 'KeyT', y: 'KeyR' } },
  async play(stake) {
    const r = await ask({ op: 'bjDeal', stake });
    if (r) bjShow(r);
  },
  hit: () => bjMove('hit'),
  stand: () => bjMove('stand'),
  double() {
    if (BJ.me.length === 2) bjMove('double');
  },
  key(e) {
    const f = { KeyT: vingtEtUn.hit, KeyR: vingtEtUn.stand, KeyD: vingtEtUn.double }[e.code];
    if (!f || BJ.phase !== 'turn') return false;
    f();
    return true;
  },
  abort() {
    vingtEtUn.stand();
  },
  draw() {
    g.fillStyle = '#0f4d2c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#e9e1c8';
    g.font = '400 16px Anton, Impact, sans-serif';
    g.textAlign = 'left';
    const hide = BJ.phase === 'turn';
    g.fillText('CROUPIER' + (BJ.dl.length && !hide ? ' : ' + handValue(BJ.dl) : ''), 20, 30);
    g.fillText('TOI' + (BJ.me.length ? ' : ' + handValue(BJ.me) : ''), 20, 175);
    BJ.dl.forEach((r, i) => drawCard(20 + i * 60, 42, r, i, hide && i === 1));
    BJ.me.forEach((r, i) => drawCard(20 + i * 60, 187, r, i + 2));
    if (!BJ.me.length) {
      g.textAlign = 'center';
      g.fillText(`Mise et ${keyName('Espace', 'a')} pour distribuer`, W / 2, H / 2);
    }
  },
};

/* ---------- le coq qui s'envole ---------- */
// le point de chute n'est connu qu'à la fin : le serveur le garde pour lui pendant le vol
const CQ = { phase: 'idle', t0: 0, crash: Infinity, stake: 0, m: 1, hist: [], peekT: 0, peeking: false };
function coqEnd(r) {
  if (CQ.phase === 'done' || CQ.phase === 'idle') return;
  CQ.phase = 'done';
  C.busy = false;
  CQ.crash = num(r?.crash) >= 1 ? r.crash : CQ.m;
  CQ.hist.unshift(CQ.crash);
  CQ.hist.length = Math.min(CQ.hist.length, 8);
  if (!r || r.lost) {
    CQ.m = CQ.crash;
    pay(CQ.stake, 0, `Le coq est tombé à x${mx(CQ.crash.toFixed(2))}. -${fmt(CQ.stake)} €`);
  } else pay(CQ.stake, num(r.gain) / CQ.stake);
}
const coq = {
  tab: "🐓 Le coq s'envole",
  side() {
    side.append(
      el('h3', '', "Le coq s'envole"),
      el(
        'p',
        '',
        `Le coq décolle, le gain monte. Encaisse (${keyName('Espace ou clic', 'a')}) avant qu'il ne retombe !`,
      ),
    );
    if (CQ.phase === 'fly') side.append(el('button', 'chip on', 'Encaisser', coq.cashOut));
    side.append(el('p', 'fine', 'Un coq gaulois ne vole jamais très longtemps. Mais parfois si.'));
  },
  async play(stake) {
    if (!(await ask({ op: 'coqStart', stake }))) return;
    Object.assign(CQ, { phase: 'fly', t0: performance.now(), crash: Infinity, stake, m: 1, peekT: 0 });
    C.busy = true;
    say(`Il décolle ! ${keyName('Espace', 'a')} pour encaisser.`);
    render();
  },
  async cashOut() {
    if (CQ.phase !== 'fly') return;
    CQ.phase = 'cash';
    const r = await ask({ op: 'coqCash', m: CQ.m });
    coqEnd(r);
  },
  async peek(t) {
    CQ.peeking = true;
    CQ.peekT = t;
    const r = await ask({ op: 'coqPeek' });
    CQ.peeking = false;
    if (r?.lost && CQ.phase === 'fly') coqEnd(r);
  },
  pad: () => CQ.phase === 'fly' && { since: CQ.t0, keys: { a: 'Space' } },
  key(e) {
    if (e.code !== 'Space' || CQ.phase !== 'fly') return false;
    if (!e.repeat) coq.cashOut();
    return true;
  },
  click: () => coq.cashOut(),
  abort: () => coq.cashOut(),
  draw() {
    if (CQ.phase === 'fly') {
      const t = performance.now();
      CQ.m = coqMult((t - CQ.t0) / 1000);
      if (!CQ.peeking && t - CQ.peekT > 250) coq.peek(t);
    }
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b2a4a');
    sky.addColorStop(1, '#3d6ea8');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#2f6b2f';
    g.fillRect(0, H - 30, W, 30);
    // trajectoire : le coq monte d'autant plus que le multiplicateur grimpe (échelle log)
    const k = Math.min(1, Math.log(CQ.m) / Math.log(20)),
      x = 40 + k * (W - 140),
      y = H - 50 - k * (H - 110);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(40, H - 50);
    g.quadraticCurveTo(40 + (x - 40) * 0.6, H - 50, x, y);
    g.stroke();
    const crashed = CQ.phase === 'done' && CQ.m >= CQ.crash;
    g.font = '40px system-ui';
    g.textAlign = 'center';
    g.fillText(crashed ? '💥' : '🐓', x, y + 14);
    g.font = '400 46px Anton, Impact, sans-serif';
    g.fillStyle = crashed ? '#ff6b6b' : '#fff';
    g.fillText('x' + mx(CQ.m.toFixed(2)), W - 110, 70);
    CQ.hist.forEach((c, i) => {
      g.fillStyle = c >= 2 ? '#2ee86b' : '#ff8a80';
      g.font = 'bold 13px system-ui';
      g.fillText('x' + mx(c.toFixed(2)), 40 + i * 62, 24);
    });
  },
};

/* ---------- le carreau ---------- */
const PT = { phase: 'idle', t0: 0, pos: 0.5, d: 0, stake: 0 };
const COCH = 400;
const landX = (pos) => Math.min(W - 15, 100 + pos * 600);
const carreau = {
  tab: '🎯 Le carreau',
  side() {
    side.append(
      el('h3', '', 'Le carreau'),
      el(
        'p',
        '',
        `Arrête la jauge (${keyName('Espace ou clic', 'a')}) pile au milieu : ta boule tombe près du cochonnet.`,
      ),
    );
    const tb = el('table', 'pays');
    for (const [l, v] of [
      ['Carreau (pile dessus)', 'x4'],
      ['Bien pointé', 'x1,8'],
      ['Pas loin', 'x0,8'],
      ['Au fond', '-'],
    ]) {
      const tr = el('tr');
      tr.append(el('td', '', l), el('td', '', v));
      tb.append(tr);
    }
    side.append(
      tb,
      el(
        'p',
        'fine',
        `La jauge accélère : ne réfléchis pas trop. Le terrain est un peu bosselé. Mise maximale : ${TABLE_MAX.aim} €.`,
      ),
    );
  },
  async play(stake) {
    if (!(await ask({ op: 'aimStart', stake }))) return;
    Object.assign(PT, { phase: 'aim', t0: performance.now(), stake });
    C.busy = true;
    say(`Vise... ${keyName('Espace', 'a')} pour tirer !`);
  },
  async shoot() {
    if (PT.phase !== 'aim') return;
    PT.phase = 'wait';
    const r = await ask({ op: 'aimShoot', t: (performance.now() - PT.t0) / 1000 });
    if (!r) {
      PT.phase = 'idle';
      C.busy = false;
      return;
    }
    PT.pos = Math.max(0, Math.min(1, num(r.pos)));
    PT.d = Math.abs(PT.pos - 0.5);
    PT.phase = 'roll';
    sfxBeep(300, 0.05, 'triangle', 0.08);
    animate(900, () => {
      PT.phase = 'done';
      const m = num(r.mult);
      sfxBeep(m ? 900 : 160, 0.08, 'square', 0.05);
      pay(PT.stake, m, `Au fond du terrain. -${fmt(PT.stake)} €`);
      if (m === 4) say(`CARREAU ! Le boulodrome t'applaudit. +${fmt(PT.stake * 4)} €`, 'win');
    });
  },
  pad: () => PT.phase === 'aim' && { since: PT.t0, keys: { a: 'Space' } },
  key(e) {
    if (e.code !== 'Space' || PT.phase !== 'aim') return false;
    if (!e.repeat) carreau.shoot();
    return true;
  },
  click: () => carreau.shoot(),
  abort: () => carreau.shoot(),
  draw(t) {
    g.fillStyle = '#c9a66b';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#b08850';
    for (let i = 0; i < 40; i++) g.fillRect((i * 97) % W, (i * 53) % 230, 3, 3);
    g.fillStyle = '#7a5230';
    g.fillRect(0, 230, W, 6);
    // cochonnet
    g.fillStyle = '#e8b830';
    g.beginPath();
    g.arc(COCH, 140, 6, 0, TAU);
    g.fill();
    // la boule roule jusqu'à son point de chute
    if (PT.phase === 'roll' || PT.phase === 'done') {
      const f = PT.phase === 'roll' ? ease(t) : 1,
        bx = lerp(30, landX(PT.pos), f),
        by = 140 - Math.sin(Math.min(1, f * 1.6) * Math.PI) * 60 * (f < 0.62 ? 1 : 0);
      g.fillStyle = '#9aa0a6';
      g.beginPath();
      g.arc(bx, by, 12, 0, TAU);
      g.fill();
      g.strokeStyle = '#5f646b';
      g.stroke();
    }
    // jauge
    const gx = 40,
      gw = W - 80,
      gy = 250;
    g.fillStyle = '#2b2b2b';
    g.fillRect(gx, gy, gw, 26);
    g.fillStyle = '#e6a23c';
    g.fillRect(gx + gw * 0.4, gy, gw * 0.2, 26);
    g.fillStyle = '#7fe08a';
    g.fillRect(gx + gw * 0.45, gy, gw * 0.1, 26);
    g.fillStyle = '#2ee86b';
    g.fillRect(gx + gw * 0.485, gy, gw * 0.03, 26);
    const p = PT.phase === 'aim' ? gaugePos((performance.now() - PT.t0) / 1000) : PT.pos;
    g.fillStyle = '#fff';
    g.fillRect(gx + gw * p - 2, gy - 4, 4, 34);
  },
};

/* ---------- Questions pour un Champignon ---------- */
const QZ = { phase: 'idle', cur: null, choice: -1, t0: 0, stake: 0, recent: [] };
const BOX = [
  [20, 150],
  [290, 150],
  [20, 220],
  [290, 220],
];
async function quizAnswer(i) {
  if (QZ.phase !== 'ask') return;
  QZ.phase = 'wait';
  QZ.choice = i;
  const r = await ask({ op: 'quizAnswer', i });
  QZ.phase = 'done';
  C.busy = false;
  if (!r || !Number.isInteger(r.ok) || r.ok < 0 || r.ok > 3) return;
  QZ.cur.ok = r.ok;
  const good = QZ.cur.a[r.ok];
  pay(
    QZ.stake,
    num(r.gain) / QZ.stake,
    `${i < 0 ? 'Trop tard' : 'Raté'} ! C'était « ${good} ». -${fmt(QZ.stake)} €`,
  );
}
function wrap(text, x, y, maxW, lh) {
  let line = '';
  for (const w of text.split(' ')) {
    if (g.measureText(line + w).width > maxW && line) {
      g.fillText(line, x, y);
      y += lh;
      line = '';
    }
    line += w + ' ';
  }
  g.fillText(line, x, y);
}
const QZ_PAD = ['x', 'y', 'a', 'b']; // boutons de la manette, dans l'ordre des réponses
const quiz = {
  tab: '🍄 Questions pour un Champignon',
  side() {
    side.append(
      el('h3', '', 'Questions pour un Champignon'),
      el(
        'p',
        '',
        `Une question de culture française, quatre réponses, ${QUIZ_TIME} secondes. Bonne réponse : x${mx(QUIZ_PAY)}.`,
      ),
      el(
        'p',
        'fine',
        `Réponds avec ${pad.on ? QZ_PAD.map((b) => keyName('', b)).join(', ') : '1, 2, 3, 4 ou un clic'}. Pas de téléphone. Mise maximale : ${TABLE_MAX.quiz} €.`,
      ),
    );
  },
  async play(stake) {
    const r = await ask({ op: 'quizStart', stake });
    const text = (v) => typeof v === 'string';
    if (!r || !text(r.q) || !Array.isArray(r.a) || r.a.length !== 4 || !r.a.every(text)) return;
    const cur = { q: r.q, a: r.a, ok: -1 };
    Object.assign(QZ, { phase: 'ask', cur, choice: -1, t0: performance.now(), stake });
    C.busy = true;
    say('Top, je suis...');
  },
  pad: () =>
    QZ.phase === 'ask' && {
      since: QZ.t0,
      keys: Object.fromEntries(QZ_PAD.map((b, i) => [b, `Digit${i + 1}`])),
    },
  key(e) {
    if (!/^Digit[1-4]$/.test(e.code) || QZ.phase !== 'ask') return false;
    quizAnswer(+e.code.slice(5) - 1);
    return true;
  },
  click(x, y) {
    const i = BOX.findIndex(([bx, by]) => x > bx && x < bx + 250 && y > by && y < by + 55);
    if (i >= 0) quizAnswer(i);
  },
  abort() {
    // partir avant de répondre ne rend que la moitié de la mise
    if (QZ.phase !== 'ask') return;
    QZ.phase = 'idle';
    C.busy = false;
    act('casino', { op: 'quizQuit' });
  },
  draw() {
    g.fillStyle = '#14213d';
    g.fillRect(0, 0, W, H);
    g.textAlign = 'left';
    if (!QZ.cur) {
      g.fillStyle = '#e9e1c8';
      g.font = '400 26px Anton, Impact, sans-serif';
      g.textAlign = 'center';
      g.fillText('🍄 QUESTIONS POUR UN CHAMPIGNON', W / 2, 140);
      return;
    }
    const left = QZ.phase === 'ask' ? QUIZ_TIME - (performance.now() - QZ.t0) / 1000 : 0;
    if (QZ.phase === 'ask' && left <= 0) quizAnswer(-1);
    g.fillStyle = '#fca311';
    g.fillRect(20, 16, (W - 40) * Math.max(0, left / QUIZ_TIME), 8);
    g.fillStyle = '#fff';
    g.font = 'bold 20px system-ui';
    wrap(QZ.cur.q, 20, 60, W - 40, 26);
    QZ.cur.a.forEach((a, i) => {
      const [bx, by] = BOX[i],
        done = QZ.phase === 'done';
      g.fillStyle = done && i === QZ.cur.ok ? '#1f9e4f' : done && i === QZ.choice ? '#b23a3a' : '#274c77';
      g.fillRect(bx, by, 250, 55);
      g.fillStyle = '#fff';
      g.font = 'bold 15px system-ui';
      wrap(`${keyName(i + 1, QZ_PAD[i])}. ${a}`, bx + 10, by + 24, 230, 18);
    });
  },
};

/* ---------- table secrète du patron (code PASTIS tapé au casino) ---------- */
// tirage truqué en faveur du joueur : on clique aussi vite qu'on veut, chaque clic est une partie
const PT2 = { last: [], net: 0, t: 0 };
const patron = {
  tab: '🤫 Machine du patron',
  side() {
    side.append(
      el('h3', '', 'La machine du patron'),
      el('p', '', "Derrière le rideau. Le patron l'a réglée pour ses amis. Clique, clique, clique."),
      el(
        'p',
        'fine',
        `Chaque clic joue ta mise : x${PATRON.pay} si ça tombe bien. Mise maximale : ${TABLE_MAX.patron} €, et le patron sait quand dire stop.`,
      ),
    );
  },
  async play(stake) {
    const r = await ask({ op: 'play', game: 'patron', stake });
    if (!r) return;
    const won = num(r.mult) > 0;
    PT2.net += won ? stake * (PATRON.pay - 1) : -stake;
    PT2.last.unshift(won);
    PT2.last.length = Math.min(PT2.last.length, 24);
    PT2.t = performance.now();
    pay(stake, won ? PATRON.pay : 0);
  },
  click() {
    // pas plus de 15 parties par seconde (le serveur compte aussi)
    if (performance.now() - PT2.t > 66) play();
  },
  draw() {
    g.fillStyle = '#2a0f14';
    g.fillRect(0, 0, W, H);
    const flash = Math.max(0, 1 - (performance.now() - PT2.t) / 250);
    g.fillStyle = PT2.last[0]
      ? `rgba(46,232,107,${0.35 + flash * 0.5})`
      : `rgba(255,80,80,${0.25 + flash * 0.4})`;
    g.beginPath();
    g.arc(W / 2, 130, 80 + flash * 8, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '400 40px Anton, Impact, sans-serif';
    g.fillText(PT2.last.length ? (PT2.last[0] ? 'GAGNÉ' : 'PERDU') : 'CLIQUE', W / 2, 145);
    PT2.last.forEach((w, i) => {
      g.fillStyle = w ? '#2ee86b' : '#ff6b6b';
      g.fillRect(28 + i * 21, 245, 16, 16);
    });
    g.fillStyle = PT2.net >= 0 ? '#7fe08a' : '#ff8a80';
    g.font = 'bold 18px system-ui';
    g.fillText(`Bilan de la séance : ${PT2.net >= 0 ? '+' : ''}${fmt(PT2.net)} €`, W / 2, 290);
  },
};

const GAMES = { roulette, slots, tierce, vingtEtUn, coq, carreau, quiz, patron, bonneteau };
const CODE = 'PASTIS';
let typed = '';

/* ---------- surcouche ---------- */
function render() {
  $('cname').textContent = S.shop ? S.shop.name : '';
  $('cmoney').textContent = fmt(player.money) + ' €';
  const tabs = $('ctabs');
  tabs.replaceChildren(
    ...C.games.map((k) =>
      el('button', 'tab' + (k === C.game ? ' on' : ''), GAMES[k].tab, () => {
        if (C.busy) return;
        C.game = k;
        say('');
        render();
      }),
    ),
  );
  tabs.classList.toggle('hidden', C.games.length < 2);
  side.replaceChildren();
  GAMES[C.game].side();
}
async function play() {
  const game = GAMES[C.game];
  if (C.busy || C.wait) return;
  const wait = game.ready?.();
  if (wait) return say(wait);
  const stake = Math.floor(+stakeIn.value);
  if (!(stake >= 1)) return say('Mise au moins 1 €.');
  if (stake > player.money) return say("T'as pas les moyens, mon grand.", 'lose');
  say('');
  // la mise part avec le coup : la simulation la prend et répond par l'issue
  C.wait = true;
  await game.play(stake);
  C.wait = false;
  if (C.open) $('cmoney').textContent = fmt(player.money) + ' €';
}
function setStake(v) {
  stakeIn.value = Math.max(1, Math.floor(Math.min(v, player.money)) || 1);
}
for (const [id, f] of [
  ['c10', (v) => v + 10],
  ['c100', (v) => v + 100],
  ['c1000', (v) => v + 1000],
  ['cx2', (v) => v * 2],
  ['chalf', (v) => v / 2],
  ['callin', () => player.money],
])
  $(id).onclick = () => setStake(f(Math.floor(+stakeIn.value) || 0));
$('cplay').onclick = play;
$('cclose').onclick = () => closeCasino();
cv.onclick = (e) => {
  const r = cv.getBoundingClientRect();
  GAMES[C.game].click?.(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H);
};

function frame(now) {
  if (!C.open) return;
  const a = C.anim,
    t = a ? Math.min(1, (now - a.t0) / a.dur) : 1;
  GAMES[C.game].draw(t);
  if (a && t >= 1) {
    C.anim = null;
    C.busy = false;
    a.end();
  }
  requestAnimationFrame(frame);
}

/** Ouvre le casino, ou la table du bonneteur s'il est là. */
function openCasino(sh) {
  if (sh.kind === 'bonneteau' && !S.peds.some((p) => p.bonneteur && hyp(p.x - sh.dx, p.y - sh.dy) < 60)) {
    toast('🃏 Le bonneteur a plié bagage. Reviens plus tard.');
    return;
  }
  S.shop = sh;
  mouse.down = false;
  C.games =
    sh.kind === 'bonneteau'
      ? ['bonneteau']
      : [
          'roulette',
          'slots',
          'tierce',
          'vingtEtUn',
          'coq',
          'carreau',
          'quiz',
          ...(player.patron ? ['patron'] : []),
        ];
  if (!C.games.includes(C.game)) C.game = C.games[0];
  if (sh.kind === 'casino' && !TR.race && !TR.order)
    ask({ op: 'race' }).then((r) => {
      TR.race = readRace(r?.race);
      if (C.open && C.game === 'tierce') render();
    });
  if (BN.phase !== 'choose') BN.phase = 'idle';
  setStake(Math.max(10, Math.floor(+stakeIn.value) || 10));
  say(
    sh.kind === 'bonneteau' ? '« Approche, approche ! Une chance sur trois, facile ! »' : 'Faites vos jeux.',
  );
  render();
  root.classList.remove('hidden');
  if (!C.open) {
    C.open = true;
    requestAnimationFrame(frame);
  }
}
function closeCasino() {
  // une partie en cours se termine tout de suite : on ne perd pas sa mise en sortant
  GAMES[C.game].abort?.();
  if (C.anim) {
    const a = C.anim;
    C.anim = null;
    C.busy = false;
    a.end();
  }
  C.open = false;
  S.shop = null;
  root.classList.add('hidden');
}
const casinoOpen = () => C.open;
/** Touches pendant qu'on joue (Échap est géré par input.js). */
function casinoKey(e) {
  // code secret tapé au clavier (aucun indice en jeu) : ouvre la table du patron. On lit la lettre (e.key) et
  // pas la touche (e.code), sinon le code ne marche qu'en QWERTY ; même si le champ de mise a le focus.
  if (/^[a-z]$/i.test(e.key || '')) {
    typed = (typed + e.key.toUpperCase()).slice(-CODE.length);
    if (typed === CODE && !C.games.includes('patron') && C.games.length > 1) {
      e.preventDefault?.();
      ask({ op: 'unlock', code: typed }).then((r) => {
        if (!r || C.games.includes('patron')) return;
        C.games.push('patron');
        C.game = 'patron';
        say("🤫 Le patron te fait un clin d'œil et tire le rideau du fond.", 'win');
        render();
      });
      return;
    }
  }
  if (e.target.tagName === 'INPUT' && e.code !== 'Enter') return;
  if (GAMES[C.game].key?.(e)) return e.preventDefault();
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) play();
  }
}

/**
 * Bouton de la manette pendant un coup qui attend une réponse (cartes, question, coq, jauge) : renvoie true s'il a
 * servi. Le reste du temps, la manette passe d'un bouton de l'écran à l'autre (ui/padMenu.js).
 */
function casinoPad(btn) {
  const game = GAMES[C.game],
    { since, keys } = game.pad?.() || {},
    code = keys?.[btn];
  if (!code) return false;
  // un temps mort au début : A, appuyé deux fois pour jouer, ne doit pas aussi encaisser ou répondre
  return performance.now() - since < 400 || game.key({ code });
}
// les textes du jeu en cours citent la touche ou le bouton
on('padChange', () => {
  if (C.open) render();
});

export { casinoKey, casinoOpen, casinoPad, closeCasino, openCasino };
