import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect, batch, untrack } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

describe('batch (C6)', () => {
  it('flushes effects once, synchronously, at the end of the batch', () => {
    const a = signal(0)
    const b = signal(0)
    const seen: string[] = []
    effect(() => {
      seen.push(`${a()},${b()}`)
    })
    expect(seen).toEqual(['0,0'])
    batch(() => {
      a(1)
      b(2)
    })
    expect(seen).toEqual(['0,0', '1,2']) // synchronous, one run, final values
  })

  it('returns the callback result', () => {
    expect(batch(() => 42)).toBe(42)
  })

  it('nested batches flush once at the outermost end', () => {
    const a = signal(0)
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    batch(() => {
      a(1)
      batch(() => {
        a(2)
      })
      a(3)
    })
    expect(spy).toHaveBeenCalledTimes(2) // initial + one batched re-run
    expect(a()).toBe(3)
  })
})

describe('untrack (C6)', () => {
  it('reads without subscribing the current observer', async () => {
    const a = signal(0)
    const b = signal(0)
    const seen: number[] = []
    effect(() => {
      seen.push(a() + untrack(() => b()))
    })
    expect(seen).toEqual([0])
    b(10) // read via untrack → not a dependency
    await tick()
    expect(seen).toEqual([0])
    a(1) // tracked → re-run, sees the latest b
    await tick()
    expect(seen).toEqual([0, 11])
  })

  it('returns the callback result', () => {
    const a = signal(5)
    expect(untrack(() => a() * 2)).toBe(10)
  })
})

describe('cycle detection (C6)', () => {
  it('throws on a computed that depends on itself', () => {
    const c = computed((): number => c() + 1)
    expect(() => c()).toThrow(/cycle/)
  })

  it('throws on mutually-recursive computeds', () => {
    const a = computed((): number => b() + 1)
    const b = computed((): number => a() + 1)
    expect(() => a()).toThrow(/cycle/)
  })
})

describe('error isolation (C6)', () => {
  it('an effect that throws does not stop the others, and the error surfaces', () => {
    const a = signal(0)
    const ran: string[] = []
    effect(() => {
      a()
      ran.push('before')
    })
    effect(() => {
      if (a() > 0) throw new Error('boom')
    })
    effect(() => {
      a()
      ran.push('after')
    })
    ran.length = 0
    // batch() flushes synchronously, so the isolated error surfaces to the caller here.
    expect(() => batch(() => a(1))).toThrow('boom')
    expect(ran).toEqual(['before', 'after']) // the other two effects still ran
  })
})

describe('debug names in cycle errors (R4)', () => {
  it('names the computeds in a loop', () => {
    const a = computed((): number => b() + 1, { name: 'a' })
    const b = computed((): number => a() + 1, { name: 'b' })
    expect(() => a()).toThrow('a computed depends on itself: a → b → a')
  })

  it('marks an unnamed computed in the loop', () => {
    const c = computed((): number => c() + 1)
    expect(() => c()).toThrow('(unnamed) → (unnamed)')
  })

  it('names the effects still re-running when effects do not settle', () => {
    const a = signal(0)
    const b = signal(0)
    effect(() => b(a() + 1), { name: 'ping' })
    effect(() => a(b() + 1), { name: 'pong' })
    expect(() => batch(() => a(1))).toThrow(/effects did not settle \(still re-running: (ping|pong)/)
  })
})
