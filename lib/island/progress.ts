// Escalera de la isla progresiva: qué pieza del escenario aparece con qué nivel o racha,
// y en qué estado se ve según el progreso del dueño.
// Sin imports con alias ni sintaxis no borrable: lo importan las pruebas de node directamente.

export type SlotId =
    | 'path' | 'katana' | 'tea' | 'nobori' | 'bonsai'
    | 'lantern_l' | 'lantern_r' | 'flowers' | 'tree_1' | 'torii'
    | 'trees_2' | 'tsukubai' | 'water' | 'lantern_string' | 'hokora'
    | 'pagoda' | 'trees_3'

export type SlotKind = 'first_task' | 'level' | 'streak'

/** hidden: no ganada · awake: ganada y viva · asleep: ganada pero apagada (racha actual baja) */
export type SlotState = 'hidden' | 'awake' | 'asleep'

export interface IslandProgress {
    level: number
    bestStreak: number
    effectiveStreak: number
    hasCompletedTask: boolean
}

export interface SlotDef {
    id: SlotId
    name: string
    kind: SlotKind
    at: number
    /** dónde va la piedrita mientras la pieza no está ganada */
    marker: { x: number; z: number }
}

export const ISLAND_LADDER: readonly SlotDef[] = [
    { id: 'path', name: 'Camino de piedras', kind: 'first_task', at: 1, marker: { x: 0, z: 4.2 } },
    { id: 'katana', name: 'Soporte de katana', kind: 'level', at: 2, marker: { x: 1.25, z: 0.85 } },
    { id: 'tea', name: 'Juego de té', kind: 'level', at: 3, marker: { x: -1.3, z: 1.25 } },
    { id: 'nobori', name: 'Estandarte', kind: 'level', at: 4, marker: { x: 2.1, z: -0.95 } },
    { id: 'bonsai', name: 'Bonsái', kind: 'level', at: 5, marker: { x: -1.45, z: -1.0 } },
    { id: 'lantern_l', name: 'Farol de piedra', kind: 'streak', at: 2, marker: { x: -2.45, z: 1.35 } },
    { id: 'lantern_r', name: 'Farol de piedra', kind: 'streak', at: 3, marker: { x: 2.45, z: 1.55 } },
    { id: 'flowers', name: 'Flores', kind: 'streak', at: 3, marker: { x: 1.6, z: 4.6 } },
    { id: 'tree_1', name: 'Cerezo', kind: 'streak', at: 5, marker: { x: -5.1, z: -1.9 } },
    { id: 'torii', name: 'Torii', kind: 'streak', at: 7, marker: { x: 0, z: -2.45 } },
    { id: 'trees_2', name: 'Arboleda', kind: 'streak', at: 10, marker: { x: 2.9, z: -4.6 } },
    { id: 'tsukubai', name: 'Fuente de piedra', kind: 'streak', at: 10, marker: { x: 2.5, z: 3.2 } },
    { id: 'water', name: 'Cascada y estanque', kind: 'streak', at: 14, marker: { x: -2.95, z: -1.25 } },
    { id: 'lantern_string', name: 'Guirnalda de farolitos', kind: 'streak', at: 21, marker: { x: 4.15, z: -1.75 } },
    { id: 'hokora', name: 'Santuario', kind: 'streak', at: 21, marker: { x: -2.75, z: 3.45 } },
    { id: 'pagoda', name: 'Pagoda', kind: 'streak', at: 30, marker: { x: 0, z: -4.5 } },
    { id: 'trees_3', name: 'Bosque', kind: 'streak', at: 45, marker: { x: 4.9, z: 1.9 } },
]

export const START_PROGRESS: IslandProgress = { level: 1, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: false }
export const FULL_PROGRESS: IslandProgress = { level: 99, bestStreak: 999, effectiveStreak: 999, hasCompletedTask: true }

function stateOf(def: SlotDef, p: IslandProgress): SlotState {
    if (def.kind === 'first_task') return p.hasCompletedTask ? 'awake' : 'hidden'
    if (def.kind === 'level') return p.level >= def.at ? 'awake' : 'hidden'
    if (p.bestStreak < def.at) return 'hidden'
    return p.effectiveStreak >= def.at ? 'awake' : 'asleep'
}

export function slotStates(p: IslandProgress): Record<SlotId, SlotState> {
    const out = {} as Record<SlotId, SlotState>
    for (const def of ISLAND_LADDER) out[def.id] = stateOf(def, p)
    return out
}

export function lockLabel(def: SlotDef): string {
    const req = def.kind === 'first_task' ? 'Primera misión' : def.kind === 'level' ? `Nivel ${def.at}` : `Racha ${def.at}`
    return `🔒 ${req} · ${def.name}`
}

export function progressFromRow(
    row: { level: number; best_streak: number; effective_streak: number; has_completed_task: boolean } | null,
): IslandProgress {
    if (!row) return START_PROGRESS
    return {
        level: row.level,
        bestStreak: row.best_streak,
        effectiveStreak: row.effective_streak,
        hasCompletedTask: row.has_completed_task,
    }
}

/** Clave estable del progreso: el mismo progreso de un refresh nuevo no reconstruye la isla. */
export function progressKey(p: IslandProgress): string {
    return `${p.level}|${p.bestStreak}|${p.effectiveStreak}|${p.hasCompletedTask ? 1 : 0}`
}
