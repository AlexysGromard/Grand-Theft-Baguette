# Grand Theft Baguette 🥖

Jeu d'action en vue de dessus façon parodie, version Hexagone : radars à chaque coin de rue, manif place de la République, CRS, armurerie dans la cité et Clio garée en double file.

## Lancer le jeu

Prérequis : Node.js 20+.

```bash
npm install
npm run dev       # serveur de dev avec rechargement à chaud → http://localhost:5173
npm run build     # build de production dans dist/
npm run preview   # sert le build localement

npm run check     # lint + formatage + tests (à lancer avant de commit)
npm test          # tests unitaires (Vitest)
npm run lint      # ESLint
npm run format    # Prettier
```

## Contrôles

| Mode      | Touches                                                                                                                          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| À pied    | `ZQSD` / `WASD` bouger · `Maj` courir · souris viser · clic frapper / tirer                                                      |
| Au volant | `Z` accélérer · `S` freiner / reculer · `Q` `D` tourner · `Espace` frein à main · `H` ou clic klaxon                             |
| Partout   | `E` voler une caisse / sortir / entrer dans une boutique · `1`–`4` ou molette armes · `C` caméra poursuite · `P` pause · `M` son |

## Structure

```
index.html              page + menus (écran titre, boutique)
src/
  main.js               point d'entrée : peuple le monde, boucle de jeu
  input.js              clavier, souris, bouton « C'est parti »
  style.css
  core/                 état global (S, player, cam…), réglages, canvas HUD, utilitaires
  world/                plan de la ville, collisions, boutiques / radars
  entities/             véhicules, police, piétons, joueur
  systems/              projectiles, particules, objets à ramasser
  game/                 boucle de simulation, objectifs et messages, sauvegarde
  ui/                   boutiques, minimap, écran titre / menu pause / bandeau d'erreur
  audio/                sons et radio synthétisés (Web Audio + synthèse vocale, aucun fichier)
tests/                  tests unitaires des modules purs (ville, collisions, physique, navigation)
  render/
    draw2d.js           plan 2D (texture du sol et des toits)
    hud.js, render.js   surcouche 2D par-dessus la 3D
    three/              moteur three.js, ville 3D, modèles dynamiques, caméra
```

La simulation tourne sur un plan 2D (x, y) ; la 3D n'est qu'une vue : `y` du jeu = `z` de three.js.

## Stack

- JavaScript vanilla en modules ES, bundlé avec [Vite](https://vite.dev/)
- [three.js](https://threejs.org/) 0.187
- Police Anton (Google Fonts)
- Qualité : ESLint, Prettier, Vitest

Le rendu a été calé à l'origine sur three.js r128. Pour garder exactement le même look, `src/render/three/engine.js` désactive la gestion des couleurs introduite en r152 et compense les intensités lumineuses physiques de r155 (× π).
