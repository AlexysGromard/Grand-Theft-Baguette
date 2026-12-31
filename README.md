# Grand Theft Baguette 🥖

[![CI/CD](https://github.com/AlexysGromard/Grand-Theft-Baguette/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/AlexysGromard/Grand-Theft-Baguette/actions/workflows/ci-cd.yml)

Jeu d'action en vue de dessus façon parodie, version Hexagone : radars à chaque coin de rue, manif place de la République, CRS, armurerie dans la cité et Clio garée en double file.

## Lancer le jeu

Prérequis : [Node.js](https://nodejs.org/) 22 ou plus récent (le site seul se contente de 20.19), et [Docker](https://www.docker.com/products/docker-desktop/) pour jouer « comme en production ».

```bash
npm install                   # dépendances du jeu (installe aussi les hooks git)
npm install --prefix server   # dépendances du serveur de jeu, pour le multijoueur
```

Il y a trois façons de lancer le jeu, de la plus simple à la plus proche de la production.

### 1. Solo, pour développer

```bash
npm run dev       # http://localhost:5173, rechargement à chaud
```

### 2. Multijoueur, pour développer

Deux terminaux : le serveur de jeu (Colyseus) et le site. Vite relaie `/ws` vers le serveur de jeu.

```bash
npm run server    # terminal 1 : serveur de jeu sur le port 2567, redémarre à chaque modification
npm run dev       # terminal 2 : http://localhost:5173
npm run bot -- 2  # facultatif : deux faux joueurs qui tournent près du point de départ
```

### 3. Comme en production, avec Docker

Docker Desktop doit être lancé. Une seule commande construit le site, démarre le serveur de jeu et un nginx en conteneurs avec la même configuration que sur le VPS, puis vérifie que tout répond :

```bash
npm run test:prod             # le jeu tourne sur http://localhost:8088
GTB_SERVER=http://localhost:8088/ws npm run bot -- 2   # facultatif : faux joueurs
docker logs -f gtb_game       # journal du serveur de jeu
npm run test:prod -- stop     # tout arrêter
```

Après une modification du code, relancer `npm run test:prod` reconstruit le site et l'image du serveur. C'est la même commande que la CI lance à chaque push.

### Jouer en ligne

Sur l'écran titre, « Jouer en ligne » demande un pseudo puis rejoint l'unique partie (10 joueurs maximum). La première fois, cela crée un compte sans mot de passe : le navigateur garde une clé, et le serveur garde la progression en ligne (argent, armes, sac, missions, position), séparée de la sauvegarde solo. Depuis l'application « Compte » du téléphone, on peut créer une passkey ou obtenir un code de récupération pour retrouver son compte sur un autre ordinateur, ou supprimer son compte. Le monde ne se met pas en pause dans les menus. Pour tester à plusieurs sur le même ordinateur, ouvrir plusieurs onglets.

### Vérifier avant de pousser

```bash
npm run check     # lint + formatage + tests (à lancer avant chaque push)
npm test          # tests seuls (Vitest)
npm run format    # corrige le formatage (Prettier)
npm run build     # build de production dans dist/ ; npm run preview pour le servir
```

## Contrôles

| Mode      | Touches                                                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| À pied    | `ZQSD` / `WASD` bouger (par rapport à la caméra) · `Maj` courir · `Espace` sauter · souris : caméra · clic droit viser · clic gauche frapper / tirer |
| Au volant | `Z` accélérer · `S` freiner / reculer · `Q` `D` tourner · `Espace` frein à main · `C` maintenu regarder derrière · `H` ou clic klaxon                |
| Vues      | `V` change de vue : à pied Épaule → Épaule éloignée → Dessus ; en voiture Poursuite → Poursuite éloignée → Capot → Dessus                            |
| Radio     | `R` au volant : station suivante · `R` maintenu : roue des stations (Radio Musette, Paname Info, éteinte)                                            |
| Sac       | `R` à pied : arme ou objet · `R` maintenu : roue du sac · clic gauche : manger ou boire · en boutique, `Maj` + clic : consommer tout de suite        |
| Armes     | `Tab` maintenu : roue des armes · `1`–`4` ou molette : changer d'arme                                                                                |
| Partout   | `F` monter / descendre de voiture · `E` entrer dans une boutique · `G` carte et GPS · `P` / `Échap` pause et réglages · `M` son                      |

**Manette** (Xbox, PlayStation ou compatible) : la brancher et appuyer sur un bouton suffit. Les textes à l'écran passent aux boutons de la manette, et reviennent au clavier dès qu'on y touche.

| Mode      | Boutons (noms Xbox)                                                                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| À pied    | sticks : bouger et caméra · `A` maintenu courir · `X` sauter · `LT` viser · `RT` frapper / tirer (objet en main : manger) · croix ◀ ▶ et `LB` changer d'arme · `RB` arme ou objet (maintenu : sac) · `L3` mode de pétanque · croix ▼ acheter une bière |
| Au volant | `RT` accélérer · `LT` freiner / reculer · `RB` frein à main · `L3` klaxon · `R3` maintenu regarder derrière · croix ◀ ▶ clignotants, ▼ phares (maintenu : pleins phares) · `X` warnings                                                                |
| Partout   | `Y` monter / descendre · `B` entrer dans une boutique · `LB` maintenu : roue des armes ou de la radio · `Select` vue (maintenu : carte) · croix ▲ téléphone (pendant un appel : décrocher, maintenue refuser ou raccrocher) · `Start` pause            |
| Menus     | croix ou stick gauche : choisir · `A` valider · `B` fermer · `LB` `RB` onglets · stick droit défiler · sur la carte, sticks : curseur et plan, `LT` `RT` zoom, `X` couper le GPS                                                                       |

Sensibilité, zone morte des sticks, axe vertical, vibrations et aide à la visée se règlent dans le menu pause. Écrire du texte (pseudo, messages) demande un clavier. Il faut que le navigateur reconnaisse la manette (disposition « standard » de l'API Gamepad), et certains n'activent le son qu'après un clic ou une touche.

**Caméra** : en vue épaule ou poursuite, le premier clic capture la souris pour orienter la caméra (`Échap` la libère et met en pause). La caméra évite les murs, se rapproche par-dessus l'épaule en visée et se recentre toute seule derrière la voiture. Au clavier, sans toucher la souris, elle repasse aussi progressivement dans le dos du personnage quand il marche (désactivable dans le menu pause). En vue du dessus, on vise en pointant le sol à la souris. Sensibilité, inversion de l'axe vertical et vues par défaut se règlent dans le menu pause.

**Carte et GPS** : la minimap suit le joueur (elle tourne avec la caméra poursuite et dézoome avec la vitesse) et montre en bleu la zone vue par les flics quand tu es recherché. `G` ouvre le plan de Paname : un clic pose un repère, le GPS trace l'itinéraire par les rues (minimap, carte et au sol) et annonce les virages en voiture. Les livraisons du grec utilisent le GPS automatiquement.

**Missions** : un marqueur jaune « ! » signale sur les cartes les personnages qui ont une mission (grisé : survole-le sur la grande carte pour savoir pourquoi). `E` à côté d'eux la lance ; l'étape, la destination et les répliques s'affichent à l'écran. Les choix se font avec `1` `2` `3`, la souris ou la croix de la manette. L'application « Missions » du téléphone suit la progression, permet de rejouer ou d'abandonner, et « Messages » garde les répliques.

Pendant qu'une roue est ouverte, le temps est ralenti : on vise un secteur à la souris puis on relâche la touche (ou on clique). Les touches affichées en jeu s'adaptent au clavier (AZERTY ou QWERTY, détecté automatiquement, modifiable dans le menu pause). La partie est sauvegardée automatiquement dans le navigateur.

## Structure

```
index.html              page + menus (écran titre, boutique)
src/
  main.js               point d'entrée : peuple le monde, boucle de jeu
  input.js              clavier, souris, bouton « C'est parti »
  gamepad.js            manette : lue à chaque image, traduite en commandes et en actions
  style.css
  core/                 état global (S, joueurs, cam...), réglages, événements et sons demandés par la simulation, utilitaires
  world/                plan de la ville, collisions, boutiques / radars, mobilier urbain (props.js)
  entities/             véhicules, police, piétons, joueurs
  systems/              projectiles, particules, objets à ramasser, livraisons, pigeons, bateaux
  game/                 boucle de simulation (update.js), joueur local (local.js), messages, sauvegarde
  ui/                   boutiques, minimap et grande carte, roues de sélection, écran titre / menu pause / bandeau d'erreur
  audio/                sons et radio (Web Audio, voix pré-générées)
  net/                  multijoueur côté navigateur : protocole (partagé avec le serveur), connexion, interpolation
  render/
    draw2d.js           plan 2D (texture du sol et des toits)
    hud.js, render.js   surcouche 2D par-dessus la 3D
    three/              moteur three.js, ville 3D, modèles dynamiques, caméra
server/                 serveur de jeu Colyseus (Node.js 22+), Dockerfile, exemples de configuration nginx
tools/                  test « comme en production », test de fumée, génération des voix
tests/                  tests unitaires (ville, physique, navigation, GPS, multijoueur, simulation sans navigateur)
```

La simulation tourne sur un plan 2D (x, y) ; la 3D n'est qu'une vue : `y` du jeu = `z` de three.js.

**Simulation sans navigateur** : `entities/`, `systems/` et `game/update.js` ne touchent ni au DOM, ni à three.js, ni à l'audio. Ils lisent les commandes de chaque joueur (`player.cmd`, remplies par `game/local.js` à partir du clavier, de la souris, de la manette et de la caméra) et émettent des événements (`core/events.js`) que le navigateur transforme en sons, secousses ou ouverture de boutique. La ville avance par pas fixes de 1/120 s, gère plusieurs joueurs (`S.players`) et son hasard peut être seedé : un test la fait tourner dans Node, comme le fera le serveur.

**Échelle** : 1 m ≈ 14 unités (un personnage mesure 24 unités ≈ 1,75 m). Les dimensions de la ville sont dans `src/world/layout.js` : rue de 160 unités (~11,5 m, deux voies + stationnement), trottoirs de 40 (~3 m), voies de circulation à ±26 du milieu de la rue, voitures garées à ±62. Les voitures font ~3,6 m (Clio), les immeubles haussmanniens ~16 m de façade.

## Stack

- JavaScript vanilla en modules ES, bundlé avec [Vite](https://vite.dev/)
- [three.js](https://threejs.org/) 0.187, [postprocessing](https://github.com/pmndrs/postprocessing) (anticrénelage SMAA, lueur, tone mapping, étalonnage)
- Police Anton, embarquée dans le build
- Multijoueur : [Colyseus](https://colyseus.io/) 0.18, servi derrière nginx en conteneurs Docker
- Qualité : ESLint, Prettier, Vitest

Matières, corps et animations viennent de Poly Haven, ambientCG et Quaternius (CC0) : liste et licences dans [CREDITS.md](CREDITS.md).

## Radio et voix

L'autoradio a trois stations : Radio Musette (valse synthétisée en direct), Paname Info (titres, trafic, fausses pubs, flash spécial quand on est recherché) et Allô Paname (libre antenne). Les textes et les voix qui les lisent sont dans `src/audio/radioScript.js`.

Les voix ne sont pas synthétisées dans le navigateur : elles sont générées à l'avance en mp3 dans `public/voice/` (~4 Mo), puis passées dans un filtre de poste radio ou de téléphone (`src/audio/radio.js`). Après avoir modifié un texte ou une voix :

```bash
npm run voices   # Mac Apple Silicon, uv et ffmpeg ; télécharge les modèles (~4,5 Go) la première fois
```

Le script ne génère que les répliques nouvelles ou modifiées, et supprime les fichiers devenus inutiles. Un test vérifie que chaque réplique a son fichier.

Chaque personnage est décrit en texte dans `VOICES` (âge, ton, débit) ; Qwen3-TTS en tire une voix de référence, gardée dans `tools/voices/`, qui lit ensuite toutes ses répliques.

**Crédits des voix** (détail dans `public/voice/CREDITS.txt`) : [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) pour la présentatrice (Apache 2.0, voix entraînée sur la SIWIS French Speech Synthesis Database, CC BY 4.0) et [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) pour les autres (Apache 2.0).

## Rendu et performances

Un Paris réaliste, dessiné pour tenir 60 i/s sur une puce Apple M1 en qualité Haute :

- **Lumière** (`sky.js`, `daynight.js`, `postfx.js`) : calcul en linéaire et en HDR, matériaux physiques, reflets tirés du ciel et de l'heure, deux cartes d'ombre ajustées à la caméra. La nuit, réverbères et vitrines éclairent la rue (`lampLight.js`). Le tone mapping (AgX), la lueur et l'étalonnage tiennent dans la dernière passe.
- **Sol et Seine** (`ground.js`, `water.js`) : le plan 2D de `draw2d.js` dit quelle matière va où ; le shader y pose bitume, pavés et dalles photographiés, à l'échelle réelle.
- **Immeubles** (`facades.js`, `facadeMaterial.js`, `roofs.js`) : fenêtres en retrait, volets et pièces derrière les vitres sont calculés dans le shader ; seuls corniches, balcons et devantures sont modélisés.
- **Arbres et mobilier** (`trees.js`, `kit.js`, `furniture.js`) : platanes en trois niveaux de détail ; tout le mobilier tient dans un seul lot, placé par `world/props.js` sans couper le chemin des passants.
- **Véhicules** (`cars3d.js`, `carStyles.js`) : tous dessinés en deux appels, tôle et vitres. Les formes sont construites au démarrage dans un worker.
- **Personnages** (`people3d.js`, `motion.js`, `crowd.js`) : le processeur calcule la pose (pieds au sol, mains sur l'arme ou le guidon), la carte graphique habille et dessine toute la foule.
- **Ville statique fusionnée** (`staticMerge.js`) : tout décor fixe ajouté dans `city3d.js` est regroupé automatiquement par matériau.
- **Murs ajourés** (`seeThrough.js`) quand ils cachent le joueur ; la caméra évite les bâtiments grâce à leurs boîtes englobantes (`occluders`).
- **Qualité graphique** (menu pause) : Haute, Moyenne, Basse (sans ombres, ni lueur, ni anticrénelage) ou Auto, qui baisse d'un cran si le jeu passe sous 40 i/s. Chaque niveau plafonne le nombre de pixels calculés, pour les très grands écrans.
- **`F3`** affiche les images par seconde, le temps par image, le temps GPU, les appels de dessin et les triangles.

Ordre de grandeur en Haute, sur M1, pour une image de 2,6 millions de pixels : 8 à 12 ms de GPU et ~100 appels de dessin. `npm run captures` refait les mêmes images et les mêmes mesures à chaque lancement.

## Contribuer

Tout part d'une issue, chaque issue a sa branche créée depuis `dev`, et `main` ne reçoit que des versions.
Le détail (nommage des branches, Conventional Commits, versions) est dans [CONTRIBUTING.md](CONTRIBUTING.md).

## Déploiement

Le workflow [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) :

- sur chaque push (`main`, `dev`) et chaque pull request : lint, formatage, tests unitaires et build ;
- sur chaque push et chaque pull request : site, serveur de jeu et nginx lancés en conteneurs, et test de fumée à travers nginx (`npm run test:prod` : deux joueurs se voient, création de salle et autres sites refusés) ;
- sur `main` uniquement : d'abord le serveur de jeu (sources envoyées en `rsync` dans `${PROJECT_PATH}/grand-theft-baguette-server/`, puis `docker compose up -d --build --wait` sur le VPS), ensuite le dossier `dist/` dans `${PROJECT_PATH}/grand-theft-baguette/`.

### Serveur de jeu sur le VPS (une seule fois)

Prérequis : Docker avec le plugin `docker compose` (v2), et l'utilisateur SSH de la CI autorisé à piloter Docker.

1. Trouver le réseau Docker du conteneur nginx : `docker inspect <conteneur nginx> -f '{{json .NetworkSettings.Networks}}'`.
2. Créer `${PROJECT_PATH}/grand-theft-baguette-server/.env` à partir de [`.env.example`](.env.example), puis `chmod 600 .env` :
   - `ALLOWED_ORIGINS` : l'adresse publique du jeu (par exemple `https://gtb.mon-domaine.fr`), sans `/` final ;
   - `PROXY_NETWORK` : le réseau trouvé à l'étape 1.

   La CI refuse de déployer sans ce fichier et ne l'écrase jamais.

3. Ajouter à la configuration de nginx [`server/nginx-http.conf.example`](server/nginx-http.conf.example) (niveau `http`) et [`server/nginx-server.conf.example`](server/nginx-server.conf.example) (dans le `server` du site), vérifier avec `docker exec <conteneur nginx> nginx -t`, puis recharger (`docker exec <conteneur nginx> nginx -s reload`). Derrière Cloudflare, décommenter `real_ip_header CF-Connecting-IP` avec toutes les plages de Cloudflare.

Le conteneur du jeu n'ouvre aucun port sur la machine : seul nginx le joint, par le réseau Docker (`gtb_game:2567`). Il tourne sans droits root, en lecture seule, redémarre seul et garde 30 Mo de logs au plus (`docker compose logs -f game`). Les comptes des joueurs sont dans une base SQLite, `/data/accounts.db`, sur le volume Docker `gtb_data` : elle survit aux redéploiements, et c'est le seul fichier à sauvegarder (`docker run --rm -v gtb_data:/data -v "$PWD":/out alpine sh -c 'cp /data/accounts.db* /out/'`, de préférence serveur arrêté). Les comptes inutilisés depuis 6 mois sont effacés au démarrage. Si le serveur de jeu est arrêté, le site reste en ligne : seul `/ws` répond une erreur.

Tester en local exactement comme sur le VPS (Docker requis) : `npm run test:prod` construit le site, lance le serveur de jeu et un nginx en conteneurs avec les fichiers d'exemple ci-dessus, vérifie le tout, puis laisse le jeu sur http://localhost:8088. `npm run test:prod -- stop` arrête tout. La CI lance la même commande à chaque push.

## Sécurité

- **Aucune ressource externe** : three.js et la police Anton sont embarqués dans le build. Aucun appel à un CDN ni à Google Fonts (pas d'IP des joueurs envoyée à des tiers).
- **CSP stricte** injectée dans `index.html` au build (`vite.config.js`) : seuls les scripts, styles et polices du site sont autorisés ; un script injecté est bloqué.
- **Données du `localStorage` validées** (`src/game/saveFormat.js`, `sanitizeSettings` dans `src/core/settings.js`) : une sauvegarde ou des réglages trafiqués ou corrompus sont nettoyés au lieu de faire planter le jeu.
- **Pas d'injection HTML** : les textes affichés passent par `textContent`.
- **Dépendances** : `npm audit` à 0 vulnérabilité ; les mises à jour se font à la main (`npm outdated`).

### En-têtes HTTP à configurer sur le serveur

Certaines protections ne peuvent pas être mises dans la page et doivent être envoyées par le serveur web (Nginx, Caddy…) :

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Strict-Transport-Security: max-age=31536000; includeSubDomains   (uniquement en HTTPS)
```

Ne servir que le dossier `dist/` en production, jamais le serveur de dev Vite (`npm run dev`).
