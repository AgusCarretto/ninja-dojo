'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { createClient } from '@/lib/supabase'
import { ACHIEVEMENT_BY_ID, TIER_STYLE, type AchievementTier } from '@/lib/constants/achievements'
import Medallion from '@/components/fx/Medallion'

const MAX = 6
const TIER_RANK: Record<AchievementTier, number> = { oro: 0, plata: 1, bronce: 2 }

interface Row {
    achievement_id: string
    unlocked_at: string
}

// Ordena: oro > plata > bronce, y dentro del mismo nivel el más reciente primero
function sortIds(rows: Row[]): string[] {
    return rows
        .filter(r => ACHIEVEMENT_BY_ID[r.achievement_id])
        .sort((a, b) => {
            const ta = TIER_RANK[ACHIEVEMENT_BY_ID[a.achievement_id].tier]
            const tb = TIER_RANK[ACHIEVEMENT_BY_ID[b.achievement_id].tier]
            return ta - tb || b.unlocked_at.localeCompare(a.unlocked_at)
        })
        .map(r => r.achievement_id)
}

/** Fila presentacional (también la usa /demo/fx con datos de prueba) */
export function AchievementBadgeRow({ ids, size = 30 }: { ids: string[]; size?: number }) {
    const [tip, setTip] = useState<string | null>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    useEffect(() => () => clearTimeout(timer.current), [])

    if (!ids.length) return null
    const shown = ids.slice(0, MAX)
    const extra = ids.length - shown.length

    const showTip = (id: string) => {
        setTip(id)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setTip(null), 1800)
    }

    const tipA = tip ? ACHIEVEMENT_BY_ID[tip] : null

    return (
        <div className="relative inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/55 py-1 pl-1.5 pr-3 backdrop-blur-md shadow-[0_6px_20px_-8px_rgba(0,0,0,0.8)]">
            <div className="flex items-center -space-x-1.5">
                {shown.map((id, i) => {
                    const a = ACHIEVEMENT_BY_ID[id]
                    return (
                        <motion.button
                            key={id}
                            type="button"
                            onClick={() => showTip(id)}
                            aria-label={a.name}
                            className="relative rounded-full"
                            style={{ zIndex: MAX - i }}
                            initial={{ scale: 0, rotate: -40 }}
                            animate={{ scale: 1, rotate: 0 }}
                            transition={{ type: 'spring', stiffness: 460, damping: 18, delay: 0.08 + i * 0.06 }}
                            whileTap={{ scale: 0.88 }}
                        >
                            <Medallion icon={a.icon} tier={a.tier} size={size} />
                        </motion.button>
                    )
                })}
            </div>
            {extra > 0 && (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-black text-white/80 tabular-nums">+{extra}</span>
            )}
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400/90">
                {ids.length} {ids.length === 1 ? 'logro' : 'logros'}
            </span>

            {/* nombre del logro tocado (debajo, alineado a la derecha para no salirse de la pantalla) */}
            <AnimatePresence>
                {tipA && (
                    <motion.span
                        key={tipA.id}
                        className="pointer-events-none absolute right-0 top-full z-10 mt-1.5 whitespace-nowrap rounded-lg border bg-zinc-950/95 px-2 py-1 text-[10px] font-bold text-white shadow-lg"
                        style={{ borderColor: `${TIER_STYLE[tipA.tier].ring}66` }}
                        initial={{ opacity: 0, y: -4, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                    >
                        {tipA.icon} {tipA.name}
                        <span className="ml-1.5 text-[9px] font-black uppercase tracking-wider" style={{ color: TIER_STYLE[tipA.tier].ring }}>
                            {TIER_STYLE[tipA.tier].label}
                        </span>
                    </motion.span>
                )}
            </AnimatePresence>
        </div>
    )
}

export default function AchievementBadges({ userId }: { userId: string }) {
    const [ids, setIds] = useState<string[]>([])

    useEffect(() => {
        if (!userId) return
        let alive = true
        createClient()
            .from('user_achievements')
            .select('achievement_id, unlocked_at')
            .eq('user_id', userId)
            .then(({ data }) => {
                if (alive) setIds(sortIds((data as Row[] | null) ?? []))
            })
        return () => { alive = false }
    }, [userId])

    return <AchievementBadgeRow ids={ids} />
}
