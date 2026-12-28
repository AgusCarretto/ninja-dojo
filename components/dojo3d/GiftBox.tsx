'use client'
// Caja de regalo de un aliado: cae del cielo sobre la isla, rebota y espera (se balancea
// para que la toquen). Al tocarla la tapa sale volando, brota un estallido de destellos y la
// caja se achica; al terminar avisa con onOpen. Pocas draw calls: cuerpo, tapa, halo y destellos.

import { useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { MeshBuilder, tint } from './props-kit'
import { makeRandom } from './textures'
import { getStdMat, makeHaloMat } from './decor/_kitA'
import { starMat } from './decor/_kitB'
import { sfx } from '@/lib/sfx'

export const GIFT_SPOT: [number, number, number] = [1.0, 0, 2.3]   // pasto frente a la tarima

const S = 0.44                  // lado de la caja
const LID_H = 0.08
const FALL = 0.95               // segundos de caída
const OPEN = 1.0                // segundos de la apertura
const STARS = 12

interface Res { body: THREE.BufferGeometry; lid: THREE.BufferGeometry; halo: THREE.SpriteMaterial; star: THREE.SpriteMaterial }
let cache: Res | null = null

function getRes(): Res {
    if (cache) return cache
    const rand = makeRandom(1225)
    const paper = new THREE.Color('#ff5f8f')
    const gold = new THREE.Color('#ffd35a')
    const side = (_cy: number, _nx: number, ny: number) => tint(paper, ny < -0.5 ? -0.2 : ny > 0.5 ? 0.06 : 0)

    // cuerpo con cinta dorada cruzada
    const B = new MeshBuilder(rand)
    B.box(S, S, S, paper, { pos: [0, S / 2, 0], face: side, jitter: 0.03 })
    B.box(S * 0.2, S + 0.004, S + 0.006, gold, { pos: [0, S / 2, 0], jitter: 0.03 })
    B.box(S + 0.006, S + 0.004, S * 0.2, gold, { pos: [0, S / 2, 0], jitter: 0.03 })

    // tapa (pivote en su base) con cinta y moño de dos lazos
    const L = new MeshBuilder(rand)
    const W = S * 1.08
    L.box(W, LID_H, W, tint(paper, 0.04), { pos: [0, LID_H / 2, 0], face: side, jitter: 0.03 })
    L.box(S * 0.21, LID_H + 0.006, W + 0.006, gold, { pos: [0, LID_H / 2, 0], jitter: 0.03 })
    L.box(W + 0.006, LID_H + 0.006, S * 0.21, gold, { pos: [0, LID_H / 2, 0], jitter: 0.03 })
    for (const s of [1, -1]) {
        L.add(new THREE.TorusGeometry(0.06, 0.02, 6, 12), gold, { pos: [s * 0.055, LID_H + 0.05, 0], rot: [0, 0, s * 0.5], scale: [1, 0.85, 0.6], jitter: 0.05 })
        L.add(new THREE.BoxGeometry(0.035, 0.09, 0.012), tint(gold, -0.06), { pos: [s * 0.04, LID_H - 0.01, 0.07], rot: [0.3, 0, s * 0.35] })
    }
    L.add(new THREE.IcosahedronGeometry(0.03, 0), tint(gold, 0.05), { pos: [0, LID_H + 0.035, 0] })

    cache = { body: B.build()!, lid: L.build()!, halo: makeHaloMat('#ffd9e6', 0.55), star: starMat('#fff2b0') }
    return cache
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

export default function GiftBox({ onOpen, onLand, delay = 0 }: { onOpen: () => void; onLand?: () => void; delay?: number }) {
    const res = getRes()
    const box = useRef<THREE.Group>(null)
    const lid = useRef<THREE.Group>(null)
    const halo = useRef<THREE.Sprite>(null)
    const stars = useRef<THREE.Group>(null)
    // estado de la animación (refs: se cambia en cada cuadro)
    const st = useRef({ t: -delay, landed: false, openT: -1, done: false, hop: 0 })
    // dirección de cada destello del estallido
    const dirs = useMemo(() => {
        const rand = makeRandom(77)
        return Array.from({ length: STARS }, (_, i) => {
            const a = (i / STARS) * Math.PI * 2 + rand() * 0.4
            return new THREE.Vector3(Math.cos(a) * (0.5 + rand() * 0.5), 0.9 + rand() * 0.8, Math.sin(a) * (0.5 + rand() * 0.5))
        })
    }, [])

    useFrame((state, rawDt) => {
        const s = st.current
        const g = box.current, l = lid.current, h = halo.current, sg = stars.current
        if (!g || !l || !h || !sg) return
        const dt = Math.min(rawDt, 0.1)
        s.t += dt
        const time = state.clock.elapsedTime

        if (s.openT < 0) {
            // cae con aceleración y rebota dos veces
            g.visible = l.visible = s.t >= 0   // espera la demora sin asomar en el cielo
            const f = Math.max(0, Math.min(1, s.t / FALL))
            let y = 5 * (1 - f * f)
            let squash = 1
            if (f >= 1) {
                if (!s.landed) { s.landed = true; sfx.place(); onLand?.() }
                const b = s.t - FALL
                y = Math.max(0, Math.sin(Math.min(b, 0.55) / 0.55 * Math.PI) * 0.22 * Math.exp(-b * 2))
                squash = 1 - Math.exp(-b * 7) * Math.cos(b * 18) * 0.18
                // espera: se balancea cada tanto para invitar a tocarla
                const wig = Math.max(0, Math.sin(time * 1.6)) ** 6
                g.rotation.z = Math.sin(time * 14) * 0.08 * wig
                s.hop = Math.abs(Math.sin(time * 14)) * 0.03 * wig
            }
            g.position.y = y
            g.scale.set(2 - squash, squash, 2 - squash)
            g.rotation.y = (1 - f) * 3 + 0.35
            // la tapa va aparte (para poder salir volando) pero sigue a la caja
            l.position.y = y + S * squash + s.hop
            l.rotation.set(0, g.rotation.y, g.rotation.z)
            l.scale.set(2 - squash, 1, 2 - squash)
            h.scale.setScalar(s.landed ? 0.9 + Math.sin(time * 3) * 0.08 : 0.001)
            sg.visible = false
            return
        }

        // se abre: la tapa vuela girando, los destellos salen y la caja se achica
        s.openT += dt
        const o = Math.min(1, s.openT / OPEN)
        l.position.y = S + easeOut(o) * 1.3
        l.rotation.set(o * 2.2, 0.35 + o * 3, o * 1.4)
        l.scale.setScalar(Math.max(0.001, 1 - Math.max(0, o - 0.5) * 2))
        const k = o < 0.25 ? 1 + Math.sin(o / 0.25 * Math.PI) * 0.15 : Math.max(0.001, 1 - (o - 0.25) / 0.75)
        g.scale.setScalar(k)
        g.rotation.z = 0
        h.scale.setScalar(0.9 + o * 1.6)
        sg.visible = true
        sg.children.forEach((c, i) => {
            const d = dirs[i]
            c.position.set(d.x * easeOut(o) * 1.1, 0.3 + d.y * easeOut(o) - o * o * 0.5, d.z * easeOut(o) * 1.1)
            c.scale.setScalar(0.22 * Math.sin(o * Math.PI) + 0.001)
        })
        if (o >= 1 && !s.done) {
            s.done = true
            onOpen()
        }
    })

    const tap = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        const s = st.current
        if (!s.landed || s.openT >= 0) return
        s.openT = 0
        sfx.pop()
        sfx.chime()
        if (typeof navigator !== 'undefined') navigator.vibrate?.([10, 30, 18])
    }

    return (
        <group position={GIFT_SPOT} dispose={null}>
            <group onClick={tap}>
                <group ref={box}>
                    <mesh geometry={res.body} material={getStdMat(0.6)} castShadow receiveShadow />
                    {/* área de toque más grande que la caja (dedo en el celu) */}
                    <mesh position={[0, S / 2, 0]} visible={false}>
                        <sphereGeometry args={[S * 1.25, 8, 6]} />
                    </mesh>
                </group>
                <group ref={lid} position={[0, 5 + S, 0]}>
                    <mesh geometry={res.lid} material={getStdMat(0.6)} castShadow />
                </group>
            </group>
            <sprite ref={halo} material={res.halo} position={[0, S * 0.6, 0]} scale={0.001} />
            <group ref={stars}>
                {dirs.map((_, i) => <sprite key={i} material={res.star} scale={0.001} />)}
            </group>
        </group>
    )
}
