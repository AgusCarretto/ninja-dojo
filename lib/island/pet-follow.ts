// Mascota del ninja: camina sobre el rastro que deja el ninja (nunca corta camino, así no
// atraviesa objetos ni se cae de la isla) hasta quedar a PET_GAP de él. Quieta, se sienta
// con él o se duerme. Puro (sin three) para poder probarlo.
import { HOME, groundY, segmentClear, walkable, type Obstacle, type Pt } from './ninja-walk.ts'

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
    back: Pt[]         // por dónde vino (lo último al final): para abrirle paso al ninja
    nx: number         // dónde estaba el ninja el cuadro anterior
    yielding: boolean  // abriéndole paso
    nz: number
}

export interface PetNinja { x: number; z: number; y: number; sitting: boolean }
export interface PetCtx { awake: boolean; night: boolean; level: number; obs?: Obstacle[] }

export const PET_GAP = 0.55
const SPEED = 1.0           // un poco más rápida que el ninja (0.85): lo alcanza
const RUN = 1.7             // si quedó lejos, trota
const DROP = 0.05           // cada cuánto deja un punto el ninja
const JUMP = 1.6            // un salto así no es caminar: reaparece con él
const SIT_AFTER = 0.6
const SLEEP_AFTER = 1.5
const MAKE_WAY = 0.42       // si el ninja viene de frente y está así de cerca, le abre paso
const BACK_LEN = 240        // cuántos puntos de "por dónde vino" recuerda (~12 m, la isla entera)
const RETRACE = 0.1         // el ninja pisa su propio rastro: el tramo de ida y vuelta se borra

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
        back: [{ ...PET_HOME }], nx: HOME.x, nz: HOME.z, yielding: false,
    }
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z)

function turnTo(from: number, to: number, k: number): number {
    let d = to - from
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    let r = from + d * Math.min(1, k)
    while (r > Math.PI) r -= Math.PI * 2
    while (r < -Math.PI) r += Math.PI * 2
    return r
}

// Dónde aparece si el ninja saltó: en casa, su lugar; si no, a PET_GAP de él, del lado de
// donde venía, en un lugar libre y con camino derecho hasta él (si no hay, junto a él)
function placeNear(p: PetState, ninja: Pt, ctx: PetCtx): void {
    if (dist(ninja, HOME) < 0.3) {
        p.x = PET_HOME.x
        p.z = PET_HOME.z
        return
    }
    const obs = ctx.obs ?? []
    const from = Math.atan2(p.x - ninja.x, p.z - ninja.z)
    for (let i = 0; i < 12; i++) {
        const a = from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6)
        const q = { x: ninja.x + Math.sin(a) * PET_GAP, z: ninja.z + Math.cos(a) * PET_GAP }
        if (walkable(q.x, q.z, ctx.level, obs) && segmentClear(q, ninja, ctx.level, obs)) {
            p.x = q.x
            p.z = q.z
            return
        }
    }
    p.x = ninja.x
    p.z = ninja.z
}

function remember(p: PetState): void {
    const b = p.back[p.back.length - 1]
    if (b && dist(b, p) < DROP) return
    p.back.push({ x: p.x, z: p.z })
    if (p.back.length > BACK_LEN) p.back.shift()
}

function moved(p: PetState, dt: number): void {
    p.speed = Math.min(1.25, p.speed + dt * 6)
    p.phase += dt * RUN * 13
    p.mode = 'walk'
    p.still = 0
}

// Un paso para dejarlo pasar: hacia su costado, alejándose, en diagonal, al otro costado o
// adelante (hacia donde va el ninja); el primero con piso (y piso un poco más allá)
function stepAside(p: PetState, ninja: Pt, mx: number, mz: number, ctx: PetCtx, dt: number): boolean {
    const obs = ctx.obs ?? []
    const ml = Math.hypot(mx, mz) || 1
    const ux = mx / ml, uz = mz / ml
    let sx = -uz, sz = ux
    if (sx * (p.x - ninja.x) + sz * (p.z - ninja.z) < 0) { sx = -sx; sz = -sz }
    const rl = dist(p, ninja) || 1
    const rx = (p.x - ninja.x) / rl, rz = (p.z - ninja.z) / rl
    const dirs: [number, number][] = [[sx, sz], [rx, rz], [sx + rx, sz + rz], [sx + ux, sz + uz], [-sx, -sz], [ux, uz]]
    const step = RUN * dt
    for (const [dx, dz] of dirs) {
        const l = Math.hypot(dx, dz)
        if (l < 1e-6) continue
        const vx = dx / l, vz = dz / l
        const q = { x: p.x + vx * step, z: p.z + vz * step }
        if (!walkable(q.x, q.z, ctx.level, obs) || !walkable(p.x + vx * 0.12, p.z + vz * 0.12, ctx.level, obs)) continue
        p.yaw = turnTo(p.yaw, Math.atan2(vx, vz), dt * 14)
        p.x = q.x
        p.z = q.z
        return true
    }
    return false
}

export function stepPet(p: PetState, ninja: PetNinja, ctx: PetCtx, dt: number): void {
    // el ninja deja rastro; si saltó lejos (volvió a casa de golpe) la mascota va con él
    const last = p.trail[p.trail.length - 1] ?? p
    const gap = dist(ninja, last)
    const mx = ninja.x - p.nx
    const mz = ninja.z - p.nz
    p.nx = ninja.x
    p.nz = ninja.z
    if (gap > JUMP) {
        placeNear(p, ninja, ctx)
        p.trail = []
        p.back = [{ x: p.x, z: p.z }]
    } else if (gap > DROP) {
        // si vuelve sobre sus pasos, la mascota no tiene por qué ir hasta la punta y volver
        let cut = -1
        for (let i = p.trail.length - 5; i >= 0; i--) {
            if (dist(p.trail[i], ninja) < RETRACE) { cut = i; break }
        }
        if (cut >= 0) p.trail.length = cut + 1
        else p.trail.push({ x: ninja.x, z: ninja.z })
    }

    // cuánto camino le queda hasta el ninja (por el rastro)
    let left = 0
    let prev: Pt = p
    for (const q of p.trail) { left += dist(prev, q); prev = q }
    left += dist(prev, ninja)

    // el ninja se le viene encima: le abre paso. Si ya no le queda rastro por delante
    // (el ninja vuelve por donde vino) retrocede por su propio camino, que ya pisó; si no,
    // un paso al costado hacia donde haya piso. Una vez que empieza, sigue hasta quedar
    // cómoda (sin prender y apagar el paso en el límite)
    const near = dist(p, ninja)
    const moving = Math.hypot(mx, mz) > 1e-4
    const coming = moving && mx * (p.x - ninja.x) + mz * (p.z - ninja.z) > 0
    while (p.back.length && dist(p.back[p.back.length - 1], p) < 0.02) p.back.pop()
    if (p.yielding) {
        if (near > MAKE_WAY + 0.12 || !moving) p.yielding = false
    } else if (near < MAKE_WAY && coming) {
        p.yielding = true
    }
    if (p.yielding) {
        const back = p.back[p.back.length - 1]
        // volver por su camino sirve solo si ese paso la aleja del ninja (no si cruza por él)
        if (left < PET_GAP + 0.1 && back && (back.x - p.x) * (p.x - ninja.x) + (back.z - p.z) * (p.z - ninja.z) > 0) {
            p.trail = []
            let step = RUN * dt
            while (step > 1e-6 && p.back.length) {
                const q = p.back[p.back.length - 1]
                const d = dist(p, q)
                if (d > 1e-6) p.yaw = turnTo(p.yaw, Math.atan2(q.x - p.x, q.z - p.z), dt * 14)
                if (d <= step) {
                    p.x = q.x
                    p.z = q.z
                    step -= d
                    p.back.pop()
                } else {
                    p.x += ((q.x - p.x) / d) * step
                    p.z += ((q.z - p.z) / d) * step
                    step = 0
                }
            }
            moved(p, dt)
        } else if (stepAside(p, ninja, mx, mz, ctx, dt)) {
            moved(p, dt)
        } else {
            p.speed = Math.max(0, p.speed - dt * 5)
        }
        p.y = groundY(p.x, p.z, ctx.level)
        return
    }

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
            remember(p)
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
        // el paso no se corta por un cuadro quieta: recién después de un ratito
        else if (p.mode === 'walk' && p.still < 0.15) p.mode = 'walk'
        else if (!sleepy && !ninja.sitting) p.mode = 'idle'
        else if (p.mode === 'walk') p.mode = 'idle'
    }
    p.y = groundY(p.x, p.z, ctx.level)
}
