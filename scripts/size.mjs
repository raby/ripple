/* global console, process, URL */
// The size budget, checked in CI: the built package minified and gzipped, which is what a bundler
// ships to users (dist/ itself is published unminified, for readable stack traces). The README states
// the current figure; raise BUDGET only on purpose, alongside that figure.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { transform } from 'esbuild'

const BUDGET = 1536 // bytes: 1.5 KB

const source = readFileSync(new URL('../dist/index.js', import.meta.url), 'utf8')
const { code } = await transform(source, { minify: true, format: 'esm' })
const size = gzipSync(code, { level: 9 }).length

console.log(`@raby/ripple: ${size} B minified + gzipped (budget ${BUDGET} B)`)
if (size > BUDGET) {
  console.error(`Over the size budget by ${size - BUDGET} B. Trim it, or raise BUDGET and the README figure.`)
  process.exit(1)
}
