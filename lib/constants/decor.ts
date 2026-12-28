// Objetos 3D que se compran con oro y se colocan en la isla.
// Fuente de verdad del precio/nivel: tabla public.shop_items (category = 'decor').
// Cada id tiene que coincidir con una fila de esa tabla y con un modelo en
// components/dojo3d/decor/index.ts.
import type { EventId } from '../events/seasons.ts'

export type DecorRarity = 'comun' | 'raro' | 'epico' | 'legendario'

export interface DecorItem {
    id: string
    name: string
    description: string
    price: number
    requiredLevel: number
    radius: number          // huella en el piso (m): dos objetos no se pisan
    rarity: DecorRarity
    icon: string            // emoji de respaldo (sin WebGL)
    season?: EventId        // objeto de evento: solo se compra mientras dura (lib/events/seasons.ts)
}

export const DECOR_ITEMS: DecorItem[] = [
    { id: 'decor_paper_lantern', name: 'Farol Chōchin', description: 'Un farol de papel rojo que se mece con la brisa y brilla de noche.', price: 60, requiredLevel: 1, radius: 0.3, rarity: 'comun', icon: '🏮' },
    { id: 'decor_stone_lantern', name: 'Tōrō de Piedra', description: 'Linterna de piedra con musgo. Guía a los que llegan de noche.', price: 80, requiredLevel: 1, radius: 0.35, rarity: 'comun', icon: '🪨' },
    { id: 'decor_bonsai', name: 'Bonsái Ancestral', description: 'Cien años de paciencia en una maceta.', price: 100, requiredLevel: 1, radius: 0.35, rarity: 'comun', icon: '🌳' },
    { id: 'decor_dummy', name: 'Muñeco de Entrenamiento', description: 'Madera y paja. Recibe tus golpes sin quejarse.', price: 120, requiredLevel: 2, radius: 0.35, rarity: 'comun', icon: '🥋' },
    { id: 'decor_maneki', name: 'Gato de la Fortuna', description: 'Saluda sin parar. Dicen que atrae oro.', price: 180, requiredLevel: 2, radius: 0.3, rarity: 'raro', icon: '🐱' },
    { id: 'decor_sakura', name: 'Cerezo Joven', description: 'Un sakura que florece todo el año sobre tu isla.', price: 220, requiredLevel: 2, radius: 0.6, rarity: 'raro', icon: '🌸' },
    { id: 'decor_zen', name: 'Jardín Zen', description: 'Arena rastrillada y tres piedras. Calma absoluta.', price: 260, requiredLevel: 3, radius: 0.75, rarity: 'raro', icon: '🪷' },
    { id: 'decor_kitsune', name: 'Estatua Kitsune', description: 'El zorro guardián, con su babero rojo de ofrenda.', price: 300, requiredLevel: 3, radius: 0.35, rarity: 'raro', icon: '🦊' },
    { id: 'decor_shishi', name: 'Fuente Shishi-odoshi', description: 'El bambú se llena de agua y golpea la piedra: toc.', price: 340, requiredLevel: 3, radius: 0.45, rarity: 'raro', icon: '🎋' },
    { id: 'decor_weapon_rack', name: 'Armero de Katanas', description: 'Tres hojas afiladas, listas para el próximo combate.', price: 400, requiredLevel: 4, radius: 0.45, rarity: 'epico', icon: '⚔️' },
    { id: 'decor_koinobori', name: 'Koinobori', description: 'Carpas de tela que nadan en el viento.', price: 420, requiredLevel: 4, radius: 0.3, rarity: 'epico', icon: '🎏' },
    { id: 'decor_bell', name: 'Campana del Templo', description: 'Su tañido se escucha en todas las islas vecinas.', price: 480, requiredLevel: 4, radius: 0.55, rarity: 'epico', icon: '🔔' },
    { id: 'decor_gong', name: 'Gong de Bronce', description: 'Para anunciar cada misión cumplida.', price: 520, requiredLevel: 5, radius: 0.45, rarity: 'epico', icon: '🥁' },
    { id: 'decor_torii_mini', name: 'Torii de Ofrendas', description: 'Un pequeño portal sagrado, rojo bermellón.', price: 560, requiredLevel: 5, radius: 0.55, rarity: 'epico', icon: '⛩️' },
    { id: 'decor_chest', name: 'Cofre del Tesoro', description: 'Rebalsa de oro. Brilla aunque esté cerrado.', price: 650, requiredLevel: 5, radius: 0.35, rarity: 'epico', icon: '💰' },
    { id: 'decor_dragon', name: 'Estatua del Dragón', description: 'El guardián legendario. Solo los más constantes lo despiertan.', price: 1200, requiredLevel: 8, radius: 0.6, rarity: 'legendario', icon: '🐉' },
    // de evento (solo mientras dura; comprados, quedan para siempre)
    { id: 'decor_kadomatsu', name: 'Kadomatsu', description: 'Bambú cortado en diagonal, pino y cuerda de paja: la buena suerte del año que empieza.', price: 240, requiredLevel: 1, radius: 0.35, rarity: 'raro', icon: '🎍', season: 'new_year' },
    { id: 'decor_furin', name: 'Fūrin', description: 'Una campanita de vidrio que tintinea con la brisa del verano.', price: 160, requiredLevel: 1, radius: 0.3, rarity: 'raro', icon: '🎐', season: 'summer' },
    { id: 'decor_momiji', name: 'Arce Momiji', description: 'Un arce que se prende rojo fuego cuando llega el otoño.', price: 300, requiredLevel: 1, radius: 0.55, rarity: 'epico', icon: '🍁', season: 'autumn' },
    { id: 'decor_snowman', name: 'Muñeco de Nieve', description: 'Bola sobre bola, con bufanda roja. En tu isla no se derrite.', price: 200, requiredLevel: 1, radius: 0.35, rarity: 'raro', icon: '⛄', season: 'winter' },
    { id: 'decor_hanami', name: 'Manta de Hanami', description: 'Para mirar los cerezos en flor, con dango y té caliente.', price: 260, requiredLevel: 1, radius: 0.5, rarity: 'epico', icon: '🍡', season: 'spring' },
]

export const DECOR_BY_ID: Record<string, DecorItem> = Object.fromEntries(DECOR_ITEMS.map(d => [d.id, d]))

export const RARITY_STYLE: Record<DecorRarity, { label: string; color: string; glow: string }> = {
    comun: { label: 'Común', color: '#a1a1aa', glow: 'rgba(161,161,170,0.25)' },
    raro: { label: 'Raro', color: '#38bdf8', glow: 'rgba(56,189,248,0.35)' },
    epico: { label: 'Épico', color: '#c084fc', glow: 'rgba(192,132,252,0.4)' },
    legendario: { label: 'Legendario', color: '#fbbf24', glow: 'rgba(251,191,36,0.5)' },
}

// Una pieza colocada (o guardada) en la isla. x/z en metros sobre la isla, rot en radianes.
export interface IslandItem {
    id: string
    item_id: string
    x: number
    z: number
    rot: number
    placed: boolean
    // regalo de un aliado (lib/gifts.ts): gift_opened false = la caja todavía no se abrió
    gift_from?: string | null
    gift_opened?: boolean
    created_at?: string
    giver?: { username: string | null } | null
}
