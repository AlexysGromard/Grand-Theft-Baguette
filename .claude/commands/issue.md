---
description: Rédige une issue claire (bug, fonctionnalité ou tâche) à partir d'une idée
argument-hint: '<idée ou description du problème>'
---

Rédige une issue GitHub en français à partir de : $ARGUMENTS

Suis le modèle qui correspond dans `.github/ISSUE_TEMPLATE/` (1-bug, 2-feature ou 3-task) :

- Titre court qui décrit le résultat ou le symptôme, sans préfixe de type (le label s'en charge).
- Sections du modèle, chacune en quelques lignes. Pas de remplissage.
- Critères d'acceptation : une liste `- [ ]` de points vérifiables par quelqu'un qui joue (ce qui doit être vrai, pas comment le coder).
- Une section « Hors périmètre » si l'idée risque de déborder.
- Si l'idée est trop grosse pour une seule PR, propose de la découper en plusieurs issues.

Montre le texte. Puis, si `gh` est installé et qu'on te le confirme, crée-la avec
`gh issue create --title "..." --body-file <fichier> --label <bug|enhancement|chore>`.
