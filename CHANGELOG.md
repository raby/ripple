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
