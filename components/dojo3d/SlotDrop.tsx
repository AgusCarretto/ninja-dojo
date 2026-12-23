'use client'
// Caída de una pieza recién ganada: baja del cielo, aplasta al tocar el suelo, levanta polvo
// y avisa "¡Nuevo en tu isla!". El director (uno por escena) marca el tiempo;
// cada envoltorio SlotDrop sólo lee ese tiempo y mueve su pieza.

import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'
import { ISLAND_LADDER, type SlotId } from '@/lib/island/progress'
import { editorStore } from './editor/store'
import { celebrate } from '@/lib/celebrate'
import { sfx } from '@/lib/sfx'

const DELAY = 0.45     // pausa antes de caer (se ve el lugar vacío un instante)
const FALL = 0.55      // segundos de caída
const HEIGHT = 3.4     // desde qué altura cae
const SQUASH = 0.28    // duración del aplastamiento al tocar el suelo
const REST = 0.75      // espera después de aterrizar antes de la siguiente
const BURST_R: Partial<Record<SlotId, number>> = { pagoda: 1.5, water: 1.4, torii: 1.3, trees_2: 1.1, trees_3: 1.1 }

// tiempo compartido de la caída actual
const drop = { id: null as SlotId | null, at: 0 }

function pose(id: SlotId) {
    if (drop.id !== id) return null
    const t = (performance.now() - drop.at) / 1000 - DELAY
    if (t < 0) return { visible: false, y: 0, sx: 1, sy: 1 }
    if (t < FALL) {
        const k = t / FALL
        return { visible: true, y: HEIGHT * (1 - k * k), sx: 0.92, sy: 1.08 }
    }
    const s = Math.min((t - FALL) / SQUASH, 1)
    const sq = Math.sin(Math.PI * s) * 0.22
    return { visible: true, y: 0, sx: 1 + sq * 0.6, sy: 1 - sq }
}

/** Envuelve la geometría de una pieza aislada: invisible hasta su turno, después cae. */
export function SlotDrop({ id, children }: { id: SlotId; children: React.ReactNode }) {
    const outer = useRef<THREE.Group>(null)
    const def = ISLAND_LADDER.find(s => s.id === id)
    const x = def?.marker.x ?? 0
    const z = def?.marker.z ?? 0
    useFrame(() => {
        const g = outer.current
        if (!g) return
        const p = pose(id)
        if (!p) { g.visible = false; return }
        g.visible = p.visible
        g.position.set(x, p.y, z)
        g.scale.set(p.sx, p.sy, p.sx)
    })
    // pivote en el lugar de la pieza: el aplastamiento no la corre de lugar
    return (
        <group ref={outer} visible={false}>
            <group position={[-x, 0, -z]}>{children}</group>
        </group>
    )
}

/** Marca el ritmo: una pieza por vez, con polvo, sonido y aviso. */
export function SlotDropDirector({ current, onDone }: { current: SlotId | null; onDone: (id: SlotId) => void }) {
    const flags = useRef({ id: null as SlotId | null, landed: false, finished: false })
    useFrame(() => {
        const f = flags.current
        if (!current) return
        if (f.id !== current) {
            f.id = current
            f.landed = false
            f.finished = false
            drop.id = current
            drop.at = performance.now()
        }
        const t = (performance.now() - drop.at) / 1000 - DELAY
        const def = ISLAND_LADDER.find(s => s.id === current)
        if (!f.landed && t >= FALL - 0.2) {
            f.landed = true
            // DropBurst arranca 0.2 s después de markDrop: coincide con el aterrizaje
            if (def) editorStore.markDrop('slot:' + current, def.marker.x, def.marker.z, BURST_R[current] ?? 0.9)
            setTimeout(() => {
                sfx.place()
                if (def) celebrate.reward({ text: `¡Nuevo en tu isla: ${def.name}!`, color: '#fcd34d' })
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(25)
            }, 200)
        }
        if (!f.finished && t >= FALL + SQUASH + REST) {
            f.finished = true
            drop.id = null
            onDone(current)
        }
    })
    return null
}
