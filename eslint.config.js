import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import local from './tools/eslint-no-ai-chars.js';

export default [
  { ignores: ['dist/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser } },
    plugins: { local },
    rules: {
      'no-unused-vars': ['error', { args: 'none' }],
      'local/no-ai-chars': 'error',
    },
  },
  {
    files: ['tests/**', 'tools/**', 'server/**', '.claude/**', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['public/*-worklet.js'],
    languageOptions: { globals: { ...globals.audioWorklet } },
  },
  prettier,
];
