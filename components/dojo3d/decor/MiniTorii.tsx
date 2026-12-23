'use client'
// Torii de ofrendas: portal bermellón con soga sagrada (shimenawa) y papeles shide
// que se mecen, dos zorritos de piedra a los pies y barriles de sake atrás.
// 3 draw calls: estructura, soga (animada) y placa dorada (brilla apenas).

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, prismGeo, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { curvedBeamGeo, latheGeo, limb, tubeGeo, vcMat, worldPhase, yxz } from './_kitB'

const C = {
    verm: '#ec4a2a', black: '#1c1416', stone: '#c4bec8', stoneDark: '#8e8896', gold: '#f2c24c',
    straw: '#e2c87e', strawDark: '#a8873e', paper: '#ffffff', bib: '#e2342a',
    barrel: '#f2e8cc', hoop: '#6b4a2a', lid: '#c49a6a', label: '#d8322a',
}
const POST_X = 0.31
const ROPE_Y = 0.8

interface Res { base: THREE.BufferGeometry; rope: THREE.BufferGeometry; gold: THREE.BufferGeometry; goldMat: THREE.Material }
let cache: Res | null = null

// zorrito de piedra sentado sobre un pedestal (yaw: hacia dónde mira)
function fox(B: MeshBuilder, x: number, z: number, yaw: number) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    const P = (lx: number, y: number, lz: number): V3 => [x + lx * cs + lz * sn, y, z - lx * sn + lz * cs]
    const add = (g: THREE.BufferGeometry, col: THREE.ColorRepresentation, p: V3, rx = 0, rz = 0) =>
        B.add(g, col, { matrix: yxz(P(...p), [rx, yaw, rz]) })
    const stone = C.stone
    add(new THREE.BoxGeometry(0.12, 0.07, 0.12), C.stoneDark, [0, 0.035, 0])
    add(new THREE.BoxGeometry(0.13, 0.02, 0.13), tint(C.stoneDark, 0.06), [0, 0.08, 0])
    add(new THREE.CylinderGeometry(0.03, 0.046, 0.1, 6), stone, [0, 0.14, -0.005], -0.15)
    add(new THREE.IcosahedronGeometry(0.036, 0), stone, [0, 0.205, 0.008])
    add(new THREE.ConeGeometry(0.019, 0.05, 4), stone, [0, 0.198, 0.05], Math.PI / 2)
    for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.013, 0.045, 4), stone, [s * 0.019, 0.244, -0.002], 0, -s * 0.2)
    add(new THREE.ConeGeometry(0.024, 0.1, 5), tint(stone, -0.04), [0.02, 0.15, -0.05], -0.5, -0.3)
    add(new THREE.ConeGeometry(0.044, 0.04, 6), C.bib, [0, 0.168, 0.01])
}

// barril de sake (komodaru) envuelto en paja con etiqueta roja
function barrel(B: MeshBuilder, x: number, y: number, z: number) {
    const prof: [number, number][] = [[0, 0.125], [0.05, 0.125], [0.058, 0.118], [0.064, 0.09], [0.066, 0.06], [0.064, 0.03], [0.058, 0.006], [0.05, 0], [0, 0]]
    const cols = [C.lid, C.hoop, C.hoop, C.barrel, C.barrel, C.barrel, C.hoop, C.barrel]
    B.add(latheGeo(prof, 10, (i) => new THREE.Color(cols[i] ?? C.barrel)), null, { pos: [x, y, z], jitter: 0.05 })
    B.box(0.056, 0.056, 0.012, C.label, { pos: [x, y + 0.062, z + 0.064] })
    B.box(0.026, 0.026, 0.006, C.black, { pos: [x, y + 0.064, z + 0.071] })
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(8181)
    const S = new MeshBuilder(rand)
    const G = new MeshBuilder(rand)

    for (const s of [-1, 1]) {
        const x = s * POST_X
        S.add(prismGeo(rand, 0.09, 0.1, 0.06, 6, 0.006), C.stone, { pos: [x, 0.03, 0], jitter: 0.06 })
        S.add(new THREE.CylinderGeometry(0.064, 0.07, 0.13, 10), C.black, { pos: [x, 0.125, 0] }) // kamaki
        limb(S, [x, 0.06, 0], [x - s * 0.018, 1.12, 0], 0.05, 0.043, C.verm, 10)
    }
    S.box(0.88, 0.05, 0.045, C.verm, { pos: [0, 0.84, 0] })                           // nuki
    for (const s of [-1, 1]) S.box(0.03, 0.05, 0.06, C.black, { pos: [s * 0.36, 0.84, 0] }) // cuñas
    S.box(0.045, 0.2, 0.04, C.verm, { pos: [0, 0.96, 0] })                            // gakuzuka
    S.add(curvedBeamGeo(0.47, 0.05, 0.065, 0.035, 12, 2.4), C.verm, { pos: [0, 1.06, 0] })               // shimaki
    S.add(curvedBeamGeo(0.53, 0.065, 0.1, 0.085, 14, 2.4, 0.115), C.black, { pos: [0, 1.11, 0] })        // kasagi
    // placa: marco dorado, fondo negro y trazos dorados
    G.box(0.15, 0.19, 0.016, C.gold, { pos: [0, 0.955, 0.026] })
    S.box(0.118, 0.158, 0.02, C.black, { pos: [0, 0.955, 0.03] })
    G.box(0.014, 0.1, 0.008, C.gold, { pos: [0, 0.955, 0.042] })
    for (const y of [0.99, 0.95, 0.91]) G.box(0.07, 0.012, 0.008, C.gold, { pos: [0, y, 0.042] })

    // zorritos guardianes y barriles de ofrenda
    fox(S, -0.43, 0.17, 0.35)
    fox(S, 0.43, 0.17, -0.35)
    barrel(S, -0.07, 0, -0.25)
    barrel(S, 0.07, 0, -0.25)
    barrel(S, 0, 0.125, -0.25)
    // piedritas del camino
    for (const [x, z, sc] of [[0, 0.22, 0.07], [-0.04, 0.4, 0.06], [0.05, 0.06, 0.06]]) {
        S.add(new THREE.CylinderGeometry(1, 1, 1, 7), tint(C.stone, -0.06), { pos: [x, 0.008, z], scale: [sc, 0.016, sc * 0.8], rot: [0, rand() * 3, 0], jitter: 0.06 })
    }

    // shimenawa: soga trenzada que cuelga del nuki, con borlas y tres shide
    const R = new MeshBuilder(rand)
    const half = POST_X - 0.045
    const sag = (x: number) => -0.02 - 0.065 * (1 - (x / half) ** 2)
    const pts = Array.from({ length: 13 }, (_, i) => {
        const x = -half + (2 * half * i) / 12
        return new THREE.Vector3(x, sag(x), 0)
    })
    const straw = new THREE.Color(C.straw), dark = new THREE.Color(C.strawDark)
    R.add(tubeGeo(pts, (t) => 0.015 + 0.011 * Math.sin(t * Math.PI), 6,
        (t, a) => ((Math.floor(t * 18 + (a / (Math.PI * 2)) * 2) % 2) ? straw : dark)), null, { jitter: 0.04 })
    for (const x of [-0.2, 0.2]) R.add(new THREE.ConeGeometry(0.012, 0.06, 5), C.straw, { pos: [x, sag(x) - 0.04, 0], rot: [Math.PI, 0, 0] })
    for (const x of [-0.13, 0, 0.13]) {
        let y = sag(x) - 0.03
        for (let k = 0; k < 4; k++) {
            R.box(0.034, 0.036, 0.006, C.paper, { pos: [x + (k % 2 ? 0.01 : -0.01), y, 0.004], jitter: 0.03 })
            y -= 0.034
        }
    }

    cache = { base: S.build()!, rope: R.build()!, gold: G.build()!, goldMat: makeGlowMaterial(0.3, 0.4) }
    return cache
}

export default function MiniTorii() {
    const res = getRes()
    const rope = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = rope.current
        if (!g) return
        if (phase.current === null) phase.current = worldPhase(g) * 10
        const t = state.clock.elapsedTime + phase.current
        g.rotation.x = Math.sin(t * 1.5) * 0.1 + Math.sin(t * 3.7) * 0.03
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.6)} castShadow receiveShadow />
            <mesh geometry={res.gold} material={res.goldMat} />
            <group ref={rope} position={[0, ROPE_Y, 0.035]}>
                <mesh geometry={res.rope} material={vcMat(0.85)} castShadow />
            </group>
        </group>
    )
}
