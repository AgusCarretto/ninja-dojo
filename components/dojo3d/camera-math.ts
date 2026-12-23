// Matemática de la cámara libre (sin three, para poder testearla).
// zoom multiplica la distancia de juego: < 1 acerca, > 1 aleja.

export const ZOOM_MIN = 0.55
export const ZOOM_MAX = 2.4
export const TAP_PX = 8

/** Mantiene el punto que mira la cámara dentro del círculo del archipiélago */
export function clampTarget(x: number, z: number, radius: number): [number, number] {
    const d = Math.hypot(x, z)
    if (d <= radius) return [x, z]
    const k = radius / d
    return [x * k, z * k]
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Dos dedos: separarlos (span crece) acerca */
export function applyPinch(zoom: number, prevSpanPx: number, spanPx: number, min: number, max: number): number {
    if (prevSpanPx <= 0 || spanPx <= 0) return zoom
    return clamp(zoom * (prevSpanPx / spanPx), min, max)
}

/** Rueda del mouse: hacia abajo (deltaY > 0) aleja */
export function applyWheel(zoom: number, deltaY: number, min: number, max: number): number {
    return clamp(zoom * Math.exp(deltaY * 0.0012), min, max)
}

/** Si el dedo se movió menos que esto, fue un toque y no un arrastre */
export function isTap(movedPx: number): boolean {
    return movedPx < TAP_PX
}
