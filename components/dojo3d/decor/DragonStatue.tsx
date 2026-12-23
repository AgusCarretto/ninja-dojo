'use client'
// Estatua del dragón (legendaria): dragón oriental de jade enroscado en un pilar de roca,
// sobre un pedestal octogonal con ribete dorado. Sostiene una perla que late; una onda
// de brillo sube por las escamas. 4 draw calls: pedestal, dragón, perla y halo.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, makeGlowMaterial, prismGeo, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { haloMat, limb, tubeGeo, vcMat, worldPhase, yxz } from './_kitB'

const C = {
    stone: '#958fa0', stoneDark: '#6a6474', moss: '#5f8f5a', gold: '#f2c24c', goldDark: '#c8902a',
    jadeDark: '#16694a', jade: '#2ea56c', jadeHi: '#58d396', belly: '#f4da90', bellyDark: '#dcbc66',
    mane: '#ff5a2e', mane2: '#ff9a2a', horn: '#f6e2b0', eye: '#fff27a', pupil: '#1a0a08',
    mouth: '#a8182a', tooth: '#ffffff', cloud: '#ffffff', cloud2: '#dce8ff', pearl: '#eefaff', flame: '#8fe6ff',
}
const UP = new THREE.Vector3(0, 1, 0)
const PLINTH_TOP = 0.18

// cuerpo: hélice alrededor del pilar (cola adelante a la izquierda, sube 1,65 vueltas)
const TH_END = Math.PI / 2, TOTAL = 10.4
function helix(s: number) {
    const th = TH_END + (1 - s) * TOTAL
    const R = 0.33 - 0.11 * s
    return new THREE.Vector3(Math.sin(th) * R, PLINTH_TOP + 0.035 + 0.71 * Math.pow(s, 1.1), Math.cos(th) * R)
}
const PEARL_LOCAL: V3 = [0.0, -0.15, 0.17]

const DRAGON_TIME = { value: 0 }

interface Res {
    base: THREE.BufferGeometry; dragon: THREE.BufferGeometry; pearl: THREE.BufferGeometry
    dragonMat: THREE.Material; pearlMat: THREE.MeshStandardMaterial; halo: THREE.SpriteMaterial; pearlPos: V3
}
let cache: Res | null = null

// jade con una onda de brillo que sube; los ojos (amarillo muy claro) brillan siempre
function makeShimmerMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.42 })
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = DRAGON_TIME
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vDy;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDy = position.y;')
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vDy;')
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                float shBand = pow(0.5 + 0.5 * sin(vDy * 7.0 - uTime * 1.8), 12.0);
                float eyeK = step(0.95, diffuseColor.r) * step(0.8, diffuseColor.g) * step(diffuseColor.b, 0.35);
                totalEmissiveRadiance += diffuseColor.rgb * (0.07 + shBand * 0.5 + eyeK * 1.4);`)
    }
    m.customProgramCacheKey = () => 'decor-dragon-shimmer'
    return m
}

// púa/llama: cono achatado que sale de `base` hacia `dir`
function spike(B: MeshBuilder, base: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, color: THREE.ColorRepresentation, flat = 0.45) {
    const d = dir.clone().normalize()
    const m = new THREE.Matrix4().compose(
        base.clone().addScaledVector(d, len / 2),
        new THREE.Quaternion().setFromUnitVectors(UP, d),
        new THREE.Vector3(1, 1, flat),
    )
    B.add(new THREE.ConeGeometry(r, len, 4), color, { matrix: m, jitter: 0.08 })
}

// pata de tres tramos que termina en garras doradas
function leg(B: MeshBuilder, from: THREE.Vector3, elbow: THREE.Vector3, foot: THREE.Vector3, r: number, clawDir: THREE.Vector3) {
    limb(B, from.toArray() as V3, elbow.toArray() as V3, r, r * 0.8, C.jade, 6)
    limb(B, elbow.toArray() as V3, foot.toArray() as V3, r * 0.8, r * 0.6, C.jadeHi, 6)
    B.add(new THREE.IcosahedronGeometry(r * 0.9, 0), C.jade, { pos: elbow.toArray() as V3 })
    const side = new THREE.Vector3().crossVectors(clawDir, UP).normalize()
    if (side.lengthSq() < 0.1) side.set(1, 0, 0)
    for (const k of [-1, 0, 1]) {
        spike(B, foot, clawDir.clone().addScaledVector(side, k * 0.6), 0.06, 0.015, C.gold, 1)
    }
}

function buildBase(rand: () => number): THREE.BufferGeometry {
    const S = new MeshBuilder(rand)
    S.add(prismGeo(rand, 0.47, 0.5, 0.09, 8, 0.004), C.stoneDark, { pos: [0, 0.045, 0], rot: [0, Math.PI / 8, 0], jitter: 0.05 })
    S.add(new THREE.CylinderGeometry(0.475, 0.475, 0.022, 8), C.gold, { pos: [0, 0.1, 0], rot: [0, Math.PI / 8, 0] })
    S.add(prismGeo(rand, 0.39, 0.43, 0.07, 8, 0.004), C.stone, { pos: [0, 0.145, 0], rot: [0, Math.PI / 8, 0], jitter: 0.05 })
    // pilar de roca
    const moss = new THREE.Color(C.moss), stone = new THREE.Color(C.stone), dark = new THREE.Color(C.stoneDark)
    const rocky = { jitter: 0.08, face: (_cy: number, _nx: number, ny: number) => (ny > 0.65 ? moss : ny < -0.3 ? dark : stone) }
    S.add(prismGeo(rand, 0.11, 0.16, 0.36, 7, 0.03, 0.02), null, { pos: [0, PLINTH_TOP + 0.18, 0], ...rocky })
    S.add(prismGeo(rand, 0.08, 0.115, 0.33, 7, 0.025, 0.02), null, { pos: [0.01, PLINTH_TOP + 0.52, -0.01], rot: [0, 0.4, 0.05], ...rocky })
    S.add(prismGeo(rand, 0.015, 0.085, 0.16, 6, 0.02, 0.01), null, { pos: [-0.01, PLINTH_TOP + 0.76, -0.02], rot: [0.08, 0, -0.06], ...rocky })
    // nubes en la base
    for (const [x, z, s] of [[-0.24, 0.17, 1], [0.27, -0.12, 0.9], [0.02, -0.29, 0.85], [0.22, 0.22, 0.75]]) {
        for (let k = 0; k < 4; k++) {
            const r = (k === 3 ? 0.07 : 0.06 - Math.abs(k - 1) * 0.012) * s
            const p: V3 = k === 3 ? [x, PLINTH_TOP + r * 0.95, z] : [x + (k - 1) * 0.075 * s, PLINTH_TOP + r * 0.5, z + (k - 1) * 0.02]
            S.add(new THREE.IcosahedronGeometry(1, 1), k === 3 ? C.cloud : C.cloud2, { pos: p, scale: [r * 1.25, r * 0.75, r], jitter: 0.03 })
        }
    }
    return S.build()!
}

function buildDragon(rand: () => number): { geo: THREE.BufferGeometry; pearl: V3 } {
    const B = new MeshBuilder(rand)
    // marco de la cabeza: base del cráneo, mira adelante y un poco a la izquierda
    const HEAD = yxz([0.02, 1.12, 0.19], [0.12, -0.4, 0], 1.3)
    const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(HEAD)
    // recorrido del cuerpo: hélice + cuello que se curva hacia adelante hasta la nuca
    const ctrl: THREE.Vector3[] = []
    for (let i = 0; i <= 24; i++) ctrl.push(helix(i / 24))
    ctrl.push(new THREE.Vector3(0.2, 1.0, 0.1), new THREE.Vector3(0.12, 1.08, 0.15), local(0, 0.01, 0.03))
    const pts = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(110)
    const radius = (t: number) => {
        if (t < 0.25) { const k = t / 0.25; return 0.012 + 0.062 * k * k * (3 - 2 * k) }
        if (t > 0.88) return 0.074 - ((t - 0.88) / 0.12) * 0.02
        return 0.074
    }
    const upAt = (p: THREE.Vector3) => new THREE.Vector3(p.x, 0.9, p.z).normalize()
    const jd = new THREE.Color(C.jadeDark), jm = new THREE.Color(C.jade), jh = new THREE.Color(C.jadeHi)
    const be = new THREE.Color(C.belly), bd = new THREE.Color(C.bellyDark)
    B.add(tubeGeo(pts, radius, 7, (t, a) => {
        if (a < 0) return jm
        const c = Math.cos(a)
        if (c < -0.45) return Math.floor(t * 90) % 2 ? be : bd
        if (c > 0.6) return jd
        return (Math.floor(t * 70) + Math.floor((a / (Math.PI * 2)) * 7)) % 3 === 0 ? jh : jm
    }, { up: upAt, squash: 0.9 }), null, { jitter: 0.05 })

    // crestas doradas sobre el lomo
    const n = pts.length
    for (let i = 8; i < n - 6; i += 4) {
        const t = i / (n - 1)
        const p = pts[i], T = pts[i + 1].clone().sub(pts[i - 1]).normalize()
        const N = upAt(p).addScaledVector(T, -upAt(p).dot(T)).normalize()
        const r = radius(t)
        spike(B, p.clone().addScaledVector(N, r * 0.8), N.clone().addScaledVector(T, -0.55), 0.035 + r * 0.6, 0.012 + r * 0.18, i % 8 ? C.gold : C.goldDark)
    }
    // borla de la cola
    const tail = pts[0], tdir = pts[0].clone().sub(pts[3]).normalize()
    for (const [dy, c] of [[0.5, C.mane], [0, C.mane2], [-0.3, C.gold]] as const) {
        spike(B, tail, tdir.clone().add(new THREE.Vector3(0, dy, 0)), 0.11, 0.025, c, 0.4)
    }

    // cabeza (marco local: x derecha, y arriba, z adelante)
    const hadd = (g: THREE.BufferGeometry, col: THREE.ColorRepresentation, pos: V3, rot: V3 = [0, 0, 0], sc: number | V3 = 1) =>
        B.add(g, col, { matrix: HEAD.clone().multiply(yxz(pos, rot, sc)), jitter: 0.07 })
    const along = (r0: number, r1: number, len: number, sides: number) => new THREE.CylinderGeometry(r1, r0, len, sides).rotateX(Math.PI / 2)
    hadd(along(0.068, 0.058, 0.14, 6), C.jade, [0, 0.025, 0.03], [0, 0, 0], [1, 0.95, 1])            // cráneo
    hadd(along(0.052, 0.04, 0.13, 6), C.jade, [0, 0.005, 0.15], [0, 0, 0], [1, 0.8, 1])               // hocico
    hadd(new THREE.BoxGeometry(0.075, 0.035, 0.035), C.jadeHi, [0, 0.03, 0.21])                        // nariz
    for (const s of [-1, 1]) hadd(new THREE.BoxGeometry(0.014, 0.01, 0.01), C.pupil, [s * 0.02, 0.04, 0.228])
    hadd(along(0.035, 0.024, 0.12, 5), C.belly, [0, -0.05, 0.12], [0.42, 0, 0], [1, 0.7, 1])          // mandíbula abierta
    hadd(new THREE.BoxGeometry(0.06, 0.02, 0.1), C.mouth, [0, -0.03, 0.12], [0.22, 0, 0])
    for (const s of [-1, 1]) {
        hadd(new THREE.ConeGeometry(0.008, 0.03, 4), C.tooth, [s * 0.026, -0.028, 0.19], [Math.PI, 0, 0])
        hadd(new THREE.ConeGeometry(0.007, 0.025, 4), C.tooth, [s * 0.02, -0.075, 0.16], [0.3, 0, 0])
        // ojos con ceja dorada
        hadd(new THREE.IcosahedronGeometry(0.02, 0), C.eye, [s * 0.05, 0.055, 0.07])
        hadd(new THREE.BoxGeometry(0.008, 0.02, 0.008), C.pupil, [s * 0.066, 0.056, 0.078])
        hadd(new THREE.BoxGeometry(0.04, 0.016, 0.05), C.gold, [s * 0.045, 0.08, 0.07], [0, 0, -s * 0.35])
        // cuernos como astas, hacia atrás
        const h0 = local(s * 0.03, 0.07, -0.01), h1 = local(s * 0.06, 0.17, -0.1), h2 = local(s * 0.075, 0.23, -0.2)
        limb(B, h0.toArray() as V3, h1.toArray() as V3, 0.016, 0.012, C.horn, 5)
        limb(B, h1.toArray() as V3, h2.toArray() as V3, 0.012, 0.004, C.horn, 5)
        limb(B, h1.toArray() as V3, local(s * 0.11, 0.17, -0.06).toArray() as V3, 0.008, 0.003, C.horn, 4)
        // bigotes largos
        const wpts = [local(s * 0.04, 0, 0.19), local(s * 0.1, 0.01, 0.17), local(s * 0.17, -0.03, 0.1), local(s * 0.21, -0.1, 0.03), local(s * 0.22, -0.17, 0.0)]
        B.add(tubeGeo(new THREE.CatmullRomCurve3(wpts).getPoints(10), (t) => 0.007 - t * 0.004, 4, () => new THREE.Color(C.gold)), null)
    }
    // melena de llamas detrás de la cabeza y barba
    for (let k = 0; k < 9; k++) {
        const ang = -2.3 + (k / 8) * 4.6
        const out = new THREE.Vector3(Math.sin(ang), Math.cos(ang), 0)
        const base = local(out.x * 0.05, 0.02 + out.y * 0.05, -0.02)
        const dir = local(out.x * 0.8, out.y * 0.8 + 0.02, -0.9).sub(local(0, 0, 0))
        spike(B, base, dir, 0.12 + (k % 2) * 0.04, 0.03, k % 2 ? C.mane : C.mane2, 0.35)
    }
    for (const s of [-1, 0, 1]) spike(B, local(s * 0.02, -0.07, 0.08), local(s * 0.3, -1, -0.5).sub(local(0, 0, 0)), 0.07, 0.012, C.horn, 0.6)

    // patas: una sostiene la perla, otra se aferra al pilar y otra al pedestal
    const pearl = local(...PEARL_LOCAL)
    // el brazo sale del tramo del cuerpo más cercano a la perla
    let near = pts[0]
    for (let i = Math.floor(n * 0.55); i < Math.floor(n * 0.95); i++) if (pts[i].distanceTo(pearl) < near.distanceTo(pearl)) near = pts[i]
    const wrist = pearl.clone().add(new THREE.Vector3(0, -0.06, 0))
    const elbow = near.clone().lerp(wrist, 0.5).add(new THREE.Vector3(near.x, -0.6, near.z).normalize().multiplyScalar(0.06))
    leg(B, near, elbow, wrist, 0.036, UP.clone())
    const mid = helix(0.66)
    leg(B, mid, new THREE.Vector3(mid.x * 1.25, mid.y - 0.06, mid.z * 1.25), new THREE.Vector3(mid.x * 0.55, mid.y - 0.12, mid.z * 0.55), 0.036, new THREE.Vector3(-mid.x, -0.3, -mid.z))
    const low = helix(0.3)
    leg(B, low, new THREE.Vector3(low.x * 1.25, low.y + 0.02, low.z * 1.25), new THREE.Vector3(low.x * 1.2, PLINTH_TOP + 0.01, low.z * 1.2), 0.038, new THREE.Vector3(low.x, -0.4, low.z))
    return { geo: B.build()!, pearl: pearl.toArray() as V3 }
}

// perla con lenguas de llama alrededor; origen en su centro
function buildPearl(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    B.add(new THREE.IcosahedronGeometry(0.05, 1), C.pearl, { jitter: 0.05 })
    for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        const dir = new THREE.Vector3(Math.sin(a) * 0.5, 1, Math.cos(a) * 0.5)
        spike(B, new THREE.Vector3(Math.sin(a) * 0.035, 0.015, Math.cos(a) * 0.035), dir, 0.07, 0.016, C.flame, 0.5)
    }
    return B.build()!
}

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(8888)
    const { geo, pearl } = buildDragon(rand)
    cache = {
        base: buildBase(rand), dragon: geo, pearl: buildPearl(rand), pearlPos: pearl,
        dragonMat: makeShimmerMaterial(), pearlMat: makeGlowMaterial(1.1, 0.2),
        halo: haloMat('#9fe8ff', 0.75),
    }
    return cache
}

export default function DragonStatue() {
    const res = getRes()
    const pearl = useRef<THREE.Mesh>(null)
    const halo = useRef<THREE.Sprite>(null)
    const phase = useRef<number | null>(null)

    useFrame((state) => {
        const t0 = state.clock.elapsedTime
        DRAGON_TIME.value = t0
        const p = pearl.current, h = halo.current
        if (!p || !h) return
        if (phase.current === null) phase.current = worldPhase(p) * 6
        const t = t0 + phase.current
        const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 2.2), 2)
        ;(p.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.9 + beat * 0.9
        p.rotation.y = t * 1.2
        p.position.y = res.pearlPos[1] + Math.sin(t * 1.6) * 0.008
        h.scale.setScalar(0.3 + beat * 0.12)
    })

    return (
        <group>
            <mesh geometry={res.base} material={vcMat(0.85)} castShadow receiveShadow />
            <mesh geometry={res.dragon} material={res.dragonMat} castShadow />
            <mesh ref={pearl} geometry={res.pearl} material={res.pearlMat} position={res.pearlPos} />
            <sprite ref={halo} material={res.halo} position={res.pearlPos} scale={0.3} />
        </group>
    )
}
