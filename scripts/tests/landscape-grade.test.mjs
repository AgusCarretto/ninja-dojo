import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { gradeUniforms } from '../../components/dojo3d/landscape-grade.ts'
import { landscapeGrade } from '../../components/dojo3d/day-cycle.ts'

const night = landscapeGrade('sunrise', 'night')

test('teñir no toca los colores originales (que son compartidos entre armados)', () => {
    const haze = new THREE.Color('#e8823a')
    const before = haze.getHex()
    const a = { uniforms: { uHaze: { value: haze } } }
    gradeUniforms([a], night)
    assert.equal(haze.getHex(), before)
    assert.notEqual(a.uniforms.uHaze.value, haze)
    assert.notEqual(a.uniforms.uHaze.value.getHex(), before)
})

test('dos armados seguidos dan el mismo resultado (no se acumula)', () => {
    const haze = new THREE.Color('#e8823a')
    const first = { uniforms: { uHaze: { value: haze } } }
    const second = { uniforms: { uHaze: { value: haze } } }
    gradeUniforms([first], night)
    gradeUniforms([second], night)
    assert.equal(second.uniforms.uHaze.value.getHex(), first.uniforms.uHaze.value.getHex())
})

test('un color compartido entre materiales sigue compartido y se tiñe una vez', () => {
    const haze = new THREE.Color('#e8823a')
    const a = { uniforms: { uHaze: { value: haze } } }
    const b = { uniforms: { uHaze: { value: haze } } }
    gradeUniforms([a, b], night)
    assert.equal(a.uniforms.uHaze.value, b.uniforms.uHaze.value)
})

test('las luces del relieve y lo que no es color quedan igual', () => {
    const sun = new THREE.Color(0.6, 0.4, 0.3)
    const v = new THREE.Vector3(1, 2, 3)
    const m = { uniforms: { uSun: { value: sun }, uHazeP: { value: v }, uTime: { value: 0 } } }
    gradeUniforms([m], night)
    assert.equal(m.uniforms.uSun.value, sun)
    assert.equal(m.uniforms.uHazeP.value, v)
    assert.equal(m.uniforms.uTime.value, 0)
})
