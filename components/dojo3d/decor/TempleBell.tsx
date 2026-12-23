'use client'
// Campana de templo (bonshō) colgada en un marco de madera con techito de tejas.
// El tronco (shumoku) se mece, toma impulso y la golpea: la campana tiembla y sale una onda.
// 4 draw calls: marco y techo, campana, tronco y onda.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, TriSoup, mix, prismGeo, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getRingTexture, latheGeo, limb, vcMat, worldPhase } from './_kitB'

const C = {
    wood: '#6a3e26', woodDark: '#4a2a1a', plaster: '#f0e4c8', stone: '#9a94a2',
    tile: '#3e4a5e', tile2: '#4a5872', ridge: '#2a3242', edge: '#d8c8a8', gold: '#f2c24c',
    patina: '#4f9a7c', bronze: '#b07a3c', bronzeHi: '#d8a650', inside: '#1a2420',
    log: '#d0a674', logEnd: '#f0d6a8', rope: '#efe2c4',
}
const POST_X = 0.42
const BEAM_Y = 1.135   // cara de abajo de la viga de donde cuelga todo
const BELL_X = -0.08
const STRIKER_X = 0.25

interface Res { frame: THREE.BufferGeometry; bell: THREE.BufferGeometry; log: THREE.BufferGeometry; wave: THREE.SpriteMaterial }
let cache: Res | null = null

// techo a dos aguas cóncavo, con tejas en franjas y puntas levantadas
function gableRoof(hx: number, hz: number, rise: number, thick: number, lift: number): THREE.BufferGeometry {
    const s = new TriSoup()
    const nu = 10, nv = 4
    const tA = new THREE.Color(C.tile), tB = new THREE.Color(C.tile2), under = new THREE.Color(C.woodDark), edge = new THREE.Color(C.edge)
    for (const side of [-1, 1]) {
        const pt = (u: number, v: number, dy: number): V3 => [
            u * hx, rise * Math.pow(v, 1.5) + lift * Math.pow(1 - v, 2) * Math.pow(Math.abs(u), 4) + dy, side * hz * (1 - v),
        ]
        for (let iu = 0; iu < nu; iu++) {
            const u0 = -1 + (2 * iu) / nu, u1 = -1 + (2 * (iu + 1)) / nu
            for (let iv = 0; iv < nv; iv++) {
                const v0 = iv / nv, v1 = (iv + 1) / nv
                const col = (iu % 2 ? tA : tB).clone().multiplyScalar(iv % 2 ? 1 : 0.9)
                s.quad(pt(u0, v0, 0), pt(u1, v0, 0), pt(u1, v1, 0), pt(u0, v1, 0), [0, 1, side * 0.6], col)
                s.quad(pt(u0, v0, -thick), pt(u1, v0, -thick), pt(u1, v1, -thick), pt(u0, v1, -thick), [0, -1, -side * 0.6], under)
            }
            s.quad(pt(u0, 0, 0), pt(u1, 0, 0), pt(u1, 0, -thick), pt(u0, 0, -thick), [0, 0, side], edge)
        }
        for (const e of [-1, 1]) {
            for (let iv = 0; iv < nv; iv++) {
                const v0 = iv / nv, v1 = (iv + 1) / nv
                s.quad(pt(e, v0, 0), pt(e, v1, 0), pt(e, v1, -thick), pt(e, v0, -thick), [e, 0, 0], edge)
            }
            // frontón de yeso bajo el alero
            const gx = e * (hx - 0.05)
            const yb = -thick - 0.02
            s.tri([gx, yb, side * hz * 0.75], [gx, rise - thick, 0], [gx, yb, 0], [e, 0, 0], new THREE.Color(C.plaster))
        }
    }
    return s.geometry()
}

function buildFrame(rand: () => number): THREE.BufferGeometry {
    const S = new MeshBuilder(rand)
    const wood = C.wood, dark = C.woodDark
    for (const s of [-1, 1]) {
        const x = s * POST_X
        S.add(prismGeo(rand, 0.075, 0.09, 0.06, 6, 0.008), C.stone, { pos: [x, 0.03, 0], jitter: 0.07 })
        S.box(0.08, 0.055, 0.44, dark, { pos: [x, 0.085, 0] })                    // durmiente
        S.box(0.075, 1.2, 0.075, wood, { pos: [x, 0.7, 0] })                      // poste
        for (const z of [-1, 1]) limb(S, [x, 0.1, z * 0.19], [x, 0.48, z * 0.03], 0.02, 0.018, wood, 5)
        S.box(0.085, 0.03, 0.085, C.gold, { pos: [x, 0.13, 0] })                   // anillo dorado
    }
    S.box(0.96, 0.07, 0.085, dark, { pos: [0, BEAM_Y + 0.035, 0] })               // viga de la campana
    S.box(0.92, 0.05, 0.065, wood, { pos: [0, BEAM_Y + 0.11, 0] })                // viga alta
    S.box(0.8, 0.045, 0.05, wood, { pos: [0, 0.3, 0] })                           // travesaño bajo
    for (const x of [-0.3, 0, 0.3]) S.box(0.04, 0.2, 0.04, dark, { pos: [x, BEAM_Y + 0.23, 0] }) // puntales del techo
    // techo con cumbrera y remates dorados
    S.add(gableRoof(0.5, 0.2, 0.2, 0.035, 0.06), null, { pos: [0, BEAM_Y + 0.17, 0], jitter: 0.04 })
    const ridgeY = BEAM_Y + 0.17 + 0.2
    S.box(1.02, 0.05, 0.06, C.ridge, { pos: [0, ridgeY + 0.01, 0] })
    for (const s of [-1, 1]) {
        S.box(0.05, 0.07, 0.07, C.ridge, { pos: [s * 0.5, ridgeY + 0.025, 0] })
        S.add(new THREE.ConeGeometry(0.03, 0.08, 4), C.gold, { pos: [s * 0.51, ridgeY + 0.09, 0], rot: [0, 0, -s * 0.4] })
    }
    S.add(new THREE.OctahedronGeometry(0.035, 0), C.gold, { pos: [0, ridgeY + 0.06, 0] })
    // cuerdas del tronco: la soga cuelga del tronco, acá van los ganchos
    for (const dx of [-0.08, 0.08]) S.box(0.025, 0.02, 0.03, C.gold, { pos: [STRIKER_X + dx, BEAM_Y - 0.008, 0] })
    return S.build()!
}

// campana con origen en el gancho (arriba)
function buildBell(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    const top = -0.075
    const prof: [number, number][] = [
        [0, 0.02], [0.06, 0.018], [0.11, 0.005], [0.14, -0.02], [0.148, -0.06], [0.15, -0.3],
        [0.156, -0.42], [0.17, -0.48], [0.172, -0.5], [0.15, -0.5], [0, -0.48],
    ].map(([r, y]) => [r, y + top] as [number, number])
    const patina = new THREE.Color(C.patina), bronze = new THREE.Color(C.bronze), hi = new THREE.Color(C.bronzeHi), inside = new THREE.Color(C.inside)
    B.add(latheGeo(prof, 14, (i, a) => {
        if (i >= 9) return inside
        if (i >= 6) return i === 8 ? bronze : hi
        return mix(patina, bronze, 0.15 + 0.25 * (0.5 + 0.5 * Math.sin(a * 3 + i)))
    }), null, { jitter: 0.06 })
    // bandas, nervios verticales, botones (nyū) y asientos de golpe
    for (const y of [-0.07, -0.25, -0.41]) B.add(new THREE.CylinderGeometry(0.157, 0.157, 0.016, 14), hi, { pos: [0, y + top, 0] })
    for (let q = 0; q < 4; q++) {
        const a = (q / 4) * Math.PI * 2 + Math.PI / 4
        B.box(0.018, 0.34, 0.012, bronze, { pos: [Math.sin(a) * 0.152, -0.24 + top, Math.cos(a) * 0.152], rot: [0, a, 0] })
        for (let c = 1; c <= 3; c++) {
            const aa = a + (c / 4) * (Math.PI / 2)
            for (const y of [-0.105, -0.15, -0.195]) {
                B.add(new THREE.IcosahedronGeometry(0.015, 0), hi, { pos: [Math.sin(aa) * 0.155, y + top, Math.cos(aa) * 0.155], jitter: 0.1 })
            }
        }
    }
    for (const a of [0, Math.PI / 2]) {
        B.add(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 10), hi, { pos: [Math.sin(a) * 0.152, -0.34 + top, Math.cos(a) * 0.152], rot: [Math.PI / 2, a, 0] })
    }
    // asa de dragón (ryūzu)
    B.add(new THREE.TorusGeometry(0.032, 0.013, 5, 10), hi, { pos: [0, top + 0.055, 0] })
    B.add(new THREE.CylinderGeometry(0.05, 0.07, 0.025, 10), bronze, { pos: [0, top + 0.025, 0] })
    return B.build()!
}

// tronco (shumoku) con dos sogas; origen en el punto medio de la viga
function buildLog(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    const y = -0.4
    B.add(new THREE.CylinderGeometry(0.042, 0.042, 0.26, 8), null, {
        pos: [0, y, 0], rot: [0, 0, Math.PI / 2], jitter: 0.06,
        face: (_cy, nx) => new THREE.Color(Math.abs(nx) > 0.8 ? C.logEnd : C.log),
    })
    for (const dx of [-0.08, 0.08]) {
        limb(B, [dx, 0, 0], [dx, y + 0.04, 0], 0.007, 0.007, C.rope, 4)
        B.add(new THREE.CylinderGeometry(0.047, 0.047, 0.02, 8), C.rope, { pos: [dx, y, 0], rot: [0, 0, Math.PI / 2] })
    }
    B.add(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 8), tint(C.log, -0.15), { pos: [-0.125, y, 0], rot: [0, 0, Math.PI / 2] })
    return B.build()!
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(6060)
    cache = {
        frame: buildFrame(rand), bell: buildBell(rand), log: buildLog(rand),
        wave: new THREE.SpriteMaterial({ map: getRingTexture(), color: '#ffe6a8', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
    }
    return cache
}

const CYCLE = 8
const HIT = 6.55
const CONTACT = -0.125 // ángulo en que el tronco toca la campana
function logAngle(u: number): number {
    if (u < 5) return Math.sin(u * 1.3) * 0.02
    if (u < 6.2) { const k = (u - 5) / 1.2; return Math.sin(5 * 1.3) * 0.02 * (1 - k) + 0.2 * (k * k * (3 - 2 * k)) } // toma impulso
    if (u < HIT) { const k = (u - 6.2) / (HIT - 6.2); return 0.2 + (CONTACT - 0.2) * k * k }                         // suelta
    const d = u - HIT
    return CONTACT * Math.exp(-d * 2.5) * Math.cos(d * 4.5)
}

export default function TempleBell() {
    const res = getRes()
    const bell = useRef<THREE.Group>(null)
    const log = useRef<THREE.Group>(null)
    const wave = useRef<THREE.Sprite>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        if (!bell.current || !log.current || !wave.current) return
        if (phase.current === null) phase.current = worldPhase(bell.current) * CYCLE
        const u = (state.clock.elapsedTime + phase.current) % CYCLE
        log.current.rotation.z = logAngle(u)
        const d = u - HIT
        const shake = d > 0 ? Math.sin(d * 9) * Math.exp(-d * 1.6) : 0
        bell.current.rotation.z = -0.035 * shake
        bell.current.rotation.x = 0.01 * shake
        const k = d / 1.1
        wave.current.visible = k > 0 && k < 1
        wave.current.scale.setScalar(0.4 + k * 0.75)
    })

    return (
        <group>
            <mesh geometry={res.frame} material={vcMat(0.8)} castShadow receiveShadow />
            <group ref={bell} position={[BELL_X, BEAM_Y, 0]}>
                <mesh geometry={res.bell} material={vcMat(0.4)} castShadow />
            </group>
            <group ref={log} position={[STRIKER_X, BEAM_Y, 0]}>
                <mesh geometry={res.log} material={vcMat(0.8)} castShadow />
            </group>
            <sprite ref={wave} material={res.wave} position={[BELL_X, 0.8, 0.02]} visible={false} />
        </group>
    )
}
