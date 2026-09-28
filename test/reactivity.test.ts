import { describe, it, expect, vi } from 'vitest'
import { signal, effect } from '../src/index'

// C2: signal + effect. Synchronous re-run on write (microtask batching arrives in C6).

describe('signal (C2)', () => {
  it('reads the initial value', () => {
    const a = signal(1)
    expect(a()).toBe(1)
  })

  it('updates on write', () => {
    const a = signal(1)
    a(2)
    expect(a()).toBe(2)
  })

  it('reading outside any effect is inert (no subscription, no throw)', () => {
    const a = signal(5)
    expect(a()).toBe(5)
    a(6)
    expect(a()).toBe(6)
  })

  it('does not notify when the new value is Object.is-equal', () => {
    const a = signal(1)
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    a(1) // equal → no re-run
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('honours a custom equals', () => {
    const a = signal({ v: 1 }, { equals: (x, y) => x.v === y.v })
    const spy = vi.fn(() => {
      a()
    })
    effect(spy)
    a({ v: 1 }) // equal by custom eq → no re-run
    expect(spy).toHaveBeenCalledTimes(1)
    a({ v: 2 }) // changed → re-run
    expect(spy).toHaveBeenCalledTimes(2)
  })
})

describe('effect (C2)', () => {
  it('runs once immediately', () => {
    const spy = vi.fn()
    effect(spy)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('re-runs when a tracked signal changes', () => {
    const a = signal(0)
    const seen: number[] = []
    effect(() => {
      seen.push(a())
    })
    a(1)
    a(2)
    expect(seen).toEqual([0, 1, 2])
  })

  it('only tracks signals it actually reads', () => {
    const a = signal(0)
    const b = signal(0)
    const spy = vi.fn(() => {
      a() // reads a, never b
    })
    effect(spy)
    b(1) // untracked → no re-run
    expect(spy).toHaveBeenCalledTimes(1)
    a(1) // tracked → re-run
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('supports multiple effects on one signal', () => {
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
    expect(s1).toHaveBeenCalledTimes(2)
    expect(s2).toHaveBeenCalledTimes(2)
  })

  it('re-runs on any of several tracked signals', () => {
    const a = signal(0)
    const b = signal(0)
    const spy = vi.fn(() => {
      a()
      b()
    })
    effect(spy)
    a(1)
    b(1)
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('disposer stops further runs', () => {
    const a = signal(0)
    const spy = vi.fn(() => {
      a()
    })
    const stop = effect(spy)
    a(1)
    expect(spy).toHaveBeenCalledTimes(2)
    stop()
    a(2)
    expect(spy).toHaveBeenCalledTimes(2) // disposed → no more runs
    expect(a()).toBe(2) // but the signal still works
  })
})
