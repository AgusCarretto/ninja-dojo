// Herramientas compartidas por los detalles de la isla (IslandProps):
// armado de mallas con colores por vértice, materiales con viento/brillo,
// paleta por tema, zonas propias (arroyo, fuente, santuario) y una sonda de la roca.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BgVariant, SceneTheme } from './theme'
import {
    ISLAND_RADIUS, ISLAND_SEGMENTS, LANTERN_STRING, POND_SPOT, STREAM_END,
    insideCircle, isOccupied, type Circle,
} from './layout'

export type V3 = [number, number, number]

// ---------- uniforms compartidos (un solo objeto para todos los shaders) ----------
export const PROPS_TIME: THREE.IUniform<number> = { value: 0 }
export const PROPS_HALF_H: THREE.IUniform<number> = { value: 600 } // mitad del alto del viewport en px

// ---------- colores ----------
// Ajuste de tono/saturación/luz en sRGB (más predecible que en espacio lineal)
const _hsl = { h: 0, s: 0, l: 0 }
export function tint(base: THREE.ColorRepresentation, dl = 0, ds = 0, dh = 0): THREE.Color {
    const c = new THREE.Color(base)
    c.getHSL(_hsl, THREE.SRGBColorSpace)
    return c.setHSL(
        (((_hsl.h + dh) % 1) + 1) % 1,
        THREE.MathUtils.clamp(_hsl.s + ds, 0, 1),
        THREE.MathUtils.clamp(_hsl.l + dl, 0, 1),
        THREE.SRGBColorSpace,
    )
}
export function mix(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number): THREE.Color {
    return new THREE.Color(a).lerp(new THREE.Color(b), t)
}

// ---------- matrices ----------
export function makeMatrix(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1): THREE.Matrix4 {
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale
    return new THREE.Matrix4().compose(
        new THREE.Vector3(pos[0], pos[1], pos[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
        new THREE.Vector3(s[0], s[1], s[2]),
    )
}

// ---------- geometrías base ----------

// Pasa a no indexada y mueve cada vértice al azar (mismo desplazamiento para vértices repetidos: sin grietas)
export function jitterGeo(geo: THREE.BufferGeometry, rand: () => number, amt: number, amtY = amt): THREE.BufferGeometry {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    const pos = g.attributes.position as THREE.BufferAttribute
    const map = new Map<string, V3>()
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
        let o = map.get(key)
        if (!o) {
            o = [(rand() - 0.5) * 2 * amt, (rand() - 0.5) * 2 * amtY, (rand() - 0.5) * 2 * amt]
            map.set(key, o)
        }
        pos.setXYZ(i, x + o[0], y + o[1], z + o[2])
    }
    return g
}

export function rockGeo(rand: () => number, detail = 1, amt = 0.13): THREE.BufferGeometry {
    return jitterGeo(new THREE.IcosahedronGeometry(1, detail), rand, amt)
}

export function prismGeo(rand: () => number, rTop: number, rBot: number, h: number, sides: number, amt = 0.03, amtY = 0.01): THREE.BufferGeometry {
    return jitterGeo(new THREE.CylinderGeometry(rTop, rBot, h, sides, 1), rand, amt, amtY)
}

// Sopa de triángulos con orientación automática (según una dirección "hacia afuera")
export class TriSoup {
    pos: number[] = []
    col: number[] = []
    tri(a: V3, b: V3, c: V3, hint: V3, color?: THREE.Color) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const flip = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0
        if (flip) this.pos.push(...a, ...c, ...b)
        else this.pos.push(...a, ...b, ...c)
        if (color) for (let k = 0; k < 3; k++) this.col.push(color.r, color.g, color.b)
    }
    quad(a: V3, b: V3, c: V3, d: V3, hint: V3, color?: THREE.Color) {
        this.tri(a, b, c, hint, color)
        this.tri(a, c, d, hint, color)
    }
    geometry(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
        if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
        return g
    }
}

// ---------- armador de mallas fusionadas con color por vértice ----------
type FaceColorFn = (cy: number, nx: number, ny: number, nz: number) => THREE.Color | null

interface AddOptions {
    pos?: V3
    rot?: V3
    scale?: number | V3
    matrix?: THREE.Matrix4
    jitter?: number          // variación de brillo por cara (estilo low-poly)
    face?: FaceColorFn       // color por cara según altura/normal (musgo arriba, etc.)
}

export class MeshBuilder {
    private parts: THREE.BufferGeometry[] = []
    constructor(private rand: () => number) {}

    get size() { return this.parts.length }

    // Se adueña de la geometría recibida. color null = conservar el atributo color que ya trae.
    add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | null, o: AddOptions = {}) {
        let g = geo
        if (g.index) { g = geo.toNonIndexed(); geo.dispose() }
        const keepColor = !!g.attributes.color && color === null
        for (const name of Object.keys(g.attributes)) {
            if (name !== 'position' && !(keepColor && name === 'color')) g.deleteAttribute(name)
        }
        g.applyMatrix4(o.matrix ?? makeMatrix(o.pos, o.rot, o.scale))
        g.computeVertexNormals()
        const pos = g.attributes.position as THREE.BufferAttribute
        const src = keepColor ? (g.attributes.color as THREE.BufferAttribute) : null
        const colors = new Float32Array(pos.count * 3)
        const base = keepColor || color === null ? new THREE.Color(1, 1, 1) : new THREE.Color(color)
        const jitter = o.jitter ?? 0.05
        for (let i = 0; i + 2 < pos.count; i += 3) {
            const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i)
            const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1)
            const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2)
            const ux = bx - ax, uy = by - ay, uz = bz - az
            const vx = cx - ax, vy = cy - ay, vz = cz - az
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
            const len = Math.hypot(nx, ny, nz) || 1
            nx /= len; ny /= len; nz /= len
            const k = 1 + (this.rand() - 0.5) * 2 * jitter
            for (let v = 0; v < 3; v++) {
                let r: number, gg: number, b: number
                if (src) {
                    r = src.getX(i + v); gg = src.getY(i + v); b = src.getZ(i + v)
                } else {
                    const fc = o.face?.((ay + by + cy) / 3, nx, ny, nz) ?? base
                    r = fc.r; gg = fc.g; b = fc.b
                }
                colors[(i + v) * 3] = r * k
                colors[(i + v) * 3 + 1] = gg * k
                colors[(i + v) * 3 + 2] = b * k
            }
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        this.parts.push(g)
    }

    box(w: number, h: number, d: number, color: THREE.ColorRepresentation, o: AddOptions = {}) {
        this.add(new THREE.BoxGeometry(w, h, d), color, o)
    }

    build(): THREE.BufferGeometry | null {
        if (!this.parts.length) return null
        const merged = mergeGeometries(this.parts, false)
        for (const p of this.parts) p.dispose()
        this.parts = []
        if (merged) merged.computeBoundingSphere()
        return merged
    }
}

// ---------- materiales ----------

// Pasto, flores y raíces: viento en el vértice (en espacio de la isla, después de la instancia)
export function makeSwayMaterial(mode: 'grass' | 'root', amp: number, flat = true): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: flat, roughness: 0.9 })
    const sway = mode === 'grass'
        ? `float swK = max(position.y, 0.0);
           vec2 swP = mvPosition.xz;
           mvPosition.x += (sin(uTime * 1.7 + swP.x * 0.9 + swP.y * 1.3) * 0.65 + sin(uTime * 3.1 + swP.x * 2.3) * 0.35) * uSwayAmp * swK;
           mvPosition.z += cos(uTime * 1.3 + swP.y * 1.1) * uSwayAmp * 0.5 * swK;`
        : `float swK = max(-position.y, 0.0);
           swK *= swK;
           vec2 swP = vec2(0.0);
           #ifdef USE_INSTANCING
             swP = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
           #endif
           mvPosition.x += sin(uTime * 0.8 + swP.x * 1.7 + swP.y * 0.6) * uSwayAmp * swK;
           mvPosition.z += cos(uTime * 0.65 + swP.y * 1.3 + swP.x * 0.4) * uSwayAmp * 0.8 * swK;`
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = PROPS_TIME
        shader.uniforms.uSwayAmp = { value: amp }
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uSwayAmp;')
            .replace('#include <project_vertex>', THREE.ShaderChunk.project_vertex.replace(
                'mvPosition = modelViewMatrix * mvPosition;',
                `${sway}\nmvPosition = modelViewMatrix * mvPosition;`,
            ))
    }
    m.customProgramCacheKey = () => `props-sway-${mode}-${amp}`
    return m
}

// Material iluminado con brillo propio que respeta el color de cada vértice/instancia
// (papel de shoji y farolitos, cristales, brasas): emisivo = color * emissiveIntensity
export function makeGlowMaterial(intensity: number, roughness = 0.7): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
        vertexColors: true, flatShading: true, roughness,
        emissive: new THREE.Color(1, 1, 1), emissiveIntensity: intensity,
    })
    m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif',
        )
    }
    m.customProgramCacheKey = () => 'props-glow-vc'
    return m
}

// ---------- paleta por tema ----------
export interface PropsPalette {
    night: boolean
    glow: number             // brillo base de shoji / cristales / farolitos
    lanternGlow: number
    haloBoost: number
    stone: THREE.Color
    stoneDark: THREE.Color
    plaster: THREE.Color
    beam: THREE.Color
    woodDark: THREE.Color
    wood: THREE.Color
    roof: THREE.Color
    roofRidge: THREE.Color
    roofEdge: THREE.Color
    gold: THREE.Color
    paper: THREE.Color
    rock: THREE.Color
    moss: THREE.Color
    foliage: THREE.Color
    foliage2: THREE.Color
    blossom: THREE.Color
    trunk: THREE.Color
    tuft: THREE.Color
    lily: THREE.Color
    lotus: THREE.Color
    bamboo: THREE.Color
    flowers: THREE.Color[]
    crystal: THREE.Color
    root: THREE.Color
    vine: THREE.Color
    lanternRed: THREE.Color
    lanternWhite: THREE.Color
    litter: THREE.Color | null
    bed: THREE.Color
    water: { deep: THREE.Color; shallow: THREE.Color; foam: THREE.Color; skyTop: THREE.Color; skyHorizon: THREE.Color; glow: number }
    mist: THREE.Color
}

const CRYSTAL: Record<BgVariant, string> = {
    sunrise: '#ffb36a',
    bamboo_night: '#58ffd0',
    temple_fire: '#ff4a1a',
    starry_night: '#8fa8ff',
    dawn_mist: '#d8b4ff',
}

export function getPropsPalette(theme: SceneTheme, variant: BgVariant): PropsPalette {
    const night = theme.stars > 0
    const dead = theme.flora === 'dead'
    const accent = dead ? '#3a1a12' : theme.accent
    const acc = new THREE.Color(accent)
    const hsl = { h: 0, s: 0, l: 0 }
    acc.getHSL(hsl, THREE.SRGBColorSpace)
    const roof = new THREE.Color().setHSL(hsl.h, hsl.s * 0.45, Math.max(hsl.l * 0.42, 0.06), THREE.SRGBColorSpace)
    const beam = tint(mix(accent, theme.wood, 0.5), -0.05, -0.12)
    const flowers: Record<SceneTheme['flora'], string[]> = {
        cherry: ['#ffb7d5', '#ffd6e6', '#fff4f8', '#ff9ec4'],
        pine: ['#fff8ea', '#ffe27a', '#c8a8ff', '#ffffff'],
        bamboo: ['#8fb8ff', '#e8f0ff', '#a8d0ff', '#ffffff'],
        dead: [],
    }
    const litter: Record<SceneTheme['petals'], string | null> = {
        sakura: '#ffc2da', leaves: '#7f9f4a', ash: '#4a4240', none: null,
    }
    const waterBase = dead ? '#3a2a2a' : night ? '#1a4a64' : '#2f8fa8'
    return {
        night,
        glow: night ? 1.25 : dead ? 1.0 : 0.32,
        lanternGlow: night ? 1.9 : dead ? 1.4 : 0.55,
        haloBoost: night ? 1 : dead ? 0.8 : 0.32,
        stone: new THREE.Color(dead ? '#5e5450' : '#9a94a0'),
        stoneDark: new THREE.Color(dead ? '#3a3230' : '#6e6874'),
        plaster: new THREE.Color(dead ? '#6a5a50' : '#eee2cc'),
        beam,
        woodDark: tint(theme.wood, -0.14),
        wood: new THREE.Color(theme.wood),
        roof,
        roofRidge: tint(roof, -0.035),
        roofEdge: mix(accent, '#ffffff', dead ? 0.05 : 0.12),
        gold: new THREE.Color(dead ? '#8a6a3a' : '#d4aa4e'),
        paper: new THREE.Color(dead ? '#ffb070' : '#fff0d4'),
        rock: tint(theme.rock, 0.06),
        moss: dead ? new THREE.Color('#2e2622') : tint(theme.grass, 0.02),
        foliage: new THREE.Color(night ? '#244a36' : '#2c5a3a'),
        foliage2: new THREE.Color(night ? '#2c5a40' : '#386c44'),
        blossom: new THREE.Color('#ffa8cc'),
        trunk: new THREE.Color(dead ? '#1e1412' : '#4a2e26'),
        tuft: dead ? tint(theme.grass, 0.08) : tint(theme.grass, 0.07, 0.04),
        lily: new THREE.Color(dead ? '#4a4626' : night ? '#2f6a3a' : '#4f9a42'),
        lotus: new THREE.Color('#ff9fca'),
        bamboo: new THREE.Color(dead ? '#7a6a44' : '#86ad52'),
        flowers: flowers[theme.flora].map(c => new THREE.Color(c)),
        crystal: new THREE.Color(CRYSTAL[variant]),
        root: tint(theme.wood, dead ? -0.2 : -0.1),
        vine: dead ? new THREE.Color('#2a201c') : tint(theme.grass, -0.04, 0.05),
        lanternRed: new THREE.Color(dead ? '#ff5a2a' : '#ff4a32'),
        lanternWhite: new THREE.Color('#fff2da'),
        litter: litter[theme.petals] ? new THREE.Color(litter[theme.petals]!) : null,
        bed: mix(waterBase, '#101418', 0.55),
        water: {
            deep: mix(waterBase, theme.skyBottom, 0.25),
            shallow: mix(night ? '#3a8aa0' : dead ? '#7a4a30' : '#6cc8cf', theme.skyHorizon, 0.22),
            foam: mix('#f4fbff', theme.skyHorizon, dead ? 0.35 : 0.1),
            skyTop: new THREE.Color(theme.skyTop),
            skyHorizon: new THREE.Color(theme.skyHorizon),
            glow: night ? 0.35 : dead ? 0.25 : 0.05,
        },
        mist: mix('#ffffff', theme.fog, night ? 0.55 : 0.3),
    }
}

// ---------- zonas propias (además de layout.ts) ----------
export const POND_WATER_Y = 0.13
export const POND_INNER_R = 0.85
export const STREAM_HALF_W = 0.2

// dirección del arroyo al salir del estanque
const SD = new THREE.Vector2(STREAM_END.x - POND_SPOT.x, STREAM_END.z - POND_SPOT.z).normalize()
export const STREAM_EXIT_ANGLE = Math.atan2(SD.x, SD.y) // ángulo estilo three (x = sin, z = cos)

// borde real del polígono de pasto en el ángulo del arroyo (para que el agua llegue justo al filo)
const RIM = ISLAND_RADIUS + 0.1
function rimRadius(angle: number): number {
    const seg = (Math.PI * 2) / ISLAND_SEGMENTS
    const local = ((angle % seg) + seg) % seg - seg / 2
    return (RIM * Math.cos(seg / 2)) / Math.cos(local)
}
const endAngle = Math.atan2(STREAM_END.x, STREAM_END.z)
const endR = rimRadius(endAngle) - 0.03
export const STREAM_LIP = { x: Math.sin(endAngle) * endR, z: Math.cos(endAngle) * endR }
export const STREAM_OUT = new THREE.Vector3(Math.sin(endAngle), 0, Math.cos(endAngle))

export const STREAM_CURVE = new THREE.CatmullRomCurve3([
    new THREE.Vector3(POND_SPOT.x + SD.x * 0.8, 0, POND_SPOT.z + SD.y * 0.8),
    new THREE.Vector3(-4.25, 0, -0.74),
    new THREE.Vector3(-4.78, 0, -0.42),
    new THREE.Vector3(-5.28, 0, -0.08),
    new THREE.Vector3(-5.72, 0, 0.14),
    new THREE.Vector3(STREAM_LIP.x, 0, STREAM_LIP.z),
], false, 'catmullrom', 0.5)
export const STREAM_SAMPLES = STREAM_CURVE.getSpacedPoints(48)

export function streamDistance(x: number, z: number): number {
    let best = Infinity
    for (let i = 0; i < STREAM_SAMPLES.length - 1; i++) {
        const a = STREAM_SAMPLES[i], b = STREAM_SAMPLES[i + 1]
        const abx = b.x - a.x, abz = b.z - a.z
        const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0, 1)
        const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t))
        if (d < best) best = d
    }
    return best
}

export const TSUKUBAI_SPOT: Circle = { x: 2.5, z: 3.2, r: 0.55 }
export const HOKORA_SPOT: Circle = { x: -2.75, z: 3.45, r: 0.5 }
export const BRIDGE_T = 0.44 // posición del puente a lo largo del arroyo (0..1)
const POSTS: Circle[] = [
    { x: LANTERN_STRING.a.x, z: LANTERN_STRING.a.z, r: 0.22 },
    { x: LANTERN_STRING.b.x, z: LANTERN_STRING.b.z, r: 0.22 },
]
const OWN_ZONES: Circle[] = [TSUKUBAI_SPOT, HOKORA_SPOT, ...POSTS]

// true si el punto está libre para pasto/flores/piedritas
export function freeGround(x: number, z: number, pad = 0.1): boolean {
    if (isOccupied(x, z, pad)) return false
    if (streamDistance(x, z) < STREAM_HALF_W + 0.16 + pad) return false
    return !OWN_ZONES.some(c => insideCircle(x, z, c, pad))
}

// ---------- sonda de la roca ----------
// Copia de useRockGeometry() de Island.tsx: permite apoyar raíces y cristales en la superficie real.
function hash3(x: number, y: number, z: number) {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return s - Math.floor(s)
}

export interface RockProbe {
    // golpe horizontal desde afuera hacia el eje, a la altura y (ángulo estilo three)
    inward(angle: number, y: number): { point: THREE.Vector3; normal: THREE.Vector3 } | null
    // distancia hacia abajo hasta la roca desde (x, y, z), o null si no toca
    down(x: number, y: number, z: number): number | null
    dispose(): void
}

export function makeRockProbe(): RockProbe {
    const g = new THREE.CylinderGeometry(ISLAND_RADIUS - 0.05, 0.5, 5.0, ISLAND_SEGMENTS, 8, false)
    const pos = g.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
        const key = [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100] as const
        if (v.y < 2.49) {
            const n = hash3(key[0], key[1], key[2])
            const depth = (2.5 - v.y) / 5.0
            const r = 1 + (n - 0.5) * (0.35 + depth * 0.4)
            v.x *= r
            v.z *= r
            v.y += (hash3(key[2], key[0], key[1]) - 0.5) * 0.35 * depth
        }
        pos.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(g, mat)
    mesh.position.y = -2.8
    mesh.updateMatrixWorld(true)
    const rc = new THREE.Raycaster()
    const o = new THREE.Vector3()
    const d = new THREE.Vector3()
    return {
        inward(angle, y) {
            o.set(Math.sin(angle) * 12, y, Math.cos(angle) * 12)
            d.set(-Math.sin(angle), 0, -Math.cos(angle))
            rc.set(o, d)
            const h = rc.intersectObject(mesh, false)[0]
            if (!h || !h.face) return null
            const normal = h.face.normal.clone()
            if (normal.x * d.x + normal.z * d.z > 0) normal.negate()
            return { point: h.point.clone(), normal }
        },
        down(x, y, z) {
            o.set(x, y, z)
            d.set(0, -1, 0)
            rc.set(o, d)
            const h = rc.intersectObject(mesh, false)[0]
            return h ? h.distance : null
        },
        dispose() { g.dispose(); mat.dispose() },
    }
}
