// Self-contained benchmarks for @raby/ripple (run with `npm run bench`, which builds first).
// Honest as-measured numbers for the README — the shape matters (cached reads are near-free;
// propagation is linear in the affected subgraph), not a contest with mature libraries.
import { signal, computed, effect, batch } from '../dist/index.js'

let sink = 0

const fmt = (n) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : `${n.toFixed(0)}`

function run(name, fn, iterations) {
  const warmup = Math.min(iterations, 10_000)
  for (let i = 0; i < warmup; i++) fn(i)
  const start = performance.now()
  for (let i = 0; i < iterations; i++) fn(i)
  const ms = performance.now() - start
  const nsPerOp = (ms * 1e6) / iterations
  const opsPerSec = (iterations / ms) * 1000
  console.log(`  ${name.padEnd(46)} ${nsPerOp.toFixed(1).padStart(9)} ns   ${fmt(opsPerSec).padStart(7)} ops/s`)
  return nsPerOp
}

console.log('\n@raby/ripple — benchmarks (self-contained; lower ns is better)\n')

{
  const s = signal(0)
  run('signal write (no observers)', (i) => s(i), 2_000_000)
}

{
  const c = computed(() => 21 * 2)
  c()
  run('computed cached read (clean)', () => {
    sink = c()
  }, 5_000_000)
}

{
  const s = signal(0)
  const c = computed(() => s() * 2)
  run('signal write + computed recompute on read', (i) => {
    s(i)
    sink = c()
  }, 1_000_000)
}

{
  const DEPTH = 100
  const root = signal(0)
  let node = root
  for (let d = 0; d < DEPTH; d++) {
    const prev = node
    node = computed(() => prev() + 1)
  }
  const leaf = node
  run(`deep chain x${DEPTH}: write root + read leaf`, (i) => {
    root(i)
    sink = leaf()
  }, 200_000)
}

{
  const WIDTH = 100
  const ws = signal(0)
  const fan = []
  for (let w = 0; w < WIDTH; w++) {
    const mul = w
    fan.push(computed(() => ws() * mul))
  }
  effect(() => {
    let total = 0
    for (const c of fan) total += c()
    sink = total
  })
  run(`wide fan x${WIDTH}: write + effect (batched)`, (i) => {
    batch(() => ws(i))
  }, 200_000)
}

{
  const a = signal(1)
  const b = signal(2)
  const layer = Array.from({ length: 20 }, (_, i) => computed(() => a() * (i + 1) + b()))
  const agg = computed(() => layer.reduce((t, c) => t + c(), 0))
  agg()
  const cachedNs = run('caching win: ripple cached aggregate read', () => {
    sink = agg()
  }, 5_000_000)
  const naiveNs = run('caching win: naive recompute from scratch', () => {
    const av = a()
    const bv = b()
    let total = 0
    for (let i = 0; i < 20; i++) total += av * (i + 1) + bv
    sink = total
  }, 2_000_000)
  console.log(
    `\n  -> a cached read is ~${(naiveNs / cachedNs).toFixed(0)}x faster than recomputing this aggregate\n`,
  )
}

if (sink === Number.MIN_SAFE_INTEGER) console.log(sink) // defeat dead-code elimination
