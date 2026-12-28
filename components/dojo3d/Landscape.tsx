'use client'

// Paisaje lejano de cada escenario: mar de nubes bajo la isla, cordones de montañas
// en capas con bruma, nubes low-poly y el hito propio de cada fondo (Fuji, aldea,
// volcán, vía láctea, pilares de piedra). Se arma una vez por escenario y se dibuja
// en ~5–8 llamadas (geometría fusionada + shaders animados por uniforms).

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { BgVariant, SceneTheme } from './theme'
import { gradeRgb, type Grade } from './day-cycle'
import { makeRandom } from './textures'
import {
    FacetBuilder, addBamboo, addCloud, addHouse, addIslet, addPagoda, addPeak, addPillar, addPine, addRidge,
    addTorii, buildBillboards, buildFlyers, buildMeteors, buildMilkyWay, hex, lin, makeBillboardMaterial,
    makeFlyerMaterial, makeMeteorMaterial, makeMilkyWayMaterial, makeSeaMaterial, makeTemplates,
    makeTerrainMaterial, mixHex, onPeak, peakRadiusAt, polar, vary,
    type Bill, type Flyer, type PeakInfo, type Rand, type Ridge, type Templates, type TerrainLook, type TimeUniform, type V3,
} from './landscape-kit'

export interface LandscapeProps {
    variant: BgVariant
    theme: SceneTheme
    grade?: Grade | null  // día/noche: tiñe todo el paisaje lejano
}

// ---------- tipos internos ----------

// Volumen ocupado por un hito (para que nubes y cordones no lo atraviesen)
interface Block { x: number; z: number; r: number; y0: number; y1: number }

interface Extra {
    key: string
    geo: THREE.BufferGeometry
    mat: THREE.ShaderMaterial
    order: number
    role?: 'birds' | 'cranes'
}

interface Spec {
    seaY: number
    look: Pick<TerrainLook, 'sun' | 'sky' | 'ground' | 'haze' | 'hazeNear' | 'hazeFar' | 'hazeMax' | 'low' | 'lowMax'> & { lowSpan: number }
    sea: { lit: string; shade: string; glow: string; glowDeg: number; glowPow: number; gap: number; hot?: [number, number, number, number]; hotColor?: string }
    puffs: { lit: string; shade: string; alpha: number; count: number }
    clouds: {
        top: string; mid: string; bottom: string
        near: number; far: number
        nearR: [number, number]; nearY: [number, number]
        farR: [number, number]; farY: [number, number]
        size: [number, number]
    }
    build: (ctx: Ctx) => void
}

interface Ctx {
    fb: FacetBuilder
    rand: Rand
    tpl: Templates
    time: TimeUniform
    blocks: Block[]
    extras: Extra[]
    spec: Spec
}

const BASE_Y = -14 // pie de todas las montañas (queda escondido bajo el mar de nubes)

// Pintura de roca: dos tonos al azar por cara + nieve opcional sobre snowLine
function rockPaint(rock: string, dark: string, snow?: string, snowLine = 0.8) {
    const a = hex(rock)
    const b = hex(dark)
    const s = snow ? hex(snow) : null
    return (t: number, _n: THREE.Vector3, r: Rand) => {
        if (s && t > snowLine + (r() - 0.5) * 0.12) return vary(s, r, 0.05)
        return vary(r() < 0.35 ? b : a, r, 0.1)
    }
}

// ángulo (en el plano xz) desde un punto hacia el centro de la isla
function towardOrigin(x: number, z: number) {
    return Math.atan2(-z, -x)
}
// rotación Y para que el +Z local mire hacia el centro
function faceOrigin(x: number, z: number) {
    return Math.atan2(-x, -z)
}

function hitsBlock(blocks: Block[], x: number, z: number, r: number, y0: number, y1: number) {
    return blocks.some(b => y1 > b.y0 && y0 < b.y1 && Math.hypot(x - b.x, z - b.z) < b.r + r)
}

// Recorre una cresta poniendo cosas (bambú, pinos) cada `step` grados, salteando lo hundido
function alongRidge(ridge: Ridge, rand: Rand, arc: number, step: number, minY: number, put: (p: V3) => void) {
    for (let deg = -arc; deg <= arc; deg += step * (0.6 + rand() * 0.8)) {
        const p = ridge.at(deg + (rand() - 0.5) * step, 0.03 + rand() * 0.12)
        if (p[1] > minY) put(p)
    }
}

// Recorrido de la cámara (azimut ±70°, distancia 9.5–14.5): nada voluminoso cerca
function nearCameraPath(x: number, z: number, margin: number) {
    for (let az = -70; az <= 70; az += 10) {
        const a = THREE.MathUtils.degToRad(az)
        for (const d of [9.5, 14.5]) {
            const r = d * Math.cos(0.36)
            if (Math.hypot(x - Math.sin(a) * r, z - Math.cos(a) * r) < margin) return true
        }
    }
    return false
}

// ---------- escenarios ----------

function buildSunrise(ctx: Ctx) {
    const { fb, rand, tpl, blocks, extras, time, spec } = ctx

    // Fuji: cono cóncavo nevado, detrás y un poco a la izquierda (el sol asoma a su lado)
    const [fx, fz] = polar(-9, 52)
    const fuji = { x: fx, z: fz, baseY: BASE_Y, topY: 7, radius: 20, profile: 1.6, crater: 1.3 }
    const snow = hex('#fff2ec')
    const snowShade = hex('#f2d2d6')
    const rockA = hex('#6a3c58')
    const rockB = hex('#55304c')
    addPeak(fb, rand, {
        ...fuji, seg: 13, rings: 7, jitter: 0.07, craterColor: hex('#e8cfd4'), craterGlow: 0, fx: { haze: 0.45 },
        color: (t, n, r) => {
            const line = 0.64 + (r() - 0.5) * 0.12
            if (t > line || (t > 0.47 && r() < 0.28)) return n.y > 0.55 ? snow : snowShade
            return vary(t < 0.4 ? rockB : rockA, r, 0.08)
        },
    })
    blocks.push({ x: fx, z: fz, r: 13, y0: BASE_Y, y1: 8 })

    // tres cordones en capas: más lejos = más alto, más claro y más brumoso
    addRidge(fb, rand, { R: 32, depth: 10, footY: -13, top: [-7.5, -3.2], seg: 110, freq: 9, sharp: 1.3, color: rockPaint('#4c2c4a', '#3e2440') })
    addRidge(fb, rand, {
        R: 46, depth: 12, footY: -13, top: [-5, 0.5], seg: 120, freq: 11, sharp: 1.4, gaps: [[-9, 16]],
        color: rockPaint('#6e3e5c', '#5e3450', '#ffd6cc', 0.85),
    })
    addRidge(fb, rand, { R: 62, depth: 14, footY: -13, top: [-3, 4], seg: 130, freq: 13, sharp: 1.6, color: rockPaint('#8c4c66', '#7a4260', '#ffe0d4', 0.72) })

    // islote con cerezo y torii
    const [ix, iz] = polar(24, 28)
    const ph1 = 0.8
    const top1 = addIslet(fb, rand, ix, -0.5, iz, 2.2, 4.5, hex('#5a4a5e'), hex('#6b8f4e'), ph1)
    const bob1 = { bob: 1, phase: ph1 }
    fb.addGeometry(tpl.box, new THREE.Matrix4().compose(
        new THREE.Vector3(ix + 0.3, top1 + 0.6, iz), new THREE.Quaternion(), new THREE.Vector3(0.18, 1.2, 0.18),
    ), hex('#4a2e26'), bob1)
    for (let i = 0; i < 4; i++) {
        const r = 0.55 + rand() * 0.3
        fb.addGeometry(tpl.ico, new THREE.Matrix4().compose(
            new THREE.Vector3(ix + 0.3 + (rand() - 0.5) * 1.1, top1 + 1.3 + rand() * 0.6, iz + (rand() - 0.5) * 0.9),
            new THREE.Quaternion(), new THREE.Vector3(r, r * 0.85, r),
        ), vary(hex('#ffa6c8'), rand, 0.1), bob1)
    }
    addTorii(fb, tpl, ix - 1.0, top1, iz + 0.5, 0.9, faceOrigin(ix, iz), hex('#d8402a'), bob1)
    blocks.push({ x: ix, z: iz, r: 3.5, y0: -6, y1: 3.5 })

    // islote chico con pino
    const [jx, jz] = polar(-34, 23)
    const ph2 = 2.6
    const top2 = addIslet(fb, rand, jx, -2.5, jz, 1.5, 3.5, hex('#5a4a5e'), hex('#6b8f4e'), ph2)
    addPine(fb, tpl, jx, top2 - 0.05, jz, 1.8, hex('#2c5a3a'), { bob: 1, phase: ph2 })
    blocks.push({ x: jx, z: jz, r: 2.6, y0: -7, y1: 0.5 })

    // bandada en V que cruza el amanecer
    const birds: Flyer[] = [{ offset: [0, 0, 0], phase: 0 }]
    for (let i = 1; i <= 4; i++) {
        for (const s of [-1, 1]) {
            birds.push({ offset: [-i * 1.25, s * i * 0.42 + (rand() - 0.5) * 0.2, s * i * 0.7], phase: rand() * 6.28 })
        }
    }
    extras.push({
        key: 'birds', role: 'birds', order: -6.4,
        geo: buildFlyers(birds, 'bird', '#2a1428'),
        mat: makeFlyerMaterial({ scale: 0.55, flap: 7.5, glide: 0.4, haze: spec.look.haze, hazeK: 0.3 }, time),
    })
}

function buildBambooNight(ctx: Ctx) {
    const { fb, rand, tpl, blocks, extras, time } = ctx

    // colina de la aldea (a la izquierda; la luna queda a la derecha)
    const [vx, vz] = polar(-11, 46)
    const village: PeakInfo = { x: vx, z: vz, baseY: BASE_Y, topY: 3, radius: 15, profile: 0.55 }
    addPeak(fb, rand, { ...village, seg: 11, rings: 5, jitter: 0.08, fx: { haze: 0.6 }, color: rockPaint('#183c3a', '#143432') })
    blocks.push({ x: vx, z: vz, r: 10, y0: BASE_Y, y1: 6 })

    // lomas redondeadas en capas (se hunden frente a la aldea)
    const near = addRidge(fb, rand, {
        R: 31, depth: 10, footY: -13.5, top: [-6.5, -2.5], seg: 100, freq: 8, sharp: 0.8, gaps: [[-11, 14]],
        color: rockPaint('#0f2824', '#0c201d'),
    })
    const mid = addRidge(fb, rand, {
        R: 44, depth: 12, footY: -13.5, top: [-4.5, 0], seg: 110, freq: 10, sharp: 0.9, gaps: [[-11, 17]],
        color: rockPaint('#14323a', '#112a32'),
    })
    addRidge(fb, rand, { R: 60, depth: 14, footY: -13.5, top: [-3, 3], seg: 120, freq: 12, sharp: 1, color: rockPaint('#1d4254', '#193a4a') })

    // bambú en silueta sobre las crestas
    const stalk = hex('#0a1a14')
    const leaf = hex('#0e2419')
    const clump = (p: V3, n: number, h: number) => {
        for (let i = 0; i < n; i++) {
            addBamboo(fb, rand, p[0] + (rand() - 0.5) * 0.9, p[1] - 0.25, p[2] + (rand() - 0.5) * 0.9, h * (0.7 + rand() * 0.5), stalk, leaf)
        }
    }
    alongRidge(near, rand, 115, 2.6, -5.5, p => clump(p, 3, 3.2))
    alongRidge(mid, rand, 100, 3.4, -4, p => clump(p, 2, 2.4))

    // aldea: casitas con ventanas encendidas, senderos de faroles y una pagoda arriba
    const lights: Bill[] = []
    const warm = hex('#ffb24e')
    const glowWarm = hex('#ff9a3a')
    const addLight = (p: V3, big: number) => {
        const seed = rand()
        lights.push({ p, w: 0.42, h: 0.42, color: warm, alpha: 1, seed, motion: [3, 2 + rand() * 2.5, 0, 0] })
        lights.push({ p, w: big, h: big, color: glowWarm, alpha: 0.32, seed, motion: [3, 1.5, 0, 0] })
    }
    const face = towardOrigin(vx, vz)
    for (let i = 0; i < 16; i++) {
        const a = face + (rand() - 0.5) * 2.1
        const t = 0.6 + rand() * 0.3
        const [x, y, z] = onPeak(village, a, t, 0.93)
        const s = 0.55 + rand() * 0.3
        const lit = rand() < 0.8
        addHouse(fb, tpl, x, y - 0.12, z, s, faceOrigin(x, z), hex('#1c2c30'), hex('#0c1418'), lit ? warm : null, rand() * 6)
        if (lit) {
            const k = 0.55 * s
            addLight([x + Math.sin(faceOrigin(x, z)) * k, y + s * 0.3, z + Math.cos(faceOrigin(x, z)) * k], 1.4)
        }
    }
    // senderos de faroles en zigzag
    for (let path = 0; path < 2; path++) {
        const a0 = face + (path ? 0.55 : -0.5)
        for (let k = 0; k < 8; k++) {
            const t = 0.55 + k * 0.05
            const a = a0 + Math.sin(k * 1.3 + path) * 0.18
            const [x, y, z] = onPeak(village, a, t, 1.0)
            addLight([x, y + 0.25, z], 1.1)
        }
    }
    const [px, py, pz] = onPeak(village, face, 0.97, 0.2)
    addPagoda(fb, tpl, px, py - 0.25, pz, 1.4, faceOrigin(px, pz), hex('#16242a'), hex('#0a1216'), { tiers: 3, glow: warm })
    addLight([px + Math.sin(faceOrigin(px, pz)) * 0.6, py + 0.25, pz + Math.cos(faceOrigin(px, pz)) * 0.6], 2.4)

    extras.push({
        key: 'village-lights', order: -6.5, geo: buildBillboards(lights),
        mat: makeBillboardMaterial({ additive: true }, time),
    })

    // bandas de niebla que se deslizan entre las lomas
    const mist: Bill[] = []
    for (let i = 0; i < 13; i++) {
        const [x, z] = polar(-85 + rand() * 170, 21 + rand() * 30)
        const w = 8 + rand() * 9
        mist.push({
            p: [x, -5.5 + rand() * 4, z], w, h: 0.9 + rand() * 1.1, color: vary(hex('#6a9cc0'), rand, 0.1),
            alpha: 0.16 + rand() * 0.12, seed: rand(), motion: [0, 3 + rand() * 3, 0.03 + rand() * 0.03, 0],
        })
    }
    extras.push({
        key: 'mist', order: -6.9, geo: buildBillboards(mist),
        mat: makeBillboardMaterial({ lumpy: 0.8 }, time),
    })
}

function buildTempleFire(ctx: Ctx) {
    const { fb, rand, tpl, blocks, extras, time, spec } = ctx

    // volcán activo detrás, un poco a la derecha
    const [vx, vz] = polar(10, 56)
    const topY = 3
    const volcano = { x: vx, z: vz, baseY: BASE_Y, topY, radius: 20, profile: 1.25, crater: 2.8 }
    const basalt = hex('#2c1410')
    const basaltDark = hex('#1c0c0a')
    const rim = hex('#4e2418')
    addPeak(fb, rand, {
        ...volcano, seg: 13, rings: 6, jitter: 0.07, craterColor: hex('#ff7a22'), fx: { haze: 0.5 },
        color: (t, _n, r) => (t > 0.84 ? vary(rim, r, 0.1) : vary(r() < 0.3 ? basaltDark : basalt, r, 0.12)),
    })
    blocks.push({ x: vx, z: vz, r: 14, y0: BASE_Y, y1: topY + 20 })

    // ríos de lava que bajan por la cara que mira a la isla
    const lava = [hex('#ffc44a'), hex('#ff6a14'), hex('#b8260a')]
    const face = towardOrigin(vx, vz)
    const glowBills: Bill[] = []
    for (let s = 0; s < 4; s++) {
        const a0 = face + (s - 1.5) * 0.42 + (rand() - 0.5) * 0.25
        const tEnd = 0.42 + rand() * 0.3
        const width = 0.12 + rand() * 0.1
        const phase = rand() * 6
        const segs = 12
        let prev: [V3, V3] | null = null
        for (let k = 0; k <= segs; k++) {
            const f = k / segs
            const t = 0.97 - (0.97 - tEnd) * f
            const a = a0 + Math.sin(k * 0.9 + phase) * 0.08
            const y = BASE_Y + (topY - BASE_Y) * t
            const r = peakRadiusAt(volcano, y) * 1.09 + 0.25
            const cx = vx + Math.cos(a) * r
            const cz = vz + Math.sin(a) * r
            const w = width * (0.7 + 0.6 * f)
            const L: V3 = [cx + Math.sin(a) * w, y, cz - Math.cos(a) * w]
            const R: V3 = [cx - Math.sin(a) * w, y, cz + Math.cos(a) * w]
            if (prev) {
                const c = f < 0.5 ? lava[0].clone().lerp(lava[1], f * 2) : lava[1].clone().lerp(lava[2], (f - 0.5) * 2)
                fb.quad(prev[0], prev[1], R, L, c, { glow: 1, phase }, [vx, y - 10, vz])
            }
            if (k === Math.round(segs * 0.45)) {
                glowBills.push({ p: [cx, y + 0.4, cz], w: 2.2, h: 1.3, color: hex('#ff4a10'), alpha: 0.32, seed: rand(), motion: [3, 1.1, 0, 0] })
            }
            prev = [L, R]
        }
    }

    // crestas dentadas de basalto
    addRidge(fb, rand, { R: 36, depth: 10, footY: -13, top: [-7.5, -3.5], seg: 120, freq: 12, sharp: 1.8, jitter: 0.5, color: rockPaint('#1e0c0a', '#160806') })
    addRidge(fb, rand, {
        R: 50, depth: 12, footY: -13, top: [-5, 0], seg: 130, freq: 14, sharp: 1.8, jitter: 0.5, gaps: [[10, 20]],
        color: rockPaint('#2e120e', '#240e0a'),
    })
    addRidge(fb, rand, { R: 64, depth: 12, footY: -13, top: [-3, 4], seg: 140, freq: 16, sharp: 2, jitter: 0.5, color: rockPaint('#44180f', '#3a140c') })

    // pagodas en ruinas sobre rocas flotantes
    const rock = hex('#3a2420')
    const scorched = hex('#4a2c1e')
    const wall = hex('#26100c')
    const roof = hex('#170806')
    const islets: { deg: number; R: number; y: number; r: number; depth: number; ph: number; make: (x: number, y: number, z: number, ph: number) => void }[] = [
        {
            deg: -20, R: 30, y: 0.6, r: 2.6, depth: 5.5, ph: 0.7,
            make: (x, y, z, ph) => addPagoda(fb, tpl, x, y, z, 1.5, faceOrigin(x, z) + 0.4, wall, roof, { tiers: 3, ruined: true, tilt: 0.1, fx: { bob: 1, phase: ph } }),
        },
        {
            deg: 36, R: 31, y: -1.5, r: 2.1, depth: 4.5, ph: 2.3,
            make: (x, y, z, ph) => addPagoda(fb, tpl, x, y, z, 1.2, faceOrigin(x, z) - 0.3, wall, roof, { tiers: 2, ruined: true, tilt: -0.12, fx: { bob: 1, phase: ph } }),
        },
        {
            deg: -46, R: 25, y: -3, r: 1.4, depth: 3.2, ph: 4.1,
            make: (x, y, z, ph) => addTorii(fb, tpl, x, y, z, 1.3, faceOrigin(x, z), hex('#2a0e0a'), { bob: 1, phase: ph }, true),
        },
    ]
    for (const it of islets) {
        const [x, z] = polar(it.deg, it.R)
        const top = addIslet(fb, rand, x, it.y, z, it.r, it.depth, rock, scorched, it.ph)
        it.make(x, top, z, it.ph)
        blocks.push({ x, z, r: it.r + 1.2, y0: it.y - it.depth - 0.5, y1: it.y + 3.5 })
    }

    // columna de humo que sale del cráter y el viento tumba hacia la derecha
    const smoke: Bill[] = []
    const n = 26
    for (let i = 0; i < n; i++) {
        smoke.push({
            p: [vx + (rand() - 0.5) * 1.6, topY + 0.3, vz + (rand() - 0.5) * 1.6],
            w: 3 + rand() * 1.2, h: 2.4 + rand() * 0.8, color: vary(hex('#2a1c1a'), rand, 0.15),
            alpha: 0.6, seed: i / n + rand() * 0.01, motion: [1, 5 + rand() * 1.5, 24 + rand() * 6, 26],
        })
    }
    extras.push({
        key: 'smoke', order: -6.8, geo: buildBillboards(smoke),
        mat: makeBillboardMaterial({ lumpy: 1, hot: hex('#ff6a2a'), haze: spec.look.haze, hazeNear: 20, hazeFar: 80, hazeMax: 0.35 }, time),
    })

    // resplandor del cráter + chispas que saltan
    glowBills.push({ p: [vx, topY + 1.2, vz], w: 7, h: 4.2, color: hex('#ff5a1a'), alpha: 0.75, seed: 0.3, motion: [3, 1.3, 0, 0] })
    glowBills.push({ p: [vx, topY + 2.5, vz], w: 15, h: 8, color: hex('#ff3a0a'), alpha: 0.25, seed: 0.6, motion: [3, 0.8, 0, 0] })
    for (let i = 0; i < 18; i++) {
        glowBills.push({
            p: [vx + (rand() - 0.5) * 1.2, topY + 0.2, vz + (rand() - 0.5) * 1.2], w: 0.22, h: 0.22,
            color: hex('#ffc060'), alpha: 1, seed: rand(), motion: [2, 1.2 + rand() * 1.8, 6 + rand() * 3, 1.6 + rand() * 1.2],
        })
    }
    extras.push({
        key: 'lava-glow', order: -6.5, geo: buildBillboards(glowBills),
        mat: makeBillboardMaterial({ additive: true }, time),
    })
}

function buildStarryNight(ctx: Ctx) {
    const { fb, rand, tpl, blocks, extras, time } = ctx

    const near = addRidge(fb, rand, { R: 31, depth: 10, footY: -13.5, top: [-6.5, -2.5], seg: 100, freq: 8, sharp: 0.9, color: rockPaint('#0d1324', '#0a0f1e') })
    const mid = addRidge(fb, rand, { R: 45, depth: 12, footY: -13.5, top: [-4.5, 0], seg: 110, freq: 10, sharp: 1, color: rockPaint('#151d36', '#111830') })
    addRidge(fb, rand, { R: 60, depth: 14, footY: -13.5, top: [-2.5, 4], seg: 130, freq: 13, sharp: 1.4, color: rockPaint('#1e2848', '#1a2240', '#7684b4', 0.75) })

    // bosque de pinos en silueta sobre las crestas
    const pine = hex('#070b16')
    alongRidge(near, rand, 125, 1.1, -6, p => addPine(fb, tpl, p[0], p[1] - 0.15, p[2], 1.1 + rand() * 1.0, pine))
    alongRidge(mid, rand, 110, 1.4, -4.5, p => addPine(fb, tpl, p[0], p[1] - 0.15, p[2], 0.9 + rand() * 0.8, pine))

    // santuario chiquito en un islote, con su farol encendido
    const [sx, sz] = polar(-17, 26)
    const ph = 1.3
    const bob = { bob: 1, phase: ph }
    const top = addIslet(fb, rand, sx, -1.2, sz, 2.0, 4.2, hex('#2e3346'), hex('#2a3e4a'), ph)
    const rot = faceOrigin(sx, sz)
    addHouse(fb, tpl, sx + 0.35, top, sz - 0.2, 0.95, rot, hex('#3a2c28'), hex('#121626'), hex('#ffb860'), 0, bob)
    addTorii(fb, tpl, sx - 0.9, top, sz + 0.9, 0.85, rot, hex('#a8322a'), bob)
    const wx = sx + 0.35 + Math.sin(rot) * 0.55 + Math.cos(rot) * 0.19
    const wz = sz - 0.2 + Math.cos(rot) * 0.55 - Math.sin(rot) * 0.19
    blocks.push({ x: sx, z: sz, r: 3.3, y0: -6, y1: 2.5 })

    extras.push({
        key: 'shrine-glow', order: -6.5,
        geo: buildBillboards([
            { p: [wx, top + 0.3, wz], w: 0.3, h: 0.3, color: hex('#ffc070'), alpha: 1, seed: 0.2, motion: [3, 2.2, ph, 1] },
            { p: [wx, top + 0.3, wz], w: 1.6, h: 1.6, color: hex('#ff9a40'), alpha: 0.3, seed: 0.5, motion: [3, 1.4, ph, 1] },
        ]),
        mat: makeBillboardMaterial({ additive: true }, time),
    })

    // vía láctea baja sobre el horizonte y estrellas fugaces cada pocos segundos
    extras.push({ key: 'milky-way', order: -8.8, geo: buildMilkyWay(-12, 13, 0.16, 74), mat: makeMilkyWayMaterial(1.5) })
    extras.push({ key: 'meteors', order: -8.7, geo: buildMeteors([13, 17.5, 23]), mat: makeMeteorMaterial(time) })
}

function buildDawnMist(ctx: Ctx) {
    const { fb, rand, tpl, blocks, extras, time } = ctx

    const colors = { rock: hex('#8c8498'), dark: hex('#6c6680'), cap: hex('#6a8c64') }
    const pineCol = hex('#3e5c48')
    const pillars: { x: number; z: number; r: number }[] = []
    const tops: { x: number; y: number; z: number; r: number }[] = []
    const make = (x: number, z: number, top: number, r: number, pines = true) => {
        const info = addPillar(fb, rand, x, z, BASE_Y, top, r, colors)
        pillars.push({ x, z, r })
        tops.push(info)
        blocks.push({ x, z, r: r * 1.5, y0: BASE_Y, y1: top + 2.5 })
        if (pines) {
            const n = 1 + Math.floor(rand() * 3)
            for (let i = 0; i < n; i++) {
                const a = rand() * Math.PI * 2
                const d = rand() * info.r * 0.55
                addPine(fb, tpl, info.x + Math.cos(a) * d, info.y + 0.05, info.z + Math.sin(a) * d, (0.7 + rand() * 0.7) * Math.min(1.4, 0.6 + r * 0.3), pineCol)
            }
        }
        return info
    }

    // pilares especiales: con pagoda, y dos unidos por un puente colgante
    const [ax, az] = polar(14, 36)
    const pagodaTop = make(ax, az, 2.5, 3.0, false)
    addPagoda(fb, tpl, pagodaTop.x, pagodaTop.y + 0.15, pagodaTop.z, 1.5, faceOrigin(ax, az), hex('#8a5652'), hex('#4c4656'))
    addPine(fb, tpl, pagodaTop.x - 1.6, pagodaTop.y, pagodaTop.z + 0.6, 1.3, pineCol)
    const [bx, bz] = polar(-27, 27)
    const [cx, cz] = polar(-13, 31)
    const b1 = make(bx, bz, 2.2, 2.0)
    const b2 = make(cx, cz, 3.0, 2.2)
    // puente colgante: tablones que se comban
    const plank = hex('#5a4a44')
    const segs = 16
    let prev: [V3, V3] | null = null
    const dx = b2.x - b1.x
    const dz = b2.z - b1.z
    const len = Math.hypot(dx, dz)
    const px = -dz / len * 0.22
    const pz = dx / len * 0.22
    for (let k = 0; k <= segs; k++) {
        const f = k / segs
        const x = b1.x + dx * f
        const z = b1.z + dz * f
        const y = b1.y + (b2.y - b1.y) * f + 0.15 - Math.sin(f * Math.PI) * 1.3
        const L: V3 = [x + px, y, z + pz]
        const R: V3 = [x - px, y, z - pz]
        if (prev) fb.quad(prev[0], prev[1], R, L, plank)
        prev = [L, R]
    }

    // resto de los pilares, más densos detrás de la isla
    let guard = 0
    while (pillars.length < 30 && guard++ < 400) {
        const u = rand() * 2 - 1
        const deg = Math.sign(u) * Math.pow(Math.abs(u), 1.4) * 160
        const R = 23 + rand() * 36
        const [x, z] = polar(deg, R)
        const k = (R - 23) / 36
        const r = 1.2 + k * 2.2 + rand() * 0.6
        if (pillars.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r + 3)) continue
        if (nearCameraPath(x, z, r + 5)) continue
        const top = R < 32 ? -1 + rand() * 4.5 : R < 46 ? 1 + rand() * 5 : 2 + rand() * 7
        make(x, z, top, r)
    }

    // cordón pálido en el horizonte, casi disuelto en la bruma
    addRidge(fb, rand, { R: 68, depth: 10, footY: -12, top: [-5, 1], seg: 110, freq: 10, sharp: 1.2, color: rockPaint('#8a8498', '#7a7488') })

    // bancos de niebla entre los pilares
    const mist: Bill[] = []
    for (let i = 0; i < 14; i++) {
        const [x, z] = polar(-90 + rand() * 180, 20 + rand() * 36)
        const w = 9 + rand() * 11
        mist.push({
            p: [x, -5 + rand() * 5, z], w, h: 1.4 + rand() * 1.6, color: vary(hex('#f4eef4'), rand, 0.04),
            alpha: 0.26 + rand() * 0.16, seed: rand(), motion: [0, 3 + rand() * 4, 0.025 + rand() * 0.03, 0],
        })
    }
    extras.push({
        key: 'mist', order: -6.9, geo: buildBillboards(mist),
        mat: makeBillboardMaterial({ lumpy: 0.9, shadeBottom: 0.3 }, time),
    })

    // grullas blancas planeando en fila alrededor de la isla
    const cranes: Flyer[] = []
    for (let i = 0; i < 4; i++) {
        const a = -i * 0.09
        const R = 20 + (i % 2) * 1.4
        cranes.push({ offset: [Math.cos(a) * R, 3 + i * 0.35 + rand() * 0.2, Math.sin(a) * R], phase: i * 1.7 + rand() })
    }
    extras.push({
        key: 'cranes', role: 'cranes', order: -6.4, geo: buildFlyers(cranes, 'crane'),
        mat: makeFlyerMaterial({ scale: 1.1, flap: 2.2, glide: 1, haze: ctx.spec.look.haze, hazeK: 0.06 }, time),
    })
}

const SPECS: Record<BgVariant, Spec> = {
    sunrise: {
        seaY: -8.5,
        look: {
            sun: lin(0.62, 0.4, 0.27), sky: lin(0.8, 0.6, 0.64), ground: lin(0.36, 0.24, 0.34),
            haze: mixHex('#e8823a', '#f6b0a0', 0.3), hazeNear: 10, hazeFar: 76, hazeMax: 0.9,
            low: hex('#f2b8a2'), lowMax: 0.65, lowSpan: 4,
        },
        sea: { lit: '#ffcab2', shade: '#9a5474', glow: '#ffb070', glowDeg: -5, glowPow: 6, gap: 0.6 },
        puffs: { lit: '#ffd6c2', shade: '#c47a90', alpha: 0.55, count: 38 },
        clouds: {
            top: '#ffdcc8', mid: '#f4a69c', bottom: '#b8667e', near: 4, far: 5,
            nearR: [16, 28], nearY: [-4, 2], farR: [38, 58], farY: [3.5, 8], size: [0.8, 1.4],
        },
        build: buildSunrise,
    },
    bamboo_night: {
        seaY: -9,
        look: {
            sun: lin(0.28, 0.38, 0.5), sky: lin(0.3, 0.42, 0.52), ground: lin(0.08, 0.12, 0.14),
            haze: mixHex('#1f5568', '#10283a', 0.3), hazeNear: 10, hazeFar: 72, hazeMax: 0.9,
            low: hex('#2c4c68'), lowMax: 0.6, lowSpan: 4,
        },
        sea: { lit: '#3c6488', shade: '#0a1526', glow: '#9cc8ec', glowDeg: 6, glowPow: 18, gap: 0.55 },
        puffs: { lit: '#587c9e', shade: '#1e3450', alpha: 0.4, count: 30 },
        clouds: {
            top: '#5a7898', mid: '#36506e', bottom: '#1a2a40', near: 3, far: 3,
            nearR: [16, 28], nearY: [-4, 1.5], farR: [38, 56], farY: [4, 8], size: [0.8, 1.3],
        },
        build: buildBambooNight,
    },
    temple_fire: {
        seaY: -8.5,
        look: {
            sun: lin(0.7, 0.32, 0.16), sky: lin(0.62, 0.32, 0.22), ground: lin(0.22, 0.07, 0.05),
            haze: mixHex('#c73e1d', '#3a0e08', 0.3), hazeNear: 10, hazeFar: 72, hazeMax: 0.86,
            low: hex('#7a2816'), lowMax: 0.65, lowSpan: 4,
        },
        sea: { lit: '#8e3c28', shade: '#240604', glow: '#ff6a2a', glowDeg: 10, glowPow: 5, gap: 0.6, hot: [9.72, -55.15, 30, 0.9], hotColor: '#ff4a10' },
        puffs: { lit: '#84321f', shade: '#30100a', alpha: 0.5, count: 32 },
        clouds: {
            top: '#6e2c22', mid: '#4c1a16', bottom: '#d4521e', near: 4, far: 4,
            nearR: [16, 28], nearY: [-4, 2], farR: [38, 58], farY: [4, 8], size: [0.8, 1.4],
        },
        build: buildTempleFire,
    },
    starry_night: {
        seaY: -9,
        look: {
            sun: lin(0.24, 0.28, 0.46), sky: lin(0.26, 0.3, 0.48), ground: lin(0.06, 0.07, 0.12),
            haze: mixHex('#1a2340', '#0a0f24', 0.15), hazeNear: 10, hazeFar: 72, hazeMax: 0.88,
            low: hex('#1c2850'), lowMax: 0.6, lowSpan: 4,
        },
        sea: { lit: '#30406e', shade: '#050918', glow: '#a8b8ff', glowDeg: 6, glowPow: 16, gap: 0.5 },
        puffs: { lit: '#3c4a7a', shade: '#141c38', alpha: 0.4, count: 28 },
        clouds: {
            top: '#46558a', mid: '#2c3860', bottom: '#151d3a', near: 3, far: 3,
            nearR: [16, 28], nearY: [-4, 1], farR: [38, 56], farY: [4, 8], size: [0.8, 1.2],
        },
        build: buildStarryNight,
    },
    dawn_mist: {
        seaY: -8,
        look: {
            sun: lin(0.55, 0.5, 0.45), sky: lin(0.85, 0.8, 0.88), ground: lin(0.46, 0.42, 0.52),
            haze: mixHex('#d8c8c8', '#c8bccc', 0.3), hazeNear: 6, hazeFar: 66, hazeMax: 0.93,
            low: hex('#ece4ec'), lowMax: 0.85, lowSpan: 7,
        },
        sea: { lit: '#f6f0f4', shade: '#b4a8c0', glow: '#fff0d8', glowDeg: -5, glowPow: 5, gap: 0.82 },
        puffs: { lit: '#f8f2f6', shade: '#c4b8d0', alpha: 0.6, count: 40 },
        clouds: {
            top: '#ffffff', mid: '#eee8f2', bottom: '#c8bed4', near: 5, far: 4,
            nearR: [13, 19], nearY: [-4, 1.5], farR: [38, 58], farY: [5, 9], size: [0.8, 1.4],
        },
        build: buildDawnMist,
    },
}

// ---------- armado común ----------

interface Built {
    seaY: number
    terrain: THREE.BufferGeometry
    terrainMat: THREE.ShaderMaterial
    clouds: THREE.BufferGeometry
    cloudMat: THREE.ShaderMaterial
    sea: THREE.BufferGeometry
    seaMat: THREE.ShaderMaterial
    extras: Extra[]
}

function placeClouds(ctx: Ctx, fb: FacetBuilder) {
    const { rand, tpl, blocks, spec } = ctx
    const c = spec.clouds
    const colors = { top: hex(c.top), mid: hex(c.mid), bottom: hex(c.bottom) }
    const placed: { x: number; z: number; y: number; s: number }[] = []
    const place = (count: number, rr: [number, number], yy: [number, number], arc: number, mul: number) => {
        let made = 0
        let guard = 0
        while (made < count && guard++ < count * 60) {
            const deg = (rand() * 2 - 1) * arc
            const R = rr[0] + rand() * (rr[1] - rr[0])
            const y = yy[0] + rand() * (yy[1] - yy[0])
            const size = (c.size[0] + rand() * (c.size[1] - c.size[0])) * mul
            const reach = size * 2.3
            // la deriva lateral es de ±7°: chequeo en los extremos también
            const hit = [-8, 0, 8].some(d => {
                const [x, z] = polar(deg + d, R)
                return hitsBlock(blocks, x, z, reach, y - size * 0.35, y + size * 1.2)
            })
            if (hit) continue
            const [x, z] = polar(deg, R)
            if (nearCameraPath(x, z, reach + 4)) continue
            if (placed.some(p => Math.hypot(p.x - x, p.z - z) < (p.s + size) * 2.4 && Math.abs(p.y - y) < 3)) continue
            addCloud(fb, rand, tpl, x, y, z, size, THREE.MathUtils.degToRad(deg), colors)
            placed.push({ x, z, y, s: size })
            made++
        }
    }
    place(c.near, c.nearR, c.nearY, 88, 1)
    place(c.far, c.farR, c.farY, 75, 1.5)
}

function seaPuffs(ctx: Ctx): Bill[] {
    const { rand, spec } = ctx
    const lit = hex(spec.puffs.lit)
    const shade = hex(spec.puffs.shade)
    const out: Bill[] = []
    let guard = 0
    while (out.length < spec.puffs.count && guard++ < 400) {
        const deg = rand() * 360 - 180
        const R = 9 + Math.pow(rand(), 1.3) * 58
        const [x, z] = polar(deg, R)
        if (z > 2 && R < 22) continue // nada gigante entre la cámara y la isla
        const w = 2.5 + R * 0.2 + rand() * 2
        out.push({
            p: [x, spec.seaY + 0.4 + rand() * 0.9, z], w, h: w * 0.38,
            color: lit.clone().lerp(shade, rand() * 0.6), alpha: spec.puffs.alpha * (0.7 + rand() * 0.3),
            seed: rand(), motion: [0, 1.2 + rand(), 0.04 + rand() * 0.04, 0],
        })
    }
    return out
}

function hashVariant(v: string) {
    let h = 7
    for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) >>> 0
    return h
}

function build(variant: BgVariant, theme: SceneTheme): Built {
    const spec = SPECS[variant]
    const time: TimeUniform = { value: 0 }
    const tpl = makeTemplates()
    const ctx: Ctx = {
        fb: new FacetBuilder(), rand: makeRandom(hashVariant(variant)), tpl, time,
        blocks: [], extras: [], spec,
    }
    spec.build(ctx)
    const cloudFb = new FacetBuilder()
    placeClouds(ctx, cloudFb)

    const look: TerrainLook = {
        ...spec.look,
        lightDir: new THREE.Vector3(...theme.keyPosition),
        lowY0: spec.seaY,
        lowY1: spec.seaY + spec.look.lowSpan,
    }
    const terrainMat = makeTerrainMaterial(look, time)
    // nubes: sombras más claras y apenas tapadas por la niebla baja
    const cloudMat = makeTerrainMaterial({
        ...look,
        sky: look.sky.clone().multiplyScalar(1.2),
        ground: look.ground.clone().lerp(look.sky, 0.45),
        lowMax: look.lowMax * 0.6,
    }, time)

    const glowDir = polar(spec.sea.glowDeg, 1)
    const seaMat = makeSeaMaterial({
        lit: hex(spec.sea.lit), shade: hex(spec.sea.shade), haze: spec.look.haze,
        glow: hex(spec.sea.glow), glowDir: new THREE.Vector2(glowDir[0], glowDir[1]), glowPow: spec.sea.glowPow,
        gap: spec.sea.gap, hot: spec.sea.hot, hotColor: spec.sea.hotColor ? hex(spec.sea.hotColor) : undefined,
        hazeNear: 16, hazeFar: 70,
    }, time)
    const sea = new THREE.CircleGeometry(74, 96)
    sea.rotateX(-Math.PI / 2)

    ctx.extras.push({
        key: 'sea-puffs', order: -7.2, geo: buildBillboards(seaPuffs(ctx)),
        mat: makeBillboardMaterial({ lumpy: 0.8, shadeBottom: 0.6, haze: spec.look.haze, hazeNear: 16, hazeFar: 72, hazeMax: 0.85 }, time),
    })

    for (const g of Object.values(tpl)) g.dispose()

    return {
        seaY: spec.seaY,
        terrain: ctx.fb.build(),
        terrainMat,
        clouds: cloudFb.build(),
        cloudMat,
        sea,
        seaMat,
        extras: ctx.extras,
    }
}

// recorrido de la bandada: cruza de izquierda a derecha detrás de la isla
const FLOCK_PERIOD = 64

function LandscapeScene({ variant, theme, grade = null }: LandscapeProps) {
    const b = useMemo(() => {
        const built = build(variant, theme)
        if (grade) applyGrade(built, grade)
        return built
    }, [variant, theme, grade])

    useEffect(() => () => {
        b.terrain.dispose()
        b.terrainMat.dispose()
        b.clouds.dispose()
        b.cloudMat.dispose()
        b.sea.dispose()
        b.seaMat.dispose()
        for (const e of b.extras) { e.geo.dispose(); e.mat.dispose() }
    }, [b])

    const terrainRef = useRef<THREE.Mesh>(null)
    const cloudsRef = useRef<THREE.Mesh>(null)
    const birdsRef = useRef<THREE.Mesh>(null)
    const cranesRef = useRef<THREE.Mesh>(null)

    useFrame((state) => {
        const t = state.clock.elapsedTime
        // todos los materiales comparten el mismo uniform de tiempo
        const terrain = terrainRef.current
        if (terrain) (terrain.material as THREE.ShaderMaterial).uniforms.uTime.value = t
        const clouds = cloudsRef.current
        if (clouds) clouds.rotation.y = Math.sin(t * 0.03) * 0.12
        const birds = birdsRef.current
        if (birds) {
            const k = (t % FLOCK_PERIOD) / FLOCK_PERIOD
            birds.position.set(-44 + 88 * k, 4.4 + Math.sin(k * Math.PI * 2) * 0.9, -26 + Math.sin(k * 3) * 2)
            const m = birds.material as THREE.ShaderMaterial
            m.uniforms.uAlpha.value = THREE.MathUtils.smoothstep(k, 0, 0.06) * (1 - THREE.MathUtils.smoothstep(k, 0.9, 1))
            m.uniforms.uOrbit.value = 0
        }
        const cranes = cranesRef.current
        if (cranes) {
            // planean de un lado al otro por detrás de la isla (ida y vuelta)
            cranes.rotation.y = Math.PI / 2 - 0.95 * Math.sin(t * 0.045)
            const m = cranes.material as THREE.ShaderMaterial
            m.uniforms.uOrbit.value = Math.cos(t * 0.045) >= 0 ? 1 : -1
        }
    })

    return (
        <group>
            <mesh ref={terrainRef} geometry={b.terrain} material={b.terrainMat} frustumCulled={false} />
            <mesh ref={cloudsRef} geometry={b.clouds} material={b.cloudMat} frustumCulled={false} />
            <mesh geometry={b.sea} material={b.seaMat} position={[0, b.seaY, 0]} renderOrder={-7.5} frustumCulled={false} />
            {b.extras.map(e => (
                <mesh
                    key={e.key}
                    ref={e.role === 'birds' ? birdsRef : e.role === 'cranes' ? cranesRef : undefined}
                    geometry={e.geo}
                    material={e.mat}
                    renderOrder={e.order}
                    frustumCulled={false}
                />
            ))}
        </group>
    )
}

const LIGHT_UNIFORMS = new Set(['uSun', 'uSky', 'uGround'])

// Tiñe colores de vértices y colores de los shaders (cada Color una sola vez: hay compartidos)
function applyGrade(b: Built, g: Grade) {
    const geos = [b.terrain, b.clouds, ...b.extras.map(e => e.geo)]
    for (const geo of geos) {
        const attr = geo.getAttribute('aColor') as THREE.BufferAttribute | undefined
        if (!attr) continue
        const rgb = [0, 0, 0]
        for (let i = 0; i < attr.count; i++) {
            rgb[0] = attr.getX(i); rgb[1] = attr.getY(i); rgb[2] = attr.getZ(i)
            gradeRgb(rgb, g)
            attr.setXYZ(i, rgb[0], rgb[1], rgb[2])
        }
        attr.needsUpdate = true
    }
    const seen = new Set<THREE.Color>()
    for (const mat of [b.terrainMat, b.cloudMat, b.seaMat, ...b.extras.map(e => e.mat)]) {
        for (const [name, u] of Object.entries(mat.uniforms)) {
            // las luces del relieve no: los vértices ya están teñidos (sería oscurecer dos veces)
            if (LIGHT_UNIFORMS.has(name)) continue
            const c = u.value as THREE.Color
            if (!c || !(c as { isColor?: boolean }).isColor || seen.has(c)) continue
            seen.add(c)
            const rgb = gradeRgb([c.r, c.g, c.b], g)
            c.setRGB(rgb[0], rgb[1], rgb[2])
        }
    }
}

export default function Landscape({ variant, theme, grade = null }: LandscapeProps) {
    // key: al cambiar de fondo se arma todo de nuevo (y se libera lo anterior)
    return <LandscapeScene key={variant} variant={variant} theme={theme} grade={grade} />
}
