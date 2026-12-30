# Écrire une mission

La campagne tourne dans la simulation (solo et serveur) : ni DOM, ni three.js, ni `audio/`, ni `ui/`. Hasard par
`rnd`, `rand`, `pick` (`core/utils.js`), temps multiplié par `dt` (images à 60 Hz). Commentaires en ASCII.

## Fichiers

Une histoire par dossier : `missions/<histoire>/index.js`, et un fichier par mission à côté (`j1.js`, `p1.js`...).
Imports purs seulement (`world/`, `core/utils.js`) : pas de `systems/` ni d'`entities/`, sinon cycle de
chargement. Tout ce qui agit sur le jeu passe par le contexte `m`.

```js
// histoire (index.js), déjà en place : il suffit de remplir `missions`, dans l'ordre
export default { id: 'josiane', name: 'Josiane', emoji: '🥖', color: '#e8862b',
  at: { x, y },            // personnage, sur un trottoir
  look: {...},             // apparence (PED_LOOK) ; null : pas de personnage dans la rue
  barks: ['...'],          // ce qu'il lance aux passants
  unlock: (done) => true,  // done = { j1: true, ... }
  lockedText: '',          // raison affichée tant que unlock est faux
  missions: [j1, j2, j3] };
```

```js
// mission (j1.js)
export default {
  id: 'j1',
  title: 'La fournée de 6 h',
  pitch: 'une phrase',
  reward: 900,
  risk: 'faible', // 'faible' | 'moyen' | 'élevé'
  coop: true, // équipe jusqu'à 4
  total: 3, // nombre d'étapes affichées
  first: 'charger', // tant qu'on y est, on peut rejoindre l'équipe
  setup(m) {}, // au lancement : créer les acteurs
  cleanup(m) {}, // à la fin, quel qu'en soit le résultat (les acteurs sont retirés seuls)
  // job: false,           // la mission gère elle-même pl.job (GPS), comme le casse de la Joconde
  steps: {
    charger: {
      n: 1,
      text: 'Charge la mobylette', // ou (m) => texte. Un verbe d'action
      hint: 'E - Charger les baguettes', // ou (m) => texte
      target: (m) => ({ x, y, label: 'Boulangerie' }), // destination affichée et GPS, ou null
      time: 4 * 60 * 60, // facultatif : échec à zéro
      enter(m) {},
      update(m, dt) {}, // rien, m.next('clé'), m.fail('raison') ou m.win()
      use: { at: (m) => ({ x, y }), hint: 'E - Charger', hold: 90, do: (m, pl) => m.next('livrer') }, // E maintenue (r : 30)
      gauge: (m) => ({ label: 'Repéré', value: m.spotted('garde') }), // facultatif, ou null
    },
  },
};
```

## Contexte `m`

- `m.pl` (meneur), `m.team` (joueurs, meneur inclus), `m.vars` (objet libre), `m.step`
- `m.next(clé)`, `m.fail(raison)`, `m.win({ bonus = 0, note } = {})` ; après un échec ou une victoire, plus rien
- `m.say(qui, texte)` : `qui` = id d'histoire ou `{ name, emoji, color }` ; répliques privées à l'équipe
- `m.choice(question, [{ id, label }], (m, id) => {})` : au meneur ; ignoré si un choix attend déjà
- `m.near(point, r)` : un équipier à moins de `r`
- `m.wanted(n, raison)`, `m.news(texte)` (flash à toute la partie), `m.money(n)` (paie ou retrait du meneur)
- `m.startHeist()` (faux si refusé) et `m.heist()` -> `{ running, sold, quiet }` : le casse de la Joconde, qui ne
  paie pas lui-même pendant une mission
- Acteurs (`systems/actors.js`, retirés à la fin) : `m.foe`, `m.ally`, `m.walker`, `m.car`, `m.prop`, `m.get`,
  `m.alive`, `m.order`, `m.remove`, `m.spotted`, `m.blast`

## Acteurs

```js
m.foe('gros1', { at, weapon: 'bat', hp: 80, look: { shirt: '#c0392b' } }); // 'fists'|'bat'|'pistol'|'shotgun'|'rifle'
m.foe('vigile', { at, guard: { path: [a, b], range: 200, fov: 70, disguise: 'bleu' } }); // n'attaque que vu
m.ally('gege', { at, look }); // suit le meneur, monte et descend de son véhicule
m.walker('inspectrice', { at, path, speed: 0.8, wary: true }); // se retourne de temps en temps
m.car('c5', { model: 'c5', at, angle: 0, route: [p1, p2], speed: 50 }); // 'parked'|'route'|'chase'|'flee'
m.prop('froid', { at, kind: 'coldunit' }); // crate, palette, coldunit, briefcase, mortar, cashbox
m.order('c5', { mode: 'flee' }); // aussi : route, speed, target, stop ; piétons : go, path, follow, attack
```

- Vitesses : km/h pour les véhicules, unités par image pour les piétons (un passant ~0,6, le joueur 2,1).
- Options en plus : `say` (répliques), `wanted` (étoiles s'il meurt), `boat` et `offset` (tireur sur un bateau),
  `crew: [{ weapon }]` (équipage d'un véhicule, qui descend près de l'équipe), `marker` ('foe', 'target', false...).
- `m.spotted(préfixe)` : jauge (0 à 1) des gardiens et passants sur leurs gardes ; `m.alive(préfixe)` compte.
- Les ennemis visent l'équipe, ses protégés et qui les attaque ; morts, ils ne laissent rien. Aucun joueur ne
  blesse un protégé. Un deux-roues touché (baguette comprise) couche son pilote : `alive` devient faux.
- Un protégé avec `weapon` (hors `'fists'`) riposte contre les ennemis en alerte, sans quitter sa consigne.
- Plafond : 48 acteurs vivants par partie (au-delà, la création renvoie `null`) ; les autres parties ne comptent
  pas.

## Ce que le moteur fait seul

- Lancement à pied, E près du personnage, sans étoiles ni boulot ; une partie par histoire à la fois.
- Échec : mort ou arrestation du meneur, temps écoulé, déconnexion du seul joueur, abandon. Un équipier mort ou
  arrêté quitte l'équipe ; un meneur déconnecté cède la place.
- Délais : 3 min posées au lancement, 3 min après un échec, 10 min après une réussite (finale : 30). Une partie en
  cours est enregistrée comme un échec (rechargement, coupure, arrêt du serveur).
- Paie : meneur 100 %, équipiers 50 % (s'ils n'étaient pas en délai). Pleine prime et progression seulement pour qui
  c'est la prochaine mission d'une histoire débloquée ; sinon 40 % (finale : 15 000).
- GPS et repère : `target` (via `pl.job`).

## Côté interface

`pl.mission`, `pl.talk`, `pl.choice`, `pl.invite` (équipe à rejoindre ici), `pl.busy` ; marqueurs et liste :
`missionMarkers(pl)` et `missionList(pl)` (`progress.js`) ; touche E : `missionSpot(pl)` (`systems/missions.js`).
Actions : `act('mission', { k: 'start' | 'join' | 'replay' | 'abort' | 'choose', id, n })` : `id` de mission
(`choose` : id de l'option et `n` de la question). `replay` renvoie `{ x, y, label }`, où poser le GPS.

## Tester

`tests/campagne.test.js` : une mission d'essai ajoutée à une histoire, jouée par `server/world.js` sans
navigateur. Voitures et passants créés pour une mission : `.mission = m` (jamais nettoyés par la ville).
