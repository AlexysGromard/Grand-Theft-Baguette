---
description: Crée la branche de travail d'une issue à partir de dev
argument-hint: '<numéro d issue>'
---

Démarre le travail sur l'issue #$ARGUMENTS.

1. Si `gh` est disponible, lis l'issue (`gh issue view $ARGUMENTS --json title,labels,assignees`) pour connaître
   son titre, son label et qui s'en occupe. Sinon, demande le titre en une phrase.
   - Si elle est déjà assignée à quelqu'un d'autre, arrête-toi et demande : on ne prend pas l'issue d'un autre.
   - Sinon, assigne-la-toi tout de suite (`gh issue edit $ARGUMENTS --add-assignee @me`) pour que personne
     d'autre ne commence la même chose.
2. Choisis le type de branche depuis le label : bug -> `fix`, enhancement -> `feat`, chore -> `chore` (ou `perf`, `refactor`, `docs` si plus précis).
3. Nom : `<type>/$ARGUMENTS-<slug>` avec un slug court en minuscules et tirets (3 à 5 mots), par exemple `feat/42-cycle-jour-nuit`.
4. Vérifie que l'arbre de travail est propre (`git status`), sinon arrête-toi et demande quoi faire.
5. Crée la branche à partir de dev à jour :
   - avec gh (lie la branche à l'issue sur GitHub) : `git fetch origin && gh issue develop $ARGUMENTS --base dev --name <branche> --checkout`
   - sans gh : `git fetch origin && git switch -c <branche> origin/dev`
6. Résume l'objectif et les critères d'acceptation de l'issue avant de commencer à coder.
