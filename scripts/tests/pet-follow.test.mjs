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
    walkNinja(pet, pts, (p, n) => {
        // al salir de casa puede dar un paso al costado para dejarlo pasar: se mide al seguirlo
        if (dist(n, HOME) > 1) moved = true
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

test('si el ninja aparece lejos de golpe, la mascota aparece cerca de él, no encima', () => {
    const pet = createPet()
    const far = { x: 1.2, z: 2.2 }
    stepPet(pet, { ...far, y: 0, sitting: false }, DAY, 1 / 60)
    const d = dist(pet, far)
    assert.ok(d > 0.3 && d < 0.8, `quedó a ${d}`)
    assert.ok(walkable(pet.x, pet.z, 1, []))
    assert.ok(segmentClear(pet, far, 1, []))
    assert.equal(pet.trail.length, 0)
})

test('si el ninja vuelve a casa de golpe, la mascota aparece en su lugar al lado del almohadón', () => {
    const pet = createPet()
    walkNinja(pet, [HOME, { x: -1.15, z: 2.2 }, { x: 1.2, z: 2.2 }])
    stepPet(pet, { x: HOME.x, z: HOME.z, y: 0, sitting: true }, DAY, 1 / 60)
    assert.ok(dist(pet, PET_HOME) < 0.01, `quedó en ${pet.x},${pet.z}`)
    assert.equal(pet.trail.length, 0)
})

test('al salir de casa el ninja no le pasa por encima: le abre paso', () => {
    const pet = createPet()
    let closest = Infinity
    walkNinja(pet, [HOME, { x: -1.15, z: 2.2 }], (p, n) => { closest = Math.min(closest, dist(p, n)) })
    assert.ok(closest > 0.3, `pasó a ${closest}`)
})

test('ida y vuelta por el mismo camino: no atraviesa al ninja ni sigue hasta la vuelta', () => {
    const pet = createPet()
    const out = [HOME, { x: -1.15, z: 2.2 }, { x: 1.2, z: 2.2 }]
    walkNinja(pet, out)
    let closest = Infinity
    let farthest = -Infinity
    walkNinja(pet, [...out].reverse(), (p, n) => {
        closest = Math.min(closest, dist(p, n))
        farthest = Math.max(farthest, p.x)
    })
    assert.ok(closest > 0.3, `se le metió a ${closest}`)
    // no sigue hasta la punta (x 1.2) para volver: da la vuelta con él
    assert.ok(farthest < 1.2 - 0.3, `llegó hasta x ${farthest}`)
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

test('paseando con el ninja de verdad: nunca se le mete adentro y el paso no tiembla', async () => {
    const { createBrain, stepBrain } = await import('../../components/dojo3d/ninja-brain.ts')
    let closest = Infinity
    let toggles = 0
    const seconds = 120
    for (const seed of [2, 7, 8]) {
        const b = createBrain(seed)
        const pet = createPet()
        const ctx = { level: 1, obs: [], awake: true, night: false, editing: false }
        let prev = pet.mode
        for (let f = 0; f < 60 * seconds; f++) {
            stepBrain(b, ctx, 1 / 60)
            stepPet(pet, { x: b.x, z: b.z, y: b.y, sitting: b.mode === 'sit' || b.mode === 'settle' }, DAY, 1 / 60)
            if (b.mode === 'walk') closest = Math.min(closest, dist(pet, b))
            if ((pet.mode === 'walk') !== (prev === 'walk')) toggles++
            prev = pet.mode
        }
    }
    assert.ok(closest > 0.2, `se le metió a ${closest}`)
    // arrancar y frenar de verdad pasa unas pocas veces por minuto, no cuadro a cuadro
    assert.ok(toggles / (3 * seconds / 60) < 20, `${toggles} cambios de paso`)
})
