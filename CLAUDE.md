# Grand Theft Baguette

Jeu d'action parodique dans un Paris en 3D, dans le navigateur. JavaScript (ES modules, pas de TypeScript),
Vite, three.js et postprocessing. Aucun backend : site statique déployé sur un VPS.

Workflow d'équipe, format des commits et style : @CONTRIBUTING.md

## Commandes

- `npm run dev` : serveur de dev (port 5173, souvent déjà lancé par l'utilisateur : ne pas le tuer)
- `npm run check` : lint + format + tests. Doit passer avant de rendre la main.
- `npm test` : Vitest (tests de logique pure dans `tests/`)
- `npm run build` : build de prod dans `dist/` (la CI vérifie la présence de la CSP)
- `npm run test:prod` : site, serveur de jeu et nginx en conteneurs comme sur le VPS (http://localhost:8088) ;
  `npm run test:prod -- stop` pour arrêter
- `npm run captures -- --out=<dossier>` : captures et mesures GPU reproductibles du rendu (Playwright, `tools/captures/`),
  dans `captures/` (ignoré par git). `--places=tout` ajoute les vues de détail ; à comparer avant et après tout
  changement graphique. Navigateur à installer une fois : `npx playwright install chromium --no-shell`
- `npm run essai` : joue une mission par script dans le navigateur, en solo et à deux en ligne
  (`tools/missions/README.md`)
- Commandes projet : `/issue`, `/issue-start <n>`, `/commit`, `/pr`, `/check`, `/release`

## Carte du code (`src/`)

- `boot.js` : premier fichier chargé, il montre l'écran de chargement (`ui/loader.js`) puis importe `main.js`. La ville se
  construit par morceaux (`await pause()` dans `city3d.js`, `breathe()` de `core/loading.js`) : pas de long calcul d'un bloc
  au chargement. Une étape longue de plus = une part dans `WEIGHTS`. Images lues hors de la page : `render/three/pixels.js`
- `core/` : état global (`state.js`), réglages, utilitaires (`mulberry` pour l'aléatoire déterministe)
- `world/` : la ville. **Modules purs** (ni DOM ni three.js) donc testables : `layout.js` (dimensions),
  `city.js` (blocs, solides), `places.js` (boutiques), `props.js` (mobilier), `navigation.js`, `gps.js`,
  `quais.js` et `berges.js` (quais bas, accès et guinguettes), `notredame.js` et `louvre.js` (monuments qui se visitent,
  hors carte : plan, murs, portes ; leurs portes et visiteurs passent par `systems/venues.js`)
- Vol de la Joconde : règles dans `systems/heist.js` (un voleur à la fois, `S.thief`), lasers et regard des gardiens
  dans `world/louvreHeist.js` (pur), rendu dans `render/three/heist3d.js`
- `entities/` : joueur, piétons, véhicules, police. Conduite : réglages communs dans `TUNE`
  (`carPhysics.js`), caractère de chaque véhicule dans `MODELS` (`vehicles.js`), son dans `audio/engineSound.js`.
  Hauteur : `jump.js` (saut, `feetOf` donne l'altitude des pieds) et `systems/ballistics.js` (tirs)
- `systems/` : effets, ramassables, livraisons, boutiques (catalogue et achats ; l'interface est dans `ui/shop.js`), pigeons, bateaux
- Sac : aliments, limites, geste et effets dans `systems/inventory.js` (objet en main `pl.held`, formes dans
  `render/three/weapons.js`) ; tutoriel « Premier jour à Paname » dans `systems/tutorial.js`
- Achats qui se voient : gestes (enveloppe, grattage, verre levé, java) dans `systems/emotes.js`, stand des Restos
  dans `systems/restos.js`, stand et péage des gilets jaunes dessinés par `render/three/scenes3d.js`
- `game/` : boucle de mise à jour, vues et caméra, sauvegarde, messages et radars
- `ui/` : menus, boutique, roue d'armes et de radio, minimap, grande carte, pointer lock
- Campagne à l'écran : `render/missionHud.js` (panneau d'étape, repères, répliques, choix), `ui/story.js` (lit
  `pl.mission`, envoie les actions), `ui/missionView.js` (pur, testé), `ui/missionMap.js` (grande carte),
  `render/three/mission3d.js` (colonne de lumière et halos, un seul appel de dessin)
- Entrées : `input.js` (clavier, souris) et `gamepad.js` (manette, lue à chaque image ; lecture et noms des boutons,
  purs, dans `core/pad.js` ; menus dans `ui/padMenu.js`). Un texte qui cite une touche passe par `keyName`, par
  `padText` s'il vient de la simulation, ou par l'attribut `data-pad` dans `index.html`
- `render/three/` : scène 3D. `city3d.js` construit le décor statique puis le fusionne (`staticMerge.js`) ;
  `instancing.js` gère les pools d'objets dynamiques ; `entities3d.js` les place à chaque image
- `net/` : multijoueur. En ligne, le serveur fait tourner la simulation pour tous ; chaque navigateur ne calcule
  que les déplacements de son joueur (à pied, en voiture), que le serveur vérifie. Modules purs partagés avec le
  serveur : `protocol.js` (messages des joueurs), `snapshot.js` (la ville autour de chacun, en différences),
  `personal.js` (vie, argent, étoiles... du joueur), `fx.js` (tirs, sons, effets proches). Côté navigateur :
  `mirror.js` reconstruit la ville reçue dans `S` et l'interpole, `client.js` gère la connexion, `interp.js`
  lisse les autres joueurs. Tout ce qui vient du réseau passe par les fonctions `read...` avant usage
- `server/` (hors `src/`) : serveur de jeu Colyseus, avec son propre `package.json` (Node 22+). `world.js` fait
  tourner la ville et juge ce qu'envoient les navigateurs, `room.js` reçoit et répond. `npm run server`,
  `npm run bot` pour de faux joueurs. En production : `docker-compose.yml` à la racine, déployé par la CI avec
  `src/` et `server/*.js` (sauf `bot.js`) : un fichier ailleurs devra être ajouté au job `deploy` et à `.dockerignore`
- `audio/` : sons synthétisés et radio. Textes et voix de la radio et du GPS dans `radioScript.js` ; les voix sont
  des mp3 pré-générés (`public/voice/`) : après une modif de texte, `npm run voices` (Mac Apple Silicon, uv, ffmpeg)

## Règles du projet

- **Commentaires** : en français, sobres, au clavier. Interdits dans les commentaires : tirets longs ou
  demi-cadratins, flèches Unicode, `…`, `≈`, `×`, guillemets anglais courbes, emojis. Utiliser `-`, `->`,
  `...`, `~`, `x`. Les emojis restent permis dans les **chaînes du jeu** (boutique, toasts). Vérifié par la
  règle ESLint `local/no-ai-chars` (`tools/eslint-no-ai-chars.js`).
- Pas de commentaire qui paraphrase le code, pas de bannière décorative, pas de JSDoc systématique.
- Textes affichés au joueur en français ; identifiants en anglais.
- Les dimensions viennent de `world/layout.js` (1 m ~ 14 unités, `KMH` pour les vitesses). Ne pas
  coder de tailles de rue ou de trottoir en dur.
- Hauteurs : 0 est la rue, les quais bas sont à `LOW_Y`. Donner un `top` à tout obstacle qu'on peut enjamber ou
  survoler d'un tir ; sans `top`, il monte jusqu'au ciel.
- Décor statique : l'ajouter dans `city3d.js` (ou un module appelé avant la fusion) ; il sera fusionné
  automatiquement. Objets mobiles ou nombreux : passer par les pools d'`instancing.js`, jamais un `Mesh` par objet.
- Budget GPU : environ 150 appels de dessin (overlay F3). Vérifier après tout ajout graphique.
- Tout obstacle placé sur un trottoir doit laisser passer les piétons (test « aucun obstacle ne coupe le
  chemin des passants »). Le placement aléatoire utilise une graine dédiée pour ne pas changer le reste de la carte.
- Sécurité : aucune ressource externe (CSP stricte injectée au build, polices auto-hébergées) ; toute
  donnée lue depuis `localStorage` passe par la validation de `saveFormat.js`.
- `three` est figé en 0.187.0 car `postprocessing` exige `<0.188`. Ne pas le mettre à jour seul.

- **Simulation sans navigateur** (`entities/`, `systems/`, `game/update.js`, `game/objectives.js`) : ni DOM, ni
  three.js, ni `audio/`, ni `ui/` (vérifié par `tests/simulation.test.js`, qui la fait tourner dans Node). Les sons
  passent par `core/sfx.js`, le reste par `emit` (`core/events.js`) ; les entrées arrivent dans `player.cmd`
  (rempli par `game/local.js`). Toujours passer le joueur concerné (`pl`) : plusieurs joueurs dans `S.players`,
  `S.wanted`, `S.over`... ne sont que des raccourcis vers le joueur local pour l'interface. Un son vise un lieu (`sfxNear`) ou un joueur (`sfxFor`), pour que le serveur sache à qui l'envoyer. Hasard : `rnd`, `rand`,
  `pick` de `core/utils.js`, jamais `Math.random`. Tout ce qui dépend du temps se multiplie par `dt` (pas fixe).

## Pièges connus

- Rendu : couleurs gérées par three.js (`#hex` et textures de couleur en sRGB, calculs en linéaire, tampons HDR).
  Le tone mapping (AgX) n'est appliqué qu'une fois, dans `postfx.js` : jamais sur le `renderer` ni un matériau.
  Une couleur du code n'est donc pas la couleur vue à l'écran : juger sur les captures.
- Matériaux éclairés : `lit()` (`materials.js`), qui ajoute la lumière des réverbères (`lampLight.js`). Toute
  retouche de shader passe par `patchShader`, sinon le matériau n'est ni fusionné ni éclairé la nuit.
- Le jour, l'ambiance vient du ciel (`sky.js`, carte d'environnement refaite toutes les 15 s) ; la lumière
  hémisphérique ne sert que la nuit et dans les intérieurs. Palette jour, crépuscule et nuit dans `daynight.js`.
- Sol (`ground.js`) : le plan 2D de `draw2d.js` est un code de matières, pas un dessin. Gris neutre = bitume, clair =
  peinture, beige = dalles, `PAVES` (violet) = pavés, vert = herbe, sable = gravier. Matières photographiées dans
  `surfaces.js` (CC0, `CREDITS.md`), à l'échelle réelle ; `textured()` en habille un matériau.
- Façades (`facadeMaterial.js`) : un seul shader dessine murs, fenêtres en retrait, volets et pièces derrière les vitres,
  d'après les attributs `wall` et `look` posés par `facades.js`. Un style de plus = une entrée dans `WALL`. Seul ce qui
  dépasse du mur est modélisé (corniches, balcons, devantures) ; toits dans `roofs.js`, Arc et Notre-Dame dans `landmarks3d.js`, Louvre
  dans `palace3d.js` (dehors), `louvre3d.js` (dedans) et `paintings.js` (toiles peintes par le code).
- Mobilier (`kit.js`) : `place(nom, construction, repère)` ajoute un objet au lot commun (un seul appel de dessin pour
  tout). Formes biseautées dans `shapes.js`, peintures dans `PAINT`, images dans `kitAtlas.js` ; `hideKit(id)` efface un
  objet cassé. Objets mobiles : `Movers`. Arbres : `trees.js` et `treeModel.js` (3 niveaux de détail, fondus dans le shader).
- Véhicules : `cars3d.js` les dessine tous en deux appels (tôle, vitres). Formes dans `carBody.js`, un style par modèle dans
  `carStyles.js`, `vanStyles.js`, `trucks3d.js` et `bikes3d.js`, construits à l'avance par `vehicleWorker.js` (modules purs) ;
  hauteurs dans `SHAPES`, que la simulation lit. `cars3d.js` écrit dans des champs internes de `BatchedMesh` : à revoir si
  `three` change de version. Portière du conducteur découpée dans la caisse finie par `carDoors.js` et ouverte par
  `c.doorShown` (0 à 1) ; `doorOf` (`vehicleModels.js`) donne la poignée, le seuil et le siège.
- Monter et descendre : pur habillage, la simulation change `pl.car` d'un coup. `boarding.js` (pur) décrit le trajet et
  les temps, `boarding3d.js` le joue pour le joueur local et les autres ; accélérer l'abrège.
- Personnages : `people3d.js` relie la simulation au dessin. Squelette et contacts au sol dans `rig.js` et `motion.js`
  (purs : pose calculée sur le CPU, envoyée au GPU dans une texture d'os), mains et armes dans `hands.js` et `weapons.js`,
  tenues dans `outfits.js`, rendu de la foule dans `crowd.js`. `public/people/` est fabriqué par `tools/people/build.py`.
- Un shader qui fait `discard` coûte 2 à 6 ms sur les grandes surfaces : `seeThrough.js` ne rend les murs ajourables
  que si l'un d'eux cache le joueur. Le sol, l'eau puis le ciel se dessinent en dernier (`renderOrder`).
- Les deux passes finales du composer ont `renderToScreen = true` (sinon écran noir en qualité basse).
- Lueur (`postfx.js`) : ne brille que ce qui dépasse 2,4 en lumière linéaire, donc une lampe se règle par l'intensité de son
  matériau. Fumées et flammes (un appel de dessin), traces de pneus : `particles3d.js`.
- Le chronomètre GPU (F3, captures) compte double au-delà d'un certain nombre de passes sur Mac : un saut de 7 ms sans baisse
  des i/s est faux. Le composer recopie la profondeur dès qu'un effet déclare `DEPTH` : l'éviter.
- Qualité (`quality.js`) : chaque niveau plafonne aussi le nombre total de pixels, pour les très grands écrans.
- L'occlusion ambiante (N8AO) a été retirée : elle divisait les fps par deux. Le MSAA coûte 4 ms de GPU de plus que
  le SMAA. Ombres : deux cartes ajustées à la caméra (`SunLight`), éteintes la nuit.
- Un test de snapshot de la ville existe : un changement de carte volontaire se met à jour avec
  `npx vitest -u`, en expliquant pourquoi dans le commit.
- Tests dans le navigateur : relancer le serveur Vite après avoir modifié `src/`, le HMR peut dupliquer des modules.

## Git

- On ne travaille jamais directement sur `main` ni `dev` : une branche `<type>/<issue>-<slug>` depuis `dev`.
- Avant de commencer une issue, s'en assigner (`gh issue edit <n> --add-assignee @me`) pour que personne d'autre
  ne la prenne. Ne jamais prendre une issue assignée à quelqu'un d'autre : demander d'abord.
- Commits Conventional Commits en anglais (hook commitlint). L'utilisateur commite et pousse lui-même
  sauf demande explicite : proposer le message et la commande.
- Ne jamais pousser sur `main`, créer un tag ou forcer un push sans accord explicite : `main` déploie en production.
