// Règle ESLint locale : pas de typographie « générée » ni d'emoji dans les commentaires.
// Les chaînes du jeu (textes affichés, emojis du shop...) ne sont pas concernées.
const BANNED = {
  '—': '-', // tiret cadratin
  '–': '-', // tiret demi-cadratin
  '−': '-', // signe moins
  '…': '...',
  '→': '->',
  '←': '<-',
  '⇒': '=>',
  '↔': '<->',
  '≈': '~',
  '×': 'x',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
};
const EMOJI = /\p{Extended_Pictographic}/u;

export default {
  rules: {
    'no-ai-chars': {
      meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: { description: 'Interdit la typographie automatique et les emojis dans les commentaires' },
        schema: [],
      },
      create(context) {
        const source = context.sourceCode;
        return {
          Program() {
            for (const c of source.getAllComments()) {
              const text = c.value;
              const bad = [...text].filter((ch) => ch in BANNED || EMOJI.test(ch));
              if (!bad.length) continue;
              const fixable = bad.every((ch) => ch in BANNED);
              context.report({
                loc: c.loc,
                message: `Caractère interdit dans un commentaire : ${[...new Set(bad)].join(' ')}`,
                fix: fixable
                  ? (fixer) => {
                      const fixed = [...text].map((ch) => BANNED[ch] ?? ch).join('');
                      const wrap = c.type === 'Line' ? `//${fixed}` : `/*${fixed}*/`;
                      return fixer.replaceText(c, wrap);
                    }
                  : null,
              });
            }
          },
        };
      },
    },
  },
};
