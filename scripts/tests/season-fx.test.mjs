import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seasonFx, seasonTheme } from '../../components/dojo3d/season-fx.ts'

const theme = (over = {}) => ({ grass: '#2a3e4a', petals: 'sakura', stars: 900, ...over })

test('qué efectos trae cada evento', () => {
    assert.deepEqual(seasonFx(['new_year', 'summer']), { fireworks: true, snow: false, maple: false, sakuraBoost: false, summerGlow: true })
    assert.deepEqual(seasonFx([]), { fireworks: false, snow: false, maple: false, sakuraBoost: false, summerGlow: false })
    assert.equal(seasonFx(['winter']).snow, true)
    assert.equal(seasonFx(['autumn']).maple, true)
    assert.equal(seasonFx(['spring']).sakuraBoost, true)
})

test('sin invierno el tema queda igual (mismo objeto)', () => {
    const t = theme()
    assert.equal(seasonTheme(t, ['summer', 'new_year']), t)
})

test('invierno: escarcha en el pasto sin dejarlo blanco', () => {
    const t = theme()
    const w = seasonTheme(t, ['winter'])
    const r = parseInt(w.grass.slice(1, 3), 16)
    assert.ok(r > 0x2a, 'más claro')
    assert.ok(r < 0xc0, 'mezcla, no blanco')
    assert.equal(t.grass, '#2a3e4a', 'no muta el tema')
})

test('invierno: la nieve reemplaza pétalos y hojas, no la ceniza', () => {
    assert.equal(seasonTheme(theme({ petals: 'sakura' }), ['winter']).petals, 'none')
    assert.equal(seasonTheme(theme({ petals: 'leaves' }), ['winter']).petals, 'none')
    assert.equal(seasonTheme(theme({ petals: 'ash' }), ['winter']).petals, 'ash')
})

test('invierno de noche: escarcha más suave que de día', () => {
    const lum = hex => [1, 3, 5].reduce((s, i) => s + parseInt(hex.slice(i, i + 2), 16), 0)
    const day = seasonTheme(theme({ grass: '#6b8f4e', stars: 0 }), ['winter']).grass
    const night = seasonTheme(theme({ grass: '#6b8f4e', stars: 900 }), ['winter']).grass
    assert.ok(lum(night) < lum(day), `${night} vs ${day}`)
    assert.ok(lum(night) > lum('#6b8f4e'), 'igual se nota')
})
