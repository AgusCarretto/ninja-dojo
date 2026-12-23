// Curva de niveles. La misma fórmula vive en SQL (public.xp_for_level) y la usa
// complete_task: si se cambia acá, cambiarla también allá.
// Con 5–10 misiones por día (≈50–100 XP) el nivel 5 llega en alrededor de una semana.

/** XP que hace falta para pasar del nivel `level` al siguiente. */
export function xpForLevel(level: number): number {
    return 50 + 25 * level
}

/** XP acumulada desde el nivel 1 hasta llegar a `level`. */
export function totalXpToReach(level: number): number {
    let total = 0
    for (let l = 1; l < level; l++) total += xpForLevel(l)
    return total
}

/** Hay que festejar en el dojo: el nivel actual es mayor al último festejado (null = no se sabe). */
export function levelUpDue(level: number, levelSeen: number | null): boolean {
    return levelSeen !== null && level > levelSeen
}
