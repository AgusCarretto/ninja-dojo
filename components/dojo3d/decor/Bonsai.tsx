'use client'
// Bonsái: maceta rectangular esmaltada sobre patitas, tronco retorcido y
// colchones de follaje en forma de nube. El árbol (tronco + follaje) se mece apenas.
// 2 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, mix, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, taperTube, worldPhase } from './_kitA'

interface Res {
    pot: THREE.BufferGeometry
    tree: THREE.BufferGeometry
}

const BASE_Y = 0.15   // superficie de la tierra (pivote del vaivén)
let cache: Res | null = null

// prisma de 4 lados con las caras alineadas a los ejes (después se estira en Z)
function sq(rTop: number, rBot: number, h: number): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, 4)
    g.rotateY(Math.PI / 4)
    return g
}

// colchones de follaje: [centro, tamaño]
const PADS: [V3, V3][] = [
    [[0.0, 0.57, 0.0], [0.17, 0.075, 0.14]],
    [[-0.185, 0.39, 0.05], [0.125, 0.06, 0.11]],
    [[0.18, 0.47, -0.02], [0.12, 0.058, 0.1]],
    [[-0.06, 0.48, -0.13], [0.09, 0.05, 0.08]],
]
const BRANCHES: V3[][] = [
    [[-0.01, 0.29, 0.02], [-0.09, 0.32, 0.03], [-0.155, 0.375, 0.05]],
    [[0.01, 0.4, 0], [0.09, 0.43, -0.01], [0.15, 0.46, -0.02]],
    [[0.0, 0.44, -0.01], [-0.03, 0.46, -0.08], [-0.05, 0.47, -0.11]],
]

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(5531)
    // maceta: cuerpo cónico de 4 lados estirado en X, labio, patitas, tierra y musgo
    const P = new MeshBuilder(rand)
    const glaze = new THREE.Color('#2d5fa8')
    const potFace = (cy: number, _nx: number, ny: number) =>
        ny < -0.5 ? tint(glaze, -0.15) : tint(glaze, (cy - 0.08) * 1.4 + (ny > 0.5 ? 0.08 : 0))
    P.add(sq(0.33, 0.27, 0.1), null, { pos: [0, 0.08, 0], scale: [1, 1, 0.66], face: potFace, jitter: 0.03 })
    P.add(sq(0.355, 0.34, 0.025), '#3f7cc4', { pos: [0, 0.137, 0], scale: [1, 1, 0.66], jitter: 0.03 })
    P.add(sq(0.32, 0.32, 0.012), '#4a3020', { pos: [0, 0.143, 0], scale: [1, 1, 0.64], jitter: 0.1 })
    // franja blanca decorativa al frente y atrás
    for (const z of [1, -1]) P.box(0.3, 0.012, 0.004, '#e8eef6', { pos: [0, 0.085, z * 0.1435], rot: [z * 0.27, 0, 0], jitter: 0 })
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        P.box(0.05, 0.035, 0.04, '#1e3354', { pos: [x * 0.17, 0.0175, z * 0.105] })
    }
    // musgo y piedrita sobre la tierra
    const moss = new THREE.Color('#6aa23f')
    for (const [x, z, s] of [[-0.12, 0.06, 0.05], [0.1, 0.07, 0.04], [0.15, -0.05, 0.035], [-0.15, -0.06, 0.04]]) {
        P.add(jitterGeo(new THREE.IcosahedronGeometry(s, 0), rand, s * 0.2), tint(moss, (rand() - 0.5) * 0.08), { pos: [x, BASE_Y, z], scale: [1, 0.35, 1] })
    }
    P.add(new THREE.IcosahedronGeometry(0.03, 0), '#8f8a94', { pos: [0.06, BASE_Y + 0.005, 0.085], scale: [1.2, 0.6, 1] })

    // árbol: tronco en S retorcido, raíces, ramas y colchones de follaje
    const T = new MeshBuilder(rand)
    const bark = new THREE.Color('#6a4632')
    const barkFace = (cy: number, nx: number) => tint(bark, (cy - 0.3) * 0.3 + nx * 0.03)
    T.add(taperTube([[0, BASE_Y - 0.02, 0], [0.045, 0.23, 0.01], [-0.035, 0.32, 0.02], [0.02, 0.42, -0.01], [-0.005, 0.53, 0]], 0.05, 0.017, 7, 16, 3), null, { face: barkFace, jitter: 0.08 })
    for (let k = 0; k < 4; k++) {
        const a = k * 1.6 + 0.4
        T.add(taperTube([[0, BASE_Y + 0.025, 0], [Math.sin(a) * 0.05, BASE_Y + 0.005, Math.cos(a) * 0.05], [Math.sin(a) * 0.085, BASE_Y - 0.005, Math.cos(a) * 0.085]], 0.022, 0.008, 5, 4), null, { face: barkFace })
    }
    for (const b of BRANCHES) T.add(taperTube(b, 0.02, 0.009, 5, 6), null, { face: barkFace })
    const leafTop = new THREE.Color('#79b24a'), leafMid = new THREE.Color('#4c8a3a'), leafLow = new THREE.Color('#2f5e30')
    const leafFace = (_cy: number, _nx: number, ny: number) =>
        ny > 0.35 ? tint(leafTop, ny * 0.04) : ny > -0.3 ? mix(leafMid, leafTop, 0.25) : leafLow
    for (const [[x, y, z], [sx, sy, sz]] of PADS) {
        // cada colchón: una nube principal y dos bultos menores
        T.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.14), null, { pos: [x, y, z], scale: [sx, sy, sz], face: leafFace, jitter: 0.07 })
        for (let k = 0; k < 2; k++) {
            const a = rand() * Math.PI * 2
            T.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.15), null, {
                pos: [x + Math.cos(a) * sx * 0.55, y + sy * 0.35, z + Math.sin(a) * sz * 0.5],
                scale: [sx * 0.55, sy * 0.9, sz * 0.55], face: leafFace, jitter: 0.07,
            })
        }
    }
    cache = { pot: P.build()!, tree: T.build()! }
    return cache
}

export default function Bonsai() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const tree = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = tree.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // brisa muy suave
        g.rotation.z = Math.sin(t * 1.1) * 0.016 + Math.sin(t * 2.7) * 0.005
        g.rotation.x = Math.sin(t * 0.8 + 0.7) * 0.012
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.pot} material={getStdMat(0.45)} castShadow receiveShadow />
            <group ref={tree} position={[0, BASE_Y, 0]}>
                <mesh geometry={res.tree} material={getStdMat(0.9)} position={[0, -BASE_Y, 0]} castShadow />
            </group>
        </group>
    )
}
