'use client'
// Jardín zen (karesansui): arena rastrillada en surcos rectos que se vuelven círculos
// alrededor de tres piedras con musgo, dentro de un marco bajo de madera.
// Estático: 1 draw call.
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, mix, rockGeo, tint } from '../props-kit'
import { makeRandom } from '../textures'
import { MOSS, getStdMat, mossyStone } from './_kitA'

const HALF = 0.5       // medio lado exterior del marco
const INNER = 0.44     // medio lado de la arena
const SAND_Y = 0.035
const RIDGE = 0.007    // alto de los surcos
const PITCH = 0.05     // separación entre surcos
const GRID = 52

// piedras: x, z, ancho, alto, profundidad, radio de influencia de los círculos
const ROCKS = [
    { x: -0.15, z: -0.08, w: 0.12, h: 0.2, d: 0.105, ring: 0.17 },
    { x: 0.2, z: 0.15, w: 0.095, h: 0.1, d: 0.085, ring: 0.12 },
    { x: 0.23, z: -0.22, w: 0.06, h: 0.055, d: 0.055, ring: 0.075 },
]

let cache: THREE.BufferGeometry | null = null

// fase del rastrillado: círculos cerca de las piedras, líneas rectas en el resto
function rakePhase(x: number, z: number): number {
    let best = Infinity
    for (const r of ROCKS) best = Math.min(best, Math.hypot(x - r.x, z - r.z) - r.ring)
    if (best < PITCH * 2.6) return Math.max(best, 0) / PITCH
    return (z + INNER) / PITCH
}

function getGeo(): THREE.BufferGeometry {
    if (cache) return cache
    const rand = makeRandom(6619)
    const B = new MeshBuilder(rand)

    // arena: grilla con altura por surco; las crestas más claras, los valles más oscuros
    const g = new THREE.PlaneGeometry(INNER * 2, INNER * 2, GRID, GRID)
    g.rotateX(-Math.PI / 2)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i)
        const edge = Math.min(INNER - Math.abs(x), INNER - Math.abs(z)) > 0.001 ? 1 : 0
        p.setY(i, SAND_Y + edge * RIDGE * (0.5 + 0.5 * Math.cos(rakePhase(x, z) * Math.PI * 2)))
    }
    const crest = new THREE.Color('#fbf3df'), trough = new THREE.Color('#d9c9a4')
    B.add(g, null, {
        jitter: 0.012,
        face: (cy) => mix(trough, crest, THREE.MathUtils.clamp((cy - SAND_Y) / RIDGE, 0, 1)),
    })

    // marco de madera con tapas en las esquinas
    const wood = new THREE.Color('#7a5034')
    const frame = (cy: number) => tint(wood, cy > 0.06 ? 0.06 : -0.02)
    const bw = HALF - INNER
    for (const s of [-1, 1]) {
        B.add(new THREE.BoxGeometry(HALF * 2 - bw * 2, 0.07, bw), null, { pos: [0, 0.035, s * (INNER + bw / 2)], face: frame, jitter: 0.04 })
        B.add(new THREE.BoxGeometry(bw, 0.07, HALF * 2 - bw * 2), null, { pos: [s * (INNER + bw / 2), 0.035, 0], face: frame, jitter: 0.04 })
    }
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        B.box(bw + 0.012, 0.085, bw + 0.012, '#4e3222', { pos: [x * (INNER + bw / 2), 0.0425, z * (INNER + bw / 2)] })
    }
    // base de la arena (para que no se vea hueco desde abajo del borde)
    B.box(INNER * 2, 0.02, INNER * 2, '#b8a888', { pos: [0, SAND_Y - 0.012, 0], jitter: 0 })

    // piedras grises con musgo arriba, y una isla de musgo bajo la grande
    const rock = '#8e8a92', moss = new THREE.Color(MOSS)
    for (const [i, r] of ROCKS.entries()) {
        B.add(rockGeo(rand, 1, 0.16), null, {
            pos: [r.x, SAND_Y + r.h * 0.42, r.z], scale: [r.w, r.h, r.d], rot: [0, i * 1.3, 0.08 * (i - 1)], jitter: 0.08,
            face: mossyStone(rock, 0.5),
        })
    }
    const isle = jitterGeo(new THREE.CircleGeometry(1, 9), rand, 0.12, 0)
    isle.rotateX(-Math.PI / 2)
    B.add(isle, null, {
        pos: [ROCKS[0].x, SAND_Y + RIDGE + 0.003, ROCKS[0].z], scale: [0.15, 1, 0.13], jitter: 0.1,
        face: () => tint(moss, -0.04),
    })
    for (let k = 0; k < 5; k++) {
        const a = k * 1.25 + 0.4
        B.add(new THREE.IcosahedronGeometry(0.03, 0), tint(moss, (rand() - 0.5) * 0.1), {
            pos: [ROCKS[0].x + Math.sin(a) * 0.12, SAND_Y + RIDGE + 0.004, ROCKS[0].z + Math.cos(a) * 0.1], scale: [1.2, 0.45, 1],
        })
    }
    cache = B.build()!
    return cache
}

export default function ZenGarden() {
    return (
        <group dispose={null}>
            <mesh geometry={getGeo()} material={getStdMat(0.95)} castShadow receiveShadow />
        </group>
    )
}
