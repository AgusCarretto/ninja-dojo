import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bucketFor } from '../../components/dojo3d/batch-bucket.ts'

const FRONT = 0, DOUBLE = 2
const stalk = { flatShading: true, roughness: 0.7, metalness: 0, side: FRONT }
const leaf = { flatShading: true, roughness: 1, metalness: 0, side: DOUBLE }
const stone = { flatShading: false, roughness: 0.83, metalness: 0.12, side: FRONT }

test('materiales distintos van a grupos distintos', () => {
    assert.notEqual(bucketFor(stalk, false).key, bucketFor(leaf, false).key)
    assert.notEqual(bucketFor(stalk, false).key, bucketFor(stone, false).key)
})

test('la aspereza y el metal se redondean a pasos de 0.2', () => {
    const b = bucketFor(stone, false)
    assert.equal(b.roughness, 0.8)
    assert.equal(b.metalness, 0.2)
    assert.equal(b.flatShading, false)
    assert.equal(b.side, FRONT)
})

test('uniform junta todo en un solo grupo de dos caras', () => {
    const keys = new Set([stalk, leaf, stone].map(m => bucketFor(m, true).key))
    assert.equal(keys.size, 1)
    const b = bucketFor(stone, true)
    assert.equal(b.side, DOUBLE)
    assert.equal(b.flatShading, true)
    assert.equal(b.metalness, 0)
})
