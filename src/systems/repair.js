// La ville se répare loin des joueurs : le mobilier renversé est remis debout et les voitures garées
// retrouvent leur place. Tout se passe hors de la zone que chaque joueur reçoit du serveur (net/snapshot.js) :
// personne ne voit un objet réapparaître sous ses yeux.
import { S, posOf } from '../core/state.js';
import { hyp } from '../core/utils.js';
import { makeCar } from '../entities/vehicles.js';
import { repairProp } from '../world/props.js';

// au-delà du rayon envoyé à chaque joueur (VIEW, 1400), avec de la marge
const FAR = 1800;
const EVERY = 120; // deux secondes : rien ne presse, on ne fait le tour qu'à ce rythme
// une voiture qui stationne sur la place empêche d'y remettre la voiture d'origine
const CLEAR = 60;
let wait = 0;

const farFromAll = (x, y) =>
  S.players.every((pl) => {
    const P = posOf(pl);
    return hyp(P.x - x, P.y - y) > FAR;
  });

/** Places de stationnement d'origine : on retient chaque voiture garée au lancement de la ville. */
function rememberParking() {
  S.parking = S.cars
    .filter((c) => c.parked)
    .map((c) => ({
      x: c.x,
      y: c.y,
      a: c.a,
      model: c.model,
      color: c.color,
      locked: c.locked,
      sig: c.sig,
      car: c,
    }));
}

function repairProps() {
  const left = S.broken.filter((p) => !farFromAll(p.x, p.y));
  if (left.length === S.broken.length) return;
  for (const p of S.broken) if (!left.includes(p)) repairProp(p);
  S.broken = left;
  S.propsV++;
}

// la voiture de la place est-elle là, intacte et à sa place ?
const inPlace = (s, c, cars) =>
  cars.has(c) &&
  c.parked &&
  !c.wreck &&
  !c.player &&
  !c.burning &&
  c.hp >= 100 &&
  hyp(c.x - s.x, c.y - s.y) < 2;

function repairParking() {
  const cars = new Set(S.cars);
  for (const s of S.parking) {
    const c = s.car;
    if (inPlace(s, c, cars) || !farFromAll(s.x, s.y)) continue;
    // abîmée ou déplacée mais toujours garée, loin de tous : on la remplace par une neuve
    if (cars.has(c) && !c.player && farFromAll(c.x, c.y)) c.remove = true;
    // sinon elle n'est plus celle de la place : une voiture abandonnée comme une autre
    else if (c) c.parked = false;
    if (S.cars.some((o) => !o.remove && hyp(o.x - s.x, o.y - s.y) < CLEAR)) continue;
    const n = makeCar(s.model, s.x, s.y, s.a, s.color);
    Object.assign(n, { parked: true, locked: s.locked, sig: s.sig });
    S.cars.push(n);
    s.car = n;
  }
}

function updRepair(dt) {
  wait -= dt;
  if (wait > 0) return;
  wait = EVERY;
  repairProps();
  repairParking();
}

export { FAR as REPAIR_FAR, rememberParking, updRepair };
