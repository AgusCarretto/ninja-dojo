// Pruebas de la escalera de la isla progresiva. Correr: node --test scripts/tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    ISLAND_LADDER, START_PROGRESS, FULL_PROGRESS, slotStates, lockLabel, progressFromRow,
} from '../../lib/island/progress.ts'

const ids = ISLAND_LADDER.map(s => s.id)

test('isla nueva: todo escondido', () => {
    const s = slotStates(START_PROGRESS)
    for (const id of ids) assert.equal(s[id], 'hidden', id)
})

test('nivel 4 con primera misión: piezas de nivel hasta el estandarte', () => {
    const s = slotStates({ level: 4, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: true })
    for (const id of ['path', 'katana', 'tea', 'nobori']) assert.equal(s[id], 'awake', id)
    assert.equal(s.bonsai, 'hidden')
})

test('racha 7: hasta el torii despierto', () => {
    const s = slotStates({ level: 1, bestStreak: 7, effectiveStreak: 7, hasCompletedTask: true })
    for (const id of ['lantern_l', 'lantern_r', 'flowers', 'tree_1', 'torii']) assert.equal(s[id], 'awake', id)
    assert.equal(s.trees_2, 'hidden')
})

test('racha bajó de 14 a 3: lo ganado se duerme, no se pierde', () => {
    const s = slotStates({ level: 1, bestStreak: 14, effectiveStreak: 3, hasCompletedTask: true })
    for (const id of ['lantern_l', 'lantern_r', 'flowers']) assert.equal(s[id], 'awake', id)
    for (const id of ['tree_1', 'torii', 'trees_2', 'tsukubai', 'water']) assert.equal(s[id], 'asleep', id)
    assert.equal(s.lantern_string, 'hidden')
})

test('las piezas de nivel nunca se duermen', () => {
    const s = slotStates({ level: 5, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: false })
    assert.equal(s.katana, 'awake')
    assert.equal(s.bonsai, 'awake')
})

test('isla completa: todo despierto', () => {
    const s = slotStates(FULL_PROGRESS)
    for (const id of ids) assert.equal(s[id], 'awake', id)
})

test('etiquetas de candado', () => {
    assert.equal(lockLabel(ISLAND_LADDER.find(s => s.id === 'torii')), '🔒 Racha 7 · Torii')
    assert.equal(lockLabel(ISLAND_LADDER.find(s => s.id === 'tea')), '🔒 Nivel 3 · Juego de té')
    assert.equal(lockLabel(ISLAND_LADDER.find(s => s.id === 'path')), '🔒 Primera misión · Camino de piedras')
})

test('sin datos del servidor: progreso inicial', () => {
    assert.deepEqual(progressFromRow(null), START_PROGRESS)
    assert.deepEqual(
        progressFromRow({ level: 3, best_streak: 8, effective_streak: 2, has_completed_task: true }),
        { level: 3, bestStreak: 8, effectiveStreak: 2, hasCompletedTask: true },
    )
})

test('escalera: 17 piezas únicas con marcador dentro de la isla', () => {
    assert.equal(ids.length, 17)
    assert.equal(new Set(ids).size, 17)
    for (const s of ISLAND_LADDER) assert.ok(s.marker.x ** 2 + s.marker.z ** 2 <= 34, s.id)
})

// --- correcciones de la revisión final ---
import { progressKey } from '../../lib/island/progress.ts'
import { initialSeen } from '../../lib/island/seen.ts'

test('progressKey: mismo progreso, misma clave (no reconstruir la isla en cada refresh)', () => {
    const a = { level: 3, bestStreak: 8, effectiveStreak: 2, hasCompletedTask: true }
    assert.equal(progressKey(a), progressKey({ ...a }))
    assert.notEqual(progressKey(a), progressKey({ ...a, effectiveStreak: 3 }))
})

test('initialSeen: si el progreso no se pudo cargar, no se celebra ni se guarda nada', () => {
    assert.equal(initialSeen({ raw: null, earned: [], celebrateFirstLoad: false, known: false }), 'off')
})

test('initialSeen: primera visita con progreso conocido marca lo ganado como visto', () => {
    assert.deepEqual([...initialSeen({ raw: null, earned: ['path', 'katana'], celebrateFirstLoad: false, known: true })], ['path', 'katana'])
})

test('initialSeen: con registro guardado se usa el registro', () => {
    assert.deepEqual([...initialSeen({ raw: '["path"]', earned: ['path', 'torii'], celebrateFirstLoad: false, known: true })], ['path'])
})
