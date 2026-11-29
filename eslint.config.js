// ESLint flat config. Kept small on purpose: TypeScript's strict mode does most of the checking.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
      'design/**',
      'private/**',
      'docs/reference/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // The backend runs in Apps Script: no browser or Node globals.
    files: ['backend/src/**/*.ts', 'shared/**/*.ts'],
    ignores: ['**/*.test.ts', 'shared/test-helpers.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'shared/ and backend/ must not use the DOM.' },
        { name: 'document', message: 'shared/ and backend/ must not use the DOM.' },
        { name: 'fetch', message: 'Apps Script has no fetch: use UrlFetchApp in backend/src.' },
        { name: 'URLSearchParams', message: 'Apps Script has no URLSearchParams.' },
        { name: 'TextEncoder', message: 'Apps Script has no TextEncoder.' },
        { name: 'process', message: 'shared/ and backend/ must not use Node.' },
      ],
    },
  },
);
