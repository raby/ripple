import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

// C3: lazy, cached, self-tracking derived values. (Exactly-once / no over-run when a
// computed's value is unchanged is C4; here we assert correct values + laziness + caching.)
// Computed reads are synchronous; only effect side effects are batched to a microtask.

describe('computed (C3)', () => {
  it('derives from a signal', () => {
    const a = signal(2)
    const doubled = computed(() => a() * 2)
    expect(doubled()).toBe(4)
  })

  it('is lazy: does not compute until first read', () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    computed(spy) // created but never read
    expect(spy).not.toHaveBeenCalled()
  })

  it('caches: repeated reads without a source change compute once', () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    const c = computed(spy)
    expect(c()).toBe(2)
    expect(c()).toBe(2)
    expect(c()).toBe(2)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('recomputes after a source changes, on the next read', () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    const c = computed(spy)
    expect(c()).toBe(2)
    a(5)
    expect(c()).toBe(10)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('recomputes only on read, not eagerly on write', () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    const c = computed(spy)
    c() // compute 1
    a(2) // no eager recompute (nothing reads c)
    expect(spy).toHaveBeenCalledTimes(1)
    c() // compute 2
    c() // cached
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('drives an effect: the effect re-runs and sees the new derived value', async () => {
    const a = signal(1)
    const c = computed(() => a() * 10)
    const seen: number[] = []
    effect(() => {
      seen.push(c())
    })
    expect(seen).toEqual([10])
    a(2)
    await tick()
    expect(seen).toEqual([10, 20])
  })

  it('supports chained computeds', () => {
    const a = signal(1)
    const b = computed(() => a() + 1)
    const c = computed(() => b() * 2)
    expect(c()).toBe(4)
    a(10)
    expect(c()).toBe(22)
  })

  it('computes a diamond correctly', () => {
    const a = signal(1)
    const left = computed(() => a() + 1)
    const right = computed(() => a() + 2)
    const total = computed(() => left() + right())
    expect(total()).toBe(5) // (1+1) + (1+2)
    a(10)
    expect(total()).toBe(23) // (10+1) + (10+2)
  })

  it('tracks multiple sources', () => {
    const a = signal(1)
    const b = signal(2)
    const sum = computed(() => a() + b())
    expect(sum()).toBe(3)
    a(10)
    expect(sum()).toBe(12)
    b(20)
    expect(sum()).toBe(30)
  })

  it('a source-less computed computes once and caches', () => {
    const spy = vi.fn(() => 42)
    const c = computed(spy)
    expect(c()).toBe(42)
    expect(c()).toBe(42)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
