// Qué festejos ya se vieron en esta visita a la app (nivel, zonas), por cuenta.
// Al volver con Atrás, Next muestra la página guardada con los datos de antes
// (level_seen/zones_seen viejos): con este piso no se repite lo que ya se festejó.
// Solo se escribe desde el navegador (al cerrar el festejo), nunca en el servidor.

export function createSeenMemory() {
    const seen = new Map<string, number>()
    return {
        /** el valor del servidor, sin bajar de lo ya festejado acá (null sigue siendo null) */
        floor(key: string, value: number | null): number | null {
            if (value === null) return null
            const s = seen.get(key)
            return s === undefined ? value : Math.max(value, s)
        },
        remember(key: string, value: number) {
            seen.set(key, Math.max(seen.get(key) ?? -Infinity, value))
        },
    }
}

export const seenMemory = createSeenMemory()
