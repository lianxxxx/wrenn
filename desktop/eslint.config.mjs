// ESLint: finds likely mistakes that the type check can't see.
// Run it with "npm run lint" (the first time: "npm ci --prefix lint").
// ESLint lives in lint/ with its own packages, because it needs an older TypeScript than the app.
import { createRequire } from 'module'

const require = createRequire(new URL('./lint/package.json', import.meta.url))
const js = require('@eslint/js')
const tseslint = require('typescript-eslint')
const reactHooks = require('eslint-plugin-react-hooks')

export default tseslint.config(
  { ignores: ['out/**', 'dist/**', 'node_modules/**', 'lint/**', 'templates/**', 'resources/**', 'test-results/**', '**/test-scene/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' }
  },
  {
    rules: {
      // TypeScript already checks names
      'no-undef': 'off',
      // Errors for the screen carry plain words only. The real one goes to the log.
      'preserve-caught-error': 'off',
      // A name starting with _ says "not used on purpose"
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }]
    }
  },
  // Tests get the Electron path with require()
  { files: ['tests/**'], rules: { '@typescript-eslint/no-require-imports': 'off' } }
)
