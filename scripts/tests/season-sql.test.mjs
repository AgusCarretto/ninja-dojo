// La regla de fechas y las filas de la migración tienen que coincidir con TS
// (lib/events/seasons.ts y lib/constants/decor.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EVENTS } from '../../lib/events/seasons.ts'
import { DECOR_BY_ID } from '../../lib/constants/decor.ts'

const sql = readFileSync(new URL('../../supabase/migrations/20261228120000_season_events.sql', import.meta.url), 'utf8')
const md = n => String(n)

test('season_active usa las mismas fechas que TS', () => {
    for (const e of EVENTS) {
        const line = sql.split('\n').find(l => l.includes(`WHEN '${e.id}' THEN`))
        assert.ok(line, `falta la regla de ${e.id}`)
        const nums = (line.split('THEN')[1].match(/\d{3,4}/g) ?? []).map(Number)
        assert.deepEqual(nums, [e.start, e.end], `${e.id}: ${line.trim()}`)
        // cruza el año: OR; si no, BETWEEN
        assert.ok(e.start > e.end ? line.includes(' OR ') : line.includes('BETWEEN'), line.trim())
    }
    assert.match(sql, /interval '3 hours'/)
})

test('una fila por objeto de evento, igual al catálogo', () => {
    for (const e of EVENTS) {
        const item = DECOR_BY_ID[e.itemId]
        const row = `('${item.id}', '${item.name}', ${item.price}, ${item.requiredLevel}, 'decor', NULL, '${e.id}')`
        assert.ok(sql.includes(row), `falta o difiere: ${row}`)
    }
    assert.ok(sql.includes(md(1228)))
})

test('buy_item valida la temporada y mantiene los permisos', () => {
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.buy_item\(item_id text\)/)
    assert.match(sql, /NOT public\.season_active\(v_season\)/)
    assert.match(sql, /SECURITY DEFINER/)
    assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.buy_item\(text\) FROM PUBLIC, anon;/)
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.buy_item\(text\) TO authenticated, service_role;/)
})
