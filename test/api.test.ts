import { describe, it, expect } from 'vitest'
import * as ripple from '../src/index'

// C1 scaffold: lock the public API surface and prove the toolchain end-to-end.
// Each stub throws until its slice lands; these "throws until implemented" checks
// get replaced by real behaviour tests as C2+ implement each primitive.
describe('@raby/ripple — public API surface', () => {
  it('exports the six core functions', () => {
    for (const name of ['signal', 'computed', 'effect', 'scope', 'batch', 'untrack'] as const) {
      expect(typeof ripple[name], name).toBe('function')
    }
  })
})

describe('@raby/ripple/resource', () => {
  it('is its own entry point: the core does not export resource', async () => {
    const entry = await import('../src/resource')
    expect(typeof entry.resource).toBe('function')
    expect('resource' in ripple).toBe(false)
  })
})
