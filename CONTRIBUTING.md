# Contribuer à Grand Theft Baguette

## Installation

```bash
npm install      # installe aussi les hooks git (husky)
npm run dev      # http://localhost:5173
npm run check    # lint + format + tests, à lancer avant chaque push
```

Node 20.19 ou plus récent.

## Le cycle de travail

Tout part d'une issue, tout passe par `dev`, et `main` ne reçoit que des versions.

```
issue #42  ->  branche feat/42-cycle-jour-nuit (depuis dev)  ->  PR vers dev  ->  release : PR dev -> main + tag v0.3.0
```

1. **Une issue d'abord.** Bug, fonctionnalité ou tâche technique : on choisit le modèle sur GitHub.
   Un titre court, le pourquoi, et des critères d'acceptation cochables. Une issue = une PR raisonnable ;
   si c'est trop gros, on découpe.
2. **On s'assigne l'issue avant de commencer** (bouton « Assignees » ou `gh issue edit 42 --add-assignee @me`),
   pour que personne d'autre ne la prenne. Une issue déjà assignée à quelqu'un d'autre ne se prend pas sans lui demander.
3. **Une branche par issue, créée depuis `dev`.** Nom : `<type>/<numéro>-<slug>`.
   - Sur GitHub : bouton « Create a branch » dans l'issue (choisir `dev` comme branche source).
   - En ligne de commande : `gh issue develop 42 --base dev --name feat/42-cycle-jour-nuit --checkout`
   - Sans gh : `git fetch origin && git switch -c feat/42-cycle-jour-nuit origin/dev`
4. **Des commits Conventional Commits** (vérifiés par un hook local et par la CI).
5. **Une PR vers `dev`**, avec `Closes #42` dans la description. La CI doit être verte.
   Merge en **squash** : le titre de la PR devient le commit sur `dev`, il suit donc aussi le format.
6. **Une version** : PR `dev` -> `main` intitulée `chore(release): vX.Y.Z`, merge commit (pas de squash),
   puis tag `vX.Y.Z` et release GitHub. Le merge sur `main` déploie automatiquement sur le VPS.

Correctif urgent en production : branche `hotfix/<numéro>-<slug>` depuis `main`, PR vers `main`,
nouvelle version patch, puis on fusionne `main` dans `dev`.

### Types de branche

`feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `ci`, `build`, `style`, `hotfix`.

## Messages de commit

Format [Conventional Commits](https://www.conventionalcommits.org), en anglais :

```
type(scope): short imperative summary

Optional body: why, not how.

Refs #42
```

- Types : `feat` (nouveauté visible), `fix` (bug), `perf`, `refactor`, `style` (visuel ou formatage),
  `test`, `docs`, `build`, `ci`, `chore`, `revert`.
- Scopes courants : `world`, `graphics`, `ui`, `audio`, `camera`, `vehicles`, `peds`, `save`, `ci`, `deps`.
- Sujet à l'impératif, en minuscules, sans point final, 72 caractères maximum.
- Changement cassant (sauvegarde incompatible, par exemple) : `feat!:` ou un pied `BREAKING CHANGE:`.

Exemples tirés de l'historique :

```
feat(world): pigeons, varied pedestrians, scooters and detailed cars
fix: reserve E for shops, F for entering and leaving vehicles
perf: instance cars and peds, merge static city, add quality settings and F3 overlay
```

## Versions

[Semver](https://semver.org) : tant qu'on est en `0.x`, `minor` pour une version avec des nouveautés,
`patch` pour une version qui ne fait que corriger. Les notes de version sont en français, du point de vue
du joueur.

## Style de code

- Prettier et ESLint décident du formatage : `npm run format` corrige tout.
- Commentaires et textes du jeu en français ; noms de variables et de fonctions en anglais.
- Commentaires simples, écrits au clavier : pas de tirets longs, de flèches Unicode, de points de suspension
  typographiques, de guillemets anglais courbes ni d'emojis. Les emojis restent permis dans les textes du jeu
  (boutique, notifications). La règle ESLint `local/no-ai-chars` le vérifie et sait corriger la plupart des cas.
- Un commentaire explique le pourquoi ou une contrainte qui ne se lit pas dans le code, pas ce que fait la ligne.

## Réglages GitHub à activer (une fois, par l'admin du dépôt)

Dans Settings > Branches (ou Rulesets), pour `main` et `dev` :

- interdire le push direct, exiger une PR ;
- exiger que le job « Lint, tests et build » de la CI passe ;
- interdire le force push et la suppression.

Dans Settings > General > Pull Requests : autoriser le squash merge et le merge commit, cocher
« Automatically delete head branches ».
