'use client'
// Koinobori: mástil de bambú con molinete (yaguruma) y tres carpas de tela que
// nadan en el viento (ondulan en el vertex shader). 3 draw calls: mástil, carpas y molinete.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, prismGeo, tint } from '../props-kit'
import { makeRandom } from '../textures'
import { limb, tubeGeo, vcMat, worldPhase } from './_kitB'

const POLE_TOP = 2.32
const X0 = 0.045 // la boca queda pegada al mástil
const CARPS = [
    { y: 1.8, len: 0.8, r: 0.118, back: '#1d2336', scale: '#3a4a6c', belly: '#f6c94a', fin: '#3a4a6c' },
    { y: 1.48, len: 0.7, r: 0.1, back: '#e3352a', scale: '#ff7350', belly: '#fff1e2', fin: '#ff9a6a' },
    { y: 1.17, len: 0.56, r: 0.085, back: '#2a72e2', scale: '#56a8ff', belly: '#eef6ff', fin: '#8cc4ff' },
]
const STREAMER = ['#2a6ad8', '#e8342a', '#f6c94a', '#ffffff', '#2fa85a']

const WIND = { value: 0 }

interface Res { base: THREE.BufferGeometry; fish: THREE.BufferGeometry; wheel: THREE.BufferGeometry; fishMat: THREE.Material }
let cache: Res | null = null

// tela al viento: ondula más hacia la cola (x local = distancia al mástil)
function makeWindMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75 })
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uWind = WIND
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uWind;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float wk = max(position.x - ${X0.toFixed(3)}, 0.0);
                float wph = uWind * 3.0 - position.x * 5.5 + position.y * 1.7 + modelMatrix[3].x * 1.3 + modelMatrix[3].z * 0.7;
                transformed.y += sin(wph) * 0.05 * wk;
                transformed.z += sin(wph * 0.7 + 1.1) * 0.12 * wk;`)
    }
    m.customProgramCacheKey = () => 'decor-koinobori-wind'
    return m
}

function carp(F: MeshBuilder, c: typeof CARPS[number]) {
    const n = 12
    const pts = Array.from({ length: n }, (_, i) => {
        const u = i / (n - 1)
        return new THREE.Vector3(X0 + u * c.len, c.y - u * u * c.len * 0.12, 0)
    })
    const prof = (t: number) => c.r * (t < 0.25 ? 0.84 + 0.16 * Math.sin((t / 0.25) * Math.PI / 2) : 1 - 0.6 * Math.pow((t - 0.25) / 0.75, 1.3))
    const back = new THREE.Color(c.back), sc = new THREE.Color(c.scale), belly = new THREE.Color(c.belly)
    const white = new THREE.Color('#ffffff'), inside = new THREE.Color('#3a1418')
    F.add(tubeGeo(pts, prof, 10, (t, a) => {
        if (a < 0) return t < 0.5 ? inside : back
        if (t < 0.07) return white
        if (t > 0.17 && t < 0.22) return belly
        if (Math.cos(a) < -0.35) return belly
        return (Math.floor(t * 14) + Math.floor((a / (Math.PI * 2)) * 10)) % 2 ? sc : back
    }), null, { jitter: 0.05 })
    // ojos grandes: anillo dorado, blanco y pupila
    const ex = X0 + c.len * 0.1, ey = c.y + c.r * 0.22, er = c.r * 0.4
    for (const s of [-1, 1]) {
        const z = s * c.r * 0.84
        const rot: [number, number, number] = [Math.PI / 2, 0, 0]
        F.add(new THREE.CylinderGeometry(er * 1.2, er * 1.2, 0.01, 12), '#f2c24c', { pos: [ex, ey, z], rot })
        F.add(new THREE.CylinderGeometry(er, er, 0.014, 12), '#ffffff', { pos: [ex, ey, z + s * 0.004], rot, jitter: 0.02 })
        F.add(new THREE.CylinderGeometry(er * 0.52, er * 0.52, 0.016, 10), '#111018', { pos: [ex + er * 0.12, ey, z + s * 0.008], rot, jitter: 0 })
    }
    // cola en horquilla (vertical) y aletas
    const end = pts[n - 1]
    for (const s of [-1, 1]) {
        const g = new THREE.OctahedronGeometry(1, 0)
        g.scale(c.len * 0.14, c.r * 0.42, 0.012)
        g.translate(c.len * 0.14, 0, 0)
        g.rotateZ(s * 0.55)
        F.add(g, c.fin, { pos: [end.x - 0.01, end.y, 0], jitter: 0.08 })
    }
    const fin = (x: number, y: number, z: number, sx: number, sy: number, rz: number, rx = 0) => {
        const g = new THREE.OctahedronGeometry(1, 0)
        g.scale(sx, sy, 0.01)
        F.add(g, c.fin, { pos: [x, y, z], rot: [rx, 0, rz], jitter: 0.08 })
    }
    const mid = pts[5]
    fin(mid.x, mid.y + prof(0.45) * 0.95, 0, c.len * 0.1, c.r * 0.35, -0.25)
    for (const s of [-1, 1]) fin(X0 + c.len * 0.3, c.y - c.r * 0.75, s * c.r * 0.5, c.len * 0.06, c.r * 0.28, -0.5, s * 0.6)
}

// fukinagashi: manga de cinco colores arriba de las carpas
function streamer(F: MeshBuilder) {
    const y = 2.02, len = 0.6, n = 10
    const pts = Array.from({ length: n }, (_, i) => new THREE.Vector3(X0 + (i / (n - 1)) * len, y - (i / (n - 1)) ** 2 * 0.08, 0))
    const cols = STREAMER.map(c => new THREE.Color(c))
    const gold = new THREE.Color('#f2c24c')
    F.add(tubeGeo(pts, (t) => 0.06 - t * 0.018, 10, (t, a) => {
        if (a < 0) return t < 0.5 ? new THREE.Color('#2a2030') : cols[0]
        if (t < 0.08) return gold
        return cols[Math.floor((a / (Math.PI * 2)) * 5) % 5]
    }), null, { jitter: 0.04 })
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(5511)
    const S = new MeshBuilder(rand)
    const bamboo = '#c8b862', node = '#8a7a34', wood = '#9a6a40', stone = '#9c96a4'

    // base: piedra, dos tablas que abrazan el mástil y cuñas
    S.add(prismGeo(rand, 0.17, 0.21, 0.1, 6, 0.012), stone, { pos: [0, 0.05, 0], jitter: 0.07 })
    S.add(prismGeo(rand, 0.13, 0.16, 0.05, 6, 0.008), tint(stone, 0.05), { pos: [0, 0.125, 0], jitter: 0.06 })
    for (const s of [-1, 1]) {
        S.box(0.035, 0.4, 0.11, wood, { pos: [s * 0.055, 0.34, 0] })
        S.box(0.042, 0.03, 0.12, tint(wood, -0.12), { pos: [s * 0.055, 0.54, 0] })
    }
    for (const y of [0.26, 0.44]) S.add(new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6), '#2a1a12', { pos: [0, y, 0], rot: [0, 0, Math.PI / 2] })
    // mástil de bambú con nudos
    limb(S, [0, 0.15, 0], [0, POLE_TOP, 0], 0.036, 0.026, bamboo, 8)
    for (let y = 0.75; y < POLE_TOP - 0.1; y += 0.3) {
        const r = 0.036 - ((y - 0.15) / (POLE_TOP - 0.15)) * 0.01
        S.add(new THREE.CylinderGeometry(r + 0.005, r + 0.005, 0.018, 8), node, { pos: [0, y, 0] })
    }
    // remate: esfera dorada (kago-dama) y eje del molinete
    S.add(new THREE.IcosahedronGeometry(0.048, 0), '#f2c24c', { pos: [0, POLE_TOP + 0.075, 0], jitter: 0.12 })
    limb(S, [0, POLE_TOP - 0.04, 0], [0.035, POLE_TOP - 0.04, 0.035], 0.008, 0.008, '#2a1a12', 5)
    // piedritas
    for (let i = 0; i < 4; i++) {
        const a = rand() * Math.PI * 2
        S.add(new THREE.DodecahedronGeometry(1, 0), tint(stone, -0.05), { pos: [Math.sin(a) * 0.23, 0.015, Math.cos(a) * 0.23], scale: [0.04, 0.025, 0.035], rot: [0, rand() * 3, 0] })
    }

    // carpas
    const F = new MeshBuilder(rand)
    streamer(F)
    for (const c of CARPS) carp(F, c)

    // molinete: ocho rayos con aletas de colores y centro dorado
    const W = new MeshBuilder(rand)
    const vanes = ['#e8342a', '#ffffff', '#2a6ad8', '#f6c94a']
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const ca = Math.cos(a), sa = Math.sin(a)
        W.box(0.012, 0.13, 0.008, '#2a1a12', { pos: [-sa * 0.075, ca * 0.075, 0], rot: [0, 0, a] })
        W.box(0.05, 0.05, 0.006, vanes[i % 4], { pos: [-sa * 0.13, ca * 0.13, 0], rot: [0.5, 0, a], jitter: 0.06 })
    }
    W.add(new THREE.CylinderGeometry(0.03, 0.03, 0.035, 8), '#f2c24c', { rot: [Math.PI / 2, 0, 0], jitter: 0.1 })

    cache = { base: S.build()!, fish: F.build()!, wheel: W.build()!, fishMat: makeWindMaterial() }
    return cache
}

export default function Koinobori() {
    const res = getRes()
    const fish = useRef<THREE.Group>(null)
    const wheel = useRef<THREE.Group>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const t = state.clock.elapsedTime
        WIND.value = t
        if (!fish.current || !wheel.current) return
        if (phase.current === null) phase.current = worldPhase(fish.current) * 20
        const p = t + phase.current
        // el viento cambia apenas de dirección y las carpas giran alrededor del mástil
        fish.current.rotation.y = -0.3 + Math.sin(p * 0.23) * 0.22 + Math.sin(p * 0.61) * 0.06
        wheel.current.rotation.z = -p * 2.6
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.75)} castShadow receiveShadow />
            <group ref={fish}>
                <mesh geometry={res.fish} material={res.fishMat} castShadow />
            </group>
            <group position={[0.035, POLE_TOP - 0.04, 0.035]} rotation={[0, Math.PI / 4, 0]}>
                <group ref={wheel}>
                    <mesh geometry={res.wheel} material={vcMat(0.6)} castShadow />
                </group>
            </group>
        </group>
    )
}
