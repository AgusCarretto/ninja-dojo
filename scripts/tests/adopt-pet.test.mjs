// Adoptar = comprar y después llevarla. Si la compra salió y lo que falla es llevarla,
// la mascota ya es tuya: no se informa como una compra fallida.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adoptPet } from '../../lib/pet-adopt.ts'

test('compra y la lleva: queda acompañando', async () => {
    const r = await adoptPet(async () => ({ gold: 10 }), async () => {})
    assert.equal(r.status, 'equipped')
    assert.deepEqual(r.bought, { gold: 10 })
})

test('si la compra falla no intenta llevarla', async () => {
    let equipped = false
    const r = await adoptPet(async () => { throw new Error('Oro insuficiente') }, async () => { equipped = true })
    assert.equal(r.status, 'failed')
    assert.equal(r.error.message, 'Oro insuficiente')
    assert.equal(equipped, false)
})

test('si se compró pero no se pudo llevar, queda comprada (no fallida)', async () => {
    const r = await adoptPet(async () => ({ gold: 0 }), async () => { throw new Error('Failed to fetch') })
    assert.equal(r.status, 'owned')
    assert.deepEqual(r.bought, { gold: 0 })
    assert.equal(r.error.message, 'Failed to fetch')
})
