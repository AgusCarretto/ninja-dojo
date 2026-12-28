// Archipiélago: islitas que se abren al subir de nivel, unidas a la isla principal por
// puentes. Sumar una zona = sumar una fila a ZONES (y su arte en components/dojo3d/zones).
// Coordenadas del mundo de la isla: centro de la isla principal en (0, 0), +Z hacia la
// cámara, superficie de pasto de todas las islas en y = 0.
// La geometría está repetida en SQL (public.island_land_ok): si se mueve una zona acá,
// moverla también allá (el smoke test del archipiélago compara las dos).

export type ZoneId = 'bamboo' | 'onsen' | 'zen'
export type ZoneState = 'locked' | 'open'

interface Point { x: number; z: number }

export interface ZoneDef {
    id: ZoneId
    name: string
    emoji: string
    level: number
    center: Point
    radius: number
    bridge: { from: Point; to: Point }
    /** piezas fijas de la zona (no se puede decorar encima); coords relativas al centro */
    blocked: { x: number; z: number; r: number }[]
}

const MAIN_EDGE = 6.0          // = ISLAND_RADIUS de components/dojo3d/layout.ts
export const MAIN_LAND_R = MAIN_EDGE - 0.35
export const ZONE_LAND_MARGIN = 0.35

// El puente sale del borde de la principal y llega al borde de la islita, sobre la recta entre centros
function bridgeTo(center: Point, radius: number): { from: Point; to: Point } {
    const d = Math.hypot(center.x, center.z)
    const ux = center.x / d
    const uz = center.z / d
    const r3 = (n: number) => Math.round(n * 1000) / 1000
    return {
        from: { x: r3(ux * (MAIN_EDGE - 0.15)), z: r3(uz * (MAIN_EDGE - 0.15)) },
        to: { x: r3(center.x - ux * (radius - 0.15)), z: r3(center.z - uz * (radius - 0.15)) },
    }
}

function zone(z: Omit<ZoneDef, 'bridge'>): ZoneDef {
    return { ...z, bridge: bridgeTo(z.center, z.radius) }
}

export const ZONES: ZoneDef[] = [
    zone({
        id: 'bamboo', name: 'Bosque de Bambú', emoji: '🎋', level: 4,
        center: { x: -9.5, z: -6.5 }, radius: 3.4,
        // bambusales, farol
        blocked: [{ x: -1.3, z: -1.1, r: 1.0 }, { x: 1.4, z: -1.5, r: 0.85 }, { x: 0.1, z: -2.5, r: 0.7 }, { x: 1.7, z: 0.9, r: 0.4 }],
    }),
    zone({
        id: 'onsen', name: 'Aguas Termales', emoji: '♨️', level: 7,
        // a la derecha y un poco adelante: el puente pasa entre la guirnalda y el árbol de la derecha
        center: { x: 10.6, z: 0.8 }, radius: 3.4,
        // pileta (con el mono), cerco y balde, arce, farol
        blocked: [{ x: 0.2, z: -0.5, r: 1.45 }, { x: -1.6, z: -1.9, r: 0.6 }, { x: 1.9, z: -2.1, r: 0.6 }, { x: -1.9, z: 1.0, r: 0.4 }],
    }),
    zone({
        id: 'zen', name: 'Jardín Zen', emoji: '🪷', level: 10,
        center: { x: 0.5, z: -13 }, radius: 3.8,
        // jardín de arena, campana, cerezos, farol
        blocked: [{ x: 0.3, z: -0.7, r: 1.35 }, { x: -2.0, z: -1.5, r: 0.6 }, { x: 2.2, z: -2.0, r: 0.7 }, { x: -0.6, z: -2.9, r: 0.6 }, { x: 2.3, z: 1.0, r: 0.4 }],
    }),
]

/** Círculo (centrado en la isla principal) que contiene todo el archipiélago: límite de la cámara */
export const ARCHIPELAGO_RADIUS = Math.ceil(Math.max(...ZONES.map(z => Math.hypot(z.center.x, z.center.z) + z.radius)) + 1)

export function zoneStates(level: number): Record<ZoneId, ZoneState> {
    const out = {} as Record<ZoneId, ZoneState>
    for (const z of ZONES) out[z.id] = level >= z.level ? 'open' : 'locked'
    return out
}

/** Zonas abiertas que el dueño todavía no vio festejar, en orden de nivel. null = no se sabe → ninguna. */
export function pendingZones(level: number, zonesSeen: number | null): ZoneId[] {
    if (zonesSeen === null) return []
    return ZONES.filter(z => level >= z.level && z.level > zonesSeen).map(z => z.id)
}

/** Qué tierra hay en (x, z) para alguien de ese nivel: la principal, una zona abierta o nada */
export function landAt(x: number, z: number, level: number): 'main' | ZoneId | null {
    if (Math.hypot(x, z) <= MAIN_LAND_R) return 'main'
    for (const zd of ZONES) {
        if (level < zd.level) continue
        if (Math.hypot(x - zd.center.x, z - zd.center.z) <= zd.radius - ZONE_LAND_MARGIN) return zd.id
    }
    return null
}

export function zoneById(id: ZoneId): ZoneDef {
    return ZONES.find(z => z.id === id)!
}

export function zoneLockLabel(z: ZoneDef): string {
    return `🔒 Nivel ${z.level} · ${z.name}`
}

/** La zona que se abre justo al llegar a ese nivel (para el festejo de nivel), o null */
export function zoneOpenedAt(level: number): ZoneDef | null {
    return ZONES.find(z => z.level === level) ?? null
}
