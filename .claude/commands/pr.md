---
description: Prépare la pull request de la branche courante vers dev
---

1. Vérifie la branche courante : elle doit suivre `<type>/<numéro>-<slug>`. Récupère le numéro d'issue.
2. Lance `npm run check`. S'il échoue, corrige d'abord (voir /check).
3. Lis `git log --oneline origin/dev..HEAD` et `git diff origin/dev...HEAD --stat`.
4. Propose :
   - un titre au format Conventional Commits en anglais (il devient le message du squash merge) ;
   - une description qui suit `.github/pull_request_template.md`, avec `Closes #<numéro>` en première ligne.
5. Si `gh` est disponible et qu'on te le confirme : `git push -u origin HEAD` puis
   `gh pr create --base dev --title "..." --body-file <fichier>`.
   Sinon, donne les commandes et le lien de création de PR à ouvrir.
