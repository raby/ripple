import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

// C4: three-state propagation + equality short-circuit. These assert the *absence* of the
// over-runs C3 allowed — an effect runs only when a value it depends on actually changes.

describe('equality short-circuit (C4)', () => {
  it('an effect does not re-run when a computed it reads is unchanged', async () => {
    const a = signal(1)
    const positive = computed(() => a() > 0)
    const spy = vi.fn(() => {
      positive()
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    a(2) // still > 0 → positive unchanged → no re-run
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
    a(-1) // now <= 0 → positive changed → re-run
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('the short-circuit propagates through chained computeds', async () => {
    const a = signal(1)
    const positive = computed(() => a() > 0)
    const label = vi.fn(() => (positive() ? 'pos' : 'neg'))
    const l = computed(label)
    effect(() => {
      l()
    })
    expect(label).toHaveBeenCalledTimes(1)
    a(2) // positive unchanged → l must not recompute
    await tick()
    expect(label).toHaveBeenCalledTimes(1)
    a(-5) // positive changed → l recomputes
    await tick()
    expect(label).toHaveBeenCalledTimes(2)
  })

  it('honours a custom equals on a computed', async () => {
    const a = signal(1)
    const parity = computed(() => ({ even: a() % 2 === 0 }), { equals: (x, y) => x.even === y.even })
    const spy = vi.fn(() => {
      parity()
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    a(3) // 1→3, both odd → parity equal → no re-run
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
    a(4) // odd→even → changed → re-run
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('glitch-free propagation (C4)', () => {
  it('re-runs a diamond effect exactly once per change', async () => {
    const a = signal(1)
    const left = computed(() => a() + 1)
    const right = computed(() => a() + 2)
    const total = computed(() => left() + right())
    const spy = vi.fn(() => {
      total()
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    a(10)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2) // once, not once-per-branch
  })

  it('never sees a half-updated diamond (consistent value each run)', async () => {
    const a = signal(1)
    const left = computed(() => a() * 2)
    const right = computed(() => a() * 3)
    const seen: number[] = []
    effect(() => {
      seen.push(left() + right())
    })
    expect(seen).toEqual([5]) // 2 + 3
    a(10)
    await tick()
    expect(seen).toEqual([5, 50]) // 20 + 30 — never an inconsistent 23
  })

  it('does not re-run when branches change but the result nets the same', async () => {
    const a = signal(1)
    const left = computed(() => a())
    const right = computed(() => -a())
    const total = computed(() => left() + right()) // always 0
    const spy = vi.fn(() => {
      total()
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    a(99) // left 1→99, right -1→-99, but total 0→0 → no re-run
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
