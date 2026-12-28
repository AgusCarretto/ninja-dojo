import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EVENTS, EVENT_BY_ID, activeEvents, isEventActive, daysLeft, daysLeftLabel } from '../../lib/events/seasons.ts'

const at = iso => new Date(iso)
const SEASONS = ['summer', 'autumn', 'winter', 'spring']

test('catálogo de eventos', () => {
    assert.deepEqual(EVENTS.map(e => e.id), ['new_year', 'summer', 'autumn', 'winter', 'spring'])
    assert.equal(EVENT_BY_ID.new_year.itemId, 'decor_kadomatsu')
    assert.equal(EVENT_BY_ID.winter.itemId, 'decor_snowman')
})

test('28 de diciembre: Año Nuevo y Verano a la vez', () => {
    assert.deepEqual(activeEvents(at('2026-12-28T15:00:00Z')), ['new_year', 'summer'])
})

test('la medianoche que cuenta es la de UTC−3', () => {
    // 27/12 22:00 en Uruguay (ya es 28 en UTC)
    assert.deepEqual(activeEvents(at('2026-12-28T01:00:00Z')), ['summer'])
    // 28/12 23:30 en Uruguay (ya es 29 en UTC)
    assert.ok(activeEvents(at('2026-12-29T02:30:00Z')).includes('new_year'))
})

test('Año Nuevo termina el 6 de enero inclusive', () => {
    assert.ok(isEventActive('new_year', at('2027-01-06T15:00:00Z')))
    assert.ok(!isEventActive('new_year', at('2027-01-07T15:00:00Z')))
})

test('bordes de las estaciones', () => {
    const season = iso => activeEvents(at(iso)).filter(id => id !== 'new_year')
    assert.deepEqual(season('2027-03-20T15:00:00Z'), ['summer'])
    assert.deepEqual(season('2027-03-21T15:00:00Z'), ['autumn'])
    assert.deepEqual(season('2027-06-20T15:00:00Z'), ['autumn'])
    assert.deepEqual(season('2027-06-21T15:00:00Z'), ['winter'])
    assert.deepEqual(season('2027-09-20T15:00:00Z'), ['winter'])
    assert.deepEqual(season('2027-09-21T15:00:00Z'), ['spring'])
    assert.deepEqual(season('2027-12-20T15:00:00Z'), ['spring'])
    assert.deepEqual(season('2027-12-21T15:00:00Z'), ['summer'])
})

test('todos los días del año hay exactamente una estación', () => {
    for (let d = 0; d < 365; d++) {
        const now = new Date(Date.UTC(2027, 0, 1, 15) + d * 86400e3)
        const n = activeEvents(now).filter(id => SEASONS.includes(id)).length
        assert.equal(n, 1, now.toISOString())
    }
})

test('días que quedan (hoy cuenta)', () => {
    const now = at('2026-12-28T15:00:00Z')
    assert.equal(daysLeft('new_year', now), 10)
    assert.equal(daysLeft('summer', now), 83)
    assert.equal(daysLeft('new_year', at('2027-01-06T15:00:00Z')), 1)
    assert.equal(daysLeft('autumn', now), 0)
})

test('texto de días que quedan', () => {
    assert.equal(daysLeftLabel(1), '¡Último día!')
    assert.equal(daysLeftLabel(5), 'Quedan 5 días')
})

test('saleState: siempre, a la venta o terminado', async () => {
    const { saleState } = await import('../../lib/events/seasons.ts')
    const { DECOR_BY_ID } = await import('../../lib/constants/decor.ts')
    const now = at('2026-12-28T15:00:00Z')
    assert.equal(saleState(DECOR_BY_ID.decor_bonsai, now), 'always')
    assert.equal(saleState(DECOR_BY_ID.decor_kadomatsu, now), 'on_sale')
    assert.equal(saleState(DECOR_BY_ID.decor_momiji, now), 'ended')
})

test('splitShop: franja de tiempo limitado y colección', async () => {
    const { splitShop } = await import('../../lib/events/seasons.ts')
    const { DECOR_ITEMS } = await import('../../lib/constants/decor.ts')
    const now = at('2026-12-28T15:00:00Z')
    const { limited, regular } = splitShop(DECOR_ITEMS, now, {})
    assert.deepEqual(limited.map(l => [l.item.id, l.event.id, l.daysLeft]), [['decor_kadomatsu', 'new_year', 10], ['decor_furin', 'summer', 83]])
    assert.ok(!regular.some(i => i.season), 'los de evento terminado que no tenés no aparecen')
    assert.ok(regular.some(i => i.id === 'decor_bonsai'))
    const owned = splitShop(DECOR_ITEMS, now, { decor_momiji: 1 })
    assert.ok(owned.regular.some(i => i.id === 'decor_momiji'), 'el que ya tenés sigue en tu colección')
    assert.ok(!owned.regular.some(i => i.id === 'decor_kadomatsu'), 'los activos van solo en la franja')
})
