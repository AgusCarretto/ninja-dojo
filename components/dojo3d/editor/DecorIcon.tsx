'use client'
// Ícono de un objeto de la isla para el HUD del editor.
import { DECOR_BY_ID, RARITY_STYLE } from '@/lib/constants/decor'

export default function DecorIcon({ itemId, size = 56 }: { itemId: string; size?: number }) {
    const item = DECOR_BY_ID[itemId]
    if (!item) return null
    const rarity = RARITY_STYLE[item.rarity]
    return (
        <div
            className="rounded-xl flex items-center justify-center shrink-0"
            style={{ width: size, height: size, background: `radial-gradient(circle at 50% 60%, ${rarity.glow}, transparent 70%)` }}
        >
            <span style={{ fontSize: size * 0.55, lineHeight: 1 }}>{item.icon}</span>
        </div>
    )
}
