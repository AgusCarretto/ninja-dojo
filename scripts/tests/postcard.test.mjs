import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POSTCARD, postcardPose, postcardLines, shareUrl, shareText } from '../../lib/share/postcard.ts'
import { ARCHIPELAGO_RADIUS } from '../../lib/island/zones.ts'

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('tamaño de historia vertical', () => {
    assert.deepEqual(POSTCARD, { width: 1080, height: 1920 })
})

test('link al dojo público y texto para compartir', () => {
    assert.equal(shareUrl('https://x.app', 'ninja demo'), 'https://x.app/dojo/ninja%20demo')
    assert.equal(shareUrl('https://x.app/', 'kai'), 'https://x.app/dojo/kai')
    const t = shareText('https://x.app/dojo/kai')
    assert.ok(t.includes('https://x.app/dojo/kai'))
    assert.ok(t.includes('Mi Camino Ninja'))
})

test('textos de la postal', () => {
    assert.deepEqual(postcardLines({ username: 'kai', level: 3, streak: 1 }), { name: 'kai', level: 'Nivel 3', streak: '🔥 1 día de racha' })
    assert.equal(postcardLines({ username: 'kai', level: 3, streak: 5 }).streak, '🔥 5 días de racha')
    assert.equal(postcardLines({ username: 'kai', level: 1, streak: 0 }).streak, 'Fuego por encender')
})

test('la cámara de postal se aleja cuando hay más islitas abiertas', () => {
    const a = postcardPose(1)
    const b = postcardPose(10)
    assert.ok(dist(b.position, b.target) > dist(a.position, a.target) + 3)
    for (const p of [a, b, postcardPose(4), postcardPose(7)]) {
        assert.ok(Math.hypot(p.target[0], p.target[2]) < ARCHIPELAGO_RADIUS)
        assert.ok(p.position[1] > 4, 'mira desde arriba')
        assert.ok(p.position[2] > p.target[2], 'de frente, del lado del fogón')
        assert.ok(p.fogPush >= 0)
    }
    // nivel 1: solo la isla principal, centrada
    assert.ok(Math.hypot(a.target[0], a.target[2]) < 0.5)
})

test('nivel 1: la isla principal entra casi entera a lo ancho', async () => {
    const { MAIN_LAND_R } = await import('../../lib/island/zones.ts')
    const p = postcardPose(1)
    const d = dist(p.position, p.target)
    const tanH = Math.tan((p.fov * Math.PI) / 360) * (POSTCARD.width / POSTCARD.height)
    // a la distancia del centro de la isla, el ancho visible cubre el 95 % de su radio
    assert.ok(d * tanH >= MAIN_LAND_R * 0.95, `ve ${(d * tanH).toFixed(2)} de ${MAIN_LAND_R}`)
})
