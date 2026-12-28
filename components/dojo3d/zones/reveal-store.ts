// Puente entre la escena de desbloqueo (dentro del Canvas) y la pantalla (DOM):
// qué cartel mostrar y el pedido de saltar con un toque.
import type { ZoneId } from '@/lib/island/zones'

export interface RevealSnap {
    /** hay una escena de zona en curso (la pantalla acepta un toque para saltarla) */
    running: boolean
    /** zona cuyo cartel "¡Nueva zona!" se está mostrando */
    banner: ZoneId | null
}

class RevealStore {
    private snap: RevealSnap = { running: false, banner: null }
    private listeners = new Set<() => void>()
    /** la pantalla pidió saltar la escena actual; el director lo consume */
    skip = false
    /** avance de la islita que se está mostrando (0 → 1): lo escribe el director, lo lee Archipelago */
    readonly t = { current: 1 }

    set(patch: Partial<RevealSnap>) {
        const next = { ...this.snap, ...patch }
        if (next.running === this.snap.running && next.banner === this.snap.banner) return
        this.snap = next
        this.listeners.forEach(fn => fn())
    }

    requestSkip() {
        if (this.snap.running) this.skip = true
    }

    subscribe = (fn: () => void) => {
        this.listeners.add(fn)
        return () => { this.listeners.delete(fn) }
    }
    getSnapshot = () => this.snap
    getServerSnapshot = () => this.snap
}

export const revealStore = new RevealStore()

// en desarrollo: a mano desde la consola para revisar la escena
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
    (window as unknown as { __reveal?: RevealStore }).__reveal = revealStore
}
