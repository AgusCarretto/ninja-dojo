// Reglas de colocación: dónde entra un objeto en la isla principal y en las islitas abiertas.
import type { IslandItem } from '@/lib/constants/decor'
import { landAt, zoneById } from '@/lib/island/zones'
import { clampToLand, zoneAllows, zoneCandidates } from '@/lib/island/zone-placement'
import { ISLAND_RADIUS } from '../layout'
import { freeGround } from '../props-kit'
import { radiusOf } from './placement-lite'

export { radiusOf, clampToLand }

export const MAX_R = ISLAND_RADIUS - 0.35   // nada más afuera que esto (borde de pasto)

// true si el objeto entra en (x, z): en la principal sin pisar la tarima, el torii, el estanque,
// el arroyo, los árboles ni el camino; en una islita abierta (por nivel) fuera de sus piezas
// fijas; y nunca encima de otros objetos ya colocados
export function canPlace(itemId: string, x: number, z: number, others: IslandItem[], excludeId: string, level: number): boolean {
    const r = radiusOf(itemId)
    const land = landAt(x, z, level)
    if (land === null) return false
    if (land === 'main') {
        if (Math.hypot(x, z) > MAX_R - r * 0.6) return false
        if (!freeGround(x, z, r * 0.55)) return false
    } else if (!zoneAllows(zoneById(land), x, z, r)) return false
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

// near: lo que está mirando la cámara. Si mira lejos del centro (otra islita), se busca primero ahí.
export function findFreeSpot(
    itemId: string, others: IslandItem[], excludeId: string, level: number, near?: { x: number; z: number },
): { x: number; z: number } | null {
    let list = [...CANDIDATES, ...zoneCandidates(level)]
    if (near && Math.hypot(near.x, near.z) > 3) {
        const d = (c: { x: number; z: number }) => (c.x - near.x) ** 2 + (c.z - near.z) ** 2
        list = list.sort((a, b) => d(a) - d(b))
    }
    for (const c of list) {
        if (canPlace(itemId, c.x, c.z, others, excludeId, level)) return c
    }
    return null
}

// Lugar libre más cercano a (x, z), dentro de maxDist (imán al soltar el objeto)
export function findNearestSpot(
    itemId: string, x: number, z: number, others: IslandItem[], excludeId: string, level: number, maxDist = 1.6,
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
            if (canPlace(itemId, px, pz, others, excludeId, level)) {
                best = { x: px, z: pz }
                bestD = d
            }
        }
    }
    return best
}
