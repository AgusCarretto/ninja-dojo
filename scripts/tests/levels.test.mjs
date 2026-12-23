import { test } from 'node:test'
import assert from 'node:assert/strict'
import { xpForLevel, totalXpToReach } from '../../lib/levels.ts'

test('XP para pasar de nivel: 50 + 25 por nivel', () => {
    assert.equal(xpForLevel(1), 75)
    assert.equal(xpForLevel(4), 150)
})

test('XP total para llegar a cada nivel', () => {
    const want = { 1: 0, 2: 75, 4: 300, 5: 450, 7: 825, 10: 1575, 15: 3325 }
    for (const [lvl, xp] of Object.entries(want)) assert.equal(totalXpToReach(Number(lvl)), xp, `nivel ${lvl}`)
})

import { levelUpDue } from '../../lib/levels.ts'

test('festejo de nivel pendiente solo si el nivel es mayor al último festejado', () => {
    assert.equal(levelUpDue(5, 4), true)
    assert.equal(levelUpDue(5, 5), false)
    assert.equal(levelUpDue(5, null), false)
    assert.equal(levelUpDue(3, 5), false)
})
