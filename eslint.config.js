import js from '@eslint/js';
import jsdoc from 'eslint-plugin-jsdoc';
import globals from 'globals';

export default [
  { ignores: ['backups/', 'node_modules/'] },
  js.configs.recommended,
  jsdoc.configs['flat/recommended'],
  {
    languageOptions: { globals: globals.node },
  },
  {
    files: ['test/**'],
    rules: { 'jsdoc/require-jsdoc': 'off' },
  },
];
