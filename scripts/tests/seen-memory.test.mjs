import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSeenMemory } from '../../lib/seen-memory.ts'
import { levelUpDue } from '../../lib/levels.ts'

test('sin nada recordado, manda lo que vino del servidor', () => {
    const m = createSeenMemory()
    assert.equal(m.floor('level:u1', 6), 6)
    assert.equal(m.floor('level:u1', null), null)
})

test('volver con Atrás (dato viejo del caché) no repite el festejo ya visto', () => {
    const m = createSeenMemory()
    // llegó a nivel 7 con level_seen 6: festeja y cierra el modal
    assert.equal(levelUpDue(7, m.floor('level:u1', 6)), true)
    m.remember('level:u1', 7)
    // Atrás: la página guardada trae level_seen 6 otra vez
    assert.equal(levelUpDue(7, m.floor('level:u1', 6)), false)
})

test('un nivel nuevo de verdad se festeja igual', () => {
    const m = createSeenMemory()
    m.remember('level:u1', 7)
    assert.equal(levelUpDue(8, m.floor('level:u1', 7)), true)
})

test('lo recordado es por cuenta y nunca baja', () => {
    const m = createSeenMemory()
    m.remember('zones:u1', 7)
    m.remember('zones:u1', 4)
    assert.equal(m.floor('zones:u1', 0), 7)
    assert.equal(m.floor('zones:u2', 0), 0)
})
