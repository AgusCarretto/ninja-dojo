'use client'

// Bracero con fuego vivo: pieza central del dojo 3D.
// La llama (tamaño y color) refleja la racha diaria del usuario.

import { useEffect, useMemo, useRef } from 'react'
import type { JSX } from 'react'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { isTap } from './camera-math'
import type { FlamePalette } from './theme'

export interface Fire3DProps {
    intensity: number        // 0..1. 0 = apagado (solo brasas + humo), 1 = llamarada
    palette: FlamePalette    // colores; transicionan suave (~1s) al cambiar
    onTap?: () => void       // se llama al tocar el fuego o el bracero
}

// ---------- constantes ----------

const FLAME_BASE = 0.52      // altura de la base de la llama (sobre las brasas)
const TIME_WRAP = 3600       // envolvemos el tiempo para no perder precisión en GPU
const EMBER_COUNT = 110
const BURST_COUNT = 40
const SMOKE_COUNT = 14
const COAL_COUNT = 18

// Perfiles de torno [radio, altura]. Recorridos de abajo hacia arriba por fuera
// y de arriba hacia abajo por dentro, así las caras quedan hacia afuera.
const PEDESTAL_PROFILE: [number, number][] = [
    [0.0, 0.0], [0.4, 0.0], [0.4, 0.055], [0.355, 0.075], [0.355, 0.1],
    [0.27, 0.125], [0.245, 0.265], [0.3, 0.295], [0.31, 0.335], [0.0, 0.34],
]
// Multiplicador de color por punto del perfil (oclusión falsa / brillos)
const PEDESTAL_SHADE = [0.35, 0.4, 0.62, 0.72, 0.78, 0.8, 1.0, 1.05, 0.95, 0.7]

const BOWL_PROFILE: [number, number][] = [
    [0.0, 0.34], [0.15, 0.34], [0.19, 0.37], [0.17, 0.395], [0.27, 0.44],
    [0.365, 0.5], [0.4, 0.535], [0.425, 0.55], [0.41, 0.565], [0.44, 0.595],
    [0.48, 0.61], [0.48, 0.632], [0.445, 0.64], [0.41, 0.618], [0.34, 0.565],
    [0.2, 0.522], [0.0, 0.512],
]
const BOWL_SHADE = [0.35, 0.4, 0.55, 0.5, 0.7, 0.9, 1.0, 1.25, 0.95, 1.0, 1.15, 1.25, 1.2, 0.8, 0.55, 0.4, 0.35]

// Temporales reutilizables (sin asignaciones por frame)
const _camWorld = new THREE.Vector3()
const _camLocal = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _col = new THREE.Color()
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()

// Los shaders propios escriben el color tal cual (espacio de pantalla),
// así que guardamos los hex sin convertir a lineal.
function displayColor(hex: string, out: THREE.Color = new THREE.Color()): THREE.Color {
    return out.setStyle(hex, THREE.LinearSRGBColorSpace)
}
const DIM_RED = displayColor('#ff3412')

function smooth01(e0: number, e1: number, x: number): number {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1)
    return t * t * (3 - 2 * t)
}

// Envolvente del "fogonazo" al tocar: sube en 70ms y vuelve en ~0.6s
function tapEnvelope(age: number): number {
    if (age >= 0.8) return 0
    return smooth01(0, 0.07, age) * (1 - smooth01(0.07, 0.68, age))
}

// PRNG determinista (resultado estable entre renders)
function mulberry32(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

// ---------- GLSL ----------
// Sin líneas de precisión: three.js antepone la suya a ambas etapas.

// Ruido de valor con hash por permutación (exacto en float, no se degrada con el tiempo)
const NOISE_GLSL = /* glsl */ `
vec2 fxMod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float fxPermute(float x) { return mod((x * 34.0 + 1.0) * x, 289.0); }
float fxHash(vec2 i) {
    i = fxMod289(i);
    return fxPermute(fxPermute(i.x) + i.y) * (1.0 / 289.0);
}
float fxNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fxHash(i);
    float b = fxHash(i + vec2(1.0, 0.0));
    float c = fxHash(i + vec2(0.0, 1.0));
    float d = fxHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fxFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int k = 0; k < 4; k++) {
        v += amp * fxNoise(p);
        p = p * 2.0 + vec2(17.0, 31.0);
        amp *= 0.5;
    }
    return v * (1.0 / 0.9375);
}
`

const PLANE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FLAME_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAlpha;
uniform float uBoost;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
varying vec2 vUv;
${NOISE_GLSL}
// Una lengua de fuego: lagrima (base redonda, punta afilada) erosionada por ruido.
// Devuelve >0 dentro de la llama.
float fxTongue(float x, float y, float n, float hS, float wS) {
    float yy = y / hS;
    float roundBase = sqrt(clamp(yy / 0.17, 0.0, 1.0));
    float w = wS * roundBase * pow(max(1.0 - yy, 0.001), 0.52) + 0.0005;
    float shape = 1.0 - abs(x) / w;
    return shape - (1.0 - n) * (0.2 + 0.85 * yy) + 0.2;
}
void main() {
    float y = clamp(vUv.y, 0.0, 1.0);
    float t = uTime;

    // turbulencia que asciende (dos escalas)
    float nA = fxFbm(vec2(vUv.x * 2.4 + 3.0, y * 1.9 - t * 1.3));
    float nB = fxNoise(vec2(vUv.x * 5.2 - 7.0, y * 4.2 - t * 2.7));

    // desplazamiento lateral: mas fuerte arriba, mas un balanceo lento
    float x = vUv.x - 0.5;
    x += (nA - 0.5) * 0.3 * y;
    x += sin(t * 1.7 + y * 2.6) * 0.035 * y * y;

    // tres lenguas: central alta y dos laterales que se abren
    float n = nA * 0.6 + nB * 0.4;
    float nS = nA * 0.4 + nB * 0.6;
    float sway = sin(t * 2.3 + y * 3.0) * 0.03 * y;
    float fC = fxTongue(x, y, n, 1.0, 0.3);
    float fL = fxTongue(x + 0.13 + y * 0.06 - sway, y, nS, 0.68, 0.21);
    float fR = fxTongue(x - 0.13 - y * 0.06 + sway * 0.8, y, nS, 0.6, 0.2);
    float f = max(fC, max(fL, fR));
    float body = smoothstep(0.0, 0.25, f);

    // nucleo interior angosto y caliente en la parte baja
    float x2 = x + (nB - 0.5) * 0.05 * y;
    float w2 = 0.13 * sqrt(clamp(y / 0.12, 0.0, 1.0)) * pow(max(1.0 - y * 1.6, 0.001), 0.9) + 0.0005;
    float inner = 1.0 - abs(x2) / w2 - (1.0 - nA) * 0.5 * y;
    float coreAmt = smoothstep(0.0, 0.5, inner);

    // gradiente exterior -> cuerpo -> nucleo
    float heat = clamp(f, 0.0, 1.0) * (1.0 - 0.4 * y);
    vec3 col = mix(uOuter, uMid, smoothstep(0.15, 0.65, heat));
    col = mix(col, uCore, coreAmt * 0.85);
    float bright = 0.6 + 0.4 * smoothstep(0.1, 0.7, heat) + coreAmt * 0.25;

    float a = body * smoothstep(0.0, 0.09, y) * (1.0 - 0.6 * smoothstep(0.75, 1.0, y));
    a = clamp(a * uAlpha, 0.0, 1.0);
    gl_FragColor = vec4(col * bright * (1.0 + uBoost * 0.45), a);
}
`

// Halo / charco de luz: caída gaussiana analítica (sin textura)
const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r2 = dot(p, p);
    float g = max(exp(-r2 * 3.0) - 0.0498, 0.0) * 1.0524;
    gl_FragColor = vec4(uColor, clamp(g * uOpacity, 0.0, 1.0));
}
`

const COAL_VERT = /* glsl */ `
varying vec3 vPos;
varying float vUp;
varying float vSeed;
void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    float seed = 0.0;
    #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        n = mat3(instanceMatrix) * n;
        seed = instanceMatrix[3].x * 17.0 + instanceMatrix[3].z * 29.0;
    #endif
    vPos = p.xyz;
    vUp = normalize(n).y;
    vSeed = seed;
    gl_Position = projectionMatrix * modelViewMatrix * p;
}
`

const COAL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGlow;
uniform vec3 uMid;
uniform vec3 uOuter;
varying vec3 vPos;
varying float vUp;
varying float vSeed;
${NOISE_GLSL}
void main() {
    // grietas incandescentes que laten, cada brasa a su ritmo
    float n1 = fxNoise(vec2(vPos.x * 18.0 + vPos.y * 9.0 + vSeed, vPos.z * 18.0 - uTime * 0.4));
    float n2 = fxNoise(vec2(vPos.z * 34.0 - vSeed, vPos.x * 31.0 + vPos.y * 12.0 + uTime * 0.7));
    float pulse = 0.62 + 0.38 * sin(uTime * (1.2 + fract(vSeed * 0.13) * 0.9) + vSeed);
    float crack = smoothstep(0.3, 0.72, n1 * 0.65 + n2 * 0.35);
    float heat = clamp(crack * pulse * uGlow, 0.0, 1.2);
    float up = max(vUp, 0.0);
    vec3 ash = vec3(0.13, 0.1, 0.09) * (0.5 + 0.5 * up);
    vec3 col = ash + uOuter * heat * 1.4 + uMid * heat * heat * 0.9;
    // las caras inferiores reciben el resplandor del lecho de brasas
    col += uOuter * (1.0 - up) * 0.3 * uGlow * pulse;
    gl_FragColor = vec4(col, 1.0);
}
`

const EMBER_VERT = /* glsl */ `
attribute vec4 aSeed;
attribute vec2 aKind;
uniform float uTime;
uniform float uEmberTime;
uniform float uActive;
uniform float uRise;
uniform float uBurstAge;
uniform float uScale;
uniform vec3 uCore;
uniform vec3 uMid;
uniform vec3 uOuter;
varying vec3 vColor;
varying float vAlpha;
void main() {
    float ang = aSeed.x * 6.28318;
    vec3 pos = vec3(0.0);
    float life = 0.0;
    float alpha = 0.0;

    if (aKind.y < 0.5) {
        // brasa continua: nace en el carbon, sube con turbulencia y se apaga
        float speed = 0.45 + aSeed.z * 0.55;
        life = fract(uEmberTime * speed + aSeed.w);
        float h = life * uRise * (0.55 + 0.45 * aSeed.z);
        float r = sqrt(aSeed.y) * 0.28 * (1.0 - 0.45 * life);
        float sx = sin(uTime * 1.3 + aSeed.x * 23.0 + h * 3.1) * 0.13 + sin(uTime * 3.3 + aSeed.w * 17.0) * 0.035;
        float sz = cos(uTime * 1.1 + aSeed.y * 29.0 + h * 2.7) * 0.13 + cos(uTime * 2.9 + aSeed.z * 11.0) * 0.035;
        pos = vec3(cos(ang) * r + sx * life, 0.58 + h, sin(ang) * r + sz * life);
        alpha = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.5, 1.0, life));
        alpha *= clamp((uActive - aKind.x) * 20.0, 0.0, 1.0);
    } else {
        // rafaga al tocar: sale disparada con arrastre y flota hacia arriba
        float tt = uBurstAge * (0.8 + 0.4 * aSeed.z);
        life = clamp(tt / 1.25, 0.0, 1.0);
        float drag = (1.0 - exp(-3.0 * tt)) / 3.0;
        float spd = 0.9 + aSeed.y * 1.7;
        vec3 dir = vec3(cos(ang), 0.0, sin(ang));
        pos = vec3(0.0, 0.66, 0.0) + dir * spd * drag;
        pos.y += (1.5 + aSeed.z * 2.3) * drag + 0.3 * tt * tt;
        pos.x += sin(uTime * 4.0 + aSeed.w * 30.0) * 0.03 * life;
        alpha = (1.0 - smoothstep(0.35, 1.0, life)) * (1.0 - step(1.7, uBurstAge));
    }

    float tw = 0.72 + 0.28 * sin(uTime * (9.0 + aSeed.z * 14.0) + aSeed.x * 40.0);
    vAlpha = alpha * tw;
    vec3 c = mix(uCore, uMid, smoothstep(0.0, 0.3, life));
    vColor = mix(c, uOuter, smoothstep(0.3, 0.85, life));

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float size = (0.045 + aSeed.y * 0.045) * (1.0 - 0.5 * life);
    gl_PointSize = max(size * projectionMatrix[1][1] * uScale / max(-mv.z, 0.05), 1.0);
    gl_Position = projectionMatrix * mv;
    if (vAlpha < 0.003) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // fuera de pantalla
    }
}
`

const EMBER_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = clamp(length(p) * 2.0, 0.0, 1.0);
    float soft = (1.0 - d) * (1.0 - d);
    float hot = soft * soft;
    vec3 c = mix(vColor * 1.25, vec3(1.0, 0.97, 0.9), hot * 0.7);
    gl_FragColor = vec4(c, clamp(soft * vAlpha, 0.0, 1.0));
}
`

const SMOKE_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uScale;
uniform float uSmoke;
varying float vAlpha;
varying float vSeed;
void main() {
    float life = fract(uTime * (0.08 + aSeed.z * 0.06) + aSeed.w);
    float h = life * (0.9 + aSeed.y * 0.6);
    vec3 pos = vec3(
        (aSeed.x - 0.5) * 0.12 + sin(uTime * 0.7 + aSeed.x * 6.28 + h * 2.2) * 0.1 * h + h * h * 0.12,
        0.6 + h,
        (aSeed.y - 0.5) * 0.12 + cos(uTime * 0.6 + aSeed.y * 6.28 + h * 1.8) * 0.08 * h
    );
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    float size = 0.1 + life * 0.32;
    gl_PointSize = max(size * projectionMatrix[1][1] * uScale / max(-mv.z, 0.05), 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = uSmoke * smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.35, 1.0, life)) * 0.28;
    vSeed = aSeed.x;
}
`

const SMOKE_FRAG = /* glsl */ `
varying float vAlpha;
varying float vSeed;
void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = clamp(length(p) * 2.0, 0.0, 1.0);
    float a = 1.0 - smoothstep(0.15, 1.0, d);
    float lumps = 0.8 + 0.2 * sin(p.x * 11.0 + vSeed * 40.0) * sin(p.y * 9.0 - vSeed * 25.0);
    gl_FragColor = vec4(vec3(0.52, 0.5, 0.49), clamp(a * lumps * vAlpha, 0.0, 1.0));
}
`

// ---------- recursos (se crean una vez) ----------

function makeLathe(profile: [number, number][], shade: number[], segments: number): THREE.LatheGeometry {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y))
    const geo = new THREE.LatheGeometry(pts, segments, Math.PI / segments)
    const count = geo.attributes.position.count
    const colors = new Float32Array(count * 3)
    for (let v = 0; v < count; v++) {
        // los vértices del torno van en anillos de profile.length
        const k = shade[v % profile.length] ?? 1
        colors[v * 3] = k
        colors[v * 3 + 1] = k
        colors[v * 3 + 2] = k
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geo
}

function createFireResources() {
    const rand = mulberry32(20240611)

    // uniforms compartidos (mismo objeto en todos los materiales)
    const shared = {
        uTime: { value: 0 },
        uCore: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uOuter: { value: new THREE.Color() },
        uGlow: { value: 0.6 },
        uScale: { value: 400 },
    }

    // --- bracero ---
    const pedestalGeo = makeLathe(PEDESTAL_PROFILE, PEDESTAL_SHADE, 8)
    const bowlGeo = makeLathe(BOWL_PROFILE, BOWL_SHADE, 12)
    const stoneMat = new THREE.MeshStandardMaterial({
        color: '#5f5a63', roughness: 0.93, metalness: 0, flatShading: true, vertexColors: true,
    })
    const ironMat = new THREE.MeshStandardMaterial({
        color: '#4d423a', roughness: 0.5, metalness: 0.5, flatShading: true, vertexColors: true,
    })

    // --- brasas (instanciadas: 1 draw call) ---
    const coalGeo = new THREE.DodecahedronGeometry(0.06, 0)
    const coalMat = new THREE.ShaderMaterial({
        uniforms: { ...shared },
        vertexShader: COAL_VERT,
        fragmentShader: COAL_FRAG,
        toneMapped: false,
    })
    const coals = new THREE.InstancedMesh(coalGeo, coalMat, COAL_COUNT)
    for (let k = 0; k < COAL_COUNT; k++) {
        const a = rand() * Math.PI * 2
        const r = Math.sqrt(rand()) * 0.3
        const y = 0.525 + (1 - r / 0.3) * 0.05 + rand() * 0.02
        _p.set(Math.cos(a) * r, y, Math.sin(a) * r)
        _e.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI)
        _q.setFromEuler(_e)
        const sc = 0.75 + rand() * 0.6
        _s.set(sc * (0.9 + rand() * 0.3), sc * 0.75, sc * (0.9 + rand() * 0.3))
        _m.compose(_p, _q, _s)
        coals.setMatrixAt(k, _m)
    }
    coals.instanceMatrix.needsUpdate = true
    coals.computeBoundingSphere()

    // --- llama: plano con base en y=0, mirando a cámara en Y ---
    const flameGeo = new THREE.PlaneGeometry(1, 1, 1, 1)
    flameGeo.translate(0, 0.5, 0)
    const flameMat = new THREE.ShaderMaterial({
        uniforms: { ...shared, uAlpha: { value: 0 }, uBoost: { value: 0 } },
        vertexShader: PLANE_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
    })

    // --- halo y charco de luz en el piso ---
    const quadGeo = new THREE.PlaneGeometry(1, 1, 1, 1)
    const makeGlowMat = () => new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 } },
        vertexShader: PLANE_VERT,
        fragmentShader: GLOW_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
    })
    const haloMat = makeGlowMat()
    const floorMat = makeGlowMat()

    // --- brasas que vuelan (continuas + ráfaga al tocar) ---
    const total = EMBER_COUNT + BURST_COUNT
    const emberGeo = new THREE.BufferGeometry()
    const emberSeed = new Float32Array(total * 4)
    const emberKind = new Float32Array(total * 2)
    for (let k = 0; k < total; k++) {
        for (let c = 0; c < 4; c++) emberSeed[k * 4 + c] = rand()
        emberKind[k * 2] = k < EMBER_COUNT ? 0.02 + rand() * 0.97 : 0
        emberKind[k * 2 + 1] = k < EMBER_COUNT ? 0 : 1
    }
    // la posición real se calcula en el shader
    emberGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3))
    emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(emberSeed, 4))
    emberGeo.setAttribute('aKind', new THREE.BufferAttribute(emberKind, 2))
    const emberMat = new THREE.ShaderMaterial({
        uniforms: {
            ...shared,
            uEmberTime: { value: 0 },
            uActive: { value: 0 },
            uRise: { value: 1 },
            uBurstAge: { value: 99 },
        },
        vertexShader: EMBER_VERT,
        fragmentShader: EMBER_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
    })

    // --- humo (solo con el fuego apagado) ---
    const smokeGeo = new THREE.BufferGeometry()
    const smokeSeed = new Float32Array(SMOKE_COUNT * 4)
    for (let k = 0; k < SMOKE_COUNT; k++) {
        smokeSeed[k * 4] = rand()
        smokeSeed[k * 4 + 1] = rand()
        smokeSeed[k * 4 + 2] = rand()
        smokeSeed[k * 4 + 3] = k / SMOKE_COUNT + rand() * 0.04
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SMOKE_COUNT * 3), 3))
    smokeGeo.setAttribute('aSeed', new THREE.BufferAttribute(smokeSeed, 4))
    const smokeMat = new THREE.ShaderMaterial({
        uniforms: { ...shared, uSmoke: { value: 0 } },
        vertexShader: SMOKE_VERT,
        fragmentShader: SMOKE_FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
    })

    // --- zona táctil invisible (opacity 0: visible=false no recibe eventos) ---
    const hitGeo = new THREE.CylinderGeometry(0.55, 0.55, 1, 10, 1)
    hitGeo.translate(0, 0.5, 0)
    const hitMat = new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
    })

    return {
        pedestalGeo, bowlGeo, stoneMat, ironMat,
        coals,
        flameGeo, flameMat,
        quadGeo, haloMat, floorMat,
        emberGeo, emberMat,
        smokeGeo, smokeMat,
        hitGeo, hitMat,
        geometries: [pedestalGeo, bowlGeo, coalGeo, flameGeo, quadGeo, emberGeo, smokeGeo, hitGeo],
        materials: [stoneMat, ironMat, coalMat, flameMat, haloMat, floorMat, emberMat, smokeMat, hitMat],
    }
}

type FireResources = ReturnType<typeof createFireResources>

function disposeFireResources(res: FireResources): void {
    res.geometries.forEach(g => g.dispose())
    res.materials.forEach(m => m.dispose())
    res.coals.dispose()
}

// Estado mutable de la simulación (vive en un ref, nunca dispara renders)
interface FireSim {
    ready: boolean
    time: number
    emberTime: number
    tapAge: number
    intensity: number
    core: THREE.Color
    mid: THREE.Color
    outer: THREE.Color
    light: THREE.Color
}

function createSim(): FireSim {
    return {
        ready: false,
        time: 0,
        emberTime: 0,
        tapAge: 99,
        intensity: 0,
        core: new THREE.Color(),
        mid: new THREE.Color(),
        outer: new THREE.Color(),
        light: new THREE.Color(),
    }
}

function uniformsOf(obj: THREE.Mesh | THREE.Points): Record<string, THREE.IUniform> {
    return (obj.material as THREE.ShaderMaterial).uniforms
}

// ---------- componente ----------

export default function Fire3D({ intensity, palette, onTap }: Fire3DProps): JSX.Element {
    const res = useMemo(() => createFireResources(), [])
    useEffect(() => () => disposeFireResources(res), [res])

    // colores destino (espacio de pantalla); se interpolan en useFrame
    const targets = useMemo(() => ({
        core: displayColor(palette.core),
        mid: displayColor(palette.mid),
        outer: displayColor(palette.outer),
        light: displayColor(palette.light),
    }), [palette.core, palette.mid, palette.outer, palette.light])

    const sim = useRef<FireSim | null>(null)
    const hovered = useRef(false)

    const rootRef = useRef<THREE.Group>(null)
    const flameGroupRef = useRef<THREE.Group>(null)
    const flameRef = useRef<THREE.Mesh>(null)
    const haloRef = useRef<THREE.Mesh>(null)
    const floorRef = useRef<THREE.Mesh>(null)
    const embersRef = useRef<THREE.Points>(null)
    const smokeRef = useRef<THREE.Points>(null)
    const lightRef = useRef<THREE.PointLight>(null)
    const hitRef = useRef<THREE.Mesh>(null)

    // al desmontar, no dejar el cursor en "pointer"
    useEffect(() => {
        const h = hovered
        return () => {
            if (h.current) document.body.style.cursor = 'auto'
        }
    }, [])

    useFrame((state, rawDelta) => {
        const root = rootRef.current
        const flameGroup = flameGroupRef.current
        const flame = flameRef.current
        const halo = haloRef.current
        const floor = floorRef.current
        const embers = embersRef.current
        const smoke = smokeRef.current
        const light = lightRef.current
        const hit = hitRef.current
        if (!root || !flameGroup || !flame || !halo || !floor || !embers || !smoke || !light || !hit) return

        if (!sim.current) sim.current = createSim()
        const s = sim.current
        const dt = Math.min(Math.max(rawDelta, 0), 0.1)
        s.time = (s.time + dt) % TIME_WRAP
        s.tapAge = Math.min(s.tapAge + dt, 99)

        // --- transición suave de intensidad y colores (~1s) ---
        const target = Number.isFinite(intensity) ? Math.min(Math.max(intensity, 0), 1) : 0
        if (!s.ready) {
            s.intensity = target
            s.core.copy(targets.core)
            s.mid.copy(targets.mid)
            s.outer.copy(targets.outer)
            s.light.copy(targets.light)
            s.ready = true
        } else {
            s.intensity += (target - s.intensity) * (1 - Math.exp(-dt * 2.4))
            const kc = 1 - Math.exp(-dt * 3.2)
            s.core.lerp(targets.core, kc)
            s.mid.lerp(targets.mid, kc)
            s.outer.lerp(targets.outer, kc)
            s.light.lerp(targets.light, kc)
        }

        const t = s.time
        const i = s.intensity
        const env = tapEnvelope(s.tapAge)
        // rebote amortiguado tras el toque (squash & stretch)
        const wob = s.tapAge < 1.2 ? Math.sin(s.tapAge * 18) * Math.exp(-s.tapAge * 4.5) * 0.08 : 0
        const flick = 1
            + 0.07 * Math.sin(t * 7.3)
            + 0.05 * Math.sin(t * 12.7 + 1.3)
            + 0.04 * Math.sin(t * 23.1 + 0.7)
            + 0.03 * Math.sin(t * 3.1 + 2.2)

        // --- llama ---
        const fi = Math.max(i, 0.22 * env) // tocar el fuego apagado aviva las brasas un instante
        const flameVis = smooth01(0.015, 0.14, fi)
        const breathe = 1 + 0.045 * Math.sin(t * 5.3) + 0.03 * Math.sin(t * 8.9 + 1.7)
        const flameH = Math.max((0.08 + 1.52 * fi) * breathe * (1 + 0.4 * env + wob), 0.01)
        const flameW = Math.max((0.48 + 0.56 * fi) * (1 + 0.12 * env - 0.5 * wob), 0.01)

        // cámara en espacio local: la llama gira solo en Y para mirarla
        state.camera.getWorldPosition(_camWorld)
        _camLocal.copy(_camWorld)
        root.worldToLocal(_camLocal)
        flameGroup.rotation.y = Math.atan2(_camLocal.x, _camLocal.z)
        flameGroup.scale.set(flameW, flameH, 1)
        flame.visible = flameVis > 0.002

        const fu = uniformsOf(flame)
        fu.uTime.value = t
        fu.uCore.value.copy(s.core)
        fu.uMid.value.copy(s.mid)
        fu.uOuter.value.copy(s.outer)
        fu.uGlow.value = (0.6 + 0.4 * i) * (1 + 0.6 * env)
        fu.uScale.value = 0.5 * state.size.height * state.viewport.dpr
        fu.uAlpha.value = flameVis
        fu.uBoost.value = env

        // --- halo: billboard completo, adelantado hacia la cámara ---
        const hy = FLAME_BASE + 0.05 + flameH * 0.38
        _dir.set(_camLocal.x, _camLocal.y - hy, _camLocal.z).normalize()
        halo.position.set(_dir.x * 0.3, hy + _dir.y * 0.3, _dir.z * 0.3)
        halo.lookAt(_camWorld)
        const haloSize = (0.75 + 1.9 * fi) * (1 + 0.25 * env)
        halo.scale.set(haloSize, haloSize * 1.15, 1)
        const hu = uniformsOf(halo)
        hu.uColor.value.copy(s.outer).lerp(s.mid, smooth01(0, 0.3, i))
        hu.uOpacity.value = (0.22 + 0.33 * smooth01(0, 0.5, fi)) * flick * (1 + 0.4 * env)

        // --- color de luz: rojo tenue si está apagado ---
        _col.copy(DIM_RED).lerp(s.light, smooth01(0, 0.3, i))

        // charco de luz cálida sobre la tarima
        const pu = uniformsOf(floor)
        pu.uColor.value.copy(_col)
        pu.uOpacity.value = (0.12 + 0.2 * i) * flick * (1 + 0.5 * env)
        const pool = 1.7 + 0.9 * i
        floor.scale.set(pool, pool, 1)

        // --- luz puntual (sin sombras) ---
        light.color.copy(_col).convertSRGBToLinear()
        light.intensity = (0.9 + 15 * Math.pow(i, 0.9)) * flick * (1 + 0.9 * env)
        light.position.set(Math.sin(t * 2.3) * 0.04, 0.95 + 0.35 * i, Math.cos(t * 1.9) * 0.04)

        // --- brasas voladoras ---
        s.emberTime = (s.emberTime + dt * (0.5 + 0.9 * i + 0.8 * env)) % TIME_WRAP
        const eu = uniformsOf(embers)
        eu.uEmberTime.value = s.emberTime
        eu.uActive.value = Math.pow(i, 0.85)
        eu.uRise.value = 0.75 + 1.55 * i
        eu.uBurstAge.value = s.tapAge

        // --- humo: solo cuando el fuego se apaga ---
        const smokeAmt = 1 - smooth01(0, 0.18, i)
        smoke.visible = smokeAmt > 0.01
        uniformsOf(smoke).uSmoke.value = smokeAmt

        // --- zona táctil acompaña la altura de la llama ---
        hit.scale.set(1, Math.max(0.85, FLAME_BASE + flameH + 0.1), 1)
    })

    // al soltar y solo si fue un toque: arrastrar sobre el fuego mueve la cámara
    const handleClick = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (!isTap(e.delta)) return
        if (sim.current) sim.current.tapAge = 0
        onTap?.()
    }
    const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation()
        hovered.current = true
        document.body.style.cursor = 'pointer'
    }
    const handlePointerOut = () => {
        hovered.current = false
        document.body.style.cursor = 'auto'
    }

    return (
        <group ref={rootRef}>
            {/* bracero */}
            <mesh geometry={res.pedestalGeo} material={res.stoneMat} castShadow receiveShadow />
            <mesh geometry={res.bowlGeo} material={res.ironMat} castShadow receiveShadow />
            <primitive object={res.coals} />

            {/* luz cálida en el piso */}
            <mesh
                ref={floorRef}
                geometry={res.quadGeo}
                material={res.floorMat}
                rotation-x={-Math.PI / 2}
                position-y={0.012}
                renderOrder={1}
            />

            {/* halo detrás de la llama */}
            <mesh ref={haloRef} geometry={res.quadGeo} material={res.haloMat} renderOrder={2} />

            {/* llama */}
            <group ref={flameGroupRef} position-y={FLAME_BASE}>
                <mesh ref={flameRef} geometry={res.flameGeo} material={res.flameMat} renderOrder={3} />
            </group>

            {/* brasas y humo */}
            <points ref={embersRef} geometry={res.emberGeo} material={res.emberMat} frustumCulled={false} renderOrder={4} />
            <points ref={smokeRef} geometry={res.smokeGeo} material={res.smokeMat} frustumCulled={false} renderOrder={5} />

            <pointLight ref={lightRef} position={[0, 1, 0]} distance={9} decay={1.6} intensity={1} castShadow={false} />

            {/* zona táctil */}
            <mesh
                ref={hitRef}
                geometry={res.hitGeo}
                material={res.hitMat}
                onClick={handleClick}
                onPointerOver={handlePointerOver}
                onPointerOut={handlePointerOut}
            />
        </group>
    )
}
