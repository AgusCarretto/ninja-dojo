import { test } from 'node:test'
import assert from 'node:assert/strict'
import { revealAt, REVEAL, displayZoneStates } from '../../lib/island/zone-reveal.ts'

test('al empezar, la cámara vuela y la isla todavía no sube', () => {
    const r = revealAt(0.2)
    assert.equal(r.phase, 'fly')
    assert.equal(r.t, 0)
    assert.equal(r.banner, false)
})

test('la isla sube de 0 a 1 durante la subida', () => {
    const mid = revealAt(REVEAL.fly + REVEAL.rise / 2)
    assert.equal(mid.phase, 'rise')
    assert.ok(Math.abs(mid.t - 0.5) < 1e-9)
    assert.equal(revealAt(REVEAL.fly + REVEAL.rise).t, 1)
})

test('el cartel aparece cuando el puente se termina de armar y dura hasta el final', () => {
    assert.equal(revealAt(REVEAL.fly + REVEAL.rise * 0.5).banner, false)
    assert.equal(revealAt(REVEAL.fly + REVEAL.rise * 0.95).banner, true)
    assert.equal(revealAt(REVEAL.fly + REVEAL.rise + REVEAL.hold - 0.01).banner, true)
})

test('termina después de mostrar el cartel', () => {
    const end = REVEAL.fly + REVEAL.rise + REVEAL.hold
    assert.equal(revealAt(end - 0.01).phase, 'hold')
    assert.equal(revealAt(end).phase, 'done')
    assert.equal(revealAt(end).t, 1)
})

test('las zonas que esperan su escena se ven cerradas; la que se está mostrando, abierta', () => {
    const s = displayZoneStates(10, ['onsen', 'zen'], null)
    assert.deepEqual(s, { bamboo: 'open', onsen: 'locked', zen: 'locked' })
    const during = displayZoneStates(10, ['onsen', 'zen'], 'onsen')
    assert.deepEqual(during, { bamboo: 'open', onsen: 'open', zen: 'locked' })
})

test('sin cola, las zonas siguen el nivel', () => {
    assert.deepEqual(displayZoneStates(4, [], null), { bamboo: 'open', onsen: 'locked', zen: 'locked' })
})
