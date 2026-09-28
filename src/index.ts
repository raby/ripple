// @raby/ripple — tiny, zero-dependency fine-grained reactivity.
//
// The public API surface + types are fixed (locked in C1). Implementations land slice by
// slice: signal + effect (C2) and computed (C3) are in; still to come are glitch-free
// three-state propagation with an equality short-circuit (C4), stale-dependency + cleanup
// handling (C5), and microtask batching + batch/untrack + cycle detection (C6). batch and
// untrack remain stubs that throw with their slice number.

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
// A Subject has observers that depend on it (signals and computeds). An Observer has
// sources it depends on and is notified when one changes (effects and computeds). A
// computed is both. Propagation is push-the-dirt / pull-the-value: a write flags the
// transitive computeds dirty and gathers the affected effects, then runs them; a dirty
// computed recomputes lazily when read. (Exactly-once with an equality short-circuit is
// C4; stale-source cleanup + cleanup callbacks are C5; microtask batching + cycle
// detection are C6.)

interface Subject {
  kind: 'signal' | 'computed'
  observers: Set<Observer>
}

interface EffectNode {
  kind: 'effect'
  sources: Set<Subject>
  disposed: boolean
  runEffect: () => void
}

interface ComputedNode extends Subject {
  kind: 'computed'
  sources: Set<Subject>
  dirty: boolean
  update: () => void
}

type Observer = EffectNode | ComputedNode

let activeObserver: Observer | null = null

/** Link the running observer to a subject it just read (both directions). */
function track(subject: Subject): void {
  const observer = activeObserver
  if (observer) {
    subject.observers.add(observer)
    observer.sources.add(subject)
  }
}

/** Push dirtiness through the graph: flag transitive computeds dirty, gather the effects to run. */
function markStale(subject: Subject, effects: Set<EffectNode>): void {
  for (const observer of subject.observers) {
    if (observer.kind === 'computed') {
      if (!observer.dirty) {
        observer.dirty = true
        markStale(observer, effects)
      }
    } else {
      effects.add(observer)
    }
  }
}

function propagate(subject: Subject): void {
  const effects = new Set<EffectNode>()
  markStale(subject, effects)
  for (const effectNode of effects) effectNode.runEffect() // no-op if disposed
}

/** Create a writable signal. */
export function signal<T>(initial: T, options?: SignalOptions<T>): WriteSignal<T> {
  const equals = options?.equals ?? Object.is
  let value = initial
  const node: Subject = { kind: 'signal', observers: new Set() }

  const accessor = (...args: [] | [T]): T | void => {
    if (args.length === 0) {
      track(node)
      return value
    }
    const next = args[0]
    if (equals(value, next)) return
    value = next
    propagate(node)
  }
  return accessor as WriteSignal<T>
}

/** Create a lazy, cached, derived value that tracks its own dependencies. */
export function computed<T>(compute: () => T, options?: SignalOptions<T>): ReadSignal<T> {
  const equals = options?.equals ?? Object.is
  let value!: T
  let hasValue = false
  const node: ComputedNode = {
    kind: 'computed',
    observers: new Set(),
    sources: new Set(),
    dirty: true,
    update: () => {
      node.dirty = false
      const previous = activeObserver
      activeObserver = node
      try {
        const next = compute()
        // Cache with equality; C4 will use this to skip re-running observers on an unchanged result.
        if (!hasValue || !equals(value, next)) {
          value = next
          hasValue = true
        }
      } finally {
        activeObserver = previous
      }
    },
  }

  return (): T => {
    if (node.dirty) node.update() // lazy: compute only on demand, and only when a source changed
    track(node)
    return value
  }
}

/**
 * Run a side effect that re-runs when its dependencies change. Returns a disposer that stops it.
 * The effect may return a cleanup function, run before each re-run and on dispose.
 */
export function effect(run: () => void | Disposer): Disposer {
  const node: EffectNode = {
    kind: 'effect',
    sources: new Set(),
    disposed: false,
    runEffect: () => {
      if (node.disposed) return
      const previous = activeObserver
      activeObserver = node
      try {
        // C5 will clear stale sources before re-tracking and invoke a returned cleanup;
        // for now Set-dedup subscriptions are correct for static dependencies.
        run()
      } finally {
        activeObserver = previous
      }
    },
  }
  node.runEffect() // initial run: tracks its dependencies
  return () => {
    if (node.disposed) return
    node.disposed = true
    for (const subject of node.sources) subject.observers.delete(node)
    node.sources.clear()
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
