'use client'
// Manta de Hanami (Primavera): manta roja de fieltro con borde, almohadón, bandejita con
// dos brochetas de dango (rosa, blanco y verde), tetera y dos tazas. Del té sube vapor.
// 2 draw calls (todo junto + el vapor).
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, tint } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, lathe, makeHaloMat, rod, worldPhase } from './_kitA'

interface Res { geo: THREE.BufferGeometry; steam: THREE.SpriteMaterial }

const TEA_X = 0.2
const TEA_Z = -0.08
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(921)
    const B = new MeshBuilder(rand)

    // manta: fieltro rojo, borde más oscuro y una esquina doblada
    B.box(0.78, 0.016, 0.54, '#c8282a', { pos: [0, 0.008, 0], jitter: 0.03 })
    for (const [w, d, x, z] of [[0.8, 0.03, 0, 0.28], [0.8, 0.03, 0, -0.28], [0.03, 0.56, 0.4, 0], [0.03, 0.56, -0.4, 0]]) {
        B.box(w, 0.018, d, '#9c1c22', { pos: [x, 0.009, z], jitter: 0.03 })
    }
    B.add(new THREE.CylinderGeometry(0.075, 0.075, 0.016, 3), '#e04444', { pos: [-0.33, 0.02, 0.21], rot: [0, 0.9, 0], jitter: 0.03 })

    // almohadón (zabuton) rosado
    B.add(new THREE.BoxGeometry(0.2, 0.035, 0.2, 2, 1, 2), '#f2a7bb', { pos: [-0.2, 0.035, 0.05], rot: [0, 0.25, 0], jitter: 0.04 })
    B.add(new THREE.IcosahedronGeometry(0.012, 0), '#c76a85', { pos: [-0.2, 0.055, 0.05] })

    // bandeja laqueada con dos dango
    B.box(0.2, 0.014, 0.12, '#2a1a18', { pos: [0.02, 0.023, 0.13], rot: [0, -0.15, 0] })
    const dango = ['#f4a3b8', '#faf6ee', '#9cc76a']
    for (const [k, off] of [[0, -0.025], [1, 0.03]] as const) {
        const x0 = 0.02 + off * 0.3
        const z0 = 0.13 + off
        B.add(rod([x0 - 0.08, 0.045, z0], [x0 + 0.085, 0.045, z0 - 0.02], 0.0035, 0.0035, 4), '#d9b77a')
        for (let i = 0; i < 3; i++) {
            B.add(jitterGeo(new THREE.IcosahedronGeometry(0.022, 1), rand, 0.002), tint(dango[i], k * 0.02), {
                pos: [x0 - 0.04 + i * 0.044, 0.048, z0 - 0.005 - i * 0.005], jitter: 0.03,
            })
        }
    }

    // tetera de hierro verde oscuro y dos tazas de té
    const pot: [number, number][] = [[0.001, 0], [0.05, 0.005], [0.068, 0.03], [0.066, 0.06], [0.045, 0.085], [0.016, 0.092], [0.001, 0.095]]
    B.add(lathe(pot, 10), '#2f4a3e', { pos: [TEA_X, 0.016, TEA_Z], jitter: 0.06 })
    B.add(new THREE.IcosahedronGeometry(0.012, 0), '#1f3029', { pos: [TEA_X, 0.115, TEA_Z] })
    B.add(rod([TEA_X + 0.055, 0.05, TEA_Z], [TEA_X + 0.1, 0.09, TEA_Z], 0.011, 0.006, 5), '#2f4a3e')
    B.add(new THREE.TorusGeometry(0.045, 0.005, 4, 10, Math.PI), '#1c1a1a', { pos: [TEA_X, 0.095, TEA_Z], rot: [0, 0, 0] })
    for (const [x, z] of [[0.05, -0.12], [0.3, 0.08]]) {
        const cup = lathe([[0.001, 0], [0.024, 0.002], [0.028, 0.035], [0.025, 0.036]], 9)
        B.add(cup, '#e9e2d2', { pos: [x, 0.016, z], jitter: 0.03 })
        B.add(new THREE.CircleGeometry(0.023, 9), '#7fa04a', { pos: [x, 0.046, z], rot: [-Math.PI / 2, 0, 0] })
    }
    // sombrilla de papel (wagasa) clavada en una esquina, un poco inclinada
    const top: [number, number, number] = [-0.19, 0.7, -0.13]
    B.add(rod([-0.26, 0, -0.18], top, 0.008, 0.007, 5), '#5a3a26')
    const paper = new THREE.Color('#e2463a'), cream = new THREE.Color('#f4e7cf')
    B.add(new THREE.ConeGeometry(0.27, 0.1, 14), null, {
        pos: top, rot: [0.08, 0, -0.1], jitter: 0.03,
        face: (_cy, nx, ny, nz) => (ny < -0.5 ? tint(paper, -0.25) : Math.sin(Math.atan2(nz, nx) * 7) > 0.55 ? cream : paper),
    })
    B.add(new THREE.IcosahedronGeometry(0.014, 0), '#3a2418', { pos: [top[0] - 0.005, top[1] + 0.055, top[2]] })
    // algunos pétalos de sakura caídos sobre la manta
    for (let k = 0; k < 9; k++) {
        B.add(new THREE.CircleGeometry(0.012, 5), '#ffc8da', {
            pos: [(rand() - 0.5) * 0.7, 0.018, (rand() - 0.5) * 0.46], rot: [-Math.PI / 2, 0, rand() * 6], scale: [1, 0.6, 1],
        })
    }

    cache = { geo: B.build()!, steam: makeHaloMat('#ffffff', 0.3) }
    return cache
}

export default function HanamiBlanket() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const steam = useRef<THREE.Sprite>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const s = steam.current
        if (!s || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        // una voluta que sube, se agranda y se apaga (en bucle)
        const p = ((state.clock.elapsedTime + phase.current) * 0.45) % 1
        s.position.set(TEA_X + 0.1 + Math.sin(p * 6) * 0.015, 0.12 + p * 0.22, TEA_Z)
        // el material es compartido: se apaga achicándose, no con la opacidad
        s.scale.setScalar((0.06 + p * 0.1) * Math.sin(Math.PI * p))
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.geo} material={getStdMat(0.85)} castShadow receiveShadow />
            <sprite ref={steam} material={res.steam} />
        </group>
    )
}
