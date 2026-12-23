import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getSessionUser } from '../../lib/session-user.ts'

const fake = (result) => ({ auth: { getClaims: async () => result } })

test('devuelve id y email desde las claims verificadas', async () => {
    const u = await getSessionUser(fake({ data: { claims: { sub: 'abc', email: 'a@b.c' } }, error: null }))
    assert.deepEqual(u, { id: 'abc', email: 'a@b.c' })
})

test('sin sesión devuelve null', async () => {
    assert.equal(await getSessionUser(fake({ data: null, error: null })), null)
})

test('si la verificación falla devuelve null aunque haya claims', async () => {
    const u = await getSessionUser(fake({ data: { claims: { sub: 'abc' } }, error: new Error('Invalid JWT signature') }))
    assert.equal(u, null)
})

test('si getClaims tira una excepción devuelve null', async () => {
    const u = await getSessionUser({ auth: { getClaims: async () => { throw new Error('red') } } })
    assert.equal(u, null)
})

test('email ausente queda en null', async () => {
    const u = await getSessionUser(fake({ data: { claims: { sub: 'abc' } }, error: null }))
    assert.deepEqual(u, { id: 'abc', email: null })
})
