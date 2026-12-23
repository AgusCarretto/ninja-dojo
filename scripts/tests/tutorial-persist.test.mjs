import { test } from 'node:test'
import assert from 'node:assert/strict'
import { persistStep } from '../../lib/tutorial-persist.ts'

// Igual que supabase-js: la consulta solo sale cuando alguien llama a then()
function fakeClient(result = { error: null }) {
    const calls = []
    const client = {
        from(table) {
            return {
                update(values) {
                    return {
                        eq(col, val) {
                            return {
                                then(ok, fail) {
                                    calls.push({ table, values, col, val })
                                    return Promise.resolve(result).then(ok, fail)
                                },
                            }
                        },
                    }
                },
            }
        },
    }
    return { client, calls }
}

test('envía de verdad la actualización del paso', async () => {
    const { client, calls } = fakeClient()
    await persistStep(client, 'u1', 4)
    assert.deepEqual(calls, [{ table: 'profiles', values: { tutorial_step: 4 }, col: 'id', val: 'u1' }])
})

test('un error de la base no rompe la app', async () => {
    const { client } = fakeClient({ error: { message: 'boom' } })
    await assert.doesNotReject(persistStep(client, 'u1', 5))
})
