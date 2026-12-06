import { defineConfig } from 'tsup'

// Zero-dependency ESM library + type declarations. Two entries, the core and resource; code splitting
// puts the core in a chunk both import, so resource never carries a second copy of the reactive graph.
export default defineConfig({
  entry: ['src/index.ts', 'src/resource.ts'],
  splitting: true,
  format: ['esm'],
  dts: true,
  clean: true,
  treeshake: true,
  sourcemap: true,
  minify: false,
})
