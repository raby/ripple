// @raby/ripple/resource: async data as signals. A separate entry point, so the core stays inside its
// size budget for anyone who does not need it; it shares the core's reactive graph (one copy) through
// the package's own build.

import { batch, computed, effect, signal, untrack, type Disposer, type ReadSignal } from './index.js'

/** Options for {@link resource}. */
export interface ResourceOptions {
  /**
   * Wait this many milliseconds after the source last changed before fetching (default 0: fetch on
   * the next flush). `loading` is already `true` while waiting. {@link Resource.refetch} skips the wait.
   */
  debounce?: number
  /** A name for debugging, shown in ripple's errors for the resource's internal effect. */
  name?: string
}

/** Async data as signals: the latest value, whether a request is in flight, and its error. */
export interface Resource<T> {
  /**
   * The last successfully fetched value, or `undefined` before the first one. It is kept while a new
   * request loads (so a list does not blank out on every keystroke) and cleared when the source
   * returns `undefined`.
   */
  readonly value: ReadSignal<T | undefined>
  /** `true` from the moment a fetch is due (including any debounce wait) until it settles. */
  readonly loading: ReadSignal<boolean>
  /** The latest fetch's rejection, or `undefined`. Cleared when the next fetch starts. */
  readonly error: ReadSignal<unknown>
  /** Fetch again for the current source, now (no debounce). Does nothing while the source is `undefined`. */
  refetch(): void
  /** Abort any request in flight and stop tracking the source. A scope or effect that owns it does this too. */
  readonly dispose: Disposer
}

/**
 * Fetch `fetcher(source)` whenever `source()` changes, exposing the result as signals.
 *
 * `source` is tracked like a computed (an equal value does not refetch); return `undefined` to fetch
 * nothing. `fetcher` is not tracked. Each new fetch aborts the previous one through its `AbortSignal`,
 * and a response that arrives after it was superseded is ignored even if the fetcher ignores the
 * signal, so the latest source always wins. Created inside a {@link scope} or an effect's run, the
 * resource is disposed with it, aborting whatever is in flight.
 *
 * ```ts
 * const results = resource(
 *   () => { const q = query().trim(); return q.length < 2 ? undefined : q },
 *   (q, signal) => fetch(`/species?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.json()),
 *   { debounce: 250 },
 * )
 * effect(() => render(results.value(), results.loading(), results.error()))
 * ```
 */
export function resource<S, T>(
  source: () => S | undefined,
  fetcher: (source: S, signal: AbortSignal) => T | PromiseLike<T>,
  options: ResourceOptions = {},
): Resource<T> {
  const value = signal<T | undefined>(undefined)
  const loading = signal(false)
  const error = signal<unknown>(undefined)
  const requested = signal(0) // bumped by refetch()
  const key = computed(source)
  const wait = options.debounce ?? 0
  let now = false // set by refetch(): skip the debounce for the run it triggers

  const dispose = effect(
    () => {
      const current = key()
      requested()
      const immediate = now
      now = false
      if (current === undefined) {
        batch(() => {
          value(undefined)
          loading(false)
          error(undefined)
        })
        return
      }
      const controller = new AbortController()
      const live = (): boolean => !controller.signal.aborted
      batch(() => {
        loading(true)
        error(undefined)
      })
      const succeed = (result: T): void => {
        if (live()) batch(() => {
          value(result)
          loading(false)
        })
      }
      const fail = (err: unknown): void => {
        if (live()) batch(() => {
          error(err)
          loading(false)
        })
      }
      const start = (): void => {
        let pending: T | PromiseLike<T>
        try {
          pending = untrack(() => fetcher(current, controller.signal))
        } catch (err) {
          fail(err) // a fetcher that throws before returning a promise fails the same way
          return
        }
        Promise.resolve(pending).then(succeed, fail)
      }
      const timer = wait > 0 && !immediate ? setTimeout(start, wait) : undefined
      if (timer === undefined) start()
      // Superseded (the source changed, refetch, or disposal): cancel the wait and abort the request.
      return () => {
        if (timer !== undefined) clearTimeout(timer)
        controller.abort()
      }
    },
    options.name === undefined ? undefined : { name: options.name },
  )

  return {
    value,
    loading,
    error,
    refetch: () => {
      now = true
      requested(untrack(() => requested()) + 1)
    },
    dispose,
  }
}
