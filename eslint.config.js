import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// Type-aware linting: catches floating/misused promises and unsafe types in the reactivity core
// (microtask scheduling, effect cleanup) that syntax-only linting cannot.
export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'bench/'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // Plain-JS config files (this one, etc.) have no type info — turn off type-aware rules for them.
  { files: ['**/*.{js,mjs}'], ...tseslint.configs.disableTypeChecked },
)
