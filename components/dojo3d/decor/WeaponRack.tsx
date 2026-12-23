'use client'
// Armero laqueado (katana-kake) con tres katanas y una lanza apoyada.
// 3 draw calls: madera/laca, herrajes dorados (brillan apenas) y un destello que recorre las guardas.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { curvedBeamGeo, flash, limb, starMat, tubeGeo, vcMat, worldPhase } from './_kitB'

const C = {
    black: '#1e1519', red: '#c0281f', gold: '#f2c24c', horn: '#141016',
    steel: '#e8eff6', shaft: '#5c1c16', tassel: '#e8302a',
}

const POST_X = 0.3
const KZ = 0.085 // las katanas descansan delante de los parantes
const KATANAS = [
    { y: 0.86, saya: '#16141c', wrapA: '#f0e6cf', wrapB: '#1d1b26', cord: '#e0303a' },
    { y: 0.62, saya: '#c8261e', wrapA: '#1d1b26', wrapB: '#3c3448', cord: '#f2c24c' },
    { y: 0.38, saya: '#231d2a', wrapA: '#f0e6cf', wrapB: '#7a1c1c', cord: '#8a3cc0' },
]
const HALF = 0.43

interface Res { base: THREE.BufferGeometry; gold: THREE.BufferGeometry; goldMat: THREE.Material; star: THREE.SpriteMaterial; glints: V3[] }
let cache: Res | null = null

// la katana se arquea apenas hacia arriba en el medio
const arch = (x: number) => 0.018 * (1 - (x / HALF) ** 2)

function katana(S: MeshBuilder, G: MeshBuilder, k: typeof KATANAS[number]) {
    const P = (x: number, dy = 0) => new THREE.Vector3(x, k.y + arch(x) + dy, KZ)
    const line = (x0: number, x1: number, n: number) => Array.from({ length: n }, (_, i) => P(x0 + ((x1 - x0) * i) / (n - 1)))
    const wa = new THREE.Color(k.wrapA), wb = new THREE.Color(k.wrapB)
    // empuñadura con trenzado en rombos
    S.add(tubeGeo(line(-0.415, -0.23, 9), (t) => 0.02 + Math.sin(t * Math.PI) * 0.003, 6,
        (t, a) => ((Math.floor(t * 8) + Math.floor((a / (Math.PI * 2)) * 6)) % 2 ? wa : wb)), null, { jitter: 0.04 })
    // vaina con boca de cuerno
    const saya = new THREE.Color(k.saya), hi = tint(k.saya, 0.12), horn = new THREE.Color(C.horn)
    S.add(tubeGeo(line(-0.208, 0.35, 12), () => 0.024, 7,
        (t, a) => (t < 0.05 ? horn : a < 0.9 || a > 5.4 ? hi : saya), { squash: 0.8 }), null, { jitter: 0.03 })
    // cordón (sageo): vuelta en la vaina y lazo colgando
    const cord = new THREE.Color(k.cord)
    S.add(new THREE.CylinderGeometry(0.027, 0.027, 0.02, 7), cord, { pos: [-0.16, k.y + arch(-0.16), KZ], rot: [0, 0, Math.PI / 2] })
    const loop = [P(-0.16, -0.02), P(-0.15, -0.06), P(-0.11, -0.085), P(-0.06, -0.075), P(-0.03, -0.045), P(-0.02, -0.015)]
    S.add(tubeGeo(new THREE.CatmullRomCurve3(loop).getPoints(10), () => 0.0065, 4, () => cord), null)
    // herrajes dorados: pomo, guarda (tsuba), collar y contera
    const rotZ: V3 = [0, 0, Math.PI / 2]
    G.add(new THREE.CylinderGeometry(0.023, 0.021, 0.016, 8), C.gold, { pos: [-0.422, k.y + arch(-0.422), KZ], rot: rotZ })
    G.add(new THREE.CylinderGeometry(0.044, 0.044, 0.012, 10), C.gold, { pos: [-0.222, k.y + arch(-0.222), KZ], rot: rotZ, jitter: 0.12 })
    G.add(new THREE.CylinderGeometry(0.023, 0.023, 0.012, 7), tint(C.gold, -0.08), { pos: [-0.212, k.y + arch(-0.212), KZ], rot: rotZ })
    G.add(new THREE.CylinderGeometry(0.02, 0.026, 0.03, 7), C.gold, { pos: [0.35, k.y + arch(0.35), KZ], rot: rotZ, scale: [1, 1, 0.8] })
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(9102)
    const S = new MeshBuilder(rand)
    const G = new MeshBuilder(rand)
    const black = C.black, red = C.red

    for (const s of [-1, 1]) {
        const x = s * POST_X
        S.box(0.09, 0.07, 0.36, black, { pos: [x, 0.035, 0] })                  // pie
        for (const z of [-0.18, 0.18]) G.box(0.095, 0.075, 0.02, C.gold, { pos: [x, 0.036, z] })
        S.box(0.07, 0.98, 0.07, black, { pos: [x, 0.56, 0] })                    // parante
        S.box(0.034, 0.84, 0.012, red, { pos: [x, 0.55, 0.036] })                 // filete rojo
        // brazos con puntas doradas donde apoyan las katanas
        for (const k of KATANAS) {
            const y = k.y + arch(x) - 0.04
            S.box(0.05, 0.035, 0.13, black, { pos: [x, y, 0.06] })
            G.box(0.046, 0.05, 0.02, C.gold, { pos: [x, y + 0.016, 0.125] })
        }
    }
    S.box(0.53, 0.05, 0.05, red, { pos: [0, 0.2, 0] })                            // travesaño bajo
    S.box(0.56, 0.03, 0.09, red, { pos: [0, 0.075, -0.03] })                     // tabla de base
    S.box(0.62, 0.045, 0.06, red, { pos: [0, 1.02, 0] })                         // travesaño alto
    S.add(curvedBeamGeo(0.43, 0.05, 0.08, 0.06, 12, 2.6, 0.095), black, { pos: [0, 1.045, 0] }) // remate con puntas
    for (const s of [-1, 1]) G.box(0.03, 0.05, 0.09, C.gold, { pos: [s * 0.41, 1.115, 0], rot: [0, 0, -s * 0.5] })
    // emblema dorado al centro
    G.add(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 12), C.gold, { pos: [0, 1.0, 0.035], rot: [Math.PI / 2, 0, 0] })
    S.add(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 10), red, { pos: [0, 1.0, 0.044], rot: [Math.PI / 2, 0, 0] })

    for (const k of KATANAS) katana(S, G, k)

    // lanza (yari) apoyada al costado derecho
    const a: V3 = [0.395, 0.0, 0.165], b: V3 = [0.37, 1.0, 0.115]
    limb(S, a, b, 0.014, 0.012, C.shaft, 6)
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    const at = (d: number): V3 => [b[0] + dir.x * d, b[1] + dir.y * d, b[2] + dir.z * d]
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    const rot = new THREE.Euler().setFromQuaternion(q)
    S.add(new THREE.ConeGeometry(0.04, 0.09, 7), C.tassel, { pos: at(-0.03), rot: [rot.x, rot.y, rot.z], jitter: 0.1 })
    G.add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 7), C.gold, { pos: at(0.025), rot: [rot.x, rot.y, rot.z] })
    G.add(new THREE.OctahedronGeometry(1, 0), C.steel, { pos: at(0.11), rot: [rot.x, rot.y, rot.z], scale: [0.024, 0.085, 0.01] })
    limb(S, [a[0], 0, a[2]], [a[0], 0.015, a[2]], 0.02, 0.02, C.black, 6) // regatón

    cache = {
        base: S.build()!, gold: G.build()!,
        goldMat: makeGlowMaterial(0.22, 0.35),
        star: starMat('#fff4c8', 0.95),
        glints: [
            ...KATANAS.map((k): V3 => [-0.222, k.y + 0.05, KZ + 0.01]),
            at(0.15), [0, 1.03, 0.05],
        ],
    }
    return cache
}

export default function WeaponRack() {
    const res = getRes()
    const star = useRef<THREE.Sprite>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const s = star.current
        if (!s) return
        if (phase.current === null) phase.current = worldPhase(s) * 10
        const t = state.clock.elapsedTime + phase.current
        const period = 2.6
        const f = flash(t, period, 0.45)
        const p = res.glints[Math.floor(t / period) % res.glints.length]
        s.position.set(p[0], p[1], p[2])
        s.scale.setScalar(0.16 * f + 0.001)
        s.material.rotation = state.clock.elapsedTime * 0.8
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.45)} castShadow receiveShadow />
            <mesh geometry={res.gold} material={res.goldMat} castShadow />
            <sprite ref={star} material={res.star} scale={0.001} />
        </group>
    )
}
