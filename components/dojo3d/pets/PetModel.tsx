'use client'
// Mascota del ninja: un cuadrúpedo low-poly (cuerpo, cabeza, 4 patas y cola por separado para
// animarlos) con colores, orejas, cola y marcas según la especie. Sigue al cerebro de la mascota
// (lib/island/pet-follow.ts): camina con paso cruzado, se sienta, se duerme hecha bolita y cada
// tanto hace su gesto. Al tocarla salta y le sale un corazoncito.
// Mira hacia +Z y se apoya en y = 0. Geometría cacheada por especie; ~8 draw calls.
import { useMemo, useRef, type RefObject } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, tint, type V3 } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat, taperTube } from '../decor/_kitA'
import type { PetId } from '@/lib/constants/pets'
import type { PetState } from '@/lib/island/pet-follow'
import { sfx } from '@/lib/sfx'

type Ears = 'pointy' | 'big' | 'round'
type Tail = 'thin' | 'curl' | 'bushy' | 'ringed'
type Gesture = 'stretch' | 'hop' | 'pounce' | 'scratch'

interface Spec {
    fur: string; belly: string; dark: string; inner: string; nose: string
    ears: Ears; tail: Tail; legsDark: boolean; mask: boolean; stripes: boolean
    muzzle: number; chubby: number; scale: number
    wag: number; gesture: Gesture
}

const SPECS: Record<PetId, Spec> = {
    pet_cat: { fur: '#a2a7b0', belly: '#f1f2f4', dark: '#5f6470', inner: '#ffadbb', nose: '#ff8aa0', ears: 'pointy', tail: 'thin', legsDark: false, mask: false, stripes: true, muzzle: 0.75, chubby: 0.95, scale: 0.92, wag: 0.25, gesture: 'stretch' },
    pet_shiba: { fur: '#e59a4a', belly: '#fcf0dc', dark: '#7a4a22', inner: '#fcf0dc', nose: '#2a2020', ears: 'pointy', tail: 'curl', legsDark: false, mask: false, stripes: false, muzzle: 1.05, chubby: 1, scale: 1, wag: 0.3, gesture: 'hop' },
    pet_fox: { fur: '#f07a28', belly: '#fff6ec', dark: '#3a2620', inner: '#fff0e0', nose: '#2a2020', ears: 'big', tail: 'bushy', legsDark: true, mask: false, stripes: false, muzzle: 1.2, chubby: 0.92, scale: 1, wag: 0.5, gesture: 'pounce' },
    pet_tanuki: { fur: '#8e6d4c', belly: '#dcc5a4', dark: '#3b2c22', inner: '#3b2c22', nose: '#1e1714', ears: 'round', tail: 'ringed', legsDark: true, mask: true, stripes: false, muzzle: 0.9, chubby: 1.2, scale: 1.05, wag: 0.15, gesture: 'scratch' },
}

// esqueleto (metros, en la mascota sin escalar)
const BODY_Y = 0.17
const HIP_Y = 0.13
const FRONT_Z = 0.085
const BACK_Z = -0.085
const HIP_X = 0.055
const LEG_L = 0.12
const NECK: V3 = [0, 0.22, 0.12]
const TAIL: V3 = [0, 0.2, -0.13]

interface Res { body: THREE.BufferGeometry; head: THREE.BufferGeometry; eyes: THREE.BufferGeometry; shut: THREE.BufferGeometry; leg: THREE.BufferGeometry; tail: THREE.BufferGeometry }
const cache = new Map<PetId, Res>()

function getRes(id: PetId): Res {
    const hit = cache.get(id)
    if (hit) return hit
    const s = SPECS[id]
    const rand = makeRandom(4100 + id.length * 31)
    const fur = new THREE.Color(s.fur), belly = new THREE.Color(s.belly), dark = new THREE.Color(s.dark)

    // cuerpo: panza y pecho claros, rayas en el lomo (gato)
    const bodyFace = (_cy: number, _nx: number, ny: number, nz: number) => {
        if (ny < -0.35) return belly
        if (!s.mask && nz > 0.6 && ny < 0.4) return belly
        if (s.stripes && ny > -0.15 && Math.sin(Math.atan2(nz, ny) * 6) > 0.45) return dark
        return tint(fur, ny * 0.04)
    }
    const B = new MeshBuilder(rand)
    B.add(new THREE.SphereGeometry(0.1, 10, 8), null, { pos: [0, BODY_Y, 0], scale: [0.95 * s.chubby, 0.86 * s.chubby, 1.45], face: bodyFace })
    for (const x of [-1, 1]) B.add(new THREE.SphereGeometry(0.058, 8, 6), null, { pos: [x * 0.055, BODY_Y - 0.015, -0.075], face: bodyFace })
    B.add(new THREE.SphereGeometry(0.062, 8, 6), null, { pos: [0, 0.2, 0.095], scale: [1, 1, 0.9], face: bodyFace })   // cuello y pecho

    // cabeza (origen en el cuello)
    const headFace = (_cy: number, _nx: number, ny: number, nz: number) => {
        if (!s.mask && ny < -0.1 && nz > 0.3) return belly
        if (s.stripes && ny > 0.55 && Math.sin(Math.atan2(nz, ny) * 9) > 0.4) return dark
        return tint(fur, ny * 0.03)
    }
    const H = new MeshBuilder(rand)
    H.add(new THREE.SphereGeometry(0.1, 12, 9), null, { pos: [0, 0.075, 0.035], scale: [1.08, 0.95, 0.95], face: headFace })
    const mz = 0.105 + 0.012 * s.muzzle
    H.add(new THREE.SphereGeometry(0.045, 8, 6), s.mask ? belly : tint(belly, -0.02), { pos: [0, 0.042, mz], scale: [1.1, 0.75, 0.85 * s.muzzle] })
    H.add(new THREE.SphereGeometry(0.016, 6, 4), s.nose, { pos: [0, 0.058, mz + 0.038 * s.muzzle], scale: [1.25, 0.8, 0.8] })
    for (const x of [-1, 1]) {
        if (s.mask) H.add(new THREE.SphereGeometry(0.034, 8, 6), dark, { pos: [x * 0.045, 0.09, 0.11], rot: [0, 0, x * -0.35], scale: [1.35, 0.9, 0.45] })
        H.add(new THREE.SphereGeometry(0.022, 7, 4), '#ffb3c0', { pos: [x * 0.07, 0.04, 0.095], scale: [1, 0.6, 0.35], jitter: 0 })
        if (s.ears === 'pointy') {
            H.add(new THREE.ConeGeometry(0.042, 0.085, 4), fur, { pos: [x * 0.058, 0.155, 0.015], rot: [0, Math.PI / 4, -x * 0.32] })
            H.add(new THREE.ConeGeometry(0.025, 0.052, 4), s.inner, { pos: [x * 0.055, 0.15, 0.031], rot: [0.1, Math.PI / 4, -x * 0.32] })
        } else if (s.ears === 'big') {
            const earFace = (cy: number) => (cy > 0.205 ? dark : fur)
            H.add(new THREE.ConeGeometry(0.054, 0.125, 4), null, { pos: [x * 0.062, 0.168, 0.0], rot: [-0.08, Math.PI / 4, -x * 0.3], face: earFace })
            H.add(new THREE.ConeGeometry(0.03, 0.07, 4), s.inner, { pos: [x * 0.058, 0.155, 0.02], rot: [0.05, Math.PI / 4, -x * 0.3] })
        } else {
            H.add(new THREE.SphereGeometry(0.034, 7, 5), dark, { pos: [x * 0.072, 0.148, 0.0], scale: [1, 1, 0.55] })
            H.add(new THREE.SphereGeometry(0.018, 6, 4), belly, { pos: [x * 0.07, 0.145, 0.014], scale: [1, 1, 0.4] })
        }
    }

    // ojos abiertos (con brillito) y cerrados (∪), para parpadear y dormir
    const E = new MeshBuilder(rand)
    const S = new MeshBuilder(rand)
    for (const x of [-1, 1]) {
        E.add(new THREE.SphereGeometry(0.024, 8, 6), '#1b1512', { pos: [x * 0.044, 0.092, 0.122], scale: [0.9, 1.15, 0.55], jitter: 0 })
        E.add(new THREE.SphereGeometry(0.0075, 5, 4), '#ffffff', { pos: [x * 0.044 + 0.008, 0.102, 0.135], jitter: 0 })
        S.add(new THREE.TorusGeometry(0.016, 0.0045, 4, 8, Math.PI), '#1b1512', { pos: [x * 0.044, 0.096, 0.127], rot: [0, 0, Math.PI], jitter: 0 })
    }

    // pata (origen en la cadera, hacia abajo): patitas claras o "medias" oscuras
    const legFace = (cy: number) => (s.legsDark ? (cy < -0.035 ? dark : fur) : fur)
    const L = new MeshBuilder(rand)
    L.add(new THREE.CylinderGeometry(0.03, 0.025, LEG_L - 0.02, 7), null, { pos: [0, -(LEG_L - 0.02) / 2, 0], face: legFace })
    L.add(new THREE.SphereGeometry(0.031, 7, 5), s.legsDark ? dark : belly, { pos: [0, -LEG_L + 0.024, 0.008], scale: [1, 0.7, 1.25] })

    // cola (origen en la base)
    const T = new MeshBuilder(rand)
    if (s.tail === 'thin') {
        T.add(taperTube([[0, 0, 0], [0, 0.05, -0.07], [0, 0.14, -0.11], [0, 0.21, -0.08], [0, 0.235, -0.04]], 0.022, 0.014, 6, 14), null, {
            face: (cy: number) => (cy > 0.2 || Math.sin(cy * 55) > 0.35 ? dark : fur),
        })
    } else if (s.tail === 'curl') {
        T.add(new THREE.TorusGeometry(0.055, 0.027, 6, 12, Math.PI * 1.3), null, {
            pos: [0, 0.015, 0.055], rot: [0, Math.PI / 2, 0],
            face: (_cy: number, _nx: number, ny: number) => (ny < -0.3 ? belly : fur),
        })
    } else if (s.tail === 'bushy') {
        T.add(taperTube([[0, 0, 0], [0, 0.01, -0.09], [0, 0.06, -0.18], [0, 0.13, -0.235]], 0.03, 0.062, 7, 12), fur)
        T.add(taperTube([[0, 0.12, -0.228], [0, 0.17, -0.255], [0, 0.205, -0.25]], 0.062, 0.008, 7, 6), belly)
    } else {
        const pts: V3[] = [[0, 0, 0], [0, -0.02, -0.06], [0, -0.035, -0.12], [0, -0.04, -0.18], [0, -0.032, -0.23]]
        for (let i = 0; i + 1 < pts.length; i++) {
            T.add(taperTube([pts[i], pts[i + 1]], 0.044 - i * 0.002, 0.042 - i * 0.002, 7, 2), i % 2 ? dark : fur)
        }
        T.add(new THREE.SphereGeometry(0.04, 7, 5), dark, { pos: pts[pts.length - 1] })
    }

    const res = { body: B.build()!, head: H.build()!, eyes: E.build()!, shut: S.build()!, leg: L.build()!, tail: T.build()! }
    cache.set(id, res)
    return res
}

// corazoncito del toque (mismo dibujo que el del ninja)
let heartMat: THREE.SpriteMaterial | null = null
function getHeartMat(): THREE.SpriteMaterial {
    if (heartMat) return heartMat
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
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
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    heartMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
    return heartMat
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt))
const GESTURE_TIME: Record<Gesture, number> = { stretch: 1.8, hop: 0.55, pounce: 0.7, scratch: 1.6 }

interface Anim {
    t: number; sit: number; sleep: number; walk: number
    blink: number; blinkIn: number
    gest: Gesture | null; gestT: number; gestIn: number
    tapT: number; prevMode: string
}

export default function PetModel({ id, pet, onTap }: { id: PetId; pet?: RefObject<PetState | null>; onTap?: () => void }) {
    const s = SPECS[id]
    const res = getRes(id)
    const mat = getStdMat(0.8)
    const heart = useMemo(() => (typeof document === 'undefined' ? null : getHeartMat()), [])
    const root = useRef<THREE.Group>(null)
    const hop = useRef<THREE.Group>(null)
    const torso = useRef<THREE.Group>(null)
    const head = useRef<THREE.Group>(null)
    const tail = useRef<THREE.Group>(null)
    const eyes = useRef<THREE.Mesh>(null)
    const shut = useRef<THREE.Mesh>(null)
    const heartRef = useRef<THREE.Sprite>(null)
    const legFL = useRef<THREE.Group>(null)
    const legFR = useRef<THREE.Group>(null)
    const legBL = useRef<THREE.Group>(null)
    const legBR = useRef<THREE.Group>(null)
    // sin cerebro (miniatura de la tienda): sentada
    const a = useRef<Anim>({ t: 0, sit: pet ? 0 : 1, sleep: 0, walk: 0, blink: 0, blinkIn: 2.5, gest: null, gestT: 0, gestIn: 4 + (id.length % 5), tapT: -1, prevMode: 'sit' })

    useFrame((state, rawDt) => {
        const dt = Math.min(rawDt, 0.1)
        const A = a.current
        A.t += dt
        const p = pet?.current ?? null
        const mode = p?.mode ?? 'sit'
        const g = root.current
        // en la miniatura (sin cerebro) se gira hacia la cámara del estudio (que la ve desde +x)
        if (g && !p) g.rotation.y = 0.6
        if (g && p) {
            g.position.set(p.x, p.y, p.z)
            g.rotation.y = p.yaw
        }

        A.sit = damp(A.sit, mode === 'sit' ? 1 : 0, 6, dt)
        A.sleep = damp(A.sleep, mode === 'sleep' ? 1 : 0, 3.5, dt)
        A.walk = damp(A.walk, mode === 'walk' ? Math.min(1.3, p?.speed ?? 0) : 0, 10, dt)
        const sit = Math.min(A.sit, 1 - A.sleep)
        const stand = Math.max(0, 1 - sit - A.sleep)

        // gestos: el shiba salta cuando el ninja se levanta; los demás, cada tanto estando quietos
        if (s.gesture === 'hop' && A.prevMode === 'sit' && mode !== 'sit' && mode !== 'sleep') { A.gest = 'hop'; A.gestT = 0 }
        if (A.prevMode === 'sleep' && mode !== 'sleep' && s.gesture === 'stretch') { A.gest = 'stretch'; A.gestT = 0 }
        A.prevMode = mode
        const quiet = mode === 'idle' || mode === 'sit'
        if (!A.gest && quiet) {
            A.gestIn -= dt
            const fits = s.gesture === 'scratch' ? mode === 'sit' : s.gesture === 'stretch' ? true : mode === 'idle' || s.gesture === 'hop'
            if (A.gestIn <= 0 && fits) { A.gest = s.gesture; A.gestT = 0; A.gestIn = 7 + Math.random() * 7 }
        }
        let gw = 0
        if (A.gest) {
            A.gestT += dt
            const u = A.gestT / GESTURE_TIME[A.gest]
            if (u >= 1 || mode === 'sleep' || (mode === 'walk' && A.gest !== 'hop')) A.gest = null
            else gw = Math.sin(Math.PI * u)
        }
        const gest = A.gest

        // toque: salto y corazón
        let jump = 0
        if (A.tapT >= 0) {
            A.tapT += dt
            const u = A.tapT / 0.9
            if (u >= 1) A.tapT = -1
            else jump = Math.max(0, Math.sin(Math.min(1, u / 0.55) * Math.PI)) * 0.16
        }
        if (gest === 'hop' || gest === 'pounce') jump = Math.max(jump, gw * (gest === 'hop' ? 0.12 : 0.08))

        const ph = p?.phase ?? 0
        const bob = Math.abs(Math.sin(ph)) * 0.018 * A.walk
        const breath = Math.sin(A.t * (A.sleep > 0.5 ? 1.6 : 2.6)) * 0.5 + 0.5
        const hp = hop.current
        if (hp) {
            hp.position.y = jump + bob
            hp.position.z = gest === 'pounce' ? gw * 0.05 : 0
        }

        const tr = torso.current
        if (tr) {
            const stretch = gest === 'stretch' ? gw : 0
            tr.position.y = HIP_Y - 0.06 * sit - 0.085 * A.sleep - 0.03 * stretch
            tr.rotation.x = -0.45 * sit + 0.32 * stretch + Math.sin(ph * 2) * 0.03 * A.walk
            tr.scale.set(1 + breath * 0.012, 1 + breath * 0.02 * (0.5 + A.sleep), 1)
        }

        // patas: paso cruzado (delantera izq. con trasera der.)
        const swing = 0.7 * A.walk * stand
        ;[legFL, legFR, legBL, legBR].forEach((r, i) => {
            const leg = r.current
            if (!leg) return
            const front = i < 2
            const side = i % 2 === 0 ? 1 : -1
            const phase = ph + (front ? 0 : Math.PI) + (side > 0 ? 0 : Math.PI)
            let rx = Math.sin(phase) * swing
            let sy = 1
            if (front) {
                rx += 0.45 * sit - 1.35 * A.sleep
                sy = 1 + 0.2 * sit
                if (gest === 'stretch') rx -= 1.0 * gw
                if (gest === 'scratch' && side < 0) rx += (-0.9 + Math.sin(A.t * 24) * 0.25) * gw
            } else {
                rx += -1.0 * sit - 1.25 * A.sleep
            }
            leg.rotation.x = rx
            leg.scale.y = sy
        })

        const hd = head.current
        if (hd) {
            // mira alrededor (en la miniatura, quieta)
            const look = p ? Math.sin(A.t * 0.6 + id.length) * 0.35 * (1 - A.walk) * (1 - A.sleep) : 0
            hd.rotation.set(
                0.35 * sit + 0.5 * A.sleep - (gest === 'stretch' ? 0.35 * gw : 0) - (gest === 'scratch' ? 0.25 * gw : 0) + Math.sin(ph * 2) * 0.04 * A.walk,
                look + 0.45 * A.sleep,
                Math.sin(A.t * 0.9) * 0.06 * (1 - A.sleep),
            )
            hd.position.y = NECK[1] - 0.025 * A.sleep
        }

        const tl = tail.current
        if (tl) {
            const amp = (s.wag + (gest === 'hop' || A.tapT >= 0 ? 0.35 : 0)) * (1 - A.sleep)
            const speed = s.tail === 'curl' ? 16 : s.tail === 'bushy' ? 7 : 5
            // dormida: la cola se acuesta y se enrosca al costado (las que van paradas bajan más)
            const lay = s.tail === 'thin' || s.tail === 'bushy' ? -1.25 : -0.25
            tl.rotation.set(0.35 * sit + lay * A.sleep, Math.sin(A.t * speed) * amp + 1.15 * A.sleep, 0)
        }

        // parpadeo; dormida, ojos cerrados
        A.blinkIn -= dt
        if (A.blinkIn <= 0 && p) { A.blink = 0.13; A.blinkIn = 2.5 + Math.random() * 3 }
        A.blink = Math.max(0, A.blink - dt)
        const closed = A.sleep > 0.5
        if (eyes.current) {
            eyes.current.visible = !closed
            eyes.current.scale.y = A.blink > 0 ? 0.12 : 1
        }
        if (shut.current) shut.current.visible = closed

        const ht = heartRef.current
        if (ht) {
            ht.visible = A.tapT >= 0
            if (ht.visible) {
                const u = A.tapT / 0.9
                ht.position.set(0.04, 0.48 + u * 0.25, 0.08)
                const sc = 0.13 * Math.min(1, u / 0.25)
                ht.scale.set(sc, sc, 1)
                ht.material.opacity = 1 - Math.max(0, (u - 0.6) / 0.4)
            }
        }
    })

    const tap = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (a.current.tapT >= 0) return
        a.current.tapT = 0
        sfx.pop()
        onTap?.()
    }

    return (
        <group ref={root} dispose={null}>
            <group scale={s.scale}>
                <group ref={hop}>
                    {/* torso con pivote en la cadera de atrás (para sentarse) */}
                    <group ref={torso} position={[0, HIP_Y, BACK_Z]}>
                        <group position={[0, -HIP_Y, -BACK_Z]}>
                            <mesh geometry={res.body} material={mat} castShadow />
                            <group ref={head} position={NECK}>
                                <mesh geometry={res.head} material={mat} castShadow />
                                <mesh ref={eyes} geometry={res.eyes} material={mat} />
                                <mesh ref={shut} geometry={res.shut} material={mat} visible={false} />
                            </group>
                            <group ref={tail} position={TAIL}>
                                <mesh geometry={res.tail} material={mat} />
                            </group>
                            <group ref={legFL} position={[HIP_X, HIP_Y, FRONT_Z]}><mesh geometry={res.leg} material={mat} /></group>
                            <group ref={legFR} position={[-HIP_X, HIP_Y, FRONT_Z]}><mesh geometry={res.leg} material={mat} /></group>
                            <group ref={legBL} position={[HIP_X, HIP_Y, BACK_Z]}><mesh geometry={res.leg} material={mat} /></group>
                            <group ref={legBR} position={[-HIP_X, HIP_Y, BACK_Z]}><mesh geometry={res.leg} material={mat} /></group>
                        </group>
                    </group>
                    {onTap && (
                        // área de toque más grande que la mascota (dedo en el celu)
                        <mesh position={[0, 0.2, 0]} visible={false} onClick={tap}>
                            <sphereGeometry args={[0.28, 8, 6]} />
                        </mesh>
                    )}
                </group>
                {heart && <sprite ref={heartRef} material={heart} visible={false} />}
            </group>
        </group>
    )
}
