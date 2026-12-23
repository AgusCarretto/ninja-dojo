// Utilidades privadas de los modelos de decoración (grupo B): tubos sobre curvas,
// tornos con color por franja, vigas con puntas levantadas, hojas, materiales
// compartidos y destellos. Todo se usa una sola vez por modelo (cache a nivel módulo).
import * as THREE from 'three'
import { MeshBuilder, TriSoup, type V3 } from '../props-kit'
import { getSoftTexture } from '../textures'

type Col = THREE.ColorRepresentation
const UP = new THREE.Vector3(0, 1, 0)

// matriz con rotación en orden YXZ: primero inclina (x, z) y después gira el rumbo (y)
export function yxz(pos: V3, rot: V3, scale: number | V3 = 1): THREE.Matrix4 {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale
    return new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')),
        new THREE.Vector3(s[0], s[1], s[2]),
    )
}

// cilindro entre dos puntos (postes inclinados, mangos, cuerdas)
export function limb(B: MeshBuilder, from: V3, to: V3, r0: number, r1: number, color: Col, sides = 6, jitter = 0.05) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const dir = b.clone().sub(a)
    const len = dir.length()
    const m = new THREE.Matrix4().compose(
        a.add(b).multiplyScalar(0.5),
        new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()),
        new THREE.Vector3(1, 1, 1),
    )
    B.add(new THREE.CylinderGeometry(r1, r0, len, sides, 1), color, { matrix: m, jitter })
}

interface TubeOpts {
    up?: (p: THREE.Vector3, i: number) => THREE.Vector3 // hacia dónde mira el "lomo" (ang = 0)
    squash?: number                                       // achata el ancho lateral
    caps?: boolean
}

// tubo facetado a lo largo de puntos; color por cara según t (0..1 a lo largo) y ang (0 = lomo, PI = panza)
export function tubeGeo(
    pts: THREE.Vector3[], radius: (t: number) => number, sides: number,
    color: (t: number, ang: number) => THREE.Color, o: TubeOpts = {},
): THREE.BufferGeometry {
    const s = new TriSoup()
    const n = pts.length
    const rings: V3[][] = []
    const T = new THREE.Vector3(), N = new THREE.Vector3(), L = new THREE.Vector3()
    const tans: THREE.Vector3[] = []
    for (let i = 0; i < n; i++) {
        T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize()
        tans.push(T.clone())
        const ref = o.up ? o.up(pts[i], i) : UP
        N.copy(ref).addScaledVector(T, -ref.dot(T))
        if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T, -T.x)
        N.normalize()
        L.crossVectors(T, N)
        const r = Math.max(radius(i / (n - 1)), 0.002)
        const ring: V3[] = []
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2
            const c = Math.cos(a) * r, sn = Math.sin(a) * r * (o.squash ?? 1)
            ring.push([pts[i].x + N.x * c + L.x * sn, pts[i].y + N.y * c + L.y * sn, pts[i].z + N.z * c + L.z * sn])
        }
        rings.push(ring)
    }
    for (let i = 0; i < n - 1; i++) {
        const tm = (i + 0.5) / (n - 1)
        const cx = (pts[i].x + pts[i + 1].x) / 2, cy = (pts[i].y + pts[i + 1].y) / 2, cz = (pts[i].z + pts[i + 1].z) / 2
        for (let k = 0; k < sides; k++) {
            const k2 = (k + 1) % sides
            const a = rings[i][k], b = rings[i][k2], c = rings[i + 1][k2], d = rings[i + 1][k]
            const hint: V3 = [(a[0] + b[0] + c[0] + d[0]) / 4 - cx, (a[1] + b[1] + c[1] + d[1]) / 4 - cy, (a[2] + b[2] + c[2] + d[2]) / 4 - cz]
            s.quad(a, b, c, d, hint, color(tm, ((k + 0.5) / sides) * Math.PI * 2))
        }
    }
    if (o.caps !== false) {
        for (const [i, sign] of [[0, -1], [n - 1, 1]] as const) {
            const p = pts[i], t = tans[i]
            const ctr: V3 = [p.x, p.y, p.z]
            const hint: V3 = [t.x * sign, t.y * sign, t.z * sign]
            const col = color(i === 0 ? 0 : 1, -1)
            for (let k = 0; k < sides; k++) s.tri(ctr, rings[i][k], rings[i][(k + 1) % sides], hint, col)
        }
    }
    return s.geometry()
}

// torno alrededor de Y con color por franja. El perfil va desde arriba en el eje, por afuera,
// hasta abajo en el eje: el exterior queda a la izquierda del recorrido.
export function latheGeo(prof: [number, number][], segs: number, color: (i: number, ang: number) => THREE.Color, a0 = 0): THREE.BufferGeometry {
    const s = new TriSoup()
    const P = (r: number, y: number, a: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r]
    for (let i = 0; i < prof.length - 1; i++) {
        const [r0, y0] = prof[i], [r1, y1] = prof[i + 1]
        const nr = -(y1 - y0), ny = r1 - r0 // normal 2D hacia afuera
        for (let k = 0; k < segs; k++) {
            const t0 = a0 + (k / segs) * Math.PI * 2, t1 = a0 + ((k + 1) / segs) * Math.PI * 2
            const tm = (t0 + t1) / 2
            const hint: V3 = [Math.sin(tm) * nr, ny, Math.cos(tm) * nr]
            const col = color(i, tm)
            s.quad(P(r0, y0, t0), P(r0, y0, t1), P(r1, y1, t1), P(r1, y1, t0), hint, col)
        }
    }
    return s.geometry()
}

// viga a lo largo de X con las puntas levantadas (kasagi, travesaños): y += lift * |x/half|^pow
export function curvedBeamGeo(half: number, h: number, d: number, lift: number, segs = 10, pow = 2.4, topD = d): THREE.BufferGeometry {
    const s = new TriSoup()
    const sec = (x: number) => {
        const y = lift * Math.pow(Math.abs(x) / half, pow)
        return {
            bf: [x, y, d / 2] as V3, bb: [x, y, -d / 2] as V3,
            tf: [x, y + h, topD / 2] as V3, tb: [x, y + h, -topD / 2] as V3,
        }
    }
    for (let i = 0; i < segs; i++) {
        const A = sec(-half + (2 * half * i) / segs), B = sec(-half + (2 * half * (i + 1)) / segs)
        s.quad(A.tf, B.tf, B.tb, A.tb, [0, 1, 0])
        s.quad(A.bf, B.bf, B.bb, A.bb, [0, -1, 0])
        s.quad(A.bf, B.bf, B.tf, A.tf, [0, 0, 1])
        s.quad(A.bb, B.bb, B.tb, A.tb, [0, 0, -1])
    }
    for (const sign of [-1, 1]) {
        const E = sec(sign * half)
        s.quad(E.bf, E.bb, E.tb, E.tf, [sign, 0, 0])
    }
    return s.geometry()
}

// hoja/fronda: rombo achatado que sale de la base con rumbo (yaw) e inclinación (pitch > 0 = hacia arriba).
// Devuelve la punta para encadenar otro tramo.
export function leaf(B: MeshBuilder, base: V3, yaw: number, pitch: number, len: number, w: number, color: Col, thick = 0.012): V3 {
    const g = new THREE.OctahedronGeometry(1, 0)
    g.scale(w / 2, thick, len / 2)
    g.translate(0, 0, len / 2)
    const m = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(-pitch))
    m.setPosition(base[0], base[1], base[2])
    B.add(g, color, { matrix: m, jitter: 0.08 })
    const tip = new THREE.Vector3(0, 0, len).applyMatrix4(m)
    return [tip.x, tip.y, tip.z]
}

// ---------- materiales ----------
const matCache = new Map<number, THREE.MeshStandardMaterial>()
// material estático con color por vértice, compartido por todos los modelos (no animar)
export function vcMat(roughness = 0.8): THREE.MeshStandardMaterial {
    let m = matCache.get(roughness)
    if (!m) {
        m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness })
        matCache.set(roughness, m)
    }
    return m
}

// halo aditivo suave (sprite)
export function haloMat(color: Col, opacity: number): THREE.SpriteMaterial {
    return new THREE.SpriteMaterial({
        map: getSoftTexture(), color, transparent: true, opacity,
        depthWrite: false, blending: THREE.AdditiveBlending,
    })
}

// destello de cuatro puntas (brillos de oro, filos)
let starTex: THREE.CanvasTexture | null = null
export function getStarTexture(): THREE.CanvasTexture {
    if (starTex) return starTex
    const size = 64, c = size / 2
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createRadialGradient(c, c, 0, c, c, c)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.2, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    for (const [w, h] of [[c * 0.13, c], [c, c * 0.13]]) {
        ctx.beginPath()
        ctx.moveTo(c, c - h); ctx.lineTo(c + w, c); ctx.lineTo(c, c + h); ctx.lineTo(c - w, c)
        ctx.closePath()
        ctx.fill()
    }
    const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.35)
    core.addColorStop(0, 'rgba(255,255,255,0.9)')
    core.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = core
    ctx.fillRect(0, 0, size, size)
    starTex = new THREE.CanvasTexture(canvas)
    starTex.colorSpace = THREE.SRGBColorSpace
    return starTex
}

// anillo suave (onda de sonido, ondas en el agua)
let ringTex: THREE.CanvasTexture | null = null
export function getRingTexture(): THREE.CanvasTexture {
    if (ringTex) return ringTex
    const size = 128, c = size / 2
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(c, c, 0, c, c, c)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(0.62, 'rgba(255,255,255,0)')
    g.addColorStop(0.8, 'rgba(255,255,255,0.9)')
    g.addColorStop(0.88, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    ringTex = new THREE.CanvasTexture(canvas)
    ringTex.colorSpace = THREE.SRGBColorSpace
    return ringTex
}

export function starMat(color: Col, opacity = 1): THREE.SpriteMaterial {
    return new THREE.SpriteMaterial({
        map: getStarTexture(), color, transparent: true, opacity,
        depthWrite: false, blending: THREE.AdditiveBlending,
    })
}

// ---------- animación ----------
// fase estable por instancia según su posición en el mundo (0..1)
const _wp = new THREE.Vector3()
export function worldPhase(o: THREE.Object3D): number {
    o.getWorldPosition(_wp)
    const s = Math.sin(_wp.x * 12.9898 + _wp.z * 78.233) * 43758.5453
    return s - Math.floor(s)
}

// pulso corto cada `period` segundos (0..1..0 durante `dur`)
export function flash(t: number, period: number, dur: number): number {
    const u = (((t % period) + period) % period) / dur
    return u < 1 ? Math.sin(u * Math.PI) : 0
}
