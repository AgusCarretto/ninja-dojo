'use client'
// Miniaturas 3D de los objetos de decoración, generadas en el navegador.
//
// Un solo root de R3F fuera de pantalla (un canvas suelto, un único contexto WebGL)
// dibuja los modelos de a uno desde una cola: monta el modelo sobre un pedestal de
// isla, espera a que React lo confirme (useLayoutEffect), lo encuadra en 3/4, lo
// renderiza a mano y guarda la imagen. Cuando la cola queda vacía el root se libera.
//
// Cache: memoria (siempre) + sessionStorage en producción, con la clave versionada
// por THUMB_VERSION. En desarrollo solo memoria: recargar la página muestra los
// cambios de los modelos al instante. Subí THUMB_VERSION si cambia el estudio.
//
// También exporta las piezas del estudio (luces, pedestal, encuadre) para la vista
// previa 3D en vivo de la tienda, así miniatura y vista previa se ven iguales.

import {
    Component, Suspense, useEffect, useLayoutEffect, useRef, useSyncExternalStore,
    type ReactNode, type RefObject,
} from 'react'
import { advance, createRoot, extend, useThree, type ReconcilerRoot, type RootState } from '@react-three/fiber'
import * as THREE from 'three'
import { DECOR_BY_ID } from '@/lib/constants/decor'
import { DECOR_MODELS } from './index'
import { PET_MODELS } from '../pets'
import { PET_BY_ID } from '@/lib/constants/pets'
import { MeshBuilder, jitterGeo, prismGeo, tint } from '../props-kit'
import { getSoftTexture, makeRandom } from '../textures'

export const THUMB_VERSION = '1'
// objetos de la isla y mascotas (sentadas) pasan por el mismo estudio
const STUDIO_MODELS = { ...DECOR_MODELS, ...PET_MODELS }
const PET_FOOTPRINT = 0.22
const THUMB_PX = 320
const IS_PROD = process.env.NODE_ENV === 'production'
const STORAGE_PREFIX = `decor-thumb:v${THUMB_VERSION}:`
const JOB_TIMEOUT_MS = 8000        // un modelo que no confirma en este tiempo cae al emoji
const IDLE_DISPOSE_MS = 3500       // cola vacía: liberar el contexto WebGL
const POSE_TIME = 1.35             // instante de la animación propia del modelo que se fotografía

// =====================================================================
// Estudio: vista, luces, pedestal y encuadre (compartido con la vista previa en vivo)
// =====================================================================

export const STUDIO_VIEW = { azimuth: 0.62, elevation: 0.36, fov: 30 } // rad, rad, grados
export const STUDIO_EXPOSURE = 1.08

// Radio del pedestal: un poco más que la huella del catálogo
export function pedestalRadius(id: string): number {
    const r = DECOR_BY_ID[id]?.radius ?? (PET_BY_ID[id] ? PET_FOOTPRINT : 0.4)
    return Math.max(0.42, r * 1.22 + 0.12)
}

function footprint(id: string): number {
    return DECOR_BY_ID[id]?.radius ?? (PET_BY_ID[id] ? PET_FOOTPRINT : 0.4)
}

function pedestalDims(R: number) {
    const cap = 0.05 + R * 0.05      // capa de pasto
    const soil = 0.05 + R * 0.12     // tierra
    const rock = R * 0.52            // roca colgando (isla flotante)
    return { cap, soil, rock, depth: cap + soil + rock }
}

const _hash = (a: number) => {
    const s = Math.sin(a * 127.1) * 43758.5453
    return s - Math.floor(s)
}

// Trozo de isla flotante: pasto arriba (y = 0), tierra y roca facetada colgando.
// Geometría cacheada por tamaño; una sola draw call.
const pedestalCache = new Map<string, THREE.BufferGeometry>()
function getPedestalGeometry(R: number, r: number): THREE.BufferGeometry {
    const key = `${R.toFixed(3)}|${r.toFixed(3)}`
    const hit = pedestalCache.get(key)
    if (hit) return hit
    const rand = makeRandom(5309 + Math.round(R * 1000))
    const { cap, soil, rock } = pedestalDims(R)
    const grass = new THREE.Color('#7fae57')
    const grassSide = tint('#7fae57', -0.12, -0.05)
    const grassLip = tint('#6a9a48', -0.06)
    const soilC = new THREE.Color('#7a5235')
    const rockC = new THREE.Color('#6f6579')
    const B = new MeshBuilder(rand)

    // pasto (tapa plana: el modelo apoya exacto en y = 0)
    B.add(prismGeo(rand, R, R * 0.985, cap, 30, R * 0.012, 0), null, {
        pos: [0, -cap / 2, 0], jitter: 0.06,
        face: (_cy, _nx, ny) => (ny > 0.5 ? grass : grassSide),
    })
    // labio de pasto que cae sobre la tierra
    B.add(prismGeo(rand, R * 1.012, R * 0.93, cap * 0.9, 30, R * 0.018, cap * 0.18), grassLip, {
        pos: [0, -cap * 1.15, 0], jitter: 0.08,
    })
    // tierra
    B.add(prismGeo(rand, R * 0.95, R * 0.8, soil, 16, R * 0.025, 0.006), soilC, {
        pos: [0, -cap - soil / 2 - cap * 0.25, 0], jitter: 0.1,
    })
    // roca que cuelga, con la punta hacia abajo
    B.add(jitterGeo(new THREE.CylinderGeometry(R * 0.8, R * 0.07, rock, 9, 2), rand, R * 0.06, R * 0.035), null, {
        pos: [0, -cap - soil - rock / 2 - cap * 0.25, 0], jitter: 0.08,
        face: (cy, nx, ny, nz) => tint(rockC, (ny < -0.4 ? -0.07 : 0.02) + (_hash(cy * 7 + nx * 3 + nz) - 0.5) * 0.06),
    })
    // matas de pasto y piedritas sobre el borde (fuera de la huella del modelo)
    const inner = Math.min(r + 0.05, R - 0.08)
    const band = Math.max(R - 0.05 - inner, 0.02)
    const tufts = [-0.35, 0.55, 1.6, 2.5, 3.5, 4.4, 5.4]
    tufts.forEach((a, i) => {
        const d = inner + band * (0.35 + _hash(i + 1) * 0.55)
        const x = Math.sin(a) * d, z = Math.cos(a) * d
        const n = 2 + (i % 2)
        for (let k = 0; k < n; k++) {
            const h = 0.06 + _hash(i * 3 + k) * 0.05
            B.add(new THREE.ConeGeometry(0.022, h, 4), tint('#8cc35e', (_hash(k + i) - 0.5) * 0.1), {
                pos: [x + (k - 0.5) * 0.03, h / 2, z + (_hash(k * 7 + i) - 0.5) * 0.03],
                rot: [(_hash(i + k * 5) - 0.5) * 0.5, a, (_hash(i * 9 + k) - 0.5) * 0.5],
                jitter: 0.08,
            })
        }
    })
    ;[1.1, 3.0, 4.9].forEach((a, i) => {
        const d = inner + band * 0.55
        const s = 0.028 + _hash(i + 11) * 0.02
        B.add(new THREE.IcosahedronGeometry(1, 0), tint('#a59fae', (_hash(i + 3) - 0.5) * 0.1), {
            pos: [Math.sin(a) * d, s * 0.35, Math.cos(a) * d], scale: [s * 1.3, s * 0.8, s], jitter: 0.06,
        })
    })

    const geo = B.build()!
    pedestalCache.set(key, geo)
    return geo
}

let pedestalMat: THREE.MeshStandardMaterial | null = null
function getPedestalMaterial() {
    if (!pedestalMat) pedestalMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })
    return pedestalMat
}

let blobMat: THREE.MeshBasicMaterial | null = null
let blobGeo: THREE.PlaneGeometry | null = null
function getBlob() {
    if (!blobMat) {
        blobMat = new THREE.MeshBasicMaterial({
            map: getSoftTexture(), color: '#000000', transparent: true, opacity: 0.5,
            depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        })
        blobGeo = new THREE.PlaneGeometry(1, 1)
    }
    return { mat: blobMat, geo: blobGeo! }
}

export function Pedestal({ id }: { id: string }) {
    const geo = getPedestalGeometry(pedestalRadius(id), footprint(id))
    return <mesh geometry={geo} material={getPedestalMaterial()} receiveShadow dispose={null} />
}

// Sombra de contacto suave bajo el modelo (además de la sombra real de la luz principal)
export function ContactShadow({ id }: { id: string }) {
    const { mat, geo } = getBlob()
    const s = footprint(id) * 2.7
    return <mesh geometry={geo} material={mat} rotation-x={-Math.PI / 2} position-y={0.004} scale={[s, s, 1]} renderOrder={1} dispose={null} />
}

function fitShadowCamera(light: THREE.DirectionalLight, s: number) {
    const cam = light.shadow.camera
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s
    cam.near = 0.5; cam.far = 20
    cam.updateProjectionMatrix()
}

// Luz de estudio: principal cálida con sombra, contraluz frío y hemisférica
export function StudioLights({ id }: { id: string }) {
    const key = useRef<THREE.DirectionalLight>(null)
    const R = pedestalRadius(id)
    // la cámara de sombra abarca el pedestal y objetos de hasta ~2.5 m
    useLayoutEffect(() => {
        const light = key.current
        if (light) fitShadowCamera(light, R + 1.4)
    }, [R])
    return (
        <>
            <hemisphereLight args={['#dfe9ff', '#4b3626', 0.95]} />
            <ambientLight intensity={0.16} />
            <directionalLight
                ref={key}
                position={[-3.1, 5.6, 4.2]}
                color="#ffd8a8"
                intensity={2.5}
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-bias={-0.0004}
                shadow-normalBias={0.02}
                shadow-radius={3}
            />
            <directionalLight position={[3.2, 2.6, -4.4]} color="#86b6ff" intensity={2.3} />
            <directionalLight position={[4.2, 1.4, 3.2]} color="#ffeede" intensity={0.4} />
        </>
    )
}

// Escena completa del estudio para un objeto (lo usa la miniatura)
export function DecorStage({ id, modelRef }: { id: string; modelRef?: RefObject<THREE.Group | null> }) {
    const Model = STUDIO_MODELS[id]
    return (
        <>
            <StudioLights id={id} />
            <group dispose={null}>
                <Pedestal id={id} />
                <ContactShadow id={id} />
                <group ref={modelRef}>{Model ? <Model /> : null}</group>
            </group>
        </>
    )
}

// ---------- encuadre ----------

const _box = new THREE.Box3()
const _tmp = new THREE.Box3()

// Caja del modelo: solo mallas visibles (sin halos aditivos ni sprites)
function measureModel(root: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
    out.makeEmpty()
    root.updateWorldMatrix(true, true)
    root.traverseVisible((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh || !m.geometry) return
        const mat = m.material as THREE.Material | THREE.Material[]
        if (!Array.isArray(mat) && mat?.blending === THREE.AdditiveBlending) return
        const inst = o as THREE.InstancedMesh
        if (inst.isInstancedMesh) {
            inst.computeBoundingBox()
            if (inst.boundingBox) out.union(_tmp.copy(inst.boundingBox).applyMatrix4(inst.matrixWorld))
            return
        }
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        out.union(_tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld))
    })
    return out
}

// Puntos que tienen que entrar en cuadro: modelo + pedestal.
// turntable = el objeto gira (vista previa): se usa un cilindro que lo envuelve en cualquier ángulo.
export function studioFramingPoints(model: THREE.Object3D, id: string, turntable = false): THREE.Vector3[] {
    const R = pedestalRadius(id)
    const { cap, soil, depth } = pedestalDims(R)
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        pts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R))
        pts.push(new THREE.Vector3(Math.cos(a) * R * 0.9, -cap - soil, Math.sin(a) * R * 0.9))
    }
    pts.push(new THREE.Vector3(0, -depth, 0))
    const box = measureModel(model, _box)
    if (box.isEmpty()) return pts
    if (turntable) {
        let rc = 0
        for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) rc = Math.max(rc, Math.hypot(x, z))
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2
            pts.push(new THREE.Vector3(Math.cos(a) * rc, box.min.y, Math.sin(a) * rc))
            pts.push(new THREE.Vector3(Math.cos(a) * rc, box.max.y, Math.sin(a) * rc))
        }
    } else {
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
            pts.push(new THREE.Vector3(x, y, z))
        }
    }
    return pts
}

const _back = new THREE.Vector3()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _q = new THREE.Vector3()
const _center = new THREE.Vector3()
const Y_UP = new THREE.Vector3(0, 1, 0)

// Ubica la cámara en la vista de estudio a la distancia justa para que todo entre (y centrado)
export function fitStudioCamera(
    camera: THREE.PerspectiveCamera, pts: THREE.Vector3[], view = STUDIO_VIEW, margin = 1.04,
) {
    const { azimuth: az, elevation: el } = view
    _back.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    _right.copy(Y_UP).cross(_back).normalize()
    _up.copy(_back).cross(_right).normalize()
    camera.fov = view.fov
    const tanV = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) / margin
    const tanH = tanV * (camera.aspect || 1)

    _box.makeEmpty()
    for (const p of pts) _box.expandByPoint(p)
    _box.getCenter(_center)

    const distance = () => {
        let d = 0
        for (const p of pts) {
            _q.subVectors(p, _center)
            const z = _q.dot(_back)
            d = Math.max(d, z + Math.abs(_q.dot(_right)) / tanH, z + Math.abs(_q.dot(_up)) / tanV)
        }
        return d
    }
    let d = distance()
    for (let iter = 0; iter < 3; iter++) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        for (const p of pts) {
            _q.subVectors(p, _center)
            const depth = Math.max(d - _q.dot(_back), 1e-3)
            const sx = _q.dot(_right) / depth, sy = _q.dot(_up) / depth
            minX = Math.min(minX, sx); maxX = Math.max(maxX, sx)
            minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
        }
        _center.addScaledVector(_right, ((minX + maxX) / 2) * d).addScaledVector(_up, ((minY + maxY) / 2) * d)
        d = distance()
    }
    camera.position.copy(_center).addScaledVector(_back, d)
    camera.up.copy(Y_UP)
    camera.lookAt(_center)
    camera.near = Math.max(0.02, d * 0.02)
    camera.far = d * 8
    camera.updateProjectionMatrix()
}

// =====================================================================
// Cache + cola
// =====================================================================

const FAILED = 'failed'
const entries = new Map<string, string>()   // id -> dataURL | FAILED
const listeners = new Set<() => void>()
const queue: string[] = []
const attempts = new Map<string, number>()

function subscribe(fn: () => void) {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
}

function notify() {
    listeners.forEach(fn => fn())
}

function readEntry(id: string): string | null {
    const hit = entries.get(id)
    if (hit) return hit
    if (IS_PROD) {
        try {
            const stored = window.sessionStorage.getItem(STORAGE_PREFIX + id)
            if (stored) { entries.set(id, stored); return stored }
        } catch { /* sin storage (modo privado) */ }
    }
    return null
}

function setEntry(id: string, value: string) {
    entries.set(id, value)
    if (IS_PROD && value !== FAILED) {
        try { window.sessionStorage.setItem(STORAGE_PREFIX + id, value) } catch { /* lleno: queda en memoria */ }
    }
    queueMicrotask(notify)
}

function requestThumb(id: string) {
    if (readEntry(id) || queue.includes(id) || current === id) return
    if (!STUDIO_MODELS[id] || webglUnavailable) { setEntry(id, FAILED); return }
    queue.push(id)
    schedulePump()
}

// ---------- renderer compartido ----------

type ThumbRoot = ReconcilerRoot<HTMLCanvasElement>
let root: ThumbRoot | null = null
let rootPromise: Promise<ThumbRoot | null> | null = null
let webglUnavailable = false
let current: string | null = null
let pumpScheduled = false
let watchdog: ReturnType<typeof setTimeout> | undefined
let disposeTimer: ReturnType<typeof setTimeout> | undefined

function getRoot(): Promise<ThumbRoot | null> {
    if (webglUnavailable) return Promise.resolve(null)
    if (rootPromise) return rootPromise
    rootPromise = (async () => {
        try {
            // <Canvas> registra el catálogo de three al montarse; un root suelto lo hace a mano
            extend(THREE as unknown as Parameters<typeof extend>[0])
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = THUMB_PX
            const r = createRoot(canvas)
            await r.configure({
                gl: { alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' },
                size: { width: THUMB_PX, height: THUMB_PX, top: 0, left: 0 },
                dpr: 1,
                frameloop: 'never',
                shadows: 'percentage',
                camera: { fov: STUDIO_VIEW.fov, near: 0.05, far: 80, position: [0, 1, 5] },
            })
            // si el sistema nos quita el contexto, se rearma en el próximo trabajo
            canvas.addEventListener('webglcontextlost', () => { if (root === r) dropRoot() })
            root = r
            return r
        } catch {
            webglUnavailable = true
            rootPromise = null
            return null
        }
    })()
    return rootPromise
}

function dropRoot() {
    const r = root
    root = null
    rootPromise = null
    try { r?.unmount() } catch { /* ya liberado */ }
}

function scheduleDispose() {
    clearTimeout(disposeTimer)
    disposeTimer = setTimeout(() => {
        if (!current && !queue.length) dropRoot()
    }, IDLE_DISPOSE_MS)
}

function schedulePump() {
    if (pumpScheduled || current) return
    pumpScheduled = true
    const run = () => { pumpScheduled = false; void pump() }
    // entre cuadros libres: el scroll de la tienda no se traba mientras se generan
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 150 })
    else setTimeout(run, 16)
}

async function pump() {
    if (current) return
    const id = queue.shift()
    if (!id) { scheduleDispose(); return }
    clearTimeout(disposeTimer)
    current = id
    const r = await getRoot()
    if (!r) {
        // sin WebGL: todo cae al emoji
        current = null
        setEntry(id, FAILED)
        queue.splice(0).forEach(q => setEntry(q, FAILED))
        return
    }
    watchdog = setTimeout(() => finish(id, null), JOB_TIMEOUT_MS)
    try {
        r.render(
            <JobBoundary key={id} onError={() => finish(id, null)}>
                <Suspense fallback={null}>
                    <ThumbJob id={id} onDone={url => finish(id, url)} />
                </Suspense>
            </JobBoundary>,
        )
    } catch {
        finish(id, null)
    }
}

function finish(id: string, url: string | null) {
    if (current !== id) return
    clearTimeout(watchdog)
    current = null
    if (url) {
        setEntry(id, url)
    } else {
        const n = (attempts.get(id) ?? 0) + 1
        attempts.set(id, n)
        if (n < 2 && !webglUnavailable) queue.push(id)   // un reintento (contexto perdido, etc.)
        else setEntry(id, FAILED)
    }
    schedulePump()
}

// Fotografía el escenario ya montado. Fuera del componente: toca el reloj y la cámara del root.
function captureThumb(state: RootState, id: string, model: THREE.Object3D | null): string | null {
    if (!model) return null
    try {
        const gl = state.gl
        gl.toneMappingExposure = STUDIO_EXPOSURE
        // un cuadro de la animación propia del modelo (vaivén, brillo) en un instante fijo
        if (!state.clock.running) state.clock.start()
        state.clock.elapsedTime = POSE_TIME - 1 / 60
        advance(POSE_TIME, false, state)
        const cam = state.camera as THREE.PerspectiveCamera
        cam.aspect = 1
        fitStudioCamera(cam, studioFramingPoints(model, id))
        gl.render(state.scene, cam)
        const url = gl.domElement.toDataURL('image/webp', 0.92)
        return url.length > 64 ? url : null
    } catch {
        return null
    }
}

function ThumbJob({ id, onDone }: { id: string; onDone: (url: string | null) => void }) {
    const get = useThree(s => s.get)
    const model = useRef<THREE.Group>(null)
    // los hijos ya confirmaron (modelo montado, useFrame suscripto): sacar la foto
    useLayoutEffect(() => {
        onDone(captureThumb(get(), id, model.current))
    }, [get, id, onDone])
    return <DecorStage id={id} modelRef={model} />
}

class JobBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
    state = { failed: false }
    static getDerivedStateFromError() { return { failed: true } }
    componentDidCatch() { this.props.onError() }
    render() { return this.state.failed ? null : this.props.children }
}

// =====================================================================
// API pública
// =====================================================================

function useThumbEntry(id: string): string | null {
    const entry = useSyncExternalStore(subscribe, () => readEntry(id), () => null)
    useEffect(() => { requestThumb(id) }, [id])
    return entry
}

// dataURL de la miniatura (null mientras se genera o si no hay WebGL)
export function useDecorThumbnail(id: string): string | null {
    const entry = useThumbEntry(id)
    return entry && entry !== FAILED ? entry : null
}

const THUMB_CSS = `
@keyframes dthumb-shimmer { from { transform: translateX(-110%) } to { transform: translateX(110%) } }
@keyframes dthumb-in { from { opacity: 0; transform: translateY(6px) scale(.94) } to { opacity: 1; transform: none } }
.dthumb-shimmer::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, rgba(255,255,255,.13) 50%, transparent 80%); animation: dthumb-shimmer 1.3s ease-in-out infinite; }
.dthumb-in { animation: dthumb-in .45s cubic-bezier(.2,.9,.3,1.2) both; }
@media (prefers-reduced-motion: reduce) { .dthumb-shimmer::after, .dthumb-in { animation: none } }
`

// Silueta "fantasma" (pedestal + objeto) que brilla mientras se genera la miniatura
export function DecorThumbSkeleton({ className = '' }: { className?: string }) {
    return (
        <div className={`absolute inset-0 ${className}`} aria-hidden>
            <style href="decor-thumb-fx" precedence="default">{THUMB_CSS}</style>
            <div className="dthumb-shimmer absolute left-1/2 top-[18%] h-[50%] w-[34%] -translate-x-1/2 overflow-hidden rounded-[45%] bg-white/[0.06]" />
            <div className="dthumb-shimmer absolute bottom-[16%] left-1/2 h-[15%] w-[66%] -translate-x-1/2 overflow-hidden rounded-[50%] bg-white/[0.07]" />
        </div>
    )
}

export interface DecorThumbProps {
    id: string
    size?: number          // px; sin size ocupa el contenedor
    className?: string
    alt?: string
}

// Miniatura lista para usar: esqueleto mientras se genera, emoji si no hay WebGL
export function DecorThumb({ id, size, className = '', alt }: DecorThumbProps) {
    const entry = useThumbEntry(id)
    const item = DECOR_BY_ID[id] ?? PET_BY_ID[id]
    const style = size ? { width: size, height: size } : undefined
    return (
        <div className={`relative ${size ? 'shrink-0' : 'h-full w-full'} ${className}`} style={style}>
            {entry && entry !== FAILED ? (
                <>
                    <style href="decor-thumb-fx" precedence="default">{THUMB_CSS}</style>
                    {/* eslint-disable-next-line @next/next/no-img-element -- dataURL generado en el cliente, no hay nada que optimizar */}
                    <img
                        src={entry}
                        alt={alt ?? item?.name ?? ''}
                        draggable={false}
                        decoding="async"
                        className="dthumb-in pointer-events-none h-full w-full select-none object-contain"
                    />
                </>
            ) : entry === FAILED ? (
                <span
                    role="img"
                    aria-label={alt ?? item?.name ?? ''}
                    className="absolute inset-0 flex items-center justify-center text-5xl drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]"
                    style={size ? { fontSize: Math.round(size * 0.5) } : undefined}
                >
                    {item?.icon ?? '🎁'}
                </span>
            ) : (
                <DecorThumbSkeleton />
            )}
        </div>
    )
}

export default DecorThumb
