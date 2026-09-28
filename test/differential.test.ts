import { describe, it, expect } from 'vitest'
import { signal, computed, type WriteSignal } from '../src/index'

// C7 — the rigour proof. ripple's lazy, cached, glitch-free propagation must always agree with a
// naive "recompute everything from scratch" oracle, over random dependency graphs and random write
// sequences. This is the reactive cousin of motes' union-find-vs-flood-fill property test. The seed
// is fixed, so any failure is reproducible.

type Op = 'sum' | 'max' | 'min' | 'prod'
type NodeDef = { kind: 'signal' } | { kind: 'computed'; deps: number[]; op: Op }

const OPS: readonly Op[] = ['sum', 'max', 'min', 'prod']

function combine(op: Op, vals: number[]): number {
  switch (op) {
    case 'sum':
      return vals.reduce((a, b) => a + b, 0)
    case 'max':
      return Math.max(...vals)
    case 'min':
      return Math.min(...vals)
    case 'prod':
      return vals.reduce((a, b) => a * b, 1)
  }
}

// mulberry32 — a small, fast, seeded PRNG for reproducible graphs.
function makeRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('differential property test (C7)', () => {
  it('matches a brute-force recompute-everything oracle over random graphs + writes', () => {
    const SEED = 0x1234_abcd
    const GRAPHS = 250
    const WRITES_PER_GRAPH = 50
    const rng = makeRng(SEED)
    const randInt = (n: number): number => Math.floor(rng() * n)

    for (let g = 0; g < GRAPHS; g++) {
      const nSignals = 2 + randInt(4) // 2..5
      const nComputed = 3 + randInt(8) // 3..10
      const total = nSignals + nComputed

      const defs: NodeDef[] = []
      const signalValues: number[] = [] // oracle's signal values, index < nSignals
      for (let i = 0; i < nSignals; i++) {
        defs.push({ kind: 'signal' })
        signalValues.push(randInt(10))
      }
      for (let i = nSignals; i < total; i++) {
        const nDeps = 1 + randInt(3)
        const deps: number[] = []
        for (let d = 0; d < nDeps; d++) deps.push(randInt(i)) // depend only on earlier nodes → acyclic
        defs.push({ kind: 'computed', deps, op: OPS[randInt(OPS.length)]! })
      }

      // Oracle: recompute every node from scratch from the current signal values (memoised per pass).
      const evalOracle = (): number[] => {
        const memo = new Array<number | undefined>(total)
        const ev = (i: number): number => {
          const cached = memo[i]
          if (cached !== undefined) return cached
          const def = defs[i]!
          const v = def.kind === 'signal' ? signalValues[i]! : combine(def.op, def.deps.map(ev))
          memo[i] = v
          return v
        }
        for (let i = 0; i < total; i++) ev(i)
        return memo as number[]
      }

      // The ripple graph mirroring defs.
      const reads: Array<() => number> = []
      const setters: Array<WriteSignal<number> | null> = []
      for (let i = 0; i < total; i++) {
        const def = defs[i]!
        if (def.kind === 'signal') {
          const s = signal(signalValues[i]!)
          setters.push(s)
          reads.push(s)
        } else {
          const { op, deps } = def
          const c = computed(() => combine(op, deps.map((d) => reads[d]!())))
          setters.push(null)
          reads.push(c)
        }
      }

      for (let w = 0; w < WRITES_PER_GRAPH; w++) {
        const si = randInt(nSignals)
        const nv = randInt(10)
        signalValues[si] = nv
        setters[si]!(nv)

        const oracle = evalOracle()
        for (let i = nSignals; i < total; i++) {
          expect(reads[i]!(), `seed ${SEED}, graph ${g}, node ${i}`).toBe(oracle[i])
        }
      }
    }
  })
})
