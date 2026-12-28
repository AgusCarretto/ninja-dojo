import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createBrain, stepBrain, tapBrain } from '../../components/dojo3d/ninja-brain.ts'
import { HOME, walkable } from '../../lib/island/ninja-walk.ts'

const DT = 1 / 30
const ctx = (over = {}) => ({ level: 4, obs: [], awake: true, night: false, editing: false, ...over })
// caminable o a menos de 6 cm de algo caminable (los tramos rectos pueden cortar esquinas finitas)
const nearWalkable = (x, z, level, obs) => walkable(x, z, level, obs) || [0, 1, 2, 3, 4, 5, 6, 7].some(k => walkable(x + Math.cos(k * Math.PI / 4) * 0.06, z + Math.sin(k * Math.PI / 4) * 0.06, level, obs))
const atHome = b => Math.hypot(b.x - HOME.x, b.z - HOME.z) < 0.05
const untilAway = b => { for (let t = 0; t < 120 && (atHome(b) || b.mode !== 'walk'); t += DT) stepBrain(b, ctx(), DT); assert.ok(!atHome(b) && b.mode === 'walk', 'salió a pasear') }
const run = (b, c, seconds, each) => {
    for (let t = 0; t < seconds; t += DT) {
        const px = b.x, pz = b.z
        stepBrain(b, typeof c === 'function' ? c(t) : c, DT)
        each?.(b, px, pz, t)
    }
}

test('arranca sentado en el hogar', () => {
    const b = createBrain(1)
    assert.ok(atHome(b))
    assert.equal(b.mode, 'sit')
    assert.equal(b.stand, 0)
})

test('despierto, se levanta y camina en menos de un minuto', () => {
    const b = createBrain(2)
    let walked = false
    run(b, ctx(), 60, b => { if (b.mode === 'walk' && b.speed > 0.5) walked = true })
    assert.ok(walked)
})

test('400 s paseando: siempre en lugar caminable y sin saltos', () => {
    for (const seed of [3, 4, 5]) {
        const b = createBrain(seed)
        let away = 0
        run(b, ctx({ level: 10 }), 400, (b, px, pz) => {
            assert.ok(Math.hypot(b.x - px, b.z - pz) <= 0.1, 'paso corto')
            assert.ok(nearWalkable(b.x, b.z, 10, []), `pisa algo en ${b.x.toFixed(2)},${b.z.toFixed(2)}`)
            if (!atHome(b)) away++
        })
        assert.ok(away > 30 * 30, 'pasó un buen rato paseando')
    }
})

test('sin racha vuelve al hogar y se sienta', () => {
    const b = createBrain(6)
    untilAway(b)
    run(b, ctx(), 3)
    run(b, ctx({ awake: false }), 40)
    assert.ok(atHome(b))
    assert.ok(b.stand < 0.05)
    run(b, ctx({ awake: false }), 60)
    assert.ok(atHome(b), 'dormido no sale')
})

test('decorando vuelve al hogar y se sienta', () => {
    const b = createBrain(7)
    untilAway(b)
    run(b, ctx(), 3)
    run(b, ctx({ editing: true }), 40)
    assert.ok(atHome(b))
    assert.ok(b.stand < 0.05)
})

test('al tocarlo caminando se frena y después sigue', () => {
    const b2 = createBrain(8)
    let tapped = false
    let stopped = false
    let resumed = false
    run(b2, ctx(), 120, b => {
        if (!tapped && b.mode === 'walk' && b.speed > 0.9) { tapBrain(b, 0); tapped = true; return }
        if (tapped && !stopped && b.speed < 0.05) stopped = true
        if (stopped && b.speed > 0.5) resumed = true
    })
    assert.ok(tapped && stopped && resumed)
})

test('un objeto puesto en su camino no se atraviesa', () => {
    const b = createBrain(9)
    let obs = []
    run(b, () => ctx({ obs }), 200, (b, px, pz, t) => {
        // cuando va caminando, le ponen un objeto 0.8 adelante
        if (!obs.length && b.mode === 'walk' && b.speed > 0.9 && t > 5) {
            const ox = b.x + Math.sin(b.yaw) * 0.8
            const oz = b.z + Math.cos(b.yaw) * 0.8
            obs = [{ x: ox, z: oz, r: 0.35 }]
        }
        if (obs.length && !atHome(b)) assert.ok(walkable(b.x, b.z, 4, obs), 'atravesó el objeto')
    })
    assert.ok(obs.length, 'se probó')
})

test('si queda encima de un objeto, sale caminando (no se traba)', () => {
    const obs = [{ x: -1.6, z: 3.0, r: 0.35 }]
    const b = createBrain(10)
    untilAway(b)
    b.x = -1.6; b.z = 3.4               // pisa el objeto
    b.path = [{ x: 1.8, z: 3.9 }]
    b.goingHome = false
    run(b, ctx({ obs }), 10)
    assert.ok(walkable(b.x, b.z, 4, obs) || Math.hypot(b.x - HOME.x, b.z - HOME.z) < 0.05, `sigue trabado en ${b.x.toFixed(2)},${b.z.toFixed(2)}`)
})

test('vuelve a casa desde la llegada del puente del bambú (no se traba en esquinas)', () => {
    const obs = [{ x: -3.6, z: 0.6, r: 0.6 }, { x: 1.3, z: 3.0, r: 0.35 }, { x: -1.6, z: 3.0, r: 0.35 }, { x: 3.5, z: 0.2, r: 0.35 }]
    const b = createBrain(11)
    untilAway(b)
    b.x = -7.36; b.z = -4.65; b.path = []; b.goingHome = false; b.mode = 'look'; b.timer = 0
    run(b, ctx({ obs, awake: false }), 40)
    assert.ok(Math.hypot(b.x - HOME.x, b.z - HOME.z) < 0.05, `quedó en ${b.x.toFixed(2)},${b.z.toFixed(2)}`)
})

test('al terminar de decorar no sale enseguida (no arma el mapa en plena transición)', () => {
    const b = createBrain(11)
    run(b, ctx({ editing: true }), 60)
    assert.equal(b.mode, 'sit')
    run(b, ctx(), 2.5)
    assert.equal(b.mode, 'sit', 'espera unos segundos antes de pasear')
})

test('un objeto que cae encima mientras camina: sale, no lo atraviesa', () => {
    for (const seed of [12, 13, 14, 15]) {
        const b = createBrain(seed)
        untilAway(b)
        run(b, ctx(), 0.5)
        const target = b.path[0]
        const d = Math.hypot(target.x - b.x, target.z - b.z)
        if (d < 0.5) continue
        // objeto 0.3 m adelante: ya lo pisa
        const o = { x: b.x + (target.x - b.x) / d * 0.3, z: b.z + (target.z - b.z) / d * 0.3, r: 0.35 }
        let minD = Infinity
        run(b, ctx({ obs: [o] }), 15, b => { minD = Math.min(minD, Math.hypot(b.x - o.x, b.z - o.z)) })
        assert.ok(minD >= 0.2, `seed ${seed}: pasó a ${minD.toFixed(2)} del centro`)
    }
})
