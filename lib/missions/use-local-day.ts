'use client'

import { useSyncExternalStore } from 'react'
import { localDay } from './board'

// El día del celular, que cambia solo a la medianoche (y al volver a la app): con la
// pantalla abierta, las diarias reaparecen a las 00:00. En el servidor no se sabe la
// zona horaria de quien mira: devuelve null y el cliente lo completa al hidratar.
function subscribe(onChange: () => void): () => void {
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
        const now = new Date()
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
        timer = setTimeout(() => { onChange(); arm() }, next.getTime() - now.getTime())
    }
    arm()
    const onVisible = () => { if (document.visibilityState === 'visible') onChange() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', onVisible)
    }
}

const getSnapshot = () => localDay(new Date())
const getServerSnapshot = () => null

export function useLocalDay(): string | null {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
