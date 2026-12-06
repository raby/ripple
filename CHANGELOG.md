# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/).

## [0.3.0] - 2026-12-06

### Added
- `resource(source, fetcher, { debounce?, name? })`, in a new entry point, `@raby/ripple/resource`:
  async data as `value`, `loading` and `error` signals, with `refetch()` and `dispose()`. Only `source`
  is tracked, and an equal source does not refetch; returning `undefined` fetches nothing. A new source
  aborts the previous request through its `AbortSignal`, and a superseded answer is ignored even if the
  fetcher ignores the signal. The value is kept while reloading. An optional debounce waits for the
  source to settle (`loading` is already true). Created in a `scope` or an effect's run, it is disposed
  with it. It adds about 0.3 KB, with its own 512 B budget, and the core is unchanged.

### Changed
- The size check bundles each entry point before measuring, since the build now shares the core between
  the two through a common chunk. The core measures 1,365 B this way (1,383 B by the old method, which
  minified `dist/index.js` alone).

## [0.2.0] - 2026-12-02

### Added
- `scope(fn)`: runs `fn` and owns every effect and nested scope it creates; the returned disposer stops
  them all, newest first. If `fn` throws, what it created is disposed and the error re-thrown.
- Debug names: `computed` and `effect` accept `{ name }`. A computed cycle error names the
  loop (`a computed depends on itself: a → b → a`), and the "effects did not settle" error names the
  effects still re-running.
- A size budget in CI: the built package, minified and gzipped, must stay within 1.5 KB
  (`npm run size`; about 1.4 KB today, up from about 1 KB for 0.1.0).

### Changed
- **Nested effects are owned by the run that created them.** An effect created inside another effect's
  run is disposed before that effect re-runs and when it is disposed. In 0.1.0 such effects were never
  disposed, so each parent re-run added another live copy. A pending parent now runs before its
  children in a flush, so a child never runs for a parent run that is about to replace it.

## [0.1.0] - 2026-09-29

First release — a tiny, zero-dependency fine-grained reactivity core for TypeScript, shipped as ESM
with type declarations. Built in reviewed slices (C1–C8); the commit history has the step-by-step.

### Added
- `signal(initial, { equals? })` — a readable/writable reactive value.
- `computed(fn, { equals? })` — a lazy, cached, self-tracking derived value.
- `effect(fn)` — runs `fn` and re-runs it when its dependencies change; returns a disposer, and `fn`
  may return a cleanup that runs before each re-run and on dispose.
- `batch(fn)` — coalesces writes into a single flush, run synchronously at the end of the outermost batch.
- `untrack(fn)` — reads reactive values without subscribing the active observer.
- **Glitch-free propagation** via three-state (clean / check / dirty) push-pull marking with an equality
  short-circuit: every read is consistent, each node recomputes at most once per change, a diamond is
  never observed half-updated, and a recomputed-but-unchanged value stops propagating there.
- **Microtask-batched effects** (the initial run is synchronous; reads stay synchronous and glitch-free),
  **dynamic dependencies** (re-tracked each run, stale sources dropped), **cleanup and leak-free teardown**,
  **cycle detection** (throws rather than looping), and **error isolation** (one effect throwing does not
  stop the others; the first error is re-thrown once the flush settles).
- Correctness pinned by a **differential property test** against a brute-force recompute-everything oracle
  over ~12,500 random graph states, plus focused glitch / dynamic-dependency / disposal / cycle tests.
- A self-contained **benchmark** (`npm run bench`) with honest, as-measured figures (see the README).

[0.3.0]: https://github.com/raby/ripple/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/raby/ripple/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/raby/ripple/releases/tag/v0.1.0
