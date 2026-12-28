// El tablón del día. "Hoy" es el día del celular (no el UTC del servidor): una diaria
// cumplida a las 23:50 vuelve a las 00:00 de quien la usa. Puro, para poder probarlo.
import type { Attribute, Task } from '../types.ts'

/** 1 = lunes … 7 = domingo (ISO), como `repeat_days` en la base */
export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7]
export const DAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const DAY_NAME = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/** 'YYYY-MM-DD' del día local */
export function localDay(d: Date): string {
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${d.getFullYear()}-${m}-${day}`
}

/** día de la semana ISO de un 'YYYY-MM-DD' */
export function isoDow(day: string): number {
    const [y, m, d] = day.split('-').map(Number)
    const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    return w === 0 ? 7 : w
}

export function isRepeating(t: Pick<Task, 'repeat_days'>): boolean {
    return Array.isArray(t.repeat_days) && t.repeat_days.length > 0
}

export interface DoneRow {
    task: Task          // lo cumplido (la misión de una vez o la copia de la diaria)
    daily: Task | null  // la diaria abierta de la que es copia: para poder editarla o quitarla
}

export interface Board {
    pending: Task[]     // para hoy
    later: Task[]       // diarias que hoy no tocan
    doneToday: DoneRow[] // cumplidas hoy (incluye las copias de las diarias)
    progress: { done: number; total: number; complete: boolean }
}

const byBossThenNew = (a: Task, b: Task) =>
    Number(b.is_boss) - Number(a.is_boss) || b.created_at.localeCompare(a.created_at)

export function boardFor(open: Task[], done: Task[], today: string): Board {
    const dow = isoDow(today)
    const pending: Task[] = []
    const later: Task[] = []
    const doneDailies = new Map<string, Task>()
    for (const t of open) {
        if (t.is_completed) continue
        if (!isRepeating(t)) { pending.push(t); continue }
        if (!t.repeat_days!.includes(dow)) later.push(t)
        else if (t.last_done_on !== today) pending.push(t)
        else doneDailies.set(t.id, t)
    }
    pending.sort(byBossThenNew)
    later.sort(byBossThenNew)
    const doneToday: DoneRow[] = done
        .filter(t => t.is_completed && t.completed_at && localDay(new Date(t.completed_at)) === today)
        .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))
        .map(t => ({ task: t, daily: (t.repeat_of && doneDailies.get(t.repeat_of)) || null }))
    // una diaria cumplida hoy cuya copia no vino igual se muestra (si no, no se podría editar)
    const shown = new Set(doneToday.map(r => r.daily?.id))
    for (const d of doneDailies.values()) if (!shown.has(d.id)) doneToday.push({ task: d, daily: d })
    const total = pending.length + doneToday.length
    return {
        pending, later, doneToday,
        progress: { done: doneToday.length, total, complete: doneToday.length > 0 && pending.length === 0 },
    }
}

export function repeatLabel(days: number[] | null | undefined): string | null {
    if (!days || days.length === 0) return null
    const set = [...new Set(days)].sort((a, b) => a - b)
    const key = set.join(',')
    if (key === '1,2,3,4,5,6,7') return 'Todos los días'
    if (key === '1,2,3,4,5') return 'Lun a vie'
    if (key === '6,7') return 'Fines de semana'
    return set.map(d => DAY_NAME[d - 1]).join(' · ')
}

export interface Template { title: string; attribute: Attribute; icon: string }

/** Para arrancar con un toque: diarias simples, una por atributo y alguna más */
export const TEMPLATES: Template[] = [
    { title: 'Caminar 20 minutos', attribute: 'STR', icon: '🚶' },
    { title: 'Leer 10 páginas', attribute: 'INT', icon: '📖' },
    { title: 'Tomar 2 litros de agua', attribute: 'DEX', icon: '💧' },
    { title: 'Meditar 5 minutos', attribute: 'WIS', icon: '🧘' },
    { title: 'Escribirle a alguien que quiero', attribute: 'CHA', icon: '💬' },
    { title: 'Ordenar mi espacio', attribute: 'DEX', icon: '🧹' },
]

/** El próximo día (1..7) en que toca una diaria, contando desde mañana */
export function nextDay(days: number[] | null | undefined, today: string): number | null {
    if (!days || days.length === 0) return null
    const dow = isoDow(today)
    for (let i = 1; i <= 7; i++) {
        const d = ((dow - 1 + i) % 7) + 1
        if (days.includes(d)) return d
    }
    return null
}

const WEEKDAY_NAME = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

/** Aviso al cumplir una diaria: cuándo vuelve al tablón */
export function returnsLabel(days: number[] | null | undefined, today: string): string | null {
    const next = nextDay(days, today)
    if (next === null) return null
    const dow = isoDow(today)
    if (next === (dow % 7) + 1) return 'Vuelve mañana al tablón'
    if (next === dow) return `Vuelve el ${WEEKDAY_NAME[next - 1]} que viene`
    return `Vuelve el ${WEEKDAY_NAME[next - 1]} al tablón`
}

/** Inclinación fija de cada pergamino (por su id): no salta cuando se cumple otro */
export function tiltFor(id: string): number {
    let h = 0
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
    return ((((h % 9) + 9) % 9) - 4) * 0.2
}
