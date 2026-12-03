// Casino de l'avenue Foch (roulette, machine à sous, tiercé) et bonneteau de Barbès : surcouche 2D.
// Le jeu est en pause pendant qu'on joue : S.shop reste posé, comme dans une boutique.
import { sfxBeep, sfxCoin } from '../audio/audio.js';
import { S, mouse, player } from '../core/state.js';
import { TAU, fmt, hyp, pick } from '../core/utils.js';
import { toast } from '../game/objectives.js';
import {
  BONNETEAU,
  ROULETTE,
  SLOTS,
  SYMBOLS,
  WHEEL,
  jackpot,
  makeRace,
  playBonneteau,
  rouletteColor,
  rouletteGain,
  runRace,
  slotGain,
  spinRoulette,
  spinSlot,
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
const C = { open: false, games: [], game: null, busy: false, anim: null };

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
/** Encaisse : mult = gain total pour 1 € misé (0 = perdu). */
function pay(stake, mult, lose) {
  const gain = Math.floor(stake * mult);
  player.money += gain;
  if (gain > stake) {
    sfxCoin();
    say(`Gagné ! +${fmt(gain)} € (x${mx(mult)})`, 'win');
  } else if (gain > 0) say(`Remboursé à moitié : +${fmt(gain)} €`, 'win');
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
  play(stake) {
    const n = spinRoulette(),
      k = WHEEL.indexOf(n),
      wa0 = R.wa,
      ba0 = R.ba,
      we = wa0 + TAU * (3 + Math.random());
    let be = we + (k + 0.5) * SECTOR;
    be -= TAU * Math.ceil((be - (ba0 - TAU * 5)) / TAU); // la bille tourne à l'envers, au moins 5 tours
    const bet = R.bet,
      pk = R.pick;
    R.n = null;
    R.spin = { wa0, ba0, we, be };
    animate(4200, () => {
      R.spin = null;
      R.wa = we;
      R.ba = be;
      R.n = n;
      R.history.unshift(n);
      R.history.length = Math.min(R.history.length, 12);
      pay(stake, rouletteGain(bet, n, pk), `${n} ${rouletteColor(n)}. Perdu : -${fmt(stake)} €`);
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
  play(stake) {
    const res = spinSlot(SL.level),
      level = SL.level;
    SL.spin = res;
    SL.stopped = 0;
    animate(1900, () => {
      SL.reels = res;
      SL.spin = null;
      const m = slotGain(level, res);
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
const TR = { race: makeRace(), mode: 'gagnant', picks: [], order: null, finish: null };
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
          Object.assign(TR, { race: makeRace(), picks: [], order: null, finish: null });
          render();
        }),
      );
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
    if (TR.mode === 'gagnant') return TR.picks.length === 1 ? TR.race[TR.picks[0]].odds : 0;
    return TR.picks.length === 3 ? tierceOdds(TR.race, TR.picks) : 0;
  },
  ready() {
    if (TR.order) return 'La course est finie : lance la suivante.';
    return this.odds() ? '' : TR.mode === 'gagnant' ? 'Choisis un cheval.' : 'Choisis 3 chevaux.';
  },
  play(stake) {
    const order = runRace(TR.race),
      picks = [...TR.picks],
      cote = this.odds(),
      won = picks.every((h, i) => order[i] === h);
    TR.finish = [];
    order.forEach((h, r) => (TR.finish[h] = 0.8 + r * 0.025 + Math.random() * 0.01));
    animate(6500, () => {
      TR.order = order;
      pay(
        stake,
        won ? cote : 0,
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
    TR.race.forEach((h, i) => {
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
const BN = { phase: 'idle', queen: 0, choice: null, stake: 0, line: '', swaps: [] };
const CARD_X = [130, 280, 430];
const BN_LINES = [
  'Regarde bien, regarde bien...',
  'Elle est où la dame ?',
  'Facile, facile !',
  'Rapide, hein ?',
];
const bonneteau = {
  tab: '🃏 Bonneteau',
  side() {
    side.append(
      el('h3', '', 'Trouve la dame'),
      el('p', '', `Mise, il mélange, tu montres la dame de cœur : x${BONNETEAU.pay} si tu la trouves.`),
      el('p', 'fine', 'Trois cartes sur un carton, à Barbès. Tout le monde sait comment ça finit.'),
    );
  },
  ready: () => (BN.phase === 'choose' ? 'Montre une carte (clic ou 1, 2, 3).' : ''),
  play(stake) {
    BN.stake = stake;
    BN.phase = 'shuffle';
    BN.choice = null;
    BN.line = pick(BN_LINES);
    BN.swaps = Array.from({ length: 7 }, () => {
      const a = Math.floor(Math.random() * 3);
      return [a, (a + 1 + Math.floor(Math.random() * 2)) % 3];
    });
    animate(2100, () => {
      BN.phase = 'choose';
      C.busy = true; // la mise est sur le carton tant qu'on n'a pas choisi
      say('Où est la dame ? Clique sur une carte (1, 2, 3).');
    });
  },
  choose(i) {
    if (BN.phase !== 'choose') return;
    BN.choice = i;
    BN.queen = playBonneteau(i);
    BN.phase = 'reveal';
    C.busy = false;
    BN.line =
      BN.queen === i
        ? 'Ah... bien joué, toi.'
        : pick(['Pas de chance, chef !', 'Elle était juste là !', 'On rejoue ?']);
    pay(
      BN.stake,
      BN.queen === i ? BONNETEAU.pay : 0,
      `Raté, la dame était en ${BN.queen + 1}. -${fmt(BN.stake)} €`,
    );
  },
  draw(t) {
    g.fillStyle = '#3a2a1a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#b08850';
    g.fillRect(40, 60, W - 80, 200);
    g.fillStyle = '#9a7442';
    g.fillRect(40, 250, W - 80, 10);
    // pendant le mélange, les cartes échangent leurs places deux à deux
    // les cartes n'ont pas d'identité : seul l'emplacement montré compte (le tirage est truqué de toute façon)
    const pos = [0, 1, 2];
    let xs = [...CARD_X];
    if (BN.phase === 'shuffle' && C.anim) {
      const n = BN.swaps.length,
        k = Math.min(n - 1, Math.floor(t * n)),
        f = t * n - k;
      for (let s = 0; s < k; s++) {
        const [a, b] = BN.swaps[s];
        [pos[a], pos[b]] = [pos[b], pos[a]];
      }
      xs = pos.map((p) => CARD_X[p]);
      const [a, b] = BN.swaps[k];
      xs[a] = lerp(CARD_X[pos[a]], CARD_X[pos[b]], ease(f));
      xs[b] = lerp(CARD_X[pos[b]], CARD_X[pos[a]], ease(f));
    }
    for (let i = 0; i < 3; i++) {
      const x = BN.phase === 'shuffle' ? xs[i] : CARD_X[i],
        y = 95;
      const face = BN.phase === 'reveal';
      g.fillStyle = face ? '#fdfaf2' : '#1d3f8f';
      g.fillRect(x - 42, y, 84, 120);
      g.strokeStyle = BN.choice === i ? '#ffd23f' : '#111';
      g.lineWidth = BN.choice === i ? 5 : 2;
      g.strokeRect(x - 42, y, 84, 120);
      g.textAlign = 'center';
      if (face) {
        const queen = i === BN.queen;
        g.fillStyle = queen ? '#c8102e' : '#111';
        g.font = '400 40px Anton, Impact, sans-serif';
        g.fillText(queen ? 'D ♥' : i === (BN.queen + 1) % 3 ? '7 ♣' : '9 ♠', x, y + 72);
      } else {
        g.fillStyle = '#e9e1c8';
        g.font = 'bold 15px system-ui';
        g.fillText(String(i + 1), x, y + 66);
      }
    }
    if (BN.line) {
      g.fillStyle = '#fff';
      g.font = 'italic 16px system-ui';
      g.textAlign = 'center';
      g.fillText('« ' + BN.line + ' »', W / 2, 40);
    }
  },
};

const GAMES = { roulette, slots, tierce, bonneteau };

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
function play() {
  const game = GAMES[C.game];
  if (C.busy) return;
  const wait = game.ready?.();
  if (wait) return say(wait);
  const stake = Math.floor(+stakeIn.value);
  if (!(stake >= 1)) return say('Mise au moins 1 €.');
  if (stake > player.money) return say("T'as pas les moyens, mon grand.", 'lose');
  player.money -= stake;
  say('');
  render();
  game.play(stake);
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
  if (C.game !== 'bonneteau') return;
  const r = cv.getBoundingClientRect(),
    x = ((e.clientX - r.left) / r.width) * W;
  const i = CARD_X.findIndex((cx) => Math.abs(cx - x) < 50);
  if (i >= 0) bonneteau.choose(i);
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
  C.games = sh.kind === 'bonneteau' ? ['bonneteau'] : ['roulette', 'slots', 'tierce'];
  if (!C.games.includes(C.game)) C.game = C.games[0];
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
  if (C.anim) {
    const a = C.anim;
    C.anim = null;
    C.busy = false;
    a.end();
  }
  if (BN.phase === 'choose') {
    BN.phase = 'idle';
    C.busy = false;
    toast('🃏 Le bonneteur garde ta mise. Fallait choisir.');
  }
  C.open = false;
  S.shop = null;
  root.classList.add('hidden');
}
const casinoOpen = () => C.open;
/** Touches pendant qu'on joue (Échap est géré par input.js). */
function casinoKey(e) {
  if (e.target.tagName === 'INPUT' && e.code !== 'Enter') return;
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (!e.repeat) play();
  }
  if (C.game === 'bonneteau' && /^Digit[1-3]$/.test(e.code)) bonneteau.choose(+e.code.slice(5) - 1);
}

export { casinoKey, casinoOpen, closeCasino, openCasino };
