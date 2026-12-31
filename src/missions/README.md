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
  risk: 'faible', // 'faible' | 'moyen' | 'élevé' ('maximal' : la finale)
  coop: true, // équipe jusqu'à 4
  total: 3, // nombre d'étapes affichées
  first: 'charger', // tant qu'on y est, on peut rejoindre l'équipe
  setup(m) {}, // au lancement : créer les acteurs
  cleanup(m, issue, reason) {}, // à la fin, quelle qu'en soit l'issue (les acteurs sont retirés seuls)
  // job: false,           // la mission gère elle-même pl.job (GPS), comme le casse de la Joconde
  // place: 'docks',       // lieu partagé : deux histoires n'y jouent pas en même temps
  // locked: (pl) => null, // raison propre à la mission qui la rend indisponible (lieu fermé...), sans échec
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
      // checkpoint: true,    // point de reprise : après un échec, la mission repart d'ici (voir plus bas)
    },
  },
};
```

## Contexte `m`

- `m.pl` (meneur), `m.team` (joueurs, meneur inclus, à terre compris), `m.vars` (objet libre), `m.step`
- `m.next(clé)`, `m.fail(raison)`, `m.win({ bonus = 0, note, flags } = {})` ; après un échec ou une victoire, plus
  rien. `flags` : drapeaux posés dans `pl.story.flags` de toute l'équipe éligible (voir plus bas)
- `m.say(qui, texte)` : `qui` = id d'histoire ou `{ name, emoji, color }` ; répliques privées à l'équipe
- `m.sms(qui, texte)` : SMS (bannière et sonnerie du téléphone) ; `m.call(qui, [répliques])` : appel (sonnerie,
  répliques marquées « Appel ») ; les deux restent dans l'appli Messages
- `m.news(texte)` : flash radio écrit, en réplique à l'équipe ; simple message aux joueurs qui ne sont pas en
  mission, rien aux autres équipes (pas de quoi noyer leurs répliques)
- `m.choice(question, [{ id, label }], (m, id) => {}, { default, time })` : le meneur répond (3 réponses au plus :
  touches 1, 2, 3 et croix de la manette, les suivantes sont coupées), les équipiers voient la question ; avec
  `time` (images), l'option `default` (sinon la première) est prise seule à la fin du délai. Ignoré si un choix
  attend déjà
- `m.near(point, r)` : un équipier debout à moins de `r`
- `m.wanted(n, raison)`, `m.clearWanted()` (étoiles de l'équipe effacées, la police lâche l'affaire),
  `m.money(n)` (paie ou retrait du meneur)
- `m.lend(arme, munitions)` : arme prêtée à l'équipe (et à qui la rejoint), reprise à la fin quelle qu'en soit
  l'issue, jamais sauvegardée ; `m.give(arme, munitions)` : donnée pour de bon
- `m.dress(tenue)` : tenue prêtée (clé de `LOOKS`), rendue et jamais sauvegardée, comme les armes prêtées
- `m.carry('dossier' | 'toile' | 'mallette' | null)` : objet porté par le meneur, que tous les joueurs voient ; il
  passe au nouveau meneur
- `m.stats` : `{ shots, kills, civHits, wantedMax, damageTaken, alarm }`, tenues par le moteur depuis le début de
  la partie (tirs de l'équipe, ennemis abattus par elle, passants touchés, étoiles au plus haut, PV et armure
  perdus, gardien en alerte ou alarme du Louvre), pour réagir à la méthode
- `m.resume` : étape de reprise quand la partie reprend après un échec (sinon null), pour que `setup` ne recrée pas
  ce qui précède
- `m.startHeist()` (faux si refusé) et `m.heist()` -> `{ running, sold, quiet }` : le casse de la Joconde, qui ne
  paie pas lui-même pendant une mission
- Acteurs (`systems/actors.js`, retirés à la fin) : `m.foe`, `m.ally`, `m.walker`, `m.car`, `m.prop`, `m.get`,
  `m.alive`, `m.order`, `m.remove`, `m.spotted`, `m.blast`

Répliques hors mission (tutoriel...) : `say(pl, { name, emoji, color }, texte, kind)` de `missions/talk.js`, la
seule fonction qui numérote `pl.talk` ; une autre numérotation ferait perdre des répliques à l'interface.

### Fin de partie : `cleanup(m, issue, raison)`

`issue` : `'win'`, `'death'`, `'arrest'`, `'timeout'`, `'abort'`, `'disconnect'` (le dernier joueur est parti) ou
`'fail'` (`m.fail(raison)`). L'équipe est encore là : une réplique dite ici arrive (« Ah bah bravo. »). Les armes
prêtées sont reprises juste après, avant tout enregistrement.

### Drapeaux (`pl.story.flags`)

Valeurs simples (identifiant en minuscules, entier, booléen), relues par la finale et les répliques :

| Drapeau       | Posé par | Valeurs                              |
| ------------- | -------- | ------------------------------------ |
| `r1`          | R1       | `'discret'`, `'force'`               |
| `r2`, `toile` | R2       | méthode, toile rendue                |
| `josiane`     | J3       | `'parfaite'`, `'photos'`, `'claque'` |
| `gege`        | P3       | `'livre'`, `'sauve'`                 |
| `kevin`       | D2       | `'rallie'`, `'battu'`                |
| `contrat`     | finale   | `'brule'`, `'vendu'`                 |

### Point de reprise

Une étape `checkpoint: true` enregistre, en y entrant, l'étape et les variables simples de `m.vars` (booléens,
entiers, identifiants). Après un échec, le personnage relance la mission à cette étape : `m.resume` vaut sa clé,
`m.vars` est rendu, et son `enter` doit recréer ses acteurs. Le délai d'échec tient toujours, la prime est la même ;
la réussite efface le point de reprise. Un équipier dont l'histoire n'est pas débloquée n'en garde pas.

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
- Échec : toute l'équipe à terre (morts ou arrêtés en même temps), temps écoulé, déconnexion du seul joueur,
  abandon du meneur. Un meneur à terre ou déconnecté cède la place à un équipier debout ; un équipier à terre reste
  dans l'équipe et revient en réapparaissant.
- Lieu : `mission.place` ('docks'...) ; tant qu'une histoire y joue, une autre mission du même lieu est refusée
  (« Lieu occupé »).
- Délais : 3 min posées au lancement, 3 min après un échec, 10 min après une réussite (finale : 30). Une partie en
  cours est enregistrée comme un échec (rechargement, coupure, arrêt du serveur).
- Paie : meneur 100 %, équipiers 50 % (s'ils n'étaient pas en délai). Pleine prime et progression seulement pour qui
  c'est la prochaine mission d'une histoire débloquée ; sinon 40 % (finale : 15 000, sans le bonus de `m.win`).
- GPS et repère : `target` (via `pl.job`).

## Côté interface

`pl.mission`, `pl.talk` (`kind` : 'sms', 'call', 'news'), `pl.choice` (`wait` : pseudo du meneur qui choisit,
`time` : délai avant l'option par défaut), `pl.invite` (équipe à rejoindre ici), `pl.busy` (et `'@lieu'`),
`pl.carry` (aussi dans l'état public des joueurs en ligne) ; marqueurs et liste :
`missionMarkers(pl)` et `missionList(pl)` (`progress.js`) ; touche E : `missionSpot(pl)` (`systems/missions.js`).
Actions : `act('mission', { k: 'start' | 'join' | 'replay' | 'abort' | 'choose', id, n })` : `id` de mission
(`choose` : id de l'option et `n` de la question). `replay` renvoie `{ x, y, label }`, où poser le GPS.

## Tester

`tests/campagne.test.js` : une mission d'essai ajoutée à une histoire, jouée par `server/world.js` sans
navigateur. Voitures et passants créés pour une mission : `.mission = m` (jamais nettoyés par la ville).
