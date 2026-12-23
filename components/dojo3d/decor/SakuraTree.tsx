'use client'
// Cerezo joven: tronco oscuro retorcido, ramas y racimos de flores rosas/blancas.
// La copa se mece y unos pétalos caen en bucle (puntos animados en GPU).
// 3 draw calls: tronco, copa y pétalos.
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, tint, type V3 } from '../props-kit'
import { getPetalTexture, makeRandom } from '../textures'
import { getStdMat, taperTube, worldPhase } from './_kitA'

interface Res {
    trunk: THREE.BufferGeometry
    canopy: THREE.BufferGeometry
    petals: THREE.BufferGeometry
    petalMat: THREE.PointsMaterial
}

const PIVOT_Y = 1.0                 // la copa se mece desde acá
const TIME: THREE.IUniform<number> = { value: 0 }
const PETALS = 20
let cache: Res | null = null

// ramas: del tronco hacia el anillo de la copa, más una guía central
const BRANCHES: V3[][] = [
    ...[0, 1, 2, 3, 4].map((k): V3[] => {
        const a = k * 1.2566 + 0.26
        return [[0, 0.86 + k * 0.05, 0], [Math.sin(a) * 0.2, 1.14 + k * 0.025, Math.cos(a) * 0.2], [Math.sin(a) * 0.42, 1.38, Math.cos(a) * 0.42]]
    }),
    [[0.0, 1.1, 0.0], [0.03, 1.45, 0.02], [0.0, 1.72, 0.0]],
]
// racimos de flores: [centro, radio]. Anillo bajo + anillo medio + copete: una sombrilla llena
const CLUSTERS: [V3, number][] = [
    ...[0, 1, 2, 3, 4, 5].map((j): [V3, number] => {
        const a = j * 1.0472 + 0.5
        return [[Math.sin(a) * 0.5, 1.44 + (j % 2) * 0.08, Math.cos(a) * 0.5], 0.27]
    }),
    ...[0, 1, 2, 3].map((j): [V3, number] => {
        const a = j * 1.5708 + 0.1
        return [[Math.sin(a) * 0.27, 1.7, Math.cos(a) * 0.27], 0.28]
    }),
    [[0.0, 1.9, 0.0], 0.29],
]

// pétalos: caen desde la copa al piso, derivan con la brisa y giran
function makePetalMat(): THREE.PointsMaterial {
    const m = new THREE.PointsMaterial({
        map: getPetalTexture(), color: '#ffb3d0', size: 0.11, transparent: true, depthWrite: false, alphaTest: 0.05,
    })
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = TIME
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec3 aSeed;\nvarying float vSpin;\nfloat pFade;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float inst = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.53;
                float fall = fract(aSeed.x + (uTime + inst) * aSeed.y);
                float sw = uTime * 1.3 + aSeed.z * 6.2831;
                transformed.y = mix(position.y, 0.03, fall);
                transformed.x += sin(sw) * 0.12 * fall + fall * 0.25;
                transformed.z += cos(sw * 0.8) * 0.1 * fall;
                pFade = smoothstep(0.0, 0.08, fall) * (1.0 - smoothstep(0.88, 1.0, fall));
                vSpin = sw * 1.7;`)
            .replace('gl_PointSize = size;', 'gl_PointSize = size * pFade;')
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vSpin;')
            .replace('#include <map_particle_fragment>', `
                vec2 pc = gl_PointCoord - 0.5;
                float cs = cos(vSpin), sn = sin(vSpin);
                pc = mat2(cs, -sn, sn, cs) * pc;
                pc.x /= max(abs(cos(vSpin * 0.6)), 0.3);
                diffuseColor *= texture2D(map, pc + 0.5);`)
    }
    m.customProgramCacheKey = () => 'decor-sakura-petals'
    return m
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(3371)
    const bark = new THREE.Color('#4a2c28')
    const barkFace = (cy: number, nx: number, ny: number) => tint(bark, nx * 0.04 + (ny > 0.5 ? 0.05 : 0) - cy * 0.02)
    const T = new MeshBuilder(rand)
    T.add(taperTube([[0, -0.02, 0], [0.05, 0.3, 0.02], [-0.05, 0.62, 0.0], [0.03, 0.9, -0.02], [0.0, 1.15, 0.0]], 0.11, 0.05, 7, 20, 3.5), null, { face: barkFace, jitter: 0.08 })
    for (let k = 0; k < 5; k++) {
        const a = k * 1.27 + 0.3
        T.add(taperTube([[0, 0.14, 0], [Math.sin(a) * 0.1, 0.05, Math.cos(a) * 0.1], [Math.sin(a) * 0.19, 0.0, Math.cos(a) * 0.19]], 0.05, 0.016, 5, 5), null, { face: barkFace })
    }
    for (const b of BRANCHES) T.add(taperTube(b, 0.045, 0.016, 6, 8, 1.5), null, { face: barkFace })
    // pétalos caídos en el pasto
    const fallen = ['#ffc2da', '#ffd8e8', '#ff9ec4', '#fff2f6']
    for (let i = 0; i < 16; i++) {
        const a = rand() * Math.PI * 2, r = 0.15 + rand() * 0.38
        const g = new THREE.CircleGeometry(0.028 + rand() * 0.012, 5)
        g.rotateX(-Math.PI / 2)
        T.add(g, fallen[i % 4], { pos: [Math.sin(a) * r, 0.006, Math.cos(a) * r], rot: [0, rand() * 3, 0], scale: [1, 1, 0.6], jitter: 0 })
    }

    // copa: muchos bultos rosas (algunos blancos), más oscuros abajo
    const C = new MeshBuilder(rand)
    const pinks = ['#ffb7d5', '#ff9ec4', '#ffc8de', '#ffaccd', '#fff1f6']
    for (const [[x, y, z], r] of CLUSTERS) {
        for (let k = 0; k < 4; k++) {
            const s = r * (k === 0 ? 0.85 : 0.45 + rand() * 0.25)
            const o = k === 0 ? [0, 0, 0] : [(rand() - 0.5) * r * 1.2, (rand() - 0.3) * r * 0.8, (rand() - 0.5) * r * 1.2]
            const base = new THREE.Color(pinks[rand() < 0.14 ? 4 : Math.floor(rand() * 4)])
            C.add(jitterGeo(new THREE.IcosahedronGeometry(1, 1), rand, 0.2), null, {
                pos: [x + o[0], y + o[1] - PIVOT_Y, z + o[2]], scale: [s, s * 0.8, s], jitter: 0.06,
                face: (_cy, _nx, ny) => (ny < -0.35 ? tint(base, -0.09, -0.04, -0.008) : ny > 0.55 ? tint(base, 0.05) : base),
            })
        }
    }

    // pétalos en el aire: posición = punto de partida en la copa; aSeed = (fase, velocidad, deriva)
    const pos = new Float32Array(PETALS * 3), seed = new Float32Array(PETALS * 3)
    for (let i = 0; i < PETALS; i++) {
        const a = rand() * Math.PI * 2, r = 0.2 + rand() * 0.5
        pos.set([Math.sin(a) * r - 0.1, 1.3 + rand() * 0.35, Math.cos(a) * r], i * 3)
        seed.set([rand(), 0.07 + rand() * 0.05, rand()], i * 3)
    }
    const petals = new THREE.BufferGeometry()
    petals.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    petals.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
    petals.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6)

    cache = { trunk: T.build()!, canopy: C.build()!, petals, petalMat: makePetalMat() }
    return cache
}

export default function SakuraTree() {
    const res = getRes()
    const root = useRef<THREE.Group>(null)
    const canopy = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const g = canopy.current
        if (!g || !root.current) return
        if (phase.current === null) phase.current = worldPhase(root.current)
        TIME.value = state.clock.elapsedTime
        const t = state.clock.elapsedTime + phase.current
        g.rotation.z = Math.sin(t * 0.9) * 0.022 + Math.sin(t * 2.1) * 0.006
        g.rotation.x = Math.sin(t * 0.7 + 1.3) * 0.016
    })

    return (
        <group ref={root} dispose={null}>
            <mesh geometry={res.trunk} material={getStdMat(0.95)} castShadow receiveShadow />
            <group ref={canopy} position={[0, PIVOT_Y, 0]}>
                <mesh geometry={res.canopy} material={getStdMat(0.8)} castShadow receiveShadow />
            </group>
            <points geometry={res.petals} material={res.petalMat} />
        </group>
    )
}
