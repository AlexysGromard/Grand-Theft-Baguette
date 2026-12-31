// J3, le concours de la meilleure baguette : conduire Josiane à l'Opéra, semer PainPain et rattraper Théo,
// l'apprenti qui a échangé la baguette.
import { hyp } from '../../core/utils.js';
import {
  CURB,
  JE,
  JOSIANE_LOOK,
  VASSELIN,
  crossing,
  frontOf,
  grumble,
  holdWhileOnFoot,
  nearestDist,
  pincers,
  placeOf,
  shaken,
} from './common.js';
import { HALF_ROAD, LANE } from '../../world/layout.js';

const OPERA = frontOf('Opéra', 'S'); // le jury siège sur son trottoir sud
const JURY = { x: OPERA.x, y: OPERA.y };
const ARRIVE = 210;
const VAN_FAR = 750,
  SHOCK = 5; // PV que Josiane perd à chaque choc sur la route
const SPOT = 230, // plus près, Théo finit par remarquer qu'on le suit
  TAIL = 750, // plus loin, on ne le suit plus vraiment
  TAIL_T = 12 * 60,
  LOST = 1300;

const THEO = { name: 'Théo', emoji: '🧑‍🍳', color: '#d8c65a' };
const THEO_LOOK = { shirt: '#d8c65a', pants: '#f2f2f2', helmet: '#d8c65a' };
const WALK_LOOK = { shirt: '#d8c65a', pants: '#f2f2f2', hair: '#8b5a2b', hairStyle: 'court', size: 0.95 };

// sa planque à Oberkampf : le scooter s'arrête au bord, lui rentre, la baguette reste sur le pas de porte
const HIDE = frontOf('Oberkampf', 'W');
const DEN = {
  park: { x: HIDE.curb.x, y: HIDE.curb.y },
  sack: { x: HIDE.x + 2, y: HIDE.y + 2 },
  away: { x: HIDE.x + 2, y: HIDE.y + 230 },
};
const THEO_ROUTE = [crossing(3, 1), crossing(4, 2), DEN.park];
// il attend au bord de la rue, au sud de l'Opéra
const THEO_START = { x: OPERA.b.x1 - 80, y: OPERA.b.y1 + HALF_ROAD + LANE };

const josiane = (m) => m.get('josiane');
/** Josiane blessée : la mission s'arrête là. Vrai si c'est le cas. */
function hurt(m) {
  const j = josiane(m);
  if (j?.alive && j.hp >= 50) return false;
  m.vars.why = 'josiane';
  m.fail('Josiane est blessée. Elle ne te le pardonnera jamais.');
  return true;
}

/**
 * Josiane commente la conduite (chocs et vitesse, pas plus d'une remarque toutes les 6 s). En route, chaque choc la
 * blesse un peu : à la moitié de ses forces, c'est l'hôpital.
 */
function backseat(m, dt, rough = false) {
  const v = m.vars,
    c = m.pl.car,
    bumped = !!c && c === v.car && v.carHp - c.hp >= 3,
    j = josiane(m),
    aboard = !!c && j?.car === c;
  v.car = c;
  v.carHp = c ? c.hp : 0;
  if (v.shock > 0) v.shock -= dt;
  else if (rough && bumped && aboard) {
    v.shock = 90;
    const hp = j.hp - SHOCK;
    m.order('josiane', { hp });
    if (hp === 75) m.say('josiane', 'Aïe, mon dos ! Je tiens la baguette, pas la carrosserie !');
    if (hp === 55) m.say('josiane', 'Encore deux chocs comme ça et je finis à Sainte-Baguette !');
  }
  if (v.talk > 0) return void (v.talk -= dt);
  if (!aboard) return;
  const line = bumped
    ? [
        'Mes miches !',
        'C’est une voiture, pas un bélier !',
        'Tu as eu ton permis dans un paquet de farine ?',
      ][v.bumps++ % 3]
    : Math.abs(c.fwd) > 4.6
      ? ['Moins vite, j’ai la coiffure fragile !', 'Le feu était rouge. Enfin, orange foncé.'][v.fast++ % 2]
      : null;
  if (!line) return;
  v.talk = 6 * 60;
  m.say('josiane', line);
}

/** Celui qui a ramassé le sac ; s'il a quitté la partie, le meneur en hérite. */
const carrier = (m) => (m.team.includes(m.vars.carrier) ? m.vars.carrier : m.pl);

/** La baguette reprise s'abîme avec les chocs de celui qui la porte : voiture cabossée ou coups reçus. */
function crust(m) {
  const v = m.vars,
    pl = carrier(m),
    car = pl.car;
  if (pl !== v.carrier) Object.assign(v, { carrier: pl, holder: null, plHp: pl.hp });
  const hit =
    (car && v.holder === car ? Math.max(0, v.carHp2 - car.hp) * 0.8 : 0) + Math.max(0, v.plHp - pl.hp) * 0.5;
  v.holder = car;
  v.carHp2 = car ? car.hp : 0;
  v.plHp = pl.hp;
  if (hit <= 0) return false;
  v.bread -= hit / 100;
  if (v.bread > 0) return false;
  v.why = 'ecrasee';
  m.fail('La baguette est écrasée. C’est une chapelure, maintenant.');
  return true;
}

const breadGauge = (m) => ({ label: 'Baguette', value: Math.max(0, m.vars.bread) });

function gotBread(m, value, pl) {
  Object.assign(m.vars, { bread: value, carrier: pl, holder: null, carHp2: 0, plHp: pl.hp });
  m.remove('sac');
  m.say('josiane', 'Ma baguette ! La vraie ! Au jury, et pas un pli sur la croûte.');
  m.next('jury');
}

function vans(m, dt) {
  const v = m.vars;
  if (v.vans !== 'on') return;
  holdWhileOnFoot(m, ['fourgon1', 'fourgon2']);
  if (!m.alive('fourgon')) {
    v.vans = 'casses';
    m.say('josiane', 'Deux fourgons à la casse ! Leur surgelé va décongeler sur le trottoir.');
    return;
  }
  if (!shaken(m, ['fourgon1', 'fourgon2'], VAN_FAR, dt)) return;
  v.vans = 'semes';
  m.remove('fourgon1');
  m.remove('fourgon2');
  m.say('josiane', 'Semés ! Jean-Eudes doit être en train de décongeler de rage.');
}

/** Le verdict dépend de ce qu'on a fait : Théo suivi ou percuté, et la claque au maire. */
function present(m) {
  const v = m.vars,
    maire = m.get('maire');
  m.say(VASSELIN, 'Le jury a délibéré avant de goûter. Gagnant : PainPain, fierté de Paris Village !');
  let end = 'photos';
  if (maire && maire.hp < maire.maxHp) end = 'claque';
  else if (v.method === 'suivi' && v.bread >= 0.8) end = 'parfaite';
  if (end === 'claque') {
    m.say(VASSELIN, 'AÏE ! On frappe un élu ! ... Je... je vote Josiane. Par prudence.');
    m.say('josiane', 'Une claque démocratique. Ramasse ta coupe et on file !');
    m.wanted(1, 'Agression d’un élu en plein concours.');
  } else if (end === 'parfaite') {
    m.say('josiane', 'Goûtez avant, monsieur. Elle n’a pas une égratignure.');
    m.say(VASSELIN, 'Mmm... chaude, croustillante... Unanimité. Contre moi-même.');
  } else {
    m.say(VASSELIN, 'Et la vôtre est toute cabossée !');
    m.say(
      'josiane',
      'Cabossée mais fraîche. Tes photos de Saint-Ouen, elles, sont lisses. Regardez, le jury !',
    );
    m.say(VASSELIN, 'Ces palettes... C’est un montage ! Une... sculpture contemporaine !');
  }
  m.say(JE, 'PainPain n’oubliera pas. Enfin, pas avant sa date de péremption.');
  if (m.stats.civHits)
    m.say('josiane', 'Les passants que tu as renversés ne voteront pas pour nous la prochaine fois.');
  m.news('Concours de la baguette : Josiane sacrée à l’Opéra. Le maire Vasselin réfléchit à sa carrière.');
  m.win({
    note:
      v.method === 'percute'
        ? 'Théo est encore dans les vapes'
        : v.spooked
          ? 'Théo t’a vu venir, pas le jury'
          : 'Théo n’a rien vu venir',
    flags: { josiane: end },
  });
}

export default {
  id: 'j3',
  title: 'Le concours',
  pitch: 'Emmener Josiane et sa baguette au concours de l’Opéra, malgré PainPain.',
  reward: 6000,
  risk: 'moyen',
  coop: true,
  total: 4,
  first: 'monter',
  setup(m) {
    Object.assign(m.vars, {
      vans: null,
      away: 0,
      t: 0,
      talk: 0,
      bumps: 0,
      fast: 0,
      car: null,
      carHp: 0,
      shock: 0,
      nag: 0,
      susp: 0,
      lost: 0,
      tailed: 0,
      bread: 1,
      method: null,
    });
    m.car('clio', {
      model: 'clio',
      at: CURB,
      angle: CURB.a,
      mode: 'parked',
      driver: false,
      hp: 320, // coincé entre deux fourgons, on doit avoir le temps de reculer
      color: '#f3e2c3',
    });
    m.ally('josiane', { at: { x: CURB.x - 34, y: CURB.y + 42 }, look: JOSIANE_LOOK, hp: 100 });
    m.say('josiane', 'Le jury ferme à midi ! Toi, tu conduis. Moi, je tiens la baguette. Et je commente.');
  },
  steps: {
    monter: {
      n: 1,
      time: 4 * 60 * 60,
      text: 'Fais monter Josiane dans la voiture',
      hint: 'Monte dans la Clio (F) et attends-la : elle grimpe à côté de toi.',
      target: (m) => ({ ...(m.get('clio') || CURB), label: 'Clio de Josiane' }),
      update(m) {
        if (hurt(m)) return;
        const c = josiane(m)?.car;
        if (c && c === m.pl.car) m.next('route');
      },
    },
    route: {
      n: 2,
      time: 4 * 60 * 60,
      text: (m) => (m.vars.vans === 'on' ? 'Sème les fourgons PainPain' : 'Conduis Josiane à l’Opéra'),
      hint: (m) =>
        m.vars.vans === 'on'
          ? 'Chaque choc secoue Josiane. Sème-les avant le jury : accélère et tourne souvent.'
          : 'Chaque choc secoue Josiane. Le jury attend côté sud de l’Opéra.',
      target: () => ({ ...JURY, label: 'Jury, Opéra' }),
      gauge: (m) => ({ label: 'Josiane', value: Math.max(0, ((josiane(m)?.hp ?? 100) - 50) / 50) }),
      update(m, dt) {
        const v = m.vars;
        backseat(m, dt, true);
        if (hurt(m)) return;
        vans(m, dt);
        if (!v.vans && m.pl.car && (v.t += dt) > 2 * 60) {
          v.vans = 'on';
          pincers(placeOf(m.pl), JURY).forEach((at, i) =>
            m.car(`fourgon${i + 1}`, {
              model: 'trafic',
              at,
              angle: at.a,
              mode: 'chase',
              speed: 70,
              hp: 120,
              color: '#7fc7e0',
            }),
          );
          m.say('josiane', 'Deux fourgons PainPain ! Ils veulent nous mettre en sachet ! Sème-les !');
          m.news('Course-poursuite entre des fourgons de surgelés et une boulangère en route pour l’Opéra.');
        }
        const j = josiane(m);
        if (!j || nearestDist(m, JURY) >= ARRIVE || hyp(j.x - JURY.x, j.y - JURY.y) >= ARRIVE + 90) return;
        if (v.vans !== 'on') return v.vans && m.next('theo');
        if ((v.nag -= dt) > 0) return;
        v.nag = 8 * 60;
        m.say('josiane', 'Pas avec eux au train ! Ils vont aplatir le buffet. Sème-les d’abord.');
      },
    },
    theo: {
      n: 3,
      time: 150 * 60,
      text: (m) =>
        m.vars.susp > 0.99 ? 'Percute Théo avant qu’il s’échappe' : 'Suis Théo ou fais-le tomber',
      hint: 'De loin, sans le lâcher, il te mène à sa planque. De près, percute-le, tire ou cogne.',
      target: (m) => ({ ...(m.get('theo') || DEN.park), label: 'Théo' }),
      gauge: (m) => ({ label: 'Méfiance de Théo', value: Math.min(1, m.vars.susp) }),
      enter(m) {
        for (const k of ['fourgon1', 'fourgon2']) m.remove(k);
        m.vars.vans = 'finis';
        m.car('theo', {
          model: 'scooter',
          at: THEO_START,
          angle: 0,
          mode: 'route',
          route: THEO_ROUTE,
          speed: 40,
          hp: 30,
          color: '#d8c65a',
          rider: THEO_LOOK,
        });
        m.say('josiane', 'NON ! Elle est surgelée ! Quelqu’un a échangé ma baguette !');
        m.sms(THEO, 'Désolé, patronne ! PainPain paie en RTT !');
        m.say('josiane', 'Théo ! Mon apprenti ! Rattrape-moi ce petit levain traître !');
      },
      update(m, dt) {
        if (hurt(m)) return;
        const v = m.vars,
          t = m.get('theo');
        if (!t) return;
        if (!t.alive) {
          v.method = 'percute';
          m.prop('sac', { at: { x: t.x, y: t.y }, kind: 'briefcase', hp: 1e6 });
          m.say(THEO, 'Aïe... Ma clavicule... Et mes RTT...');
          m.next('reprendre');
          return;
        }
        if (t.arrived) {
          v.method = v.tailed >= TAIL_T ? 'suivi' : 'perdu';
          if (v.method === 'perdu')
            m.say(
              'josiane',
              'Personne au train ? Il a eu le temps de s’asseoir dessus ! Ramasse ce qu’il en reste.',
            );
          m.remove('theo');
          m.walker('theo_pied', { at: DEN.park, path: [DEN.sack, DEN.away], speed: 0.9, look: WALK_LOOK });
          m.prop('sac', { at: DEN.sack, kind: 'briefcase', hp: 1e6 });
          if (v.susp >= 1)
            m.foe('garde', {
              at: { x: DEN.sack.x, y: DEN.sack.y - 70 },
              weapon: 'bat',
              hp: 60,
              say: ['Théo m’a prévenu !'],
            });
          m.next('reprendre');
          return;
        }
        const d = nearestDist(m, t);
        if (d < TAIL) v.tailed += dt;
        v.susp = v.susp >= 1 ? 1 : Math.max(0, v.susp + (d < SPOT ? dt / 200 : -dt / 400));
        if (v.susp >= 1 && !v.spooked) {
          v.spooked = true;
          m.order('theo', { speed: 62 });
          m.say(THEO, 'Vous me suivez ?! J’accélère ! J’ai un copain à la planque !');
        }
        v.lost = d > LOST ? v.lost + dt : 0;
        if (v.lost > 10 * 60) {
          v.why = 'theo';
          m.fail('Théo s’est volatilisé avec la baguette.');
        }
      },
    },
    reprendre: {
      n: 3,
      time: 120 * 60,
      text: 'Reprends la baguette',
      hint: (m) =>
        m.get('theo_pied') ? 'Attends qu’il s’éloigne, puis ramasse-la.' : 'À pied, maintiens E sur le sac.',
      target: (m) => ({ ...(m.get('sac') || DEN.sack), label: 'La baguette' }),
      update(m) {
        if (hurt(m)) return;
        const w = m.get('theo_pied');
        if (w?.arrived) m.remove('theo_pied');
      },
      use: {
        at: (m) => {
          const w = m.get('theo_pied'),
            s = m.get('sac');
          return s && !(w?.alive && hyp(w.x - s.x, w.y - s.y) < 120) ? { x: s.x, y: s.y } : null;
        },
        r: 40,
        hold: 60,
        hint: 'E - Récupérer la baguette',
        do(m, who) {
          gotBread(m, m.vars.method === 'suivi' ? 1 : 0.7, who);
        },
      },
    },
    jury: {
      n: 4,
      time: 150 * 60,
      text: 'Apporte la baguette au jury avant la clôture',
      hint: 'Avec Josiane, maintiens E. Ou commence par une claque au maire.',
      target: () => ({ ...JURY, label: 'Jury, Opéra' }),
      gauge: breadGauge,
      enter(m) {
        const looks = [
          ['maire', 0, { shirt: '#2b2b2b', pants: '#2b2b2b', hair: '#ccc', hairStyle: 'court' }],
          ['jure1', -30, { shirt: '#7d1f2b', pants: '#333', hairStyle: 'long' }],
          ['jure2', 30, { shirt: '#1f3a68', pants: '#333', hairStyle: 'chauve' }],
        ];
        for (const [k, dx, look] of looks) m.walker(k, { at: { x: JURY.x + dx, y: JURY.y - 8 }, look });
      },
      update(m, dt) {
        if (hurt(m) || crust(m)) return;
        backseat(m, dt);
      },
      use: {
        at: () => JURY,
        r: 45,
        hold: 60,
        hint: 'E - Présenter la baguette',
        do(m, who) {
          const j = josiane(m);
          if (who !== carrier(m))
            return m.say('josiane', `Et la baguette ? C’est ${carrier(m).name} qui l’a !`);
          if (!j || hyp(j.x - JURY.x, j.y - JURY.y) > 260)
            return m.say('josiane', 'Et la boulangère, on la laisse dans la voiture ? Attends-moi !');
          present(m);
        },
      },
    },
  },
  cleanup(m, issue) {
    grumble(m, issue, {
      josiane: 'Aïe... Le concours attendra. L’hôpital aussi, mais moins.',
      ecrasee:
        'Écrasée ! Douze heures de levain pour finir en chapelure. Je ne te parle plus. Jusqu’à demain.',
      theo: 'Théo est parti avec ma baguette et mes secrets. Reviens, on le retrouvera.',
      timeout: 'Trop tard, le jury a fermé. PainPain a gagné... par forfait. On remet ça.',
    });
  },
};
