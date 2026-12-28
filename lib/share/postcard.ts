// Postal para compartir: tamaño, encuadre de la cámara y textos.
// La cámara de postal no depende de dónde dejó la vista el usuario: siempre de frente al
// fogón, desde arriba, encuadrando la isla principal y las islitas abiertas.

import { MAIN_LAND_R, ZONES, zoneStates } from '../island/zones.ts'

export const POSTCARD = { width: 1080, height: 1920 }

export interface PostcardPose {
    target: [number, number, number]
    position: [number, number, number]
    fov: number
    /** cuánto correr la niebla (la cámara está más lejos que de costumbre) */
    fogPush: number
}

const FOV = 46
const AZ = 0.42        // un poco girada: se ven la tarima y el torii en diagonal
const ELEVATION = 0.62 // ~35°: se ve el pasto y el horizonte
const PLAY_DIST = 13   // distancia habitual de la cámara de juego (la niebla está pensada para esa)

export function postcardPose(level: number): PostcardPose {
    const open = zoneStates(level)
    // caja que abarca la isla principal y las islitas abiertas
    let x0 = -MAIN_LAND_R, x1 = MAIN_LAND_R, z0 = -MAIN_LAND_R, z1 = MAIN_LAND_R
    for (const z of ZONES) {
        if (open[z.id] !== 'open') continue
        x0 = Math.min(x0, z.center.x - z.radius)
        x1 = Math.max(x1, z.center.x + z.radius)
        z0 = Math.min(z0, z.center.z - z.radius)
        z1 = Math.max(z1, z.center.z + z.radius)
    }
    const cx = (x0 + x1) / 2
    const cz = (z0 + z1) / 2
    const half = Math.max(x1 - x0, z1 - z0) / 2
    // que entre a lo ancho en vertical (lo más angosto de una historia)
    const tanH = Math.tan((FOV * Math.PI) / 360) * (POSTCARD.width / POSTCARD.height)
    // (las puntas de las islitas pueden salirse un poco: la isla manda)
    // la isla principal entra casi entera (95 % del radio); las islitas pueden asomar recortadas
    const d = Math.min(Math.max((half * 0.85) / tanH, (MAIN_LAND_R * 0.95) / tanH, 20), 44)
    // mira un poco por debajo de la isla: así queda arriba del texto de la postal
    const ty = -0.12 * d
    const target: [number, number, number] = [cx, ty, cz]
    const position: [number, number, number] = [
        cx + Math.sin(AZ) * d * Math.cos(ELEVATION),
        ty + d * Math.sin(ELEVATION),
        cz + Math.cos(AZ) * d * Math.cos(ELEVATION),
    ]
    return { target, position, fov: FOV, fogPush: Math.max(0, d - PLAY_DIST) }
}

export function postcardLines({ username, level, streak }: { username: string; level: number; streak: number }) {
    return {
        name: username,
        level: `Nivel ${level}`,
        streak: streak > 0 ? `🔥 ${streak} ${streak === 1 ? 'día' : 'días'} de racha` : 'Fuego por encender',
    }
}

export function shareUrl(origin: string, username: string): string {
    return `${origin.replace(/\/+$/, '')}/dojo/${encodeURIComponent(username)}`
}

export function shareText(url: string): string {
    return `Mirá mi isla en Mi Camino Ninja 🏯🔥 ${url}`
}
