import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOME, NINJA_R, walkable, groundY, segmentClear, planPath, pointsOfInterest, obstaclesFrom, walkLevel } from '../../lib/island/ninja-walk.ts'
import { zoneById } from '../../lib/island/zones.ts'

const NONE = []
const bamboo = zoneById('bamboo')
const bridgeMid = { x: (bamboo.bridge.from.x + bamboo.bridge.to.x) / 2, z: (bamboo.bridge.from.z + bamboo.bridge.to.z) / 2 }

test('hogar y lugares fijos', () => {
    assert.equal(NINJA_R, 0.22)
    assert.ok(walkable(HOME.x, HOME.z, 1, NONE), 'hogar')
    assert.ok(!walkable(0, -0.3, 1, NONE), 'fogón')
    assert.ok(!walkable(0, -2.45, 1, NONE), 'torii')
    assert.ok(!walkable(-2.95, -1.25, 1, NONE), 'estanque')
    assert.ok(!walkable(-5.1, -1.9, 1, NONE), 'árbol')
    assert.ok(!walkable(8, 8, 10, NONE), 'agua')
    assert.ok(walkable(0, 4, 1, NONE), 'camino de piedras')
})

test('islitas y puentes solo abiertos', () => {
    assert.ok(!walkable(bamboo.center.x, bamboo.center.z, 3, NONE))
    assert.ok(walkable(bamboo.center.x, bamboo.center.z, 4, NONE))
    assert.ok(!walkable(bridgeMid.x, bridgeMid.z, 3, NONE))
    assert.ok(walkable(bridgeMid.x, bridgeMid.z, 4, NONE))
    assert.ok(groundY(bridgeMid.x, bridgeMid.z, 4) < 0, 'el puente cuelga')
})

test('altura del piso', () => {
    assert.equal(groundY(HOME.x, HOME.z, 1), 0.22)
    assert.equal(groundY(0, 4, 1), 0)
})

test('los objetos colocados bloquean', () => {
    const obs = obstaclesFrom([
        { item_id: 'decor_sakura', x: 2, z: 3, placed: true },
        { item_id: 'decor_dragon', x: -1.5, z: 4.2, placed: false },
    ])
    assert.equal(obs.length, 1)
    assert.ok(!walkable(2, 3, 1, obs))
    assert.ok(walkable(-1.5, 4.2, 1, obs), 'guardado no ocupa')
})

const pathOk = (from, path, level, obs) => {
    let prev = from
    for (const p of path) {
        assert.ok(segmentClear(prev, p, level, obs), `tramo ${JSON.stringify(prev)} → ${JSON.stringify(p)}`)
        prev = p
    }
}

test('camino del hogar al bambú cruza el puente', () => {
    const to = { x: bamboo.center.x, z: bamboo.center.z }
    const path = planPath(HOME, to, 4, NONE)
    assert.ok(path && path.length >= 1)
    assert.deepEqual(path.at(-1), to)
    pathOk(HOME, path, 4, NONE)
    assert.equal(planPath(HOME, to, 3, NONE), null)
})

test('rodea un objeto en medio del camino', () => {
    const from = { x: -3, z: 4.4 }
    const to = { x: 3, z: 4.4 }
    const obs = [{ x: 0, z: 4.4, r: 0.6 }]
    assert.ok(segmentClear(from, to, 1, NONE))
    assert.ok(!segmentClear(from, to, 1, obs))
    const path = planPath(from, to, 1, obs)
    assert.ok(path && path.length >= 2)
    pathOk(from, path, 1, obs)
})

test('los puntos de interés son caminables', () => {
    const obs = obstaclesFrom([{ item_id: 'decor_bonsai', x: 3, z: 3, placed: true }])
    for (const level of [1, 4, 10]) {
        const pois = pointsOfInterest(level, obs)
        assert.ok(pois.length >= 6)
        for (const p of pois) assert.ok(walkable(p.x, p.z, level, obs), JSON.stringify(p))
    }
    // hay al menos uno en la islita abierta
    assert.ok(pointsOfInterest(4, NONE).some(p => Math.hypot(p.x - bamboo.center.x, p.z - bamboo.center.z) < bamboo.radius))
})

test('desde el hogar se llega a todos los puntos de interés (las tres islitas)', () => {
    for (const p of pointsOfInterest(10, NONE)) {
        const path = planPath(HOME, p, 10, NONE)
        assert.ok(path, `sin camino a ${p.x.toFixed(1)},${p.z.toFixed(1)}`)
        pathOk(HOME, path, 10, NONE)
    }
})

test('walkLevel: no camina a islitas que todavía se ven cerradas', () => {
    const closed = { bamboo: 'locked', onsen: 'locked', zen: 'locked' }
    assert.equal(walkLevel(4, closed), 3)
    assert.equal(walkLevel(10, { ...closed, bamboo: 'open' }), 6)
    assert.equal(walkLevel(10, { bamboo: 'open', onsen: 'open', zen: 'open' }), 10)
    assert.equal(walkLevel(2, closed), 2)
})
