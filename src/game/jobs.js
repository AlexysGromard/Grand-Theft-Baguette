// Boulots : livraison du grec, VTC, convoyage sur commande, course de rue et fourgon blindé.
// Un seul boulot à la fois dans S.job ; x, y = prochaine destination (GPS, minimap, faisceau).
import { sfxCoin } from '../audio/audio.js';
import { S, player, pp } from '../core/state.js';
import { fmt, hyp, pick, rand, ri } from '../core/utils.js';
import { addWanted, exitCar } from '../entities/player.js';
import { MODELS, spawnTraffic } from '../entities/vehicles.js';
import { popText } from '../systems/effects.js';
import { convoyPay, courierPay, raceRoute, raceTime, vtcFare } from '../systems/jobs.js';
import { spawnPickup } from '../systems/pickups.js';
import { landBlocks, perimPos } from '../world/city.js';
import { findRoute } from '../world/gps.js';
import { HALF_ROAD, NB, RC, RING, SEG } from '../world/layout.js';
import { obj, toast } from './objectives.js';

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
const pay = (n, x, y, msg) => {
  player.money += n;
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

/** Lance un boulot ; renvoie le message de la boutique ('!...' = refusé, rien n'est payé). */
function startJob(kind) {
  if (S.job) return "!T'as déjà un boulot en cours.";
  const P = pp();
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
    const c = player.car;
    if (!c) return '!Il te faut une voiture, champion.';
    if (c.m.scooter) return '!Un client sur ton porte-bagages ? Non.';
    const q = spot(P, 400, 1100);
    if (!q) return '!Aucun client dans le coin.';
    S.job = { kind, icon: '🚕', label: 'VTC : va chercher le client', ...q, car: c, step: 0, t: 2 * MIN };
    return "Un client t'attend. Ne le fais pas trop attendre.";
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
    if (!player.car) return '!Viens avec un véhicule, champion.';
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
    const { stars, pay: n } = vtcFare(j.len, j.hp0 - c.hp);
    pay(n, j.x, j.y, `🚕 Course terminée : ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}, +${fmt(n)} €`);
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
    if (j.t <= 0)
      return fail(
        j.k ? '🐢 Trop lent ! Le rival empoche ta mise.' : "Tu n'es pas venu au départ : mise perdue.",
      );
    if (!near || !player.car) return;
    if (j.k === 0) {
      let len = 0;
      for (let k = 1; k < j.cps.length; k++)
        len += findRoute(j.cps[k - 1].x, j.cps[k - 1].y, j.cps[k].x, j.cps[k].y).len;
      j.t = raceTime(len);
      j.label = 'Course de rue';
      toast('🏁 Partez ! Passe par tous les carrefours avant la fin du chrono.');
    }
    j.k++;
    if (j.k === j.cps.length) {
      pay(RACE_WIN, j.x, j.y, `🏁 Gagné ! Tu empoches ${fmt(RACE_WIN)} €.`);
      obj('course');
      return;
    }
    Object.assign(j, j.cps[j.k]);
    j.label = `Course : ${j.k}/${j.cps.length - 1}`;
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
  STEP[j.kind](j, P, hyp(j.x - P.x, j.y - P.y) < 45);
}

export { RACE_STAKE, RACE_WIN, startJob, updJob };
