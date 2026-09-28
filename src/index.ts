// @raby/ripple — tiny, zero-dependency fine-grained reactivity.
//
// The public API surface + types are fixed (locked in C1). Implementations land slice by
// slice: signal + effect here (C2); computed (C3); glitch-free three-state propagation
// (C4); stale-dependency + cleanup handling (C5); microtask batching, batch/untrack and
// cycle detection (C6). Primitives not yet implemented throw with their slice number.

/** Options shared by {@link signal} and {@link computed}. */
export interface SignalOptions<T> {
  /**
   * Custom equality. A signal write, or a computed re-evaluation, that produces a value
   * `equals`-equal to the previous one does not propagate. Defaults to `Object.is`.
   */
  equals?: (a: T, b: T) => boolean
}

/** A readable reactive value. Call it (no args) to read — and, inside a computed/effect, to subscribe. */
export interface ReadSignal<T> {
  (): T
}

/** A readable + writable reactive value. Call with no args to read; call with a value to write. */
export interface WriteSignal<T> {
  (): T
  (value: T): void
}

/** Tears something down: the return of {@link effect}, and the shape of an effect's own cleanup. */
export type Disposer = () => void

// --- internal reactive graph -------------------------------------------------
// C2: signals + effects only (computed arrives in C3). An effect subscribes to the
// signals it reads (via the active-observer pointer set during its run); a signal
// write re-runs its subscribers synchronously. Microtask batching lands in C6, and
// stale-dependency cleanup + effect cleanup callbacks in C5.

interface ReactiveEffect {
  execute: () => void
  /** The observer-sets this effect is registered in, so dispose() can detach it. */
  sources: Set<Set<ReactiveEffect>>
  disposed: boolean
}

let activeEffect: ReactiveEffect | null = null

/** Create a writable signal. */
export function signal<T>(initial: T, options?: SignalOptions<T>): WriteSignal<T> {
  const equals = options?.equals ?? Object.is
  let value = initial
  const observers = new Set<ReactiveEffect>()

  const accessor = (...args: [] | [T]): T | void => {
    if (args.length === 0) {
      if (activeEffect && !activeEffect.disposed) {
        observers.add(activeEffect)
        activeEffect.sources.add(observers)
      }
      return value
    }
    const next = args[0]
    if (equals(value, next)) return
    value = next
    // Snapshot: an observer re-running re-subscribes to this same set, so iterate a copy.
    for (const observer of [...observers]) {
      if (!observer.disposed) observer.execute()
    }
  }
  return accessor as WriteSignal<T>
}

/** Create a lazy, cached, derived value that tracks its own dependencies. */
export function computed<T>(compute: () => T, options?: SignalOptions<T>): ReadSignal<T> {
  void compute
  void options
  throw new Error('ripple: computed() is not implemented yet (slice C3)')
}

/**
 * Run a side effect that re-runs when its dependencies change. Returns a disposer that stops it.
 * The effect may return a cleanup function, run before each re-run and on dispose.
 */
export function effect(run: () => void | Disposer): Disposer {
  const self: ReactiveEffect = {
    sources: new Set(),
    disposed: false,
    execute: () => {
      if (self.disposed) return
      const previous = activeEffect
      activeEffect = self
      try {
        // C5 will clear stale sources before re-tracking and invoke a returned cleanup;
        // C2 relies on Set-dedup subscriptions, correct for static dependencies.
        run()
      } finally {
        activeEffect = previous
      }
    },
  }
  self.execute() // initial run: tracks the signals it reads
  return () => {
    if (self.disposed) return
    self.disposed = true
    for (const observers of self.sources) observers.delete(self)
    self.sources.clear()
  }
}

/** Coalesce multiple writes into a single propagation. */
export function batch<T>(fn: () => T): T {
  void fn
  throw new Error('ripple: batch() is not implemented yet (slice C6)')
}

/** Read reactive values without subscribing the current observer. */
export function untrack<T>(fn: () => T): T {
  void fn
  throw new Error('ripple: untrack() is not implemented yet (slice C6)')
}
