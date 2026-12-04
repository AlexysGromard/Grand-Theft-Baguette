// Boulots : livraison du grec, VTC, convoyage sur commande, course de rue et fourgon blindé.
// Un seul boulot à la fois dans S.job ; x, y = prochaine destination (GPS, minimap, faisceau).
import { sfxCoin } from '../audio/audio.js';
import { S, player, pp } from '../core/state.js';
import { fmt, hyp, pick, rand, ri } from '../core/utils.js';
import { addWanted, enterCar, exitCar, goArmy } from '../entities/player.js';
import { MODELS, makeCar, spawnTraffic } from '../entities/vehicles.js';
import { popText } from '../systems/effects.js';
import {
  RACE_KMH,
  RACE_LIMIT,
  convoyPay,
  courierPay,
  racePar,
  racePrize,
  raceRoute,
  vtcFare,
} from '../systems/jobs.js';
import { spawnPickup } from '../systems/pickups.js';
import { landBlocks, perimPos } from '../world/city.js';
import { findRoute } from '../world/gps.js';
import { HALF_ROAD, KMH, NB, RC, RING, SEG } from '../world/layout.js';
import { curbSpot } from '../world/places.js';
import { obj, toast } from './objectives.js';
import { salary } from './taxes.js';

const MIN = 3600; // une minute, en images
const RACE_STAKE = 500;
const RACE_WIN = 1250;
const VAN_COOLDOWN = 5 * MIN;

/** Point de trottoir entre min et max du joueur, éventuellement dans un type de quartier. */
function spot(P, min, max, type) {
  for (let t = 0; t < 120; t++) {
    const b = landBlocks[ri(0, landBlocks.length - 1)];
    if (type && b.type !== type) continue;
    const q = perimPos(b.pr, rand(0, b.pr.P)),
      d = hyp(q[0] - P.x, q[1] - P.y);
    if (d >= min && d <= max) return { x: q[0], y: q[1], name: b.name, d };
  }
  return null;
}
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
const pay = (n, x, y, msg, black) => {
  if (S.event?.jobPay) {
    n *= S.event.jobPay;
    msg += ` ${S.event.icon} ${S.event.name} : paie x${S.event.jobPay}.`;
  }
  if (black) player.money += n;
  else {
    const s = salary(n);
    msg += ` Brut ${fmt(n)} €, URSSAF -${fmt(s.cotis)} €, net ${fmt(s.net)} €.`;
    n = s.net;
  }
  popText(x, y - 16, `+${fmt(n)} €`, '#7fe08a', 22);
  toast(msg);
  sfxCoin();
  S.jobs = (S.jobs || 0) + 1;
  S.job = null;
};
const fail = (msg) => {
  toast(msg);
  S.job = null;
};

/**
 * Véhicule pour un boulot : celui où l'on est assis s'il convient, sinon le sien garé tout près, sinon le plus cher
 * de ses véhicules qui convient, livré devant l'agence ; à défaut, un véhicule de l'agence (loan). Le joueur monte dedans.
 */
function vehicleFor(fit, loan) {
  if (player.car && fit(player.car.m)) return player.car;
  if (player.car) exitCar();
  const P = pp();
  let c = S.cars.find((o) => o.owned && !o.wreck && fit(o.m) && hyp(o.x - P.x, o.y - P.y) < 250);
  if (!c) {
    const own = player.cars
        .filter((k) => fit(MODELS[k]))
        .sort((a, b) => MODELS[b].price - MODELS[a].price)[0],
      q = S.shop ? curbSpot(S.shop) : { x: P.x, y: P.y, a: player.a };
    for (const o of S.cars) if (own && o.owned && o.model === own) o.remove = true; // une seule à la fois
    c = makeCar(own || loan, q.x, q.y, q.a);
    c.owned = true; // celui de l'agence aussi : on ne le « vole » pas
    c.parked = true;
    S.cars.push(c);
  }
  enterCar(c);
  return c;
}
const isCar = (m) => !!m.tier;
const nameOf = (k) => MODELS[k]?.name || k;

/** Lance un boulot ; renvoie le message de la boutique ('!...' = refusé, rien n'est payé). */
function startJob(kind) {
  if (S.job) return "!T'as déjà un boulot en cours.";
  const P = pp();
  if (kind === 'nuke') {
    const q = spot(P, 1200, 2600);
    if (!q) return '!Le contact ne répond pas. Repasse plus tard.';
    S.job = {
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
    S.job = {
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
    const q = spot(P, 400, 1100);
    if (!q) return '!Aucun client dans le coin.';
    const c = vehicleFor(isCar, 'sandero');
    S.job = { kind, icon: '🚕', label: 'VTC : va chercher le client', ...q, car: c, step: 0, t: 2 * MIN };
    return `Un client t'attend. Tu es au volant : ${nameOf(c.model)}. Ne le fais pas trop attendre.`;
  }
  if (kind === 'convoi') {
    const want = pick(Object.keys(MODELS).filter((k) => MODELS[k].tier === 4)),
      q = spot(P, 600, 1e9, 'usine');
    if (!q) return '!Le receleur ne répond pas.';
    const m = MODELS[want];
    S.job = {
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
    vehicleFor((m) => !!m.tier || m.cat === 'moto', 'p206');
    // la course reste dans Paris : ni périph ni banlieue
    const n = NB - 2 * RING,
      at = (v) => Math.min(n, Math.max(0, Math.round((v - HALF_ROAD) / SEG) - RING)),
      cps = raceRoute(at(P.x), at(P.y), n, Math.random).map(([a, b]) => ({
        x: RC(a + RING),
        y: RC(b + RING),
      }));
    S.job = {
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
    S.job = {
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
    const kinds = ['grec', 'colis', 'colis', 'convoi'].concat(
        player.car && !player.car.m.scooter ? ['vtc'] : [],
      ),
      r = startJob(pick(kinds));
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
    S.job = {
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
    S.job = {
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
    const c = vehicleFor((m) => m.cat === 'util', 'master');
    S.job = {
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
    vehicleFor((m) => m.moto === 'velo', 'velib');
    S.job = {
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
    if (S.vanT > 0) return `!Plus de fourgon avant ${Math.ceil(S.vanT / MIN)} min.`;
    const van = spawnTraffic(P, false, 'fourgon', [900, 1700]);
    if (!van) return '!Aucun fourgon en circulation. Réessaie plus loin.';
    S.job = { kind, icon: '💰', label: 'Fourgon blindé', x: van.x, y: van.y, van, t: 4 * MIN };
    return 'Le fourgon est sur le GPS. Arrête-le, les sacs tomberont tout seuls.';
  }
  return '!?';
}

const STEP = {
  // quête du bouton rouge : le contact, le fourgon de l'armée et sa mallette, puis le bunker (6e étoile)
  nuke(j, P, near) {
    if (j.t <= 0) return fail('☢️ Le contact a disparu, la mallette aussi. Tant mieux, peut-être.');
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
      toast("🕶️ « Un VAB de l'armée est garé là-bas. La mallette est dedans. Tu ne m'as jamais vu. »");
      return;
    }
    if (j.step === 1) {
      const q = spot(P, 1600, 3200);
      if (!q) return;
      j.van.locked = false; // le VAB aussi, si tu veux
      Object.assign(j, q, { step: 2, label: `Bouton rouge 3/3 : apporte la mallette au bunker (${q.name})` });
      toast('💼 Mallette récupérée. Une alarme hurle : toute la police de Paris est à tes trousses !');
      addWanted(3, 'Vol de la mallette nucléaire !', 5);
      return;
    }
    S.job = null;
    toast("🔴 Tu appuies sur le bouton rouge. Rien n'explose. Mais quelqu'un, quelque part, a très peur.");
    goArmy('Le bouton rouge a été pressé !');
  },
  tracts(j, P, near) {
    if (j.t <= 0) return fail('🗳️ Tu as jeté les tracts dans la Seine. Pas de paie.');
    if (!near) return;
    j.k++;
    sfxCoin();
    if (j.k === j.pts.length) return pay(260, j.x, j.y, '🗳️ Tous les tracts distribués !');
    Object.assign(j, j.pts[j.k]);
    j.label = `Tracts : ${j.k}/5, va à ${j.name}`;
  },
  figurant(j, P, near, dt) {
    if (j.t <= 0) return fail('🎬 Le tournage a fini sans toi. Ta carrière attendra.');
    if (!near || player.car) {
      if (j.hold) toast('🎬 « Coupez ! Le figurant est sorti du champ ! »');
      j.hold = 0;
      return;
    }
    j.hold += dt;
    j.label = `Tournage : ne bouge plus (${Math.ceil((900 - j.hold) / 60)} s)`;
    if (j.hold >= 900)
      pay(
        320,
        j.x,
        j.y,
        pick(['🎬 « Coupez ! » Parfait, très naturel.', "🎬 C'est dans la boîte. Tu seras flou, mais là."]),
      );
  },
  demenagement(j, P, near) {
    if (j.t <= 0) return fail('🚚 Les clients ont dormi par terre. Pas de paie.');
    if (!near) return;
    if (player.car !== j.car) {
      if (!j.warned) toast('🚚 Reviens avec le camion, les meubles sont dedans.');
      j.warned = true;
      return;
    }
    const dmg = Math.max(0, j.hp0 - j.car.hp),
      n = Math.round(j.reward * Math.max(0.2, 1 - dmg / 60));
    pay(
      n,
      j.x,
      j.y,
      dmg > 10 ? '🚚 Livré... le piano fait un drôle de bruit.' : '🚚 Livré sans une rayure !',
    );
  },
  ubereats(j, P, near) {
    if (j.t <= 0) return fail('🚲 Commande froide : une étoile, compte suspendu. Pas de paie.');
    if (near) pay(j.reward + Math.round(j.t / 120), j.x, j.y, `🚲 Livré à ${j.name}, pourboire compris.`);
  },
  colis(j, P, near) {
    if (j.t <= 0)
      return fail(
        j.step
          ? '📦 Trop tard, le client refuse le colis. Pas de paie.'
          : "📦 Le colis est reparti à l'entrepôt.",
      );
    if (j.step === 1 && j.fragile && player.car && player.car.hp < j.hp0 - 25)
      return fail(`📦 Crac ! ${j.what} n'a pas survécu à ta conduite. Pas de paie.`);
    if (!near) return;
    if (j.step === 0) {
      const q = spot(P, 800, 2600);
      if (!q) return;
      const len = findRoute(P.x, P.y, q.x, q.y).len;
      Object.assign(j, q, {
        step: 1,
        len,
        hp0: player.car ? player.car.hp : 100,
        t: Math.round(len / 2.4 + 900),
        reward: courierPay(len, j.fragile),
        label: `Colis : livre à ${q.name}`,
      });
      toast(`📦 Récupéré : ${j.what}. Direction ${q.name}.`);
      return;
    }
    pay(j.reward, j.x, j.y, `📦 Livré à ${j.name} : +${fmt(j.reward)} €`);
  },
  grec(j, P, near) {
    if (near) {
      const bonus = Math.round(j.t / 60) * 2;
      pay(j.reward + bonus, j.x, j.y, `🛵 Livré à ${j.name} ! ${j.reward} € + ${bonus} € de pourboire`);
      obj('livraison');
    } else if (j.t <= 0) fail('🥶 Trop tard, le grec est froid. Client furieux, pas de paie.');
  },
  vtc(j, P, near) {
    const c = j.car;
    if (player.car !== c) return fail('🚕 Course annulée : on ne quitte pas son véhicule en service.');
    if (j.step === 1 && S.wanted >= 2) return fail('🚕 Le client panique et saute en marche. Pas de paie.');
    if (j.t <= 0) return fail('⌛ Trop long : le client a commandé un autre VTC. Une étoile.');
    if (!near || speed(c) > 1.5) return;
    if (j.step === 0) {
      const q = spot(P, 900, 2200);
      if (!q) return;
      const len = findRoute(P.x, P.y, q.x, q.y).len;
      Object.assign(j, q, { step: 1, len, hp0: c.hp, t: Math.round(len / 3 + 900) });
      j.label = 'VTC : dépose le client';
      j.reward = vtcFare(len, 0).pay;
      toast(`🚕 Le client monte : « ${q.name}, s'il vous plaît. Et doucement. »`);
      return;
    }
    const { stars, pay: n } = vtcFare(j.len, j.hp0 - c.hp),
      cash = Math.random() < 0.25; // « la machine à carte ne marche pas »
    pay(
      n,
      j.x,
      j.y,
      `🚕 Course terminée : ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}, +${fmt(n)} €` +
        (cash
          ? ". Payé en liquide : « le terminal CB est en panne, comme d'habitude ». Pas de facture, pas d'URSSAF."
          : ''),
      cash,
    );
    obj('vtc');
  },
  convoi(j, P, near) {
    const c = player.car;
    if (near && c) {
      if (c.model !== j.want) {
        if (!j.warned) toast(`🏎️ Le receleur voulait une ${MODELS[j.want].name}, pas ça.`);
        j.warned = true;
        return;
      }
      const n = convoyPay(c.m.price, c.hp);
      exitCar();
      c.remove = true;
      if (c.owned) player.cars = player.cars.filter((k) => k !== c.model);
      pay(n, j.x, j.y, `🏎️ Livrée ! Le receleur paie ${fmt(n)} € (selon l'état).`);
      obj('convoi');
    } else if (!near) j.warned = false;
    if (S.job === j && j.t <= 0) fail('🏎️ Le client a trouvé ailleurs. Commande annulée.');
  },
  course(j, P) {
    const near = hyp(j.x - P.x, j.y - P.y) < 70;
    if (j.k) {
      // prime en direct : bonus sous le temps de référence, malus au-dessus
      const el = j.limit - j.t;
      j.reward = racePrize(RACE_WIN, el, j.par);
      j.label = `Course ${j.k}/${j.cps.length - 1} · ${mmss(el)} (réf. ${mmss(j.par)})`;
    }
    if (j.t <= 0)
      return fail(
        j.k ? '🐢 Trop lent ! Le rival empoche ta mise.' : "Tu n'es pas venu au départ : mise perdue.",
      );
    if (!near || !player.car) return;
    if (j.k === 0) {
      let len = 0;
      for (let k = 1; k < j.cps.length; k++)
        len += findRoute(j.cps[k - 1].x, j.cps[k - 1].y, j.cps[k].x, j.cps[k].y).len;
      j.par = racePar(len, KMH);
      j.limit = j.t = Math.round(j.par * RACE_LIMIT);
      toast(
        `🏁 Partez ! Référence ${mmss(j.par)} (${RACE_KMH} km/h de moyenne) : plus vite, la prime monte ; après ${mmss(j.limit)}, mise perdue.`,
      );
    }
    j.k++;
    if (j.k === j.cps.length) {
      const el = j.limit - j.t,
        n = racePrize(RACE_WIN, el, j.par);
      pay(
        n,
        j.x,
        j.y,
        `🏁 Arrivée en ${mmss(el)} (réf. ${mmss(j.par)}) : ${n >= RACE_WIN ? 'bonus' : 'malus'}, tu empoches ${fmt(n)} € en liquide.`,
        true,
      );
      obj('course');
      return;
    }
    Object.assign(j, j.cps[j.k]);
    j.next = j.cps[j.k + 1] || null;
    sfxCoin();
  },
  fourgon(j) {
    const v = j.van;
    if (!S.cars.includes(v)) return fail('💰 Le fourgon a filé. Raté.');
    j.x = v.x;
    j.y = v.y;
    if (v.hp < 40 || v.wreck) {
      v.ai = false;
      v.driver = false;
      for (let k = 0; k < 6; k++)
        spawnPickup(v.x + rand(-40, 40), v.y + rand(-40, 40), 'cash', ri(700, 1400));
      addWanted(1, 'Braquage de fourgon blindé ! Toutes les unités !', 4);
      toast("💰 Les convoyeurs s'enfuient : ramasse les sacs, vite !");
      S.vanT = VAN_COOLDOWN;
      S.jobs = (S.jobs || 0) + 1;
      S.job = null;
      obj('fourgon');
    } else if (j.t <= 0) fail('💰 Le fourgon est arrivé à la banque. Raté.');
  },
};

function updJob(dt) {
  if (S.vanT > 0) S.vanT -= dt;
  const j = S.job;
  if (!j || S.over) return;
  j.t -= dt;
  const P = pp();
  STEP[j.kind](j, P, hyp(j.x - P.x, j.y - P.y) < 45, dt);
}

export { RACE_STAKE, RACE_WIN, startJob, updJob };
