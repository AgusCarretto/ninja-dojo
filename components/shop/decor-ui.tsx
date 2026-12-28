// Piezas compartidas de la sección "Isla" de la tienda: tipos, moneda, ícono,
// estilos de animación y una vista de carga para las miniaturas.
import { useId, type CSSProperties } from 'react'
import type { DecorItem, DecorRarity } from '@/lib/constants/decor'
import type { UnlockedAchievement } from '@/lib/constants/achievements'

export interface DecorBuyResult {
    ok: boolean
    error?: string                                  // mensaje para el usuario si falló
    achievements?: UnlockedAchievement[] | null     // logros desbloqueados por la compra
}

export type DecorBuyHandler = (item: DecorItem) => Promise<DecorBuyResult>

// Aliado (amistad aceptada) al que se le puede regalar
export interface Ally { id: string; username: string; avatarUrl?: string | null; level?: number }

export type DecorGiftHandler = (item: DecorItem, ally: Ally) => Promise<DecorBuyResult>

export const RARITY_ORDER: DecorRarity[] = ['comun', 'raro', 'epico', 'legendario']

export function sizeLabel(radius: number): string {
    if (radius <= 0.35) return 'Chico'
    if (radius <= 0.5) return 'Mediano'
    return 'Grande'
}

export function formatGold(n: number): string {
    return Math.max(0, Math.round(n)).toLocaleString('es-AR')
}

// Moneda "mon" (redonda con agujero cuadrado), dorada
export function GoldCoin({ size = 16, className = '' }: { size?: number; className?: string }) {
    const gid = useId()
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
            <defs>
                <radialGradient id={gid} cx="35%" cy="30%" r="75%">
                    <stop offset="0" stopColor="#fff3b0" />
                    <stop offset="0.45" stopColor="#fbbf24" />
                    <stop offset="1" stopColor="#b45309" />
                </radialGradient>
            </defs>
            <circle cx="12" cy="12" r="10.5" fill={`url(#${gid})`} stroke="#7c3a0a" strokeWidth="1" />
            <circle cx="12" cy="12" r="7.4" fill="none" stroke="#92400e" strokeOpacity="0.55" strokeWidth="1" />
            <rect x="9.3" y="9.3" width="5.4" height="5.4" rx="0.6" fill="#5b2a06" stroke="#fde68a" strokeOpacity="0.5" strokeWidth="0.6" />
        </svg>
    )
}

// Isla flotante (para la pestaña "Isla")
export function IslandIcon({ size = 16, className = '' }: { size?: number; className?: string }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
            <path d="M3 13.5c0-1 4-2 9-2s9 1 9 2-4 2-9 2-9-1-9-2Z" />
            <path d="M4.5 15 9 20.5h6l4.5-5.5" />
            <path d="M12 11.5V6" />
            <path d="M12 6c-1.6-1.8-4-2-5.5-1 1.7.3 3.6 1.3 5.5 1Z" />
            <path d="M12 6c1.4-2 3.8-2.5 5.5-1.6-1.7.4-3.6 1.4-5.5 1.6Z" />
        </svg>
    )
}

// Animaciones propias de la tienda (React las sube al <head> una sola vez)
const SHOP_CSS = `
@keyframes dshop-spin { to { transform: rotate(360deg) } }
@keyframes dshop-float { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
@keyframes dshop-shine { 0% { transform: translateX(-160%) skewX(-18deg) } 55%, 100% { transform: translateX(260%) skewX(-18deg) } }
@keyframes dshop-twinkle { 0%, 100% { opacity: 0; transform: scale(.3) rotate(0deg) } 50% { opacity: 1; transform: scale(1) rotate(45deg) } }
@keyframes dshop-ping { 0% { transform: scale(1); opacity: .75 } 100% { transform: scale(2.6); opacity: 0 } }
@keyframes dshop-shimmer { from { transform: translateX(-110%) } to { transform: translateX(110%) } }
.dshop-shimmer::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 20%, rgba(255,255,255,.13) 50%, transparent 80%); animation: dshop-shimmer 1.3s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .dshop-anim, .dshop-shimmer::after { animation: none !important } }
`

export function DecorShopStyles() {
    return <style href="decor-shop-fx" precedence="default">{SHOP_CSS}</style>
}

// Mientras baja el código 3D: la misma silueta que usa la miniatura
export function ThumbLoading() {
    return (
        <div className="absolute inset-0" aria-hidden>
            <div className="dshop-shimmer absolute left-1/2 top-[18%] h-[50%] w-[34%] -translate-x-1/2 overflow-hidden rounded-[45%] bg-white/[0.06]" />
            <div className="dshop-shimmer absolute bottom-[16%] left-1/2 h-[15%] w-[66%] -translate-x-1/2 overflow-hidden rounded-[50%] bg-white/[0.07]" />
        </div>
    )
}

// Destellos de cuatro puntas (para épicos y legendarios)
export function Sparkle({ className = '', style, color = '#fff' }: { className?: string; style?: CSSProperties; color?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden>
            <path d="M12 0c.8 6.2 5 10.6 12 12-7 1.4-11.2 5.8-12 12-.8-6.2-5-10.6-12-12C7 10.6 11.2 6.2 12 0Z" fill={color} />
        </svg>
    )
}
