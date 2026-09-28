import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect } from '../src/index'

// C5: dynamic dependencies (stale-source cleanup), effect cleanup callbacks, leak-free teardown.

describe('dynamic dependencies (C5)', () => {
  it('an effect stops tracking a signal it no longer reads', () => {
    const cond = signal(true)
    const a = signal('a')
    const b = signal('b')
    const seen: string[] = []
    effect(() => {
      seen.push(cond() ? a() : b())
    })
    expect(seen).toEqual(['a'])
    b('B') // not read while cond is true → no re-run
    expect(seen).toEqual(['a'])
    a('A') // read → re-run
    expect(seen).toEqual(['a', 'A'])
    cond(false) // re-run; now reads b (currently 'B'), not a
    expect(seen).toEqual(['a', 'A', 'B'])
    a('A2') // no longer read → no re-run
    expect(seen).toEqual(['a', 'A', 'B'])
    b('B2') // now read → re-run
    expect(seen).toEqual(['a', 'A', 'B', 'B2'])
  })

  it('a computed stops tracking a signal it no longer reads', () => {
    const cond = signal(true)
    const a = signal(1)
    const b = signal(2)
    const spy = vi.fn(() => (cond() ? a() : b()))
    const c = computed(spy)
    effect(() => {
      c()
    })
    expect(spy).toHaveBeenCalledTimes(1)
    b(20) // c does not read b while cond is true → no recompute
    expect(spy).toHaveBeenCalledTimes(1)
    a(10) // read → recompute
    expect(spy).toHaveBeenCalledTimes(2)
    cond(false) // recompute; switches to b
    expect(spy).toHaveBeenCalledTimes(3)
    a(11) // no longer read → no recompute
    expect(spy).toHaveBeenCalledTimes(3)
    b(21) // read → recompute
    expect(spy).toHaveBeenCalledTimes(4)
  })
})

describe('effect cleanup (C5)', () => {
  it('runs the returned cleanup before each re-run and on dispose', () => {
    const a = signal(0)
    const cleanups: number[] = []
    const stop = effect(() => {
      const v = a()
      return () => cleanups.push(v)
    })
    expect(cleanups).toEqual([])
    a(1) // cleanup for v=0
    expect(cleanups).toEqual([0])
    a(2) // cleanup for v=1
    expect(cleanups).toEqual([0, 1])
    stop() // final cleanup for v=2
    expect(cleanups).toEqual([0, 1, 2])
  })

  it('runs cleanup before the next run body (correct order)', () => {
    const a = signal(0)
    const log: string[] = []
    effect(() => {
      const v = a()
      log.push(`run ${v}`)
      return () => log.push(`cleanup ${v}`)
    })
    a(1)
    expect(log).toEqual(['run 0', 'cleanup 0', 'run 1'])
  })

  it('disposes cleanly when the effect returns no cleanup', () => {
    const a = signal(0)
    const stop = effect(() => {
      a()
    })
    expect(() => {
      stop()
    }).not.toThrow()
    a(1) // disposed → inert
  })
})

describe('leak-free teardown (C5)', () => {
  it('stops recomputing a computed once its last observer is gone, and re-subscribes on a later read', () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    const c = computed(spy)
    const stop = effect(() => {
      c()
    })
    expect(spy).toHaveBeenCalledTimes(1)
    a(2)
    expect(spy).toHaveBeenCalledTimes(2)
    stop() // c's only observer is gone → c is released (unsubscribed from a)
    a(3) // no longer reaches c
    expect(spy).toHaveBeenCalledTimes(2)
    expect(c()).toBe(6) // reading again re-subscribes + recomputes fresh
    expect(spy).toHaveBeenCalledTimes(3)
  })
})
