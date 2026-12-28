// Por dónde puede caminar el ninja: la isla principal (tarima y camino de piedras incluidos),
// las islitas abiertas y sus puentes; nunca sobre piezas fijas, el fogón, objetos colocados
// ni agua. Los caminos se arman con A* sobre una grilla y se alisan con tramos rectos.

import { MAIN_LAND_R, ZONES, ZONE_LAND_MARGIN, type ZoneDef, type ZoneId, type ZoneState } from './zones.ts'
import { DECOR_BY_ID } from '../constants/decor.ts'
import {
    DECK_RECT, HILL_SPOT, LANTERN_SPOTS, LANTERN_STRING, NOBORI_SPOT, PAGODA_SPOT, POND_SPOT, TORII_RECT, TREE_SPOTS,
    insideCircle, insideRect, type Circle,
} from '../../components/dojo3d/layout.ts'

export const NINJA_R = 0.22
export const HOME = { x: -1.15, z: 0.5, yaw: 0.55 }
const DECK_TOP = 0.22
const STEP_Z = 1.75            // desde acá hacia adelante está el escalón de la tarima
const BRIDGE_HALF = 0.3        // medio ancho caminable del puente
const FIRE: Circle = { x: 0, z: -0.3, r: 0.6 }
const PLINTH = 0.92             // medio lado del basamento de la pagoda (props-build.ts)
const PLINTH_TOP = 0.34

export interface Obstacle { x: number; z: number; r: number }
export interface Pt { x: number; z: number }

// huellas para caminar: más chicas que las de layout.ts (esas reservan lugar para esparcir pasto);
// los árboles cuentan por el tronco (la copa queda por encima de la cabeza)
const shrink = (c: Circle, r: number): Circle => ({ x: c.x, z: c.z, r })
const FIXED: Circle[] = [
    ...LANTERN_SPOTS.map(c => shrink(c, 0.3)), shrink(NOBORI_SPOT, 0.2), ...TREE_SPOTS.map(c => shrink(c, 0.4)),
    // la pagoda: solo el cuerpo (los aleros quedan por encima de la cabeza); el basamento se pisa
    shrink(PAGODA_SPOT, 0.55), shrink(HILL_SPOT, 1.0), shrink(POND_SPOT, 0.9),
    // tsukubai y hokora (props-kit.ts, que importa three: copiados acá)
    { x: 2.5, z: 3.2, r: 0.45 }, { x: -2.75, z: 3.45, r: 0.4 },
    // postes de la guirnalda de farolitos
    { x: LANTERN_STRING.a.x, z: LANTERN_STRING.a.z, r: 0.2 },
    { x: LANTERN_STRING.b.x, z: LANTERN_STRING.b.z, r: 0.2 },
]

export function obstaclesFrom(items: { item_id: string; x: number; z: number; placed: boolean }[]): Obstacle[] {
    return items.filter(i => i.placed).map(i => ({ x: i.x, z: i.z, r: DECOR_BY_ID[i.item_id]?.radius ?? 0.4 }))
}

const openZones = (level: number) => ZONES.filter(z => level >= z.level)

/** Nivel para caminar: no pasa de la primera islita que todavía se ve cerrada (su escena no se mostró) */
export function walkLevel(level: number, shown: Record<ZoneId, ZoneState>): number {
    for (const z of [...ZONES].sort((a, b) => a.level - b.level)) {
        if (level >= z.level && shown[z.id] !== 'open') return z.level - 1
    }
    return level
}

const BRIDGE_LAND = 0.6        // el puente se pisa también un poco sobre cada orilla (une con la tierra)

/** t a lo largo del puente (0–1 sobre el agua, apenas fuera de ese rango sobre las orillas); null si no está encima */
function onBridge(zone: ZoneDef, x: number, z: number): number | null {
    const { from, to } = zone.bridge
    const dx = to.x - from.x
    const dz = to.z - from.z
    const len = Math.hypot(dx, dz)
    const t = ((x - from.x) * dx + (z - from.z) * dz) / (len * len)
    const ext = BRIDGE_LAND / len
    if (t < -ext || t > 1 + ext) return null
    const px = from.x + dx * t
    const pz = from.z + dz * t
    return Math.hypot(x - px, z - pz) <= BRIDGE_HALF ? t : null
}

function onMain(x: number, z: number): boolean {
    if (Math.hypot(x, z) > MAIN_LAND_R - NINJA_R) return false
    if (insideRect(x, z, TORII_RECT, NINJA_R)) return false
    if (insideCircle(x, z, FIRE, NINJA_R)) return false
    return !FIXED.some(c => insideCircle(x, z, c, NINJA_R))
}

function onZone(zone: ZoneDef, x: number, z: number): boolean {
    const { x: cx, z: cz } = zone.center
    if (Math.hypot(x - cx, z - cz) > zone.radius - ZONE_LAND_MARGIN - NINJA_R) return false
    return !zone.blocked.some(b => Math.hypot(x - (cx + b.x), z - (cz + b.z)) < b.r + NINJA_R)
}

export function walkable(x: number, z: number, level: number, obs: Obstacle[]): boolean {
    if (obs.some(o => Math.hypot(x - o.x, z - o.z) < o.r + NINJA_R)) return false
    if (onMain(x, z)) return true
    for (const zone of openZones(level)) {
        if (onZone(zone, x, z) || onBridge(zone, x, z) !== null) return true
    }
    return false
}

export function groundY(x: number, z: number, level: number): number {
    if (Math.hypot(x, z) > MAIN_LAND_R) {
        for (const zone of openZones(level)) {
            const t = onBridge(zone, x, z)
            if (t !== null) return t <= 0 || t >= 1 ? 0 : -0.05 - 0.28 * Math.sin(Math.PI * t) + 0.03
        }
        return 0
    }
    if (insideRect(x, z, DECK_RECT)) return z > STEP_Z ? DECK_TOP / 2 : DECK_TOP
    if (Math.abs(x - PAGODA_SPOT.x) < PLINTH && Math.abs(z - PAGODA_SPOT.z) < PLINTH) return PLINTH_TOP
    return 0
}

const SAMPLE = 0.05

export function segmentClear(a: Pt, b: Pt, level: number, obs: Obstacle[]): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(d / SAMPLE))
    for (let i = 0; i <= n; i++) {
        const t = i / n
        if (!walkable(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, level, obs)) return false
    }
    return true
}

// ---------- grafo para A* ----------

interface Graph { nodes: Pt[]; links: number[][]; ok: boolean[] }
const STEP = 0.35
const LINK = 0.55
const bases = new Map<string, Graph>()       // por islitas abiertas: el mapa fijo
const withObs = new Map<string, Graph>()     // los dos últimos con objetos

/** distancia de c al tramo a–b */
function segDist(a: Pt, b: Pt, c: Pt): number {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const len2 = dx * dx + dz * dz
    const t = len2 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2)) : 0
    return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z)
}

// El mapa fijo (sin objetos) se arma una vez por islitas abiertas: es lo caro
function baseGraph(level: number): Graph {
    const open = openZones(level)
    const key = open.map(z => z.id).join(',')
    const hit = bases.get(key)
    if (hit) return hit
    const nodes: Pt[] = []
    const lands = [{ x: 0, z: 0, r: MAIN_LAND_R }, ...open.map(z => ({ x: z.center.x, z: z.center.z, r: z.radius }))]
    const reach = Math.max(...lands.map(l => Math.hypot(l.x, l.z) + l.r))
    const nearLand = (x: number, z: number) => lands.some(l => Math.hypot(x - l.x, z - l.z) <= l.r + BRIDGE_LAND) ||
        open.some(zone => onBridge(zone, x, z) !== null)
    for (let x = -reach; x <= reach; x += STEP) {
        for (let z = -reach; z <= reach; z += STEP) {
            if (nearLand(x, z) && walkable(x, z, level, [])) nodes.push({ x, z })
        }
    }
    // nodos sobre cada puente (la grilla puede no caer justo encima)
    for (const zone of open) {
        const { from, to } = zone.bridge
        const len = Math.hypot(to.x - from.x, to.z - from.z)
        const n = Math.ceil(len / 0.3)
        for (let i = 0; i <= n; i++) {
            const p = { x: from.x + (to.x - from.x) * (i / n), z: from.z + (to.z - from.z) * (i / n) }
            if (walkable(p.x, p.z, level, [])) nodes.push(p)
        }
    }
    // vecinos por cercanía (hash espacial) unidos solo si el tramo es caminable
    const cell = (v: number) => Math.floor(v / LINK)
    const buckets = new Map<string, number[]>()
    nodes.forEach((p, i) => {
        const k = `${cell(p.x)},${cell(p.z)}`
        const list = buckets.get(k)
        if (list) list.push(i)
        else buckets.set(k, [i])
    })
    const links: number[][] = nodes.map(() => [])
    nodes.forEach((p, i) => {
        const cx = cell(p.x)
        const cz = cell(p.z)
        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                for (const j of buckets.get(`${cx + dx},${cz + dz}`) ?? []) {
                    if (j <= i) continue
                    const q = nodes[j]
                    if (Math.hypot(p.x - q.x, p.z - q.z) > LINK) continue
                    if (!segmentClear(p, q, level, [])) continue
                    links[i].push(j)
                    links[j].push(i)
                }
            }
        }
    })
    const graph = { nodes, links, ok: nodes.map(() => true) }
    bases.set(key, graph)
    return graph
}

// Con objetos: el mismo mapa sin los nodos que pisan ni los tramos que los cruzan (barato)
function buildGraph(level: number, obs: Obstacle[]): Graph {
    const base = baseGraph(level)
    if (!obs.length) return base
    const key = `${openZones(level).length}|${obs.map(o => `${o.x.toFixed(2)},${o.z.toFixed(2)},${o.r}`).join(';')}`
    const hit = withObs.get(key)
    if (hit) return hit
    const ok = base.nodes.map(p => !obs.some(o => Math.hypot(p.x - o.x, p.z - o.z) < o.r + NINJA_R))
    const links = base.links.map((list, i) => ok[i]
        ? list.filter(j => ok[j] && obs.every(o => segDist(base.nodes[i], base.nodes[j], o) >= o.r + NINJA_R))
        : [])
    const graph = { nodes: base.nodes, links, ok }
    if (withObs.size >= 2) withObs.delete(withObs.keys().next().value!)
    withObs.set(key, graph)
    return graph
}

function nearestNode(g: Graph, p: Pt, level: number, obs: Obstacle[], needClear: boolean): number {
    let best = -1
    let bestD = Infinity
    g.nodes.forEach((n, i) => {
        if (!g.ok[i]) return
        const d = Math.hypot(n.x - p.x, n.z - p.z)
        if (d >= bestD || d > 2) return
        if (needClear && !segmentClear(p, n, level, obs)) return
        best = i
        bestD = d
    })
    return best
}

function astar(g: Graph, start: number, goal: number): number[] | null {
    const h = (i: number) => Math.hypot(g.nodes[i].x - g.nodes[goal].x, g.nodes[i].z - g.nodes[goal].z)
    const cost = new Map<number, number>([[start, 0]])
    const came = new Map<number, number>()
    const open = new Set([start])
    const f = new Map<number, number>([[start, h(start)]])
    while (open.size) {
        let cur = -1
        let best = Infinity
        for (const i of open) {
            const v = f.get(i)!
            if (v < best) { best = v; cur = i }
        }
        if (cur === goal) {
            const path = [cur]
            while (came.has(cur)) { cur = came.get(cur)!; path.push(cur) }
            return path.reverse()
        }
        open.delete(cur)
        for (const nb of g.links[cur]) {
            const c = cost.get(cur)! + Math.hypot(g.nodes[cur].x - g.nodes[nb].x, g.nodes[cur].z - g.nodes[nb].z)
            if (c < (cost.get(nb) ?? Infinity)) {
                came.set(nb, cur)
                cost.set(nb, c)
                f.set(nb, c + h(nb))
                open.add(nb)
            }
        }
    }
    return null
}

/** Camino de `from` a `to` (sin `from`, termina en `to`), o null si no se puede llegar. */
export function planPath(from: Pt, to: Pt, level: number, obs: Obstacle[]): Pt[] | null {
    if (!walkable(to.x, to.z, level, obs)) return null
    if (segmentClear(from, to, level, obs)) return [{ x: to.x, z: to.z }]
    const g = buildGraph(level, obs)
    // si está parado en un lugar que ya no es caminable (le pusieron algo encima) sale al más cercano
    const fromOk = walkable(from.x, from.z, level, obs)
    const s = nearestNode(g, from, level, obs, fromOk)
    const e = nearestNode(g, to, level, obs, true)
    if (s < 0 || e < 0) return null
    const ids = astar(g, s, e)
    if (!ids) return null
    const raw: Pt[] = [...ids.map(i => g.nodes[i]), { x: to.x, z: to.z }]
    // alisado: desde cada punto, saltar al más lejano que se vea en línea recta
    const out: Pt[] = []
    let cur = from
    let i = 0
    if (!fromOk) { out.push(raw[0]); cur = raw[0]; i = 1 }
    while (i < raw.length) {
        let j = raw.length - 1
        while (j > i && !segmentClear(cur, raw[j], level, obs)) j--
        out.push(raw[j])
        cur = raw[j]
        i = j + 1
    }
    return out
}

export interface Poi { x: number; z: number; faceX: number; faceZ: number }

/** Lugares lindos para ir a mirar: objetos colocados, faroles, torii, bordes con vista, islitas */
export function pointsOfInterest(level: number, obs: Obstacle[]): Poi[] {
    const out: Poi[] = []
    const tryAdd = (x: number, z: number, faceX: number, faceZ: number) => {
        if (walkable(x, z, level, obs)) out.push({ x, z, faceX, faceZ })
    }
    const around = (cx: number, cz: number, r: number) => {
        for (let k = 0; k < 8; k++) {
            // primero del lado de la cámara (+z), después alrededor
            const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4)
            const x = cx + Math.cos(a) * (r + NINJA_R + 0.3)
            const z = cz + Math.sin(a) * (r + NINJA_R + 0.3)
            if (walkable(x, z, level, obs)) { out.push({ x, z, faceX: cx, faceZ: cz }); return }
        }
    }
    for (const o of obs) around(o.x, o.z, o.r)
    for (const l of LANTERN_SPOTS) around(l.x, l.z, l.r)
    tryAdd(0, -1.75, 0, -2.45)                                   // frente al torii
    for (let k = 0; k < 10; k++) {                               // bordes con vista
        const a = (k / 10) * Math.PI * 2
        tryAdd(Math.cos(a) * 4.9, Math.sin(a) * 4.9, Math.cos(a) * 12, Math.sin(a) * 12)
    }
    for (const zone of openZones(level)) {
        const { x: cx, z: cz } = zone.center
        for (const [dx, dz] of [[0, 0], [1.2, 1.2], [-1.4, 1.0], [0.4, 1.9], [-1.6, -0.2]]) {
            tryAdd(cx + dx, cz + dz, cx + dx * 3, cz + dz * 3)
        }
    }
    return out
}
