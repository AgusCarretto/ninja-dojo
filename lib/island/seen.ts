// Qué piezas ya vio el dueño al cargar la isla (lógica pura de useNewSlots).
// raw: lo guardado en localStorage (o null si no hay registro).
// known: el progreso vino del servidor. Si no se pudo cargar, no se celebra ni se guarda nada:
// guardar "nada ganado" haría caer todas las piezas juntas en la próxima carga buena.

export type SeenState<T extends string> = Set<T> | 'off'

export function initialSeen<T extends string>(o: { raw: string | null; earned: T[]; celebrateFirstLoad: boolean; known: boolean }): SeenState<T> {
    if (o.raw) return new Set(JSON.parse(o.raw) as T[])
    if (!o.known) return 'off'
    return new Set(o.celebrateFirstLoad ? [] : o.earned)
}
