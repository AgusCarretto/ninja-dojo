'use client'
// Muñeco de nieve (Invierno): dos bolas sobre un montoncito de nieve, ojos y botones de
// carbón, nariz de zanahoria, brazos de rama y bufanda roja. La punta de la bufanda
// flamea con el viento. 2 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, mix, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, rod, worldPhase } from './_kitA'

interface Res { body: THREE.BufferGeometry; tail: THREE.BufferGeometry }

const NECK_Y = 0.43
const TAIL: V3 = [0.07, NECK_Y - 0.005, 0.09]    // de donde cuelga la punta de la bufanda
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(621)
    const B = new MeshBuilder(rand)
    const snow = new THREE.Color('#f5f9ff'), shade = new THREE.Color('#bccbe3')
    const snowFace = (_cy: number, _nx: number, ny: number) => mix(shade, snow, Math.min(1, Math.max(0, ny * 0.6 + 0.65)))

    // montoncito de nieve y las dos bolas
    B.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.12), null, { pos: [0, 0, 0], scale: [0.28, 0.07, 0.26], face: snowFace, jitter: 0.03 })
    B.add(jitterGeo(new THREE.IcosahedronGeometry(0.18, 2), rand, 0.008), null, { pos: [0, 0.17, 0], scale: [1, 0.94, 1], face: snowFace, jitter: 0.03 })
    B.add(jitterGeo(new THREE.IcosahedronGeometry(0.125, 2), rand, 0.006), null, { pos: [0, 0.535, 0], face: snowFace, jitter: 0.03 })

    // cara: ojos de carbón, nariz de zanahoria (mira a +Z) y sonrisa de piedritas
    const coal = '#1f1d22'
    for (const x of [-0.042, 0.042]) B.add(new THREE.IcosahedronGeometry(0.015, 0), coal, { pos: [x, 0.57, 0.112] })
    const nose = new THREE.ConeGeometry(0.018, 0.1, 6)
    nose.rotateX(Math.PI / 2)
    B.add(nose, '#f07a22', { pos: [0, 0.535, 0.17], jitter: 0.06 })
    for (let k = 0; k < 5; k++) {
        const a = -0.6 + k * 0.3
        B.add(new THREE.IcosahedronGeometry(0.008, 0), coal, { pos: [Math.sin(a) * 0.06, 0.5 - Math.cos(a) * 0.02, 0.113] })
    }
    // botones
    for (const [y, z] of [[0.27, 0.165], [0.19, 0.178], [0.11, 0.168]]) B.add(new THREE.IcosahedronGeometry(0.017, 0), coal, { pos: [0, y, z] })

    // brazos de rama con dos deditos
    const wood = '#5a3d28'
    for (const s of [1, -1]) {
        const sh: V3 = [s * 0.15, 0.27, 0]
        const hand: V3 = [s * 0.29, 0.38, 0.02]
        B.add(rod(sh, hand, 0.011, 0.007, 5), wood)
        B.add(rod(hand, [s * 0.33, 0.43, 0.03], 0.006, 0.004, 4), wood)
        B.add(rod(hand, [s * 0.34, 0.37, 0.0], 0.006, 0.004, 4), wood)
    }

    // bufanda: vuelta al cuello (rojo con rayas blancas)
    const red = new THREE.Color('#d8302a')
    B.add(new THREE.TorusGeometry(0.105, 0.03, 6, 14), null, {
        pos: [0, NECK_Y, 0], rot: [Math.PI / 2, 0, 0], jitter: 0.04,
        face: (_cy, nx, _ny, nz) => (Math.sin(Math.atan2(nz, nx) * 5) > 0.7 ? new THREE.Color('#f4efe6') : red),
    })
    B.add(new THREE.IcosahedronGeometry(0.03, 0), red, { pos: TAIL, scale: [1, 0.8, 0.8] })

    // punta de la bufanda que cuelga (pivote en TAIL)
    const T = new MeshBuilder(rand)
    T.box(0.05, 0.16, 0.018, '#d8302a', { pos: [0, -0.08, 0], jitter: 0.03 })
    T.box(0.052, 0.018, 0.02, '#f4efe6', { pos: [0, -0.12, 0] })
    T.box(0.05, 0.02, 0.018, '#b8241f', { pos: [0, -0.165, 0] })
    cache = { body: B.build()!, tail: T.build()! }
    return cache
}

export default function Snowman() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const tail = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        if (!root.current || !tail.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        tail.current.rotation.z = 0.35 + Math.sin(t * 2.4) * 0.14 + Math.sin(t * 5.7) * 0.05
        tail.current.rotation.x = -0.25 + Math.sin(t * 1.9 + 0.6) * 0.1
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.body} material={getStdMat(0.9)} castShadow receiveShadow />
            <group ref={tail} position={TAIL}>
                <mesh geometry={res.tail} material={getStdMat(0.9)} castShadow />
            </group>
        </group>
    )
}
