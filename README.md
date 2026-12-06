# ripple

[![CI](https://github.com/raby/ripple/actions/workflows/ci.yml/badge.svg)](https://github.com/raby/ripple/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@raby/ripple)](https://www.npmjs.com/package/@raby/ripple)

**Tiny, zero-dependency fine-grained reactivity for TypeScript** — `signal`, `computed` and `effect`
with automatic dependency tracking and **glitch-free** propagation. The reactive core, nothing more:
no framework, no JSX. Framework-agnostic, ships as ESM with types, and weighs **about 1.4 KB**
minified and gzipped (CI fails the build above a 1.5 KB budget; `npm run size` prints the figure).
Async data is an optional second entry point, `@raby/ripple/resource`, which adds about 0.3 KB.

## Install

```sh
npm install @raby/ripple
```

## 30-second example

```ts
import { signal, computed, effect, batch } from '@raby/ripple'

const count = signal(0)
const doubled = computed(() => count() * 2) // lazy + cached; tracks count automatically

const stop = effect(() => console.log('doubled is', doubled())) // logs "doubled is 0" (initial run is sync)

count(5)          // schedules a re-run on the microtask → soon logs "doubled is 10"
batch(() => {     // coalesce writes; effects flush once, synchronously, at the batch end
  count(1)
  count(2)
})                // logs "doubled is 4"

stop()            // dispose the effect
```

## API

- `signal(initial, { equals? })` — a readable/writable reactive value. `s()` reads (and subscribes the
  current computed/effect); `s(v)` writes.
- `computed(fn, { equals?, name? })` — a lazy, cached, derived value that tracks its own dependencies.
- `effect(fn, { name? })` — runs `fn`, re-running when its dependencies change; returns a disposer. `fn`
  may return a cleanup function, run before each re-run and on dispose.
- `scope(fn)` — runs `fn` and owns every effect (and nested scope) it creates; returns one disposer that
  stops them all, newest first.
- `batch(fn)` — coalesce multiple writes into a single propagation.
- `untrack(fn)` — read reactive values without subscribing.

**Semantics:** effects are batched on a microtask; a value equal to its previous (via `equals`, default
`Object.is`) does not propagate; a re-computed value that is unchanged cuts propagation there; cycles throw,
and the error names the loop from the `name`s given (`a computed depends on itself: total → tax → total`).

**Ownership:** an effect created inside another effect's run belongs to that run. It is disposed before
the parent re-runs and when the parent is disposed, so nested effects never pile up, and a pending parent
runs before its children so a child never runs for a parent run that is about to replace it.

```ts
const stop = scope(() => {
  effect(() => render(items()), { name: 'render' })
  effect(() => save(items()), { name: 'save' })
})
stop() // both effects stop
```

## Async data: `resource`

`resource(source, fetcher, { debounce?, name? })` turns a request into signals: `value()`, `loading()`
and `error()`. It lives in its own entry point, so the core stays small for anyone who does not need it.

```ts
import { signal, effect } from '@raby/ripple'
import { resource } from '@raby/ripple/resource'

const query = signal('')
const results = resource(
  () => { const q = query().trim(); return q.length < 2 ? undefined : q }, // undefined: fetch nothing
  (q, signal) => fetch(`/species?q=${encodeURIComponent(q)}`, { signal }).then((r) => r.json()),
  { debounce: 250 },
)

effect(() => render(results.value(), results.loading(), results.error()))
```

- **Only `source` is tracked.** It works like a computed, so an equal value (`'robin'` after `'robin '`
  is trimmed) does not refetch; what `fetcher` reads is not tracked.
- **The latest source wins.** A new source aborts the previous request through its `AbortSignal`, and an
  answer that arrives after it was superseded is ignored even if the fetcher ignores the signal.
- **`value` is kept while reloading** (a list does not blank out on each keystroke) and cleared when the
  source returns `undefined`. `error` is cleared when the next fetch starts.
- **`loading` is `true` from the moment a fetch is due**, debounce wait included, until it settles.
- **`refetch()`** fetches again for the current source, now, skipping the debounce. **`dispose()`** aborts
  what is in flight; a `scope` or effect run that creates the resource disposes it the same way.

## Why

Fine-grained reactivity — the model behind Solid, Angular signals, Svelte 5 runes and Vue Vapor — as a
small, dependency-free primitive you can drop into anything. Correctness is the point: propagation is
**glitch-free** (a diamond `D = B(a) + C(a)` recomputes once, never on half-updated state) and proven by a
differential test against a brute-force "recompute everything" oracle.

## Performance

Measured with `npm run bench` (a self-contained harness; figures from an Apple Silicon Mac):

| Operation | Cost |
|---|---|
| signal write (no observers) | ~4 ns (≈260M ops/s) |
| cached computed read | ~6 ns (≈165M ops/s) |
| signal write + computed recompute | ~70 ns |
| deep chain (100 levels): write root + read leaf | ~9.5 µs (~95 ns/level) |
| wide fan (100 computeds): write + effect, batched | ~13 µs |

Reads are the fast path: a cached derived value is **O(1)** (~6 ns) no matter how large the graph, so
reactivity pays off when derived state is read more often than its sources change, or when a computation
is expensive (a cached read beat recomputing a trivial 20-term aggregate by ~3× here — the margin grows
with the work saved). Propagation is linear in the *affected* subgraph. It is correctness-first, not
micro-optimised — each recompute re-tracks its dependencies through a fresh set, where a linked-list
scheme would shave the constant; honest numbers over an inflated headline.

## Releasing

Pushing a version tag publishes to npm from CI ([`release.yml`](.github/workflows/release.yml)): it
checks the tag matches `package.json`'s version and that `CHANGELOG.md` has an entry for it, runs the
`prepublishOnly` checks, publishes with provenance, and creates a GitHub Release from the CHANGELOG
entry. npm trusts the workflow directly (trusted publishing), so no npm token is stored: the one-time
setup is on npmjs.com, under `@raby/ripple` → Settings → Trusted publisher → GitHub Actions (user `raby`,
repository `ripple`, workflow `release.yml`).

Each release: bump the version in `package.json`, move `CHANGELOG.md`'s **Unreleased** entries into a
dated section, commit, then `git tag vX.Y.Z && git push origin vX.Y.Z`.

## Licence

[MIT](LICENSE) © Raby Whyte
