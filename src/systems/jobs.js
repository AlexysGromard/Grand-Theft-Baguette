// Boulots : livraison du grec, VTC, convoyage sur commande, course de rue et fourgon blindé.
// Un seul boulot à la fois par joueur dans pl.job ; x, y = prochaine destination (GPS, minimap, faisceau).
import { sfxFor } from '../core/sfx.js';
import { S, posOf } from '../core/state.js';
import { fmt, hyp, pick, rand, ri, rnd } from '../core/utils.js';
import { addWanted, enterCar, exitCar, goArmy } from '../entities/player.js';
import { MODELS, makeCar } from '../entities/vehicles.js';
import { spawnTraffic } from '../entities/traffic.js';
import { popText } from './effects.js';
import {
  RACE_KMH,
  RACE_LIMIT,
  convoyPay,
  courierPay,
  racePar,
  racePrize,
  raceRoute,
  vtcFare,
} from './jobPay.js';
import { spawnPickup } from './pickups.js';
import { blockAt, insideSolid, landBlocks, perimPos } from '../world/city.js';
import { findRoute } from '../world/gps.js';
import { HALF_ROAD, KMH, NB, RC, RING, SEG } from '../world/layout.js';
import { curbSpot } from '../world/places.js';
import { pedestrianAt } from '../world/roads.js';
import { freeCurb } from './curb.js';
import { startHeist, stepHeist } from './heist.js';
import { forgetCar, takeOut } from './homes.js';
import { toast } from '../game/objectives.js';
import { salary } from '../game/taxes.js';
import { runOf } from './missions.js';

const MIN = 3600; // une minute, en images
const RACE_STAKE = 500;
const RACE_WIN = 1250;
const VAN_COOLDOWN = 5 * MIN;

/** Point de trottoir entre min et max du joueur, éventuellement dans un type de quartier. */
function spot(P, min, max, type, ok = () => true) {
  // assez d'essais pour qu'un filtre strict (VTC au bord d'une rue) ne fasse pas dire « aucun client » au hasard
  for (let t = 0; t < 400; t++) {
    const b = landBlocks[ri(0, landBlocks.length - 1)];
    if (type && b.type !== type) continue;
    const q = perimPos(b.pr, rand(0, b.pr.P)),
      d = hyp(q[0] - P.x, q[1] - P.y);
    if (d >= min && d <= max && ok(q[0], q[1])) return { x: q[0], y: q[1], name: b.name, d };
  }
  return null;
}
const onBlock = (x, y) => {
  const b = blockAt(x, y);
  return !!b && x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
};
/**
 * Une voiture peut s'arrêter à côté : une chaussée ouverte aux voitures borde ce point du trottoir (ni rue
 * piétonne ni parvis). Sinon le client du VTC attendait là où aucune voiture ne passe.
 */
const byCar = (x, y) =>
  [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].some(([dx, dy]) => {
    const rx = x + dx * 45,
      ry = y + dy * 45;
    return !onBlock(rx, ry) && !pedestrianAt(rx, ry) && !insideSolid(rx, ry);
  });
const speed = (c) => hyp(c.vx, c.vy);
/** Images -> « 1:05 » */
const mmss = (f) => {
  const s = Math.max(0, Math.round(f / 60));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
// colis du coursier : [contenu, fragile]
const CARGO = [
  ['un carton de baguettes', false],
  ['une télé « reconditionnée »', true],
  ['des croissants pour la préfecture', false],
  ['un colis qui fait tic-tac', true],
  ["un vélo d'appartement", false],
  ['un chat (il miaule)', true],
  ['un carton de pinard', true],
  ['des dossiers « confidentiels »', false],
  ['une meule de comté', false],
  ['un lustre en cristal', true],
];
/** Paie : un boulot déclaré passe par l'URSSAF (black : au noir, cash et sans fiche de paie). */
const pay = (pl, n, x, y, msg, black) => {
  if (S.event?.jobPay) {
    n *= S.event.jobPay;
    msg += ` ${S.event.icon} ${S.event.name} : paie x${S.event.jobPay}.`;
  }
  if (black) pl.money += n;
  else {
    const s = salary(pl, n);
    msg += ` Brut ${fmt(n)} €, URSSAF -${fmt(s.cotis)} €, net ${fmt(s.net)} €.`;
    n = s.net;
  }
  popText(x, y - 16, `+${fmt(n)} €`, '#7fe08a', 22);
  toast(msg, pl);
  sfxFor(pl, 'coin');
  pl.jobs++;
  pl.job = null;
};
const fail = (pl, msg) => {
  toast(msg, pl);
  pl.job = null;
};

/**
 * Véhicule pour un boulot : celui où l'on est assis s'il convient, sinon le sien garé tout près, sinon le plus cher
 * de ses véhicules qui convient, livré devant l'agence ; à défaut, un véhicule de l'agence (loan). Le joueur monte dedans.
 */
function vehicleFor(pl, sh, fit, loan) {
  if (pl.car && fit(pl.car.m)) return pl.car;
  if (pl.car) exitCar(pl);
  const P = posOf(pl);
  let c = S.cars.find((o) => o.owner === pl && !o.wreck && fit(o.m) && hyp(o.x - P.x, o.y - P.y) < 250);
  if (!c) {
    const own = pl.cars.filter((k) => fit(MODELS[k])).sort((a, b) => MODELS[b].price - MODELS[a].price)[0],
      model = own || loan,
      q = (sh && (freeCurb(sh, model) || curbSpot(sh))) || { x: P.x, y: P.y, a: pl.a };
    for (const o of S.cars) if (own && o.owner === pl && o.model === own) o.remove = true; // une seule à la fois
    if (own) takeOut(pl, own); // sortie du garage pour le boulot
    c = makeCar(model, q.x, q.y, q.a);
    c.owner = pl; // celui de l'agence aussi : on ne le « vole » pas
    c.loan = !own; // mais on ne le revend pas, et la ville le reprend une fois laissé
    c.parked = true;
    S.cars.push(c);
  }
  enterCar(pl, c);
  return c;
}
const isCar = (m) => !!m.tier;
const nameOf = (k) => MODELS[k]?.name || k;

/**
 * Lance un boulot pour `pl`, pris à la boutique `sh` ; renvoie le message de la boutique
 * ('!...' = refusé, rien n'est payé).
 */
function startJob(pl, kind, sh = null) {
  if (pl.job) return "!T'as déjà un boulot en cours.";
  if (runOf(pl)) return "!Finis d'abord ta mission.";
  if (kind === 'joconde') return startHeist(pl);
  const P = posOf(pl);
  if (kind === 'nuke') {
    const q = spot(P, 1200, 2600);
    if (!q) return '!Le contact ne répond pas. Repasse plus tard.';
    pl.job = {
      kind,
      icon: '🕶️',
      label: `Bouton rouge 1/3 : retrouve le barbouze (${q.name})`,
      ...q,
      t: 15 * MIN,
      step: 0,
    };
    return "🕶️ « T'as entendu parler de la mallette ? » Un contact t'attend. Suis le GPS.";
  }
  if (kind === 'grec') {
    const q = spot(P, 700, 1e9);
    if (!q) return '!Pas de commande pour le moment.';
    pl.job = {
      kind,
      icon: '🛵',
      label: 'Livraison',
      ...q,
      t: Math.round(q.d / 2.6 + 900),
      reward: Math.round(40 + q.d * 0.12),
    };
    return 'Commande en main ! Suis le GPS. 🛵';
  }
  if (kind === 'vtc') {
    const q = spot(P, 400, 1100, null, byCar);
    if (!q) return '!Aucun client dans le coin.';
    const c = vehicleFor(pl, sh, isCar, 'sandero');
    pl.job = { kind, icon: '🚕', label: 'VTC : va chercher le client', ...q, car: c, step: 0, t: 2 * MIN };
    return `Un client t'attend. Tu es au volant : ${nameOf(c.model)}. Ne le fais pas trop attendre.`;
  }
  if (kind === 'convoi') {
    const want = pick(Object.keys(MODELS).filter((k) => MODELS[k].tier === 4)),
      q = spot(P, 600, 1e9, 'usine');
    if (!q) return '!Le receleur ne répond pas.';
    const m = MODELS[want];
    pl.job = {
      kind,
      icon: '🏎️',
      label: `Convoi : une ${m.name}`,
      ...q,
      want,
      t: 6 * MIN,
      reward: convoyPay(m.price, 100),
    };
    return `Commande : une ${m.name}, en bon état, aux docks (${q.name}). Le quartier chic en est plein.`;
  }
  if (kind === 'course') {
    vehicleFor(pl, sh, (m) => !!m.tier || m.cat === 'moto', 'p206');
    // la course reste dans Paris : ni périph ni banlieue
    const n = NB - 2 * RING,
      at = (v) => Math.min(n, Math.max(0, Math.round((v - HALF_ROAD) / SEG) - RING)),
      cps = raceRoute(at(P.x), at(P.y), n, rnd).map(([a, b]) => ({
        x: RC(a + RING),
        y: RC(b + RING),
      }));
    pl.job = {
      kind,
      icon: '🏁',
      label: 'Course : rejoins le départ',
      ...cps[0],
      next: cps[1], // le checkpoint d'après, montré à l'avance sur les cartes
      cps,
      k: 0,
      t: 2 * MIN,
      reward: RACE_WIN,
    };
    return `Mise de ${RACE_STAKE} € posée. Rendez-vous au départ !`;
  }
  if (kind === 'colis') {
    const q = spot(P, 250, 900);
    if (!q) return '!Pas de colis pour le moment.';
    const [what, fragile] = pick(CARGO);
    pl.job = {
      kind,
      icon: '📦',
      label: `Colis : récupère-le à ${q.name}`,
      ...q,
      what,
      fragile,
      step: 0,
      t: 2 * MIN,
    };
    return `Un colis t'attend à ${q.name} : ${what}.${fragile ? ' Fragile !' : ''}`;
  }
  if (kind === 'surprise') {
    const kinds = ['grec', 'colis', 'colis', 'convoi'].concat(pl.car && !pl.car.m.scooter ? ['vtc'] : []),
      r = startJob(pl, pick(kinds), sh);
    return r[0] === '!' ? r : '🎲 ' + r;
  }
  if (kind === 'tracts') {
    const pts = [];
    for (let k = 0, from = P; k < 5; k++) {
      const q = spot(from, 250, 700);
      if (!q) return '!Plus de boîtes aux lettres libres. Réessaie plus loin.';
      pts.push(q);
      from = q;
    }
    pl.job = {
      kind,
      icon: '🗳️',
      label: `Tracts : 0/5, va à ${pts[0].name}`,
      ...pts[0],
      pts,
      k: 0,
      t: 4 * MIN,
    };
    return pick([
      'Tracts du parti « Baguette Insoumise ». Cinq quartiers, une boîte par quartier.',
      'Tracts pour la pizzeria « Chez Mario ». Cinq quartiers à arroser.',
      "Tracts « Médium Professeur Bamba, retour de l'être aimé ». Cinq quartiers.",
    ]);
  }
  if (kind === 'figurant') {
    const q = spot(P, 400, 1500, 'haus');
    if (!q) return "!Pas de tournage aujourd'hui.";
    pl.job = {
      kind,
      icon: '🎬',
      label: `Tournage : rejoins le plateau (${q.name})`,
      ...q,
      hold: 0,
      t: 3 * MIN,
    };
    return (
      pick([
        'Figurant dans « Emily in Paris », saison 12. Rôle : Parisien qui râle en terrasse.',
        'Figurant pour une pub de parfum. Rôle : passant flou en arrière-plan.',
        "Figurant dans un polar de France 3. Rôle : témoin qui « n'a rien vu ».",
      ]) + ' Reste 15 s sans bouger sur le plateau.'
    );
  }
  if (kind === 'demenagement') {
    const q = spot(P, 1500, 1e9);
    if (!q) return "!Personne ne déménage aujourd'hui.";
    const c = vehicleFor(pl, sh, (m) => m.cat === 'util', 'master');
    pl.job = {
      kind,
      icon: '🚚',
      label: `Déménagement : livre à ${q.name}`,
      ...q,
      car: c,
      hp0: c.hp,
      t: Math.round(q.d / 2.2 + 1500),
      reward: Math.round(150 + q.d * 0.12),
    };
    return `Le ${nameOf(c.model)} est chargé : un piano, douze cartons, un chat. Direction ${q.name}, en douceur.`;
  }
  if (kind === 'ubereats') {
    const q = spot(P, 500, 1400);
    if (!q) return '!Aucune commande dans le coin.';
    vehicleFor(pl, sh, (m) => m.moto === 'velo', 'velib');
    pl.job = {
      kind,
      icon: '🚲',
      label: `Livraison à vélo : ${q.name}`,
      ...q,
      t: Math.round(q.d / 2 + 700),
      reward: Math.round(30 + q.d * 0.1),
    };
    return (
      pick(['Un poke bowl tiède', 'Deux tacos XXL', 'Un sushi solitaire', 'Un burger « artisanal »']) +
      ' à livrer. Pédale, le client te note.'
    );
  }
  if (kind === 'fourgon') {
    if (pl.vanT > 0) return `!Plus de fourgon avant ${Math.ceil(pl.vanT / MIN)} min.`;
    const van = spawnTraffic(P, false, 'fourgon', [900, 1700]);
    if (!van) return '!Aucun fourgon en circulation. Réessaie plus loin.';
    pl.job = { kind, icon: '💰', label: 'Fourgon blindé', x: van.x, y: van.y, van, t: 4 * MIN };
    return 'Le fourgon est sur le GPS. Arrête-le, les sacs tomberont tout seuls.';
  }
  return '!?';
}

const STEP = {
  // quête du bouton rouge : le contact, le fourgon de l'armée et sa mallette, puis le bunker (6e étoile)
  nuke(pl, j, P, near) {
    if (j.t <= 0) return fail(pl, '☢️ Le contact a disparu, la mallette aussi. Tant mieux, peut-être.');
    if (!near) return;
    if (j.step === 0) {
      const q = spot(P, 1400, 2800);
      if (!q) return;
      const v = makeCar('vab', q.x, q.y, rand(0, Math.PI * 2));
      Object.assign(v, { parked: true, locked: true });
      S.cars.push(v);
      Object.assign(j, q, {
        step: 1,
        van: v,
        label: `Bouton rouge 2/3 : la mallette est dans un VAB (${q.name})`,
      });
      toast("🕶️ « Un VAB de l'armée est garé là-bas. La mallette est dedans. Tu ne m'as jamais vu. »", pl);
      return;
    }
    if (j.step === 1) {
      const q = spot(P, 1600, 3200);
      if (!q) return;
      j.van.locked = false; // le VAB aussi, si tu veux
      Object.assign(j, q, { step: 2, label: `Bouton rouge 3/3 : apporte la mallette au bunker (${q.name})` });
      toast('💼 Mallette récupérée. Une alarme hurle : toute la police de Paris est à tes trousses !', pl);
      addWanted(pl, 3, 'Vol de la mallette nucléaire !', 5);
      return;
    }
    pl.job = null;
    if (!pl.looks.includes('treillis')) {
      pl.looks.push('treillis');
      toast('🪖 Le treillis du barbouze est à toi : il t’attend dans ton armoire, ou chez Lulu.', pl);
    }
    toast(
      "🔴 Tu appuies sur le bouton rouge. Rien n'explose. Mais quelqu'un, quelque part, a très peur.",
      pl,
    );
    goArmy(pl, 'Le bouton rouge a été pressé !');
  },
  tracts(pl, j, P, near) {
    if (j.t <= 0) return fail(pl, '🗳️ Tu as jeté les tracts dans la Seine. Pas de paie.');
    if (!near) return;
    j.k++;
    sfxFor(pl, 'coin');
    if (j.k === j.pts.length) return pay(pl, 260, j.x, j.y, '🗳️ Tous les tracts distribués !');
    Object.assign(j, j.pts[j.k]);
    j.label = `Tracts : ${j.k}/5, va à ${j.name}`;
  },
  figurant(pl, j, P, near, dt) {
    if (j.t <= 0) return fail(pl, '🎬 Le tournage a fini sans toi. Ta carrière attendra.');
    if (!near || pl.car) {
      if (j.hold) toast('🎬 « Coupez ! Le figurant est sorti du champ ! »', pl);
      j.hold = 0;
      return;
    }
    j.hold += dt;
    j.label = `Tournage : ne bouge plus (${Math.ceil((900 - j.hold) / 60)} s)`;
    if (j.hold >= 900)
      pay(
        pl,
        320,
        j.x,
        j.y,
        pick(['🎬 « Coupez ! » Parfait, très naturel.', "🎬 C'est dans la boîte. Tu seras flou, mais là."]),
      );
  },
  demenagement(pl, j, P, near) {
    if (j.t <= 0) return fail(pl, '🚚 Les clients ont dormi par terre. Pas de paie.');
    if (!near) return;
    if (pl.car !== j.car) {
      if (!j.warned) toast('🚚 Reviens avec le camion, les meubles sont dedans.', pl);
      j.warned = true;
      return;
    }
    const dmg = Math.max(0, j.hp0 - j.car.hp),
      n = Math.round(j.reward * Math.max(0.2, 1 - dmg / 60));
    pay(
      pl,
      n,
      j.x,
      j.y,
      dmg > 10 ? '🚚 Livré... le piano fait un drôle de bruit.' : '🚚 Livré sans une rayure !',
    );
  },
  ubereats(pl, j, P, near) {
    if (j.t <= 0) return fail(pl, '🚲 Commande froide : une étoile, compte suspendu. Pas de paie.');
    if (near) pay(pl, j.reward + Math.round(j.t / 120), j.x, j.y, `🚲 Livré à ${j.name}, pourboire compris.`);
  },
  colis(pl, j, P, near) {
    if (j.t <= 0)
      return fail(
        pl,
        j.step
          ? '📦 Trop tard, le client refuse le colis. Pas de paie.'
          : "📦 Le colis est reparti à l'entrepôt.",
      );
    if (j.step === 1 && j.fragile && pl.car && pl.car.hp < j.hp0 - 25)
      return fail(pl, `📦 Crac ! ${j.what} n'a pas survécu à ta conduite. Pas de paie.`);
    if (!near) return;
    if (j.step === 0) {
      const q = spot(P, 800, 2600);
      if (!q) return;
      const len = findRoute(P.x, P.y, q.x, q.y).len;
      Object.assign(j, q, {
        step: 1,
        len,
        hp0: pl.car ? pl.car.hp : 100,
        t: Math.round(len / 2.4 + 900),
        reward: courierPay(len, j.fragile),
        label: `Colis : livre à ${q.name}`,
      });
      toast(`📦 Récupéré : ${j.what}. Direction ${q.name}.`, pl);
      return;
    }
    pay(pl, j.reward, j.x, j.y, `📦 Livré à ${j.name} : +${fmt(j.reward)} €`);
  },
  grec(pl, j, P, near) {
    if (near) {
      const bonus = Math.round(j.t / 60) * 2;
      pay(pl, j.reward + bonus, j.x, j.y, `🛵 Livré à ${j.name} ! ${j.reward} € + ${bonus} € de pourboire`);
    } else if (j.t <= 0) fail(pl, '🥶 Trop tard, le grec est froid. Client furieux, pas de paie.');
  },
  vtc(pl, j, P, near) {
    const c = j.car;
    if (pl.car !== c) return fail(pl, '🚕 Course annulée : on ne quitte pas son véhicule en service.');
    if (j.step === 1 && pl.wanted >= 2)
      return fail(pl, '🚕 Le client panique et saute en marche. Pas de paie.');
    if (j.t <= 0) return fail(pl, '⌛ Trop long : le client a commandé un autre VTC. Une étoile.');
    if (!near || speed(c) > 1.5) return;
    if (j.step === 0) {
      const q = spot(P, 900, 2200, null, byCar);
      if (!q) return;
      const len = findRoute(P.x, P.y, q.x, q.y).len;
      Object.assign(j, q, { step: 1, len, hp0: c.hp, t: Math.round(len / 3 + 900) });
      j.label = 'VTC : dépose le client';
      j.reward = vtcFare(len, 0).pay;
      toast(`🚕 Le client monte : « ${q.name}, s'il vous plaît. Et doucement. »`, pl);
      return;
    }
    const { stars, pay: n } = vtcFare(j.len, j.hp0 - c.hp),
      cash = rnd() < 0.25; // « la machine à carte ne marche pas »
    pay(
      pl,
      n,
      j.x,
      j.y,
      `🚕 Course terminée : ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}, +${fmt(n)} €` +
        (cash
          ? ". Payé en liquide : « le terminal CB est en panne, comme d'habitude ». Pas de facture, pas d'URSSAF."
          : ''),
      cash,
    );
  },
  convoi(pl, j, P, near) {
    const c = pl.car;
    if (near && c) {
      if (c.model !== j.want) {
        if (!j.warned) toast(`🏎️ Le receleur voulait une ${MODELS[j.want].name}, pas ça.`, pl);
        j.warned = true;
        return;
      }
      const n = convoyPay(c.m.price, c.hp);
      exitCar(pl);
      c.remove = true;
      if (c.owner === pl) forgetCar(pl, c.model);
      pay(pl, n, j.x, j.y, `🏎️ Livrée ! Le receleur paie ${fmt(n)} € (selon l'état).`);
    } else if (!near) j.warned = false;
    if (pl.job === j && j.t <= 0) fail(pl, '🏎️ Le client a trouvé ailleurs. Commande annulée.');
  },
  course(pl, j, P) {
    const near = hyp(j.x - P.x, j.y - P.y) < 70;
    if (j.k) {
      // prime en direct : bonus sous le temps de référence, malus au-dessus
      const el = j.limit - j.t;
      j.reward = racePrize(RACE_WIN, el, j.par);
      j.label = `Course ${j.k}/${j.cps.length - 1} · ${mmss(el)} (réf. ${mmss(j.par)})`;
    }
    if (j.t <= 0)
      return fail(
        pl,
        j.k ? '🐢 Trop lent ! Le rival empoche ta mise.' : "Tu n'es pas venu au départ : mise perdue.",
      );
    if (!near || !pl.car) return;
    if (j.k === 0) {
      let len = 0;
      for (let k = 1; k < j.cps.length; k++)
        len += findRoute(j.cps[k - 1].x, j.cps[k - 1].y, j.cps[k].x, j.cps[k].y).len;
      j.par = racePar(len, KMH);
      j.limit = j.t = Math.round(j.par * RACE_LIMIT);
      toast(
        `🏁 Partez ! Référence ${mmss(j.par)} (${RACE_KMH} km/h de moyenne) : plus vite, la prime monte ; après ${mmss(j.limit)}, mise perdue.`,
        pl,
      );
    }
    j.k++;
    if (j.k === j.cps.length) {
      const el = j.limit - j.t,
        n = racePrize(RACE_WIN, el, j.par);
      pay(
        pl,
        n,
        j.x,
        j.y,
        `🏁 Arrivée en ${mmss(el)} (réf. ${mmss(j.par)}) : ${n >= RACE_WIN ? 'bonus' : 'malus'}, tu empoches ${fmt(n)} € en liquide.`,
        true,
      );
      return;
    }
    Object.assign(j, j.cps[j.k]);
    j.next = j.cps[j.k + 1] || null;
    sfxFor(pl, 'coin');
  },
  joconde(pl, j, P, near, dt) {
    stepHeist(pl, j, dt);
  },
  mission() {}, // étape d'une mission de la campagne : systems/missions.js la conduit
  fourgon(pl, j) {
    const v = j.van;
    if (!S.cars.includes(v)) return fail(pl, '💰 Le fourgon a filé. Raté.');
    j.x = v.x;
    j.y = v.y;
    if (v.hp < 40 || v.wreck) {
      v.ai = false;
      v.driver = false;
      for (let k = 0; k < 6; k++)
        spawnPickup(v.x + rand(-40, 40), v.y + rand(-40, 40), 'cash', ri(700, 1400));
      addWanted(pl, 1, 'Braquage de fourgon blindé ! Toutes les unités !', 4);
      toast("💰 Les convoyeurs s'enfuient : ramasse les sacs, vite !", pl);
      pl.vanT = VAN_COOLDOWN;
      pl.jobs++;
      pl.job = null;
    } else if (j.t <= 0) fail(pl, '💰 Le fourgon est arrivé à la banque. Raté.');
  },
};

function updJob(pl, dt) {
  if (pl.vanT > 0) pl.vanT -= dt;
  const j = pl.job;
  if (!j || pl.over) return;
  j.t -= dt;
  const P = posOf(pl);
  STEP[j.kind](pl, j, P, hyp(j.x - P.x, j.y - P.y) < 45, dt);
}

export { RACE_STAKE, RACE_WIN, startJob, updJob };
