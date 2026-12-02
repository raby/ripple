// @raby/ripple — tiny, zero-dependency fine-grained reactivity.
//
// The public API surface + types are fixed (locked in C1). All primitives are implemented:
// signal + effect (C2), computed (C3), glitch-free three-state propagation with an equality
// short-circuit (C4), dynamic dependencies + effect cleanup callbacks + leak-free teardown (C5),
// and microtask batching + batch/untrack + cycle detection + effect error isolation (C6). Reads
// (signal/computed) are always synchronous and glitch-free; effect side effects are auto-batched to a
// microtask, and a throwing effect is isolated (the first error is re-thrown once the flush settles).
// 0.2.0 adds ownership (scope(), and effects owning what their runs create) and debug names.

/** Options shared by {@link signal} and {@link computed}. */
export interface SignalOptions<T> {
  /**
   * Custom equality. A signal write, or a computed re-evaluation, that produces a value
   * `equals`-equal to the previous one does not propagate. Defaults to `Object.is`.
   */
  equals?: (a: T, b: T) => boolean
  /** A name for debugging, used by computeds: it appears in the cycle error that names the loop. */
  name?: string
}

/** Options for {@link effect}. */
export interface EffectOptions {
  /** A name for debugging, shown in the error when effects keep re-triggering each other. */
  name?: string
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
// Each reactive node is CLEAN, CHECK (a transitive source may have changed) or DIRTY (a direct
// source changed). A write marks its direct observers DIRTY and, as each node first leaves CLEAN,
// pushes CHECK downstream (computeds) or queues it (effects). Reading a computed resolves it
// lazily and synchronously; effects are flushed on a microtask (or synchronously at the end of a
// batch()). A computed that recomputes to an unchanged value leaves its observers as CHECK, so
// they resolve back to CLEAN without re-running — the equality short-circuit that makes
// propagation glitch-free and exactly-once.

const CLEAN = 0
const CHECK = 1
const DIRTY = 2
type State = typeof CLEAN | typeof CHECK | typeof DIRTY

// A runaway flush (mutually-triggering effects) is capped rather than hanging.
const CYCLE_LIMIT = 10_000

interface SignalNode {
  kind: 'signal'
  observers: Set<Observer>
}

interface ComputedNode {
  kind: 'computed'
  name: string | undefined
  observers: Set<Observer>
  sources: Set<Subject>
  state: State
  running: boolean
  update: () => void
}

interface EffectNode {
  kind: 'effect'
  name: string | undefined
  sources: Set<Subject>
  state: State
  disposed: boolean
  /** The effect whose run created this one (directly or through a scope), if any. */
  parent: EffectNode | null
  update: () => void
}

type Subject = SignalNode | ComputedNode
type Observer = ComputedNode | EffectNode

let activeObserver: Observer | null = null
let pending = new Set<EffectNode>()
let flushing = false
let batchDepth = 0
let scheduled = false

// --- ownership ----------------------------------------------------------------------------------
// An owner collects the disposers of the effects and scopes created while it is active. A scope()
// is an owner; so is each run of an effect, which is disposed before the effect's next run and when
// the effect itself is disposed. Computeds own nothing: they are lazy and release themselves when
// unobserved. The children set is created on first use, since most effect runs create nothing.

interface Owner {
  children: Set<Disposer> | undefined
  disposed: boolean
  /** The effect this owner belongs to, directly or through enclosing scopes, if any. */
  effect: EffectNode | null
}

/** Record `dispose` with `owner` (if any and still live), so disposing the owner disposes it. */
function adopt(owner: Owner | null, dispose: Disposer): void {
  if (owner && !owner.disposed) (owner.children ??= new Set()).add(dispose)
}

let activeOwner: Owner | null = null

/** Run `fn` with `owner` (or no owner) collecting what it creates. */
function withOwner<T>(owner: Owner | null, fn: () => T): T {
  const previous = activeOwner
  activeOwner = owner
  try {
    return fn()
  } finally {
    activeOwner = previous
  }
}

/** Dispose everything `owner` collected, newest first. Every disposer runs even if one throws; the
 *  first error is re-thrown afterwards. */
function disposeOwner(owner: Owner): void {
  if (owner.disposed) return
  owner.disposed = true
  const children = owner.children
  owner.children = undefined
  if (!children) return
  let error: unknown
  let hasError = false
  for (const dispose of [...children].reverse()) {
    try {
      dispose()
    } catch (err) {
      if (!hasError) {
        hasError = true
        error = err
      }
    }
  }
  if (hasError) throw error
}

// Computeds being evaluated, outermost first, so a cycle error can name the loop.
const computing: ComputedNode[] = []

function label(node: { name: string | undefined }): string {
  return node.name ?? '(unnamed)'
}

/** Link the running observer to a subject it just read (both directions). */
function track(subject: Subject): void {
  const observer = activeObserver
  if (observer) {
    subject.observers.add(observer)
    observer.sources.add(subject)
  }
}

/**
 * Raise an observer to `state`. On its first move off CLEAN it pushes CHECK to its own observers
 * (computed) or queues itself (effect); a later CHECK→DIRTY does not re-propagate, since CHECK
 * already reached downstream.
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

/**
 * Bring a queued effect up to date, isolating any error into `fail`. An effect created by another
 * effect's run is disposed when that parent re-runs, so a pending parent runs first: the child is
 * then either disposed (and skipped) or still current, and never runs once more for a parent run
 * that is about to replace it.
 */
function runEffect(node: EffectNode, fail: (err: unknown) => void): void {
  const parent = node.parent
  if (parent && !parent.disposed && parent.state !== CLEAN) runEffect(parent, fail)
  if (node.disposed) return
  try {
    updateIfNecessary(node)
  } catch (err) {
    node.state = CLEAN // reset the throwing effect so it can re-run later, not wedge DIRTY
    fail(err)
  }
}

/** Run queued effects (and any queued by their re-runs). Synchronous; scheduled on a microtask.
 *  Effects are isolated: one that throws does not stop the others; the first error is re-thrown after
 *  the flush settles (so it surfaces to the batch caller, or as an unhandled rejection on the microtask). */
function flush(): void {
  if (flushing) return
  flushing = true
  let generations = 0
  let error: unknown
  let hasError = false
  const fail = (err: unknown): void => {
    if (!hasError) {
      hasError = true
      error = err
    }
  }
  try {
    while (pending.size > 0) {
      if (++generations > CYCLE_LIMIT) {
        const looping = [...pending].slice(0, 5).map(label).join(', ')
        pending = new Set()
        throw new Error(`ripple: cycle detected — effects did not settle (still re-running: ${looping})`)
      }
      const running = pending
      pending = new Set()
      for (const node of running) runEffect(node, fail)
    }
  } finally {
    flushing = false
  }
  if (hasError) throw error
}

function runScheduledFlush(): void {
  scheduled = false
  flush()
}

/** Queue a microtask flush, unless we are inside a batch (which flushes at its end) or one is pending. */
function scheduleFlush(): void {
  if (scheduled || batchDepth > 0) return
  scheduled = true
  void Promise.resolve().then(runScheduledFlush)
}

/** An unobserved computed drops its own subscriptions (leak-free) and is marked DIRTY so a later
 *  read recomputes and re-tracks. */
function release(node: ComputedNode): void {
  for (const source of node.sources) {
    source.observers.delete(node)
    if (source.kind === 'computed' && source.observers.size === 0) release(source)
  }
  node.sources.clear()
  node.state = DIRTY
}

/** Unsubscribe an observer from the sources it no longer reads (kept deps are left untouched, so
 *  shared computeds are never needlessly released or recomputed). */
function unsubscribeStale(node: Observer, prevSources: Set<Subject>): void {
  for (const source of prevSources) {
    if (!node.sources.has(source)) {
      source.observers.delete(node)
      if (source.kind === 'computed' && source.observers.size === 0) release(source)
    }
  }
}

/** Run `body` as `node`, tracking a fresh dependency set, then drop the deps it stopped reading. */
function runTracked(node: Observer, body: () => void): void {
  const prevObserver = activeObserver
  const prevSources = node.sources
  node.sources = new Set<Subject>()
  activeObserver = node
  try {
    body()
  } finally {
    activeObserver = prevObserver
    unsubscribeStale(node, prevSources)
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
    scheduleFlush()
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
    name: options?.name,
    observers: new Set(),
    sources: new Set(),
    state: DIRTY,
    running: false,
    update: () => {
      if (node.running) {
        const loop = [...computing.slice(computing.indexOf(node)), node].map(label).join(' → ')
        throw new Error(`ripple: cycle detected — a computed depends on itself: ${loop}`)
      }
      node.running = true
      computing.push(node)
      // A computed owns nothing: an effect created while computing is not tied to whichever effect
      // happened to trigger the read. (Swapped inline, not via withOwner: this is the hot path.)
      const previousOwner = activeOwner
      activeOwner = null
      try {
        runTracked(node, () => {
          const next = compute()
          if (!hasValue || !equals(value, next)) {
            value = next
            hasValue = true
            // Value changed → observers waiting on us (CHECK) must actually recompute.
            for (const observer of node.observers) observer.state = DIRTY
          }
          // Unchanged → observers stay CHECK and resolve back to CLEAN without re-running.
        })
      } finally {
        activeOwner = previousOwner
        computing.pop()
        node.running = false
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
 *
 * Effects and scopes created inside a run belong to that run: they are disposed before the next run
 * and when this effect is disposed, so nested effects never outlive the run that made them. An effect
 * created inside a {@link scope} (or inside another effect's run) is disposed along with it.
 */
export function effect(run: () => void | Disposer, options?: EffectOptions): Disposer {
  let cleanup: Disposer | undefined
  let runOwner: Owner | null = null
  const owner = activeOwner
  // Dispose what the previous run created, then run its cleanup (even if a child's disposal threw).
  const runCleanup = (): void => {
    const children = runOwner
    runOwner = null
    try {
      if (children) disposeOwner(children)
    } finally {
      if (cleanup) {
        const fn = cleanup
        cleanup = undefined
        fn()
      }
    }
  }
  const node: EffectNode = {
    kind: 'effect',
    name: options?.name,
    sources: new Set(),
    state: DIRTY,
    disposed: false,
    parent: owner?.effect ?? null,
    update: () => {
      if (node.disposed) return
      runCleanup() // dispose the previous run's children and run its cleanup before re-running
      const children: Owner = { children: undefined, disposed: false, effect: node }
      runOwner = children
      const previousOwner = activeOwner
      activeOwner = children
      try {
        runTracked(node, () => {
          const result = run()
          cleanup = typeof result === 'function' ? result : undefined
        })
      } finally {
        activeOwner = previousOwner
      }
    },
  }
  const dispose: Disposer = () => {
    if (node.disposed) return
    node.disposed = true
    owner?.children?.delete(dispose)
    try {
      runCleanup()
    } finally {
      const prevSources = node.sources
      node.sources = new Set<Subject>()
      unsubscribeStale(node, prevSources) // detach from all sources + release now-unobserved computeds
    }
  }
  adopt(owner, dispose)
  updateIfNecessary(node) // initial run is synchronous; re-runs are microtask-batched
  return dispose
}

/**
 * Run `fn` and own every effect (and nested scope) it creates, so they can be disposed together:
 * returns a disposer that disposes them all, newest first. A scope created inside an effect's run
 * belongs to that run, like an effect would. If `fn` throws, whatever it created so far is disposed
 * and the error re-thrown.
 *
 * ```ts
 * const stop = scope(() => {
 *   effect(() => render(list()))
 *   effect(() => save(list()))
 * })
 * stop() // both effects stop
 * ```
 */
export function scope(fn: () => void): Disposer {
  const parent = activeOwner
  const owner: Owner = { children: undefined, disposed: false, effect: parent?.effect ?? null }
  const dispose: Disposer = () => {
    parent?.children?.delete(dispose)
    disposeOwner(owner)
  }
  adopt(parent, dispose)
  try {
    withOwner(owner, fn)
  } catch (err) {
    try {
      dispose()
    } catch {
      // the original error wins over any error from disposing
    }
    throw err
  }
  return dispose
}

/**
 * Coalesce writes: run `fn`, then flush effects once, synchronously, at the end of the outermost
 * batch (instead of on the microtask). Reads inside stay current. Returns `fn`'s result.
 */
export function batch<T>(fn: () => T): T {
  batchDepth++
  try {
    return fn()
  } finally {
    batchDepth--
    if (batchDepth === 0) flush()
  }
}

/** Read reactive values inside `fn` without subscribing the current observer to them. */
export function untrack<T>(fn: () => T): T {
  const previous = activeObserver
  activeObserver = null
  try {
    return fn()
  } finally {
    activeObserver = previous
  }
}
