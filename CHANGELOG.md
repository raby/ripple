# Changelog

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Project scaffold (slice C1): TypeScript (strict) library set up for ESM + `.d.ts` via tsup, vitest,
  ESLint (flat config), GitHub Actions CI, MIT licence, and the fixed public API surface —
  `signal` / `computed` / `effect` / `batch` / `untrack` — as typed stubs, with a test that pins the
  surface. Implementations land in the following slices.
