'use client'
// Arce momiji (Otoño): tronco fino y ramificado, copa en capas rojo fuego con toques
// naranjas y un colchón de hojas caídas al pie. La copa tiembla con la brisa. 2 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, mix, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, taperTube, worldPhase } from './_kitA'

interface Res { trunk: THREE.BufferGeometry; canopy: THREE.BufferGeometry }

const PIVOT_Y = 0.8
let cache: Res | null = null

// puntas de las ramas = centros de los racimos de hojas
const TIPS: V3[] = [
    [0.32, 1.02, 0.08], [-0.3, 1.0, 0.12], [0.06, 1.0, 0.34], [-0.06, 1.05, -0.3],
    [0.2, 1.28, -0.12], [-0.18, 1.3, 0.04], [0.02, 1.48, 0.05],
]

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(3210)
    const T = new MeshBuilder(rand)
    const bark = new THREE.Color('#4e3a34')
    const barkFace = (cy: number, nx: number) => tint(bark, (cy - 0.5) * 0.12 + nx * 0.03)
    T.add(taperTube([[0, -0.02, 0], [0.04, 0.3, 0.01], [-0.03, 0.62, 0], [0.01, 0.85, 0]], 0.065, 0.03, 7, 14, 2), null, { face: barkFace, jitter: 0.06 })
    for (const tip of TIPS) {
        const mid: V3 = [tip[0] * 0.45, 0.72 + (tip[1] - 0.9) * 0.5, tip[2] * 0.45]
        T.add(taperTube([[0, 0.66, 0], mid, [tip[0] * 0.85, tip[1] - 0.06, tip[2] * 0.85]], 0.028, 0.01, 5, 8), null, { face: barkFace })
    }
    // raíces
    for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + 0.5
        T.add(taperTube([[0, 0.06, 0], [Math.sin(a) * 0.08, 0.01, Math.cos(a) * 0.08], [Math.sin(a) * 0.14, -0.01, Math.cos(a) * 0.14]], 0.03, 0.01, 5, 4), null, { face: barkFace })
    }
    // hojas caídas al pie: manchones rojos y naranjas
    for (let k = 0; k < 14; k++) {
        const a = rand() * Math.PI * 2
        const r = 0.12 + rand() * 0.34
        const c = rand() < 0.65 ? '#c8321e' : '#e88a2a'
        T.add(new THREE.CircleGeometry(0.035 + rand() * 0.025, 5), tint(c, (rand() - 0.5) * 0.08), {
            pos: [Math.cos(a) * r, 0.006 + k * 0.0004, Math.sin(a) * r], rot: [-Math.PI / 2, 0, rand() * 6],
        })
    }

    // copa: racimos en capas (arriba claro, abajo más oscuro), algunos naranjas
    const C = new MeshBuilder(rand)
    const top = new THREE.Color('#ff5b2e'), midC = new THREE.Color('#d8321f'), low = new THREE.Color('#7e1a16')
    const orange = new THREE.Color('#f28c2c')
    for (const [i, [x, y, z]] of TIPS.entries()) {
        const warm = i % 3 === 1
        const face = (_cy: number, _nx: number, ny: number) => {
            const base = ny > 0.35 ? top : ny > -0.3 ? midC : low
            return warm ? mix(base, orange, ny > -0.3 ? 0.55 : 0.2) : tint(base, (rand() - 0.5) * 0.05)
        }
        const s = 0.2 + rand() * 0.06
        C.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.16), null, { pos: [x, y - PIVOT_Y, z], scale: [s * 1.15, s * 0.62, s * 1.15], face, jitter: 0.08 })
        for (let k = 0; k < 2; k++) {
            const a = rand() * Math.PI * 2
            C.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.18), null, {
                pos: [x + Math.cos(a) * s * 0.6, y - PIVOT_Y + s * 0.2, z + Math.sin(a) * s * 0.6],
                scale: [s * 0.62, s * 0.45, s * 0.62], face, jitter: 0.08,
            })
        }
    }
    cache = { trunk: T.build()!, canopy: C.build()! }
    return cache
}

export default function Momiji() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const canopy = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = canopy.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // vaivén lento más un temblor rápido de las hojas
        g.rotation.z = Math.sin(t * 0.85) * 0.02 + Math.sin(t * 6.3) * 0.004
        g.rotation.x = Math.sin(t * 0.65 + 1.1) * 0.015 + Math.sin(t * 7.1 + 0.5) * 0.003
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.trunk} material={getStdMat(0.95)} castShadow receiveShadow />
            <group ref={canopy} position={[0, PIVOT_Y, 0]}>
                <mesh geometry={res.canopy} material={getStdMat(0.8)} castShadow receiveShadow />
            </group>
        </group>
    )
}
