'use client'
// Cofre del tesoro entreabierto que rebalsa de koban de oro, gemas y perlas.
// El oro brilla (emisivo), un halo cálido respira y unos destellos titilan.
// 4 draw calls: madera y hierro, oro y gemas, destellos (points) y halo.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, makeGlowMaterial, makeMatrix, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStarTexture, haloMat, vcMat, worldPhase } from './_kitB'

const C = {
    wood: '#9a5028', woodDark: '#3a1c10', inside: '#5a2e18', iron: '#3a3444',
    gold: '#f6c445', goldHi: '#ffe27a', goldEdge: '#c98e24',
    ruby: '#ff2a4a', emerald: '#22e07a', sapphire: '#3a8aff', amethyst: '#b65aff', pearl: '#fff4ec',
}
const W = 0.46, D = 0.3, TOP = 0.27
const LID_OPEN = 0.95
const SPARKS: V3[] = [[-0.12, 0.4, 0.05], [0.09, 0.44, -0.02], [0.16, 0.36, 0.08], [-0.03, 0.47, 0.06], [-0.17, 0.35, -0.05], [0.03, 0.38, 0.13]]

interface Res {
    base: THREE.BufferGeometry; gold: THREE.BufferGeometry; goldMat: THREE.Material
    sparkGeo: THREE.BufferGeometry; sparkMat: THREE.PointsMaterial; halo: THREE.SpriteMaterial
}
let cache: Res | null = null
let sparkTime = -1

function koban(G: MeshBuilder, pos: V3, rot: V3, s = 1) {
    const hi = new THREE.Color(C.goldHi), edge = new THREE.Color(C.goldEdge)
    G.add(new THREE.CylinderGeometry(1, 1, 1, 10), null, {
        pos, rot, scale: [0.032 * s, 0.008 * s, 0.046 * s], jitter: 0.06,
        face: (_cy, _nx, ny) => (Math.abs(ny) > 0.6 ? hi : edge),
    })
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(1212)
    const S = new MeshBuilder(rand)
    const G = new MeshBuilder(rand)

    // cuerpo: tablas horizontales con juntas oscuras, zunchos de hierro y esquinas doradas
    S.box(W - 0.008, TOP - 0.035, D - 0.008, C.woodDark, { pos: [0, 0.03 + (TOP - 0.03) / 2, 0] })
    for (let i = 0; i < 4; i++) S.box(W, 0.054, D, tint(C.wood, (rand() - 0.5) * 0.06), { pos: [0, 0.06 + i * 0.06, 0], jitter: 0.04 })
    for (const y of [0.042, TOP - 0.012]) S.box(W + 0.012, 0.026, D + 0.012, C.iron, { pos: [0, y, 0] })
    for (const x of [-0.14, 0.14]) {
        S.box(0.036, TOP - 0.03, D + 0.014, C.iron, { pos: [x, 0.03 + (TOP - 0.03) / 2, 0] })
        for (const y of [0.09, 0.15, 0.21]) G.box(0.014, 0.014, 0.01, C.gold, { pos: [x, y, D / 2 + 0.01] })
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
        G.box(0.03, TOP - 0.025, 0.03, C.gold, { pos: [x * W / 2, 0.03 + (TOP - 0.03) / 2, z * D / 2] })
        G.box(0.05, 0.03, 0.05, C.goldEdge, { pos: [x * (W / 2 - 0.02), 0.015, z * (D / 2 - 0.02)] })
    }
    // cerradura
    G.box(0.08, 0.09, 0.014, C.gold, { pos: [0, 0.205, D / 2 + 0.01] })
    S.box(0.016, 0.034, 0.008, '#120a08', { pos: [0, 0.2, D / 2 + 0.018] })

    // tapa abierta: medio cilindro con bisagra atrás
    const lid = makeMatrix([0, TOP, -D / 2], [-LID_OPEN, 0, 0])
    const onLid = (pos: V3, rot: V3 = [0, 0, 0]) => lid.clone().multiply(makeMatrix(pos, rot))
    const half = (r: number, len: number) => {
        const g = new THREE.CylinderGeometry(r, r, len, 10, 1, false, Math.PI, Math.PI)
        g.rotateZ(-Math.PI / 2)
        return g
    }
    S.add(half(D / 2, W), C.wood, { matrix: onLid([0, 0, D / 2]), jitter: 0.05 })
    S.box(W, 0.014, D, C.inside, { matrix: onLid([0, 0.007, D / 2]) })
    for (const x of [-0.14, 0.14]) S.add(half(D / 2 + 0.007, 0.036), C.iron, { matrix: onLid([x, 0, D / 2]) })
    G.box(W + 0.01, 0.022, 0.016, C.gold, { matrix: onLid([0, 0.011, D]) })
    G.box(0.05, 0.065, 0.012, C.gold, { matrix: onLid([0, -0.025, D + 0.008]) })

    // montaña de oro (lomas irregulares) con koban encima
    const heap = jitterGeo(new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), rand, 0.09, 0.12)
    G.add(heap, null, {
        pos: [0, TOP - 0.02, 0.005], scale: [0.215, 0.1, 0.14], jitter: 0.12,
        face: () => (rand() < 0.35 ? new THREE.Color(C.goldHi) : new THREE.Color(C.gold)),
    })
    for (let i = 0; i < 16; i++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.85
        const x = Math.sin(a) * d * 0.2, z = Math.cos(a) * d * 0.125
        const h = 0.1 * Math.sqrt(Math.max(0, 1 - (x / 0.215) ** 2 - (z / 0.14) ** 2))
        koban(G, [x, TOP - 0.015 + h, z + 0.005], [(rand() - 0.5) * 1.1, rand() * 3, (rand() - 0.5) * 1.1])
    }
    // monedas que se caen por delante y al piso
    koban(G, [-0.06, TOP - 0.005, D / 2 + 0.012], [1.25, 0.2, 0.1])
    koban(G, [0.1, TOP - 0.03, D / 2 + 0.01], [1.4, -0.3, 0.3])
    for (const [x, z, r] of [[-0.09, 0.22, 0.4], [0.03, 0.25, 1.9], [-0.17, 0.19, 2.6], [0.12, 0.2, 0.9]]) koban(G, [x, 0.007, z], [0.08, r, 0.05])
    for (let i = 0; i < 4; i++) {
        G.add(new THREE.CylinderGeometry(0.03, 0.03, 0.011, 10), null, {
            pos: [0.19 + (rand() - 0.5) * 0.008, 0.006 + i * 0.012, 0.2 + (rand() - 0.5) * 0.008], jitter: 0.06,
            face: (_cy, _nx, ny) => new THREE.Color(Math.abs(ny) > 0.6 ? C.goldHi : C.goldEdge),
        })
    }
    // gemas
    G.add(new THREE.OctahedronGeometry(0.038, 0), C.ruby, { pos: [0.04, TOP + 0.1, 0.02], scale: [1, 1.25, 1], rot: [0.2, 0.4, 0.1], jitter: 0.15 })
    G.add(new THREE.CylinderGeometry(0.022, 0.028, 0.028, 6), C.emerald, { pos: [-0.1, TOP + 0.075, 0.04], rot: [0.3, 0, 0.4], jitter: 0.15 })
    G.add(new THREE.OctahedronGeometry(0.028, 0), C.sapphire, { pos: [0.13, TOP + 0.055, -0.03], jitter: 0.15 })
    G.add(new THREE.OctahedronGeometry(0.024, 0), C.amethyst, { pos: [-0.04, TOP + 0.07, -0.08], rot: [0.5, 0.2, 0], jitter: 0.15 })
    // collar de perlas que cuelga por el borde
    const string = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.19, TOP + 0.03, 0.05), new THREE.Vector3(-0.17, TOP + 0.01, D / 2 + 0.01),
        new THREE.Vector3(-0.15, TOP - 0.07, D / 2 + 0.025), new THREE.Vector3(-0.1, TOP - 0.03, D / 2 + 0.02),
        new THREE.Vector3(-0.08, TOP + 0.02, 0.1),
    ]).getSpacedPoints(10)
    for (const p of string) G.add(new THREE.IcosahedronGeometry(0.013, 0), C.pearl, { pos: [p.x, p.y, p.z], jitter: 0.05 })

    // destellos: points con la textura de estrella; el color (negro = apagado) titila
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.Float32BufferAttribute(SPARKS.flat(), 3))
    sg.setAttribute('color', new THREE.Float32BufferAttribute(new Array(SPARKS.length * 3).fill(0), 3))
    const sparkMat = new THREE.PointsMaterial({
        size: 0.17, map: getStarTexture(), vertexColors: true, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    })

    cache = {
        base: S.build()!, gold: G.build()!, goldMat: makeGlowMaterial(0.32, 0.35),
        sparkGeo: sg, sparkMat, halo: haloMat('#ffc44a', 0.42),
    }
    return cache
}

export default function TreasureChest() {
    const res = getRes()
    const halo = useRef<THREE.Sprite>(null)
    const sparks = useRef<THREE.Points>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const t = state.clock.elapsedTime
        // los destellos son compartidos: se actualizan una vez por cuadro
        if (sparkTime !== t && sparks.current) {
            sparkTime = t
            const col = sparks.current.geometry.attributes.color as THREE.BufferAttribute
            for (let i = 0; i < SPARKS.length; i++) {
                const b = Math.pow(Math.max(0, Math.sin(t * (1.6 + i * 0.37) + i * 2.1)), 4)
                col.setXYZ(i, b, b * 0.92, b * 0.65)
            }
            col.needsUpdate = true
        }
        const h = halo.current
        if (!h) return
        if (phase.current === null) phase.current = worldPhase(h) * 6
        h.scale.setScalar(0.78 + Math.sin((t + phase.current) * 1.7) * 0.06)
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.7)} castShadow receiveShadow />
            <mesh geometry={res.gold} material={res.goldMat} castShadow />
            <points ref={sparks} geometry={res.sparkGeo} material={res.sparkMat} />
            <sprite ref={halo} material={res.halo} position={[0, 0.36, 0.03]} scale={0.78} />
        </group>
    )
}
