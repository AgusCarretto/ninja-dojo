'use client'
// Muñeco de entrenamiento (mook jong + makiwara): poste de madera con faja de paja,
// brazos, pierna y vincha roja, sobre una tarima. Tiembla como si recién lo golpearan.
// 2 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, rod, worldPhase } from './_kitA'

interface Res {
    base: THREE.BufferGeometry
    body: THREE.BufferGeometry
}

const PLAT = 0.075   // altura de la tarima (pivote del temblor)
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(2207)
    // tarima: tres tablones sobre dos listones
    const B = new MeshBuilder(rand)
    for (const x of [-0.15, 0.15]) B.box(0.05, 0.03, 0.42, '#5e3c24', { pos: [x, 0.015, 0] })
    for (const [k, z] of [-0.145, 0, 0.145].entries()) {
        B.box(0.44, 0.045, 0.135, tint('#a8784a', (k - 1) * 0.03), { pos: [0, 0.0525, z], rot: [0, (k - 1) * 0.015, 0], jitter: 0.06 })
    }
    for (const [x, z] of [[-0.19, 0.18], [0.19, -0.18], [0.19, 0.18], [-0.19, -0.18]]) {
        B.box(0.016, 0.006, 0.016, '#3a2a22', { pos: [x, PLAT + 0.002, z], jitter: 0 })   // clavos
    }

    // cuerpo (todo lo que tiembla), con el origen en la tarima
    const D = new MeshBuilder(rand)
    const wood = new THREE.Color('#8a5a36')
    const y0 = 0
    D.add(new THREE.CylinderGeometry(0.094, 0.1, 1.0, 8), null, {
        pos: [0, y0 + 0.5, 0], jitter: 0.07,
        face: (cy, nx) => tint(wood, (cy - 0.5) * 0.06 + nx * 0.02),
    })
    D.add(new THREE.SphereGeometry(0.094, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#7a4e30', { pos: [0, y0 + 1.0, 0] })
    D.add(new THREE.CylinderGeometry(0.112, 0.112, 0.04, 8), '#2a2024', { pos: [0, y0 + 0.02, 0] })   // aro de hierro
    // faja de paja con amarres
    const straw = ['#e6c46a', '#cfa64e']
    for (let i = 0; i < 7; i++) {
        D.add(new THREE.CylinderGeometry(0.112, 0.112, 0.037, 9), straw[i % 2], { pos: [0, y0 + 0.36 + i * 0.037, 0], rot: [0, i * 0.4, 0], jitter: 0.08 })
    }
    for (const y of [0.34, 0.62]) D.add(new THREE.CylinderGeometry(0.118, 0.118, 0.018, 9), '#5a3a22', { pos: [0, y0 + y, 0] })
    // vincha roja con nudo y cintas atrás
    const red = '#d42a2a'
    D.add(new THREE.CylinderGeometry(0.102, 0.102, 0.045, 10), red, { pos: [0, y0 + 0.9, 0] })
    D.add(new THREE.IcosahedronGeometry(0.03, 0), '#b82222', { pos: [0, y0 + 0.9, -0.105] })
    for (const s of [-1, 1]) D.box(0.032, 0.17, 0.01, red, { pos: [s * 0.03, y0 + 0.81, -0.12], rot: [0.25, 0, s * 0.3] })
    // brazos (arriba en V y uno al medio) y pierna doblada
    const arm = '#b98250', tip = '#6e4428'
    const limb = (a: V3, b: V3, r: number) => {
        D.add(rod(a, b, r, r * 0.9, 6), arm)
        D.add(new THREE.IcosahedronGeometry(r * 1.05, 0), tip, { pos: b })
    }
    for (const s of [-1, 1]) {
        const yaw = s * 0.42, p = 0.16
        const a: V3 = [Math.sin(yaw) * 0.06, y0 + 0.78, Math.cos(yaw) * 0.06]
        limb(a, [a[0] + Math.sin(yaw) * Math.cos(p) * 0.25, a[1] + Math.sin(p) * 0.25, a[2] + Math.cos(yaw) * Math.cos(p) * 0.25], 0.024)
    }
    limb([0, y0 + 0.69, 0.06], [0, y0 + 0.66, 0.29], 0.026)
    D.add(rod([0, y0 + 0.24, 0.06], [0, y0 + 0.24, 0.22], 0.03, 0.028, 6), arm)
    D.add(new THREE.IcosahedronGeometry(0.031, 0), arm, { pos: [0, y0 + 0.24, 0.22] })
    limb([0, y0 + 0.24, 0.22], [0, y0 + 0.07, 0.27], 0.028)
    cache = { base: B.build()!, body: D.build()! }
    return cache
}

export default function TrainingDummy() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const body = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = body.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // cada ~7 s un "golpe" que se apaga, más un temblor mínimo de fondo
        const c = ((t % 7) + 7) % 7
        const hit = Math.exp(-c * 1.5) * 0.04
        g.rotation.x = -hit * Math.sin(c * 10) + Math.sin(t * 1.9) * 0.003
        g.rotation.z = hit * 0.35 * Math.sin(c * 8.3 + 0.6) + Math.sin(t * 1.3 + 0.4) * 0.004
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.base} material={getStdMat(0.9)} castShadow receiveShadow />
            <group ref={body} position={[0, PLAT, 0]}>
                <mesh geometry={res.body} material={getStdMat(0.85)} castShadow receiveShadow />
            </group>
        </group>
    )
}
