// Ayudas compartidas por los modelos de decoración (farol, tōrō, bonsái, muñeco,
// gato, cerezo, jardín zen, kitsune). Todo se crea una vez y no se libera.
import * as THREE from 'three'
import { tint, type V3 } from '../props-kit'
import { getSoftTexture } from '../textures'

// Material base facetado con color por vértice (uno por rugosidad, compartido)
const stdCache = new Map<number, THREE.MeshStandardMaterial>()
export function getStdMat(roughness = 0.85): THREE.MeshStandardMaterial {
    let m = stdCache.get(roughness)
    if (!m) {
        m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness })
        stdCache.set(roughness, m)
    }
    return m
}

// Halo aditivo (sprite) para farolitos y fuegos
export function makeHaloMat(color: THREE.ColorRepresentation, opacity: number): THREE.SpriteMaterial {
    return new THREE.SpriteMaterial({
        map: getSoftTexture(), color, transparent: true, opacity,
        depthWrite: false, blending: THREE.AdditiveBlending,
    })
}

// Tubo que se afina a lo largo de una curva (troncos, ramas, brazos curvos).
// twist gira los anillos para que el facetado se vea retorcido.
export function taperTube(pts: V3[], r0: number, r1: number, sides = 6, segs = pts.length * 3, twist = 0): THREE.BufferGeometry {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])))
    const fr = curve.computeFrenetFrames(segs, false)
    const pos: number[] = []
    const idx: number[] = []
    const p = new THREE.Vector3()
    for (let i = 0; i <= segs; i++) {
        const u = i / segs
        curve.getPointAt(u, p)
        const r = THREE.MathUtils.lerp(r0, r1, u)
        const N = fr.normals[i], B = fr.binormals[i]
        for (let j = 0; j < sides; j++) {
            const a = (j / sides) * Math.PI * 2 + u * twist
            const c = Math.cos(a) * r, s = Math.sin(a) * r
            pos.push(p.x + N.x * c + B.x * s, p.y + N.y * c + B.y * s, p.z + N.z * c + B.z * s)
        }
    }
    for (let i = 0; i < segs; i++) {
        for (let j = 0; j < sides; j++) {
            const a = i * sides + j, b = i * sides + ((j + 1) % sides)
            idx.push(a, b, a + sides, b, b + sides, a + sides)
        }
    }
    // punta: un cono corto siguiendo la tangente
    const tip = pos.length / 3
    const T = fr.tangents[segs]
    curve.getPointAt(1, p)
    pos.push(p.x + T.x * r1 * 1.2, p.y + T.y * r1 * 1.2, p.z + T.z * r1 * 1.2)
    const last = segs * sides
    for (let j = 0; j < sides; j++) idx.push(last + j, last + ((j + 1) % sides), tip)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    return g
}

// Cilindro de a hacia b (brazos, patas, palos)
const _up = new THREE.Vector3(0, 1, 0)
export function rod(a: V3, b: V3, r0: number, r1 = r0, sides = 6): THREE.BufferGeometry {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()))
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    return g
}

// Perfil de revolución [radio, y] de abajo hacia arriba
export function lathe(profile: [number, number][], segs = 10): THREE.BufferGeometry {
    return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs)
}

// Hash estable para manchas (musgo, pelaje) sin Math.random
export function hash3(a: number, b: number, c: number): number {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
    return s - Math.floor(s)
}

// Piedra con musgo: las caras que miran hacia arriba se cubren (borde irregular)
export const MOSS = '#5f8f3a'
export function mossyStone(stone: THREE.ColorRepresentation, thr: number, moss: THREE.ColorRepresentation = MOSS, vary = 0.07) {
    const s = new THREE.Color(stone), m = new THREE.Color(moss)
    return (cy: number, nx: number, ny: number, nz: number): THREE.Color => {
        const h = hash3(cy * 9.1, nx * 4.3, nz * 6.7)
        if (ny > thr + (h - 0.5) * 0.35) return tint(m, (h - 0.5) * 0.1, 0, (h - 0.5) * 0.03)
        return tint(s, (h - 0.5) * vary + (ny < -0.3 ? -0.05 : 0))
    }
}

// Fase propia de cada instancia según dónde está en el mundo
const _v = new THREE.Vector3()
export function worldPhase(obj: THREE.Object3D): number {
    obj.updateWorldMatrix(true, false)
    _v.setFromMatrixPosition(obj.matrixWorld)
    return _v.x * 1.73 + _v.z * 2.31
}
