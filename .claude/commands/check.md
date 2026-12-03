---
description: Lance lint, format et tests, puis corrige ce qui échoue
---

Lance `npm run check`.

- Si tout passe, dis-le en une ligne.
- Si le format échoue, lance `npm run format` puis relance `npm run check`.
- Si le lint ou un test échoue, lis l'erreur, corrige la cause (pas le test, sauf s'il est faux) et relance jusqu'au vert.
- Ne modifie jamais un snapshot (`vitest -u`) sans expliquer pourquoi la sortie a changé.
