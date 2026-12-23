// Construye todos los detalles de la isla para un tema: pocas mallas fusionadas
// (pagoda+colina con sombra, detalles bajos, brillos), agua, partículas e instancias.
import * as THREE from 'three'
import type { BgVariant, SceneTheme } from './theme'
import type { SlotId, SlotState } from '@/lib/island/progress'
import { makeRandom } from './textures'
import { HILL_SPOT, ISLAND_RADIUS, LANTERN_STRING, PAGODA_SPOT, POND_SPOT, TREE_SPOTS } from './layout'
import {
    BRIDGE_T, HOKORA_SPOT, MeshBuilder, POND_INNER_R, POND_WATER_Y, STREAM_CURVE, STREAM_EXIT_ANGLE, STREAM_HALF_W,
    STREAM_LIP, STREAM_OUT, STREAM_SAMPLES, TSUKUBAI_SPOT, TriSoup, freeGround, getPropsPalette, makeGlowMaterial,
    makeMatrix, makeRockProbe, makeSwayMaterial, mix, prismGeo, rockGeo, tint, type PropsPalette, type V3,
} from './props-kit'
import {
    FallBuilder, HaloBuilder, SplashBuilder, SurfaceBuilder, ballistic, makeFallMaterial, makeHaloMaterial,
    makeKoiGeometry, makeKoiMaterial, makeSplashMaterial, makeSurfaceMaterial,
} from './props-water'

const UP = new THREE.Vector3(0, 1, 0)

// ---------- utilidades de forma ----------

// cilindro entre dos puntos (ramas, caños, postes inclinados)
function limb(B: MeshBuilder, from: V3, to: V3, r0: number, r1: number, color: THREE.ColorRepresentation, sides = 6) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const dir = b.clone().sub(a)
    const len = dir.length()
    dir.normalize()
    const m = new THREE.Matrix4().compose(
        a.clone().add(b).multiplyScalar(0.5),
        new THREE.Quaternion().setFromUnitVectors(UP, dir),
        new THREE.Vector3(1, 1, 1),
    )
    B.add(new THREE.CylinderGeometry(r1, r0, len, sides, 1), color, { matrix: m })
}

// muro en arco (anillo con hueco): caras de afuera, adentro, arriba y tapas
function arcWall(cx: number, cz: number, rIn: number, rOut: number, y0: number, y1: number, a0: number, a1: number, segs: number, caps: boolean) {
    const s = new TriSoup()
    const p = (r: number, a: number, y: number): V3 => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r]
    for (let i = 0; i < segs; i++) {
        const t0 = a0 + ((a1 - a0) * i) / segs, t1 = a0 + ((a1 - a0) * (i + 1)) / segs
        const tm = (t0 + t1) / 2
        const out: V3 = [Math.sin(tm), 0, Math.cos(tm)]
        s.quad(p(rOut, t0, y0), p(rOut, t1, y0), p(rOut, t1, y1), p(rOut, t0, y1), out)
        s.quad(p(rIn, t0, y0), p(rIn, t1, y0), p(rIn, t1, y1), p(rIn, t0, y1), [-out[0], 0, -out[2]])
        s.quad(p(rIn, t0, y1), p(rIn, t1, y1), p(rOut, t1, y1), p(rOut, t0, y1), [0, 1, 0])
    }
    if (caps) {
        for (const [a, sign] of [[a0, -1], [a1, 1]] as const) {
            const tan: V3 = [Math.cos(a) * sign, 0, -Math.sin(a) * sign]
            s.quad(p(rIn, a, y0), p(rOut, a, y0), p(rOut, a, y1), p(rIn, a, y1), tan)
        }
    }
    return s.geometry()
}

// cinta plana a lo largo de una curva (lecho del arroyo, bordes)
function curveStrip(pts: THREE.Vector3[], off0: (t: number) => number, off1: (t: number) => number, y: (t: number) => number, walls: boolean, y0 = 0) {
    const s = new TriSoup()
    const side = (i: number) => {
        const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)]
        const tx = b.x - a.x, tz = b.z - a.z
        const l = Math.hypot(tx, tz) || 1
        return [-tz / l, tx / l] as const
    }
    for (let i = 0; i < pts.length - 1; i++) {
        const t0 = i / (pts.length - 1), t1 = (i + 1) / (pts.length - 1)
        const [n0x, n0z] = side(i), [n1x, n1z] = side(i + 1)
        const P = (pt: THREE.Vector3, nx: number, nz: number, o: number, yy: number): V3 => [pt.x + nx * o, yy, pt.z + nz * o]
        const a0 = P(pts[i], n0x, n0z, off0(t0), y(t0)), b0 = P(pts[i], n0x, n0z, off1(t0), y(t0))
        const a1 = P(pts[i + 1], n1x, n1z, off0(t1), y(t1)), b1 = P(pts[i + 1], n1x, n1z, off1(t1), y(t1))
        s.quad(a0, b0, b1, a1, [0, 1, 0])
        if (walls) {
            const dir = Math.sign(off1(t0) - off0(t0))
            const a0d: V3 = [a0[0], y0, a0[2]], a1d: V3 = [a1[0], y0, a1[2]]
            const b0d: V3 = [b0[0], y0, b0[2]], b1d: V3 = [b1[0], y0, b1[2]]
            s.quad(a0d, a1d, a1, a0, [-n0x * dir, 0, -n0z * dir])
            s.quad(b0d, b1d, b1, b0, [n0x * dir, 0, n0z * dir])
        }
    }
    return s.geometry()
}

// techo de pagoda: cuatro faldones cóncavos con las puntas levantadas, con grosor
function roofGeometry(E: number, I: number, rise: number, thick: number, lift: number, pal: PropsPalette): THREE.BufferGeometry {
    const nu = 8, nv = 4
    const P: number[] = [], C: number[] = []
    const pt = (f: number, u: number, v: number, dy: number): V3 => {
        const h = E + (I - E) * v
        const y = rise * Math.pow(v, 1.5) + lift * Math.pow(1 - v, 2) * Math.pow(Math.abs(u), 3) + dy
        const lx = u * h, lz = h
        const a = (f * Math.PI) / 2
        const c = Math.cos(a), s = Math.sin(a)
        return [lx * c + lz * s, y, -lx * s + lz * c]
    }
    const push = (a: V3, b: V3, c: V3, col: THREE.Color) => {
        P.push(...a, ...b, ...c)
        for (let k = 0; k < 3; k++) C.push(col.r, col.g, col.b)
    }
    const tileB = tint(pal.roof, -0.03)
    for (let f = 0; f < 4; f++) {
        for (let iu = 0; iu < nu; iu++) {
            const u0 = -1 + (2 * iu) / nu, u1 = -1 + (2 * (iu + 1)) / nu
            const hip = iu === 0 || iu === nu - 1
            const top = hip ? pal.roofRidge : iu % 2 ? tileB : pal.roof
            for (let iv = 0; iv < nv; iv++) {
                const v0 = iv / nv, v1 = (iv + 1) / nv
                push(pt(f, u0, v0, 0), pt(f, u1, v0, 0), pt(f, u1, v1, 0), top)
                push(pt(f, u0, v0, 0), pt(f, u1, v1, 0), pt(f, u0, v1, 0), top)
                push(pt(f, u0, v0, -thick), pt(f, u1, v1, -thick), pt(f, u1, v0, -thick), pal.woodDark)
                push(pt(f, u0, v0, -thick), pt(f, u0, v1, -thick), pt(f, u1, v1, -thick), pal.woodDark)
            }
            // canto del alero
            push(pt(f, u0, 0, -thick), pt(f, u1, 0, -thick), pt(f, u1, 0, 0), pal.roofEdge)
            push(pt(f, u0, 0, -thick), pt(f, u1, 0, 0), pt(f, u0, 0, 0), pal.roofEdge)
        }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
    return g
}

// ---------- piezas ----------

function buildPagoda(S: MeshBuilder, Gl: MeshBuilder, H: HaloBuilder, pal: PropsPalette) {
    const px = PAGODA_SPOT.x, pz = PAGODA_SPOT.z
    const at = (x: number, y: number, z: number): V3 => [px + x, y, pz + z]
    const stoneTop = tint(pal.stone, 0.05)
    // basamento de piedra con escalón
    S.box(1.84, 0.27, 1.84, pal.stone, { pos: at(0, 0.085, 0), jitter: 0.06 })
    S.box(1.62, 0.12, 1.62, stoneTop, { pos: at(0, 0.28, 0), jitter: 0.04 })
    S.box(0.62, 0.16, 0.24, pal.stone, { pos: at(0, 0.03, 1.03) })

    const tiers = [
        { w: 0.66, y0: 0.34, h: 0.9, E: 1.2, I: 0.58, rise: 0.36, lift: 0.16 },
        { w: 0.53, y0: 1.6, h: 0.58, E: 1.02, I: 0.45, rise: 0.32, lift: 0.14 },
        { w: 0.43, y0: 2.5, h: 0.48, E: 0.88, I: 0.13, rise: 0.56, lift: 0.13 },
    ]
    const glowHalo = mix(pal.paper, '#ff9a3a', 0.45)
    tiers.forEach((t, ti) => {
        const yc = t.y0 + t.h / 2
        S.box(2 * t.w, t.h, 2 * t.w, pal.plaster, { pos: at(0, yc, 0), jitter: 0.03 })
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            S.box(0.1, t.h, 0.1, pal.beam, { pos: at(sx * t.w, yc, sz * t.w), jitter: 0.02 })
        }
        S.box(2 * t.w + 0.08, 0.08, 2 * t.w + 0.08, pal.beam, { pos: at(0, t.y0 + t.h - 0.05, 0) })
        S.box(2 * t.w + 0.06, 0.06, 2 * t.w + 0.06, pal.beam, { pos: at(0, t.y0 + 0.03, 0) })
        // ménsulas bajo el alero
        S.box(2 * t.w + 0.24, 0.14, 2 * t.w + 0.24, pal.woodDark, { pos: at(0, t.y0 + t.h + 0.03, 0) })

        // paneles shoji con su cuadrícula
        const pw = 2 * t.w * 0.58, ph = t.h * 0.6, py = t.y0 + t.h * 0.48
        for (let f = 0; f < 4; f++) {
            const a = (f * Math.PI) / 2
            const ca = Math.cos(a), sa = Math.sin(a)
            const off = t.w + 0.012
            Gl.box(pw, ph, 0.02, pal.paper, { pos: at(sa * off, py, ca * off), rot: [0, a, 0], jitter: 0.03 })
            const o2 = t.w + 0.03
            const bars: [number, number, number, number][] = [
                [0, ph / 2, pw + 0.05, 0.035], [0, -ph / 2, pw + 0.05, 0.035], [-pw / 2, 0, 0.035, ph], [pw / 2, 0, 0.035, ph],
                [-pw / 6, 0, 0.018, ph], [pw / 6, 0, 0.018, ph], [0, ph / 6, pw, 0.018], [0, -ph / 6, pw, 0.018],
            ]
            for (const [bx, by, bw, bh] of bars) {
                S.box(bw, bh, 0.016, pal.woodDark, { pos: at(ca * bx + sa * o2, py + by, -sa * bx + ca * o2), rot: [0, a, 0], jitter: 0 })
            }
            if (f !== 2) {
                H.add(px + sa * (t.w + 0.14), py, pz + ca * (t.w + 0.14), glowHalo, pal.haloBoost * 0.5, 0.75 + t.w * 0.6)
            }
        }
        // techo
        S.add(roofGeometry(t.E, t.I, t.rise, 0.09, t.lift, pal), null, { pos: at(0, t.y0 + t.h, 0), jitter: 0.03 })
        // campanitas en las puntas del alero
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const cx = sx * t.E * 0.97, cz = sz * t.E * 0.97
            const cy = t.y0 + t.h + t.lift - 0.06
            S.box(0.008, 0.07, 0.008, pal.woodDark, { pos: at(cx, cy - 0.02, cz), jitter: 0 })
            S.add(new THREE.CylinderGeometry(0.018, 0.034, 0.055, 6), pal.gold, { pos: at(cx, cy - 0.075, cz) })
        }
        if (ti === 0) {
            // baranda del primer piso sobre el basamento
            const r = t.w + 0.2
            for (let f = 0; f < 4; f++) {
                const a = (f * Math.PI) / 2
                const ca = Math.cos(a), sa = Math.sin(a)
                if (f === 0) {
                    for (const sx of [-1, 1]) {
                        S.box(0.42, 0.04, 0.035, pal.beam, { pos: at(ca * sx * 0.48 + sa * r, 0.52, -sa * sx * 0.48 + ca * r), rot: [0, a, 0] })
                    }
                } else {
                    S.box(2 * r, 0.04, 0.035, pal.beam, { pos: at(sa * r, 0.52, ca * r), rot: [0, a, 0] })
                }
                for (const k of [-1, -0.33, 0.33, 1]) {
                    if (f === 0 && Math.abs(k) < 0.5) continue
                    S.box(0.035, 0.18, 0.035, pal.beam, { pos: at(ca * k * r + sa * r, 0.43, -sa * k * r + ca * r) })
                }
            }
        }
    })

    // sorin: remate con anillos y joya
    const top = 2.5 + 0.48 + 0.56
    const bronze = tint(pal.gold, -0.18, -0.15)
    S.box(0.3, 0.14, 0.3, bronze, { pos: at(0, top + 0.03, 0) })
    S.add(new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), bronze, { pos: at(0, top + 0.1, 0) })
    S.add(new THREE.CylinderGeometry(0.024, 0.032, 1.02, 6), pal.gold, { pos: at(0, top + 0.6, 0) })
    for (let i = 0; i < 7; i++) {
        const r = 0.115 - i * 0.009
        S.add(new THREE.CylinderGeometry(r, r, 0.026, 10), pal.gold, { pos: at(0, top + 0.27 + i * 0.085, 0), jitter: 0.02 })
    }
    S.add(new THREE.OctahedronGeometry(0.07, 0), pal.gold, { pos: at(0, top + 0.98, 0), scale: [1, 1.5, 0.35] })
    S.add(new THREE.IcosahedronGeometry(0.06, 1), tint(pal.gold, 0.08), { pos: at(0, top + 1.15, 0) })
}

interface HillOut { lip: THREE.Vector3; land: THREE.Vector3; fallPts: THREE.Vector3[] }

function buildHill(S: MeshBuilder, W: SurfaceBuilder, pal: PropsPalette, theme: SceneTheme, rand: () => number): HillOut {
    const hx = HILL_SPOT.x, hz = HILL_SPOT.z
    const rockDark = tint(pal.rock, -0.07)
    const mossy = (cy: number, nx: number, ny: number) => (ny > 0.62 ? pal.moss : ny < -0.3 ? rockDark : null)
    // [lx, y, lz, sx, sy, sz, detalle, giro]
    const rocks: [number, number, number, number, number, number, number, number][] = [
        [-0.2, 1.0, -0.3, 0.85, 1.15, 0.72, 1, 0.3],     // torre principal
        [-0.75, 0.5, -0.5, 0.62, 0.75, 0.6, 0, 1.1],      // bloque atrás a la izquierda
        [0.55, 0.38, -0.55, 0.55, 0.52, 0.5, 0, 2.0],     // atrás a la derecha
        [0.74, 0.85, 0.26, 0.42, 0.85, 0.42, 1, 0.7],     // hombro derecho de la muesca
        [-0.3, 1.02, 0.4, 0.42, 0.95, 0.4, 1, 1.9],       // hombro izquierdo
        [0.24, 0.74, 0.5, 0.36, 0.78, 0.33, 0, 0.4],      // soporte bajo el labio
        [-0.05, 0.16, 0.96, 0.3, 0.26, 0.22, 0, 2.6],     // piedras bajas junto al estanque
        [0.62, 0.13, 0.9, 0.26, 0.22, 0.2, 0, 1.3],
        [-0.62, 0.2, 0.76, 0.3, 0.3, 0.26, 0, 0.2],
        [-0.98, 0.18, 0.2, 0.3, 0.26, 0.28, 0, 0.9],
    ]
    for (const [lx, y, lz, sx, sy, sz, det, ry] of rocks) {
        S.add(rockGeo(rand, det, det ? 0.11 : 0.16), pal.rock, {
            pos: [hx + lx, y, hz + lz], rot: [0, ry, 0], scale: [sx, sy, sz], face: mossy, jitter: 0.06,
        })
    }
    // laja del labio (piedra mojada)
    S.add(prismGeo(rand, 0.25, 0.29, 0.12, 6, 0.03, 0.008), tint(pal.rock, -0.1), { pos: [hx + 0.27, 1.53, hz + 0.72], rot: [0, 0.3, 0] })
    // pocita arriba, de donde sale el agua
    W.disc(hx + 0.25, 1.615, hz + 0.56, 0.21, 14, 2)

    // árbol bonsái en la cima
    const bx = hx - 0.2, bz = hz - 0.3, by = 1.98
    const at = (x: number, y: number, z: number): V3 => [bx + x, by + y, bz + z]
    limb(S, at(0, -0.05, 0), at(0.12, 0.36, 0.05), 0.075, 0.055, pal.trunk)
    limb(S, at(0.12, 0.36, 0.05), at(-0.04, 0.64, 0.02), 0.055, 0.035, pal.trunk)
    limb(S, at(0.1, 0.32, 0.04), at(0.36, 0.5, 0.12), 0.032, 0.02, pal.trunk)
    limb(S, at(0.04, 0.46, 0.03), at(-0.3, 0.44, -0.05), 0.03, 0.018, pal.trunk)
    if (theme.flora === 'dead') {
        limb(S, at(-0.04, 0.64, 0.02), at(0.1, 0.86, -0.05), 0.03, 0.012, pal.trunk, 5)
        limb(S, at(0.36, 0.5, 0.12), at(0.5, 0.66, 0.2), 0.02, 0.01, pal.trunk, 5)
        limb(S, at(-0.3, 0.44, -0.05), at(-0.44, 0.6, 0.02), 0.018, 0.008, pal.trunk, 5)
    } else {
        const leaf = theme.flora === 'cherry' ? pal.blossom : pal.foliage
        const leafTop = theme.flora === 'cherry' ? tint(pal.blossom, 0.06) : pal.foliage2
        const top = (cy: number, nx: number, ny: number) => (ny > 0.35 ? leafTop : null)
        const pads: [number, number, number, number][] = [
            [0.38, 0.55, 0.12, 0.27], [-0.33, 0.48, -0.05, 0.23], [-0.04, 0.72, 0.02, 0.31], [0.14, 0.44, 0.26, 0.17],
        ]
        for (const [x, y, z, r] of pads) {
            S.add(rockGeo(rand, 1, 0.1), leaf, { pos: at(x, y, z), scale: [r, r * (theme.flora === 'cherry' ? 0.75 : 0.45), r], face: top, jitter: 0.08 })
        }
    }

    // trayectoria de la cascada: de la pocita al labio y caída al estanque
    const lip = new THREE.Vector3(hx + 0.27, 1.6, hz + 0.97)
    const target = new THREE.Vector2(-2.97, -2.02)
    const drop = lip.y - 0.1
    const tEnd = Math.sqrt((2 * drop) / 9.8)
    const dir = new THREE.Vector3(target.x - lip.x, 0, target.y - lip.z)
    const speed = dir.length() / tEnd
    dir.normalize()
    const fallPts = ballistic(lip, dir, speed, drop, 16, [[hx + 0.25, 1.618, hz + 0.56], [hx + 0.26, 1.612, hz + 0.8]])
    const tLand = Math.sqrt((2 * (lip.y - POND_WATER_Y)) / 9.8)
    const land = new THREE.Vector3(lip.x + dir.x * speed * tLand, POND_WATER_Y, lip.z + dir.z * speed * tLand)
    return { lip, land, fallPts }
}

function buildPond(G: MeshBuilder, W: SurfaceBuilder, pal: PropsPalette, theme: SceneTheme, rand: () => number) {
    const { x: cx, z: cz } = POND_SPOT
    const dead = theme.flora === 'dead'
    // fondo oscuro y piedritas
    G.add(new THREE.CylinderGeometry(0.93, 0.93, 0.03, 20), pal.bed, { pos: [cx, 0.005, cz], jitter: 0.05 })
    for (let i = 0; i < 8; i++) {
        const a = rand() * Math.PI * 2, r = 0.15 + rand() * 0.6
        G.add(rockGeo(rand, 0, 0.2), mix(pal.bed, pal.stone, 0.35), {
            pos: [cx + Math.sin(a) * r, 0.025, cz + Math.cos(a) * r], scale: [0.05 + rand() * 0.04, 0.025, 0.04 + rand() * 0.03],
        })
    }
    // muro bajo con hueco donde nace el arroyo
    const gap = 0.3
    G.add(arcWall(cx, cz, POND_INNER_R, 0.99, -0.01, 0.17, STREAM_EXIT_ANGLE + gap, STREAM_EXIT_ANGLE + Math.PI * 2 - gap, 30, true), pal.stoneDark, { jitter: 0.06 })
    // piedras sobre el borde
    const stoneTop = tint(pal.stone, 0.05)
    const topLight = (cy: number, nx: number, ny: number) => (ny > 0.7 ? stoneTop : null)
    const n = 17
    for (let k = 0; k < n; k++) {
        const a = STREAM_EXIT_ANGLE + gap + 0.12 + ((Math.PI * 2 - gap * 2 - 0.24) * k) / (n - 1)
        const r = 0.11 + rand() * 0.06
        const rr = 0.92 + (rand() - 0.5) * 0.04
        G.add(prismGeo(rand, r * 0.85, r, 0.1 + rand() * 0.04, 6, 0.03, 0.012), pal.stone, {
            pos: [cx + Math.sin(a) * rr, 0.19, cz + Math.cos(a) * rr], rot: [0, rand() * 3, 0], face: topLight, jitter: 0.07,
        })
    }
    // nenúfares (con muesca) y flores de loto
    const pads: [number, number, number, number][] = [
        [0.36, 0.3, 0.17, 0.4], [-0.44, 0.12, 0.14, 2.2], [-0.12, 0.52, 0.13, 4.1], [0.52, -0.18, 0.12, 1.3], [-0.34, -0.36, 0.11, 5.2],
    ]
    pads.forEach(([x, z, r, rot], i) => {
        const g = new THREE.CircleGeometry(r, 10, 0.25, Math.PI * 2 - 0.5)
        g.rotateX(-Math.PI / 2)
        G.add(g, pal.lily, { pos: [cx + x, POND_WATER_Y + 0.006 + i * 0.001, cz + z], rot: [0, rot, 0], jitter: 0.08 })
        if (!dead && (i === 0 || i === 2)) {
            const fy = POND_WATER_Y + 0.01
            const fx = cx + x + 0.02, fz = cz + z - 0.02
            for (let k = 0; k < 7; k++) {
                const a = (k / 7) * Math.PI * 2
                G.add(new THREE.IcosahedronGeometry(1, 0), pal.lotus, {
                    pos: [fx + Math.sin(a) * 0.035, fy + 0.03, fz + Math.cos(a) * 0.035], rot: [0.75, a, 0], scale: [0.022, 0.05, 0.012], jitter: 0.05,
                })
            }
            for (let k = 0; k < 5; k++) {
                const a = (k / 5) * Math.PI * 2 + 0.3
                G.add(new THREE.IcosahedronGeometry(1, 0), tint(pal.lotus, 0.08), {
                    pos: [fx + Math.sin(a) * 0.015, fy + 0.045, fz + Math.cos(a) * 0.015], rot: [0.35, a, 0], scale: [0.018, 0.045, 0.01],
                })
            }
            G.add(new THREE.CylinderGeometry(0.016, 0.014, 0.025, 6), '#ffd84a', { pos: [fx, fy + 0.05, fz] })
        }
    })
    W.disc(cx, POND_WATER_Y, cz, 0.9, 30, 4)
}

function buildStream(G: MeshBuilder, W: SurfaceBuilder, pal: PropsPalette, rand: () => number) {
    const pts = STREAM_SAMPLES
    const hw = (t: number) => STREAM_HALF_W - 0.035 + t * 0.06
    const wy = (t: number) => POND_WATER_Y - 0.008 - t * 0.058
    const len = W.ribbon(pts, hw, wy)
    // lecho
    G.add(curveStrip(pts, t => -hw(t) - 0.05, t => hw(t) + 0.05, () => 0.012, false), pal.bed, { jitter: 0.05 })
    // bordes de tierra/piedra (tapan el canto del agua)
    const bank = tint(pal.stoneDark, -0.04)
    G.add(curveStrip(pts, t => -hw(t) - 0.01, t => -hw(t) - 0.09, t => wy(t) + 0.025, true, -0.01), bank, { jitter: 0.06 })
    G.add(curveStrip(pts, t => hw(t) + 0.01, t => hw(t) + 0.09, t => wy(t) + 0.025, true, -0.01), bank, { jitter: 0.06 })
    // piedritas en las orillas
    const stoneTop = tint(pal.stone, 0.04)
    const topLight = (cy: number, nx: number, ny: number) => (ny > 0.7 ? stoneTop : null)
    for (let side = -1; side <= 1; side += 2) {
        for (let t = 0.04; t < 0.97; t += 0.05 + rand() * 0.035) {
            if (Math.abs(t - BRIDGE_T) < 0.06) continue
            const p = STREAM_CURVE.getPointAt(t)
            const tan = STREAM_CURVE.getTangentAt(t)
            const o = hw(t) + 0.06 + rand() * 0.03
            const r = 0.06 + rand() * 0.05
            G.add(rockGeo(rand, 0, 0.18), mix(pal.stone, pal.stoneDark, rand() * 0.6), {
                pos: [p.x - tan.z * o * side, wy(t) + 0.01, p.z + tan.x * o * side], rot: [0, rand() * 3, 0], scale: [r, r * 0.7, r * 0.9], face: topLight,
            })
        }
    }
    // rocas grandes a los lados del labio
    const wDir = new THREE.Vector3(STREAM_OUT.z, 0, -STREAM_OUT.x)
    for (const s of [-1, 1]) {
        G.add(rockGeo(rand, 1, 0.12), pal.rock, {
            pos: [STREAM_LIP.x + wDir.x * s * 0.36 - STREAM_OUT.x * 0.12, 0.08, STREAM_LIP.z + wDir.z * s * 0.36 - STREAM_OUT.z * 0.12],
            scale: [0.2, 0.2, 0.17], rot: [0, s, 0], face: (cy, nx, ny) => (ny > 0.6 ? pal.moss : null),
        })
    }
    return len
}

function buildBridge(G: MeshBuilder, pal: PropsPalette) {
    const c = STREAM_CURVE.getPointAt(BRIDGE_T)
    const t = STREAM_CURVE.getTangentAt(BRIDGE_T)
    const n = new THREE.Vector3(-t.z, 0, t.x) // a lo ancho del arroyo
    const yaw = Math.atan2(-n.z, n.x)          // eje x local -> n
    const span = 0.62, rise = 0.16, halfW = 0.17
    const arch = (s: number) => 0.07 + rise * (1 - (s / span) ** 2)
    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, yaw)
    const place = (s: number, y: number, side: number) =>
        new THREE.Vector3(c.x + n.x * s + t.x * side, y, c.z + n.z * s + t.z * side)
    const planks = 9
    for (let i = 0; i < planks; i++) {
        const s = -span + ((i + 0.5) * 2 * span) / planks
        const slope = Math.atan((-2 * rise * s) / (span * span))
        const q = qYaw.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), slope))
        const m = new THREE.Matrix4().compose(place(s, arch(s), 0), q, new THREE.Vector3(1, 1, 1))
        G.box((2 * span) / planks - 0.012, 0.035, halfW * 2, i % 2 ? pal.wood : tint(pal.wood, -0.04), { matrix: m, jitter: 0.04 })
    }
    for (const side of [-1, 1]) {
        const rail: V3[] = []
        for (let k = 0; k <= 4; k++) {
            const s = -span + (k * 2 * span) / 4
            const p = place(s, arch(s), side * (halfW - 0.015))
            limb(G, [p.x, p.y - 0.06, p.z], [p.x, p.y + 0.17, p.z], 0.016, 0.014, pal.beam, 5)
            rail.push([p.x, p.y + 0.17, p.z])
        }
        for (let k = 0; k < rail.length - 1; k++) limb(G, rail[k], rail[k + 1], 0.013, 0.013, pal.beam, 4)
    }
}

function buildPath(G: MeshBuilder, pal: PropsPalette, rand: () => number) {
    const light = tint(pal.stone, 0.06)
    const top = (cy: number, nx: number, ny: number) => (ny > 0.7 ? light : null)
    const zs = [2.44, 2.92, 3.39, 3.86, 4.33, 4.8, 5.25]
    zs.forEach((z, i) => {
        const x = 0.17 * Math.sin(z * 1.9 + 0.6) + (rand() - 0.5) * 0.05
        const r = 0.23 + rand() * 0.07
        G.add(prismGeo(rand, r * 0.93, r, 0.08, 7, r * 0.16, 0.01), i % 2 ? pal.stone : tint(pal.stone, -0.03), {
            pos: [x, 0.022, z], rot: [0, rand() * 3, 0], scale: [1, 1, 0.82 + rand() * 0.22], face: top, jitter: 0.05,
        })
    })
    for (let i = 0; i < 9; i++) {
        const z = 2.4 + rand() * 3.0
        const x = (rand() < 0.5 ? -1 : 1) * (0.42 + rand() * 0.12)
        const r = 0.035 + rand() * 0.04
        G.add(rockGeo(rand, 0, 0.2), mix(pal.stone, pal.stoneDark, rand()), { pos: [x, r * 0.3, z], scale: [r, r * 0.6, r], rot: [0, rand() * 3, 0] })
    }
}

interface StringOut { pivots: THREE.Vector3[]; yaw: number }

function buildLanternString(G: MeshBuilder, pal: PropsPalette, rand: () => number): StringOut {
    const { a, b } = LANTERN_STRING
    const topY = 1.98
    for (const p of [a, b]) {
        G.add(new THREE.CylinderGeometry(0.042, 0.058, 2.15, 6), pal.woodDark, { pos: [p.x, 1.025, p.z], jitter: 0.05 })
        G.box(0.15, 0.05, 0.15, tint(pal.woodDark, -0.05), { pos: [p.x, 2.12, p.z] })
        G.add(rockGeo(rand, 0, 0.15), pal.stone, { pos: [p.x, 0.04, p.z], scale: [0.17, 0.1, 0.16] })
    }
    const sag = 0.42
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 16; i++) {
        const s = i / 16
        pts.push(new THREE.Vector3(a.x + (b.x - a.x) * s, topY - sag * 4 * s * (1 - s), a.z + (b.z - a.z) * s))
    }
    G.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), '#3a2a20', { jitter: 0 })
    const pivots: THREE.Vector3[] = []
    for (let i = 0; i < 5; i++) {
        const s = (i + 1) / 6
        pivots.push(new THREE.Vector3(a.x + (b.x - a.x) * s, topY - sag * 4 * s * (1 - s) - 0.01, a.z + (b.z - a.z) * s))
    }
    const d = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize()
    return { pivots, yaw: Math.atan2(-d.y, d.x) }
}

interface TsukubaiOut { spout: THREE.Vector3; dir: THREE.Vector3; land: THREE.Vector3 }

function buildTsukubai(G: MeshBuilder, W: SurfaceBuilder, pal: PropsPalette, rand: () => number): TsukubaiOut {
    const { x: tx, z: tz } = TSUKUBAI_SPOT
    const top = tint(pal.stone, 0.05)
    const topLight = (cy: number, nx: number, ny: number) => (ny > 0.7 ? top : null)
    // cuenco de piedra
    G.add(prismGeo(rand, 0.25, 0.29, 0.24, 8, 0.025, 0.004), pal.stone, { pos: [tx, 0.11, tz], face: topLight })
    G.add(arcWall(tx, tz, 0.15, 0.255, 0.2, 0.29, 0, Math.PI * 2, 14, false), tint(pal.stone, 0.02), { jitter: 0.06 })
    G.add(new THREE.CylinderGeometry(0.16, 0.16, 0.01, 12), pal.bed, { pos: [tx, 0.236, tz] })
    W.disc(tx, 0.268, tz, 0.165, 14, 2)
    // caño de bambú (kakei) sobre su poste
    const postTop: V3 = [tx + 0.42, 0.5, tz - 0.3]
    const spout = new THREE.Vector3(tx + 0.07, 0.43, tz - 0.05)
    limb(G, [postTop[0] + 0.02, -0.02, postTop[2] - 0.02], [postTop[0] + 0.02, 0.5, postTop[2] - 0.02], 0.04, 0.034, pal.bamboo, 6)
    limb(G, [postTop[0] + 0.06, 0.47, postTop[2] - 0.05], [spout.x, spout.y, spout.z], 0.024, 0.022, pal.bamboo, 6)
    G.add(new THREE.CylinderGeometry(0.03, 0.03, 0.015, 6), tint(pal.bamboo, -0.12), { pos: [postTop[0] + 0.02, 0.36, postTop[2] - 0.02] })
    // cucharón apoyado
    limb(G, [tx - 0.24, 0.3, tz + 0.07], [tx + 0.16, 0.3, tz - 0.03], 0.008, 0.008, pal.bamboo, 4)
    G.add(new THREE.CylinderGeometry(0.035, 0.03, 0.05, 7), tint(pal.bamboo, -0.05), { pos: [tx - 0.26, 0.31, tz + 0.08] })
    // piedras delanteras
    const flats: [number, number, number][] = [[-0.36, 0.3, 0.14], [0.33, 0.3, 0.12], [0.04, 0.44, 0.15]]
    for (const [x, z, r] of flats) {
        G.add(prismGeo(rand, r * 0.9, r, 0.07, 7, r * 0.15, 0.01), pal.stone, { pos: [tx + x, 0.02, tz + z], rot: [0, rand() * 3, 0], face: topLight })
    }
    const dir = new THREE.Vector3(spout.x - postTop[0], 0, spout.z - postTop[2]).normalize()
    const drop = spout.y - 0.268
    const t = Math.sqrt((2 * drop) / 9.8)
    const land = new THREE.Vector3(spout.x + dir.x * 0.3 * t, 0.268, spout.z + dir.z * 0.3 * t)
    return { spout, dir, land }
}

function buildHokora(G: MeshBuilder, Gl: MeshBuilder, H: HaloBuilder, pal: PropsPalette, theme: SceneTheme) {
    const { x: kx, z: kz } = HOKORA_SPOT
    const rotY = 0.35
    const c = Math.cos(rotY), s = Math.sin(rotY)
    const at = (x: number, y: number, z: number): V3 => [kx + x * c + z * s, y, kz - x * s + z * c]
    const R: V3 = [0, rotY, 0]
    G.box(0.56, 0.16, 0.46, pal.stone, { pos: at(0, 0.06, 0), rot: R, jitter: 0.06 })
    G.box(0.34, 0.3, 0.28, pal.wood, { pos: at(0, 0.29, -0.04), rot: R })
    G.box(0.2, 0.2, 0.012, pal.woodDark, { pos: at(0, 0.27, 0.105), rot: R })
    for (const sgn of [-1, 1]) {
        G.box(0.5, 0.035, 0.27, pal.roof, { pos: at(0, 0.54, -0.04 + sgn * 0.1), rot: [sgn * 0.52, rotY, 0], jitter: 0.03 })
    }
    G.box(0.54, 0.045, 0.05, pal.roofRidge, { pos: at(0, 0.61, -0.04), rot: R })
    // cuerda sagrada con papeles shide
    G.box(0.38, 0.024, 0.024, '#d8c08a', { pos: at(0, 0.42, 0.115), rot: R })
    for (const x of [-0.09, 0.09]) G.box(0.03, 0.08, 0.006, '#fbf6ee', { pos: at(x, 0.37, 0.12), rot: [0, rotY, 0.2] })
    // ofrenda: tacita y velita
    G.add(new THREE.CylinderGeometry(0.03, 0.022, 0.035, 7), '#f2ece2', { pos: at(0.13, 0.158, 0.16) })
    G.add(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 6), '#f6f0e4', { pos: at(-0.13, 0.16, 0.16) })
    Gl.add(new THREE.OctahedronGeometry(0.016, 0), '#ffc46a', { pos: at(-0.13, 0.2, 0.16), scale: [1, 1.6, 1] })
    const cp = at(-0.13, 0.22, 0.17)
    H.add(cp[0], cp[1], cp[2], new THREE.Color('#ffb050'), pal.haloBoost * 0.9 + 0.15, 0.34)
    // mini torii delante
    const acc = theme.flora === 'dead' ? '#3a1a12' : theme.accent
    for (const x of [-0.14, 0.14]) G.add(new THREE.CylinderGeometry(0.016, 0.019, 0.32, 6), acc, { pos: at(x, 0.16, 0.42) })
    G.box(0.38, 0.03, 0.04, acc, { pos: at(0, 0.33, 0.42), rot: R })
    G.box(0.42, 0.018, 0.05, '#141016', { pos: at(0, 0.352, 0.42), rot: R })
    G.box(0.3, 0.02, 0.025, acc, { pos: at(0, 0.27, 0.42), rot: R })
}

// ---------- extras por tema ----------

function buildDeadExtras(G: MeshBuilder, Gl: MeshBuilder, H: HaloBuilder, rand: () => number) {
    const char = new THREE.Color('#231814'), charTop = new THREE.Color('#120c0a')
    const stumps: [number, number][] = [[1.6, -3.45], [-1.7, 4.3], [4.15, 3.3], [-4.2, 1.2], [3.85, -1.95], [-1.3, -3.6]]
    for (const [x, z] of stumps) {
        if (!freeGround(x, z, 0.15)) continue
        const r = 0.12 + rand() * 0.06
        G.add(prismGeo(rand, r * 0.85, r * 1.15, 0.2 + rand() * 0.14, 7, 0.03, 0.03), char, {
            pos: [x, 0.08, z], face: (cy, nx, ny) => (ny > 0.6 ? charTop : null), jitter: 0.1,
        })
        limb(G, [x + r, 0.02, z], [x + r + 0.2, 0.06, z + 0.08], 0.03, 0.015, char, 5)
    }
    // grietas con brasas en el suelo
    const ember = new THREE.Color('#e8380c'), emberHot = new THREE.Color('#ff6a1a')
    const cracks: [number, number][] = [[1.3, 3.3], [-1.5, 3.7], [3.5, 0.2], [-3.9, 2.0], [4.0, -1.4], [-1.1, 5.0], [1.9, 4.9], [3.3, 2.35], [-3.6, 0.6]]
    for (const [x0, z0] of cracks) {
        if (!freeGround(x0, z0, 0.2)) continue
        const s = new TriSoup()
        // una grieta quebrada que se afina, con una rama lateral
        const crack = (sx: number, sz: number, a0: number, segs: number, w: number) => {
            let x = sx, z = sz, a = a0
            for (let i = 0; i < segs; i++) {
                const l = 0.07 + rand() * 0.09
                a += (rand() - 0.5) * 1.6
                const nx = x + Math.sin(a) * l, nz = z + Math.cos(a) * l
                const w0 = w * (1 - i / segs) + 0.005, w1 = w * (1 - (i + 1) / segs) + 0.004
                const px = -Math.cos(a), pz = Math.sin(a)
                const col = i < segs / 3 ? emberHot : ember
                s.quad([x + px * w0, 0.014, z + pz * w0], [nx + px * w1, 0.014, nz + pz * w1], [nx - px * w1, 0.014, nz - pz * w1], [x - px * w0, 0.014, z - pz * w0], [0, 1, 0], col)
                x = nx; z = nz
                if (!freeGround(x, z, 0.05)) break
            }
        }
        const a0 = rand() * Math.PI * 2
        crack(x0, z0, a0, 7 + Math.floor(rand() * 4), 0.024)
        crack(x0, z0, a0 + Math.PI + (rand() - 0.5), 4 + Math.floor(rand() * 3), 0.018)
        Gl.add(s.geometry(), null, { jitter: 0.12 })
        H.add(x0, 0.08, z0, ember, 0.75, 0.55)
        // carbones encendidos al lado
        for (let k = 0; k < 3; k++) {
            const cx = x0 + (rand() - 0.5) * 0.35, cz = z0 + (rand() - 0.5) * 0.35
            if (!freeGround(cx, cz, 0)) continue
            const r = 0.035 + rand() * 0.035
            Gl.add(rockGeo(rand, 0, 0.2), k ? '#8a2a10' : '#c84a16', { pos: [cx, r * 0.4, cz], scale: [r, r * 0.7, r] })
        }
    }
}

function buildMushrooms(G: MeshBuilder, Gl: MeshBuilder, H: HaloBuilder, pal: PropsPalette, rand: () => number) {
    const cap = mix(pal.crystal, '#7affe0', 0.5)
    const stem = new THREE.Color('#d8e4e0')
    const spots = [...TREE_SPOTS, { x: HILL_SPOT.x, z: HILL_SPOT.z, r: HILL_SPOT.r }]
    spots.forEach((sp, i) => {
        const toC = Math.atan2(-sp.x, -sp.z) + (rand() - 0.5) * 1.2
        const cx = sp.x + Math.sin(toC) * (sp.r + 0.12), cz = sp.z + Math.cos(toC) * (sp.r + 0.12)
        if (!freeGround(cx, cz, 0)) return
        const n = 3 + (i % 2)
        for (let k = 0; k < n; k++) {
            const x = cx + (rand() - 0.5) * 0.22, z = cz + (rand() - 0.5) * 0.22
            const h = 0.05 + rand() * 0.06, r = 0.028 + rand() * 0.025
            G.add(new THREE.CylinderGeometry(0.008, 0.011, h, 5), stem, { pos: [x, h / 2, z] })
            Gl.add(new THREE.SphereGeometry(r, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), cap, { pos: [x, h - 0.005, z], scale: [1, 0.7, 1] })
        }
        H.add(cx, 0.1, cz, cap, 0.55, 0.42)
    })
}

// ---------- bajo la isla: cristales y raíces ----------

interface UnderOut { roots: THREE.Matrix4[]; rootColors: THREE.Color[] }

function buildUnderside(Gl: MeshBuilder, H: HaloBuilder, pal: PropsPalette, rand: () => number): UnderOut {
    const probe = makeRockProbe()
    const clusters: [number, number][] = [
        [0.15, -1.3], [0.75, -2.3], [-0.6, -1.9], [1.5, -1.2], [-1.4, -2.6], [2.4, -1.7],
        [-2.3, -1.1], [3.0, -2.4], [0.35, -3.3], [-0.3, -2.9], [1.1, -3.6], [-1.0, -3.9],
    ]
    const q = new THREE.Quaternion()
    const dir = new THREE.Vector3()
    for (const [ang, y] of clusters) {
        const hit = probe.inward(ang, y)
        if (!hit) continue
        const n = hit.normal
        const count = 2 + Math.floor(rand() * 3)
        for (let k = 0; k < count; k++) {
            dir.copy(n).add(new THREE.Vector3((rand() - 0.5) * 0.9, -0.35 + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.9)).normalize()
            const len = 0.18 + rand() * 0.24
            const w = 0.05 + rand() * 0.035
            q.setFromUnitVectors(UP, dir)
            const p = hit.point.clone().addScaledVector(dir, len * 0.4).addScaledVector(n, -0.05)
                .add(new THREE.Vector3((rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.12))
            const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(w, len, w))
            Gl.add(new THREE.OctahedronGeometry(1, 0), tint(pal.crystal, (rand() - 0.5) * 0.12), { matrix: m, jitter: 0.12 })
        }
        const hp = hit.point.clone().addScaledVector(n, 0.22)
        H.add(hp.x, hp.y, hp.z, pal.crystal, 0.18 + pal.haloBoost * 0.45, 0.95)
    }

    // raíces y lianas colgando del borde y de la pared de roca
    const roots: THREE.Matrix4[] = []
    const rootColors: THREE.Color[] = []
    const add = (x: number, y: number, z: number, outAngle: number, len: number, vine: boolean) => {
        const thick = vine ? 0.018 + rand() * 0.012 : 0.035 + rand() * 0.03
        const tilt = 0.06 + rand() * 0.18
        const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, outAngle - Math.PI / 2, tilt, 'YXZ'))
        roots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), qq, new THREE.Vector3(thick, len, thick)))
        rootColors.push(vine ? tint(pal.vine, (rand() - 0.5) * 0.1) : tint(pal.root, (rand() - 0.5) * 0.08))
    }
    const N = 34
    for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + (rand() - 0.5) * 0.12
        const r0 = ISLAND_RADIUS - 0.16
        const x = Math.sin(a) * r0, z = Math.cos(a) * r0
        let len = 0.5 + rand() * 1.7
        const d = probe.down(x, -0.33, z)
        if (d !== null && d < len) {
            if (d < 0.35) continue
            len = d + 0.04
        }
        add(x, -0.3, z, a, len, rand() < 0.4)
    }
    for (let i = 0; i < 14; i++) {
        const a = rand() * Math.PI * 2
        const y = -0.9 - rand() * 1.6
        const hit = probe.inward(a, y)
        if (!hit) continue
        const p = hit.point.clone().addScaledVector(hit.normal, -0.03)
        let len = 0.4 + rand() * 0.9
        const d = probe.down(p.x + hit.normal.x * 0.06, p.y - 0.05, p.z + hit.normal.z * 0.06)
        if (d !== null && d < len) {
            if (d < 0.3) continue
            len = d + 0.03
        }
        add(p.x, p.y, p.z, a, len, rand() < 0.5)
    }
    probe.dispose()
    return { roots, rootColors }
}

// ---------- geometrías instanciadas ----------

function tuftGeometry(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    for (let k = 0; k < 5; k++) {
        const h = 0.16 + rand() * 0.13
        const a = (k / 5) * Math.PI * 2 + rand() * 0.5
        const tilt = 0.2 + rand() * 0.32
        const g = new THREE.ConeGeometry(0.024, h, 3, 2)
        g.translate(0, h / 2, 0)
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), tilt)
        const m = new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * 0.025, 0, Math.cos(a) * 0.025), q, new THREE.Vector3(1, 1, 1))
        B.add(g, '#ffffff', { matrix: m, jitter: 0.04, face: (cy) => new THREE.Color().setScalar(0.55 + 0.45 * Math.min(cy / h, 1)) })
    }
    return B.build()!
}

function flowerGeometry(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    B.add(new THREE.CylinderGeometry(0.006, 0.008, 0.12, 3), '#4f8a3a', { pos: [0, 0.06, 0], jitter: 0 })
    B.add(new THREE.IcosahedronGeometry(1, 0), '#5a9a44', { pos: [0.03, 0.02, 0], scale: [0.035, 0.01, 0.016], rot: [0, 0.4, 0.3] })
    for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        B.add(new THREE.IcosahedronGeometry(1, 0), '#ffffff', {
            pos: [Math.sin(a) * 0.026, 0.125, Math.cos(a) * 0.026], rot: [0, a + Math.PI / 2, 0.25], scale: [0.03, 0.008, 0.017], jitter: 0.03,
        })
    }
    B.add(new THREE.IcosahedronGeometry(0.016, 0), '#ffd23a', { pos: [0, 0.13, 0], jitter: 0 })
    return B.build()!
}

function lanternGeometry(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    const prof = [[0.07, -0.41], [0.105, -0.385], [0.128, -0.33], [0.136, -0.26], [0.128, -0.19], [0.105, -0.135], [0.07, -0.11]]
        .map(([r, y]) => new THREE.Vector2(r, y))
    B.add(new THREE.LatheGeometry(prof, 12), '#ffffff', {
        jitter: 0,
        face: (cy) => {
            const rib = Math.floor((cy + 0.41) / 0.03) % 2 === 0 ? 0.86 : 1
            return new THREE.Color().setScalar(rib * (1.05 - Math.abs(cy + 0.26) * 1.6))
        },
    })
    const dark = '#1a1210'
    B.add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), dark, { pos: [0, -0.098, 0], jitter: 0 })
    B.add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), dark, { pos: [0, -0.422, 0], jitter: 0 })
    B.box(0.008, 0.095, 0.008, dark, { pos: [0, -0.045, 0], jitter: 0 })
    B.add(new THREE.ConeGeometry(0.018, 0.07, 5), '#3a1410', { pos: [0, -0.47, 0], rot: [Math.PI, 0, 0], jitter: 0 })
    return B.build()!
}

function rootGeometry(rand: () => number): THREE.BufferGeometry {
    const B = new MeshBuilder(rand)
    const g = new THREE.ConeGeometry(1, 1, 5, 3, true)
    g.rotateX(Math.PI)
    g.translate(0, -0.5, 0)
    B.add(g, '#ffffff', { jitter: 0.05, face: (cy) => new THREE.Color().setScalar(0.72 + 0.28 * (1 + Math.max(cy, -1))) })
    return B.build()!
}

function litterGeometry(): THREE.BufferGeometry {
    const g = new THREE.CircleGeometry(0.04, 5)
    g.rotateX(-Math.PI / 2)
    g.scale(1, 1, 0.55)
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    return g
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], cols: THREE.Color[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(mats.length, 1))
    mats.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, cols[i]) })
    mesh.count = mats.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    return mesh
}

// ---------- recursos completos ----------

// root: todo lo estático; glowMesh, lanterns y halos se animan desde IslandProps (vía refs)
export interface PropsResources {
    root: THREE.Group
    glowMesh: THREE.Mesh | null
    lanterns: THREE.InstancedMesh | null   // null si la guirnalda no está ganada
    halos: THREE.Points
    pivots: THREE.Vector3[]
    lanternYaw: number
    lanternHalos: boolean                  // los primeros halos son de los farolitos (se mueven con ellos)
    glowBase: number
    lanternBase: number
    slotGroups: Partial<Record<SlotId, THREE.Group>>  // piezas aisladas para animarlas al ganarlas
    dispose: () => void
}

// Un generador por pieza: ganar una pieza no mueve lo que ya estaba (pasto, flores, árboles).
const SLOT_SEEDS: Record<SlotId, number> = {
    path: 101, katana: 102, tea: 103, nobori: 104, bonsai: 105, lantern_l: 106, lantern_r: 107, flowers: 108,
    tree_1: 109, torii: 110, trees_2: 111, tsukubai: 112, water: 113, lantern_string: 114, hokora: 115, pagoda: 116, trees_3: 117,
}
const ALL_AWAKE = Object.fromEntries(Object.keys(SLOT_SEEDS).map(id => [id, 'awake'])) as Record<SlotId, SlotState>

// Colores apagados para piezas dormidas (mismo criterio que StaticBatch.desaturate)
function sleepColor(c: THREE.Color, d = 0.85): THREE.Color {
    const lum = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
    const dim = 1 - d * 0.22
    return new THREE.Color((c.r + (lum - c.r) * d) * dim, (c.g + (lum - c.g) * d) * dim, (c.b + (lum - c.b) * d) * dim)
}
function sleepGeometry(geo: THREE.BufferGeometry) {
    const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined
    if (!col) return
    const c = new THREE.Color()
    for (let i = 0; i < col.count; i++) {
        c.setRGB(col.getX(i), col.getY(i), col.getZ(i))
        const s = sleepColor(c)
        col.setXYZ(i, s.r, s.g, s.b)
    }
    col.needsUpdate = true
}

interface Kit {
    S: MeshBuilder; G: MeshBuilder; Gl: MeshBuilder; H: HaloBuilder; F: FallBuilder; P: SplashBuilder; W: SurfaceBuilder
    rand: () => number
    isolated: boolean  // se dibuja aparte para caer del cielo (agua y farolitos incluidos)
    live: boolean   // despierta y fusionada: aporta brillos, halos, cascadas y salpicaduras
}

export function createPropsResources(
    theme: SceneTheme,
    variant: BgVariant,
    states: Record<SlotId, SlotState> = ALL_AWAKE,
    isolate: SlotId[] = [],
): PropsResources {
    const pal = getPropsPalette(theme, variant)
    const S = new MeshBuilder(makeRandom(11))   // proyectan sombra: pagoda y colina
    const G = new MeshBuilder(makeRandom(12))   // detalles bajos: reciben sombra
    const Gl = new MeshBuilder(makeRandom(13))  // brillos: shoji, cristales, brasas
    const Sz = new MeshBuilder(makeRandom(14))  // piezas dormidas (se apagan los colores)
    const Gz = new MeshBuilder(makeRandom(15))
    const W = new SurfaceBuilder()
    const F = new FallBuilder()
    const H = new HaloBuilder(makeRandom(16))
    const P = new SplashBuilder(makeRandom(17))
    const dead = theme.flora === 'dead'

    // lo que no se ve (piezas dormidas o que van a caer) descarta brillos y agua animada acá
    const junk = { Gl: new MeshBuilder(makeRandom(1)), H: new HaloBuilder(makeRandom(1)), F: new FallBuilder(), P: new SplashBuilder(makeRandom(1)) }
    const iso = new Map<SlotId, { S: MeshBuilder; G: MeshBuilder; W: SurfaceBuilder }>()
    const on = (id: SlotId) => states[id] !== 'hidden'
    const kit = (id: SlotId): Kit => {
        const rand = makeRandom(SLOT_SEEDS[id])
        if (states[id] === 'awake' && isolate.includes(id)) {
            const k = { S: new MeshBuilder(makeRandom(SLOT_SEEDS[id] + 50)), G: new MeshBuilder(makeRandom(SLOT_SEEDS[id] + 60)), W: new SurfaceBuilder() }
            iso.set(id, k)
            return { ...junk, S: k.S, G: k.G, W: k.W, rand, live: false, isolated: true }
        }
        if (states[id] === 'asleep') return { ...junk, S: Sz, G: Gz, W, rand, live: false, isolated: false }
        return { S, G, Gl, H, F, P, W, rand, live: true, isolated: false }
    }

    // los halos de los farolitos van primero (se mueven cada cuadro)
    let str: StringOut | null = null
    let strLive = false
    if (on('lantern_string')) {
        const k = kit('lantern_string')
        str = buildLanternString(k.G, pal, k.rand)
        strLive = k.live
        if (k.live) {
            str.pivots.forEach((p, i) => {
                const c = i % 2 ? new THREE.Color('#ffc870') : new THREE.Color('#ff5a32')
                H.add(p.x, p.y - 0.26, p.z, c, pal.haloBoost * 0.95, 0.85)
            })
        }
    }

    // el estanque va antes que el arroyo en la superficie (evita doble mezcla donde se tocan)
    const water = on('water') ? kit('water') : null
    if (water) buildPond(water.G, water.W, pal, theme, water.rand)
    if (on('pagoda')) {
        const k = kit('pagoda')
        buildPagoda(k.S, k.Gl, k.H, pal)
    }
    const hill = water ? buildHill(water.S, water.W, pal, theme, water.rand) : null
    const streamLen = water ? buildStream(water.G, water.W, pal, water.rand) : 0
    if (water) buildBridge(water.G, pal)
    if (on('path')) {
        const k = kit('path')
        buildPath(k.G, pal, k.rand)
    }
    const tsuKit = on('tsukubai') ? kit('tsukubai') : null
    const tsu = tsuKit ? buildTsukubai(tsuKit.G, tsuKit.W, pal, tsuKit.rand) : null
    if (on('hokora')) {
        const k = kit('hokora')
        buildHokora(k.G, k.Gl, k.H, pal, theme)
    }
    if (dead) buildDeadExtras(G, Gl, H, makeRandom(501))
    if (pal.night) buildMushrooms(G, Gl, H, pal, makeRandom(502))
    const under = buildUnderside(Gl, H, pal, makeRandom(503))

    // ---- cascadas ----
    if (water && hill) {
        const wr = water.rand
        water.F.add({
            points: hill.fallPts, width: new THREE.Vector3(1, 0, 0),
            hw: t => 0.13 + 0.12 * t, ht: t => 0.02 + 0.06 * t, fade: () => 1, radial: 10,
        })
        const o = STREAM_OUT
        const lipR = new THREE.Vector3(STREAM_LIP.x, POND_WATER_Y - 0.066, STREAM_LIP.z)
        const rimPts = ballistic(lipR, o, 1.0, 4.75, 28, [[lipR.x - o.x * 0.14, lipR.y + 0.002, lipR.z - o.z * 0.14]])
        const wDir = new THREE.Vector3(o.z, 0, -o.x)
        const ss = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b)
        water.F.add({
            points: rimPts, width: wDir, radial: 12,
            hw: t => 0.22 + 0.58 * Math.pow(t, 1.2), ht: t => 0.035 + 0.36 * Math.pow(t, 1.1), fade: t => 1 - ss(0.5, 1, t),
        })
        water.F.add({
            points: rimPts.slice(3), width: wDir, radial: 12,
            hw: t => 0.34 + 0.95 * Math.pow(t, 1.1), ht: t => 0.09 + 0.6 * t, fade: t => 0.34 * ss(0.0, 0.2, t) * (1 - ss(0.4, 0.95, t)),
        })

        // ---- salpicaduras, niebla, rocío ----
        const WP = water.P
        for (let i = 0; i < 26; i++) WP.add(hill.land.x + (wr() - 0.5) * 0.16, POND_WATER_Y, hill.land.z + (wr() - 0.5) * 0.1, 0, 1)
        for (let i = 0; i < 8; i++) WP.add(hill.land.x + (wr() - 0.5) * 0.2, POND_WATER_Y + 0.05, hill.land.z, 1, 0.32)
        for (let i = 0; i < 6; i++) WP.add(lipR.x + wDir.x * (wr() - 0.5) * 0.3, lipR.y, lipR.z + wDir.z * (wr() - 0.5) * 0.3, 0, 0.45)
        for (let i = 0; i < 34; i++) {
            const p = rimPts[Math.floor(3 + wr() * (rimPts.length - 6))]
            WP.add(p.x + (wr() - 0.5) * 0.4, p.y, p.z + (wr() - 0.5) * 0.4, 2, 1)
        }
        const bottom = rimPts[rimPts.length - 1]
        for (let i = 0; i < 30; i++) {
            const k = rimPts[Math.floor(rimPts.length * (0.55 + wr() * 0.45)) - 1]
            WP.add(k.x + (wr() - 0.5) * 1.1, k.y - wr() * 0.5, k.z + (wr() - 0.5) * 1.1, 1, 1.6 + wr() * 0.9)
        }
        for (let i = 0; i < 9; i++) WP.add(bottom.x + (wr() - 0.5) * 0.9, bottom.y - 0.2 - wr() * 0.5, bottom.z + (wr() - 0.5) * 0.9, 1, 2.6 + wr() * 0.6)
    }
    if (tsuKit && tsu) {
        const trickle = ballistic(tsu.spout, tsu.dir, 0.3, tsu.spout.y - 0.26, 6)
        tsuKit.F.add({ points: trickle, width: new THREE.Vector3(tsu.dir.z, 0, -tsu.dir.x), hw: () => 0.016, ht: () => 0.011, fade: () => 1, radial: 6 })
        for (let i = 0; i < 6; i++) tsuKit.P.add(tsu.land.x, 0.27, tsu.land.z, 0, 0.22)
    }

    // ---- pasto (siempre), flores (pieza "flores") y hojarasca ----
    const rand = makeRandom(601)
    const tuftM: THREE.Matrix4[] = [], tuftC: THREE.Color[] = []
    const placeTuft = (x: number, z: number, s: number) => {
        tuftM.push(makeMatrix([x, 0, z], [0, rand() * 6.28, 0], s))
        tuftC.push(tint(pal.tuft, (rand() - 0.5) * 0.12, 0, (rand() - 0.5) * 0.03))
    }
    let guard = 0
    while (tuftM.length < 190 && guard++ < 4000) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (ISLAND_RADIUS - 0.35)
        const x = Math.sin(a) * d, z = Math.cos(a) * d
        if (!freeGround(x, z, 0.06)) continue
        const n = 1 + Math.floor(rand() * 4)
        for (let k = 0; k < n; k++) {
            const x2 = x + (rand() - 0.5) * 0.36, z2 = z + (rand() - 0.5) * 0.36
            if (freeGround(x2, z2, 0.02)) placeTuft(x2, z2, 0.75 + rand() * 0.65)
        }
    }
    const hugs = [
        { x: POND_SPOT.x, z: POND_SPOT.z, r: 1.04, n: 16 }, { x: HILL_SPOT.x, z: HILL_SPOT.z, r: 1.3, n: 14 },
        { x: PAGODA_SPOT.x, z: PAGODA_SPOT.z, r: 1.38, n: 14 }, { x: LANTERN_STRING.a.x, z: LANTERN_STRING.a.z, r: 0.26, n: 4 },
        { x: LANTERN_STRING.b.x, z: LANTERN_STRING.b.z, r: 0.26, n: 4 }, { x: TSUKUBAI_SPOT.x, z: TSUKUBAI_SPOT.z, r: 0.6, n: 6 },
        { x: HOKORA_SPOT.x, z: HOKORA_SPOT.z, r: 0.55, n: 6 },
    ]
    for (const h of hugs) {
        for (let k = 0; k < h.n; k++) {
            const a = rand() * Math.PI * 2, r = h.r + rand() * 0.12
            const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r
            if (freeGround(x, z, -0.05)) placeTuft(x, z, 0.8 + rand() * 0.5)
        }
    }
    for (let k = 0; k < 60; k++) {
        const a = rand() * Math.PI * 2, r = ISLAND_RADIUS - 0.4 - rand() * 0.35
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        if (freeGround(x, z, 0.02)) placeTuft(x, z, 0.8 + rand() * 0.6)
    }

    const flowerM: THREE.Matrix4[] = [], flowerC: THREE.Color[] = []
    if (pal.flowers.length && on('flowers')) {
        const fr = makeRandom(SLOT_SEEDS.flowers)
        const asleep = states.flowers === 'asleep'
        guard = 0
        while (flowerM.length < 95 && guard++ < 2000) {
            const a = fr() * Math.PI * 2, d = 1.2 + Math.sqrt(fr()) * (ISLAND_RADIUS - 1.6)
            const x = Math.sin(a) * d, z = Math.cos(a) * d
            if (!freeGround(x, z, 0.1)) continue
            const col = pal.flowers[Math.floor(fr() * pal.flowers.length)]
            const n = 3 + Math.floor(fr() * 5)
            for (let k = 0; k < n; k++) {
                const x2 = x + (fr() - 0.5) * 0.5, z2 = z + (fr() - 0.5) * 0.5
                if (!freeGround(x2, z2, 0.02)) continue
                // dormidas: más chicas y sin color (pimpollos cerrados)
                flowerM.push(makeMatrix([x2, 0, z2], [0, fr() * 6.28, 0], (1.05 + fr() * 0.6) * (asleep ? 0.6 : 1)))
                const c = tint(col, (fr() - 0.5) * 0.08)
                flowerC.push(asleep ? sleepColor(c) : c)
            }
        }
    }

    const litterM: THREE.Matrix4[] = [], litterC: THREE.Color[] = []
    if (pal.litter) {
        const lr = makeRandom(603)
        guard = 0
        while (litterM.length < 120 && guard++ < 2000) {
            const a = lr() * Math.PI * 2, d = Math.sqrt(lr()) * (ISLAND_RADIUS - 0.35)
            const x = Math.sin(a) * d, z = Math.cos(a) * d
            if (!freeGround(x, z, -0.05)) continue
            litterM.push(makeMatrix([x, 0.012 + lr() * 0.006, z], [(lr() - 0.5) * 0.3, lr() * 6.28, (lr() - 0.5) * 0.3], 0.7 + lr() * 0.6))
            litterC.push(tint(pal.litter, (lr() - 0.5) * 0.1))
        }
        if (water) {
            for (let i = 0; i < 12; i++) {
                const a = lr() * Math.PI * 2, r = Math.sqrt(lr()) * 0.72
                litterM.push(makeMatrix([POND_SPOT.x + Math.sin(a) * r, POND_WATER_Y + 0.004, POND_SPOT.z + Math.cos(a) * r], [0, lr() * 6.28, 0], 0.8 + lr() * 0.4))
                litterC.push(tint(pal.litter, (lr() - 0.5) * 0.1))
            }
        }
    }

    // ---- mallas ----
    const disposables: { dispose: () => void }[] = []
    const keep = <T extends { dispose: () => void }>(x: T) => { disposables.push(x); return x }
    const root = new THREE.Group()
    root.name = 'island-props'

    const solidMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }))
    const addSolid = (parent: THREE.Object3D, geo: THREE.BufferGeometry | null, cast: boolean, sleep = false) => {
        if (!geo) return
        if (sleep) sleepGeometry(geo)
        const m = new THREE.Mesh(keep(geo), solidMat)
        m.castShadow = cast
        m.receiveShadow = true
        parent.add(m)
    }
    addSolid(root, S.build(), true)
    addSolid(root, G.build(), false)
    addSolid(root, Sz.build(), true, true)
    addSolid(root, Gz.build(), false, true)

    // piezas aisladas: grupo propio para la animación de caída (no van en root)
    const slotGroups: Partial<Record<SlotId, THREE.Group>> = {}
    const far = { x: 99, z: 99 }
    iso.forEach((k, id) => {
        const g = new THREE.Group()
        g.name = 'slot-' + id
        addSolid(g, k.S.build(), true)
        addSolid(g, k.G.build(), false)
        // su agua cae con ella (si no, una lámina de agua quedaría flotando antes de la caída)
        if (id === 'water' && hill) g.add(new THREE.Mesh(keep(k.W.build()), keep(makeSurfaceMaterial(pal, hill.land, far, streamLen))))
        if (id === 'tsukubai' && tsu) g.add(new THREE.Mesh(keep(k.W.build()), keep(makeSurfaceMaterial(pal, far, tsu.land, streamLen))))
        slotGroups[id] = g
    })

    const glowGeo = Gl.build()
    const glowMesh = glowGeo ? new THREE.Mesh(keep(glowGeo), keep(makeGlowMaterial(pal.glow))) : null

    const waterHere = !!water && !water.isolated
    const tsuHere = !!tsuKit && !tsuKit.isolated
    if (waterHere || tsuHere) {
        const surface = new THREE.Mesh(keep(W.build()), keep(makeSurfaceMaterial(pal, (waterHere && hill?.land) || far, (tsuHere && tsu?.land) || far, streamLen)))
        root.add(surface)
    }
    if ((water?.live && hill) || tsuKit?.live) {
        const falls = new THREE.Mesh(keep(F.build()), keep(makeFallMaterial(pal)))
        falls.renderOrder = 1
        root.add(falls)
        const splash = new THREE.Points(keep(P.build()), keep(makeSplashMaterial(pal)))
        splash.frustumCulled = false
        splash.renderOrder = 2
        root.add(splash)
    }

    if (water?.live) {
        const koi = new THREE.Mesh(
            keep(makeKoiGeometry(makeRandom(604), [[0.42, 0.3, 0.0, 0.085], [0.52, -0.24, 2.1, 0.072], [0.26, 0.4, 4.0, 0.094]])),
            keep(makeKoiMaterial()),
        )
        koi.position.set(POND_SPOT.x, 0, POND_SPOT.z)
        root.add(koi)
    }

    let lanterns: THREE.InstancedMesh | null = null
    if (str) {
        const lanternMat = keep(makeGlowMaterial(pal.lanternGlow, 0.6))
        lanternMat.flatShading = false
        const lr = makeRandom(SLOT_SEEDS.lantern_string + 1)
        const colors = str.pivots.map((_, i) => (i % 2 ? pal.lanternWhite : pal.lanternRed))
        const strIso = slotGroups.lantern_string
        const mesh = keep(instanced(keep(lanternGeometry(lr)), lanternMat, str.pivots.map(p => makeMatrix([p.x, p.y, p.z], [0, str!.yaw, 0])),
            strLive || strIso ? colors : colors.map(c => sleepColor(new THREE.Color(c)))))
        // cayendo: farolitos prendidos y quietos dentro de su grupo; después vuelven a mecerse
        if (strIso) { lanternMat.emissiveIntensity = pal.lanternGlow; strIso.add(mesh) } else lanterns = mesh
    }

    const swayMat = keep(makeSwayMaterial('grass', 0.32))
    const sr = makeRandom(605)
    if (tuftM.length) root.add(keep(instanced(keep(tuftGeometry(sr)), swayMat, tuftM, tuftC)))
    if (flowerM.length) root.add(keep(instanced(keep(flowerGeometry(sr)), swayMat, flowerM, flowerC)))
    if (litterM.length) {
        const litterMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }))
        root.add(keep(instanced(keep(litterGeometry()), litterMat, litterM, litterC)))
    }
    if (under.roots.length) {
        root.add(keep(instanced(keep(rootGeometry(sr)), keep(makeSwayMaterial('root', 0.14)), under.roots, under.rootColors)))
    }

    const halos = new THREE.Points(keep(H.build()), keep(makeHaloMaterial()))
    halos.frustumCulled = false
    halos.renderOrder = 3

    return {
        root,
        glowMesh,
        lanterns,
        halos,
        pivots: str?.pivots ?? [],
        lanternYaw: str?.yaw ?? 0,
        lanternHalos: strLive,
        glowBase: pal.glow,
        lanternBase: strLive ? pal.lanternGlow : 0,
        slotGroups,
        dispose: () => { for (const d of disposables) d.dispose() },
    }
}
