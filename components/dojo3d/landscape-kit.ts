// Kit del paisaje lejano: geometría low-poly fusionada, textura de ruido y shaders.
// Todo se arma una sola vez por escenario y se dibuja en pocas llamadas.

import * as THREE from 'three'
import { makeRandom } from './textures'

export type V3 = [number, number, number]
export type Rand = () => number

// Efectos por vértice que anima el shader del terreno
export interface Fx {
    sway?: number   // balanceo (bambú): 0 en la base, 1 en la punta
    glow?: number   // emisivo (lava, ventanas, linternas)
    bob?: number    // flotación (islotes)
    phase?: number  // fase del movimiento
    haze?: number   // multiplicador de bruma (hitos protagonistas: < 1)
}
type FxIn = Fx | ((p: V3) => Fx)
const NO_FX: Fx = {}

// ---------- utilidades de color y posición ----------

export const hex = (c: string) => new THREE.Color(c)
// color lineal directo (para luces del shader)
export const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b)
export function mixHex(a: string, b: string, t: number): THREE.Color {
    return new THREE.Color(a).lerp(new THREE.Color(b), t)
}
export function vary(c: THREE.Color, rand: Rand, amount: number): THREE.Color {
    return c.clone().multiplyScalar(1 + (rand() - 0.5) * 2 * amount)
}
// azimut en grados medido desde -Z (0 = detrás de la isla, + = derecha)
export function polar(deg: number, r: number): [number, number] {
    const a = THREE.MathUtils.degToRad(deg)
    return [Math.sin(a) * r, -Math.cos(a) * r]
}

// ---------- textura de ruido (tileable, 3 canales) ----------

let noiseTexture: THREE.DataTexture | null = null

function fbmTile(n: number, seed: number, periods: number[]): Float32Array {
    const rand = makeRandom(seed)
    const out = new Float32Array(n * n)
    let amp = 1
    for (const p of periods) {
        const grid = new Float32Array(p * p)
        for (let i = 0; i < grid.length; i++) grid[i] = rand()
        for (let y = 0; y < n; y++) {
            const fy = (y / n) * p
            const y0 = Math.floor(fy)
            const ty = fy - y0
            const sy = ty * ty * (3 - 2 * ty)
            const y1 = (y0 + 1) % p
            for (let x = 0; x < n; x++) {
                const fx = (x / n) * p
                const x0 = Math.floor(fx)
                const tx = fx - x0
                const sx = tx * tx * (3 - 2 * tx)
                const x1 = (x0 + 1) % p
                const a = grid[y0 * p + x0] + (grid[y0 * p + x1] - grid[y0 * p + x0]) * sx
                const b = grid[y1 * p + x0] + (grid[y1 * p + x1] - grid[y1 * p + x0]) * sx
                out[y * n + x] += (a + (b - a) * sy) * amp
            }
        }
        amp *= 0.5
    }
    let min = Infinity
    let max = -Infinity
    for (const v of out) { min = Math.min(min, v); max = Math.max(max, v) }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - min) / (max - min)
    return out
}

export function getNoiseTexture(): THREE.DataTexture {
    if (noiseTexture) return noiseTexture
    const n = 128
    const channels = [
        fbmTile(n, 11, [4, 8, 16, 32]),
        fbmTile(n, 23, [4, 8, 16, 32]),
        fbmTile(n, 37, [8, 16, 32, 64]),
    ]
    const data = new Uint8Array(n * n * 4)
    for (let i = 0; i < n * n; i++) {
        data[i * 4] = Math.round(channels[0][i] * 255)
        data[i * 4 + 1] = Math.round(channels[1][i] * 255)
        data[i * 4 + 2] = Math.round(channels[2][i] * 255)
        data[i * 4 + 3] = 255
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    noiseTexture = tex
    return tex
}

// ---------- constructor de facetas (color plano por cara) ----------

const tA = new THREE.Vector3()
const tB = new THREE.Vector3()
const tC = new THREE.Vector3()
const tN = new THREE.Vector3()
const tE = new THREE.Vector3()

export class FacetBuilder {
    private pos: number[] = []
    private nor: number[] = []
    private col: number[] = []
    private fx: number[] = []
    private hz: number[] = []

    get empty() { return this.pos.length === 0 }

    // outFrom: punto "interior"; si se da, la normal se orienta alejándose de él
    tri(a: V3, b: V3, c: V3, color: THREE.Color, fx: FxIn = NO_FX, outFrom?: V3) {
        tA.set(a[0], a[1], a[2])
        tB.set(b[0], b[1], b[2])
        tC.set(c[0], c[1], c[2])
        tN.subVectors(tB, tA).cross(tE.subVectors(tC, tA))
        if (tN.lengthSq() < 1e-12) return
        tN.normalize()
        if (outFrom) {
            const cx = (a[0] + b[0] + c[0]) / 3 - outFrom[0]
            const cy = (a[1] + b[1] + c[1]) / 3 - outFrom[1]
            const cz = (a[2] + b[2] + c[2]) / 3 - outFrom[2]
            if (tN.x * cx + tN.y * cy + tN.z * cz < 0) tN.negate()
        }
        for (const p of [a, b, c]) {
            this.pos.push(p[0], p[1], p[2])
            this.nor.push(tN.x, tN.y, tN.z)
            this.col.push(color.r, color.g, color.b)
            const f = typeof fx === 'function' ? fx(p) : fx
            this.fx.push(f.sway ?? 0, f.glow ?? 0, f.bob ?? 0, f.phase ?? 0)
            this.hz.push(f.haze ?? 1)
        }
    }

    quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color, fx: FxIn = NO_FX, outFrom?: V3) {
        this.tri(a, b, c, color, fx, outFrom)
        this.tri(a, c, d, color, fx, outFrom)
    }

    // Agrega una geometría no indexada transformada. minY aplana la base (nubes).
    addGeometry(
        g: THREE.BufferGeometry,
        m: THREE.Matrix4,
        color: THREE.Color | ((n: THREE.Vector3, cy: number) => THREE.Color),
        fx: FxIn = NO_FX,
        minY = -Infinity,
    ) {
        const p = g.attributes.position as THREE.BufferAttribute
        const n = new THREE.Vector3()
        for (let i = 0; i + 2 < p.count; i += 3) {
            const v: V3[] = []
            for (let k = 0; k < 3; k++) {
                tA.fromBufferAttribute(p, i + k).applyMatrix4(m)
                v.push([tA.x, Math.max(tA.y, minY), tA.z])
            }
            tB.set(v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2])
            tC.set(v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2])
            n.crossVectors(tB, tC)
            if (n.lengthSq() < 1e-12) continue
            n.normalize()
            const c = typeof color === 'function' ? color(n, (v[0][1] + v[1][1] + v[2][1]) / 3) : color
            this.tri(v[0], v[1], v[2], c, fx)
        }
    }

    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
        g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3))
        g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4))
        g.setAttribute('aHaze', new THREE.Float32BufferAttribute(this.hz, 1))
        g.computeBoundingSphere()
        return g
    }
}

// Plantillas unitarias no indexadas (solo CPU, nunca se dibujan)
export interface Templates {
    box: THREE.BufferGeometry
    pyramid: THREE.BufferGeometry   // pirámide de 4 lados alineada a la caja
    cone5: THREE.BufferGeometry
    ico: THREE.BufferGeometry
    icoLow: THREE.BufferGeometry
}

export function makeTemplates(): Templates {
    const pyramid = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true)
    pyramid.rotateY(Math.PI / 4)
    return {
        box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
        pyramid: pyramid.toNonIndexed(),
        cone5: new THREE.ConeGeometry(1, 1, 5, 1, true).toNonIndexed(),
        ico: new THREE.IcosahedronGeometry(1, 1),
        icoLow: new THREE.IcosahedronGeometry(1, 0),
    }
}

const mTmp = new THREE.Matrix4()
const qTmp = new THREE.Quaternion()
const eTmp = new THREE.Euler()
const sTmp = new THREE.Vector3()
const pTmp = new THREE.Vector3()

function compose(x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
    eTmp.set(rx, ry, rz)
    qTmp.setFromEuler(eTmp)
    return mTmp.compose(pTmp.set(x, y, z), qTmp, sTmp.set(sx, sy, sz)).clone()
}

// ---------- formas ----------

export interface PeakOpts {
    x: number
    z: number
    baseY: number
    topY: number
    radius: number
    seg?: number
    rings?: number
    profile?: number      // >1 laderas cóncavas (volcán), <1 lomas redondeadas
    jitter?: number
    crater?: number       // radio del cráter (0 = punta)
    craterColor?: THREE.Color
    craterGlow?: number   // 1 = cráter encendido (lava)
    color: (t: number, n: THREE.Vector3, rand: Rand) => THREE.Color
    fx?: Fx
}

export function peakRadiusAt(o: Pick<PeakOpts, 'baseY' | 'topY' | 'radius' | 'profile' | 'crater'>, y: number): number {
    const t = THREE.MathUtils.clamp((y - o.baseY) / (o.topY - o.baseY), 0, 1)
    const cr = o.crater ?? 0
    return cr + (o.radius - cr) * Math.pow(1 - t, o.profile ?? 1)
}

// conecta dos anillos (el de arriba desfasado medio segmento según la paridad)
function stitch(lower: V3[], upper: V3[], lowerOdd: boolean, face: (a: V3, b: V3, c: V3) => void) {
    const n = lower.length
    for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n
        if (!lowerOdd) {
            face(lower[j], lower[j1], upper[j])
            face(lower[j1], upper[j1], upper[j])
        } else {
            face(upper[j], upper[j1], lower[j])
            face(lower[j], upper[j1], lower[j1])
        }
    }
}

const nTmp = new THREE.Vector3()
function faceNormal(a: V3, b: V3, c: V3, outFrom: V3): THREE.Vector3 {
    tB.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    tC.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    nTmp.crossVectors(tB, tC).normalize()
    const cx = (a[0] + b[0] + c[0]) / 3 - outFrom[0]
    const cy = (a[1] + b[1] + c[1]) / 3 - outFrom[1]
    const cz = (a[2] + b[2] + c[2]) / 3 - outFrom[2]
    if (nTmp.x * cx + nTmp.y * cy + nTmp.z * cz < 0) nTmp.negate()
    return nTmp
}

// Montaña / colina / volcán: cono facetado con anillos desplazados
export function addPeak(fb: FacetBuilder, rand: Rand, o: PeakOpts) {
    const seg = o.seg ?? 7
    const rings = o.rings ?? 3
    const jit = o.jitter ?? 0.2
    const h = o.topY - o.baseY
    const rot = rand() * Math.PI * 2
    const fx = o.fx ?? NO_FX
    const rows: V3[][] = []
    for (let i = 0; i < rings; i++) {
        const t = i / rings
        const r = peakRadiusAt(o, o.baseY + h * t)
        const row: V3[] = []
        for (let j = 0; j < seg; j++) {
            const a = rot + ((j + (i % 2) * 0.5 + (rand() - 0.5) * 0.5) / seg) * Math.PI * 2
            const rr = r * (1 + (rand() - 0.5) * 2 * jit)
            const yy = o.baseY + h * t + (i > 0 ? (rand() - 0.5) * h * 0.07 : 0)
            row.push([o.x + Math.cos(a) * rr, yy, o.z + Math.sin(a) * rr])
        }
        rows.push(row)
    }
    const face = (a: V3, b: V3, c: V3) => {
        const cy = (a[1] + b[1] + c[1]) / 3
        const inner: V3 = [o.x, cy - h * 0.25, o.z]
        const color = o.color((cy - o.baseY) / h, faceNormal(a, b, c, inner), rand)
        fb.tri(a, b, c, color, fx, inner)
    }
    for (let i = 0; i < rings - 1; i++) stitch(rows[i], rows[i + 1], i % 2 === 1, face)
    const last = rows[rings - 1]
    if (o.crater) {
        const rim: V3[] = []
        for (let j = 0; j < seg; j++) {
            const a = rot + ((j + (rings % 2) * 0.5 + (rand() - 0.5) * 0.3) / seg) * Math.PI * 2
            const rr = o.crater * (1 + (rand() - 0.5) * 0.3)
            rim.push([o.x + Math.cos(a) * rr, o.topY + (rand() - 0.5) * 0.4, o.z + Math.sin(a) * rr])
        }
        stitch(last, rim, (rings - 1) % 2 === 1, face)
        const bowl: V3 = [o.x, o.topY - o.crater * 0.5, o.z]
        const glow = o.craterColor ?? hex('#ff6a1a')
        for (let j = 0; j < seg; j++) {
            fb.tri(rim[j], rim[(j + 1) % seg], bowl, glow, { ...fx, glow: o.craterGlow ?? 1, phase: j }, [o.x, o.topY - 40, o.z])
        }
    } else {
        const r = peakRadiusAt(o, o.baseY + h * ((rings - 1) / rings))
        const apex: V3 = [o.x + (rand() - 0.5) * r * 0.3, o.topY, o.z + (rand() - 0.5) * r * 0.3]
        for (let j = 0; j < seg; j++) face(last[j], last[(j + 1) % seg], apex)
    }
}

export interface PeakInfo { x: number; z: number; topY: number; baseY: number; radius: number; profile: number }

// Ruido 1D periódico (una vuelta completa = u en [0, 1))
function periodicNoise(rand: Rand, cells: number): (u: number) => number {
    const table = Array.from({ length: cells }, () => rand())
    return (u: number) => {
        const x = (((u % 1) + 1) % 1) * cells
        const i = Math.floor(x)
        const f = x - i
        const k = f * f * (3 - 2 * f)
        return table[i % cells] + (table[(i + 1) % cells] - table[i % cells]) * k
    }
}

export interface RidgeOpts {
    R: number                    // radio de la cresta
    depth: number                // cuánto avanza la ladera hacia la isla
    footY: number                // pie de la ladera (bajo el mar de nubes)
    top: [number, number]        // altura de valles y de picos
    seg: number                  // segmentos en la vuelta completa
    freq: number                 // cantidad aproximada de montañas en la vuelta
    sharp: number                // >1 picos marcados, <1 lomas suaves
    jitter?: number
    gaps?: [number, number][]    // [azimut, medio ancho]: el cordón se hunde ahí (no tapa un hito)
    color: (t: number, n: THREE.Vector3, rand: Rand) => THREE.Color   // t: 0 valle → 1 pico
    fx?: Fx
}

export interface Ridge {
    // punto sobre la cara que mira a la isla; down 0 = cresta, 1 = pie
    at: (deg: number, down: number) => V3
}

// Cordón continuo en anillo (silueta de montañas por ruido), facetado en 4 filas
export function addRidge(fb: FacetBuilder, rand: Rand, o: RidgeOpts): Ridge {
    const n1 = periodicNoise(rand, Math.max(3, Math.round(o.freq)))
    const n2 = periodicNoise(rand, Math.round(o.freq * 2.7))
    const n3 = periodicNoise(rand, Math.round(o.freq * 6.3))
    const gaps = o.gaps ?? []
    const prof = (deg: number) => {
        const u = (deg + 180) / 360
        let f = 0.6 * n1(u) + 0.28 * n2(u) + 0.12 * n3(u)
        f = Math.pow(THREE.MathUtils.clamp((f - 0.22) / 0.56, 0, 1), o.sharp)
        let y = o.top[0] + (o.top[1] - o.top[0]) * f
        for (const [g, w] of gaps) {
            let d = Math.abs(deg - g) % 360
            if (d > 180) d = 360 - d
            const k = 1 - THREE.MathUtils.smoothstep(d, w * 0.6, w)
            y = y + (o.footY + 2 - y) * k
        }
        return y
    }
    const rf = [0, 0.16, 0.48, 1]
    const yf = [0, 0.2, 0.58, 1]
    const jit = o.jitter ?? 0.35
    const step = 360 / o.seg
    const rows: V3[][] = rf.map((r, k) => {
        const row: V3[] = []
        for (let i = 0; i < o.seg; i++) {
            const deg = -180 + (i + (k % 2) * 0.5 + (k > 0 && k < 3 ? (rand() - 0.5) * 0.6 : 0)) * step
            const top = prof(deg)
            const radius = o.R - o.depth * r + (k > 0 ? (rand() - 0.5) * jit * 2 : 0)
            const y = top + (o.footY - top) * yf[k] + (k === 1 || k === 2 ? (rand() - 0.5) * 0.7 : 0)
            const [x, z] = polar(deg, radius)
            row.push([x, y, z])
        }
        return row
    })
    const span = o.top[1] - o.top[0]
    const face = (a: V3, b: V3, c: V3) => {
        const cx = (a[0] + b[0] + c[0]) / 3
        const cy = (a[1] + b[1] + c[1]) / 3
        const cz = (a[2] + b[2] + c[2]) / 3
        const out: V3 = [cx * 1.4, cy - 4, cz * 1.4]
        fb.tri(a, b, c, o.color((cy - o.top[0]) / span, faceNormal(a, b, c, out), rand), o.fx ?? NO_FX, out)
    }
    for (let k = 0; k < 3; k++) stitch(rows[k], rows[k + 1], k % 2 === 1, face)
    return {
        at: (deg, down) => {
            const top = prof(deg)
            const [x, z] = polar(deg, o.R - o.depth * down * 0.8)
            return [x, top + (o.footY - top) * down, z]
        },
    }
}

// Punto sobre la ladera de un pico (ángulo en radianes en el plano xz, t = fracción de altura)
export function onPeak(p: PeakInfo, angle: number, t: number, inset = 0.85): V3 {
    const y = p.baseY + (p.topY - p.baseY) * t
    const r = peakRadiusAt({ ...p, crater: 0 }, y) * inset
    return [p.x + Math.cos(angle) * r, y, p.z + Math.sin(angle) * r]
}

// Nube low-poly: racimo de icosaedros aplastados con base plana
export function addCloud(
    fb: FacetBuilder, rand: Rand, tpl: Templates,
    cx: number, cy: number, cz: number, size: number, heading: number,
    colors: { top: THREE.Color; mid: THREE.Color; bottom: THREE.Color },
) {
    const n = 4 + Math.floor(rand() * 3)
    const dx = Math.cos(heading)
    const dz = Math.sin(heading)
    const paint = (nr: THREE.Vector3) => (nr.y > 0.35 ? colors.top : nr.y < -0.45 ? colors.bottom : colors.mid)
    for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * 2
        const r = size * (0.5 + 0.5 * (1 - Math.abs(u))) * (0.8 + rand() * 0.4)
        const along = u * size * 1.45 + (rand() - 0.5) * size * 0.3
        const depth = (rand() - 0.5) * size * 0.7
        const up = (1 - Math.abs(u)) * size * 0.32 + rand() * size * 0.12
        const m = compose(
            cx + dx * along - dz * depth, cy + up, cz + dz * along + dx * depth,
            r, r * 0.72, r * 0.95,
            rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6,
        )
        fb.addGeometry(size > 1.6 ? tpl.ico : tpl.icoLow, m, paint, NO_FX, cy - size * 0.28)
    }
}

// Pino de dos pisos (silueta)
export function addPine(fb: FacetBuilder, tpl: Templates, x: number, y: number, z: number, h: number, color: THREE.Color, fx: Fx = NO_FX) {
    fb.addGeometry(tpl.cone5, compose(x, y + h * 0.36, z, h * 0.3, h * 0.72, h * 0.3), color, fx)
    fb.addGeometry(tpl.cone5, compose(x, y + h * 0.7, z, h * 0.21, h * 0.6, h * 0.21), color, fx)
}

// Caña de bambú con hojas colgando; el balanceo crece hacia la punta
export function addBamboo(fb: FacetBuilder, rand: Rand, x: number, y: number, z: number, h: number, stalk: THREE.Color, leaf: THREE.Color) {
    const lx = (rand() - 0.5) * 0.14 * h
    const lz = (rand() - 0.5) * 0.14 * h
    const phase = rand() * Math.PI * 2
    const fx = (p: V3): Fx => ({ sway: Math.max(0, (p[1] - y) / h), phase })
    const w0 = 0.07 + h * 0.012
    const segs = 3
    const ring = (k: number): V3[] => {
        const t = k / segs
        const w = w0 * (1 - t * 0.5)
        const cx = x + lx * t * t
        const cz = z + lz * t * t
        return [0, 1, 2].map(i => {
            const a = (i / 3) * Math.PI * 2
            return [cx + Math.cos(a) * w, y + h * t, cz + Math.sin(a) * w] as V3
        })
    }
    for (let k = 0; k < segs; k++) {
        const r0 = ring(k)
        const r1 = ring(k + 1)
        const center: V3 = [x + lx * 0.3, y + h * (k + 0.5) / segs, z + lz * 0.3]
        for (let i = 0; i < 3; i++) fb.quad(r0[i], r0[(i + 1) % 3], r1[(i + 1) % 3], r1[i], stalk, fx, center)
    }
    const leaves = 8 + Math.floor(rand() * 4)
    for (let l = 0; l < leaves; l++) {
        const t = 0.55 + rand() * 0.45
        const bx = x + lx * t * t
        const bz = z + lz * t * t
        const by = y + h * t
        const a = rand() * Math.PI * 2
        const len = 0.8 + rand() * 0.7
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        // hoja ancha que cuelga: de lejos las copas se leen como plumas
        fb.tri(
            [bx - sa * 0.2, by + 0.1, bz + ca * 0.2],
            [bx + sa * 0.2, by - 0.1, bz - ca * 0.2],
            [bx + ca * len, by - len * 0.55, bz + sa * len],
            leaf, fx,
        )
    }
}

interface PartOpts { fx?: Fx }

// Pagoda de varios pisos; ruined = último piso roto y torcida
export function addPagoda(
    fb: FacetBuilder, tpl: Templates, x: number, y: number, z: number, s: number, rotY: number,
    wall: THREE.Color, roof: THREE.Color,
    opts: PartOpts & { tiers?: number; ruined?: boolean; tilt?: number; glow?: THREE.Color } = {},
) {
    const tiers = opts.tiers ?? 3
    const fx = opts.fx ?? NO_FX
    const base = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.tilt ?? 0, rotY, (opts.tilt ?? 0) * 0.6)),
        new THREE.Vector3(1, 1, 1),
    )
    const put = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, f: Fx = fx) => {
        fb.addGeometry(g, base.clone().multiply(m), c, f)
    }
    // zócalo
    put(tpl.box, compose(0, s * 0.06, 0, s * 0.95, s * 0.12, s * 0.95), wall)
    let yy = s * 0.12
    for (let i = 0; i < tiers; i++) {
        const w = s * (0.72 - i * 0.12)
        const hh = s * 0.36
        const broken = opts.ruined && i === tiers - 1
        if (broken) {
            // muñón de pared inclinado, sin techo
            put(tpl.box, compose(w * 0.15, yy + hh * 0.3, 0, w * 0.7, hh * 0.6, w * 0.8, 0, 0, 0.25), wall)
            break
        }
        put(tpl.box, compose(0, yy + hh / 2, 0, w, hh, w), wall)
        if (opts.glow && i === 0) {
            // ventana/puerta iluminada al frente
            put(tpl.box, compose(0, yy + hh * 0.45, w * 0.5, w * 0.35, hh * 0.45, 0.04), opts.glow, { ...fx, glow: 1 })
        }
        yy += hh
        // alero ancho y bajo
        put(tpl.pyramid, compose(0, yy + s * 0.09, 0, w * 1.75, s * 0.2, w * 1.75), roof)
        yy += s * 0.12
    }
    if (!opts.ruined) put(tpl.cone5, compose(0, yy + s * 0.25, 0, s * 0.05, s * 0.5, s * 0.05), roof)
}

// Casita con techo a cuatro aguas; la ventana encendida mira hacia +Z local (rotada por faceAngle)
export function addHouse(
    fb: FacetBuilder, tpl: Templates, x: number, y: number, z: number, s: number, faceAngle: number,
    wall: THREE.Color, roof: THREE.Color, windowColor: THREE.Color | null, phase = 0, fx: Fx = NO_FX,
) {
    const base = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, faceAngle, 0)),
        new THREE.Vector3(1, 1, 1),
    )
    const put = (g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, f: Fx = fx) => {
        fb.addGeometry(g, base.clone().multiply(m), c, f)
    }
    put(tpl.box, compose(0, s * 0.3, 0, s * 1.3, s * 0.6, s), wall)
    put(tpl.pyramid, compose(0, s * 0.78, 0, s * 1.9, s * 0.42, s * 1.5), roof)
    if (windowColor) put(tpl.box, compose(s * 0.2, s * 0.32, s * 0.5, s * 0.32, s * 0.26, 0.05), windowColor, { ...fx, glow: 1, phase: fx.phase ?? phase })
}

// Torii chiquito
export function addTorii(fb: FacetBuilder, tpl: Templates, x: number, y: number, z: number, s: number, rotY: number, color: THREE.Color, fx: Fx = NO_FX, broken = false) {
    const base = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
        new THREE.Vector3(1, 1, 1),
    )
    const put = (m: THREE.Matrix4) => fb.addGeometry(tpl.box, base.clone().multiply(m), color, fx)
    put(compose(-s * 0.4, s * 0.5, 0, s * 0.09, s, s * 0.09))
    if (!broken) {
        put(compose(s * 0.4, s * 0.5, 0, s * 0.09, s, s * 0.09))
        put(compose(0, s * 0.78, 0, s * 1.0, s * 0.07, s * 0.08))
        put(compose(0, s * 0.98, 0, s * 1.25, s * 0.09, s * 0.11))
    } else {
        put(compose(s * 0.4, s * 0.22, 0, s * 0.09, s * 0.44, s * 0.09))
        put(compose(-s * 0.15, s * 0.98, 0, s * 0.7, s * 0.09, s * 0.11, 0, 0, -0.18))
    }
}

// Islote flotante: cono de roca invertido con tapa de pasto. Devuelve la altura de la tapa.
export function addIslet(fb: FacetBuilder, rand: Rand, x: number, y: number, z: number, r: number, depth: number, rock: THREE.Color, top: THREE.Color, phase: number): number {
    const fx: Fx = { bob: 1, phase }
    const seg = 7
    const rows: V3[][] = []
    const levels = [
        { y: y, r: r },
        { y: y - depth * 0.35, r: r * 0.78 },
        { y: y - depth * 0.7, r: r * 0.42 },
    ]
    levels.forEach((lv, i) => {
        const row: V3[] = []
        for (let j = 0; j < seg; j++) {
            const a = ((j + (i % 2) * 0.5) / seg) * Math.PI * 2
            const rr = lv.r * (0.85 + rand() * 0.3)
            row.push([x + Math.cos(a) * rr, lv.y + (i ? (rand() - 0.5) * depth * 0.08 : 0), z + Math.sin(a) * rr])
        }
        rows.push(row)
    })
    const center: V3 = [x, y - depth * 0.4, z]
    const face = (a: V3, b: V3, c: V3) => fb.tri(a, b, c, vary(rock, rand, 0.12), fx, center)
    stitch(rows[0], rows[1], false, face)
    stitch(rows[1], rows[2], true, face)
    const tip: V3 = [x + (rand() - 0.5) * r * 0.3, y - depth, z + (rand() - 0.5) * r * 0.3]
    for (let j = 0; j < seg; j++) face(rows[2][j], rows[2][(j + 1) % seg], tip)
    const cap: V3 = [x, y + 0.12, z]
    for (let j = 0; j < seg; j++) {
        fb.tri(rows[0][j], rows[0][(j + 1) % seg], cap, vary(top, rand, 0.08), fx, [x, y - 5, z])
    }
    return y + 0.08
}

// Pilar de piedra caliza (karst): columna irregular con tapa verde
export function addPillar(
    fb: FacetBuilder, rand: Rand, x: number, z: number, baseY: number, topY: number, r: number,
    colors: { rock: THREE.Color; dark: THREE.Color; cap: THREE.Color },
): { x: number; y: number; z: number; r: number } {
    const seg = 7
    const rings = 6
    const ph = rand() * 6.28
    const leanX = (rand() - 0.5) * r * 0.6
    const leanZ = (rand() - 0.5) * r * 0.6
    const colColors = Array.from({ length: seg }, () => (rand() < 0.4 ? colors.dark : colors.rock))
    const rows: V3[][] = []
    const centers: V3[] = []
    for (let i = 0; i <= rings; i++) {
        const t = i / rings
        const y = baseY + (topY - baseY) * t
        const cx = x + leanX * Math.sin(t * 2.2 + ph)
        const cz = z + leanZ * Math.sin(t * 1.7 + ph * 0.5)
        const rr = r * (1 + 0.16 * Math.sin(t * 7 + ph) + (rand() - 0.5) * 0.12) * (i === rings ? 0.9 : 1)
        centers.push([cx, y, cz])
        const row: V3[] = []
        for (let j = 0; j < seg; j++) {
            const a = ((j + (i % 2) * 0.5) / seg) * Math.PI * 2
            const k = rr * (0.85 + rand() * 0.3)
            row.push([cx + Math.cos(a) * k, y + (i > 0 && i < rings ? (rand() - 0.5) * 0.6 : 0), cz + Math.sin(a) * k])
        }
        rows.push(row)
    }
    for (let i = 0; i < rings; i++) {
        let j = 0
        const lower = rows[i]
        const upper = rows[i + 1]
        const inner = centers[i]
        stitch(lower, upper, i % 2 === 1, (a, b, c) => {
            const color = colColors[Math.floor(j / 2) % seg]
            j++
            fb.tri(a, b, c, vary(color, rand, 0.08), NO_FX, [inner[0], (a[1] + b[1] + c[1]) / 3, inner[2]])
        })
    }
    const top = rows[rings]
    const tc = centers[rings]
    const dome: V3 = [tc[0], topY + r * 0.28, tc[2]]
    for (let j = 0; j < seg; j++) fb.tri(top[j], top[(j + 1) % seg], dome, vary(colors.cap, rand, 0.1), NO_FX, [tc[0], topY - 5, tc[2]])
    return { x: tc[0], y: topY, z: tc[2], r: r * 0.9 }
}

// ---------- materiales ----------

export type TimeUniform = { value: number }

export interface TerrainLook {
    lightDir: THREE.Vector3
    sun: THREE.Color
    sky: THREE.Color
    ground: THREE.Color
    haze: THREE.Color
    hazeNear: number
    hazeFar: number
    hazeMax: number
    low: THREE.Color
    lowY0: number
    lowY1: number
    lowMax: number
}

// Terreno, nubes low-poly y siluetas: luz facetada + bruma por distancia (sin la niebla de la escena)
export function makeTerrainMaterial(look: TerrainLook, time: TimeUniform): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        side: THREE.DoubleSide,
        uniforms: {
            uTime: time,
            uLightDir: { value: look.lightDir.clone().normalize() },
            uSun: { value: look.sun },
            uSky: { value: look.sky },
            uGround: { value: look.ground },
            uHaze: { value: look.haze },
            uHazeP: { value: new THREE.Vector3(look.hazeNear, look.hazeFar, look.hazeMax) },
            uLow: { value: look.low },
            uLowP: { value: new THREE.Vector3(look.lowY0, look.lowY1, look.lowMax) },
        },
        vertexShader: /* glsl */`
            attribute vec3 aColor;
            attribute vec4 aFx;
            attribute float aHaze;
            uniform float uTime;
            varying vec3 vColor;
            varying vec3 vNormal;
            varying vec3 vWorld;
            varying float vGlow;
            varying float vPhase;
            varying float vHazeK;
            void main() {
                vHazeK = aHaze;
                vec3 p = position;
                // balanceo (bambu) y flotacion (islotes)
                p.x += aFx.x * sin(uTime * 0.9 + aFx.w) * 0.22;
                p.z += aFx.x * cos(uTime * 0.7 + aFx.w * 1.3) * 0.12;
                p.y += aFx.z * sin(uTime * 0.45 + aFx.w) * 0.32;
                vec4 wp = modelMatrix * vec4(p, 1.0);
                vWorld = wp.xyz;
                vNormal = normalize(mat3(modelMatrix) * normal);
                vColor = aColor;
                vGlow = aFx.y;
                vPhase = aFx.w;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: /* glsl */`
            uniform float uTime;
            uniform vec3 uLightDir;
            uniform vec3 uSun;
            uniform vec3 uSky;
            uniform vec3 uGround;
            uniform vec3 uHaze;
            uniform vec3 uHazeP;
            uniform vec3 uLow;
            uniform vec3 uLowP;
            varying vec3 vColor;
            varying vec3 vNormal;
            varying vec3 vWorld;
            varying float vGlow;
            varying float vPhase;
            varying float vHazeK;
            void main() {
                vec3 n = normalize(vNormal);
                float diff = max(dot(n, uLightDir), 0.0);
                vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
                vec3 col = vColor * (amb + uSun * diff);
                // emisivo que fluye hacia abajo (lava) o titila (ventanas)
                float flow = 0.7 + 0.3 * sin(vWorld.y * 1.7 + uTime * 2.2 + vPhase * 3.0);
                col = mix(col, vColor * (0.8 + 0.5 * flow), vGlow);
                float d = length(vWorld.xz);
                float haze = smoothstep(uHazeP.x, uHazeP.y, d) * uHazeP.z * vHazeK;
                col = mix(col, uHaze, haze * (1.0 - vGlow * 0.5));
                float low = (1.0 - smoothstep(uLowP.x, uLowP.y, vWorld.y)) * uLowP.z;
                col = mix(col, uLow, low * (1.0 - vGlow * 0.4));
                gl_FragColor = vec4(col, 1.0);
                #include <colorspace_fragment>
            }
        `,
    })
}

export interface SeaLook {
    lit: THREE.Color
    shade: THREE.Color
    haze: THREE.Color
    glow: THREE.Color
    glowDir: THREE.Vector2
    glowPow: number
    gap: number
    hot?: [number, number, number, number]   // x, z, radio, fuerza
    hotColor?: THREE.Color
    hazeNear: number
    hazeFar: number
}

// Mar de nubes: plano con ruido en capas, relieve falso hacia la luz y bruma al horizonte
export function makeSeaMaterial(look: SeaLook, time: TimeUniform): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        uniforms: {
            uTime: time,
            uNoise: { value: getNoiseTexture() },
            uLit: { value: look.lit },
            uShade: { value: look.shade },
            uHaze: { value: look.haze },
            uGlow: { value: look.glow },
            uGlowDir: { value: look.glowDir.clone().normalize() },
            uGlowPow: { value: look.glowPow },
            uGap: { value: look.gap },
            uHot: { value: new THREE.Vector4(...(look.hot ?? [0, 0, 1, 0])) },
            uHotColor: { value: look.hotColor ?? new THREE.Color(0, 0, 0) },
            uHazeRange: { value: new THREE.Vector2(look.hazeNear, look.hazeFar) },
        },
        vertexShader: /* glsl */`
            varying vec3 vWorld;
            void main() {
                vec4 wp = modelMatrix * vec4(position, 1.0);
                vWorld = wp.xyz;
                gl_Position = projectionMatrix * viewMatrix * wp;
            }
        `,
        fragmentShader: /* glsl */`
            uniform sampler2D uNoise;
            uniform float uTime;
            uniform vec3 uLit;
            uniform vec3 uShade;
            uniform vec3 uHaze;
            uniform vec3 uGlow;
            uniform vec2 uGlowDir;
            uniform float uGlowPow;
            uniform float uGap;
            uniform vec4 uHot;
            uniform vec3 uHotColor;
            uniform vec2 uHazeRange;
            varying vec3 vWorld;
            float dens(vec2 p, vec2 drift) {
                float a = texture2D(uNoise, p * 0.011 + drift).r;
                float b = texture2D(uNoise, p * 0.029 - drift * 1.7).g;
                float c = texture2D(uNoise, p * 0.07 + drift * 2.6).b;
                return a * 0.5 + b * 0.32 + c * 0.18;
            }
            void main() {
                vec2 p = vWorld.xz;
                float d = length(p);
                vec2 drift = vec2(uTime * 0.0032, uTime * 0.0011);
                float n = dens(p, drift);
                float nl = dens(p + uGlowDir * 2.5, drift);
                float light = clamp(0.5 + (n - nl) * 5.0, 0.0, 1.0);
                float body = smoothstep(0.3, 0.72, n);
                vec3 col = mix(uShade, uLit, body * 0.62 + light * 0.38);
                // reflejo del sol / luna sobre las nubes
                float g = pow(max(dot(p / max(d, 0.001), uGlowDir), 0.0), uGlowPow) * smoothstep(6.0, 55.0, d);
                col += uGlow * g * (0.35 + 0.65 * body);
                // punto caliente (lava)
                float hot = 1.0 - smoothstep(0.0, uHot.z, distance(p, uHot.xy));
                col += uHotColor * hot * hot * uHot.w * (0.45 + 0.55 * body);
                // sombra suave bajo la isla
                col *= mix(0.7, 1.0, smoothstep(3.0, 11.0, d));
                float haze = smoothstep(uHazeRange.x, uHazeRange.y, d);
                col = mix(col, uHaze, haze * 0.88);
                float alpha = mix(uGap, 1.0, smoothstep(0.3, 0.56, n));
                alpha = mix(alpha, 1.0, haze);
                alpha *= 1.0 - smoothstep(60.0, 74.0, d);
                gl_FragColor = vec4(col, alpha);
                #include <colorspace_fragment>
            }
        `,
    })
}

// ---------- billboards (nubes suaves, niebla, humo, luces, chispas) ----------

export interface Bill {
    p: V3
    w: number            // medio ancho
    h: number            // medio alto
    color: THREE.Color
    alpha: number
    seed: number
    // [tipo, a, b, c]: 0 deriva (amp, vel) · 1 humo (subida, viento x, período)
    // 2 chispa (vel. horiz, vel. vert, período) · 3 titileo (vel, fase de flotación, peso de flotación)
    motion?: [number, number, number, number]
}

export function buildBillboards(list: Bill[]): THREE.BufferGeometry {
    const n = list.length
    const pos = new Float32Array(n * 12)
    const corner = new Float32Array(n * 8)
    const size = new Float32Array(n * 8)
    const color = new Float32Array(n * 16)
    const motion = new Float32Array(n * 16)
    const seed = new Float32Array(n * 4)
    const index: number[] = []
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    list.forEach((b, i) => {
        const m = b.motion ?? [0, 0, 0, 0]
        for (let k = 0; k < 4; k++) {
            const v = i * 4 + k
            pos.set(b.p, v * 3)
            corner.set(corners[k], v * 2)
            size.set([b.w, b.h], v * 2)
            color.set([b.color.r, b.color.g, b.color.b, b.alpha], v * 4)
            motion.set(m, v * 4)
            seed[v] = b.seed
        }
        const o = i * 4
        index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2))
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 2))
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 4))
    g.setAttribute('aMotion', new THREE.BufferAttribute(motion, 4))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    g.setIndex(index)
    return g
}

export interface BillLook {
    additive?: boolean
    lumpy?: number         // 0 disco suave, 1 borde grumoso
    shadeBottom?: number   // oscurece la parte de abajo (volumen)
    hot?: THREE.Color      // color del humo recién nacido (iluminado por la lava)
    haze?: THREE.Color
    hazeNear?: number
    hazeFar?: number
    hazeMax?: number
}

export function makeBillboardMaterial(look: BillLook, time: TimeUniform): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: look.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
            uTime: time,
            uNoise: { value: getNoiseTexture() },
            uLumpy: { value: look.lumpy ?? 0 },
            uShadeBottom: { value: look.shadeBottom ?? 0 },
            uHot: { value: look.hot ?? new THREE.Color(0, 0, 0) },
            uHaze: { value: look.haze ?? new THREE.Color(0, 0, 0) },
            uHazeP: { value: new THREE.Vector3(look.hazeNear ?? 20, look.hazeFar ?? 70, look.hazeMax ?? 0) },
        },
        vertexShader: /* glsl */`
            attribute vec2 aCorner;
            attribute vec2 aSize;
            attribute vec4 aColor;
            attribute vec4 aMotion;
            attribute float aSeed;
            uniform float uTime;
            uniform vec3 uHot;
            uniform vec3 uHaze;
            uniform vec3 uHazeP;
            varying vec2 vCorner;
            varying vec4 vColor;
            varying float vSeed;
            void main() {
                vec3 c = position;
                vec2 size = aSize;
                vec3 rgb = aColor.rgb;
                float alpha = aColor.a;
                float kind = aMotion.x;
                if (kind < 0.5) {
                    // deriva lenta
                    c.x += sin(uTime * aMotion.z + aSeed * 6.28) * aMotion.y;
                    c.z += cos(uTime * aMotion.z * 0.8 + aSeed * 4.1) * aMotion.y * 0.4;
                    c.y += sin(uTime * aMotion.z * 1.3 + aSeed * 3.1) * aMotion.y * 0.08;
                } else if (kind < 1.5) {
                    // humo: sube, se abre y el viento lo tumba
                    float life = fract(aSeed + uTime / aMotion.w);
                    float rise = 1.0 - exp(-life * 3.2);
                    c.y += aMotion.y * rise;
                    c.x += aMotion.z * life * life;
                    c.z += aMotion.z * 0.25 * life;
                    size *= mix(0.3, 1.7, sqrt(life));
                    alpha *= smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.55, 1.0, life));
                    rgb = mix(uHot, rgb, smoothstep(0.0, 0.4, life));
                } else if (kind < 2.5) {
                    // chispa balistica
                    float life = fract(aSeed * 7.31 + uTime / aMotion.w);
                    float t = life * aMotion.w;
                    float a = aSeed * 43.0;
                    c.x += cos(a) * aMotion.y * t;
                    c.z += sin(a) * aMotion.y * t * 0.6;
                    c.y += aMotion.z * t - 4.9 * t * t;
                    alpha *= (1.0 - life) * smoothstep(0.0, 0.05, life);
                } else {
                    // titileo (y flota junto con su islote, igual que el shader del terreno)
                    float f = sin(uTime * aMotion.y + aSeed * 50.0) * sin(uTime * aMotion.y * 2.3 + aSeed * 17.0);
                    alpha *= 0.7 + 0.3 * f;
                    c.y += sin(uTime * 0.45 + aMotion.z) * 0.32 * aMotion.w;
                }
                float d = length(c.xz);
                rgb = mix(rgb, uHaze, smoothstep(uHazeP.x, uHazeP.y, d) * uHazeP.z);
                vec4 mv = modelViewMatrix * vec4(c, 1.0);
                mv.xy += aCorner * size;
                vCorner = aCorner;
                vColor = vec4(rgb, alpha);
                vSeed = aSeed;
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */`
            uniform sampler2D uNoise;
            uniform float uLumpy;
            uniform float uShadeBottom;
            varying vec2 vCorner;
            varying vec4 vColor;
            varying float vSeed;
            void main() {
                float d = length(vCorner);
                float n = texture2D(uNoise, vCorner * 0.22 + vec2(vSeed * 7.31, vSeed * 3.17)).r;
                float edge = d + (n - 0.5) * uLumpy * 0.7;
                float a = 1.0 - smoothstep(0.2, 1.0, edge);
                a *= a;
                vec3 col = vColor.rgb * mix(1.0, 0.6 + 0.4 * smoothstep(-0.9, 0.5, vCorner.y), uShadeBottom);
                gl_FragColor = vec4(col, a * vColor.a);
                #include <colorspace_fragment>
            }
        `,
    })
}

// ---------- aves en silueta (siempre de frente a la cámara) ----------

// u, v en el plano de pantalla; fa/fb = peso del aleteo (fase y fase atrasada)
type Shape = [number, number, number, number]

const BIRD_WING: Shape[][] = [
    [[0, 0.07, 0, 0], [0, -0.07, 0, 0], [0.5, 0, 0.32, 0]],
    [[0.5, 0.045, 0.32, 0], [0.5, -0.045, 0.32, 0], [1, 0.08, 0.32, 0.38]],
]

// grulla de perfil: cuerpo, cuello, patas y alas que suben y bajan
const CRANE_PARTS: { tri: Shape[]; colors: string[] }[] = [
    // ala lejana (gris)
    { tri: [[-0.18, 0.04, 0, 0], [0.14, 0.04, 0, 0], [-0.02, 0, 0.42, 0]], colors: ['#c8c2cc', '#c8c2cc', '#c8c2cc'] },
    { tri: [[-0.16, 0, 0.42, 0], [0.1, 0, 0.42, 0], [-0.22, 0, 0.42, 0.4]], colors: ['#c8c2cc', '#c8c2cc', '#3a3438'] },
    // cuerpo
    { tri: [[-0.45, 0, 0, 0], [-0.05, 0.09, 0, 0], [0.35, 0.02, 0, 0]], colors: ['#f4f0f2', '#f4f0f2', '#f4f0f2'] },
    { tri: [[-0.45, 0, 0, 0], [0.35, 0.02, 0, 0], [-0.05, -0.08, 0, 0]], colors: ['#f4f0f2', '#f4f0f2', '#e2dce4'] },
    // cuello y cabeza
    { tri: [[0.3, 0.05, 0, 0], [0.3, -0.01, 0, 0], [0.86, 0.1, 0, 0]], colors: ['#f4f0f2', '#f4f0f2', '#2a2428'] },
    { tri: [[0.82, 0.13, 0, 0], [0.82, 0.06, 0, 0], [1.2, 0.08, 0, 0]], colors: ['#c83a32', '#2a2428', '#8a8070'] },
    // patas
    { tri: [[-0.4, 0.02, 0, 0], [-0.4, -0.03, 0, 0], [-1.05, -0.06, 0, 0]], colors: ['#3a3438', '#3a3438', '#3a3438'] },
    // ala cercana
    { tri: [[-0.22, 0.04, 0, 0], [0.12, 0.04, 0, 0], [-0.06, 0, 0.5, 0]], colors: ['#ffffff', '#ffffff', '#f4f0f2'] },
    { tri: [[-0.22, 0, 0.5, 0], [0.08, 0, 0.5, 0], [-0.3, 0, 0.5, 0.46]], colors: ['#f4f0f2', '#f4f0f2', '#141014'] },
]

export interface Flyer { offset: V3; phase: number }

export function buildFlyers(list: Flyer[], kind: 'bird' | 'crane', birdColor = '#2a1626'): THREE.BufferGeometry {
    const pos: number[] = []
    const body: number[] = []
    const shape: number[] = []
    const color: number[] = []
    const push = (f: Flyer, s: Shape, c: THREE.Color) => {
        pos.push(...f.offset)
        body.push(...f.offset, f.phase)
        shape.push(...s)
        color.push(c.r, c.g, c.b)
    }
    for (const f of list) {
        if (kind === 'bird') {
            const c = new THREE.Color(birdColor)
            for (const side of [-1, 1]) {
                for (const tri of BIRD_WING) {
                    for (const s of tri) push(f, [s[0] * side, s[1], s[2], s[3]], c)
                }
            }
        } else {
            for (const part of CRANE_PARTS) {
                part.tri.forEach((s, i) => push(f, s, new THREE.Color(part.colors[i])))
            }
        }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 4))
    g.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 4))
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(color, 3))
    return g
}

export function makeFlyerMaterial(opts: { scale: number; flap: number; glide: number; haze: THREE.Color; hazeK: number }, time: TimeUniform): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
            uTime: time,
            uScale: { value: opts.scale },
            uFlap: { value: opts.flap },
            uGlide: { value: opts.glide },
            uAlpha: { value: 1 },
            uOrbit: { value: 1 },
            uHaze: { value: opts.haze },
            uHazeK: { value: opts.hazeK },
        },
        vertexShader: /* glsl */`
            attribute vec4 aBody;
            attribute vec4 aShape;
            attribute vec3 aColor;
            uniform float uTime;
            uniform float uScale;
            uniform float uFlap;
            uniform float uGlide;
            uniform float uOrbit;
            varying vec3 vColor;
            void main() {
                float ph = uTime * uFlap + aBody.w;
                // planeo: por momentos casi no aletean
                float amp = mix(1.0, 0.25 + 0.75 * smoothstep(-0.2, 0.7, sin(uTime * 0.23 + aBody.w * 2.0)), uGlide);
                vec3 off = aBody.xyz;
                off.y += sin(uTime * 0.8 + aBody.w * 3.0) * 0.18;
                vec4 wp = modelMatrix * vec4(off, 1.0);
                // hacia donde vuela (tangente de la orbita) para orientar el perfil
                vec3 tangent = vec3(-wp.z, 0.0, wp.x) * uOrbit;
                float hs = (viewMatrix * vec4(tangent, 0.0)).x >= 0.0 ? 1.0 : -1.0;
                vec2 local = vec2(aShape.x * hs, aShape.y + amp * (aShape.z * sin(ph) + aShape.w * sin(ph - 0.8)));
                vec4 mv = viewMatrix * wp;
                mv.xy += local * uScale;
                vColor = aColor;
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */`
            uniform float uAlpha;
            uniform vec3 uHaze;
            uniform float uHazeK;
            varying vec3 vColor;
            void main() {
                gl_FragColor = vec4(mix(vColor, uHaze, uHazeK), uAlpha);
                #include <colorspace_fragment>
            }
        `,
    })
}

// ---------- vía láctea y estrellas fugaces ----------

// Franja sobre un gran círculo inclinado `incl` que corta el horizonte en el azimut `crossDeg`
export function buildMilkyWay(crossDeg: number, inclDeg: number, halfWidth: number, radius: number): THREE.BufferGeometry {
    const c = THREE.MathUtils.degToRad(crossDeg)
    const top = c + Math.PI / 2
    const inc = THREE.MathUtils.degToRad(inclDeg)
    const A = new THREE.Vector3(Math.sin(c), 0, -Math.cos(c))
    const B = new THREE.Vector3(Math.cos(inc) * Math.sin(top), Math.sin(inc), -Math.cos(inc) * Math.cos(top))
    const N = new THREE.Vector3().crossVectors(A, B).normalize()
    const us = 96
    const vs = 6
    const pos: number[] = []
    const uv: number[] = []
    const index: number[] = []
    const d = new THREE.Vector3()
    for (let i = 0; i <= us; i++) {
        const u = -0.9 + (i / us) * (Math.PI + 1.8)
        for (let j = 0; j <= vs; j++) {
            const v = (j / vs) * 2 - 1
            d.copy(A).multiplyScalar(Math.cos(u)).addScaledVector(B, Math.sin(u)).addScaledVector(N, v * halfWidth).normalize()
            pos.push(d.x * radius, d.y * radius, d.z * radius)
            uv.push(i / us, v)
        }
    }
    for (let i = 0; i < us; i++) {
        for (let j = 0; j < vs; j++) {
            const a = i * (vs + 1) + j
            const b = a + vs + 1
            index.push(a, b, a + 1, a + 1, b, b + 1)
        }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    return g
}

export function makeMilkyWayMaterial(intensity: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
            uNoise: { value: getNoiseTexture() },
            uIntensity: { value: intensity },
        },
        vertexShader: /* glsl */`
            attribute vec2 aUv;
            varying vec2 vUv;
            varying float vY;
            void main() {
                vUv = aUv;
                vY = normalize(position).y;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */`
            uniform sampler2D uNoise;
            uniform float uIntensity;
            varying vec2 vUv;
            varying float vY;
            void main() {
                float v = vUv.y;
                float edge = 1.0 - smoothstep(0.5, 1.0, abs(v));
                float core = exp(-v * v * 3.0) * edge;
                vec2 q = vec2(vUv.x * 5.0, v * 0.3);
                float n1 = texture2D(uNoise, q).r;
                float n2 = texture2D(uNoise, q * 2.3 + 0.37).g;
                float cloud = core * smoothstep(0.2, 0.85, n1 * 0.65 + n2 * 0.35);
                // grieta oscura de polvo en el centro
                float rift = smoothstep(0.5, 0.75, n2) * exp(-v * v * 12.0);
                cloud *= 1.0 - rift * 0.7;
                // polvo de estrellas tenues
                float n3 = texture2D(uNoise, q * 5.0 + 0.71).b;
                float dust = smoothstep(0.72, 0.95, n3) * core * 0.3;
                vec3 c = mix(vec3(0.2, 0.26, 0.8), vec3(0.55, 0.36, 0.9), n1);
                c = mix(c, vec3(1.0, 0.8, 0.62), core * core * 0.5 * n2);
                float fadeH = smoothstep(0.0, 0.1, vY) * smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
                vec3 outc = (c * cloud * 0.45 + vec3(0.8, 0.85, 1.0) * dust) * fadeH * uIntensity;
                gl_FragColor = vec4(outc, 1.0);
                #include <colorspace_fragment>
            }
        `,
    })
}

export function buildMeteors(periods: number[]): THREE.BufferGeometry {
    const pos: number[] = []
    const corner: number[] = []
    const meteor: number[] = []
    const index: number[] = []
    const corners = [[0, -1], [0, 1], [1, 1], [1, -1]]
    periods.forEach((p, i) => {
        for (const c of corners) {
            pos.push(0, 10, -70)
            corner.push(c[0], c[1])
            meteor.push(p, i * 0.37 + 0.13)
        }
        const o = i * 4
        index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
    g.setAttribute('aMeteor', new THREE.Float32BufferAttribute(meteor, 2))
    g.setIndex(index)
    return g
}

export function makeMeteorMaterial(time: TimeUniform): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        fog: false,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uTime: time },
        vertexShader: /* glsl */`
            attribute vec2 aCorner;
            attribute vec2 aMeteor;
            uniform float uTime;
            varying float vAlpha;
            varying float vAlong;
            float hash(float n) { return fract(sin(n) * 43758.5453); }
            vec3 skyDir(float az, float el) {
                return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
            }
            void main() {
                float P = aMeteor.x;
                float tt = uTime + aMeteor.y * P;
                float cyc = floor(tt / P);
                float lt = tt - cyc * P;
                float dur = 1.1;
                float k = clamp(lt / dur, 0.0, 1.0);
                float isOn = step(lt, dur);
                float h1 = hash(cyc * 12.9898 + aMeteor.y * 78.233);
                float h2 = hash(cyc * 39.346 + aMeteor.y * 11.135);
                float h3 = hash(cyc * 73.156 + aMeteor.y * 52.235);
                float az0 = mix(-0.5, 0.5, h1);
                float el0 = mix(0.1, 0.17, h2);
                float dirS = h3 < 0.5 ? -1.0 : 1.0;
                float az1 = az0 + dirS * 0.22;
                float el1 = el0 - 0.13;
                float kb = max(k - 0.4, 0.0);
                vec3 head = skyDir(mix(az0, az1, k), mix(el0, el1, k)) * 72.0;
                vec3 tail = skyDir(mix(az0, az1, kb), mix(el0, el1, kb)) * 72.0;
                vec3 p = mix(head, tail, aCorner.x);
                vec3 along = normalize(head - tail + vec3(0.0, 0.0001, 0.0));
                vec3 toCam = normalize(cameraPosition - p);
                vec3 sideV = normalize(cross(along, toCam));
                p += sideV * aCorner.y * 0.13 * (1.0 - aCorner.x * 0.8) * isOn;
                vAlpha = isOn * smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.75, 1.0, k));
                vAlong = aCorner.x;
                gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
            }
        `,
        fragmentShader: /* glsl */`
            varying float vAlpha;
            varying float vAlong;
            void main() {
                float a = vAlpha * pow(1.0 - vAlong, 1.6);
                vec3 c = mix(vec3(0.75, 0.85, 1.0), vec3(1.0), 1.0 - vAlong) * a * 1.6;
                gl_FragColor = vec4(c, 1.0);
                #include <colorspace_fragment>
            }
        `,
    })
}
