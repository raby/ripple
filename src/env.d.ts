// The few web-platform globals src/resource.ts uses. Every browser and Node 18+ has them; they are
// declared here, by hand and minimally, rather than by adding the DOM lib, so that the reactivity core
// (src/index.ts) keeps failing to compile if it ever reaches for document, window or timers.
// Not emitted: the published types name AbortSignal as a global, which resolves to the consumer's own
// (DOM or @types/node) declaration, so `fetch(url, { signal })` type-checks there.

interface AbortSignal {
  readonly aborted: boolean
}

declare const AbortController: {
  new (): { readonly signal: AbortSignal; abort(reason?: unknown): void }
}

declare function setTimeout(handler: () => void, ms?: number): unknown
declare function clearTimeout(id: unknown): void
