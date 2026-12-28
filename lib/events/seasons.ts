// Eventos de temporada (hemisferio sur, hora de Uruguay/Argentina: UTC−3 fija).
// La misma regla de fechas está en SQL (public.season_active, migración season_events):
// scripts/tests/season-sql.test.mjs chequea que coincidan.

export type EventId = 'new_year' | 'summer' | 'autumn' | 'winter' | 'spring'

export interface SeasonEvent {
    id: EventId
    name: string
    emoji: string
    start: number   // MMDD, inclusive
    end: number     // MMDD, inclusive (si start > end, cruza el año)
    itemId: string  // objeto exclusivo (lib/constants/decor.ts)
}

export const EVENTS: SeasonEvent[] = [
    { id: 'new_year', name: 'Año Nuevo', emoji: '🎆', start: 1228, end: 106, itemId: 'decor_kadomatsu' },
    { id: 'summer', name: 'Verano', emoji: '☀️', start: 1221, end: 320, itemId: 'decor_furin' },
    { id: 'autumn', name: 'Otoño', emoji: '🍁', start: 321, end: 620, itemId: 'decor_momiji' },
    { id: 'winter', name: 'Invierno', emoji: '❄️', start: 621, end: 920, itemId: 'decor_snowman' },
    { id: 'spring', name: 'Primavera', emoji: '🌸', start: 921, end: 1220, itemId: 'decor_hanami' },
]

export const EVENT_BY_ID = Object.fromEntries(EVENTS.map(e => [e.id, e])) as Record<EventId, SeasonEvent>

const OFFSET_MS = 3 * 3600e3
const DAY_MS = 86400e3

/** El día de calendario en UTC−3, como fecha UTC a medianoche */
function localDay(now: Date): Date {
    const t = new Date(now.getTime() - OFFSET_MS)
    return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()))
}

const mmdd = (d: Date) => (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
const inRange = (md: number, e: SeasonEvent) => (e.start <= e.end ? md >= e.start && md <= e.end : md >= e.start || md <= e.end)

export function isEventActive(id: EventId, now: Date): boolean {
    return inRange(mmdd(localDay(now)), EVENT_BY_ID[id])
}

/** Eventos activos ahora, en el orden de EVENTS (Año Nuevo primero) */
export function activeEvents(now: Date): EventId[] {
    const md = mmdd(localDay(now))
    return EVENTS.filter(e => inRange(md, e)).map(e => e.id)
}

/** Días que quedan contando hoy (el último día da 1); 0 si no está activo */
export function daysLeft(id: EventId, now: Date): number {
    if (!isEventActive(id, now)) return 0
    const e = EVENT_BY_ID[id]
    const today = localDay(now)
    const year = today.getUTCFullYear()
    // si cruza el año y estamos en la parte de diciembre, termina el año que viene
    const endYear = e.start > e.end && mmdd(today) >= e.start ? year + 1 : year
    const end = Date.UTC(endYear, Math.floor(e.end / 100) - 1, e.end % 100)
    return Math.round((end - today.getTime()) / DAY_MS) + 1
}

export function daysLeftLabel(n: number): string {
    return n <= 1 ? '¡Último día!' : `Quedan ${n} días`
}

// ---------- tienda ----------

export type SaleState = 'always' | 'on_sale' | 'ended'

/** Si un objeto se puede comprar hoy: siempre, solo durante su evento (activo) o evento terminado */
export function saleState(item: { season?: EventId }, now: Date): SaleState {
    if (!item.season) return 'always'
    return isEventActive(item.season, now) ? 'on_sale' : 'ended'
}

export interface LimitedOffer<T> { item: T; event: SeasonEvent; daysLeft: number }

/**
 * Separa la tienda: `limited` son los objetos de los eventos activos (en el orden de EVENTS);
 * `regular`, los de siempre más los de eventos terminados que ya tenés (tu colección).
 */
export function splitShop<T extends { id: string; season?: EventId }>(
    items: T[], now: Date, owned: Record<string, number>,
): { limited: LimitedOffer<T>[]; regular: T[] } {
    const limited: LimitedOffer<T>[] = []
    for (const e of EVENTS) {
        if (!isEventActive(e.id, now)) continue
        for (const item of items) if (item.season === e.id) limited.push({ item, event: e, daysLeft: daysLeft(e.id, now) })
    }
    const regular = items.filter(i => !i.season || (saleState(i, now) === 'ended' && (owned[i.id] ?? 0) > 0))
    return { limited, regular }
}
