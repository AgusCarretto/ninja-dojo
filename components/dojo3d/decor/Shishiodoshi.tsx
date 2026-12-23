'use client'
// Shishi-odoshi: el caño llena el bambú, se vence de golpe, vuelca en el estanque
// y vuelve a golpear la piedra (toc). 3-4 draw calls: base, agua, bambú y onda.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, mix, rockGeo, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { leaf, limb, vcMat, worldPhase } from './_kitB'

const C = {
    bamboo: '#8fc94e', node: '#5e9230', cut: '#f0e6a8', hole: '#2c3a1a',
    dry: '#d2b25e', dryNode: '#9a7a34', lash: '#4a2e1c',
    stone: '#a09aa8', stoneDark: '#6e6878', moss: '#5f9e3a', mossDark: '#3f7a2c',
    bed: '#1e3a48', water: '#2fa8dc', fern: '#4fa83e', fern2: '#3d8a32',
}

const PIVOT: V3 = [0.1, 0.3, -0.02]
const POOL = { x: -0.17, z: 0.06 }
const LONG = 0.36  // del eje a la boca
const SHORT = 0.17 // del eje al extremo que golpea
const A_REST = 0.42, A_FULL = 0.3, A_TIP = -0.5

interface Res { base: THREE.BufferGeometry; water: THREE.BufferGeometry; tube: THREE.BufferGeometry; ripple: THREE.BufferGeometry; waterMat: THREE.Material; rippleMat: THREE.Material }
let cache: Res | null = null

// piedra con musgo arriba
function mossyRock(B: MeshBuilder, rand: () => number, pos: V3, scale: V3, mossy = 0.55) {
    const stone = tint(C.stone, (rand() - 0.5) * 0.08)
    const moss = new THREE.Color(rand() < 0.5 ? C.moss : C.mossDark)
    B.add(rockGeo(rand, 0, 0.18), null, {
        pos, scale, rot: [rand() * 0.4, rand() * 6, 0], jitter: 0.07,
        face: (_cy, _nx, ny) => (ny > mossy ? moss : ny < -0.3 ? new THREE.Color(C.stoneDark) : stone),
    })
}

// bambú horizontal (eje X) para el caño que pivota: boca cortada en diagonal hacia -X
function tubeGeometry(): THREE.BufferGeometry {
    const B = new MeshBuilder(makeRandom(77))
    const r = 0.045, len = LONG + SHORT
    const g = new THREE.CylinderGeometry(r, r, len, 8, 1)
    g.rotateZ(Math.PI / 2) // +Y -> -X: la tapa de arriba queda en la boca
    g.translate((SHORT - LONG) / 2, 0, 0)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
        if (p.getX(i) < -LONG + 0.01) p.setX(i, -LONG + p.getY(i) * 1.1) // corte en bisel: el labio de abajo sale más
    }
    B.add(g, null, {
        jitter: 0.06,
        face: (_cy, nx) => (nx < -0.5 ? new THREE.Color(C.hole) : nx > 0.7 ? new THREE.Color(C.cut) : new THREE.Color(C.bamboo)),
    })
    for (const x of [-0.13, 0.09]) B.add(new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.018, 8), C.node, { pos: [x, 0, 0], rot: [0, 0, Math.PI / 2] })
    // brillo verde claro sobre el lomo
    B.box(len * 0.8, 0.006, 0.014, tint(C.bamboo, 0.12), { pos: [(SHORT - LONG) / 2, r + 0.001, 0] })
    return B.build()!
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(4501)
    const S = new MeshBuilder(rand)
    const W = new MeshBuilder(rand)

    // parche de musgo y tierra que une todo
    S.add(new THREE.CylinderGeometry(0.41, 0.42, 0.02, 12), null, {
        pos: [0, 0.01, 0], jitter: 0.1,
        face: () => (rand() < 0.5 ? new THREE.Color(C.mossDark) : tint(C.mossDark, -0.04, 0, 0.03)),
    })
    // estanque: lecho oscuro y anillo de piedras
    S.add(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10), C.bed, { pos: [POOL.x, 0.03, POOL.z] })
    for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + rand() * 0.2
        const rr = 0.18 + rand() * 0.012
        const s = 0.05 + rand() * 0.02
        mossyRock(S, rand, [POOL.x + Math.sin(a) * rr, 0.03, POOL.z + Math.cos(a) * rr], [s * 1.15, s * 0.85, s], 0.6)
    }
    W.add(new THREE.CylinderGeometry(0.168, 0.168, 0.012, 12), C.water, { pos: [POOL.x, 0.07, POOL.z], jitter: 0.12 })

    // piedra que recibe el golpe
    mossyRock(S, rand, [0.27, 0.085, -0.02], [0.1, 0.1, 0.09], 0.75)
    mossyRock(S, rand, [0.3, 0.04, 0.2], [0.07, 0.06, 0.065])
    mossyRock(S, rand, [0.17, 0.03, 0.27], [0.045, 0.035, 0.04])

    // armazón: dos postes de bambú seco, eje y ataduras
    for (const dz of [-0.075, 0.075]) {
        limb(S, [PIVOT[0], 0, PIVOT[2] + dz], [PIVOT[0], 0.37, PIVOT[2] + dz], 0.022, 0.02, C.dry, 6)
        S.add(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 6), C.dryNode, { pos: [PIVOT[0], 0.16, PIVOT[2] + dz] })
        S.add(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 6), C.lash, { pos: [PIVOT[0], 0.3, PIVOT[2] + dz] })
        S.add(new THREE.CylinderGeometry(0.023, 0.023, 0.01, 6), C.cut, { pos: [PIVOT[0], 0.375, PIVOT[2] + dz] })
    }
    limb(S, [PIVOT[0], PIVOT[1], PIVOT[2] - 0.1], [PIVOT[0], PIVOT[1], PIVOT[2] + 0.1], 0.011, 0.011, C.lash, 5)

    // caño (kakehi): poste atrás y caño fino hacia la boca del bambú
    limb(S, [-0.25, 0, -0.27], [-0.25, 0.72, -0.27], 0.032, 0.028, C.dry, 7)
    for (const y of [0.22, 0.46]) S.add(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 7), C.dryNode, { pos: [-0.25, y, -0.27] })
    S.add(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 7), C.cut, { pos: [-0.25, 0.725, -0.27] })
    limb(S, [-0.25, 0.6, -0.24], [-0.225, 0.545, -0.075], 0.017, 0.016, C.bamboo, 6)
    S.add(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), C.lash, { pos: [-0.25, 0.6, -0.27] })
    // chorrito de agua
    limb(W, [-0.224, 0.535, -0.07], [-0.228, 0.455, -0.035], 0.008, 0.006, mix(C.water, '#ffffff', 0.35), 5)

    // helecho atrás a la derecha y matas de musgo
    for (let i = 0; i < 7; i++) {
        const yaw = -2.4 + (i / 6) * 2.6 + (rand() - 0.5) * 0.3
        const len = 0.13 + rand() * 0.05
        const tip = leaf(S, [0.27, 0.02, -0.25], yaw, 0.95, len, 0.05, i % 2 ? C.fern : C.fern2)
        leaf(S, tip, yaw, 0.1, len * 0.8, 0.045, tint(C.fern, 0.05))
    }
    for (const [x, z, s] of [[-0.3, -0.12, 0.06], [0.05, 0.22, 0.05], [-0.02, -0.25, 0.05], [0.33, 0.05, 0.045]]) {
        S.add(new THREE.IcosahedronGeometry(1, 0), rand() < 0.5 ? C.moss : C.mossDark, { pos: [x, 0.02, z], scale: [s, s * 0.45, s], jitter: 0.1 })
    }

    const ripple = new THREE.RingGeometry(0.8, 1, 20)
    ripple.rotateX(-Math.PI / 2)
    cache = {
        base: S.build()!, water: W.build()!, tube: tubeGeometry(), ripple,
        waterMat: makeGlowMaterial(0.3, 0.7),
        rippleMat: new THREE.MeshBasicMaterial({ color: '#d8f8ff', transparent: true, opacity: 0.55, depthWrite: false }),
    }
    return cache
}

const CYCLE = 5.2
// elevación de la boca según el momento del ciclo
function tubeAngle(u: number): number {
    if (u < 3.4) { const k = u / 3.4; return A_REST - (A_REST - A_FULL) * k * k }           // se llena
    if (u < 3.68) { const k = (u - 3.4) / 0.28; return A_FULL + (A_TIP - A_FULL) * k * k }  // se vence
    if (u < 4.1) return A_TIP + Math.sin((u - 3.68) * 18) * 0.025 * (1 - (u - 3.68) / 0.42) // vuelca
    if (u < 4.36) { const k = (u - 4.1) / 0.26; return A_TIP + (A_REST - A_TIP) * k * k }   // vuelve
    const k = u - 4.36
    return A_REST - Math.abs(Math.sin(k * 16)) * 0.06 * Math.exp(-k * 7)                      // toc y rebote
}

export default function Shishiodoshi() {
    const res = getRes()
    const tube = useRef<THREE.Group>(null)
    const ripple = useRef<THREE.Mesh>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = tube.current
        if (!g) return
        if (phase.current === null) phase.current = worldPhase(g) * CYCLE
        const u = (state.clock.elapsedTime + phase.current) % CYCLE
        g.rotation.z = -tubeAngle(u)
        const r = ripple.current
        if (r) {
            const k = (u - 3.62) / 1.1
            r.visible = k > 0 && k < 1
            r.scale.setScalar(0.03 + k * 0.08)
        }
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.85)} castShadow receiveShadow />
            <mesh geometry={res.water} material={res.waterMat} />
            <group ref={tube} position={PIVOT}>
                <mesh geometry={res.tube} material={vcMat(0.6)} castShadow />
            </group>
            <mesh ref={ripple} geometry={res.ripple} material={res.rippleMat} position={[-0.2, 0.078, -0.01]} visible={false} />
        </group>
    )
}
