// Mapa de la isla flotante (vista desde arriba). +Z apunta hacia la cámara.
// La superficie de pasto está en y = 0. Todo lo que se apoye en la isla debe
// quedar dentro de ISLAND_RADIUS - 0.25 y fuera de las zonas ocupadas de abajo.

export const ISLAND_RADIUS = 6.0      // radio del borde superior (polígono regular)
export const ISLAND_SEGMENTS = 20     // lados del polígono del borde
export const ISLAND_BOTTOM_Y = -5.4   // punta inferior aproximada de la roca

export interface Circle { x: number; z: number; r: number }
export interface Rect { x0: number; x1: number; z0: number; z1: number }

// --- Zonas fijas (Island.tsx) ---
export const DECK_RECT: Rect = { x0: -1.9, x1: 1.9, z0: -1.35, z1: 2.1 }   // tarima + escalón (fuego y ninja van encima)
export const TORII_RECT: Rect = { x0: -2.1, x1: 2.1, z0: -2.75, z1: -2.15 }
export const LANTERN_SPOTS: Circle[] = [
    { x: -2.45, z: 1.35, r: 0.5 },
    { x: 2.45, z: 1.55, r: 0.5 },
]
export const NOBORI_SPOT: Circle = { x: 2.1, z: -0.95, r: 0.35 }
export const TREE_SPOTS: Circle[] = [
    { x: -5.1, z: -1.9, r: 0.95 },
    { x: 2.9, z: -4.6, r: 0.95 },
    { x: 5.0, z: -2.9, r: 0.95 },
    { x: 4.9, z: 1.9, r: 0.95 },
    { x: -4.9, z: 2.3, r: 0.95 },
]

// --- Zonas de IslandProps.tsx ---
export const PAGODA_SPOT: Circle = { x: 0, z: -4.5, r: 1.35 }          // detrás del torii, la enmarca
export const HILL_SPOT: Circle = { x: -3.3, z: -3.7, r: 1.25 }          // colina rocosa con cascada
export const POND_SPOT: Circle = { x: -2.95, z: -1.25, r: 1.0 }         // estanque al pie de la cascada
export const STREAM_END = { x: -5.85, z: 0.2 }                          // el arroyo sale del estanque y cae por el borde acá
export const PATH_RECT: Rect = { x0: -0.6, x1: 0.6, z0: 2.15, z1: 5.6 } // camino de piedras hacia adelante
export const LANTERN_STRING = { a: { x: 3.3, z: -2.9 }, b: { x: 5.0, z: -0.6 } } // guirnalda de farolitos

export function insideRect(x: number, z: number, r: Rect, pad = 0): boolean {
    return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad
}

export function insideCircle(x: number, z: number, c: Circle, pad = 0): boolean {
    const dx = x - c.x
    const dz = z - c.z
    return dx * dx + dz * dz < (c.r + pad) * (c.r + pad)
}

// true si el punto cae sobre algo ya ocupado (para esparcir pasto, flores, piedras)
export function isOccupied(x: number, z: number, pad = 0.1): boolean {
    if (Math.hypot(x, z) > ISLAND_RADIUS - 0.3) return true
    const rects = [DECK_RECT, TORII_RECT, PATH_RECT]
    const circles = [...LANTERN_SPOTS, NOBORI_SPOT, ...TREE_SPOTS, PAGODA_SPOT, HILL_SPOT, POND_SPOT]
    return rects.some(r => insideRect(x, z, r, pad)) || circles.some(c => insideCircle(x, z, c, pad))
}
