// Contrato compartido de la escena 3D del dojo.
// Traduce los ítems de la tienda (fondo y color de fuego) y la racha
// a colores y parámetros concretos para three.js.

import { SHOP_ITEMS } from '@/lib/constants/items'

export type BgVariant = 'sunrise' | 'bamboo_night' | 'temple_fire' | 'starry_night' | 'dawn_mist'

export interface SceneTheme {
    skyTop: string
    skyHorizon: string
    skyBottom: string
    fog: string
    fogNear: number
    fogFar: number
    ambient: number          // intensidad de la luz ambiente
    hemiSky: string
    hemiGround: string
    keyColor: string         // luz "sol/luna"
    keyIntensity: number
    keyPosition: [number, number, number]
    celestial: 'sun' | 'moon' | 'none'
    celestialColor: string
    celestialPos?: [number, number, number] // dónde está el sol/luna (sin dato: el de siempre)
    mistColor?: string       // color de los bancos de niebla (sin dato: blanco si mist, si no la niebla)
    stars: number            // cantidad de estrellas (0 = sin estrellas)
    mist: boolean            // bancos de niebla alrededor de la isla
    petals: 'sakura' | 'leaves' | 'ash' | 'none'
    flora: 'pine' | 'bamboo' | 'dead' | 'cherry'
    rock: string             // color de la roca de la isla
    grass: string            // color del pasto de la isla
    wood: string             // color de la madera de la tarima
    accent: string           // color del torii
}

export const THEMES: Record<BgVariant, SceneTheme> = {
    sunrise: {
        skyTop: '#1a1236', skyHorizon: '#e8823a', skyBottom: '#4a2145',
        fog: '#7a3a4a', fogNear: 21, fogFar: 67,
        ambient: 0.45, hemiSky: '#ffb38a', hemiGround: '#2a1f3d',
        keyColor: '#ffb070', keyIntensity: 1.6, keyPosition: [-8, 6, -10],
        celestial: 'sun', celestialColor: '#ffd08a',
        stars: 0, mist: false, petals: 'sakura', flora: 'cherry',
        rock: '#5a4a5e', grass: '#6b8f4e', wood: '#8a5a3a', accent: '#d8402a',
    },
    bamboo_night: {
        skyTop: '#050a1c', skyHorizon: '#1f5568', skyBottom: '#0a1128',
        fog: '#10283a', fogNear: 18, fogFar: 61,
        ambient: 0.35, hemiSky: '#6fb7d6', hemiGround: '#0a1f14',
        keyColor: '#bfe3ff', keyIntensity: 0.9, keyPosition: [6, 9, -8],
        celestial: 'moon', celestialColor: '#f5edd6',
        stars: 350, mist: false, petals: 'leaves', flora: 'bamboo',
        rock: '#33424a', grass: '#2f5a3e', wood: '#6a4a32', accent: '#b8382a',
    },
    temple_fire: {
        skyTop: '#0a0503', skyHorizon: '#c73e1d', skyBottom: '#2b0a08',
        fog: '#3a0e08', fogNear: 15, fogFar: 58,
        ambient: 0.4, hemiSky: '#ff7a3a', hemiGround: '#1a0503',
        keyColor: '#ff8a4a', keyIntensity: 1.3, keyPosition: [0, 5, -12],
        celestial: 'none', celestialColor: '#ff6a2a',
        stars: 0, mist: false, petals: 'ash', flora: 'dead',
        rock: '#3a2a26', grass: '#4a3a22', wood: '#5a3424', accent: '#1a0d0a',
    },
    starry_night: {
        skyTop: '#02030a', skyHorizon: '#1a2340', skyBottom: '#04050d',
        fog: '#0a0f24', fogNear: 21, fogFar: 70,
        ambient: 0.45, hemiSky: '#8a9aff', hemiGround: '#141a30',
        keyColor: '#aab8ff', keyIntensity: 1.0, keyPosition: [-6, 10, -6],
        celestial: 'moon', celestialColor: '#e8ecff',
        stars: 900, mist: false, petals: 'none', flora: 'pine',
        rock: '#2e3346', grass: '#2a3e4a', wood: '#5a4636', accent: '#a8322a',
    },
    dawn_mist: {
        skyTop: '#4a4560', skyHorizon: '#d8c8c8', skyBottom: '#8a8296',
        fog: '#a89eae', fogNear: 12, fogFar: 48,
        ambient: 0.6, hemiSky: '#f0e4e8', hemiGround: '#4a4558',
        keyColor: '#ffe8d8', keyIntensity: 1.0, keyPosition: [-8, 7, -6],
        celestial: 'sun', celestialColor: '#fff2e0',
        stars: 0, mist: true, petals: 'sakura', flora: 'pine',
        rock: '#6a6478', grass: '#5e7a5a', wood: '#7a5a44', accent: '#c8483a',
    },
}

export function getTheme(backgroundId?: string): { theme: SceneTheme; variant: BgVariant; name: string } {
    const item = SHOP_ITEMS.find(i => i.id === backgroundId && i.type === 'background')
        ?? SHOP_ITEMS.find(i => i.id === 'bg_mountain')!
    const variant = (item.bgVariant ?? 'sunrise') as BgVariant
    return { theme: THEMES[variant], variant, name: item.name }
}

// ---------- FUEGO ----------

export interface FlamePalette {
    core: string   // centro casi blanco
    mid: string    // cuerpo de la llama
    outer: string  // bordes / puntas
    light: string  // color de la PointLight que emite
    name: string
}

// Tiers automáticos por racha (mismo umbral que lib/constants/flameTiers.ts)
const TIER_PALETTES: { minStreak: number; palette: FlamePalette }[] = [
    { minStreak: 60, palette: { name: 'Celestial', core: '#ffffff', mid: '#fff1c4', outer: '#8fd3ff', light: '#d8f0ff' } },
    { minStreak: 30, palette: { name: 'Violeta', core: '#fff0ff', mid: '#c86bff', outer: '#5a12ff', light: '#b070ff' } },
    { minStreak: 10, palette: { name: 'Azul', core: '#effbff', mid: '#4fc3ff', outer: '#1440ff', light: '#5ab8ff' } },
    { minStreak: 0, palette: { name: 'Clásica', core: '#fff6c8', mid: '#ffa41a', outer: '#ff3a00', light: '#ff8a2a' } },
]

const ITEM_PALETTES: Record<string, FlamePalette> = {
    fire_emerald: { name: 'Esmeralda', core: '#f0ffe8', mid: '#45ff7a', outer: '#00915a', light: '#4dff8a' },
    fire_sakura: { name: 'Sakura', core: '#fff2f8', mid: '#ff8fcb', outer: '#ff2a7a', light: '#ff7ab8' },
    fire_shadow: { name: 'Sombras', core: '#e2d4ff', mid: '#6a48c0', outer: '#180a30', light: '#7a58d8' },
}

export function getFlamePalette(streak: number, fireColorId?: string): FlamePalette {
    if (fireColorId && ITEM_PALETTES[fireColorId]) return ITEM_PALETTES[fireColorId]
    return TIER_PALETTES.find(t => streak >= t.minStreak)!.palette
}

// 0 = apagado (solo brasas), 1 = llamarada máxima. Crece rápido al principio
// y se aplana: una racha de 7 ya se ve viva, 60+ es el tope.
export function getFlameIntensity(streak: number): number {
    if (streak <= 0) return 0
    return Math.min(0.3 + Math.log10(1 + streak) * 0.4, 1)
}
