'use client'
// Maneki-neko: gato blanco con manchas, collar rojo con cascabel, koban dorado y
// almohadón rojo. La pata levantada saluda sin parar. 2 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, lathe, rod, taperTube, worldPhase } from './_kitA'

interface Res {
    body: THREE.BufferGeometry
    paw: THREE.BufferGeometry
}

const SEAT = 0.09                       // altura del almohadón
const SHOULDER: V3 = [-0.1, 0.36, 0.05]  // pivote de la pata que saluda
const HEAD: V3 = [0, 0.52, 0.02]
let cache: Res | null = null

const WHITE = new THREE.Color('#fbf6ee')
const ORANGE = new THREE.Color('#f0963a')
const BLACK = new THREE.Color('#2a2228')

// pelaje: manchas definidas por la dirección de la normal (cuerpo y cabeza son casi esferas)
function fur(patches: [V3, number, THREE.Color][]) {
    return (_cy: number, nx: number, ny: number, nz: number) => {
        for (const [d, thr, c] of patches) if (nx * d[0] + ny * d[1] + nz * d[2] > thr) return c
        return tint(WHITE, ny * 0.02)
    }
}

// almohadón inflado: la cara de arriba se abomba hacia el centro
function cushionGeo(): THREE.BufferGeometry {
    const w = 0.4, d = 0.36
    const g = new THREE.BoxGeometry(w, 0.06, d, 4, 1, 4)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / (w / 2), z = p.getZ(i) / (d / 2)
        const bulge = (1 - x * x * 0.85) * (1 - z * z * 0.85)
        if (p.getY(i) > 0) p.setY(i, p.getY(i) + 0.028 * bulge)
        else p.setY(i, p.getY(i) - 0.006 * bulge)
    }
    g.translate(0, 0.036, 0)
    return g
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(8803)
    const B = new MeshBuilder(rand)
    B.add(cushionGeo(), '#d42838', { jitter: 0.05 })
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        B.add(new THREE.IcosahedronGeometry(0.022, 0), '#f2c14a', { pos: [x * 0.19, 0.05, z * 0.17] })
    }
    // cuerpo sentado (pera) con mancha naranja en el lomo y negra al costado
    const bodyFur = fur([[[-0.5, 0.35, -0.8], 0.55, ORANGE], [[0.85, 0.2, -0.5], 0.75, BLACK]])
    B.add(lathe([[0.001, SEAT], [0.12, SEAT + 0.005], [0.15, SEAT + 0.06], [0.148, SEAT + 0.14], [0.12, SEAT + 0.22], [0.08, SEAT + 0.28], [0.001, SEAT + 0.3]], 12), null, { face: bodyFur, scale: [1, 1, 0.92] })
    // ancas y patitas delanteras
    for (const s of [-1, 1]) {
        B.add(new THREE.SphereGeometry(0.07, 8, 6), null, { pos: [s * 0.11, SEAT + 0.06, 0.01], scale: [0.85, 0.9, 1.15], face: bodyFur })
        B.add(new THREE.SphereGeometry(0.045, 8, 5), WHITE, { pos: [s * 0.065, SEAT + 0.025, 0.125], scale: [1, 0.7, 1.2] })
    }
    // brazo que sostiene el koban
    B.add(rod([0.1, 0.34, 0.06], [0.085, 0.24, 0.14], 0.042, 0.038, 7), WHITE)
    B.add(new THREE.SphereGeometry(0.046, 8, 6), WHITE, { pos: [0.08, 0.235, 0.16] })
    // koban: óvalo dorado con rayas grabadas y sello
    const gold = '#f4c542'
    B.add(new THREE.CylinderGeometry(0.07, 0.07, 0.018, 14), gold, { pos: [0.03, 0.27, 0.18], rot: [Math.PI / 2 - 0.25, 0, 0.12], scale: [0.72, 1, 1] })
    for (let i = -2; i <= 2; i++) {
        B.box(0.075 - Math.abs(i) * 0.012, 0.006, 0.004, '#c8931e', { pos: [0.03 - i * 0.003, 0.27 + i * 0.022, 0.191 - i * 0.005], rot: [-0.25, 0, 0.12], jitter: 0 })
    }
    // collar rojo y cascabel
    B.add(new THREE.TorusGeometry(0.098, 0.022, 5, 14), '#e02a3a', { pos: [0, 0.385, 0.015], rot: [Math.PI / 2 + 0.12, 0, 0], scale: [1, 0.92, 1] })
    B.add(new THREE.SphereGeometry(0.034, 8, 6), '#ffcf3a', { pos: [0, 0.345, 0.12] })
    B.box(0.04, 0.006, 0.01, '#8a5a12', { pos: [0, 0.335, 0.148], jitter: 0 })
    // cabeza grande con oreja naranja y mancha negra
    const headFur = fur([[[-0.55, 0.8, -0.1], 0.72, ORANGE], [[0.6, 0.75, -0.25], 0.85, BLACK]])
    B.add(new THREE.SphereGeometry(0.16, 12, 9), null, { pos: HEAD, scale: [1.12, 0.94, 1], face: headFur })
    for (const s of [-1, 1]) {
        const ear: V3 = [s * 0.1, 0.655, 0.0]
        B.add(new THREE.ConeGeometry(0.058, 0.11, 4), s < 0 ? ORANGE : WHITE, { pos: ear, rot: [0, Math.PI / 4, s * -0.38] })
        B.add(new THREE.ConeGeometry(0.035, 0.075, 4), '#ff9cb0', { pos: [ear[0] - s * 0.004, ear[1] - 0.01, ear[2] + 0.024], rot: [0.12, Math.PI / 4, s * -0.38] })
        // ojos grandes con brillito, cachetes rosados
        B.add(new THREE.SphereGeometry(0.03, 8, 6), BLACK, { pos: [s * 0.063, 0.54, 0.165], scale: [0.9, 1.2, 0.5] })
        B.add(new THREE.SphereGeometry(0.009, 5, 4), '#ffffff', { pos: [s * 0.058 + 0.008, 0.553, 0.18], jitter: 0 })
        B.add(new THREE.SphereGeometry(0.026, 7, 4), '#ffb0bc', { pos: [s * 0.11, 0.485, 0.15], scale: [1, 0.6, 0.35] })
        for (const k of [-1, 1]) B.box(0.07, 0.004, 0.004, '#6a5a5a', { pos: [s * 0.13, 0.49 + k * 0.012, 0.15], rot: [0, s * -0.5, s * k * 0.15], jitter: 0 })
    }
    B.add(new THREE.SphereGeometry(0.05, 8, 6), WHITE, { pos: [0, 0.48, 0.15], scale: [1.2, 0.75, 0.8] })   // hocico
    B.add(new THREE.ConeGeometry(0.016, 0.014, 3), '#ff7a90', { pos: [0, 0.5, 0.188], rot: [Math.PI / 2 + 1.2, 0, Math.PI] })
    // cola enroscada atrás
    B.add(taperTube([[0.06, SEAT + 0.04, -0.12], [0.14, SEAT + 0.08, -0.15], [0.16, SEAT + 0.17, -0.12], [0.12, SEAT + 0.21, -0.09]], 0.03, 0.02, 6, 10), ORANGE)

    // pata que saluda: el origen es el hombro
    const P = new MeshBuilder(rand)
    const hand: V3 = [-0.075, 0.235, 0.05]
    P.add(rod([0, 0, 0], hand, 0.045, 0.04, 7), WHITE)
    P.add(new THREE.SphereGeometry(0.052, 8, 6), WHITE, { pos: hand })
    P.add(new THREE.SphereGeometry(0.022, 6, 4), '#ff9cb0', { pos: [hand[0], hand[1] - 0.004, hand[2] + 0.044], scale: [1, 1, 0.4] })
    for (const k of [-1, 0, 1]) {
        P.add(new THREE.SphereGeometry(0.009, 5, 3), '#ff9cb0', { pos: [hand[0] + k * 0.017, hand[1] + 0.028 - Math.abs(k) * 0.004, hand[2] + 0.042], scale: [1, 1, 0.5], jitter: 0 })
    }
    cache = { body: B.build()!, paw: P.build()! }
    return cache
}

export default function ManekiNeko() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const paw = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = paw.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // saludo: la pata viene hacia adelante y vuelve, con un pequeño rebote
        const s = Math.sin(t * 4.2)
        g.rotation.x = 0.12 + s * 0.38 + Math.sin(t * 8.4) * 0.04
        g.rotation.z = -0.08 + s * 0.04
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.body} material={getStdMat(0.6)} castShadow receiveShadow />
            <group ref={paw} position={SHOULDER}>
                <mesh geometry={res.paw} material={getStdMat(0.6)} castShadow />
            </group>
        </group>
    )
}
