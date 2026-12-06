/* global console, process */
// Smoke test of the *built* package on the lowest Node that package.json's `engines` promises (18).
// The dev toolchain (Vitest and its bundler) needs a newer Node, so CI builds on a current Node, then
// runs this file on the floor. It exercises the public API the way the README's quick start does.
import assert from 'node:assert/strict'
import { signal, computed, effect, scope, batch, untrack } from '../dist/index.js'
import { resource } from '../dist/resource.js'

const count = signal(0)
const doubled = computed(() => count() * 2)
const seen = []
const stop = effect(() => {
  seen.push(doubled())
})
assert.deepEqual(seen, [0], 'the initial effect run is synchronous')

count(5)
assert.equal(doubled(), 10, 'reads are synchronous and glitch-free')
await Promise.resolve()
assert.deepEqual(seen, [0, 10], 'a write re-runs the effect on the microtask')

batch(() => {
  count(1)
  count(2)
})
assert.deepEqual(seen, [0, 10, 4], 'a batch flushes once, at its end')

assert.equal(untrack(() => doubled()), 4)
stop()
count(3)
await Promise.resolve()
assert.deepEqual(seen, [0, 10, 4], 'a stopped effect no longer runs')

const group = []
const stopGroup = scope(() => {
  effect(() => {
    group.push(count())
  })
})
stopGroup()
count(4)
await Promise.resolve()
assert.deepEqual(group, [3], 'disposing a scope stops the effects created in it')

// resource, from its own entry point, must share the core's reactive graph: an effect from the core
// entry has to see its signals change.
const species = signal('robin')
const found = resource(
  () => species(),
  (q, abortSignal) => Promise.resolve({ q, aborted: abortSignal.aborted }),
)
const shown = []
const stopShown = effect(() => {
  shown.push(found.loading() ? 'loading' : found.value().q)
})
for (let i = 0; i < 10; i++) await Promise.resolve()
assert.deepEqual(shown, ['loading', 'robin'], 'resource drives a core effect (one shared graph)')
stopShown()
found.dispose()

console.log(`ripple smoke test passed on Node ${process.versions.node}`)
