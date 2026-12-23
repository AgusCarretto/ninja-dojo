'use client'
// Estatua kitsune: zorro guardián de piedra blanca sentado sobre un pedestal gris,
// babero rojo, orejas y ojos rojos, cola enorme hacia arriba y una llave dorada en la boca.
// Lo acompaña un kitsune-bi (fuego fatuo azul) que flota. 4 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, makeGlowMaterial, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { MOSS, getStdMat, hash3, lathe, makeHaloMat, rod, worldPhase } from './_kitA'

interface Res {
    stone: THREE.BufferGeometry
    eyes: THREE.BufferGeometry
    wisp: THREE.BufferGeometry
    eyeMat: THREE.MeshStandardMaterial
    wispMat: THREE.MeshStandardMaterial
    halo: THREE.SpriteMaterial
}

const S = 0.305   // altura del asiento (arriba del pedestal)
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(1913)
    const B = new MeshBuilder(rand)
    // pedestal de dos cuerpos con musgo en los bordes de arriba
    const grey = new THREE.Color('#8e898e'), moss = new THREE.Color(MOSS)
    const ped = (shade: number) => (cy: number, nx: number, ny: number, nz: number) => {
        const h = hash3(cy * 11, nx * 5, nz * 7)
        if (ny > 0.7 && h < 0.3) return tint(moss, (h - 0.15) * 0.3)
        return tint(grey, shade + (h - 0.5) * 0.06)
    }
    B.add(new THREE.BoxGeometry(0.5, 0.08, 0.42), null, { pos: [0, 0.04, 0], face: ped(-0.03), jitter: 0.06 })
    B.add(new THREE.BoxGeometry(0.4, 0.18, 0.33), null, { pos: [0, 0.17, 0], face: ped(-0.08), jitter: 0.05 })
    B.add(new THREE.BoxGeometry(0.44, 0.045, 0.37), null, { pos: [0, S - 0.0225, 0], face: ped(0), jitter: 0.06 })
    B.box(0.16, 0.09, 0.01, '#6c676c', { pos: [0, 0.17, 0.168], jitter: 0 })   // placa tallada

    // zorro de piedra blanca: sombras apenas grisáceas abajo
    const white = new THREE.Color('#f1ece2')
    const fur = (_cy: number, _nx: number, ny: number) => tint(white, ny < -0.3 ? -0.12 : ny > 0.5 ? 0.02 : -0.03)
    // cuerpo: lathe inclinado hacia adelante (pecho erguido)
    const body = lathe([[0.001, S], [0.11, S + 0.005], [0.13, S + 0.05], [0.115, S + 0.14], [0.085, S + 0.24], [0.062, S + 0.32], [0.001, S + 0.36]], 10)
    const bp = body.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < bp.count; i++) bp.setZ(i, bp.getZ(i) - 0.02 + (bp.getY(i) - S) * 0.22)
    B.add(body, null, { face: fur, scale: [0.95, 1, 1] })
    for (const s of [-1, 1]) {
        B.add(new THREE.SphereGeometry(0.08, 8, 6), null, { pos: [s * 0.085, S + 0.075, -0.03], scale: [0.75, 0.95, 1.2], face: fur })
        B.add(rod([s * 0.045, 0.56, 0.085], [s * 0.05, S + 0.02, 0.13], 0.027, 0.024, 6), null, { face: fur })
        B.add(new THREE.SphereGeometry(0.032, 7, 5), null, { pos: [s * 0.05, S + 0.018, 0.145], scale: [1, 0.6, 1.3], face: fur })
    }
    // cabeza: cráneo, hocico, mejillas con mechón y orejas con interior rojo
    const HEAD: V3 = [0, 0.755, 0.06]
    B.add(new THREE.IcosahedronGeometry(0.1, 1), null, { pos: HEAD, scale: [1, 0.92, 1.05], face: fur })
    B.add(new THREE.ConeGeometry(0.048, 0.13, 6), null, { pos: [0, 0.725, 0.175], rot: [Math.PI / 2, 0, 0], face: fur })
    B.add(new THREE.IcosahedronGeometry(0.014, 0), '#2a2224', { pos: [0, 0.726, 0.242] })
    const red = '#d8322a'
    for (const s of [-1, 1]) {
        B.add(new THREE.ConeGeometry(0.03, 0.08, 4), null, { pos: [s * 0.095, 0.712, 0.06], rot: [0, 0, -s * 2.1], face: fur })
        B.add(new THREE.ConeGeometry(0.046, 0.15, 4), null, { pos: [s * 0.058, 0.88, 0.04], rot: [-0.1, Math.PI / 4, s * -0.26], face: fur })
        B.add(new THREE.ConeGeometry(0.028, 0.1, 4), red, { pos: [s * 0.056, 0.872, 0.058], rot: [-0.05, Math.PI / 4, s * -0.26] })
    }
    // babero rojo (yodarekake): cuello + triángulo sobre el pecho
    B.add(new THREE.CylinderGeometry(0.07, 0.094, 0.05, 10), red, { pos: [0, 0.65, 0.07], rot: [0.2, 0, 0] })
    B.add(new THREE.ConeGeometry(0.08, 0.12, 3), '#c92a24', { pos: [0, 0.59, 0.135], rot: [Math.PI + 0.2, 0, 0], scale: [1, 1, 0.3] })
    // llave dorada en la boca
    const gold = '#f4c440'
    B.add(rod([-0.07, 0.712, 0.195], [0.062, 0.712, 0.195], 0.009, 0.009, 5), gold)
    B.add(new THREE.TorusGeometry(0.022, 0.008, 4, 8), gold, { pos: [0.086, 0.712, 0.195] })
    for (const x of [-0.066, -0.046]) B.box(0.012, 0.028, 0.01, gold, { pos: [x, 0.698, 0.195] })
    // cola enorme: bultos que engordan y se afinan a lo largo de una curva, con punta
    const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.02, S + 0.05, -0.12), new THREE.Vector3(-0.08, S + 0.15, -0.16),
        new THREE.Vector3(-0.11, S + 0.28, -0.14), new THREE.Vector3(-0.09, S + 0.41, -0.1), new THREE.Vector3(-0.04, S + 0.5, -0.08),
    ])
    const v = new THREE.Vector3()
    for (let i = 0; i <= 8; i++) {
        const u = i / 8
        curve.getPointAt(u, v)
        const r = 0.04 + 0.06 * Math.sin(Math.PI * Math.pow(u, 0.75))
        B.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.12), null, { pos: [v.x, v.y, v.z], scale: r, face: fur, jitter: 0.06 })
    }
    curve.getPointAt(1, v)
    B.add(new THREE.ConeGeometry(0.035, 0.09, 6), null, { pos: [v.x + 0.01, v.y + 0.05, v.z + 0.01], rot: [0.2, 0, -0.35], face: fur })

    // ojos rojos rasgados (brillan apenas)
    const E = new MeshBuilder(rand)
    for (const s of [-1, 1]) {
        E.box(0.042, 0.011, 0.012, '#ff2a1a', { pos: [s * 0.043, 0.78, 0.153], rot: [0, s * 0.42, s * 0.38], jitter: 0 })
    }
    // kitsune-bi
    const W = new MeshBuilder(rand)
    W.add(new THREE.IcosahedronGeometry(0.03, 0), '#a8ecff', { jitter: 0.05 })
    W.add(new THREE.ConeGeometry(0.022, 0.06, 5), '#a8ecff', { pos: [0, 0.035, 0] })

    cache = {
        stone: B.build()!, eyes: E.build()!, wisp: W.build()!,
        eyeMat: makeGlowMaterial(0.9, 0.6), wispMat: makeGlowMaterial(1.6, 0.5),
        halo: makeHaloMat('#5fd0ff', 0.6),
    }
    return cache
}

export default function Kitsune() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const wisp = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = wisp.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // el fuego fatuo da vueltas lentas junto a la cola y late
        g.position.set(-0.2 + Math.sin(t * 0.6) * 0.05, 0.86 + Math.sin(t * 1.4) * 0.04, 0.02 + Math.cos(t * 0.6) * 0.06)
        const f = 0.9 + Math.sin(t * 6.1) * 0.06 + Math.sin(t * 9.7) * 0.04
        g.scale.setScalar(f)
        g.rotation.z = Math.sin(t * 2) * 0.2
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.stone} material={getStdMat(0.9)} castShadow receiveShadow />
            <mesh geometry={res.eyes} material={res.eyeMat} />
            <group ref={wisp}>
                <mesh geometry={res.wisp} material={res.wispMat} />
                <sprite material={res.halo} scale={0.32} />
            </group>
        </group>
    )
}
