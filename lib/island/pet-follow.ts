// Mascota del ninja: camina sobre el rastro que deja el ninja (nunca corta camino, así no
// atraviesa objetos ni se cae de la isla) hasta quedar a PET_GAP de él. Quieta, se sienta
// con él o se duerme. Puro (sin three) para poder probarlo.
import { HOME, groundY, type Pt } from './ninja-walk.ts'

export type PetMode = 'walk' | 'idle' | 'sit' | 'sleep'

export interface PetState {
    x: number
    y: number
    z: number
    yaw: number
    speed: number      // 0 quieta … 1 caminando (para el paso)
    phase: number      // fase del paso (radianes)
    mode: PetMode
    still: number      // segundos sin caminar
    trail: Pt[]        // lo que le falta recorrer, del más viejo al ninja
}

export interface PetNinja { x: number; z: number; y: number; sitting: boolean }
export interface PetCtx { awake: boolean; night: boolean; level: number }

export const PET_GAP = 0.55
const SPEED = 1.0           // un poco más rápida que el ninja (0.85): lo alcanza
const RUN = 1.7             // si quedó lejos, trota
const DROP = 0.05           // cada cuánto deja un punto el ninja
const JUMP = 1.6            // un salto así no es caminar: reaparece con él
const SIT_AFTER = 0.6
const SLEEP_AFTER = 1.5

// al lado del almohadón del ninja, un poco adelante y a su izquierda
const fwd = { x: Math.sin(HOME.yaw), z: Math.cos(HOME.yaw) }
const left = { x: Math.cos(HOME.yaw), z: -Math.sin(HOME.yaw) }
export const PET_HOME: Pt = {
    x: Math.round((HOME.x + fwd.x * 0.25 - left.x * 0.35) * 1000) / 1000,
    z: Math.round((HOME.z + fwd.z * 0.25 - left.z * 0.35) * 1000) / 1000,
}

export function createPet(): PetState {
    return {
        x: PET_HOME.x, y: groundY(PET_HOME.x, PET_HOME.z, 1), z: PET_HOME.z,
        yaw: HOME.yaw, speed: 0, phase: 0, mode: 'sit', still: SIT_AFTER, trail: [],
    }
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z)

function turnTo(from: number, to: number, k: number): number {
    let d = to - from
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return from + d * Math.min(1, k)
}

export function stepPet(p: PetState, ninja: PetNinja, ctx: PetCtx, dt: number): void {
    // el ninja deja rastro; si saltó lejos (volvió a casa de golpe) la mascota va con él
    const last = p.trail[p.trail.length - 1] ?? p
    const gap = dist(ninja, last)
    if (gap > JUMP) {
        p.x = ninja.x
        p.z = ninja.z
        p.trail = []
    } else if (gap > DROP) {
        p.trail.push({ x: ninja.x, z: ninja.z })
    }

    // cuánto camino le queda hasta el ninja (por el rastro)
    let left = 0
    let prev: Pt = p
    for (const q of p.trail) { left += dist(prev, q); prev = q }
    left += dist(prev, ninja)

    const want = left - PET_GAP
    if (want > 0.01 && p.trail.length) {
        const v = left > PET_GAP + 0.8 ? RUN : SPEED
        let step = Math.min(v * dt, want)
        while (step > 1e-6 && p.trail.length) {
            const q = p.trail[0]
            const d = dist(p, q)
            if (d > 1e-6) p.yaw = turnTo(p.yaw, Math.atan2(q.x - p.x, q.z - p.z), dt * 14)
            if (d <= step) {
                p.x = q.x
                p.z = q.z
                step -= d
                p.trail.shift()
            } else {
                p.x += ((q.x - p.x) / d) * step
                p.z += ((q.z - p.z) / d) * step
                step = 0
            }
        }
        p.speed = Math.min(1, p.speed + dt * 6) * (v === RUN ? 1.25 : 1)
        p.phase += dt * v * 13
        p.mode = 'walk'
        p.still = 0
    } else {
        p.speed = Math.max(0, p.speed - dt * 5)
        p.still += dt
        // quieta: mira al ninja
        if (dist(p, ninja) > 0.05) p.yaw = turnTo(p.yaw, Math.atan2(ninja.x - p.x, ninja.z - p.z), dt * 3)
        const sleepy = !ctx.awake || (ctx.night && ninja.sitting)
        if (sleepy && p.still >= SLEEP_AFTER) p.mode = 'sleep'
        else if (!sleepy && ninja.sitting && p.still >= SIT_AFTER) p.mode = 'sit'
        else if (!sleepy && !ninja.sitting) p.mode = 'idle'
        else if (p.mode === 'walk') p.mode = 'idle'
    }
    p.y = groundY(p.x, p.z, ctx.level)
}
