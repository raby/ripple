/* global console, process, URL */
// The size budgets, checked in CI: what a bundler ships to users, minified and gzipped (dist/ itself
// is published unminified, for readable stack traces). The build splits the core into a chunk that
// both entry points import, so each entry is bundled first. resource is measured as what it adds on
// top of the core, since it never ships without it. The README states the current figures; raise a
// budget only on purpose, alongside its figure.
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const BUDGETS = {
  core: 1536, // bytes: 1.5 KB for '@raby/ripple'
  resource: 512, // bytes: what '@raby/ripple/resource' adds
}

async function gzipped(entries) {
  const contents = entries.map((e) => `export * from ${JSON.stringify(new URL(`../dist/${e}.js`, import.meta.url).pathname)}`).join('\n')
  const out = await build({
    stdin: { contents, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    minify: true,
    format: 'esm',
    write: false,
  })
  return gzipSync(out.outputFiles[0].contents, { level: 9 }).length
}

const core = await gzipped(['index'])
const both = await gzipped(['index', 'resource'])
const sizes = { core, resource: both - core }

let over = false
for (const [name, size] of Object.entries(sizes)) {
  const label = name === 'core' ? '@raby/ripple' : `@raby/ripple/${name} (on top of the core)`
  console.log(`${label}: ${size} B minified + gzipped (budget ${BUDGETS[name]} B)`)
  if (size > BUDGETS[name]) {
    console.error(`  over budget by ${size - BUDGETS[name]} B. Trim it, or raise the budget and the README figure.`)
    over = true
  }
}
if (over) process.exit(1)
