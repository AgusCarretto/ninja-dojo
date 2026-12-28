'use client'
// Fūrin (Verano): campanita de vidrio pintada colgada de un soporte de bambú.
// La campana se mece con la brisa y la tira de papel (tanzaku) flamea más. 3 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, prismGeo, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, lathe, mossyStone, rod, taperTube, worldPhase } from './_kitA'

interface Res {
    stand: THREE.BufferGeometry
    bell: THREE.BufferGeometry
    strip: THREE.BufferGeometry
    glass: THREE.MeshStandardMaterial
}

const HOOK: V3 = [0.13, 0.98, 0]
const STRIP_Y = -0.2          // donde cuelga la tira (local a la campana)
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(2112)

    // soporte: piedra, caña de bambú y brazo curvo
    const S = new MeshBuilder(rand)
    S.add(prismGeo(rand, 0.09, 0.12, 0.07, 7, 0.012), null, { pos: [-0.08, 0.035, 0], jitter: 0.08, face: mossyStone('#9a949a', 0.7) })
    const cane = new THREE.Color('#9cb04e')
    S.add(new THREE.CylinderGeometry(0.022, 0.026, 0.95, 6), null, {
        pos: [-0.08, 0.53, 0], jitter: 0.05, face: (cy) => tint(cane, Math.sin(cy * 40) > 0.94 ? -0.12 : 0),
    })
    S.add(taperTube([[-0.08, 0.98, 0], [-0.06, 1.05, 0], [0.04, 1.07, 0], [HOOK[0], 1.03, 0]], 0.018, 0.012, 6, 14), '#8a9c44')
    S.add(rod([HOOK[0], 1.03, 0], HOOK, 0.003), '#e8e2d0')

    // campana: domo de vidrio claro con una franja pintada (peces rojos y olas azules)
    const G = new MeshBuilder(rand)
    const prof: [number, number][] = [[0.004, 0], [0.03, -0.006], [0.055, -0.025], [0.068, -0.055], [0.072, -0.085], [0.074, -0.09]]
    G.add(lathe(prof, 14), null, {
        face: (cy, nx, _ny, nz) => {
            const a = Math.atan2(nz, nx)
            if (cy < -0.05 && cy > -0.075) return Math.sin(a * 3) > 0.35 ? new THREE.Color('#e8332a') : new THREE.Color('#3d8ee0')
            return new THREE.Color('#dff3fb')
        },
    })
    // cuerdita y badajo de vidrio
    G.add(rod([0, -0.01, 0], [0, STRIP_Y + 0.02, 0], 0.0025), '#f2ecd8')
    G.add(new THREE.CylinderGeometry(0.012, 0.012, 0.025, 6), '#bfe8f5', { pos: [0, -0.07, 0] })
    const glass = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.82, side: THREE.DoubleSide })

    // tanzaku: tira de papel celeste con un borde rojo
    const T = new MeshBuilder(rand)
    T.box(0.045, 0.15, 0.004, '#9fd6f0', { pos: [0, -0.075, 0], jitter: 0.02 })
    T.box(0.045, 0.012, 0.005, '#e8332a', { pos: [0, -0.008, 0] })

    cache = { stand: S.build()!, bell: G.build()!, strip: T.build()!, glass }
    return cache
}

export default function Furin() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const bell = useRef<THREE.Group>(null)
    const strip = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        if (!root.current || !bell.current || !strip.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // ráfagas: la brisa va y viene
        const gust = 0.6 + 0.4 * Math.sin(t * 0.35)
        bell.current.rotation.z = (Math.sin(t * 2.3) * 0.12 + Math.sin(t * 5.1) * 0.035) * gust
        bell.current.rotation.x = Math.sin(t * 1.7 + 0.8) * 0.07 * gust
        strip.current.rotation.z = Math.sin(t * 3.2 + 0.4) * 0.32 * gust
        strip.current.rotation.x = Math.sin(t * 2.6) * 0.45 * gust - 0.12
        strip.current.rotation.y = Math.sin(t * 1.3) * 0.5
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.stand} material={getStdMat(0.85)} castShadow receiveShadow />
            <group ref={bell} position={HOOK} scale={1.35}>
                <mesh geometry={res.bell} material={res.glass} castShadow />
                <group ref={strip} position={[0, STRIP_Y, 0]}>
                    <mesh geometry={res.strip} material={getStdMat(0.9)} castShadow />
                </group>
            </group>
        </group>
    )
}
