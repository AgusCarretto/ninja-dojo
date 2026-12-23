import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampTarget, applyPinch, applyWheel, isTap, ZOOM_MIN, ZOOM_MAX } from '../../components/dojo3d/camera-math.ts'

test('clampTarget mantiene el objetivo dentro del archipiélago', () => {
    assert.deepEqual(clampTarget(30, 0, 16), [16, 0])
    assert.deepEqual(clampTarget(3, -4, 16), [3, -4])
})

test('pellizcar: separar los dedos acerca, juntarlos aleja, con topes', () => {
    assert.equal(applyPinch(1, 100, 200, 0.55, 2.4), 0.55)
    assert.equal(applyPinch(1, 200, 100, 0.55, 2.4), 2)
    assert.equal(applyPinch(2, 100, 20, 0.55, 2.4), 2.4)
})

test('rueda: hacia abajo aleja, hacia arriba acerca, con topes', () => {
    assert.ok(applyWheel(1, 100, ZOOM_MIN, ZOOM_MAX) > 1)
    assert.ok(applyWheel(1, -100, ZOOM_MIN, ZOOM_MAX) < 1)
    assert.equal(applyWheel(ZOOM_MAX, 5000, ZOOM_MIN, ZOOM_MAX), ZOOM_MAX)
})

test('un toque es moverse menos de 8 px', () => {
    assert.equal(isTap(7), true)
    assert.equal(isTap(8), false)
})
