# ripple

**Tiny, zero-dependency fine-grained reactivity for TypeScript** — `signal`, `computed` and `effect`
with automatic dependency tracking and **glitch-free** propagation. The reactive core, nothing more:
no framework, no JSX. Framework-agnostic, ships as ESM with types.

> **Status: in development.** The public API and types are fixed (below); the implementation is landing
> slice by slice. See the design in the [portfolio design doc](https://github.com/raby/new-website)
> (`docs/SIGNALS_UI_DESIGN.md`).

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
- `computed(fn, { equals? })` — a lazy, cached, derived value that tracks its own dependencies.
- `effect(fn)` — runs `fn`, re-running when its dependencies change; returns a disposer. `fn` may return a
  cleanup function, run before each re-run and on dispose.
- `batch(fn)` — coalesce multiple writes into a single propagation.
- `untrack(fn)` — read reactive values without subscribing.

**Semantics:** effects are batched on a microtask; a value equal to its previous (via `equals`, default
`Object.is`) does not propagate; a re-computed value that is unchanged cuts propagation there; cycles throw.

## Why

Fine-grained reactivity — the model behind Solid, Angular signals, Svelte 5 runes and Vue Vapor — as a
small, dependency-free primitive you can drop into anything. Correctness is the point: propagation is
**glitch-free** (a diamond `D = B(a) + C(a)` recomputes once, never on half-updated state) and proven by a
differential test against a brute-force "recompute everything" oracle.

## Licence

[MIT](LICENSE) © Raby Whyte
