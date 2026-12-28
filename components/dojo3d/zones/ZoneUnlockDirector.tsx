'use client'
// Escena de desbloqueo: por cada zona nueva, la cámara vuela hacia ella, la islita sube de
// las nubes, se arma el puente tabla por tabla, polvo + sonido y el cartel "¡Nueva zona!".
// Varias zonas pendientes van una detrás de otra; al final la cámara vuelve al fogón.
import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { sfx } from '@/lib/sfx'
import { zoneById, type ZoneId } from '@/lib/island/zones'
import { revealAt } from '@/lib/island/zone-reveal'
import { cameraStore } from '../camera-store'
import { editorStore } from '../editor/store'
import { revealStore } from './reveal-store'

interface Props {
    /** zonas por festejar, en orden */
    queue: ZoneId[]
    /** esperar (modal de nivel abierto, decorando) */
    hold: boolean
    onReveal: (id: ZoneId | null) => void
    onDone: (id: ZoneId) => void
}

function vibrate(ms: number) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(ms)
}

export default function ZoneUnlockDirector({ queue, hold, onReveal, onDone }: Props) {
    // inSeq: hay una tanda de escenas abierta (la cámara y la pantalla son de la escena)
    const run = useRef({ id: null as ZoneId | null, start: 0, dust: false, banner: false, inSeq: false })
    // zonas ya terminadas: hasta que el padre saca la zona de la cola no hay que repetirla
    const finished = useRef(new Set<ZoneId>())

    // si la escena se desmonta a mitad de camino, la cámara y la pantalla quedan libres
    useEffect(() => () => {
        if (run.current.id || run.current.inSeq) {
            cameraStore.release()
            revealStore.set({ running: false, banner: null })
        }
    }, [])

    useFrame(() => {
        const r = run.current
        if (!r.id) {
            // las que ya salieron de la cola se olvidan (así se pueden volver a festejar en /demo)
            for (const id of finished.current) if (!queue.includes(id)) finished.current.delete(id)
            const next = queue.find(id => !finished.current.has(id))
            if (!next || hold) {
                // se terminó la tanda (o hay que esperar): devolver la cámara y la pantalla
                if (r.inSeq) {
                    r.inSeq = false
                    revealStore.skip = false
                    revealStore.set({ running: false, banner: null })
                    cameraStore.release()
                    cameraStore.focusHome()
                }
                return
            }
            r.inSeq = true
            const z = zoneById(next)
            // mirar un poco antes del centro, hacia la isla principal, para que entre el puente
            const d = Math.hypot(z.center.x, z.center.z)
            const back = Math.min(2.6, d * 0.22)
            cameraStore.flyTo(z.center.x - (z.center.x / d) * back, z.center.z - (z.center.z / d) * back, 1.45)
            r.id = next
            r.start = performance.now()
            r.dust = false
            r.banner = false
            revealStore.t.current = 0
            revealStore.skip = false
            revealStore.set({ running: true, banner: null })
            onReveal(next)
            sfx.whoosh()
            return
        }

        const z = zoneById(r.id)
        const skipped = revealStore.skip
        const st = skipped ? { phase: 'done' as const, t: 1, banner: false } : revealAt((performance.now() - r.start) / 1000)
        revealStore.t.current = st.t

        if (!r.dust && st.t >= 0.55) {
            // polvo cuando la islita termina de subir (el anillo de DropBurst de IslandDecor)
            r.dust = true
            editorStore.markDrop('zone:' + r.id, z.center.x, z.center.z, z.radius)
            setTimeout(() => { sfx.place(); vibrate(30) }, 200)
        }
        if (st.banner && !r.banner) {
            r.banner = true
            revealStore.set({ banner: r.id })
            sfx.chime()
        }
        if (st.phase === 'done') {
            const id = r.id
            r.id = null
            revealStore.skip = false
            finished.current.add(id)
            revealStore.set({ banner: null })
            onReveal(null)
            onDone(id)
            // el cierre (cámara al fogón, pantalla libre) lo hace la vuelta siguiente si no queda nada
        }
    })
    return null
}
