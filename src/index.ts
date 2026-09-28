// @raby/ripple — tiny, zero-dependency fine-grained reactivity.
//
// This is the C1 scaffold: the public API surface and its types are fixed here; the
// implementations land in later slices (glitch-free push-pull with three-state
// clean/check/dirty marking + an equality short-circuit). Each stub throws until its
// slice implements it, so the shape is locked and type-checked from day one.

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

/** Create a writable signal. */
export function signal<T>(initial: T, options?: SignalOptions<T>): WriteSignal<T> {
  void initial
  void options
  throw new Error('ripple: signal() is not implemented yet (slice C2)')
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
  void run
  throw new Error('ripple: effect() is not implemented yet (slice C2)')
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
