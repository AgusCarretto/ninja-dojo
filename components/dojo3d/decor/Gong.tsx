'use client'
// Gong de bronce colgado de un marco laqueado con remate de puntas levantadas.
// Se mece apenas, el bronce respira un brillo suave y un destello le recorre la cara.
// 3 draw calls: marco y mazo, gong (emisivo) y destello.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { curvedBeamGeo, flash, latheGeo, limb, starMat, vcMat, worldPhase } from './_kitB'

const C = {
    black: '#1c1416', red: '#c4281f', gold: '#f2c24c',
    boss: '#ffd75e', face: '#d08f2e', ridge: '#f0b84a', groove: '#9a6420', rim: '#7a4a1c', back: '#5a3414',
    rope: '#d8342a', handle: '#d8b07a', cloth: '#c8302a', band: '#f4ead8',
}
const POST_X = 0.36
const HANG_Y = 0.98 // viga de la que cuelga
const GONG_Y = 0.6  // centro del gong
const R = 0.282

interface Res { frame: THREE.BufferGeometry; gong: THREE.BufferGeometry; gongMat: THREE.MeshStandardMaterial; star: THREE.SpriteMaterial; glints: V3[] }
let cache: Res | null = null

function buildGong(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    // perfil: frente (h > 0) desde el centro hacia el borde y vuelta por atrás
    const prof: [number, number][] = [
        [0, 0.058], [0.035, 0.052], [0.06, 0.036], [0.075, 0.018], [0.088, 0.012],
        [0.112, 0.012], [0.118, 0.022], [0.126, 0.012], [0.162, 0.012], [0.168, 0.022], [0.176, 0.012],
        [0.212, 0.012], [0.218, 0.022], [0.226, 0.012], [0.25, 0.014], [0.266, 0.03], [R, 0.02],
        [R + 0.002, -0.02], [0.266, -0.03], [0.24, -0.02], [0, -0.012],
    ]
    const col = (i: number): THREE.ColorRepresentation => {
        if (i < 4) return C.boss
        if (i === 4) return C.groove
        if (i >= 17) return C.back
        if (i >= 14) return C.rim
        return i % 3 === 0 ? C.ridge : i % 3 === 1 ? C.ridge : C.face
    }
    const g = latheGeo(prof, 20, (i) => new THREE.Color(col(i)))
    g.rotateX(Math.PI / 2) // el eje mira hacia +Z
    B.add(g, null, { pos: [0, GONG_Y - HANG_Y, 0], jitter: 0.05 })
    // sogas rojas hasta los agujeros del borde
    for (const s of [-1, 1]) {
        const hx = s * Math.sin(0.6) * (R - 0.02), hy = GONG_Y - HANG_Y + Math.cos(0.6) * (R - 0.02)
        limb(B, [s * 0.13, 0, 0], [hx, hy, 0], 0.008, 0.008, C.rope, 4)
        B.add(new THREE.TorusGeometry(0.018, 0.006, 4, 8), C.rope, { pos: [hx, hy, 0], rot: [0, Math.PI / 2, 0] })
    }
    return B.build()!
}

function buildFrame(rand: () => number): THREE.BufferGeometry {
    const S = new MeshBuilder(rand)
    for (const s of [-1, 1]) {
        const x = s * POST_X
        S.box(0.1, 0.08, 0.32, C.black, { pos: [x, 0.04, 0] })                                 // pie
        for (const z of [-0.16, 0.16]) S.box(0.105, 0.085, 0.02, C.gold, { pos: [x, 0.042, z] })
        S.box(0.075, 1.02, 0.075, C.black, { pos: [x, 0.59, 0] })                              // poste
        for (const y of [0.24, 0.86]) S.box(0.085, 0.025, 0.085, C.gold, { pos: [x, y, 0] })
        for (const z of [-1, 1]) limb(S, [x, 0.08, z * 0.14], [x, 0.38, z * 0.035], 0.018, 0.016, C.black, 5)
    }
    S.box(0.66, 0.05, 0.05, C.red, { pos: [0, 0.17, 0] })                                    // travesaño bajo
    S.box(0.84, 0.055, 0.06, C.red, { pos: [0, HANG_Y + 0.028, 0] })                         // viga del gong
    for (const s of [-1, 1]) S.box(0.03, 0.02, 0.035, C.gold, { pos: [s * 0.13, HANG_Y - 0.004, 0] })
    S.add(curvedBeamGeo(0.44, 0.06, 0.085, 0.07, 12, 2.6, 0.1), C.black, { pos: [0, 1.09, 0] }) // remate
    for (const s of [-1, 1]) S.box(0.035, 0.07, 0.09, C.gold, { pos: [s * 0.412, 1.19, 0], rot: [0, 0, -s * 0.55] })
    S.box(0.06, 0.04, 0.07, C.black, { pos: [0, 1.07, 0] })
    // joya llameante (hōju) arriba al centro
    S.add(new THREE.IcosahedronGeometry(0.045, 0), C.gold, { pos: [0, 1.2, 0], scale: [1, 1.25, 1], jitter: 0.12 })
    S.add(new THREE.ConeGeometry(0.02, 0.05, 5), C.gold, { pos: [0, 1.27, 0] })
    // mazo apoyado en el poste derecho
    limb(S, [0.4, 0.0, 0.15], [0.345, 0.5, 0.078], 0.012, 0.011, C.handle, 6)
    S.add(new THREE.IcosahedronGeometry(0.05, 1), C.cloth, { pos: [0.338, 0.555, 0.086], scale: [1, 1.1, 1], jitter: 0.08 })
    S.add(new THREE.CylinderGeometry(0.052, 0.052, 0.018, 9), C.band, { pos: [0.34, 0.53, 0.084], rot: [0, 0, -0.13] })
    return S.build()!
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(7733)
    const z = 0.065
    cache = {
        frame: buildFrame(rand), gong: buildGong(rand),
        gongMat: makeGlowMaterial(0.15, 0.32),
        star: starMat('#fff2c0', 0.9),
        glints: [[0.02, GONG_Y + 0.03, z], [-0.15, GONG_Y + 0.12, 0.03], [0.2, GONG_Y - 0.1, 0.03], [-0.05, GONG_Y - 0.17, 0.03], [0.12, GONG_Y + 0.19, 0.03]],
    }
    return cache
}

export default function Gong() {
    const res = getRes()
    const gong = useRef<THREE.Group>(null)
    const disc = useRef<THREE.Mesh>(null)
    const star = useRef<THREE.Sprite>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const t0 = state.clock.elapsedTime
        if (!gong.current || !star.current || !disc.current) return
        // brillo compartido: respira despacio
        ;(disc.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.13 + (0.5 + 0.5 * Math.sin(t0 * 1.3)) * 0.14
        if (phase.current === null) phase.current = worldPhase(gong.current) * 10
        const t = t0 + phase.current
        gong.current.rotation.x = Math.sin(t * 0.9) * 0.03
        gong.current.rotation.z = Math.sin(t * 0.63) * 0.012
        const period = 2.2
        const p = res.glints[Math.floor(t / period) % res.glints.length]
        star.current.position.set(p[0], p[1], p[2])
        star.current.scale.setScalar(0.17 * flash(t, period, 0.5) + 0.001)
    })

    return (
        <group>
            <mesh geometry={res.frame} material={vcMat(0.45)} castShadow receiveShadow />
            <group ref={gong} position={[0, HANG_Y, 0]}>
                <mesh ref={disc} geometry={res.gong} material={res.gongMat} castShadow />
            </group>
            <sprite ref={star} material={res.star} scale={0.001} />
        </group>
    )
}
