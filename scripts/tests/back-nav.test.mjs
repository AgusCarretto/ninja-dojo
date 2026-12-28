import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBackNav } from '../../lib/back-nav.ts'

test('sin Atrás, no se considera vuelta', () => {
    const nav = createBackNav(() => 1000)
    assert.equal(nav.cameBack(), false)
})

test('justo después de Atrás, sí', () => {
    let now = 1000
    const nav = createBackNav(() => now)
    nav.mark()
    now = 1500
    assert.equal(nav.cameBack(), true)
})

test('un rato después de Atrás, ya no', () => {
    let now = 1000
    const nav = createBackNav(() => now)
    nav.mark()
    now = 1000 + 3500
    assert.equal(nav.cameBack(), false)
})
