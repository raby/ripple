import { describe, it, expect, vi } from 'vitest'
import { signal, effect } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

describe('signal (C2, reads are synchronous)', () => {
  it('reads the initial value', () => {
    const a = signal(1)
    expect(a()).toBe(1)
  })

  it('updates on write', () => {
    const a = signal(1)
    a(2)
    expect(a()).toBe(2)
  })

  it('reading outside any effect is inert', () => {
    const a = signal(5)
    expect(a()).toBe(5)
    a(6)
    expect(a()).toBe(6)
  })
})

describe('effect (C2 + microtask batching from C6)', () => {
  it('runs once immediately (synchronously) on creation', () => {
    const spy = vi.fn()
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('re-runs on a microtask after a tracked signal changes', async () => {
    const a = signal(0)
    const seen: number[] = []
    effect(() => {
      seen.push(a())
    })
    expect(seen).toEqual([0]) // initial run is synchronous
    a(1)
    expect(seen).toEqual([0]) // deferred to the microtask
    await tick()
    expect(seen).toEqual([0, 1])
    a(2)
    await tick()
    expect(seen).toEqual([0, 1, 2])
  })

  it('auto-batches several writes in a tick into one re-run', async () => {
    const a = signal(0)
    const seen: number[] = []
    effect(() => {
      seen.push(a())
    })
    a(1)
    a(2)
    a(3)
    await tick()
    expect(seen).toEqual([0, 3]) // coalesced: one re-run at the final value
  })

  it('does not re-run when the new value is Object.is-equal', async () => {
    const a = signal(1)
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    a(1)
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('honours a custom equals', async () => {
    const a = signal({ v: 1 }, { equals: (x, y) => x.v === y.v })
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    a({ v: 1 })
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
    a({ v: 2 })
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('only tracks signals it actually reads', async () => {
    const a = signal(0)
    const b = signal(0)
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    b(1)
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
    a(1)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('supports multiple effects on one signal', async () => {
    const a = signal(0)
    const s1 = vi.fn(() => {
      a()
    })
    const s2 = vi.fn(() => {
      a()
    })
    effect(s1)
    effect(s2)
    a(1)
    await tick()
    expect(s1).toHaveBeenCalledTimes(2)
    expect(s2).toHaveBeenCalledTimes(2)
  })

  it('disposer stops further runs', async () => {
    const a = signal(0)
    const spy = vi.fn(() => {
      a()
    })
    const stop = effect(spy)
    a(1)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
    stop()
    a(2)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
    expect(a()).toBe(2)
  })
})
