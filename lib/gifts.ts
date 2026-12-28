// Regalos entre aliados: textos, regalos sin abrir y los chequeos que repite el cliente
// (la regla manda en el servidor: public.gift_item, migración 20261228150000_gifts.sql).
import { saleState, type EventId } from './events/seasons.ts'

export const GIFTS_PER_DAY = 5

// nombres del catálogo que van con "una"
const FEMININE = new Set(['Estatua', 'Fuente', 'Campana', 'Manta'])

export function withArticle(name: string): string {
    return `${FEMININE.has(name.split(' ')[0]) ? 'una' : 'un'} ${name}`
}

export function giftMessage(from: string | null, itemName: string): string {
    return `¡${from ?? 'Un aliado'} te regaló ${withArticle(itemName)}!`
}

export interface PendingGift { id: string; itemId: string; from: string | null }

interface GiftRow {
    id: string
    item_id: string
    gift_from?: string | null
    gift_opened?: boolean
    created_at?: string
    giver?: { username: string | null } | null
}

/** Regalos sin abrir, del más viejo al más nuevo (se abren de a uno).
 *  Sin gift_from (el que regaló borró su cuenta) igual se abre: "Un aliado" */
export function pendingGifts(items: GiftRow[]): PendingGift[] {
    return items
        .filter(i => i.gift_opened === false)
        .sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
        .map(i => ({ id: i.id, itemId: i.item_id, from: i.giver?.username ?? null }))
}

/** Lo que ya es del dueño a la vista: un regalo sin abrir no se muestra ni se cuenta
 *  (en la isla, el editor y la tienda) hasta que abre la caja */
export function openedItems<T extends { gift_opened?: boolean }>(items: T[]): T[] {
    return items.filter(i => i.gift_opened !== false)
}

/** Lo que impide regalar este objeto (mismos textos que el servidor) o null */
export function giftBlocker(
    item: { price: number; requiredLevel: number; season?: EventId },
    me: { gold: number; level: number; now: Date },
): string | null {
    if (saleState(item, me.now) === 'ended') return 'Este objeto es de un evento que ya terminó'
    if (me.level < item.requiredLevel) return 'Nivel insuficiente'
    if (me.gold < item.price) return 'Oro insuficiente'
    return null
}
