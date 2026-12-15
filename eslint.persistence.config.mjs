import tseslint from 'typescript-eslint'
import globals from 'globals'

export default [
  ...tseslint.configs.recommended,
  {
    files: ['src/core/persistence/**/*.{ts,tsx}', 'tests/persistence/**/*.ts', 'scripts/quill-workspace.mjs'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
]
