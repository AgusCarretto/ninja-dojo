// Agua de la isla: superficie del estanque/arroyo, cascadas, salpicaduras, halos y koi.
// Todo en GPU (uniform de tiempo compartido), sin asignaciones por cuadro.
import * as THREE from 'three'
import { getSoftTexture } from './textures'
import { PROPS_HALF_H, PROPS_TIME, type PropsPalette, type V3 } from './props-kit'

// ---------- GLSL comun ----------
const NOISE = /* glsl */`
float pHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float pNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = pHash(i);
    float b = pHash(i + vec2(1.0, 0.0));
    float c = pHash(i + vec2(0.0, 1.0));
    float d = pHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
`

function fogUniforms() {
    return THREE.UniformsUtils.clone(THREE.UniformsLib.fog)
}

// ---------- superficie de agua (estanque, arroyo, pocitas) ----------
const SURFACE_VERT = /* glsl */`
attribute float aFlow;
attribute float aShore;
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vWorld;
varying float vFlow;
varying float vShore;
#include <fog_pars_vertex>
void main() {
    vUv = uv;
    vFlow = aFlow;
    vShore = aShore;
    vLocal = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`

const SURFACE_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uGlow;
uniform vec2 uLand;
uniform vec2 uLand2;
uniform float uStreamLen;
varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vWorld;
varying float vFlow;
varying float vShore;
#include <fog_pars_fragment>
${NOISE}
void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.5);
    vec2 p = vLocal.xz;

    // ondulacion suave (estanque) o corriente (arroyo)
    float n1 = pNoise(p * 3.2 + vec2(uTime * 0.22, uTime * 0.17));
    float n2 = pNoise(p * 8.0 - vec2(uTime * 0.35, -uTime * 0.27));
    float calm = n1 * 0.6 + n2 * 0.4;
    float along = vUv.y;
    float across = vUv.x;
    float f1 = pNoise(vec2(across * 5.0, along * 2.4 - uTime * 1.5));
    float f2 = pNoise(vec2(across * 11.0 + 3.0, along * 5.5 - uTime * 2.3));
    float flow = f1 * 0.6 + f2 * 0.4;
    float wav = mix(calm, flow, vFlow);

    // anillos donde cae la cascada y el chorrito de la fuente
    float d1 = distance(p, uLand);
    float d2 = distance(p, uLand2);
    float rings = (sin(d1 * 34.0 - uTime * 6.5) * 0.5 + 0.5) * smoothstep(0.75, 0.08, d1);
    rings += (sin(d2 * 60.0 - uTime * 7.0) * 0.5 + 0.5) * smoothstep(0.14, 0.02, d2);
    rings *= 1.0 - vFlow;

    vec3 base = mix(uDeep, uShallow, clamp(vShore * 0.75 + (wav - 0.5) * 0.5 + 0.15, 0.0, 1.0));
    vec3 sky = mix(uSkyHorizon, uSkyTop, clamp(V.y * 1.4, 0.0, 1.0));
    vec3 col = mix(base, sky, clamp(0.18 + fres * 0.75 + (wav - 0.5) * 0.2, 0.0, 0.85));

    // destellos
    float spark = smoothstep(0.7, 0.92, wav + rings * 0.28);
    col += uFoam * spark * 0.4;

    // espuma: al pie de la cascada, en la orilla, en la corriente y antes del borde
    float foam = smoothstep(0.34, 0.0, d1 + (n2 - 0.5) * 0.18) * (1.0 - vFlow);
    foam += smoothstep(0.1, 0.0, d2) * (1.0 - vFlow);
    foam += smoothstep(0.86, 1.0, vShore + (n1 - 0.5) * 0.25) * 0.55;
    foam += vFlow * smoothstep(0.58, 0.86, flow) * 0.55;
    foam += vFlow * smoothstep(uStreamLen - 0.7, uStreamLen, along) * smoothstep(0.35, 0.7, f2) * 0.9;
    foam = clamp(foam, 0.0, 1.0);
    col = mix(col, uFoam, foam * 0.85);
    col += uFoam * uGlow * (0.12 + foam * 0.3);

    float alpha = mix(0.55, 0.88, clamp(fres + vShore * 0.35, 0.0, 1.0));
    alpha = max(alpha, foam * 0.95);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`

export function makeSurfaceMaterial(pal: PropsPalette, land: { x: number; z: number }, land2: { x: number; z: number }, streamLen: number) {
    return new THREE.ShaderMaterial({
        uniforms: {
            ...fogUniforms(),
            uTime: PROPS_TIME,
            uDeep: { value: pal.water.deep.clone() },
            uShallow: { value: pal.water.shallow.clone() },
            uFoam: { value: pal.water.foam.clone() },
            uSkyTop: { value: pal.water.skyTop.clone() },
            uSkyHorizon: { value: pal.water.skyHorizon.clone() },
            uGlow: { value: pal.water.glow },
            uLand: { value: new THREE.Vector2(land.x, land.z) },
            uLand2: { value: new THREE.Vector2(land2.x, land2.z) },
            uStreamLen: { value: streamLen },
        },
        vertexShader: SURFACE_VERT,
        fragmentShader: SURFACE_FRAG,
        transparent: true,
        depthWrite: true,
        fog: true,
    })
}

// Arma la geometría de la superficie: discos (aFlow 0) y cintas de corriente (aFlow 1)
export class SurfaceBuilder {
    private pos: number[] = []
    private uv: number[] = []
    private flow: number[] = []
    private shore: number[] = []
    private idx: number[] = []

    private vert(x: number, y: number, z: number, u: number, v: number, flow: number, shore: number) {
        this.pos.push(x, y, z)
        this.uv.push(u, v)
        this.flow.push(flow)
        this.shore.push(shore)
        return this.pos.length / 3 - 1
    }

    disc(cx: number, y: number, cz: number, r: number, segs = 28, rings = 4) {
        const c = this.vert(cx, y, cz, 0, 0, 0, 0)
        let prev: number[] = []
        for (let ri = 1; ri <= rings; ri++) {
            const rr = (ri / rings) * r
            const cur: number[] = []
            for (let s = 0; s < segs; s++) {
                const a = (s / segs) * Math.PI * 2
                cur.push(this.vert(cx + Math.sin(a) * rr, y, cz + Math.cos(a) * rr, 0, 0, 0, ri / rings))
            }
            for (let s = 0; s < segs; s++) {
                const s1 = (s + 1) % segs
                if (ri === 1) this.idx.push(c, cur[s], cur[s1])
                else this.idx.push(prev[s], cur[s], cur[s1], prev[s], cur[s1], prev[s1])
            }
            prev = cur
        }
    }

    // pts: centro del arroyo; hw/y por índice
    ribbon(pts: THREE.Vector3[], hw: (t: number) => number, y: (t: number) => number) {
        let along = 0
        let prevRow: number[] = []
        for (let i = 0; i < pts.length; i++) {
            const t = i / (pts.length - 1)
            if (i > 0) along += pts[i].distanceTo(pts[i - 1])
            const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)]
            const tx = b.x - a.x, tz = b.z - a.z
            const l = Math.hypot(tx, tz) || 1
            const nx = -tz / l, nz = tx / l
            const w = hw(t), yy = y(t)
            const row = [-1, 0, 1].map(k => this.vert(pts[i].x + nx * w * k, yy, pts[i].z + nz * w * k, (k + 1) / 2, along, 1, Math.abs(k)))
            if (i > 0) {
                for (let k = 0; k < 2; k++) {
                    this.idx.push(prevRow[k], row[k], row[k + 1], prevRow[k], row[k + 1], prevRow[k + 1])
                }
            }
            prevRow = row
        }
        return along
    }

    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
        g.setAttribute('aFlow', new THREE.Float32BufferAttribute(this.flow, 1))
        g.setAttribute('aShore', new THREE.Float32BufferAttribute(this.shore, 1))
        g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
        g.setIndex(this.idx)
        // la caras deben mirar hacia arriba
        const index = g.index!
        const p = g.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < index.count; i += 3) {
            const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
            const ux = p.getX(b) - p.getX(a), uz = p.getZ(b) - p.getZ(a)
            const vx = p.getX(c) - p.getX(a), vz = p.getZ(c) - p.getZ(a)
            if (uz * vx - ux * vz < 0) { index.setX(i + 1, c); index.setX(i + 2, b) }
        }
        g.computeBoundingSphere()
        return g
    }
}

// ---------- cascadas (tubos elípticos que caen) ----------
const FALL_VERT = /* glsl */`
attribute float aFade;
varying vec2 vUv;
varying float vFade;
varying vec3 vN;
varying vec3 vV;
#include <fog_pars_vertex>
void main() {
    vUv = uv;
    vFade = aFade;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`

const FALL_FRAG = /* glsl */`
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uLight;
uniform vec3 uFoam;
uniform float uGlow;
varying vec2 vUv;
varying float vFade;
varying vec3 vN;
varying vec3 vV;
#include <fog_pars_fragment>
${NOISE}
void main() {
    float across = vUv.x;
    float along = vUv.y;
    // vetas estiradas que bajan cada vez mas rapido
    float s1 = pNoise(vec2(across * 24.0, along * 1.3 - uTime * 2.3));
    float s2 = pNoise(vec2(across * 46.0 + 7.0, along * 3.2 - uTime * 3.4));
    float s3 = pNoise(vec2(across * 9.0 + 2.0, along * 0.6 - uTime * 1.2));
    float streak = smoothstep(0.4, 0.88, s1 * 0.5 + s2 * 0.3 + s3 * 0.2);
    float facing = abs(dot(normalize(vN), normalize(vV)));
    vec3 col = mix(uDeep, uLight, 0.3 + 0.45 * facing);
    col = mix(col, uFoam, streak * 0.8);
    float lip = smoothstep(0.3, 0.0, along);
    col = mix(col, uFoam, lip * 0.45);
    col += uFoam * uGlow * (0.35 + streak * 0.65);
    float alpha = (0.42 + 0.46 * streak + lip * 0.15) * (0.3 + 0.7 * smoothstep(0.05, 0.6, facing));
    alpha *= vFade;
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`

export function makeFallMaterial(pal: PropsPalette) {
    return new THREE.ShaderMaterial({
        uniforms: {
            ...fogUniforms(),
            uTime: PROPS_TIME,
            uDeep: { value: pal.water.deep.clone().lerp(pal.water.shallow, 0.4) },
            uLight: { value: pal.water.shallow.clone().lerp(pal.water.foam, 0.35) },
            uFoam: { value: pal.water.foam.clone() },
            uGlow: { value: pal.water.glow },
        },
        vertexShader: FALL_VERT,
        fragmentShader: FALL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
    })
}

export interface FallSpec {
    points: THREE.Vector3[]        // eje de la caída (de arriba hacia abajo)
    width: THREE.Vector3           // dirección del ancho (horizontal)
    hw: (t: number) => number      // medio ancho
    ht: (t: number) => number      // medio espesor
    fade: (t: number) => number    // opacidad 0..1
    radial?: number
}

export class FallBuilder {
    private pos: number[] = []
    private nor: number[] = []
    private uv: number[] = []
    private fade: number[] = []
    private idx: number[] = []

    add(spec: FallSpec) {
        const radial = spec.radial ?? 10
        const pts = spec.points
        const base = this.pos.length / 3
        const T = new THREE.Vector3(), W = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3()
        let along = 0
        for (let i = 0; i < pts.length; i++) {
            const t = i / (pts.length - 1)
            if (i > 0) along += pts[i].distanceTo(pts[i - 1])
            T.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize()
            W.copy(spec.width).addScaledVector(T, -spec.width.dot(T)).normalize()
            N.crossVectors(T, W).normalize()
            const hw = spec.hw(t), ht = spec.ht(t), f = spec.fade(t)
            for (let k = 0; k <= radial; k++) {
                const phi = (k / radial) * Math.PI * 2
                const c = Math.cos(phi), s = Math.sin(phi)
                P.copy(pts[i]).addScaledVector(W, c * hw).addScaledVector(N, s * ht)
                Q.copy(W).multiplyScalar(c / Math.max(hw, 1e-3)).addScaledVector(N, s / Math.max(ht, 1e-3)).normalize()
                this.pos.push(P.x, P.y, P.z)
                this.nor.push(Q.x, Q.y, Q.z)
                this.uv.push(k / radial, along)
                this.fade.push(f)
            }
            if (i > 0) {
                const r0 = base + (i - 1) * (radial + 1), r1 = base + i * (radial + 1)
                for (let k = 0; k < radial; k++) {
                    this.idx.push(r0 + k, r1 + k, r1 + k + 1, r0 + k, r1 + k + 1, r0 + k + 1)
                }
            }
        }
    }

    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
        g.setAttribute('aFade', new THREE.Float32BufferAttribute(this.fade, 1))
        g.setIndex(this.idx)
        g.computeBoundingSphere()
        return g
    }
}

// Trayectoria balística desde un labio: sale con velocidad horizontal y cae
export function ballistic(start: THREE.Vector3, dir: THREE.Vector3, speed: number, drop: number, steps: number, lead: V3[] = []): THREE.Vector3[] {
    const out: THREE.Vector3[] = lead.map(p => new THREE.Vector3(p[0], p[1], p[2]))
    const tEnd = Math.sqrt((2 * drop) / 9.8)
    for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * tEnd
        out.push(new THREE.Vector3(
            start.x + dir.x * speed * t,
            start.y - 4.9 * t * t,
            start.z + dir.z * speed * t,
        ))
    }
    return out
}

// ---------- salpicaduras, niebla y rocío (Points) ----------
const SPLASH_VERT = /* glsl */`
uniform float uTime;
uniform float uHalfH;
attribute vec4 aSeed;
attribute vec2 aKind;   // x: tipo (0 gota, 1 niebla, 2 rocio), y: escala
varying float vAlpha;
varying float vKind;
#include <fog_pars_vertex>
void main() {
    vec3 p = position;
    float size;
    float a;
    float ang = aSeed.y * 6.2831;
    float sc = aKind.y;
    if (aKind.x < 0.5) {
        float life = fract(aSeed.x + uTime * (0.9 + aSeed.w * 0.7));
        float vy = (0.55 + aSeed.w * 0.75) * sqrt(sc);
        float sp = (0.12 + aSeed.z * 0.3) * sc;
        float T = 2.0 * vy / 4.9;
        float t = life * T;
        p += vec3(cos(ang) * sp * t, vy * t - 2.45 * t * t, sin(ang) * sp * t);
        size = (0.035 + aSeed.z * 0.03) * (0.6 + sc * 0.4);
        a = 0.85 * (1.0 - life * 0.5);
    } else if (aKind.x < 1.5) {
        float life = fract(aSeed.x + uTime * (0.07 + aSeed.w * 0.05));
        vec3 drift = vec3(cos(ang), 0.0, sin(ang)) * (0.2 + life * 0.7 * aSeed.z) + vec3(0.0, life * 0.6 - 0.15, 0.0);
        p += drift * sc;
        size = mix(0.45, 1.25, life) * (0.6 + aSeed.z * 0.6) * sc;
        a = sin(life * 3.1416) * 0.3;
    } else {
        float life = fract(aSeed.x + uTime * (0.32 + aSeed.w * 0.25));
        p += vec3(cos(ang) * 0.45, -1.3 - 0.8 * aSeed.z, sin(ang) * 0.45) * life * sc;
        size = 0.05 + aSeed.z * 0.05;
        a = (1.0 - life) * 0.6;
    }
    vAlpha = a;
    vKind = aKind.x;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = size * projectionMatrix[1][1] * uHalfH / max(-mvPosition.z, 0.1);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`

const SPLASH_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform vec3 uFoam;
uniform vec3 uMist;
varying float vAlpha;
varying float vKind;
#include <fog_pars_fragment>
void main() {
    vec2 c = gl_PointCoord - 0.5;
    bool mist = vKind > 0.5 && vKind < 1.5;
    float a = mist ? texture2D(uMap, gl_PointCoord).a : smoothstep(0.5, 0.12, length(c));
    vec3 col = mist ? uMist : uFoam;
    gl_FragColor = vec4(col, a * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`

export function makeSplashMaterial(pal: PropsPalette) {
    return new THREE.ShaderMaterial({
        uniforms: {
            ...fogUniforms(),
            uTime: PROPS_TIME,
            uHalfH: PROPS_HALF_H,
            uMap: { value: getSoftTexture() },
            uFoam: { value: pal.water.foam.clone() },
            uMist: { value: pal.mist.clone() },
        },
        vertexShader: SPLASH_VERT,
        fragmentShader: SPLASH_FRAG,
        transparent: true,
        depthWrite: false,
        fog: true,
    })
}

export class SplashBuilder {
    pos: number[] = []
    seed: number[] = []
    kind: number[] = []
    constructor(private rand: () => number) {}
    add(x: number, y: number, z: number, kind: 0 | 1 | 2, scale: number) {
        const r = this.rand
        this.pos.push(x, y, z)
        this.seed.push(r(), r(), r(), r())
        this.kind.push(kind, scale)
    }
    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
        g.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 4))
        g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 2))
        g.computeBoundingSphere()
        return g
    }
}

// ---------- halos (Points aditivos: farolitos, ventanas, cristales, brasas) ----------
const HALO_VERT = /* glsl */`
uniform float uTime;
uniform float uHalfH;
attribute vec3 aColor;
attribute vec2 aSizePhase;
varying vec3 vColor;
void main() {
    float ph = aSizePhase.y * 6.2831;
    float fl = 0.86 + 0.09 * sin(uTime * 4.7 + ph) + 0.05 * sin(uTime * 11.3 + ph * 2.7);
    vColor = aColor * fl;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSizePhase.x * fl * projectionMatrix[1][1] * uHalfH / max(-mvPosition.z, 0.1);
    gl_Position = projectionMatrix * mvPosition;
}
`

const HALO_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec3 vColor;
void main() {
    float a = texture2D(uMap, gl_PointCoord).a;
    gl_FragColor = vec4(vColor, a);
    #include <colorspace_fragment>
}
`

export function makeHaloMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { uTime: PROPS_TIME, uHalfH: PROPS_HALF_H, uMap: { value: getSoftTexture() } },
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    })
}

export class HaloBuilder {
    pos: number[] = []
    color: number[] = []
    sp: number[] = []
    constructor(private rand: () => number) {}
    get count() { return this.pos.length / 3 }
    add(x: number, y: number, z: number, color: THREE.Color, intensity: number, size: number) {
        this.pos.push(x, y, z)
        this.color.push(color.r * intensity, color.g * intensity, color.b * intensity)
        this.sp.push(size, this.rand())
    }
    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry()
        const posAttr = new THREE.Float32BufferAttribute(this.pos, 3)
        posAttr.setUsage(THREE.DynamicDrawUsage)
        g.setAttribute('position', posAttr)
        g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.color, 3))
        g.setAttribute('aSizePhase', new THREE.Float32BufferAttribute(this.sp, 2))
        g.computeBoundingSphere()
        return g
    }
}

// ---------- koi (una sola malla; cada pez se mueve en el shader) ----------
interface KoiStyle { base: string; patch: string; fin: string; patchAmt: number }
const KOI_STYLES: KoiStyle[] = [
    { base: '#ff7a1c', patch: '#fff6ec', fin: '#ffd8b0', patchAmt: 0.35 },   // naranja con blanco
    { base: '#fbf6ee', patch: '#e2301c', fin: '#fff2e6', patchAmt: 0.55 },   // kohaku rojo y blanco
    { base: '#ffc23a', patch: '#fff8e8', fin: '#ffe9b0', patchAmt: 0.25 },   // dorado
]

// aKoi: x radio de la órbita, y velocidad angular, z fase, w altura
export function makeKoiGeometry(rand: () => number, specs: [number, number, number, number][]): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    specs.forEach((spec, i) => {
        const style = KOI_STYLES[i % KOI_STYLES.length]
        const base = new THREE.Color(style.base), patch = new THREE.Color(style.patch), fin = new THREE.Color(style.fin)
        const seed = rand() * 10
        const pieces: { g: THREE.BufferGeometry; c: (x: number, y: number, z: number) => THREE.Color }[] = []
        // cuerpo: elipsoide que se afina hacia la cola
        const body = new THREE.SphereGeometry(1, 12, 7).toNonIndexed()
        const bp = body.attributes.position as THREE.BufferAttribute
        for (let k = 0; k < bp.count; k++) {
            const x = bp.getX(k), y = bp.getY(k), z = bp.getZ(k)
            const taper = x < 0 ? 1 + x * 0.55 : 1 - x * 0.12
            bp.setXYZ(k, x * 0.16, y * 0.04 * taper, z * 0.055 * taper)
        }
        pieces.push({
            g: body,
            c: (x, y, z) => {
                const n = Math.sin(x * 38 + seed) * Math.cos(z * 55 + seed * 2) + Math.sin(x * 21 - seed)
                return y > -0.01 && n > 1 - style.patchAmt * 2.2 ? patch : base
            },
        })
        // cola en abanico (vista desde arriba)
        const tail = new THREE.BufferGeometry()
        tail.setAttribute('position', new THREE.Float32BufferAttribute([
            -0.14, 0, 0, -0.25, 0.004, 0.07, -0.22, 0.004, 0,
            -0.14, 0, 0, -0.22, 0.004, 0, -0.25, 0.004, -0.07,
        ], 3))
        pieces.push({ g: tail, c: () => fin })
        // aletas laterales
        const fins = new THREE.BufferGeometry()
        fins.setAttribute('position', new THREE.Float32BufferAttribute([
            0.06, -0.01, 0.03, 0.0, -0.012, 0.035, 0.02, -0.014, 0.09,
            0.06, -0.01, -0.03, 0.02, -0.014, -0.09, 0.0, -0.012, -0.035,
        ], 3))
        pieces.push({ g: fins, c: () => fin })

        for (const piece of pieces) {
            const g = piece.g
            const pp = g.attributes.position as THREE.BufferAttribute
            for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
            const colors = new Float32Array(pp.count * 3)
            const koi = new Float32Array(pp.count * 4)
            for (let k = 0; k < pp.count; k++) {
                const c = piece.c(pp.getX(k), pp.getY(k), pp.getZ(k))
                colors.set([c.r, c.g, c.b], k * 3)
                koi.set(spec, k * 4)
            }
            g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
            g.setAttribute('aKoi', new THREE.BufferAttribute(koi, 4))
            g.computeVertexNormals()
            parts.push(g)
        }
    })
    const merged = new THREE.BufferGeometry()
    // fusión manual (todas no indexadas, mismos atributos)
    const names = ['position', 'normal', 'color', 'aKoi'] as const
    const sizes = { position: 3, normal: 3, color: 3, aKoi: 4 }
    for (const name of names) {
        const total = parts.reduce((s, g) => s + g.attributes[name].array.length, 0)
        const arr = new Float32Array(total)
        let off = 0
        for (const g of parts) { arr.set(g.attributes[name].array as Float32Array, off); off += g.attributes[name].array.length }
        merged.setAttribute(name, new THREE.BufferAttribute(arr, sizes[name]))
    }
    for (const g of parts) g.dispose()
    merged.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.1)
    return merged
}

export function makeKoiMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide })
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = PROPS_TIME
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec4 aKoi;')
            .replace('#include <beginnormal_vertex>', `
float kAng = aKoi.z + uTime * aKoi.y;
float kR = aKoi.x * (1.0 + 0.2 * sin(kAng * 2.0 + aKoi.z * 3.0));
vec3 kPos = vec3(sin(kAng) * kR, aKoi.w, cos(kAng) * kR * 0.88);
float kA2 = kAng + 0.03 * sign(aKoi.y);
float kR2 = aKoi.x * (1.0 + 0.2 * sin(kA2 * 2.0 + aKoi.z * 3.0));
vec2 kDir = normalize(vec2(sin(kA2) * kR2, cos(kA2) * kR2 * 0.88) - kPos.xz);
vec3 objectNormal = vec3(normal);
objectNormal = vec3(objectNormal.x * kDir.x - objectNormal.z * kDir.y, objectNormal.y, objectNormal.x * kDir.y + objectNormal.z * kDir.x);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif
`)
            .replace('#include <begin_vertex>', `
vec3 transformed = vec3(position);
float kTail = smoothstep(0.06, -0.2, transformed.x);
transformed.z += sin(uTime * 6.5 + aKoi.z * 5.0 + transformed.x * 13.0) * 0.03 * (0.2 + kTail);
transformed = vec3(transformed.x * kDir.x - transformed.z * kDir.y, transformed.y, transformed.x * kDir.y + transformed.z * kDir.x) + kPos;
`)
    }
    m.customProgramCacheKey = () => 'props-koi'
    return m
}
