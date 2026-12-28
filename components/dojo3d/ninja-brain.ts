// Qué hace el ninja en cada momento. Sin React ni three: estado plano que la escena lee
// en cada cuadro (posición, rumbo, cuánto está parado, fase del paso).
//
// sit (medita en el almohadón) → rise (se para) → walk (va a un lugar) → look (mira)
// → walk (otro lugar o de vuelta) → settle (se sienta) → sit …

import { HOME, NINJA_R, groundY, planPath, pointsOfInterest, type Obstacle, type Poi, type Pt } from '../../lib/island/ninja-walk.ts'

export type Mode = 'sit' | 'rise' | 'walk' | 'look' | 'settle'

export interface BrainCtx {
    level: number
    obs: Obstacle[]
    awake: boolean
    night: boolean
    editing: boolean
}

export interface Brain {
    x: number
    y: number
    z: number
    yaw: number
    stand: number      // 0 sentado … 1 parado
    phase: number      // fase del paso (radianes)
    speed: number      // 0 quieto … 1 caminando
    lookYaw: number    // giro de la cabeza respecto del cuerpo
    mode: Mode
    timer: number
    path: Pt[]
    goingHome: boolean
    face: Pt | null    // a dónde mirar al llegar
    tapT: number       // segundos de pausa por un toque (0 = nada)
    tapYaw: number
    time: number
    rand: () => number
    poiKey: string
    pois: Poi[]
    obsKey: string | null  // objetos que tenía en cuenta el camino actual
}

const SPEED = 0.85
const RISE = 0.5
const SETTLE = 0.6

function mulberry(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

export function createBrain(seed: number): Brain {
    const rand = mulberry(seed)
    return {
        x: HOME.x, y: groundY(HOME.x, HOME.z, 1), z: HOME.z, yaw: HOME.yaw,
        stand: 0, phase: 0, speed: 0, lookYaw: 0,
        mode: 'sit', timer: 5 + rand() * 7, path: [], goingHome: false, face: null,
        tapT: 0, tapYaw: 0, time: 0, rand, poiKey: '', pois: [], obsKey: null,
    }
}

export function tapBrain(b: Brain, faceYaw: number): void {
    if (b.mode === 'sit' || b.mode === 'rise' || b.mode === 'settle') return
    b.tapT = 1.4
    b.tapYaw = faceYaw
}

const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const turn = (yaw: number, target: number, rate: number, dt: number) => yaw + angleTo(yaw, target) * (1 - Math.exp(-rate * dt))
const atHome = (b: Brain) => Math.hypot(b.x - HOME.x, b.z - HOME.z) < 0.05

function poisFor(b: Brain, ctx: BrainCtx): Poi[] {
    const key = `${ctx.level}|${ctx.obs.map(o => `${o.x.toFixed(2)},${o.z.toFixed(2)},${o.r}`).join(';')}`
    if (key !== b.poiKey) {
        b.poiKey = key
        b.pois = pointsOfInterest(ctx.level, ctx.obs)
    }
    return b.pois
}

function headHome(b: Brain, ctx: BrainCtx): void {
    b.goingHome = true
    b.face = null
    const path = planPath(b, HOME, ctx.level, ctx.obs)
    if (path) {
        b.path = path
        b.obsKey = obsKeyOf(ctx.obs)
        b.mode = 'walk'
        return
    }
    // sin camino (se cerró la islita donde estaba, o lo encerraron): aparece en el hogar
    b.x = HOME.x
    b.z = HOME.z
    b.path = []
    b.mode = 'settle'
    b.timer = SETTLE
}

function headSomewhere(b: Brain, ctx: BrainCtx): boolean {
    const pois = poisFor(b, ctx).filter(p => Math.hypot(p.x - b.x, p.z - b.z) > 1.2)
    for (let tries = 0; tries < 4 && pois.length; tries++) {
        const p = pois[Math.floor(b.rand() * pois.length)]
        const path = planPath(b, p, ctx.level, ctx.obs)
        if (!path) continue
        b.path = path
        b.obsKey = obsKeyOf(ctx.obs)
        b.goingHome = false
        b.face = { x: p.faceX, z: p.faceZ }
        b.mode = 'walk'
        return true
    }
    return false
}

const obsKeyOf = (obs: Obstacle[]) => obs.map(o => `${o.x.toFixed(2)},${o.z.toFixed(2)},${o.r}`).join(';')

// mismo destino, camino nuevo
function replanTo(b: Brain, ctx: BrainCtx): boolean {
    const end = b.path[b.path.length - 1]
    if (!end) return false
    const path = planPath(b, end, ctx.level, ctx.obs)
    if (!path) return false
    b.path = path
    b.obsKey = obsKeyOf(ctx.obs)
    return true
}

const sitTime = (b: Brain, ctx: BrainCtx) => (ctx.night ? 25 + b.rand() * 20 : 10 + b.rand() * 12)

export function stepBrain(b: Brain, ctx: BrainCtx, rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.1)
    b.time += dt
    const wantHome = !ctx.awake || ctx.editing
    const damp = (v: number, to: number, rate: number) => v + (to - v) * (1 - Math.exp(-rate * dt))

    if (b.tapT > 0) b.tapT = Math.max(0, b.tapT - dt)
    const paused = b.tapT > 0

    switch (b.mode) {
        case 'sit': {
            b.stand = Math.max(0, b.stand - dt / SETTLE)
            b.speed = 0
            b.yaw = turn(b.yaw, HOME.yaw, 6, dt)
            b.lookYaw = damp(b.lookYaw, 0, 3)
            // decorando o dormido no cuenta: al volver espera unos segundos (y no arma el mapa
            // justo en la transición de la cámara)
            b.timer = wantHome ? Math.max(b.timer, 3) : b.timer - dt
            if (!wantHome && b.timer <= 0) {
                if (headSomewhere(b, ctx)) {
                    b.mode = 'rise'
                    b.timer = RISE
                } else b.timer = 2
            }
            break
        }
        case 'rise': {
            b.stand = Math.min(1, b.stand + dt / RISE)
            b.timer -= dt
            if (b.timer <= 0) b.mode = 'walk'
            break
        }
        case 'walk': {
            if (wantHome && !b.goingHome) { headHome(b, ctx); break }
            // cambiaron los objetos (pusieron o movieron uno): rearmar el camino desde donde está
            const key = obsKeyOf(ctx.obs)
            if (b.obsKey !== null && b.obsKey !== key) {
                b.obsKey = key
                if (b.goingHome) headHome(b, ctx)
                else if (!replanTo(b, ctx)) headHome(b, ctx)
                break
            }
            b.obsKey = key
            const target = b.path[0]
            if (!target) {
                if (b.goingHome) { b.mode = 'settle'; b.timer = SETTLE }
                else { b.mode = 'look'; b.timer = 2.5 + b.rand() * 2.5 }
                break
            }
            const dx = target.x - b.x
            const dz = target.z - b.z
            const dist = Math.hypot(dx, dz)
            const heading = Math.atan2(dx, dz)
            b.yaw = turn(b.yaw, paused ? b.tapYaw : heading, paused ? 10 : 8, dt)
            // arranca de a poco y frena al girar fuerte
            const aligned = Math.max(0, Math.cos(angleTo(b.yaw, heading)))
            b.speed = damp(b.speed, paused ? 0 : aligned, paused ? 12 : 4)
            b.lookYaw = damp(b.lookYaw, 0, 3)
            const step = Math.min(dist, SPEED * b.speed * dt)
            if (dist < 1e-4) { b.path.shift(); break }
            const nx = b.x + (dx / dist) * step
            const nz = b.z + (dz / dist) * step
            // el mapa fijo ya lo validó el camino (chequear cada paso contra él traba en esquinas
            // finas): acá solo cuentan los objetos que aparecen después. Si ya está pisando uno, sale.
            const onObs = (x: number, z: number) => ctx.obs.some(o => Math.hypot(x - o.x, z - o.z) < o.r + NINJA_R)
            if (!onObs(b.x, b.z) && onObs(nx, nz) && !atHome({ ...b, x: nx, z: nz } as Brain)) {
                // algo apareció en el camino: armar otro
                b.speed = 0
                if (b.goingHome) headHome(b, ctx)
                else if (!headSomewhere(b, ctx)) headHome(b, ctx)
                break
            }
            b.x = nx
            b.z = nz
            b.phase += step * 9
            if (step >= dist - 1e-6) b.path.shift()
            break
        }
        case 'look': {
            if (wantHome) { headHome(b, ctx); break }
            b.speed = damp(b.speed, 0, 6)
            const face = paused ? b.tapYaw : b.face ? Math.atan2(b.face.x - b.x, b.face.z - b.z) : b.yaw
            b.yaw = turn(b.yaw, face, 5, dt)
            b.lookYaw = damp(b.lookYaw, paused ? 0 : Math.sin(b.time * 0.9) * 0.55, 3)
            if (!paused) b.timer -= dt
            if (b.timer <= 0) {
                if (b.rand() < 0.45 || !headSomewhere(b, ctx)) headHome(b, ctx)
            }
            break
        }
        case 'settle': {
            b.speed = damp(b.speed, 0, 10)
            b.yaw = turn(b.yaw, HOME.yaw, 8, dt)
            b.stand = Math.max(0, b.stand - dt / SETTLE)
            b.timer -= dt
            if (b.timer <= 0 && b.stand <= 0) {
                b.mode = 'sit'
                b.timer = sitTime(b, ctx)
                b.goingHome = false
            }
            break
        }
    }
    b.y = damp(b.y, groundY(b.x, b.z, ctx.level), 14)
}
