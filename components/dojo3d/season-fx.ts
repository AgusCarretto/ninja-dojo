// Qué cambia en la isla según los eventos activos (sin three: se testea en node).
import type { EventId } from '../../lib/events/seasons.ts'
import type { SceneTheme } from './theme'

export interface SeasonFx {
    fireworks: boolean   // Año Nuevo
    snow: boolean        // Invierno
    maple: boolean       // Otoño: hojas rojas de arce
    sakuraBoost: boolean // Primavera: más pétalos
    summerGlow: boolean  // Verano: más luciérnagas y brillos dorados
}

export function seasonFx(events: EventId[]): SeasonFx {
    return {
        fireworks: events.includes('new_year'),
        snow: events.includes('winter'),
        maple: events.includes('autumn'),
        sakuraBoost: events.includes('spring'),
        summerGlow: events.includes('summer'),
    }
}

const FROST = '#e4eef2'
const FROST_AMOUNT = 0.45
const FROST_NIGHT = 0.25   // de noche la escarcha no puede brillar como de día

function mixHex(a: string, b: string, t: number): string {
    const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16)
    let out = '#'
    for (let i = 0; i < 3; i++) out += Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')
    return out
}

/** Invierno: escarcha en el pasto y la nieve en lugar de pétalos/hojas. Sin invierno, el mismo tema. */
export function seasonTheme<T extends Pick<SceneTheme, 'grass' | 'petals' | 'stars'>>(theme: T, events: EventId[]): T {
    if (!events.includes('winter')) return theme
    return {
        ...theme,
        grass: mixHex(theme.grass, FROST, theme.stars > 0 ? FROST_NIGHT : FROST_AMOUNT),
        petals: theme.petals === 'ash' ? 'ash' : 'none',
    }
}
