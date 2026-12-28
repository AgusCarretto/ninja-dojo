// El tablón del día: qué misiones tocan hoy, cuáles ya se hicieron y cuáles son de otros días
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localDay, isoDow, boardFor, repeatLabel, EVERY_DAY, TEMPLATES } from '../../lib/missions/board.ts'

const task = (over) => ({
    id: over.id, user_id: 'u', title: over.id, attribute: 'STR', is_boss: false,
    is_completed: false, created_at: '2026-12-01T10:00:00Z', completed_at: null,
    repeat_days: null, last_done_on: null, repeat_of: null, ...over,
})

test('localDay usa el día del celular, no el UTC', () => {
    // 23:30 del lunes 28 en Argentina (UTC-3) ya es martes 29 en UTC
    const d = new Date(2026, 11, 28, 23, 30)
    assert.equal(localDay(d), '2026-12-28')
    assert.equal(localDay(new Date(2026, 0, 5, 0, 1)), '2026-01-05')
})

test('isoDow: lunes 1 … domingo 7', () => {
    assert.equal(isoDow('2026-12-28'), 1) // lunes
    assert.equal(isoDow('2026-12-27'), 7) // domingo
    assert.equal(isoDow('2027-01-02'), 6) // sábado
})

test('para hoy: las de una vez sin cumplir y las diarias que tocan hoy y no se hicieron', () => {
    const today = '2026-12-28' // lunes
    const b = boardFor([
        task({ id: 'once' }),
        task({ id: 'daily', repeat_days: EVERY_DAY }),
        task({ id: 'daily-done', repeat_days: EVERY_DAY, last_done_on: today }),
        task({ id: 'daily-yesterday', repeat_days: EVERY_DAY, last_done_on: '2026-12-27' }),
        task({ id: 'weekend', repeat_days: [6, 7] }),
        task({ id: 'boss', is_boss: true, created_at: '2026-11-01T10:00:00Z' }),
    ], [], today)
    assert.deepEqual(b.pending.map(t => t.id), ['boss', 'once', 'daily', 'daily-yesterday'])
    assert.deepEqual(b.later.map(t => t.id), ['weekend'])
})

test('hechas hoy: las cumplidas con fecha local de hoy, la última primero', () => {
    const today = '2026-12-28'
    const at = (h) => new Date(2026, 11, 28, h, 0).toISOString()
    const b = boardFor([], [
        task({ id: 'a', is_completed: true, completed_at: at(8) }),
        task({ id: 'b', is_completed: true, completed_at: at(21) }),
        task({ id: 'ayer', is_completed: true, completed_at: new Date(2026, 11, 27, 23, 0).toISOString() }),
    ], today)
    assert.deepEqual(b.doneToday.map(r => r.task.id), ['b', 'a'])
})

test('avance del día: hechas sobre hechas + pendientes; completo solo si hizo algo y no queda nada', () => {
    const today = '2026-12-28'
    const done = [task({ id: 'd', is_completed: true, completed_at: new Date(2026, 11, 28, 9).toISOString() })]
    assert.deepEqual(boardFor([task({ id: 'p' })], done, today).progress, { done: 1, total: 2, complete: false })
    assert.deepEqual(boardFor([], done, today).progress, { done: 1, total: 1, complete: true })
    assert.deepEqual(boardFor([], [], today).progress, { done: 0, total: 0, complete: false })
    // una diaria que hoy no toca no cuenta para el avance
    assert.deepEqual(boardFor([task({ id: 'w', repeat_days: [6, 7] })], done, today).progress, { done: 1, total: 1, complete: true })
})

test('repeatLabel: nombres cortos y claros', () => {
    assert.equal(repeatLabel(null), null)
    assert.equal(repeatLabel(EVERY_DAY), 'Todos los días')
    assert.equal(repeatLabel([1, 2, 3, 4, 5]), 'Lun a vie')
    assert.equal(repeatLabel([6, 7]), 'Fines de semana')
    assert.equal(repeatLabel([5, 1, 3]), 'Lun · Mié · Vie')
})

test('plantillas: diarias listas para tocar, con título y atributo', () => {
    assert.ok(TEMPLATES.length >= 5)
    const attrs = new Set(TEMPLATES.map(t => t.attribute))
    assert.ok(attrs.size >= 4, 'que cubran varios atributos')
    for (const t of TEMPLATES) {
        assert.ok(t.title.length > 3 && t.title.length <= 40)
        assert.ok(['STR', 'INT', 'DEX', 'WIS', 'CHA'].includes(t.attribute))
        assert.ok(t.icon)
    }
})

test('nextDay: el próximo día que toca una diaria después de hoy', async () => {
    const { nextDay } = await import('../../lib/missions/board.ts')
    // hoy lunes (1)
    assert.equal(nextDay([6, 7], '2026-12-28'), 6)
    assert.equal(nextDay([1], '2026-12-28'), 1)        // la semana que viene
    assert.equal(nextDay([3, 5], '2027-01-01'), 3)     // viernes 1 → miércoles
    assert.equal(nextDay(null, '2026-12-28'), null)
})

test('una diaria cumplida hoy se sigue pudiendo editar: cada fila de "hechas" trae su diaria', async () => {
    const today = '2026-12-28'
    const daily = task({ id: 'walk', repeat_days: EVERY_DAY, last_done_on: today })
    const copy = task({ id: 'c1', repeat_of: 'walk', is_completed: true, completed_at: new Date(2026, 11, 28, 10).toISOString() })
    const once = task({ id: 'o', is_completed: true, completed_at: new Date(2026, 11, 28, 9).toISOString() })
    // su copia no llegó (más de las que trae la página): igual aparece, para poder editarla
    const lost = task({ id: 'lost', repeat_days: EVERY_DAY, last_done_on: today })
    const b = boardFor([daily, lost], [copy, once], today)
    assert.deepEqual(b.doneToday.map(r => [r.task.id, r.daily ? r.daily.id : null]), [['c1', 'walk'], ['o', null], ['lost', 'lost']])
    assert.equal(b.progress.done, 3)
})

test('returnsLabel: cuándo vuelve una diaria después de cumplirla', async () => {
    const { returnsLabel } = await import('../../lib/missions/board.ts')
    assert.equal(returnsLabel(EVERY_DAY, '2026-12-28'), 'Vuelve mañana al tablón')
    assert.equal(returnsLabel([1, 3, 5], '2026-12-28'), 'Vuelve el miércoles al tablón')
    assert.equal(returnsLabel([1], '2026-12-28'), 'Vuelve el lunes que viene')
    assert.equal(returnsLabel(null, '2026-12-28'), null)
})

test('tiltFor: cada pergamino tiene su inclinación fija (no salta al cumplir otro)', async () => {
    const { tiltFor } = await import('../../lib/missions/board.ts')
    assert.equal(tiltFor('abc'), tiltFor('abc'))
    const tilts = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(tiltFor)
    for (const t of tilts) assert.ok(Math.abs(t) <= 0.8, `${t}`)
    assert.ok(new Set(tilts).size > 2, 'que no sean todas iguales')
})
