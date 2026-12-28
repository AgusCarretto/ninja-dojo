import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOME, walkable, segmentClear } from '../../lib/island/ninja-walk.ts'
import { PET_GAP, PET_HOME, createPet, stepPet } from '../../lib/island/pet-follow.ts'

const DAY = { awake: true, night: false, level: 1 }
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// distancia de un punto a una poligonal
function toPolyline(p, pts) {
    let best = Infinity
    for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1]
        const dx = b.x - a.x, dz = b.z - a.z
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
        best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t)))
    }
    return best
}

// lleva al ninja por una poligonal a 0.85 m/s y avanza la mascota cuadro a cuadro
function walkNinja(pet, pts, onFrame, ctx = DAY) {
    const dt = 1 / 60
    const ninja = { x: pts[0].x, z: pts[0].z, y: 0, sitting: false }
    for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1]
        const n = Math.ceil(dist(a, b) / (0.85 * dt))
        for (let k = 1; k <= n; k++) {
            ninja.x = a.x + (b.x - a.x) * (k / n)
            ninja.z = a.z + (b.z - a.z) * (k / n)
            stepPet(pet, ninja, ctx, dt)
            onFrame?.(pet, ninja)
        }
    }
    return ninja
}

test('arranca al lado del almohadón, en lugar caminable y con camino libre hasta el ninja', () => {
    assert.ok(walkable(PET_HOME.x, PET_HOME.z, 1, []))
    assert.ok(segmentClear(PET_HOME, HOME, 1, []))
    const d = dist(PET_HOME, HOME)
    assert.ok(d > 0.3 && d < 0.7, `distancia al ninja ${d}`)
    const pet = createPet()
    assert.equal(pet.x, PET_HOME.x)
    assert.equal(pet.z, PET_HOME.z)
})

test('sigue al ninja y se queda a PET_GAP de él, contando por el camino', () => {
    const pet = createPet()
    const pts = [HOME, { x: -1.15, z: 2.2 }, { x: 1.2, z: 2.2 }]
    const ninja = walkNinja(pet, pts)
    for (let i = 0; i < 180; i++) stepPet(pet, { ...ninja, sitting: false }, DAY, 1 / 60)
    const d = dist(pet, ninja)
    assert.ok(Math.abs(d - PET_GAP) < 0.06, `quedó a ${d}`)
    assert.equal(pet.mode === 'walk', false)
})

test('no corta esquinas: va siempre por donde pasó el ninja', () => {
    const pet = createPet()
    const pts = [HOME, { x: -1.15, z: 2.2 }, { x: 1.2, z: 2.2 }, { x: 1.2, z: 3.2 }]
    let worst = 0
    let moved = false
    walkNinja(pet, pts, (p) => {
        if (dist(p, PET_HOME) > 0.05) moved = true
        if (moved) worst = Math.max(worst, toPolyline(p, [PET_HOME, ...pts]))
    })
    assert.ok(moved)
    assert.ok(worst < 0.03, `se apartó ${worst} del camino`)
})

test('mientras camina mira hacia donde va y anima el paso', () => {
    const pet = createPet()
    let walking = 0
    walkNinja(pet, [HOME, { x: -1.15, z: 2.2 }, { x: 1.2, z: 2.2 }], (p) => {
        if (p.mode === 'walk') {
            walking++
            assert.ok(p.speed > 0)
        }
    })
    assert.ok(walking > 60)
    // el último tramo va hacia +x: yaw estilo three = atan2(dx, dz) = π/2
    assert.ok(Math.abs(pet.yaw - Math.PI / 2) < 0.15, `yaw ${pet.yaw}`)
})

test('si el ninja aparece lejos de golpe, la mascota aparece con él', () => {
    const pet = createPet()
    stepPet(pet, { x: 4, z: -3, y: 0, sitting: false }, DAY, 1 / 60)
    assert.ok(dist(pet, { x: 4, z: -3 }) < 0.01)
    assert.equal(pet.trail.length, 0)
})

test('quieta: se sienta con el ninja, duerme sin racha o de noche, si no se queda parada', () => {
    const idle = (ctx, sitting) => {
        const pet = createPet()
        for (let i = 0; i < 240; i++) stepPet(pet, { x: HOME.x, z: HOME.z, y: 0, sitting }, ctx, 1 / 60)
        return pet.mode
    }
    assert.equal(idle(DAY, true), 'sit')
    assert.equal(idle(DAY, false), 'idle')
    assert.equal(idle({ ...DAY, awake: false }, true), 'sleep')
    assert.equal(idle({ ...DAY, night: true }, true), 'sleep')
    assert.equal(idle({ ...DAY, night: true }, false), 'idle')
})

test('se despierta y lo sigue cuando el ninja se va', () => {
    const pet = createPet()
    for (let i = 0; i < 240; i++) stepPet(pet, { x: HOME.x, z: HOME.z, y: 0, sitting: true }, { ...DAY, night: true }, 1 / 60)
    assert.equal(pet.mode, 'sleep')
    walkNinja(pet, [HOME, { x: -1.15, z: 2.2 }], null, { ...DAY, night: true })
    assert.ok(dist(pet, PET_HOME) > 0.5)
})
