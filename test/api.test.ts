import { describe, it, expect } from 'vitest'
import * as ripple from '../src/index'

// C1 scaffold: lock the public API surface and prove the toolchain end-to-end.
// Each stub throws until its slice lands; these "throws until implemented" checks
// get replaced by real behaviour tests as C2+ implement each primitive.
describe('@raby/ripple — public API surface (C1 scaffold)', () => {
  it('exports the five core functions', () => {
    for (const name of ['signal', 'computed', 'effect', 'batch', 'untrack'] as const) {
      expect(typeof ripple[name], name).toBe('function')
    }
  })

  it('stubs throw until implemented', () => {
    expect(() => ripple.signal(0)).toThrow(/not implemented/)
    expect(() => ripple.computed(() => 1)).toThrow(/not implemented/)
    expect(() => ripple.effect(() => {})).toThrow(/not implemented/)
    expect(() => ripple.batch(() => 1)).toThrow(/not implemented/)
    expect(() => ripple.untrack(() => 1)).toThrow(/not implemented/)
  })
})
