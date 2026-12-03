---
description: Propose un message de commit Conventional Commits pour les changements en cours
argument-hint: '[précisions facultatives]'
---

1. Regarde `git status`, `git diff --staged` (ou `git diff` si rien n'est indexé) et `git log --oneline -10` pour le style.
2. Vérifie qu'on n'est pas sur `main` ni `dev` : sinon, signale-le et propose de créer la branche de l'issue (voir /issue-start).
3. Propose UN message au format Conventional Commits, en anglais :
   - `type(scope): sujet` à l'impératif, minuscule, sans point final, 72 caractères maximum ;
   - types : feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert ;
   - scopes courants : world, graphics, ui, audio, camera, vehicles, peds, save, ci, deps ;
   - un corps court (le pourquoi) seulement si le sujet ne suffit pas ;
   - `Refs #<n>` en pied si le nom de branche contient un numéro d'issue.
4. Si les changements mélangent plusieurs sujets, propose de les découper en plusieurs commits.
5. Ne commite pas toi-même : donne la commande `git commit` prête à copier, sauf si on te demande explicitement de commiter.

$ARGUMENTS
