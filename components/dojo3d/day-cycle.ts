// Día y noche según la hora del celu. Solo los fondos "de día" (Amanecer de montaña y
// Niebla del alba) cambian: los que se compran ya de noche o el volcán quedan como son.
// La mañana es el look original de cada fondo; las otras fases pisan cielo, luces y
// sol/luna, y el paisaje lejano se tiñe con un ajuste de color (Grade).

import type { BgVariant, SceneTheme } from './theme'

export type DayPhase = 'morning' | 'day' | 'dusk' | 'night'
export const DAY_PHASES: DayPhase[] = ['morning', 'day', 'dusk', 'night']

export const PHASE_LABEL: Record<DayPhase, string> = {
    morning: 'Mañana',
    day: 'Día',
    dusk: 'Atardecer',
    night: 'Noche',
}

/** Fase del día para una hora local (0–24, admite decimales). */
export function dayPhase(hour: number): DayPhase {
    if (hour >= 6 && hour < 10) return 'morning'
    if (hour >= 10 && hour < 18) return 'day'
    if (hour >= 18 && hour < 21) return 'dusk'
    return 'night'
}

const CYCLING: BgVariant[] = ['sunrise', 'dawn_mist']

export function cyclesWithTime(variant: BgVariant): boolean {
    return CYCLING.includes(variant)
}

type PhasePatch = Partial<SceneTheme>

// posiciones del cielo: sol de mañana a la izquierda y bajo, al mediodía alto,
// al atardecer a la derecha casi en el horizonte; la luna arriba a la derecha
const SUN_DAY: [number, number, number] = [-8, 22, -50]
const SUN_DUSK: [number, number, number] = [7, 3.5, -55]
const MOON: [number, number, number] = [5.5, 9, -50]

const PATCHES: Record<'sunrise' | 'dawn_mist', Record<Exclude<DayPhase, 'morning'>, PhasePatch>> = {
    sunrise: {
        day: {
            skyTop: '#2f6fb8', skyHorizon: '#b4dcf2', skyBottom: '#5a8ab0',
            fog: '#9cc0d8', fogNear: 22, fogFar: 74,
            ambient: 0.62, hemiSky: '#d4ecff', hemiGround: '#3a4a3a',
            keyColor: '#fff4e0', keyIntensity: 1.9, keyPosition: [-6, 14, -6],
            celestial: 'sun', celestialColor: '#fff6dc', celestialPos: SUN_DAY, stars: 0,
        },
        dusk: {
            skyTop: '#2a1640', skyHorizon: '#ff7a4a', skyBottom: '#5a2048',
            fog: '#8a3a52', fogNear: 20, fogFar: 66,
            ambient: 0.42, hemiSky: '#ff9a7a', hemiGround: '#2a1a3a',
            keyColor: '#ff8a50', keyIntensity: 1.45, keyPosition: [8, 4, -10],
            celestial: 'sun', celestialColor: '#ffb060', celestialPos: SUN_DUSK, stars: 0,
        },
        night: {
            skyTop: '#03061a', skyHorizon: '#1c2c5a', skyBottom: '#060a1e',
            fog: '#0e1630', fogNear: 18, fogFar: 64,
            ambient: 0.38, hemiSky: '#7a8cff', hemiGround: '#101428',
            keyColor: '#b0c0ff', keyIntensity: 0.85, keyPosition: [6, 10, -8],
            celestial: 'moon', celestialColor: '#f2eedc', celestialPos: MOON, stars: 600,
        },
    },
    dawn_mist: {
        day: {
            skyTop: '#7a9cc8', skyHorizon: '#e4eef4', skyBottom: '#a8b8c8',
            fog: '#c4d0dc', fogNear: 12, fogFar: 52,
            ambient: 0.72, hemiSky: '#f4f8ff', hemiGround: '#4a5260',
            keyColor: '#fffaf0', keyIntensity: 1.3, keyPosition: [-6, 14, -6],
            celestial: 'sun', celestialColor: '#fffaf0', celestialPos: SUN_DAY, stars: 0,
        },
        dusk: {
            skyTop: '#4a3a64', skyHorizon: '#f0a890', skyBottom: '#8a6a8a',
            fog: '#b89aa8', fogNear: 12, fogFar: 50,
            ambient: 0.55, hemiSky: '#ffd8c8', hemiGround: '#4a3a50',
            keyColor: '#ffc0a0', keyIntensity: 1.05, keyPosition: [8, 4, -10],
            celestial: 'sun', celestialColor: '#ffd0a0', celestialPos: SUN_DUSK, stars: 0,
            mistColor: '#e8c8c8',
        },
        night: {
            skyTop: '#0a0c22', skyHorizon: '#3a4268', skyBottom: '#181c38',
            fog: '#2a3050', fogNear: 10, fogFar: 46,
            ambient: 0.42, hemiSky: '#9aa8e0', hemiGround: '#181c30',
            keyColor: '#c0ccff', keyIntensity: 0.75, keyPosition: [6, 10, -8],
            celestial: 'moon', celestialColor: '#f0eee0', celestialPos: MOON, stars: 400,
            mistColor: '#5a6488',
        },
    },
}

/** Tema de la fase. Devuelve el mismo objeto si el fondo no cicla o es de mañana. */
export function themeForPhase(theme: SceneTheme, variant: BgVariant, phase: DayPhase): SceneTheme {
    if (phase === 'morning' || !cyclesWithTime(variant)) return theme
    return { ...theme, ...PATCHES[variant as 'sunrise' | 'dawn_mist'][phase] }
}

// ---------- ajuste de color del paisaje lejano ----------

/** tint en RGB lineal 0–1: mezcla hacia tint por amount y después multiplica por gain */
export interface Grade { tint: [number, number, number]; amount: number; gain: number }

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)

function hexToLinear(hex: string): [number, number, number] {
    const n = parseInt(hex.slice(1), 16)
    return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)]
}

const grade = (tint: string, amount: number, gain: number): Grade => ({ tint: hexToLinear(tint), amount, gain })

const GRADES: Record<'sunrise' | 'dawn_mist', Record<Exclude<DayPhase, 'morning'>, Grade>> = {
    sunrise: {
        day: grade('#bcd8f0', 0.45, 1.0),
        dusk: grade('#ff8a6a', 0.15, 0.85),
        night: grade('#1a2a5a', 0.55, 0.45),
    },
    dawn_mist: {
        day: grade('#dce8f4', 0.35, 1.0),
        dusk: grade('#f0a898', 0.25, 0.88),
        night: grade('#2a3460', 0.55, 0.5),
    },
}

export function landscapeGrade(variant: BgVariant, phase: DayPhase): Grade | null {
    if (phase === 'morning' || !cyclesWithTime(variant)) return null
    return GRADES[variant as 'sunrise' | 'dawn_mist'][phase]
}

/** Aplica el ajuste a un color en RGB lineal (modifica y devuelve el arreglo). */
export function gradeRgb(rgb: number[], g: Grade): number[] {
    for (let i = 0; i < 3; i++) rgb[i] = (rgb[i] + (g.tint[i] - rgb[i]) * g.amount) * g.gain
    return rgb
}

/** Igual que gradeRgb pero con un hex sRGB (para pruebas y colores sueltos). */
export function gradeHex(hex: string, g: Grade | null): string {
    if (!g) return hex
    const out = gradeRgb(hexToLinear(hex), g)
    return '#' + out.map(c => Math.round(Math.min(1, Math.max(0, toSrgb(c))) * 255).toString(16).padStart(2, '0')).join('')
}
