'use client'
// Farol chōchin: papel rojo con costillas colgado de un poste con brazo curvo.
// Se mece desde el gancho y brilla (emisivo + halo aditivo). 4 draw calls.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, prismGeo, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, lathe, makeHaloMat, mossyStone, taperTube, worldPhase } from './_kitA'

interface Res {
    post: THREE.BufferGeometry
    paper: THREE.BufferGeometry
    trim: THREE.BufferGeometry
    glow: THREE.MeshStandardMaterial
    halo: THREE.SpriteMaterial
}

const HOOK: V3 = [0.075, 1.235, 0]   // pivote del vaivén
const PAPER_MID = -0.285            // centro del papel (local al gancho)
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(7311)
    const wood = '#4a2c22'

    // poste, brazo curvo y piedra de apoyo
    const P = new MeshBuilder(rand)
    P.add(prismGeo(rand, 0.1, 0.13, 0.08, 7, 0.012), null, {
        pos: [-0.13, 0.04, 0], jitter: 0.08,
        face: mossyStone('#9a949a', 0.7),
    })
    P.add(new THREE.IcosahedronGeometry(0.045, 0), '#8a8490', { pos: [0.02, 0.015, 0.09], scale: [1, 0.55, 0.9] })
    P.add(new THREE.IcosahedronGeometry(0.03, 0), '#a7a1a6', { pos: [-0.02, 0.01, -0.12], scale: [1, 0.6, 1] })
    P.add(new THREE.CylinderGeometry(0.032, 0.04, 1.1, 4), wood, { pos: [-0.13, 0.6, 0], rot: [0, Math.PI / 4, 0] })
    P.add(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 6), '#22181a', { pos: [-0.13, 0.17, 0] })   // aro de hierro
    P.add(taperTube([[-0.13, 1.08, 0], [-0.13, 1.22, 0], [-0.1, 1.3, 0], [-0.02, 1.335, 0], [0.05, 1.31, 0], [HOOK[0], 1.265, 0]], 0.03, 0.018, 6, 20), wood)
    P.add(new THREE.TorusGeometry(0.014, 0.005, 4, 8), '#2a1e1a', { pos: [HOOK[0], HOOK[1] + 0.012, 0], rot: [0, Math.PI / 2, 0] })

    // papel: perfil con costillas (cada costilla sobresale un poco)
    const prof: [number, number][] = []
    const N = 12
    for (let k = 0; k <= N; k++) {
        for (const h of k < N ? [0, 0.5] : [0]) {
            const t = (k + h) / N
            const r = 0.064 + 0.072 * Math.pow(Math.sin(Math.PI * t), 0.65) + (h === 0 ? 0.005 : 0)
            prof.push([r, -0.455 + t * 0.34])
        }
    }
    const red = new THREE.Color('#ff3524')
    const A = new MeshBuilder(rand)
    A.add(lathe(prof, 12), null, {
        jitter: 0.03,
        // más claro al centro: parece iluminado desde adentro
        face: (cy) => red.clone().multiplyScalar(1.1 - Math.abs(cy - PAPER_MID) * 2.2),
    })

    // tapas negras, cordón y borla
    const T = new MeshBuilder(rand)
    const black = '#1c1416'
    T.box(0.008, 0.07, 0.008, black, { pos: [0, -0.04, 0] })
    T.add(new THREE.CylinderGeometry(0.06, 0.074, 0.04, 10), black, { pos: [0, -0.095, 0] })
    T.add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8), '#c99a3a', { pos: [0, -0.07, 0] })
    T.add(new THREE.CylinderGeometry(0.074, 0.06, 0.04, 10), black, { pos: [0, -0.475, 0] })
    T.box(0.008, 0.05, 0.008, black, { pos: [0, -0.515, 0] })
    T.add(new THREE.IcosahedronGeometry(0.017, 0), '#e2b23e', { pos: [0, -0.54, 0] })
    T.add(new THREE.ConeGeometry(0.026, 0.1, 6), '#c4202c', { pos: [0, -0.6, 0], rot: [Math.PI, 0, 0] })

    const glow = makeGlowMaterial(0.85, 0.6)
    cache = {
        post: P.build()!, paper: A.build()!, trim: T.build()!, glow,
        halo: makeHaloMat('#ff7a3c', 0.42),
    }
    return cache
}

export default function PaperLantern() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const swing = useRef<THREE.Group>(null)
    const halo = useRef<THREE.Sprite>(null)
    const fire = useRef<THREE.Mesh>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = swing.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        const t = state.clock.elapsedTime + phase.current
        // vaivén suave desde el gancho (dos senos para que no sea mecánico)
        g.rotation.z = Math.sin(t * 1.25) * 0.075 + Math.sin(t * 2.3) * 0.02
        g.rotation.x = Math.sin(t * 0.95 + 1.1) * 0.045
        g.rotation.y = Math.sin(t * 0.4) * 0.25
        const f = 0.93 + Math.sin(t * 5.3) * 0.04 + Math.sin(t * 11.7) * 0.03
        if (fire.current) (fire.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.85 * f
        if (halo.current) halo.current.scale.setScalar(0.78 * f)
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.post} material={getStdMat(0.85)} castShadow receiveShadow />
            <group ref={swing} position={HOOK}>
                <mesh ref={fire} geometry={res.paper} material={res.glow} castShadow />
                <mesh geometry={res.trim} material={getStdMat(0.6)} castShadow />
                <sprite ref={halo} material={res.halo} position={[0, PAPER_MID, 0]} scale={0.78} />
            </group>
        </group>
    )
}
