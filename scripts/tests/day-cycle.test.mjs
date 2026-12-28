import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayPhase, cyclesWithTime, themeForPhase, landscapeGrade, gradeHex, DAY_PHASES } from '../../components/dojo3d/day-cycle.ts'

// copia del tema "sunrise" (theme.ts usa alias @/ y no se puede importar acá)
const sunrise = {
    skyTop: '#1a1236', skyHorizon: '#e8823a', skyBottom: '#4a2145',
    fog: '#7a3a4a', fogNear: 21, fogFar: 67,
    ambient: 0.45, hemiSky: '#ffb38a', hemiGround: '#2a1f3d',
    keyColor: '#ffb070', keyIntensity: 1.6, keyPosition: [-8, 6, -10],
    celestial: 'sun', celestialColor: '#ffd08a',
    stars: 0, mist: false, petals: 'sakura', flora: 'cherry',
    rock: '#5a4a5e', grass: '#6b8f4e', wood: '#8a5a3a', accent: '#d8402a',
}

const lum = hex => {
    const n = parseInt(hex.slice(1), 16)
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
}

test('fase según la hora local', () => {
    assert.equal(dayPhase(6), 'morning')
    assert.equal(dayPhase(9.99), 'morning')
    assert.equal(dayPhase(10), 'day')
    assert.equal(dayPhase(17), 'day')
    assert.equal(dayPhase(18), 'dusk')
    assert.equal(dayPhase(20.5), 'dusk')
    assert.equal(dayPhase(21), 'night')
    assert.equal(dayPhase(0), 'night')
    assert.equal(dayPhase(5), 'night')
    assert.deepEqual(DAY_PHASES, ['morning', 'day', 'dusk', 'night'])
})

test('solo los fondos de día cambian con la hora', () => {
    assert.equal(cyclesWithTime('sunrise'), true)
    assert.equal(cyclesWithTime('dawn_mist'), true)
    assert.equal(cyclesWithTime('bamboo_night'), false)
    assert.equal(cyclesWithTime('starry_night'), false)
    assert.equal(cyclesWithTime('temple_fire'), false)
})

test('la mañana y los fondos comprados de noche quedan igual', () => {
    assert.equal(themeForPhase(sunrise, 'sunrise', 'morning'), sunrise)
    assert.equal(themeForPhase(sunrise, 'starry_night', 'day'), sunrise)
    assert.equal(themeForPhase(sunrise, 'temple_fire', 'night'), sunrise)
    assert.equal(landscapeGrade('sunrise', 'morning'), null)
    assert.equal(landscapeGrade('bamboo_night', 'night'), null)
})

test('de noche hay luna y estrellas; de día sol alto y más luz', () => {
    for (const v of ['sunrise', 'dawn_mist']) {
        const night = themeForPhase(sunrise, v, 'night')
        assert.equal(night.celestial, 'moon')
        assert.ok(night.stars > 0)
        assert.ok(night.keyIntensity < sunrise.keyIntensity)
        const day = themeForPhase(sunrise, v, 'day')
        assert.equal(day.celestial, 'sun')
        assert.equal(day.stars, 0)
        assert.ok(day.ambient > sunrise.ambient)
        assert.ok(day.celestialPos[1] > 6, 'sol más alto que al amanecer')
        // la isla conserva sus colores (flora, pasto) en todas las fases
        assert.equal(day.grass, sunrise.grass)
        assert.equal(night.flora, sunrise.flora)
    }
})

test('el paisaje se oscurece de noche y no cambia sin ajuste', () => {
    assert.equal(gradeHex('#ff0000', null), '#ff0000')
    const g = landscapeGrade('sunrise', 'night')
    for (const c of ['#f2b8a2', '#ffcab2', '#9a5474']) assert.ok(lum(gradeHex(c, g)) < lum(c) * 0.75, c)
    assert.match(gradeHex('#f2b8a2', landscapeGrade('dawn_mist', 'day')), /^#[0-9a-f]{6}$/)
})
