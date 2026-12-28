import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withArticle, giftMessage, pendingGifts, openedItems, giftBlocker, GIFTS_PER_DAY } from '../../lib/gifts.ts'
import { DECOR_BY_ID } from '../../lib/constants/decor.ts'

const now = new Date('2026-12-28T15:00:00Z')

test('artículo según el objeto', () => {
    assert.equal(withArticle('Cerezo Joven'), 'un Cerezo Joven')
    assert.equal(withArticle('Estatua Kitsune'), 'una Estatua Kitsune')
    assert.equal(withArticle('Fuente Shishi-odoshi'), 'una Fuente Shishi-odoshi')
    assert.equal(withArticle('Campana del Templo'), 'una Campana del Templo')
    assert.equal(withArticle('Manta de Hanami'), 'una Manta de Hanami')
})

test('mensaje del regalo', () => {
    assert.equal(giftMessage('Kai', 'Cerezo Joven'), '¡Kai te regaló un Cerezo Joven!')
    assert.equal(giftMessage(null, 'Gong de Bronce'), '¡Un aliado te regaló un Gong de Bronce!')
})

test('regalos sin abrir, en orden de llegada', () => {
    const items = [
        { id: 'a', item_id: 'decor_bonsai', gift_from: null, gift_opened: true, created_at: '2026-12-01' },
        { id: 'b', item_id: 'decor_gong', gift_from: 'u2', gift_opened: false, created_at: '2026-12-28T10:00:00Z', giver: { username: 'Kai' } },
        { id: 'c', item_id: 'decor_sakura', gift_from: 'u3', gift_opened: false, created_at: '2026-12-27T10:00:00Z', giver: null },
        { id: 'd', item_id: 'decor_zen', gift_from: 'u2', gift_opened: true, created_at: '2026-12-20' },
        { id: 'e', item_id: 'decor_bonsai', placed: false },
    ]
    assert.deepEqual(pendingGifts(items).map(g => [g.id, g.itemId, g.from]), [['c', 'decor_sakura', null], ['b', 'decor_gong', 'Kai']])
})

test('qué impide regalar (igual que el servidor)', () => {
    const ok = { gold: 1000, level: 5, now }
    assert.equal(giftBlocker(DECOR_BY_ID.decor_sakura, ok), null)
    assert.equal(giftBlocker(DECOR_BY_ID.decor_dragon, ok), 'Nivel insuficiente')
    assert.equal(giftBlocker(DECOR_BY_ID.decor_sakura, { ...ok, gold: 10 }), 'Oro insuficiente')
    assert.equal(giftBlocker(DECOR_BY_ID.decor_momiji, ok), 'Este objeto es de un evento que ya terminó')
    assert.equal(giftBlocker(DECOR_BY_ID.decor_kadomatsu, ok), null)
    assert.equal(GIFTS_PER_DAY, 5)
})

test('un regalo sin abrir de una cuenta borrada sigue esperando (de "Un aliado")', () => {
    const items = [{ id: 'g', item_id: 'decor_bell', gift_from: null, gift_opened: false, created_at: '2026-12-28T10:00:00Z', giver: null }]
    assert.deepEqual(pendingGifts(items), [{ id: 'g', itemId: 'decor_bell', from: null }])
})

test('openedItems: los regalos sin abrir no se ven ni se cuentan', () => {
    const items = [
        { id: 'a', item_id: 'decor_bell' },
        { id: 'b', item_id: 'decor_bell', gift_from: 'x', gift_opened: true },
        { id: 'c', item_id: 'decor_bell', gift_from: 'x', gift_opened: false },
        { id: 'd', item_id: 'decor_bell', gift_from: null, gift_opened: false },
    ]
    assert.deepEqual(openedItems(items).map(i => i.id), ['a', 'b'])
})
