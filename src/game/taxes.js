// Le Trésor public en jeu : chaque période (réglage « Impôts »), l'avis d'imposition tombe, le prélèvement
// suit, et Bercy tire au sort ses contrôles. Les calculs sont dans systems/fisc.js.
import { sfxFor } from '../core/sfx.js';
import { fmt, pick, rnd } from '../core/utils.js';
import { HOMES } from '../systems/poi.js';
import { assess, auditRisk, marginalRate, payslip, penalty, r2 } from '../systems/fisc.js';
import { toast } from './objectives.js';
import { payLoans, take } from './finance.js';
import { addActions } from './actions.js';

const MIN = 3600; // une minute de jeu, en images
const period = (pl) => pl.taxEvery * MIN;

const THANKS = [
  'Bercy te remercie pour ta participation au remboursement de la dette (plus que 3 300 milliards).',
  'Ton argent servira à repeindre un rond-point. Peut-être.',
  'Merci ! Un sous-préfet a pu changer de voiture de fonction.',
  'Tes impôts financent les radars qui te flashent. Le cercle de la vie.',
  'Prélèvement à la source, douleur à la source.',
];

/** Revenu à déclarer (salaires nets, loyers). */
function declare(pl, net) {
  pl.fisc.income = r2(pl.fisc.income + net);
}

/** Paie d'un boulot déclaré : l'URSSAF se sert, le net est encaissé et à déclarer. */
function salary(pl, gross) {
  const s = payslip(gross);
  pl.money = r2(pl.money + s.net);
  pl.fisc.cotis = r2(pl.fisc.cotis + s.cotis);
  declare(pl, s.net);
  return s;
}

/** Prélève : compte courant d'abord, liquide ensuite ; l'impayé devient une dette majorée de 10 %. Renvoie l'impayé. */
function levy(pl, amount) {
  const f = pl.fisc,
    left = take(pl, amount);
  if (left > 0) f.debt = r2(f.debt + left * 1.1);
  f.paid = r2(f.paid + amount - left);
  return left;
}

/** Fin de période : dette d'avant, avis d'imposition, puis contrôle fiscal éventuel. */
function settle(pl) {
  const f = pl.fisc,
    old = f.debt;
  f.debt = 0;
  if (old) levy(pl, old); // les majorations s'empilent si on ne paie toujours pas
  const a = assess({
      income: f.income,
      declared: f.declared,
      homes: pl.homes.map((k) => HOMES[k].p),
      credit: f.credit,
      gains: f.gains,
    }),
    unpaid = levy(pl, a.total);
  f.credit = r2(f.credit - a.used);
  f.last = { ...a, income: f.income, gains: f.gains, tva: f.tva, cotis: f.cotis, rate: marginalRate(a.base) };
  const parts = [
    ['IR', a.ir],
    ['foncière', a.fonciere],
    ["taxe d'habitation", a.habitation],
    ['IFI', a.ifi],
    ['flat tax', a.pfu],
  ].filter(([, v]) => v > 0);
  if (a.total > 0)
    toast(
      `📬 Avis d'imposition : ${fmt(a.total)} € prélevés (${parts.map(([l, v]) => `${l} ${fmt(v)} €`).join(', ')}).` +
        (unpaid ? ` Impayé : ${fmt(unpaid)} € + 10 % de majoration.` : ' ' + pick(THANKS)),
      pl,
    );
  else toast("📬 Avis d'imposition : non imposable ! Le fisc te plaint un peu.", pl);
  if (a.total > 0 && !unpaid && rnd() < 0.04) {
    // l'événement le plus rare de France
    const back = r2(a.total * 0.1);
    pl.bank = r2(pl.bank + back);
    f.paid = r2(f.paid - back);
    toast(
      `💌 Courrier de Bercy : « Vous avez trop payé. » Remboursement de ${fmt(back)} €. Encadre la lettre.`,
      pl,
    );
  }
  if (f.debt > 0)
    toast(
      `⚠️ Dette fiscale : ${fmt(f.debt)} €. Règle-la au centre des impôts avant que l'huissier passe.`,
      pl,
    );

  // contrôle fiscal : plus le compte caché est gros et la déclaration « optimisée », plus Bercy s'intéresse à toi
  if (rnd() < auditRisk(f.offshore, f.declared)) {
    const p = penalty(f.offshore, r2(f.income * (1 - f.declared)));
    f.offshore = r2(f.offshore - p.seized);
    const left = levy(pl, p.back);
    f.audits++;
    f.declared = 1; // le fisc rectifie lui-même la déclaration
    sfxFor(pl, 'alert');
    toast(
      `🕵️ CONTRÔLE FISCAL ! ${p.seized ? `Compte aux Caïmans saisi à moitié (-${fmt(p.seized)} €). ` : ''}Redressement de ${fmt(p.back)} € avec 80 % de majoration${left ? `, dont ${fmt(left)} € en dette` : ''}.`,
      pl,
    );
  }
  f.income = 0;
  f.gains = 0; // les moins-values ne se reportent pas (ici)
  f.tva = 0;
  f.cotis = 0;
}

/** À chaque image de jeu (hors menus). */
function updTaxes(pl, dt) {
  const f = pl.fisc;
  f.t += dt;
  if (f.t >= period(pl)) {
    f.t = 0;
    settle(pl);
    payLoans(pl);
  }
}

/** Minutes avant le prochain prélèvement. */
const nextLevy = (pl) => Math.max(0, period(pl) - pl.fisc.t) / MIN;

// réglage « Impôts prélevés » du joueur (pause), en minutes de jeu
const TAX_EVERY = [5, 15, 30, 60];
addActions({
  taxEvery: {
    ok: (v) => TAX_EVERY.includes(v),
    run: (pl, v) => {
      pl.taxEvery = v;
    },
  },
});

export { TAX_EVERY, declare, levy, nextLevy, salary, updTaxes };
