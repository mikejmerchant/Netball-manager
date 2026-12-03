import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default [
  { ignores: ['dist'] },
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    settings: { react: { version: '18.3' } },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      // The two classic hooks rules only. eslint-plugin-react-hooks 7's
      // "recommended" also turns on the React Compiler rules (refs,
      // immutability, set-state-in-effect), and this app doesn't use the compiler.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // The app doesn't use PropTypes, and apostrophes in JSX text render fine.
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      'react/jsx-no-target-blank': 'off',
      'no-unused-vars': ['warn', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    // match.js was written to be concatenated with content.js and career.js
    // into one file, so it calls tacticsLabel from career.js without importing it.
    // Only the old simulation's changeTactics uses it, and the app no longer calls that.
    files: ['src/match.js'],
    languageOptions: { globals: { tacticsLabel: 'readonly' } },
  },
  {
    files: ['tools/**', 'tests/**', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
]
