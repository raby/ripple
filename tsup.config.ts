import { defineConfig } from 'tsup'

// Zero-dependency ESM library + type declarations. One entry, tree-shakeable.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  treeshake: true,
  sourcemap: true,
  minify: false,
})
