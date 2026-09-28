import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

// C5: dynamic dependencies (stale-source cleanup), effect cleanup callbacks, leak-free teardown.

describe('dynamic dependencies (C5)', () => {
  it('an effect stops tracking a signal it no longer reads', async () => {
    const cond = signal(true)
    const a = signal('a')
    const b = signal('b')
    const seen: string[] = []
    effect(() => {
      seen.push(cond() ? a() : b())
    })
    expect(seen).toEqual(['a'])
    b('B') // not read while cond is true → no re-run
    await tick()
    expect(seen).toEqual(['a'])
    a('A') // read → re-run
    await tick()
    expect(seen).toEqual(['a', 'A'])
    cond(false) // re-run; now reads b (currently 'B'), not a
    await tick()
    expect(seen).toEqual(['a', 'A', 'B'])
    a('A2') // no longer read → no re-run
    await tick()
    expect(seen).toEqual(['a', 'A', 'B'])
    b('B2') // now read → re-run
    await tick()
    expect(seen).toEqual(['a', 'A', 'B', 'B2'])
  })

  it('a computed stops tracking a signal it no longer reads', async () => {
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
    await tick()
    expect(spy).toHaveBeenCalledTimes(1)
    a(10) // read → recompute
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
    cond(false) // recompute; switches to b
    await tick()
    expect(spy).toHaveBeenCalledTimes(3)
    a(11) // no longer read → no recompute
    await tick()
    expect(spy).toHaveBeenCalledTimes(3)
    b(21) // read → recompute
    await tick()
    expect(spy).toHaveBeenCalledTimes(4)
  })
})

describe('effect cleanup (C5)', () => {
  it('runs the returned cleanup before each re-run and on dispose', async () => {
    const a = signal(0)
    const cleanups: number[] = []
    const stop = effect(() => {
      const v = a()
      return () => cleanups.push(v)
    })
    expect(cleanups).toEqual([])
    a(1)
    await tick()
    expect(cleanups).toEqual([0])
    a(2)
    await tick()
    expect(cleanups).toEqual([0, 1])
    stop() // dispose is synchronous → final cleanup for v=2
    expect(cleanups).toEqual([0, 1, 2])
  })

  it('runs cleanup before the next run body (correct order)', async () => {
    const a = signal(0)
    const log: string[] = []
    effect(() => {
      const v = a()
      log.push(`run ${v}`)
      return () => log.push(`cleanup ${v}`)
    })
    a(1)
    await tick()
    expect(log).toEqual(['run 0', 'cleanup 0', 'run 1'])
  })

  it('disposes cleanly when the effect returns no cleanup', async () => {
    const a = signal(0)
    const stop = effect(() => {
      a()
    })
    expect(() => {
      stop()
    }).not.toThrow()
    a(1) // disposed → inert
    await tick()
  })
})

describe('leak-free teardown (C5)', () => {
  it('stops recomputing a computed once its last observer is gone, and re-subscribes on a later read', async () => {
    const a = signal(1)
    const spy = vi.fn(() => a() * 2)
    const c = computed(spy)
    const stop = effect(() => {
      c()
    })
    expect(spy).toHaveBeenCalledTimes(1)
    a(2)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2)
    stop() // c's only observer is gone → c is released (unsubscribed from a)
    a(3)
    await tick()
    expect(spy).toHaveBeenCalledTimes(2) // no longer reaches c
    expect(c()).toBe(6) // reading again re-subscribes + recomputes fresh
    expect(spy).toHaveBeenCalledTimes(3)
  })
})
