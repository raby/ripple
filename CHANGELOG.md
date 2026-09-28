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
