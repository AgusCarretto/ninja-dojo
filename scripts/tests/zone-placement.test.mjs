import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ZONES, MAIN_LAND_R, landAt } from '../../lib/island/zones.ts'
import { zoneAllows, clampToLand, zoneCandidates } from '../../lib/island/zone-placement.ts'

const byId = id => ZONES.find(z => z.id === id)
const bamboo = byId('bamboo')
const at = (zone, dx, dz) => [zone.center.x + dx, zone.center.z + dz]

test('en una islita entra en pasto libre', () => {
    const [x, z] = at(bamboo, -0.8, 1.2)
    assert.equal(zoneAllows(bamboo, x, z, 0.3), true)
})

test('en una islita no entra encima de sus piezas fijas', () => {
    const b = bamboo.blocked[0]
    const [x, z] = at(bamboo, b.x, b.z)
    assert.equal(zoneAllows(bamboo, x, z, 0.3), false)
})

test('en una islita no entra pegado al borde', () => {
    const [x, z] = at(bamboo, bamboo.radius - 0.1, 0)
    assert.equal(zoneAllows(bamboo, x, z, 0.3), false)
})

test('en una islita no entra donde llega el puente', () => {
    // un poco adentro de la llegada del puente: tierra libre, pero tapando el paso
    const t = bamboo.bridge.to, c = bamboo.center
    const d = Math.hypot(c.x - t.x, c.z - t.z)
    const x = t.x + (c.x - t.x) / d * 0.4, z = t.z + (c.z - t.z) / d * 0.4
    assert.equal(zoneAllows(bamboo, x, z, 0), false)
})

test('clampToLand deja igual un punto que ya está en tierra', () => {
    assert.deepEqual(clampToLand(1, 2, 1), [1, 2])
})

test('clampToLand trae al borde de la principal un punto en el agua', () => {
    const [x, z] = clampToLand(0, 7.5, 1)
    assert.ok(Math.abs(x) < 1e-9)
    assert.ok(Math.abs(z - MAIN_LAND_R) < 1e-9)
})

test('clampToLand lleva a la islita abierta más cercana, y a la principal si está cerrada', () => {
    const [wx, wz] = at(bamboo, 0, bamboo.radius + 0.3)
    const open = clampToLand(wx, wz, 10)
    assert.equal(landAt(open[0], open[1], 10), 'bamboo')
    const closed = clampToLand(wx, wz, 1)
    assert.equal(landAt(closed[0], closed[1], 1), 'main')
})

test('zoneCandidates: solo de las islitas abiertas, y todos válidos', () => {
    assert.equal(zoneCandidates(1).length, 0)
    const four = zoneCandidates(4)
    assert.ok(four.length > 10)
    for (const c of four) {
        assert.equal(landAt(c.x, c.z, 4), 'bamboo')
        assert.equal(zoneAllows(bamboo, c.x, c.z, 0), true)
    }
    const ids = new Set(zoneCandidates(10).map(c => landAt(c.x, c.z, 10)))
    assert.deepEqual([...ids].sort(), ['bamboo', 'onsen', 'zen'])
})
