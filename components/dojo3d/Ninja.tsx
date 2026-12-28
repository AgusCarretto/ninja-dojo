'use client'

// Ninja chibi (avatar del usuario) meditando sobre un zabuton.
// Hecho 100% con primitivas de three.js: las piezas estáticas se fusionan
// con colores por vértice para gastar pocos draw calls (~17 objetos).

import { useEffect, useMemo, useRef, useState, type JSX, type RefObject } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useCursor } from '@react-three/drei'
import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    CapsuleGeometry,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    Euler,
    LatheGeometry,
    Matrix4,
    Quaternion,
    SphereGeometry,
    SRGBColorSpace,
    TorusGeometry,
    Vector2,
    Vector3,
    type EulerOrder,
    type Group,
    type Mesh,
    type MeshBasicMaterial,
    type Sprite,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTap } from './camera-math'
import type { Brain } from './ninja-brain'

export interface NinjaProps {
    position?: [number, number, number]
    rotation?: [number, number, number]
    awake: boolean
    headbandColor?: string
    onTap?: () => void
    /** si viene, el cuerpo camina según el cerebro (el almohadón queda en position) */
    gait?: RefObject<Brain | null>
}

// ---------- Paleta ----------
const C = {
    suit: '#282d46',
    suitDark: '#21263b',
    obi: '#62729f',
    skin: '#f1c7a0',
    blush: '#f2919c',
    tabi: '#454e72',
    cushion: '#7c2435',
    piping: '#e7c37c',
    tassel: '#e2a743',
    sheath: '#3d1c26',
    gold: '#d6ab4c',
    wrap: '#e9dfc8',
    eye: '#15111d',
    aura: '#ffd98a',
    zzz: '#d6e4ff',
    heart: '#ffffff',
}

// ---------- Medidas (y = 0 en el piso) ----------
const SEAT = 0.12 // altura del asiento (tope del cojín)
const SHOULDER_Y = 0.26 // pivote de los brazos (relativo al asiento)
const NECK_Y = 0.33 // pivote del cuello (relativo al asiento)
const HEAD_C = 0.24 // centro de la cabeza sobre el cuello → y mundo 0.69
const HEAD_R = 0.26 // radio de la cabeza (tope ≈ 0.95)
const BAND_Y = 0.115 // altura de la vincha sobre el centro de la cabeza
const EYE_PITCH = 0.07
const EYE_YAW = 0.36
const EYE_R = 0.258
const EYE_Y = -EYE_R * Math.sin(EYE_PITCH)
const ARC_R = 0.266
const ARC_Y = -ARC_R * Math.sin(EYE_PITCH)
const TAU = Math.PI * 2
const LEG = 0.15 // largo de la pierna de pie (cadera → tobillo)
const STAND_Y = LEG + 0.035 // altura de la cadera parado (relativa al piso)
const HIP_X = 0.088

type V3 = [number, number, number]

// ---------- Utilidades matemáticas ----------
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function smoothstep(e0: number, e1: number, x: number) {
    const t = clamp01((x - e0) / (e1 - e0))
    return t * t * (3 - 2 * t)
}
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t)
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
function easeOutBack(t: number) {
    const c1 = 1.9
    const c3 = c1 + 1
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

// ---------- Helpers de geometría (solo se usan al construir) ----------
const _m = new Matrix4()
const _q = new Quaternion()
const _e = new Euler()
const _p = new Vector3()
const _s = new Vector3()
const _d = new Vector3()
const _up = new Vector3(0, 1, 0)

// Escala → rota → traslada, horneado en la geometría
function xf(geo: BufferGeometry, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1], order: EulerOrder = 'XYZ') {
    _e.set(r[0], r[1], r[2], order)
    _q.setFromEuler(_e)
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]))
    geo.applyMatrix4(_m)
    return geo
}

// Orienta el eje +Y de la geometría según `dir` y la centra en `c`
function orient(geo: BufferGeometry, c: V3, dir: V3, s: V3 = [1, 1, 1]) {
    _d.set(dir[0], dir[1], dir[2]).normalize()
    _q.setFromUnitVectors(_up, _d)
    _m.compose(_p.set(c[0], c[1], c[2]), _q, _s.set(s[0], s[1], s[2]))
    geo.applyMatrix4(_m)
    return geo
}

// Cápsula entre dos puntos (centros de las tapas)
function capsule(a: V3, b: V3, radius: number, color: string) {
    const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const len = Math.hypot(dir[0], dir[1], dir[2])
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
    return paint(orient(new CapsuleGeometry(radius, len, 5, 12), mid, dir), color)
}

// Ubica algo sobre la superficie de la cabeza (su +Z local mira hacia afuera)
function onHead(geo: BufferGeometry, r: number, pitch: number, yaw: number) {
    const cp = Math.cos(pitch)
    return xf(geo, [r * cp * Math.sin(yaw), -r * Math.sin(pitch), r * cp * Math.cos(yaw)], [pitch, yaw, 0], [1, 1, 1], 'YXZ')
}

// Color por vértice (Color convierte el hex sRGB a lineal)
function paint(geo: BufferGeometry, hex: string) {
    const c = new Color(hex)
    const n = geo.getAttribute('position').count
    const arr = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
        arr[i * 3] = c.r
        arr[i * 3 + 1] = c.g
        arr[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new BufferAttribute(arr, 3))
    return geo
}

function merge(list: BufferGeometry[]) {
    const out = mergeGeometries(list, false)
    list.forEach((g) => g.dispose())
    return out ?? new BufferGeometry()
}

const profile = (pts: [number, number][]) => pts.map(([x, y]) => new Vector2(x, y))

// ---------- Cintas de la vincha (se deforman cada frame) ----------
const TAIL_SEGS = 12
const TAILS = [
    { len: 0.5, dy: 0.016, phase: 0, width: 0.054 },
    { len: 0.4, dy: -0.016, phase: 1.9, width: 0.046 },
]
const _cx = new Float32Array(TAIL_SEGS + 1)
const _cy = new Float32Array(TAIL_SEGS + 1)
const _cz = new Float32Array(TAIL_SEGS + 1)

function createTailsGeometry() {
    const perTail = (TAIL_SEGS + 1) * 2
    const count = perTail * TAILS.length
    const geo = new BufferGeometry()
    const uv = new Float32Array(count * 2)
    const index: number[] = []
    for (let k = 0; k < TAILS.length; k++) {
        const base = k * perTail
        for (let i = 0; i <= TAIL_SEGS; i++) {
            const o = (base + i * 2) * 2
            uv[o] = 0
            uv[o + 1] = i / TAIL_SEGS
            uv[o + 2] = 1
            uv[o + 3] = i / TAIL_SEGS
        }
        for (let i = 0; i < TAIL_SEGS; i++) {
            const a = base + i * 2
            index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        }
    }
    geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(count * 3), 3))
    geo.setAttribute('uv', new BufferAttribute(uv, 2))
    geo.setIndex(index)
    updateTails(geo, 0, 0)
    return geo
}

// Viento hacia -X y atrás; dormido, las cintas cuelgan y casi no flamean
function updateTails(geo: BufferGeometry, t: number, sleep: number) {
    const attr = geo.getAttribute('position') as BufferAttribute
    const arr = attr.array as Float32Array
    const flutter = 1 - 0.7 * sleep
    let o = 0
    for (let k = 0; k < TAILS.length; k++) {
        const { len, dy, phase, width } = TAILS[k]
        // 1) línea central
        for (let i = 0; i <= TAIL_SEGS; i++) {
            const u = i / TAIL_SEGS
            const d = u * len
            const ax = -d * 0.95
            const ay = -d * 0.15 - d * d * 0.4
            const az = -d * 0.3
            const sx = -d * 0.22
            const sy = -d * 0.92
            const sz = -d * 0.24
            const w1 = Math.sin(t * 7.2 + phase - u * 7) * u
            const w2 = Math.sin(t * 4.4 + phase * 1.3 - u * 4.5) * u
            _cx[i] = lerp(ax, sx, sleep) + w2 * 0.02 * flutter
            _cy[i] = lerp(ay, sy, sleep) + dy + w1 * 0.05 * flutter
            _cz[i] = lerp(az, sz, sleep) + w2 * 0.045 * flutter
        }
        // 2) ancho perpendicular al flujo (plano XY, de frente a cámara) + torsión
        for (let i = 0; i <= TAIL_SEGS; i++) {
            const i0 = i > 0 ? i - 1 : 0
            const i1 = i < TAIL_SEGS ? i + 1 : TAIL_SEGS
            let tx = _cx[i1] - _cx[i0]
            let ty = _cy[i1] - _cy[i0]
            const l = Math.hypot(tx, ty) || 1
            tx /= l
            ty /= l
            const u = i / TAIL_SEGS
            const tw = Math.sin(t * 5.3 + phase - u * 5) * 0.75 * u * flutter
            const hw = width * 0.5 * (1 - 0.3 * u)
            const c = Math.cos(tw) * hw
            const wx = -ty * c
            const wy = tx * c
            const wz = Math.sin(tw) * hw
            arr[o++] = _cx[i] + wx
            arr[o++] = _cy[i] + wy
            arr[o++] = _cz[i] + wz
            arr[o++] = _cx[i] - wx
            arr[o++] = _cy[i] - wy
            arr[o++] = _cz[i] - wz
        }
    }
    attr.needsUpdate = true
    geo.computeVertexNormals()
}

// ---------- Construcción de todas las piezas ----------
interface NinjaGeometries {
    cushion: BufferGeometry
    legs: BufferGeometry
    standLeg: BufferGeometry
    torso: BufferGeometry
    arms: BufferGeometry
    katana: BufferGeometry
    head: BufferGeometry
    headband: BufferGeometry
    tails: BufferGeometry
    eyes: BufferGeometry
    highlights: BufferGeometry
    arcs: BufferGeometry
    aura: BufferGeometry
    hit: BufferGeometry
}

function buildGeometries(): NinjaGeometries {
    // Zabuton redondo y mullido (coordenadas de mundo, piso = 0)
    const cushionBody = paint(
        new LatheGeometry(
            profile([
                [0.001, 0], [0.33, 0], [0.39, 0.012], [0.418, 0.04], [0.425, 0.065],
                [0.415, 0.09], [0.385, 0.11], [0.32, 0.122], [0.15, 0.126], [0.001, 0.125],
            ]),
            24,
        ),
        C.cushion,
    )
    const piping = paint(xf(new TorusGeometry(0.422, 0.013, 6, 48), [0, 0.066, 0], [Math.PI / 2, 0, 0]), C.piping)
    const tasselProfile = profile([
        [0.001, -0.07], [0.02, -0.068], [0.022, -0.05], [0.014, -0.028], [0.011, -0.022],
        [0.017, -0.016], [0.017, -0.006], [0.009, 0], [0.001, 0.002],
    ])
    const tassels = [-0.7, 0.7].map((a) =>
        paint(xf(new LatheGeometry(tasselProfile, 8), [0.445 * Math.sin(a), 0.08, 0.445 * Math.cos(a)]), C.tassel),
    )
    const cushion = merge([cushionBody, piping, ...tassels])

    // Piernas cruzadas (relativo al asiento)
    const kneeR: V3 = [0.25, 0.075, 0.05]
    const kneeL: V3 = [-0.25, 0.075, 0.05]
    const footA: V3 = [-0.11, 0.08, 0.2]
    const footB: V3 = [0.11, 0.095, 0.19]
    const foot = (k: V3, f: V3) => {
        const dx = f[0] - k[0]
        const dz = f[2] - k[2]
        const l = Math.hypot(dx, dz)
        const c: V3 = [f[0] + (dx / l) * 0.05, f[1] + 0.012, f[2] + (dz / l) * 0.05]
        return paint(orient(new SphereGeometry(1, 14, 10), c, [dx / l, 0.3, dz / l], [0.062, 0.078, 0.06]), C.tabi)
    }
    const legs = merge([
        paint(xf(new SphereGeometry(1, 20, 12), [0, 0.075, 0.035], [0, 0, 0], [0.27, 0.08, 0.2]), C.suitDark),
        capsule(kneeR, footA, 0.064, C.suitDark),
        capsule(kneeL, footB, 0.064, C.suitDark),
        foot(kneeR, footA),
        foot(kneeL, footB),
    ])

    // Pierna de pie (pivote en la cadera): muslo-pantorrilla + tabi
    const standLeg = merge([
        capsule([0, -0.01, 0], [0, -LEG + 0.02, 0.005], 0.062, C.suitDark),
        paint(xf(new SphereGeometry(1, 14, 10), [0, -LEG - 0.005, 0.035], [0, 0, 0], [0.058, 0.04, 0.085]), C.tabi),
    ])

    // Torso tipo pera + obi (cinturón) con su nudo
    const torso = merge([
        paint(
            xf(
                new LatheGeometry(
                    profile([
                        [0.001, 0], [0.16, 0.005], [0.195, 0.045], [0.205, 0.1], [0.198, 0.16],
                        [0.175, 0.23], [0.14, 0.29], [0.09, 0.335], [0.001, 0.36],
                    ]),
                    20,
                ),
                [0, 0, 0], [0, 0, 0], [1, 1, 0.85],
            ),
            C.suit,
        ),
        paint(xf(new CylinderGeometry(0.197, 0.206, 0.05, 24), [0, 0.185, 0], [0, 0, 0], [1, 1, 0.85]), C.obi),
        paint(xf(new SphereGeometry(0.03, 12, 8), [0.06, 0.188, 0.172], [0, 0, 0.3], [1.25, 0.95, 0.7]), C.obi),
    ])

    // Brazos con manitos sobre las rodillas (pivote en la línea de hombros)
    const arms = merge(
        [1, -1].flatMap((side) => [
            capsule([0.15 * side, 0, 0], [0.245 * side, -0.07, 0.06], 0.052, C.suit),
            paint(xf(new SphereGeometry(1, 14, 10), [0.255 * side, -0.082, 0.078], [0, 0, 0], [0.054, 0.044, 0.058]), C.skin),
        ]),
    )

    // Katana en la espalda: el mango asoma sobre el hombro
    const katana = xf(
        merge([
            paint(xf(new CylinderGeometry(0.021, 0.019, 0.42, 10), [0, -0.22, 0]), C.sheath),
            paint(xf(new SphereGeometry(0.02, 8, 6), [0, -0.43, 0]), C.gold),
            paint(new CylinderGeometry(0.038, 0.038, 0.012, 14), C.gold),
            paint(xf(new CylinderGeometry(0.018, 0.017, 0.17, 8), [0, 0.091, 0]), C.wrap),
            paint(xf(new SphereGeometry(0.02, 8, 6), [0, 0.18, 0], [0, 0, 0], [1, 0.7, 1]), C.gold),
        ]),
        [0.19, 0.38, -0.12],
        [0.3, 0, -0.85],
    )

    // Cabeza = capucha + ranura de los ojos (piel) + cachetes
    const head = merge([
        paint(new SphereGeometry(HEAD_R, 24, 16), C.suit),
        paint(new SphereGeometry(HEAD_R + 0.0035, 20, 6, Math.PI / 2 - 0.9, 1.8, 1.36, 0.62), C.skin),
        ...[1, -1].map((side) =>
            paint(
                onHead(xf(new CircleGeometry(0.028, 16), [0, 0, 0], [0, 0, 0], [1.35, 0.75, 1]), HEAD_R + 0.0055, 0.3, 0.64 * side),
                C.blush,
            ),
        ),
    ])

    // Vincha (hachimaki): anillo + nudo con dos orejitas atrás
    const headband = merge([
        xf(new TorusGeometry(0.236, 0.026, 8, 40), [0, BAND_Y, 0], [Math.PI / 2, 0, 0], [1, 1, 1.35]),
        xf(new SphereGeometry(0.044, 12, 10), [0, BAND_Y, -0.262], [0, 0, 0], [1.1, 0.95, 0.8]),
        ...[1, -1].map((side) =>
            xf(new SphereGeometry(0.03, 10, 8), [0.045 * side, BAND_Y + 0.012, -0.252], [0, 0, 0.6 * side], [1.25, 0.65, 0.55]),
        ),
    ])

    // Ojos abiertos (somnolientos): media esfera con párpado plano, comisura caída
    const eyes = merge(
        [1, -1].map((side) => {
            const g = new SphereGeometry(1, 16, 10, 0, TAU, Math.PI / 2 - 0.15, Math.PI / 2 + 0.15)
            xf(g, [0, 0, 0], [0, 0, -0.2 * side], [0.038, 0.05, 0.022])
            onHead(g, EYE_R, EYE_PITCH, EYE_YAW * side)
            return g.translate(0, -EYE_Y, 0)
        }),
    )
    const dot = (side: number, lx: number, ly: number, r: number) => {
        const nx = lx / 0.038
        const ny = ly / 0.05
        const lz = 0.022 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
        const g = xf(new SphereGeometry(r, 8, 6), [lx, ly, lz])
        xf(g, [0, 0, 0], [0, 0, -0.2 * side])
        onHead(g, EYE_R, EYE_PITCH, EYE_YAW * side)
        return g.translate(0, -EYE_Y, 0)
    }
    const highlights = merge([1, -1].flatMap((side) => [dot(side, -0.011, -0.013, 0.0085), dot(side, 0.012, -0.033, 0.0045)]))

    // Ojos cerrados: arcos (‿ meditando con scale.y = -1, ^ feliz con +1)
    const arcs = merge(
        [1, -1].map((side) => {
            const g = new TorusGeometry(0.03, 0.0078, 6, 16, Math.PI).translate(0, -0.015, 0)
            onHead(g, ARC_R, EYE_PITCH, EYE_YAW * side)
            return g.translate(0, -ARC_Y, 0)
        }),
    )

    return {
        cushion,
        legs,
        standLeg,
        torso,
        arms,
        katana,
        head,
        headband,
        tails: createTailsGeometry(),
        eyes,
        highlights,
        arcs,
        aura: xf(new CircleGeometry(0.52, 40), [0, 0, 0], [-Math.PI / 2, 0, 0]),
        hit: new CylinderGeometry(0.46, 0.46, 1.12, 12),
    }
}

// ---------- Texturas de canvas (sin cargar fuentes ni archivos) ----------
interface NinjaTextures {
    aura: CanvasTexture | null
    z: CanvasTexture | null
    heart: CanvasTexture | null
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    draw(ctx, size)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return tex
}

function buildTextures(): NinjaTextures {
    // Anillo suave (el centro queda transparente)
    const aura = canvasTexture(128, (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
        g.addColorStop(0, 'rgba(255,255,255,0)')
        g.addColorStop(0.45, 'rgba(255,255,255,0.12)')
        g.addColorStop(0.74, 'rgba(255,255,255,0.95)')
        g.addColorStop(0.84, 'rgba(255,255,255,0.35)')
        g.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, s, s)
    })
    // "Z" de dormir dibujada con una fuente del sistema
    const z = canvasTexture(128, (ctx, s) => {
        ctx.font = '900 100px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineJoin = 'round'
        ctx.lineWidth = 14
        ctx.strokeStyle = 'rgba(40,58,120,0.85)'
        ctx.strokeText('Z', s / 2, s / 2 + 4)
        ctx.fillStyle = '#ffffff'
        ctx.fillText('Z', s / 2, s / 2 + 4)
    })
    // Corazoncito para el toque
    const heart = canvasTexture(128, (ctx) => {
        ctx.beginPath()
        ctx.moveTo(64, 112)
        ctx.bezierCurveTo(-6, 66, 20, 6, 64, 38)
        ctx.bezierCurveTo(108, 6, 134, 66, 64, 112)
        ctx.closePath()
        ctx.fillStyle = '#ff6f9c'
        ctx.fill()
        ctx.lineWidth = 8
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
        ctx.beginPath()
        ctx.ellipse(42, 46, 10, 6, -0.6, 0, TAU)
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.fill()
    })
    return { aura, z, heart }
}

// ---------- Curva del saltito (~0.7s) + expresión feliz ----------
const HOP_TOTAL = 0.9
const HOP = { y: 0, sy: 1, sxz: 1, happy: 0 }

function evalHop(tau: number) {
    let y = 0
    let sy = 1
    if (tau < 0.1) {
        // anticipación: se aplasta
        sy = 1 - 0.15 * easeOutQuad(tau / 0.1)
    } else if (tau < 0.42) {
        // en el aire: parábola + estiramiento según la velocidad
        const u = (tau - 0.1) / 0.32
        y = 0.35 * 4 * u * (1 - u)
        sy = lerp(0.85, 1 + 0.12 * Math.abs(1 - 2 * u), smoothstep(0, 0.12, u))
    } else if (tau < 0.7) {
        // aterriza aplastado y rebota amortiguado hasta quedar en 1
        const v = (tau - 0.42) / 0.28
        sy = 1 - 0.13 * Math.exp(-4 * v) * Math.cos(v * 2.5 * Math.PI)
    }
    HOP.y = y
    HOP.sy = sy
    HOP.sxz = 1 + (1 - sy) * 0.65
    HOP.happy = smoothstep(0, 0.08, tau) * (1 - smoothstep(0.62, 0.88, tau))
}

interface AnimState {
    time: number
    sleep: number // 0 = despierto/meditando, 1 = dormido/triste (suavizado)
    breath: number
    lev: number
    hopT: number // -1 = sin salto
    blinkIn: number
    blinkT: number
}

export default function Ninja({
    position = [0, 0, 0],
    rotation = [0, 0, 0],
    awake,
    headbandColor = '#d8402a',
    onTap,
    gait,
}: NinjaProps): JSX.Element {
    const geos = useMemo(() => buildGeometries(), [])
    const tex = useMemo(() => buildTextures(), [])

    useEffect(
        () => () => {
            Object.values(geos).forEach((g) => g.dispose())
            tex.aura?.dispose()
            tex.z?.dispose()
            tex.heart?.dispose()
        },
        [geos, tex],
    )

    const anim = useRef<AnimState>({ time: 0, sleep: awake ? 0 : 1, breath: 0, lev: 0, hopT: -1, blinkIn: 2.5, blinkT: -1 })
    const hopRef = useRef<Group>(null)
    const levRef = useRef<Group>(null)
    const torsoRef = useRef<Group>(null)
    const breathRef = useRef<Group>(null)
    const armsRef = useRef<Mesh>(null)
    const neckRef = useRef<Group>(null)
    const headRef = useRef<Group>(null)
    const tailsRef = useRef<Mesh>(null)
    const eyesRef = useRef<Group>(null)
    const arcsRef = useRef<Mesh>(null)
    const auraRef = useRef<Mesh>(null)
    const heartRef = useRef<Sprite>(null)
    const zRefs = useRef<(Sprite | null)[]>([])
    const bodyRef = useRef<Group>(null)
    const seatedLegsRef = useRef<Mesh>(null)
    const legLRef = useRef<Group>(null)
    const legRRef = useRef<Group>(null)

    const [hovered, setHovered] = useState(false)
    useCursor(hovered)

    useFrame((_, rawDelta) => {
        const dt = Math.min(rawDelta, 0.1)
        const a = anim.current
        a.time += dt
        const t = a.time

        // Mezcla suave despierto ↔ dormido (~0.8s)
        a.sleep += ((awake ? 0 : 1) - a.sleep) * (1 - Math.exp(-dt * 4.5))
        const s = a.sleep
        const w = 1 - s

        // Respiración: periodo 4s despierto, 6s dormido (fase acumulada, sin saltos)
        a.breath = (a.breath + (dt * TAU) / (4 + 2 * s)) % TAU
        const br = Math.sin(a.breath)

        // Saltito al tocar
        if (a.hopT >= 0) {
            a.hopT += dt
            if (a.hopT > HOP_TOTAL) a.hopT = -1
        }
        if (a.hopT >= 0) evalHop(a.hopT)
        else {
            HOP.y = 0
            HOP.sy = 1
            HOP.sxz = 1
            HOP.happy = 0
        }
        const happy = HOP.happy

        // Caminata: el cuerpo va donde diga el cerebro; el almohadón queda en su lugar
        const g = gait?.current
        const stand = g ? g.stand : 0
        const sp = g ? g.speed : 0
        const ph = g ? g.phase : 0
        const body = bodyRef.current
        if (body && g) {
            body.position.set(g.x, g.y, g.z)
            body.rotation.set(0, g.yaw, 0)
        }
        const up = stand > 0.5
        if (seatedLegsRef.current) seatedLegsRef.current.visible = !up
        const swing = Math.sin(ph) * 0.75 * sp
        for (const [leg, sgn] of [[legLRef.current, 1], [legRRef.current, -1]] as const) {
            if (!leg) continue
            leg.visible = up
            leg.rotation.x = swing * sgn
        }
        const bob = Math.abs(Math.sin(ph)) * 0.03 * sp

        const hop = hopRef.current
        if (hop) {
            hop.position.y = lerp(SEAT, STAND_Y, smoothstep(0, 1, stand)) + HOP.y + bob
            hop.scale.set(HOP.sxz, HOP.sy, HOP.sxz)
        }

        // Levitación meditativa
        a.lev = (a.lev + (dt * TAU) / 5) % TAU
        const lev = levRef.current
        if (lev) {
            lev.position.y = w * (1 - stand) * (0.045 + 0.018 * Math.sin(a.lev))
            lev.rotation.y = w * (1 - stand) * 0.05 * Math.sin(t * 0.35)
        }

        // Torso: se encorva dormido, se mece apenas meditando
        const torso = torsoRef.current
        if (torso) {
            torso.rotation.x = s * 0.12 * (1 - happy) + br * 0.006 * w + 0.07 * sp
            torso.rotation.z = w * 0.022 * Math.sin(t * 0.55) * (1 - stand)
            torso.rotation.y = Math.sin(ph) * 0.12 * sp
        }
        const chest = (1 - s * 0.04) * (1 + br * 0.02)
        const breath = breathRef.current
        if (breath) breath.scale.set(1 + br * 0.008, chest, 1 + br * 0.008)

        // Brazos: hombros caídos dormido, ¡arriba! al saltar
        const arms = armsRef.current
        if (arms) {
            arms.position.y = SHOULDER_Y - s * 0.012 + br * 0.004
            // parado los brazos cuelgan (sentado van a las rodillas) y se balancean al caminar
            arms.rotation.x = -1.25 * happy + 0.55 * stand * (1 - happy)
            arms.rotation.z = Math.sin(ph) * 0.1 * sp
        }

        // Cabeza sigue al pecho; dormido cae hacia adelante y se ladea
        const neck = neckRef.current
        if (neck) neck.position.y = NECK_Y * chest
        const droop = s * (1 - happy)
        const head = headRef.current
        if (head) {
            head.rotation.x = droop * 0.25 - w * 0.05 + Math.sin(a.breath - 0.6) * 0.018 - happy * 0.12
            head.rotation.z = droop * 0.13 + w * 0.02 * Math.sin(t * 0.45)
            head.rotation.y = g ? g.lookYaw : 0
        }

        // Cintas de la vincha al viento
        const tails = tailsRef.current
        if (tails) updateTails(tails.geometry, t, droop)

        // Ojos: arcos cerrados (meditando / feliz) ↔ ojos somnolientos con parpadeo
        a.blinkIn -= dt
        if (a.blinkIn <= 0) {
            a.blinkT = 0
            a.blinkIn = 2.4 + Math.random() * 3
        }
        let blink = 1
        if (a.blinkT >= 0) {
            a.blinkT += dt
            const k = a.blinkT / 0.17
            if (k >= 1) a.blinkT = -1
            else blink = 1 - 0.92 * Math.sin(Math.PI * k)
        }
        const openW = smoothstep(0.5, 1, s) * (1 - happy) * blink * (0.88 + 0.12 * Math.sin(t * 0.8))
        const eyes = eyesRef.current
        if (eyes) {
            eyes.visible = openW > 0.02
            eyes.scale.y = Math.max(openW, 0.001)
        }
        const closedW = Math.max(1 - smoothstep(0, 0.5, s), happy)
        const arcs = arcsRef.current
        if (arcs) {
            arcs.visible = closedW > 0.02
            const sy = closedW * lerp(-1, 1, happy)
            arcs.scale.y = Math.abs(sy) < 0.001 ? 0.001 : sy
        }

        // Aura dorada que late bajo el ninja (solo despierto)
        const aura = auraRef.current
        if (aura) {
            const auraW = w * w * (1 - stand)
            const pulse = Math.sin(t * 1.7)
            aura.visible = auraW > 0.01
            aura.scale.setScalar(1 + 0.05 * pulse + happy * 0.12)
            ;(aura.material as MeshBasicMaterial).opacity = auraW * (0.55 + 0.18 * pulse + happy * 0.3)
        }

        // Zzz flotando cuando duerme
        const zAmt = smoothstep(0.55, 1, s) * (1 - happy)
        for (let i = 0; i < 3; i++) {
            const sp = zRefs.current[i]
            if (!sp) continue
            sp.visible = zAmt > 0.01
            if (!sp.visible) continue
            const u = (t * 0.36 + i / 3) % 1
            sp.position.set(0.17 + u * 0.24 + Math.sin(u * 7 + i) * 0.035, 0.9 + u * 0.42, 0.12)
            const sc = 0.07 + u * 0.08
            sp.scale.set(sc, sc, 1)
            sp.material.opacity = zAmt * Math.sin(Math.PI * u) * 0.9
            sp.material.rotation = -0.25 + Math.sin(t * 2 + i) * 0.15
        }

        // Corazoncito al tocarlo
        const heart = heartRef.current
        if (heart) {
            heart.visible = a.hopT >= 0
            if (heart.visible) {
                const p = a.hopT / HOP_TOTAL
                heart.position.set(0.3 + Math.sin(p * 9) * 0.02, 0.95 + 0.45 * easeOutCubic(p), 0.14)
                const sc = 0.17 * easeOutBack(clamp01(p / 0.3))
                heart.scale.set(sc, sc, 1)
                heart.material.opacity = 1 - smoothstep(0.55, 1, p)
            }
        }
    })

    const handleDown = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (!isTap(e.delta)) return
        anim.current.hopT = 0
        onTap?.()
    }

    return (
        <group>
            {/* Zabuton: queda en su lugar aunque el ninja salga a pasear */}
            <mesh geometry={geos.cushion} position={position} rotation={rotation} receiveShadow>
                <meshStandardMaterial vertexColors roughness={0.85} flatShading />
            </mesh>

            <group ref={bodyRef} position={position} rotation={rotation}>

            {/* Aura de meditación */}
            <mesh ref={auraRef} geometry={geos.aura} position={[0, 0.132, 0]} renderOrder={2}>
                <meshBasicMaterial
                    map={tex.aura}
                    color={C.aura}
                    transparent
                    opacity={0.4}
                    blending={AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                />
            </mesh>

            {/* Pivote del salto en el asiento: el squash se apoya ahí */}
            <group ref={hopRef} position={[0, SEAT, 0]}>
                <group ref={levRef}>
                    <mesh ref={seatedLegsRef} geometry={geos.legs} castShadow>
                        <meshStandardMaterial vertexColors roughness={0.75} />
                    </mesh>
                    {/* piernas de pie (pivote en la cadera, ocultas sentado) */}
                    <group ref={legLRef} position={[HIP_X, 0, 0.01]} visible={false}>
                        <mesh geometry={geos.standLeg} castShadow>
                            <meshStandardMaterial vertexColors roughness={0.75} />
                        </mesh>
                    </group>
                    <group ref={legRRef} position={[-HIP_X, 0, 0.01]} visible={false}>
                        <mesh geometry={geos.standLeg} castShadow>
                            <meshStandardMaterial vertexColors roughness={0.75} />
                        </mesh>
                    </group>

                    <group ref={torsoRef}>
                        <group ref={breathRef}>
                            <mesh geometry={geos.torso} castShadow>
                                <meshStandardMaterial vertexColors roughness={0.75} />
                            </mesh>
                        </group>
                        <mesh ref={armsRef} geometry={geos.arms} position={[0, SHOULDER_Y, 0]} castShadow>
                            <meshStandardMaterial vertexColors roughness={0.75} />
                        </mesh>
                        <mesh geometry={geos.katana}>
                            <meshStandardMaterial vertexColors roughness={0.55} />
                        </mesh>

                        <group ref={neckRef} position={[0, NECK_Y, 0]}>
                            <group ref={headRef}>
                                <group position={[0, HEAD_C, 0]}>
                                    <mesh geometry={geos.head} castShadow>
                                        <meshStandardMaterial vertexColors roughness={0.75} />
                                    </mesh>
                                    <mesh geometry={geos.headband}>
                                        <meshStandardMaterial color={headbandColor} roughness={0.65} />
                                    </mesh>
                                    <mesh ref={tailsRef} geometry={geos.tails} position={[0, BAND_Y, -0.27]} frustumCulled={false}>
                                        <meshStandardMaterial color={headbandColor} roughness={0.65} side={DoubleSide} />
                                    </mesh>
                                    <group ref={eyesRef} position={[0, EYE_Y, 0]}>
                                        <mesh geometry={geos.eyes}>
                                            <meshStandardMaterial color={C.eye} roughness={0.18} metalness={0.1} side={DoubleSide} />
                                        </mesh>
                                        <mesh geometry={geos.highlights}>
                                            <meshStandardMaterial
                                                color="#ffffff"
                                                emissive="#ffffff"
                                                emissiveIntensity={0.6}
                                                roughness={0.3}
                                            />
                                        </mesh>
                                    </group>
                                    <mesh ref={arcsRef} geometry={geos.arcs} position={[0, ARC_Y, 0]}>
                                        <meshStandardMaterial color={C.eye} roughness={0.35} side={DoubleSide} />
                                    </mesh>
                                </group>
                            </group>
                        </group>
                    </group>
                </group>
            </group>

            {/* Zzz */}
            {[0, 1, 2].map((i) => (
                <sprite
                    key={i}
                    visible={false}
                    ref={(el) => {
                        zRefs.current[i] = el
                    }}
                >
                    <spriteMaterial map={tex.z} color={C.zzz} transparent opacity={0} depthWrite={false} />
                </sprite>
            ))}

            {/* Corazón del toque */}
            <sprite ref={heartRef} visible={false}>
                <spriteMaterial map={tex.heart} color={C.heart} transparent opacity={0} depthWrite={false} />
            </sprite>

            {/* Zona de toque invisible (opacity 0, no visible={false}: así sigue recibiendo raycast) */}
            <mesh
                geometry={geos.hit}
                position={[0, 0.56, 0]}
                onClick={handleDown}
                onPointerOver={(e) => {
                    e.stopPropagation()
                    setHovered(true)
                }}
                onPointerOut={() => setHovered(false)}
            >
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
            </group>
        </group>
    )
}
