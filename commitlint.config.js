// Messages de commit : Conventional Commits (https://www.conventionalcommits.org).
// Types autorisés : feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // les sujets peuvent contenir des noms propres (Bleu France, Morris, Wallace...)
    'subject-case': [0],
    'body-max-line-length': [1, 'always', 100],
  },
};
