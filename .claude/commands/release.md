---
description: Prépare une version (dev vers main, tag semver, notes de version)
argument-hint: '[patch|minor|major]'
---

Prépare la prochaine version. La mise en production est automatique dès que `main` reçoit le merge :
ne pousse rien sur `main` et ne crée aucun tag sans accord explicite.

1. `git fetch --tags origin`, puis trouve le dernier tag (`git describe --tags --abbrev=0`).
2. Liste les commits de `origin/dev` depuis ce tag : `git log --oneline <tag>..origin/dev`.
3. Version (semver, on est en 0.x) : $ARGUMENTS si fourni, sinon
   - `minor` s'il y a au moins un `feat`,
   - `patch` s'il n'y a que des `fix`, `perf`, `refactor`, `chore`...
   - `major` seulement sur demande (passage en 1.0.0).
4. Propose les notes de version en français, courtes, groupées : Nouveautés, Corrections, Performances, Technique.
   Une puce par changement visible, du point de vue du joueur. Attends la validation.
5. Une fois validé :
   - sur `dev` : `npm version <type> --no-git-tag-version`, commit `chore(release): v<x.y.z>`, push ;
   - PR `dev` -> `main` intitulée `chore(release): v<x.y.z>` avec les notes en description ;
   - après le merge (merge commit, pas de squash) : `git tag -a v<x.y.z> -m "<notes>"` sur `main`, `git push origin v<x.y.z>` ;
   - si gh est disponible : `gh release create v<x.y.z> --notes-file <fichier>`.
