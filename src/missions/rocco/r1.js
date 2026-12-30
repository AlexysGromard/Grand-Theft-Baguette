// R1 « Le Sourire » : le casse de la Joconde (systems/heist.js) lancé par Rocco. La mission suit pl.heist et le
// raconte ; gardiens, lasers, échecs, délai du musée et GPS restent ceux du casse.
import { NIGHT, PAY, QUIET_BONUS, RUN } from '../../world/louvreHeist.js';
import { inLouvre } from '../../world/louvre.js';

/** Temps restant du casse, en « 4:05 ». */
const left = (pl) => {
  const s = Math.max(0, Math.ceil((pl.job?.t || 0) / 60));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const target = (label) => (m) => m.pl.job && { x: m.pl.job.x, y: m.pl.job.y, label };

/** L'étape affichée d'après l'état du casse. */
function stepOf(pl) {
  const h = pl.heist;
  if (h.step === RUN) return 'livrer';
  if (h.step === NIGHT) return h.art ? 'sortir' : 'decrocher';
  return !pl.car && inLouvre(pl.x, pl.y) ? 'cacher' : 'entrer';
}

const LINES = {
  cacher:
    'Vous êtes dedans. Admirez deux toiles, pour la forme, puis filez dans la réserve. Personne ne regarde la réserve.',
  decrocher: 'Trois gardiens de nuit. Ils sont fatigués, ils ont des enfants. Ne les réveillez pas.',
  livrer: (h) =>
    h.alarm
      ? 'Courez. Oubliez tout ce que j’ai dit sur la marche à pied. Le quai bas, rive gauche, la péniche.'
      : 'Marchez. Un Parisien qui court, on lui demande ses papiers. Quai bas, rive gauche, la péniche.',
};

function follow(m) {
  const { running, sold, quiet } = m.heist();
  if (sold) return finish(m, quiet);
  if (!running) return m.fail('Le coup est raté.');
  const h = m.pl.heist;
  if (h.alarm && !m.vars.alarm) {
    m.vars.alarm = true;
    m.say('rocco', 'Ah. Ce bruit n’était pas prévu. Enfin, pas par moi.');
    m.news('Alarme au Louvre : la Joconde garde le sourire, pas le directeur.');
  }
  if (h.art && !m.vars.art) {
    m.vars.art = true;
    if (!h.alarm) m.say('rocco', 'Magnifique. Tenez-la droite, elle a le mal de mer.');
  }
  const key = stepOf(m.pl);
  if (key !== m.step) m.next(key);
}

/** La réaction à la méthode : le silence, le vacarme, et les dégâts en plus. */
function finish(m, quiet) {
  const { civHits, wantedMax } = m.stats;
  m.say(
    'rocco',
    quiet
      ? 'Sans un bruit. J’en pleurerais, si je savais pleurer gratuitement.'
      : 'Tout Paris est au courant. Le prix ne change pas, ma considération, un peu.',
  );
  if (civHits) m.say('rocco', 'Vous avez bousculé du public. Le Louvre vous enverra la note, pas moi.');
  else if (wantedMax >= 4) m.say('rocco', 'Quatre étoiles pour 53 centimètres de peinture. Du grand art.');
  m.news(
    quiet
      ? 'Le Louvre découvre un mur vide et parle d’un « prêt non prévu ».'
      : 'La Joconde enlevée dans un vacarme : « on a tout entendu », disent les voisins.',
  );
  m.win({
    bonus: quiet ? QUIET_BONUS : 0,
    flags: { r1: quiet ? 'discret' : 'force' },
    note: quiet ? 'Prime de discrétion comprise' : '',
  });
}

// selon la fin de la partie (cleanup)
const FAILED = {
  death: 'Mort pour un sourire. Je garderai votre part, en souvenir.',
  arrest: 'Arrêté ? Si on vous demande, je vends des parapluies.',
  timeout: 'J’ai attendu, j’ai vieilli, je suis parti. Repassez.',
  abort: 'Je ne vous connais pas. Je ne vous ai jamais connu. Repassez dans trois minutes.',
  fail: 'La toile retourne au mur. Moi, au café.',
};

const step = (n, key, text, hint, label, extra = {}) => ({
  n,
  text,
  hint,
  target: target(label),
  enter(m) {
    const line = LINES[key];
    if (!line || m.vars[key]) return;
    m.vars[key] = true;
    m.say('rocco', typeof line === 'function' ? line(m.pl.heist) : line);
  },
  update: follow,
  ...extra,
});

export default {
  id: 'r1',
  title: 'Le Sourire',
  pitch: 'Un petit format au Louvre, un receleur sur la Seine. Rocco reste dehors, évidemment.',
  reward: PAY,
  risk: 'élevé',
  coop: false,
  total: 5,
  first: 'entrer',
  place: 'louvre',
  job: false, // le casse pose lui-même le GPS (pl.job)
  // le musée peut rester fermé plus longtemps que le délai de la mission : autant le dire avant
  locked: (pl) =>
    pl.louvreT > (pl.story.cd.r1 || 0) ? `Le Louvre rouvre dans ${Math.ceil(pl.louvreT / 3600)} min` : null,
  setup(m) {
    m.startHeist();
    m.say(
      'rocco',
      'Bonsoir. Ou bonjour, je ne juge pas. 53 centimètres, elle sourit, 25 000 euros. Entrez comme tout le monde.',
    );
  },
  cleanup(m, issue) {
    if (FAILED[issue]) m.say('rocco', FAILED[issue]);
  },
  steps: {
    entrer: step(
      1,
      'entrer',
      'Entre au Louvre en visiteur',
      (m) => `Par la grande pyramide, à pied. Le musée ferme quand tu te caches (${left(m.pl)})`,
      'La pyramide',
    ),
    cacher: step(
      2,
      'cacher',
      'Cache-toi dans la réserve',
      (m) => `Au fond du couloir : E - Se cacher jusqu'à la fermeture (${left(m.pl)})`,
      'La réserve',
    ),
    decrocher: step(
      3,
      'decrocher',
      (m) => (m.pl.heist?.take > 0 ? 'Ne bouge pas, tu la décroches' : 'Décroche la Joconde'),
      (m) => `Évite les lampes et les lasers. E - Couper les lasers, puis E - Décrocher (${left(m.pl)})`,
      'La Joconde',
      { gauge: (m) => (m.pl.heist?.alarm ? null : { label: 'Repéré', value: (m.pl.heist?.sus || 0) / 100 }) },
    ),
    sortir: step(
      4,
      'sortir',
      'Sors du musée avec la toile',
      (m) =>
        m.pl.heist?.alarm
          ? `Par le quai ou la pyramide, n'importe où, vite (${left(m.pl)})`
          : `Par la porte de service, sans courir (${left(m.pl)})`,
      'La sortie',
      { gauge: (m) => (m.pl.heist?.alarm ? null : { label: 'Repéré', value: (m.pl.heist?.sus || 0) / 100 }) },
    ),
    livrer: step(
      5,
      'livrer',
      'Porte-la au receleur',
      (m) => `Rive gauche, près du Garigliano : descends par la rampe et finis à pied (${left(m.pl)})`,
      'Le receleur',
    ),
  },
};
