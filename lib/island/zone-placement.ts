// Dónde se puede decorar en las islitas del archipiélago (la isla principal sigue con
// sus reglas en components/dojo3d/editor/placement.ts).
import { MAIN_LAND_R, ZONES, ZONE_LAND_MARGIN, landAt, type ZoneDef } from './zones.ts'

const BRIDGE_CLEAR = 0.6   // la llegada del puente queda libre para que se vea el paso

/** true si un objeto de radio r entra en (x, z) de esa islita: lejos del borde, de sus piezas fijas y del puente */
export function zoneAllows(zone: ZoneDef, x: number, z: number, r: number): boolean {
    const { x: cx, z: cz } = zone.center
    if (Math.hypot(x - cx, z - cz) > zone.radius - ZONE_LAND_MARGIN - r * 0.6) return false
    for (const b of zone.blocked) {
        if (Math.hypot(x - (cx + b.x), z - (cz + b.z)) < b.r + r * 0.55) return false
    }
    if (Math.hypot(x - zone.bridge.to.x, z - zone.bridge.to.z) < BRIDGE_CLEAR + r * 0.55) return false
    return true
}

/** El punto, o si cae al agua, el borde más cercano de la tierra abierta (principal o islita) */
export function clampToLand(x: number, z: number, level: number): [number, number] {
    if (landAt(x, z, level) !== null) return [x, z]
    const options: [number, number][] = []
    const d = Math.hypot(x, z)
    const k = (MAIN_LAND_R * (1 - 1e-12)) / d
    options.push([x * k, z * k])
    for (const zd of ZONES) {
        if (level < zd.level) continue
        const dx = x - zd.center.x
        const dz = z - zd.center.z
        const dd = Math.hypot(dx, dz)
        const R = (zd.radius - ZONE_LAND_MARGIN) * (1 - 1e-12)
        options.push(dd === 0 ? [zd.center.x, zd.center.z] : [zd.center.x + dx * (R / dd), zd.center.z + dz * (R / dd)])
    }
    let best = options[0]
    let bestD = Infinity
    for (const p of options) {
        const dist = Math.hypot(p[0] - x, p[1] - z)
        if (dist < bestD) { best = p; bestD = dist }
    }
    return best
}

const cache = new Map<string, { x: number; z: number }[]>()

/** Lugares candidatos en las islitas abiertas (de la más vieja a la más nueva, del centro hacia afuera) */
export function zoneCandidates(level: number): { x: number; z: number }[] {
    const open = ZONES.filter(zd => level >= zd.level)
    const key = open.map(zd => zd.id).join(',')
    const hit = cache.get(key)
    if (hit) return hit
    const out: { x: number; z: number }[] = []
    for (const zd of open) {
        const pts: { x: number; z: number; d: number }[] = []
        const R = zd.radius
        for (let dx = -R; dx <= R; dx += 0.35) {
            for (let dz = -R; dz <= R; dz += 0.35) {
                const x = Math.round((zd.center.x + dx) * 100) / 100
                const z = Math.round((zd.center.z + dz) * 100) / 100
                if (!zoneAllows(zd, x, z, 0)) continue
                pts.push({ x, z, d: Math.hypot(dx, dz) })
            }
        }
        pts.sort((a, b) => a.d - b.d).forEach(({ x, z }) => out.push({ x, z }))
    }
    cache.set(key, out)
    return out
}
