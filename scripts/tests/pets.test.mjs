// Las mascotas: catálogo caro y la migración que las pone en la tienda con los mismos números
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PETS, PET_BY_ID, isPetId } from '../../lib/constants/pets.ts'
import { DECOR_ITEMS } from '../../lib/constants/decor.ts'

const sql = readFileSync(new URL('../../supabase/migrations/20261228190000_pets.sql', import.meta.url), 'utf8')

test('cuatro mascotas, todas más caras que el objeto más caro de la isla', () => {
    assert.deepEqual(PETS.map(p => p.id), ['pet_cat', 'pet_shiba', 'pet_fox', 'pet_tanuki'])
    const top = Math.max(...DECOR_ITEMS.map(d => d.price))
    for (const p of PETS) assert.ok(p.price > top, `${p.id} cuesta ${p.price}`)
    assert.deepEqual(PETS.map(p => [p.price, p.requiredLevel]), [[1500, 4], [2000, 6], [2500, 8], [3000, 10]])
})

test('isPetId reconoce solo mascotas', () => {
    assert.ok(isPetId('pet_fox'))
    assert.equal(isPetId('bg_forest'), false)
    assert.equal(isPetId(undefined), false)
    // lo que llega del perfil de otro no puede colarse por las claves del prototipo
    for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.equal(isPetId(k), false, k)
    assert.equal(PET_BY_ID.pet_tanuki.name, 'Tanuki')
})

test('la migración las pone en la tienda como cosméticos del espacio "pet", con el mismo precio y nivel', () => {
    for (const p of PETS) {
        assert.match(sql, new RegExp(`\\('${p.id}', '${p.name}', ${p.price}, ${p.requiredLevel}, 'cosmetic', 'pet', NULL\\)`), p.id)
    }
    assert.match(sql, /ON CONFLICT \(id\) DO UPDATE SET/)
})

test('la migración no deja llevar una mascota que no compraste (ni editando el perfil a mano)', () => {
    // equipped se puede actualizar directo desde el cliente (GRANT UPDATE (equipped)):
    // un trigger valida que la mascota esté en purchased_items
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.guard_equipped_pet\(\)/)
    assert.match(sql, /NEW\.equipped ->> 'pet'/)
    assert.match(sql, /= ANY\(COALESCE\(NEW\.purchased_items/)
    assert.match(sql, /BEFORE UPDATE OF equipped ON public\.profiles/)
    assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.guard_equipped_pet\(\) FROM PUBLIC, anon, authenticated/)
})
