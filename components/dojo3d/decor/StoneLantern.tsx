'use client'
// Tōrō de piedra (estilo kasuga): base, columna, caja de fuego con ventanas
// encendidas, techo hexagonal con puntas curvas y joya arriba. Musgo en lo que mira
// hacia arriba. 3 draw calls: piedra, ventanas que titilan y halo.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, TriSoup, makeGlowMaterial, prismGeo, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, lathe, makeHaloMat, mossyStone, taperTube, worldPhase } from './_kitA'

interface Res {
    stone: THREE.BufferGeometry
    fire: THREE.BufferGeometry
    glow: THREE.MeshStandardMaterial
    halo: THREE.SpriteMaterial
}

const HEX = Math.PI / 6     // gira el hexágono para que una cara mire a +Z
const BOX_Y = 0.68          // centro de la caja de fuego
let cache: Res | null = null

// Techo: hexágono cóncavo con las esquinas levantadas
function roofGeo(R: number, yEave: number, yUnder: number, lift: number, apex: number): THREE.BufferGeometry {
    const S = new TriSoup()
    const ring = (r: number, y: number, a: number, up: number): V3 => [Math.sin(a) * r, y + up, Math.cos(a) * r]
    for (let k = 0; k < 6; k++) {
        const a0 = HEX + (k * Math.PI) / 3, a1 = a0 + Math.PI / 3, am = (a0 + a1) / 2
        const rm = R * Math.cos(Math.PI / 6)
        const C0 = ring(R, yEave, a0, lift), C1 = ring(R, yEave, a1, lift), M = ring(rm, yEave, am, 0)
        const I0 = ring(R * 0.45, apex - 0.075, a0, 0.006), I1 = ring(R * 0.45, apex - 0.075, a1, 0.006), Im = ring(rm * 0.45, apex - 0.075, am, 0)
        const top: V3 = [0, apex, 0]
        const out: V3 = [Math.sin(am), 0.8, Math.cos(am)]
        S.tri(top, I0, Im, out); S.tri(top, Im, I1, out)
        S.quad(I0, C0, M, Im, out); S.quad(Im, M, C1, I1, out)
        const d = (p: V3): V3 => [p[0], p[1] - 0.04, p[2]]
        const side: V3 = [Math.sin(am), 0, Math.cos(am)]
        S.quad(C0, M, d(M), d(C0), side); S.quad(M, C1, d(C1), d(M), side)
        const U0 = ring(0.15, yUnder, a0, 0), U1 = ring(0.15, yUnder, a1, 0), Um = ring(0.13, yUnder, am, 0)
        const down: V3 = [0, -1, 0]
        S.quad(d(C0), d(M), Um, U0, down); S.quad(d(M), d(C1), U1, Um, down)
        S.tri(U0, Um, [0, yUnder, 0], down); S.tri(Um, U1, [0, yUnder, 0], down)
    }
    return S.geometry()
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(9127)
    // piedra con musgo sobre las caras que miran hacia arriba
    const mossy = (thr: number) => mossyStone('#a39d9e', thr)
    const B = new MeshBuilder(rand)
    const hexRot: V3 = [0, HEX, 0]
    // base (kiso) en dos escalones
    B.add(prismGeo(rand, 0.25, 0.29, 0.09, 6, 0.01), null, { pos: [0, 0.045, 0], rot: hexRot, face: mossy(0.5), jitter: 0.07 })
    B.add(prismGeo(rand, 0.12, 0.2, 0.06, 6, 0.006), null, { pos: [0, 0.12, 0], rot: hexRot, face: mossy(0.5) })
    // columna (sao) con anillo
    B.add(prismGeo(rand, 0.072, 0.085, 0.38, 8, 0.005, 0.004), null, { pos: [0, 0.34, 0], face: mossy(0.7) })
    B.add(new THREE.CylinderGeometry(0.098, 0.098, 0.035, 8), null, { pos: [0, 0.34, 0], face: mossy(0.5) })
    // plataforma (chūdai)
    B.add(prismGeo(rand, 0.2, 0.1, 0.08, 6, 0.006), null, { pos: [0, 0.53, 0], rot: hexRot, face: mossy(0.45) })
    // caja de fuego (hibukuro): postes, aros y paneles laterales; frente y fondo abiertos
    const rb = 0.15, ap = rb * Math.cos(Math.PI / 6)
    for (let k = 0; k < 6; k++) {
        const a = HEX + (k * Math.PI) / 3
        B.add(new THREE.BoxGeometry(0.04, 0.2, 0.04), null, { pos: [Math.sin(a) * rb, BOX_Y, Math.cos(a) * rb], rot: [0, a, 0], face: mossy(2) })
        const af = (k * Math.PI) / 3
        if (k !== 0 && k !== 3) B.add(new THREE.BoxGeometry(rb, 0.17, 0.022), null, { pos: [Math.sin(af) * (ap - 0.012), BOX_Y, Math.cos(af) * (ap - 0.012)], rot: [0, af, 0], face: mossy(2) })
    }
    B.add(prismGeo(rand, 0.175, 0.165, 0.028, 6, 0.004), null, { pos: [0, BOX_Y - 0.1, 0], rot: hexRot, face: mossy(0.5) })
    B.add(prismGeo(rand, 0.17, 0.175, 0.028, 6, 0.004), null, { pos: [0, BOX_Y + 0.11, 0], rot: hexRot, face: mossy(0.5) })
    // techo (kasa) y puntas curvas (warabite)
    const R = 0.3, yEave = 0.84
    B.add(roofGeo(R, yEave, 0.805, 0.035, 0.99), null, { face: mossy(0.98), jitter: 0.06 })
    for (let k = 0; k < 6; k++) {
        const a = HEX + (k * Math.PI) / 3, s = Math.sin(a), c = Math.cos(a)
        const pts: V3[] = [[s * R * 0.9, yEave + 0.03, c * R * 0.9], [s * R * 1.02, yEave + 0.045, c * R * 1.02], [s * R * 1.08, yEave + 0.085, c * R * 1.08]]
        B.add(taperTube(pts, 0.024, 0.012, 5, 4), null, { face: mossy(2) })
    }
    // joya (hōju) sobre su flor (ukebana)
    B.add(prismGeo(rand, 0.065, 0.04, 0.035, 8, 0.003), null, { pos: [0, 0.995, 0], face: mossy(0.6) })
    B.add(lathe([[0.001, 1.01], [0.05, 1.03], [0.058, 1.055], [0.042, 1.085], [0.016, 1.115], [0.001, 1.135]], 8), null, { face: mossy(0.8) })

    // ventanas encendidas: núcleo hexagonal + ojos de buey en los paneles
    const F = new MeshBuilder(rand)
    F.add(new THREE.CylinderGeometry(0.115, 0.115, 0.17, 6), '#ffc060', { pos: [0, BOX_Y, 0], rot: hexRot, jitter: 0.04 })
    for (const k of [1, 2, 4, 5]) {
        const af = (k * Math.PI) / 3
        const sun = k === 1 || k === 5
        const g = sun ? new THREE.CircleGeometry(0.034, 10) : new THREE.CircleGeometry(0.036, 8, 0, Math.PI)
        F.add(g, '#ffb24a', { pos: [Math.sin(af) * (ap + 0.0015), BOX_Y + (sun ? 0.01 : -0.012), Math.cos(af) * (ap + 0.0015)], rot: [0, af, 0], jitter: 0 })
    }
    const glow = makeGlowMaterial(1.1, 0.8)
    cache = { stone: B.build()!, fire: F.build()!, glow, halo: makeHaloMat('#ffa040', 0.5) }
    return cache
}

export default function StoneLantern() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const halo = useRef<THREE.Sprite>(null)
    const fire = useRef<THREE.Mesh>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        if (!root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // llama que titila
        const f = 0.86 + Math.sin(t * 7) * 0.07 + Math.sin(t * 13.3) * 0.05 + Math.sin(t * 2.1) * 0.03
        if (fire.current) (fire.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1 * f
        if (halo.current) halo.current.scale.setScalar(0.85 * f)
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.stone} material={getStdMat(0.95)} castShadow receiveShadow />
            <mesh ref={fire} geometry={res.fire} material={res.glow} />
            <sprite ref={halo} material={res.halo} position={[0, BOX_Y, 0]} scale={0.85} />
        </group>
    )
}
