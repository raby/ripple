import { describe, it, expect } from 'vitest'
import { signal, computed, effect, scope, batch } from '../src/index'

const tick = (): Promise<void> => Promise.resolve()

// R3: ownership. scope() owns what it creates; an effect's run owns the effects it creates.

describe('scope', () => {
  it('disposes every effect created inside it, and its disposer is idempotent', async () => {
    const a = signal(0)
    const seen: string[] = []
    const stop = scope(() => {
      effect(() => void seen.push(`one ${a()}`))
      effect(() => void seen.push(`two ${a()}`))
    })
    expect(seen).toEqual(['one 0', 'two 0'])
    stop()
    stop()
    a(1)
    await tick()
    expect(seen).toEqual(['one 0', 'two 0'])
  })

  it('disposes newest first, running each effect cleanup once', () => {
    const log: string[] = []
    const stop = scope(() => {
      effect(() => () => log.push('first'))
      const second = effect(() => () => log.push('second'))
      effect(() => () => log.push('third'))
      second() // disposed early: not disposed again by the scope
    })
    expect(log).toEqual(['second'])
    stop()
    expect(log).toEqual(['second', 'third', 'first'])
  })

  it('owns nested scopes, which can also be disposed on their own', () => {
    const log: string[] = []
    let inner: () => void = () => {}
    const outer = scope(() => {
      effect(() => () => log.push('outer effect'))
      inner = scope(() => {
        effect(() => () => log.push('inner effect'))
      })
    })
    inner()
    expect(log).toEqual(['inner effect'])
    outer()
    expect(log).toEqual(['inner effect', 'outer effect'])
  })

  it('disposes what it created and re-throws when its function throws', async () => {
    const a = signal(0)
    let runs = 0
    expect(() =>
      scope(() => {
        effect(() => {
          a()
          runs++
        })
        throw new Error('setup failed')
      }),
    ).toThrow('setup failed')
    a(1)
    await tick()
    expect(runs).toBe(1) // the effect was disposed with the failed scope
  })

  it('does not change dependency tracking', async () => {
    const a = signal(1)
    const seen: number[] = []
    effect(() => {
      seen.push(a())
      scope(() => {}) // a scope inside an effect run is not a tracking boundary
    })
    a(2)
    await tick()
    expect(seen).toEqual([1, 2])
  })
})

describe('effects own the effects their runs create', () => {
  it('disposes a nested effect before the parent re-runs, so nested effects never pile up', async () => {
    const outer = signal(0)
    const inner = signal(0)
    let innerRuns = 0
    effect(() => {
      outer()
      effect(() => {
        inner()
        innerRuns++
      })
    })
    outer(1)
    await tick()
    outer(2)
    await tick()
    innerRuns = 0
    inner(1)
    await tick()
    expect(innerRuns).toBe(1) // only the current nested effect is alive (0.1.0 had three)
  })

  it('disposes nested effects, then runs the parent cleanup, when the parent is disposed', () => {
    const log: string[] = []
    const stop = effect(() => {
      effect(() => () => log.push('child'))
      return () => log.push('parent')
    })
    stop()
    expect(log).toEqual(['child', 'parent'])
  })

  it('runs a pending parent first, so a child never runs again for a parent run that replaces it', async () => {
    const s = signal(0)
    const log: string[] = []
    let made = 0
    effect(() => {
      const run = ++made
      // the child subscribes to s before the parent reads it, so s notifies the child first
      effect(() => void log.push(`child ${s()} (made by parent run ${run})`))
      log.push(`parent ${s()}`)
    })
    log.length = 0
    s(1) // both depend on s; the child must not re-run on its own before the parent replaces it
    await tick()
    expect(log).toEqual(['child 1 (made by parent run 2)', 'parent 1'])
  })

  it('also applies to scopes created inside a run', async () => {
    const outer = signal(0)
    const log: string[] = []
    effect(() => {
      const v = outer()
      scope(() => {
        effect(() => () => log.push(`disposed ${v}`))
      })
    })
    outer(1)
    await tick()
    expect(log).toEqual(['disposed 0'])
  })

  it('does not tie an effect created while computing to the effect that read the computed', async () => {
    const trigger = signal(0)
    const log: string[] = []
    const made = computed(() => {
      effect(() => () => log.push('disposed'))
      return 1
    })
    effect(() => {
      trigger()
      made()
    })
    trigger(1) // re-runs the reading effect; the computed is cached, and its effect is not owned by it
    await tick()
    expect(log).toEqual([])
  })

  it('keeps error isolation: a throwing parent does not stop other effects', () => {
    const s = signal(0)
    const ran: string[] = []
    effect(() => {
      if (s() > 0) throw new Error('parent failed')
      effect(() => void ran.push('child'))
    })
    effect(() => {
      s()
      ran.push('sibling')
    })
    ran.length = 0
    expect(() => batch(() => s(1))).toThrow('parent failed')
    expect(ran).toEqual(['sibling'])
  })
})
