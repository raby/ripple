// @raby/ripple — tiny, zero-dependency fine-grained reactivity.
//
// The public API surface + types are fixed (locked in C1). Implementations land slice by
// slice: signal + effect (C2), computed (C3), and glitch-free three-state propagation with
// an equality short-circuit (C4) are in; still to come are stale-dependency + cleanup
// handling (C5) and microtask batching + batch/untrack + cycle detection (C6). batch and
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

// --- internal reactive graph (three-state push-pull) -------------------------
// Each reactive node is CLEAN, CHECK (a transitive source may have changed) or DIRTY (a
// direct source changed). A write marks its direct observers DIRTY and, as each node first
// leaves CLEAN, pushes CHECK downstream; effects that leave CLEAN are queued. Reading a
// computed (or flushing an effect) resolves it lazily: a DIRTY node recomputes; a CHECK node
// checks its sources and recomputes only if one actually changed. On recompute, a node whose
// value is unchanged (by `equals`) leaves its observers as CHECK, so they resolve back to
// CLEAN without re-running — that equality short-circuit is what makes propagation glitch-free
// and exactly-once. (Stale-source cleanup + cleanup callbacks are C5; microtask batching and
// cycle detection are C6.)

const CLEAN = 0
const CHECK = 1
const DIRTY = 2
type State = typeof CLEAN | typeof CHECK | typeof DIRTY

interface SignalNode {
  kind: 'signal'
  observers: Set<Observer>
}

interface ComputedNode {
  kind: 'computed'
  observers: Set<Observer>
  sources: Set<Subject>
  state: State
  update: () => void
}

interface EffectNode {
  kind: 'effect'
  sources: Set<Subject>
  state: State
  disposed: boolean
  update: () => void
}

type Subject = SignalNode | ComputedNode
type Observer = ComputedNode | EffectNode

let activeObserver: Observer | null = null
let pending = new Set<EffectNode>()
let flushing = false

/** Link the running observer to a subject it just read (both directions). */
function track(subject: Subject): void {
  const observer = activeObserver
  if (observer) {
    subject.observers.add(observer)
    observer.sources.add(subject)
  }
}

/**
 * Raise an observer to `state`. On its first move off CLEAN it pushes CHECK to its own
 * observers (computed) or queues itself (effect); a later CHECK→DIRTY does not re-propagate,
 * since CHECK already reached downstream.
 */
function notify(node: Observer, state: State): void {
  if (node.state >= state) return
  const wasClean = node.state === CLEAN
  node.state = state
  if (wasClean) {
    if (node.kind === 'computed') {
      for (const observer of node.observers) notify(observer, CHECK)
    } else {
      pending.add(node)
    }
  }
}

// updateIfNecessary(source) can promote THIS node to DIRTY as a side effect (a source that
// recomputes to a new value promotes its observers) — which TS control-flow narrowing cannot
// see, so read the (possibly just-mutated) state through a call rather than inline.
function isDirty(node: Observer): boolean {
  return node.state === DIRTY
}

/** Bring a node up to date if needed: resolve CHECK by checking its sources, recompute if DIRTY. */
function updateIfNecessary(node: Observer): void {
  if (node.state === CHECK) {
    for (const source of node.sources) {
      if (source.kind === 'computed') {
        updateIfNecessary(source)
        if (isDirty(node)) break
      }
    }
  }
  if (isDirty(node)) node.update()
  node.state = CLEAN
}

/** Run queued effects (and any queued by their re-runs) synchronously. Microtask batching is C6. */
function flush(): void {
  if (flushing) return
  flushing = true
  try {
    while (pending.size > 0) {
      const running = pending
      pending = new Set()
      for (const node of running) {
        if (!node.disposed) updateIfNecessary(node)
      }
    }
  } finally {
    flushing = false
  }
}

/** Create a writable signal. */
export function signal<T>(initial: T, options?: SignalOptions<T>): WriteSignal<T> {
  const equals = options?.equals ?? Object.is
  let value = initial
  const node: SignalNode = { kind: 'signal', observers: new Set() }

  const accessor = (...args: [] | [T]): T | void => {
    if (args.length === 0) {
      track(node)
      return value
    }
    const next = args[0]
    if (equals(value, next)) return
    value = next
    for (const observer of node.observers) notify(observer, DIRTY)
    flush()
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
    state: DIRTY,
    update: () => {
      const previous = activeObserver
      activeObserver = node
      try {
        const next = compute()
        if (!hasValue || !equals(value, next)) {
          value = next
          hasValue = true
          // Value changed → observers waiting on us (CHECK) must actually recompute.
          for (const observer of node.observers) observer.state = DIRTY
        }
        // Unchanged → observers stay CHECK and resolve back to CLEAN without re-running.
      } finally {
        activeObserver = previous
      }
    },
  }

  return (): T => {
    updateIfNecessary(node)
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
    state: DIRTY,
    disposed: false,
    update: () => {
      if (node.disposed) return
      const previous = activeObserver
      activeObserver = node
      try {
        // C5 will clear stale sources before re-tracking and invoke a returned cleanup.
        run()
      } finally {
        activeObserver = previous
      }
    },
  }
  updateIfNecessary(node) // initial run (starts DIRTY): tracks its dependencies
  return () => {
    if (node.disposed) return
    node.disposed = true
    for (const source of node.sources) source.observers.delete(node)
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
