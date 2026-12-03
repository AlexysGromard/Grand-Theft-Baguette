# Grand Theft Baguette 🥖

Jeu d'action en vue de dessus façon parodie, version Hexagone : radars à chaque coin de rue, manif place de la République, CRS, armurerie dans la cité et Clio garée en double file.

## Lancer le jeu

Prérequis : Node.js 20+.

```bash
npm install
npm run dev       # serveur de dev avec rechargement à chaud → http://localhost:5173
npm run build     # build de production dans dist/
npm run preview   # sert le build localement
```

## Contrôles

| Mode | Touches |
|------|---------|
| À pied | `ZQSD` / `WASD` bouger · `Maj` courir · souris viser · clic frapper / tirer |
| Au volant | `Z` accélérer · `S` freiner / reculer · `Q` `D` tourner · `Espace` frein à main · `H` ou clic klaxon |
| Partout | `E` voler une caisse / sortir / entrer dans une boutique · `1`–`4` ou molette armes · `C` caméra poursuite · `P` pause · `M` son |

## Structure

```
index.html              page + menus (écran titre, boutique)
src/
  main.js               point d'entrée : peuple le monde, boucle de jeu
  input.js              clavier, souris, bouton « C'est parti »
  style.css
  core/                 état global (S, player, cam…), canvas HUD, utilitaires
  world/                plan de la ville, collisions, boutiques / radars
  entities/             véhicules, police, piétons, joueur
  systems/              projectiles, particules, objets à ramasser
  game/                 boucle de simulation, objectifs et messages
  ui/                   boutiques, minimap
  audio/                sons synthétisés (Web Audio, aucun fichier)
  render/
    draw2d.js           plan 2D (texture du sol et des toits)
    hud.js, render.js   surcouche 2D par-dessus la 3D
    three/              moteur three.js, ville 3D, modèles dynamiques, caméra
```

La simulation tourne sur un plan 2D (x, y) ; la 3D n'est qu'une vue : `y` du jeu = `z` de three.js.

## Stack

- JavaScript vanilla en modules ES, bundlé avec [Vite](https://vite.dev/)
- [three.js](https://threejs.org/) 0.128 (épinglé : voir ci-dessous)
- Police Anton (Google Fonts)

### Pourquoi three.js 0.128 ?

C'est la version d'origine du prototype. Les versions récentes changent la gestion des couleurs (r152) et l'intensité des lumières (r155) : une montée de version demande d'ajuster le rendu. À faire dans une étape dédiée.
