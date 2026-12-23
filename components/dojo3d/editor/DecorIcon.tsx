'use client'
// Ícono de un objeto de la isla para el HUD del editor: la miniatura 3D real
// (la misma de la tienda) sobre un brillo del color de la rareza.
import dynamic from 'next/dynamic'
import { DECOR_BY_ID, RARITY_STYLE } from '@/lib/constants/decor'

const DecorThumb = dynamic(
    () => import('@/components/dojo3d/decor/thumbnails').then(m => m.DecorThumb),
    { ssr: false },
)

export default function DecorIcon({ itemId, size = 56 }: { itemId: string; size?: number }) {
    const item = DECOR_BY_ID[itemId]
    if (!item) return null
    const rarity = RARITY_STYLE[item.rarity]
    return (
        <div
            className="relative rounded-xl shrink-0"
            style={{ width: size, height: size, background: `radial-gradient(circle at 50% 60%, ${rarity.glow}, transparent 70%)` }}
        >
            <DecorThumb id={itemId} size={size} />
        </div>
    )
}
