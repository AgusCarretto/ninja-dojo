import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DECOR_ITEMS, DECOR_BY_ID } from '../../lib/constants/decor.ts'
import { EVENTS } from '../../lib/events/seasons.ts'

test('cada evento tiene su objeto en el catálogo, marcado con su temporada', () => {
    for (const e of EVENTS) {
        const item = DECOR_BY_ID[e.itemId]
        assert.ok(item, `falta ${e.itemId}`)
        assert.equal(item.season, e.id)
        assert.equal(item.requiredLevel, 1, 'los de evento son para todos')
    }
})

test('solo los objetos de evento tienen temporada', () => {
    const eventItems = new Set(EVENTS.map(e => e.itemId))
    for (const i of DECOR_ITEMS) if (!eventItems.has(i.id)) assert.equal(i.season, undefined, i.id)
})

test('ids únicos', () => {
    assert.equal(new Set(DECOR_ITEMS.map(i => i.id)).size, DECOR_ITEMS.length)
})
