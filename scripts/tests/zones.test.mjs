import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ZONES, MAIN_LAND_R, ARCHIPELAGO_RADIUS, zoneStates, pendingZones, landAt, zoneLockLabel } from '../../lib/island/zones.ts'
import { ISLAND_RADIUS } from '../../components/dojo3d/layout.ts'

const byId = id => ZONES.find(z => z.id === id)
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

test('zonas ordenadas por nivel, ids únicos', () => {
    assert.deepEqual(ZONES.map(z => z.level), [4, 7, 10])
    assert.equal(new Set(ZONES.map(z => z.id)).size, ZONES.length)
})

test('ninguna zona pisa la isla principal ni a otra, y todas entran en el archipiélago', () => {
    for (const z of ZONES) {
        assert.ok(Math.hypot(z.center.x, z.center.z) > ISLAND_RADIUS + z.radius + 1, `${z.id} pisa la principal`)
        assert.ok(Math.hypot(z.center.x, z.center.z) + z.radius <= ARCHIPELAGO_RADIUS, `${z.id} fuera del límite`)
        for (const o of ZONES) if (o !== z) assert.ok(dist(z.center, o.center) > z.radius + o.radius + 1, `${z.id} pisa ${o.id}`)
    }
})

test('MAIN_LAND_R coincide con el borde de pasto de la isla principal', () => {
    assert.equal(MAIN_LAND_R, ISLAND_RADIUS - 0.35)
})

test('zoneStates según el nivel', () => {
    assert.deepEqual(zoneStates(3), { bamboo: 'locked', onsen: 'locked', zen: 'locked' })
    assert.deepEqual(zoneStates(4), { bamboo: 'open', onsen: 'locked', zen: 'locked' })
    assert.deepEqual(zoneStates(10), { bamboo: 'open', onsen: 'open', zen: 'open' })
})

test('pendingZones: abiertas y sin festejar, en orden; null no festeja nada', () => {
    assert.deepEqual(pendingZones(10, 0), ['bamboo', 'onsen', 'zen'])
    assert.deepEqual(pendingZones(10, 4), ['onsen', 'zen'])
    assert.deepEqual(pendingZones(7, 7), [])
    assert.deepEqual(pendingZones(10, null), [])
    assert.deepEqual(pendingZones(3, 0), [])
})

test('landAt: principal, zonas abiertas, puentes y bloqueadas', () => {
    const b = byId('bamboo')
    assert.equal(landAt(0, 0, 1), 'main')
    assert.equal(landAt(b.center.x, b.center.z, 3), null)
    assert.equal(landAt(b.center.x, b.center.z, 4), 'bamboo')
    const mid = { x: (b.bridge.from.x + b.bridge.to.x) / 2, z: (b.bridge.from.z + b.bridge.to.z) / 2 }
    assert.equal(landAt(mid.x, mid.z, 99), null)
    assert.equal(landAt(30, 30, 99), null)
})

test('el puente va del borde de la principal al borde de su islita', () => {
    for (const z of ZONES) {
        assert.ok(Math.abs(Math.hypot(z.bridge.from.x, z.bridge.from.z) - ISLAND_RADIUS) < 0.6, `${z.id} from`)
        assert.ok(Math.abs(dist(z.bridge.to, z.center) - z.radius) < 0.6, `${z.id} to`)
    }
})

test('cartel de zona bloqueada', () => {
    assert.equal(zoneLockLabel(byId('onsen')), '🔒 Nivel 7 · Aguas Termales')
})

test('zoneOpenedAt: la zona que se abre justo en ese nivel', async () => {
    const { zoneOpenedAt } = await import('../../lib/island/zones.ts')
    assert.equal(zoneOpenedAt(4)?.id, 'bamboo')
    assert.equal(zoneOpenedAt(10)?.id, 'zen')
    assert.equal(zoneOpenedAt(5), null)
})
