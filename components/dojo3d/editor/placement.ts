// Reglas de colocación: dónde entra un objeto en la isla.
import type { IslandItem } from '@/lib/constants/decor'
import { ISLAND_RADIUS } from '../layout'
import { freeGround } from '../props-kit'
import { radiusOf } from './placement-lite'

export { radiusOf }

export const MAX_R = ISLAND_RADIUS - 0.35   // nada más afuera que esto (borde de pasto)

// true si el objeto entra en (x, z) sin pisar la tarima, el torii, el estanque, el arroyo,
// los árboles, el camino ni otros objetos ya colocados
export function canPlace(itemId: string, x: number, z: number, others: IslandItem[], excludeId: string): boolean {
    const r = radiusOf(itemId)
    if (Math.hypot(x, z) > MAX_R - r * 0.6) return false
    if (!freeGround(x, z, r * 0.55)) return false
    for (const o of others) {
        if (!o.placed || o.id === excludeId) continue
        const min = (r + radiusOf(o.item_id)) * 0.85
        if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < min * min) return false
    }
    return true
}

// Candidatos ordenados: primero lo que se ve mejor desde la cámara (adelante y a los costados)
const CANDIDATES: { x: number; z: number }[] = (() => {
    const pts: { x: number; z: number; score: number }[] = []
    for (let x = -5.4; x <= 5.4; x += 0.3) {
        for (let z = -5.4; z <= 5.4; z += 0.3) {
            if (Math.hypot(x, z) > MAX_R) continue
            // preferimos z positivo (frente) y no demasiado lejos del centro
            const score = Math.hypot(x * 0.8, z - 2.6)
            pts.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, score })
        }
    }
    return pts.sort((a, b) => a.score - b.score).map(({ x, z }) => ({ x, z }))
})()

export function findFreeSpot(itemId: string, others: IslandItem[], excludeId: string): { x: number; z: number } | null {
    for (const c of CANDIDATES) {
        if (canPlace(itemId, c.x, c.z, others, excludeId)) return c
    }
    return null
}

// Mantiene el punto dentro de la isla (para que al arrastrar no se escape)
export function clampToIsland(x: number, z: number): [number, number] {
    const d = Math.hypot(x, z)
    if (d <= MAX_R) return [x, z]
    const k = MAX_R / d
    return [x * k, z * k]
}

// Lugar libre más cercano a (x, z), dentro de maxDist (imán al soltar el objeto)
export function findNearestSpot(
    itemId: string, x: number, z: number, others: IslandItem[], excludeId: string, maxDist = 1.6,
): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null
    let bestD = maxDist * maxDist
    const step = 0.15
    for (let dx = -maxDist; dx <= maxDist; dx += step) {
        for (let dz = -maxDist; dz <= maxDist; dz += step) {
            const d = dx * dx + dz * dz
            if (d >= bestD) continue
            const px = x + dx
            const pz = z + dz
            if (canPlace(itemId, px, pz, others, excludeId)) {
                best = { x: px, z: pz }
                bestD = d
            }
        }
    }
    return best
}
