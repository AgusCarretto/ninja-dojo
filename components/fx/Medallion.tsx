'use client'

import { Lock } from 'lucide-react'
import { TIER_STYLE, type AchievementTier } from '@/lib/constants/achievements'
import fx from './fx.module.css'

// Aro metálico por nivel (bronce / plata / oro)
const RING: Record<AchievementTier | 'locked', string> = {
    bronce: 'conic-gradient(from 200deg, #5a2f10, #e8a165, #9a5a26, #f6c896, #6b3a14, #cd7f32, #5a2f10)',
    plata: 'conic-gradient(from 200deg, #4b4b52, #fafafa, #9b9ba3, #ffffff, #66666e, #d4d4d8, #4b4b52)',
    oro: 'conic-gradient(from 200deg, #8a3b0b, #fde68a, #d97706, #fff7c2, #a3480c, #fbbf24, #8a3b0b)',
    locked: 'conic-gradient(from 200deg, #1f1f23, #4a4a52, #26262b, #3a3a40, #1f1f23)',
}

export interface MedallionProps {
    icon: string
    tier: AchievementTier
    size?: number
    locked?: boolean
    /** rayos de luz girando detrás */
    rays?: boolean
    /** brillo que cruza la cara cada tanto */
    shine?: boolean
    className?: string
}

export default function Medallion({ icon, tier, size = 64, locked = false, rays = false, shine = false, className = '' }: MedallionProps) {
    const style = TIER_STYLE[tier]
    const ring = Math.max(2, Math.round(size * 0.075))
    const raysSize = size * 2.6

    return (
        <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
            {rays && !locked && (
                <>
                    <div
                        aria-hidden
                        className={`pointer-events-none absolute left-1/2 top-1/2 ${fx.rays}`}
                        style={{
                            width: raysSize,
                            height: raysSize,
                            marginLeft: -raysSize / 2,
                            marginTop: -raysSize / 2,
                            borderRadius: '50%',
                            background: `repeating-conic-gradient(from 0deg, ${style.glow} 0deg 7deg, transparent 7deg 22deg)`,
                            WebkitMaskImage: 'radial-gradient(circle, #000 22%, transparent 68%)',
                            maskImage: 'radial-gradient(circle, #000 22%, transparent 68%)',
                        }}
                    />
                    <div
                        aria-hidden
                        className={`pointer-events-none absolute left-1/2 top-1/2 ${fx.raysReverse}`}
                        style={{
                            width: raysSize * 0.8,
                            height: raysSize * 0.8,
                            marginLeft: -raysSize * 0.4,
                            marginTop: -raysSize * 0.4,
                            borderRadius: '50%',
                            background: `repeating-conic-gradient(from 11deg, ${style.glow} 0deg 4deg, transparent 4deg 30deg)`,
                            WebkitMaskImage: 'radial-gradient(circle, #000 25%, transparent 66%)',
                            maskImage: 'radial-gradient(circle, #000 25%, transparent 66%)',
                            opacity: 0.8,
                        }}
                    />
                </>
            )}

            {/* Aro */}
            <div
                className="absolute inset-0 rounded-full"
                style={{
                    background: RING[locked ? 'locked' : tier],
                    padding: ring,
                    boxShadow: locked
                        ? '0 2px 6px rgba(0,0,0,0.5)'
                        : `0 0 ${Math.round(size * 0.28)}px ${style.glow}, 0 3px 8px rgba(0,0,0,0.55)`,
                }}
            >
                {/* Cara */}
                <div
                    className="relative h-full w-full overflow-hidden rounded-full flex items-center justify-center"
                    style={{
                        background: locked
                            ? 'radial-gradient(circle at 50% 35%, #232326 0%, #121214 70%, #0a0a0b 100%)'
                            : `radial-gradient(circle at 50% 32%, ${style.glow} 0%, #1c1917 58%, #0c0a09 100%)`,
                        boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.75), inset 0 -1px 2px rgba(255,255,255,0.08)',
                    }}
                >
                    <span
                        className="select-none leading-none"
                        style={{
                            fontSize: size * 0.44,
                            filter: locked ? 'grayscale(1) brightness(0.55)' : `drop-shadow(0 2px 3px rgba(0,0,0,0.6))`,
                            opacity: locked ? 0.45 : 1,
                        }}
                    >
                        {icon}
                    </span>

                    {/* reflejo de la mitad superior */}
                    {!locked && (
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-t-full"
                            style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.16), transparent)' }}
                        />
                    )}

                    {shine && !locked && (
                        <div
                            aria-hidden
                            className={`pointer-events-none absolute inset-y-0 left-0 w-1/3 ${fx.shineLoop}`}
                            style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)' }}
                        />
                    )}
                </div>
            </div>

            {locked && (
                <div
                    className="absolute -bottom-0.5 -right-0.5 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500"
                    style={{ width: Math.max(14, size * 0.32), height: Math.max(14, size * 0.32) }}
                >
                    <Lock size={Math.max(8, Math.round(size * 0.16))} strokeWidth={2.6} />
                </div>
            )}
        </div>
    )
}
