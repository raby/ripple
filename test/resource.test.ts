import { describe, it, expect, vi, afterEach } from 'vitest'
import { signal, effect, scope } from '../src/index'
import { resource } from '../src/resource'

// R5: resource(). Async data as signals, with abort and last-write-wins.

/** Let ripple's microtask flush and any settled promises run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** A promise to resolve or reject by hand, and the AbortSignal its fetch was given. */
interface Call<S, T> {
  source: S
  signal: AbortSignal
  resolve: (value: T) => void
  reject: (err: unknown) => void
}

function controlledFetcher<S, T>() {
  const calls: Call<S, T>[] = []
  const fetcher = (source: S, signal: AbortSignal): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      calls.push({ source, signal, resolve, reject })
    })
  return { calls, fetcher }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('resource', () => {
  it('fetches for the source, loading until the value arrives', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const r = resource(() => 'robin', fetcher)
    expect(calls.map((c) => c.source)).toEqual(['robin'])
    expect(r.loading()).toBe(true)
    expect(r.value()).toBeUndefined()

    calls[0]!.resolve('Erithacus rubecula')
    await settle()
    expect(r.value()).toBe('Erithacus rubecula')
    expect(r.loading()).toBe(false)
    expect(r.error()).toBeUndefined()
    r.dispose()
  })

  it('fetches nothing while the source is undefined', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('')
    const r = resource(() => (query().length < 2 ? undefined : query()), fetcher)
    expect(calls).toHaveLength(0)
    expect(r.loading()).toBe(false)
    query('r')
    await settle()
    expect(calls).toHaveLength(0)
    query('ro')
    await settle()
    expect(calls.map((c) => c.source)).toEqual(['ro'])
    r.dispose()
  })

  it('a new source aborts the old request, and its late answer is ignored', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('ro')
    const r = resource(() => query(), fetcher)
    query('rob')
    await settle()
    expect(calls.map((c) => c.source)).toEqual(['ro', 'rob'])
    expect(calls[0]!.signal.aborted).toBe(true)
    expect(calls[1]!.signal.aborted).toBe(false)

    // The fetcher ignored its signal: the old request answers last. It must not win.
    calls[1]!.resolve('new')
    calls[0]!.resolve('old')
    await settle()
    expect(r.value()).toBe('new')
    expect(r.loading()).toBe(false)
    r.dispose()
  })

  it('keeps the last value while reloading, and clears it when the source goes away', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal<string | undefined>('robin')
    const r = resource(() => query(), fetcher)
    calls[0]!.resolve('one')
    await settle()
    query('swift')
    await settle()
    expect(r.loading()).toBe(true)
    expect(r.value()).toBe('one') // not blanked while the next one loads
    query(undefined)
    await settle()
    expect(r.value()).toBeUndefined()
    expect(r.loading()).toBe(false)
    expect(calls[1]!.signal.aborted).toBe(true)
    r.dispose()
  })

  it('reports a rejection, and clears it when the next fetch starts', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('robin')
    const r = resource(() => query(), fetcher)
    const boom = new Error('503')
    calls[0]!.reject(boom)
    await settle()
    expect(r.error()).toBe(boom)
    expect(r.loading()).toBe(false)
    query('swift')
    await settle()
    expect(r.error()).toBeUndefined()
    expect(r.loading()).toBe(true)
    r.dispose()
  })

  it('a fetcher that throws synchronously fails like a rejection', () => {
    const boom = new Error('bad input')
    const r = resource(
      () => 1,
      () => {
        throw boom
      },
    )
    expect(r.error()).toBe(boom)
    expect(r.loading()).toBe(false)
    r.dispose()
  })

  it('an equal source does not refetch', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('robin')
    const r = resource(() => query().trim(), fetcher)
    query('robin ')
    await settle()
    expect(calls).toHaveLength(1)
    r.dispose()
  })

  it('does not track what the fetcher reads', async () => {
    const other = signal(0)
    let fetches = 0
    const r = resource(
      () => 'x',
      () => {
        fetches++
        return Promise.resolve(other())
      },
    )
    other(1)
    await settle()
    expect(fetches).toBe(1)
    r.dispose()
  })

  it('debounces: one fetch after the source settles, loading throughout', async () => {
    vi.useFakeTimers()
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('ro')
    const r = resource(() => query(), fetcher, { debounce: 250 })
    expect(r.loading()).toBe(true)
    expect(calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(100)
    query('rob')
    await vi.advanceTimersByTimeAsync(100)
    query('robi')
    await vi.advanceTimersByTimeAsync(249)
    expect(calls).toHaveLength(0)
    expect(r.loading()).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls.map((c) => c.source)).toEqual(['robi'])
    calls[0]!.resolve('Robin')
    await settle()
    expect(r.value()).toBe('Robin')
    r.dispose()
  })

  it('refetch fetches again now, skipping the debounce', async () => {
    vi.useFakeTimers()
    const { calls, fetcher } = controlledFetcher<string, string>()
    const r = resource(() => 'robin', fetcher, { debounce: 250 })
    await vi.advanceTimersByTimeAsync(250)
    calls[0]!.resolve('one')
    await settle()
    r.refetch()
    await settle()
    expect(calls).toHaveLength(2)
    expect(r.loading()).toBe(true)
    expect(r.value()).toBe('one')
    calls[1]!.resolve('two')
    await settle()
    expect(r.value()).toBe('two')
    r.dispose()
  })

  it('refetch does nothing while the source is undefined', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const r = resource((): string | undefined => undefined, fetcher)
    r.refetch()
    await settle()
    expect(calls).toHaveLength(0)
    expect(r.loading()).toBe(false)
    r.dispose()
  })

  it('dispose aborts the request in flight and ignores its answer', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const query = signal('robin')
    const r = resource(() => query(), fetcher)
    r.dispose()
    expect(calls[0]!.signal.aborted).toBe(true)
    calls[0]!.resolve('late')
    query('swift')
    await settle()
    expect(r.value()).toBeUndefined()
    expect(calls).toHaveLength(1) // no longer tracking the source
  })

  it('dispose cancels a debounce wait, so nothing is fetched', async () => {
    vi.useFakeTimers()
    const { calls, fetcher } = controlledFetcher<string, string>()
    const r = resource(() => 'robin', fetcher, { debounce: 250 })
    r.dispose()
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toHaveLength(0)
  })

  it('belongs to the scope it is created in', () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const stop = scope(() => {
      resource(() => 'robin', fetcher)
    })
    stop()
    expect(calls[0]!.signal.aborted).toBe(true)
  })

  it('created in an effect run, it is replaced (and aborted) when the effect re-runs', async () => {
    const { calls, fetcher } = controlledFetcher<string, string>()
    const hide = signal('kingfisher-hide')
    const stop = effect(() => {
      const id = hide()
      resource(() => id, fetcher)
    })
    hide('osprey-platform')
    await settle()
    expect(calls.map((c) => [c.source, c.signal.aborted])).toEqual([
      ['kingfisher-hide', true],
      ['osprey-platform', false],
    ])
    stop()
    expect(calls[1]!.signal.aborted).toBe(true)
  })

  it('drives an effect: one re-render per settled request', async () => {
    const { calls, fetcher } = controlledFetcher<string, string[]>()
    const r = resource(() => 'ro', fetcher)
    const renders: string[] = []
    const stop = effect(() => {
      renders.push(r.loading() ? 'loading' : (r.value() ?? []).join(','))
    })
    calls[0]!.resolve(['Robin', 'Rook'])
    await settle()
    expect(renders).toEqual(['loading', 'Robin,Rook'])
    stop()
    r.dispose()
  })
})
