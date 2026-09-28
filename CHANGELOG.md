# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Project scaffold (slice C1): TypeScript (strict) library set up for ESM + `.d.ts` via tsup, vitest,
  ESLint (flat config), GitHub Actions CI, MIT licence, and the fixed public API surface —
  `signal` / `computed` / `effect` / `batch` / `untrack` — as typed stubs, with a test that pins the
  surface. Implementations land in the following slices.
- `signal` and `effect` (slice C2): reactive values with automatic dependency tracking via an
  active-observer pointer, an `Object.is` (or custom `equals`) write short-circuit, synchronous re-run of
  dependent effects, and a disposer that detaches an effect. Microtask batching (C6), `computed` (C3),
  glitch-free propagation (C4) and stale-dependency + cleanup handling (C5) follow.
- `computed` (slice C3): lazy, cached, self-tracking derived values. The internal graph was generalised
  to a shared subject/observer model (a computed is both), with push-the-dirt / pull-the-value
  propagation — a write flags transitive computeds dirty and re-runs the affected effects, and a dirty
  computed recomputes on read. Correct for chains and diamonds; exactly-once with an equality
  short-circuit follows in C4.
- Glitch-free propagation (slice C4): replaced the dirty-boolean model with three-state
  (clean/check/dirty) push-pull marking plus an equality short-circuit. A write marks direct observers
  dirty and pushes "check" downstream; reads resolve lazily, and a computed that recomputes to an
  unchanged value leaves its observers untouched. Effects now run at most once per change, and only when
  a value they depend on actually changed (the C3 over-runs are gone); diamonds are never seen
  half-updated. Effects flush synchronously via a queue for now (microtask batching is C6).
- Dynamic dependencies, cleanup + leak-free teardown (slice C5): observers track a fresh source set each
  run and unsubscribe only the dependencies they stopped reading — kept deps are never touched, so shared
  computeds are neither needlessly released nor recomputed, and conditional reads no longer over-fire.
  Effects run their returned cleanup before each re-run and on dispose. When a computed loses its last
  observer it releases its own subscriptions (recursively) and recomputes fresh on a later read, so
  disposed graphs are collectable.
- Microtask batching + batch/untrack + cycle detection + error isolation (slice C6): effect side effects
  flush on a microtask, so multiple writes in a tick auto-coalesce into a single re-run (reads stay
  synchronous and glitch-free). The initial effect run stays synchronous. `batch(fn)` coalesces writes and
  flushes effects once, synchronously, at the end of the outermost batch; `untrack(fn)` reads without
  subscribing. Cycle detection throws on a self- or mutually-recursive computed, and a runaway effect
  flush is capped rather than hanging. Effects are isolated: one that throws does not stop the others, and
  the first error is re-thrown once the flush settles.
- Rigour: a differential property test (slice C7). ripple's lazy, cached, glitch-free propagation is
  asserted equal to a brute-force recompute-everything oracle over 250 random dependency graphs (mixed
  signals + computeds, random shapes and operators) evolving through 50 random writes each — ~12,500 graph
  states, seeded for reproducibility. The reactive counterpart of motes' oracle test: correctness is
  pinned, not spot-checked. (Glitch, dynamic-dependency, disposal and cycle behaviours have focused tests
  from C4–C6.)
- Benchmark (slice C8): a self-contained `performance.now()` harness (`bench/bench.mjs`; `npm run bench`
  builds first). Honest as-measured figures now in the README — signal write ~4 ns (~260M ops/s), cached
  computed read ~6 ns (~165M ops/s), propagation linear in the affected subgraph (~95 ns/level on a
  100-deep chain). Reads are O(1); the caching win over recompute grows with the work saved (~3× for a
  trivial 20-term aggregate). Correctness-first, not micro-optimised; no inflated claims.
