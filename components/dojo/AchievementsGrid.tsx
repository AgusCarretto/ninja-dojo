'use client'

import { Fragment, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarCheck, Lock } from 'lucide-react'
import { ACHIEVEMENTS, TIER_STYLE, type Achievement, type AchievementTier } from '@/lib/constants/achievements'
import Medallion from '@/components/fx/Medallion'
import Coin from '@/components/fx/Coin'

interface AchievementsGridProps {
    unlockedIds: string[]
    /** get_my_stats(): { tasks, bosses, streak, ... } para las barras de progreso */
    stats?: Record<string, number> | null
    compact?: boolean
    /** id -> fecha ISO de desbloqueo (se muestra al tocar) */
    unlockedAt?: Record<string, string>
}

const TIERS: AchievementTier[] = ['bronce', 'plata', 'oro']

function formatDate(iso?: string) {
    if (!iso) return null
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function Detail({ a, unlocked, current, date }: { a: Achievement; unlocked: boolean; current: number | null; date: string | null }) {
    const tier = TIER_STYLE[a.tier]
    const pct = current === null ? 0 : Math.min(100, (current / a.threshold) * 100)

    return (
        <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
            className="col-span-full overflow-hidden"
        >
            <div
                className="relative my-1 flex items-center gap-3 overflow-hidden rounded-2xl border p-3"
                style={{
                    borderColor: unlocked ? `${tier.ring}55` : 'rgba(255,255,255,0.08)',
                    background: unlocked
                        ? `radial-gradient(circle at 36px 50%, ${tier.glow} 0%, transparent 60%), rgba(24,24,27,0.9)`
                        : 'rgba(24,24,27,0.7)',
                }}
            >
                <Medallion icon={a.icon} tier={a.tier} size={48} locked={!unlocked} rays={unlocked} />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <p className={`truncate text-sm font-black ${unlocked ? 'text-white' : 'text-zinc-300'}`}>{a.name}</p>
                        <span
                            className="shrink-0 rounded-full px-1.5 py-px text-[8px] font-black uppercase tracking-widest"
                            style={{ color: tier.ring, background: `${tier.ring}1a`, border: `1px solid ${tier.ring}33` }}
                        >
                            {tier.label}
                        </span>
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-400">{a.description}</p>
                    <div className="mt-1.5 flex items-center gap-3 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 text-amber-300">
                            <Coin size={13} /> +{a.reward}
                        </span>
                        {unlocked ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                                <CalendarCheck size={12} />
                                {date ? date : 'Desbloqueado'}
                            </span>
                        ) : current !== null ? (
                            <span className="flex flex-1 items-center gap-2 text-zinc-400">
                                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                                    <span
                                        className="block h-full rounded-full bg-gradient-to-r from-amber-600 to-amber-400"
                                        style={{ width: `${pct}%` }}
                                    />
                                </span>
                                <span className="tabular-nums">{Math.min(current, a.threshold)}/{a.threshold}</span>
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 text-zinc-500"><Lock size={11} /> Bloqueado</span>
                        )}
                    </div>
                </div>
            </div>
        </motion.div>
    )
}

export default function AchievementsGrid({ unlockedIds, stats, compact = false, unlockedAt }: AchievementsGridProps) {
    const [selected, setSelected] = useState<string | null>(null)
    const unlocked = new Set(unlockedIds)
    const total = ACHIEVEMENTS.length
    const count = ACHIEVEMENTS.filter(a => unlocked.has(a.id)).length
    const goldEarned = ACHIEVEMENTS.reduce((sum, a) => sum + (unlocked.has(a.id) ? a.reward : 0), 0)
    const cols = compact ? 4 : 3
    const medal = compact ? 44 : 56
    const selectedIndex = selected ? ACHIEVEMENTS.findIndex(a => a.id === selected) : -1
    const selectedRowEnd = selectedIndex < 0 ? -1 : Math.min(total - 1, Math.floor(selectedIndex / cols) * cols + cols - 1)

    return (
        <div className="w-full">
            {/* Encabezado */}
            <div className="mb-4">
                <div className="flex items-end justify-between gap-3">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Logros</p>
                        <p className="leading-none">
                            <span className="text-3xl font-black text-white tabular-nums">{count}</span>
                            <span className="text-lg font-black text-zinc-600 tabular-nums">/{total}</span>
                            <span className="ml-1.5 text-sm font-bold text-zinc-400">logros</span>
                        </p>
                    </div>
                    <div className="text-right">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500">Oro ganado</p>
                        <p className="flex items-center justify-end gap-1 text-lg font-black leading-none text-amber-300 tabular-nums">
                            <Coin size={16} /> {goldEarned}
                        </p>
                    </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/5">
                    <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                        initial={{ width: 0 }}
                        animate={{ width: `${(count / total) * 100}%` }}
                        transition={{ duration: 0.9, ease: 'easeOut', delay: 0.1 }}
                    />
                </div>
                <div className="mt-2 flex gap-2">
                    {TIERS.map(t => {
                        const all = ACHIEVEMENTS.filter(a => a.tier === t)
                        const got = all.filter(a => unlocked.has(a.id)).length
                        return (
                            <span
                                key={t}
                                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                                style={{ color: TIER_STYLE[t].ring, borderColor: `${TIER_STYLE[t].ring}33`, background: `${TIER_STYLE[t].ring}12` }}
                            >
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: TIER_STYLE[t].ring }} />
                                {TIER_STYLE[t].label} {got}/{all.length}
                            </span>
                        )
                    })}
                </div>
            </div>

            {/* Grilla */}
            <div className={`grid gap-2 ${compact ? 'grid-cols-4' : 'grid-cols-3'}`}>
                {ACHIEVEMENTS.map((a, i) => {
                    const isUnlocked = unlocked.has(a.id)
                    const current = stats ? Number(stats[a.metric] ?? 0) : null
                    const pct = current === null ? 0 : Math.min(100, (current / a.threshold) * 100)
                    const isSelected = selected === a.id
                    const tier = TIER_STYLE[a.tier]

                    return (
                        <Fragment key={a.id}>
                            <motion.button
                                type="button"
                                onClick={() => setSelected(isSelected ? null : a.id)}
                                aria-label={`${a.name}${isUnlocked ? ' (desbloqueado)' : ''}`}
                                aria-expanded={isSelected}
                                initial={{ opacity: 0, scale: 0.85, y: 8 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                transition={{ delay: Math.min(i * 0.025, 0.4), type: 'spring', stiffness: 420, damping: 26 }}
                                whileTap={{ scale: 0.93 }}
                                className={`relative flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 pb-2 ${compact ? 'pt-2' : 'pt-3'} transition-colors ${isSelected
                                    ? 'bg-white/[0.07]'
                                    : isUnlocked ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]' : 'border-white/5 bg-black/30 hover:bg-white/[0.03]'
                                    }`}
                                style={isSelected ? { borderColor: isUnlocked ? tier.ring : 'rgba(255,255,255,0.25)' } : undefined}
                            >
                                <Medallion icon={a.icon} tier={a.tier} size={medal} locked={!isUnlocked} shine={isUnlocked} />
                                <p className={`line-clamp-2 min-h-[2.2em] text-center font-bold leading-[1.1] ${compact ? 'text-[9px]' : 'text-[11px]'} ${isUnlocked ? 'text-white' : 'text-zinc-500'}`}>
                                    {a.name}
                                </p>
                                {isUnlocked ? (
                                    <span className="text-[8px] font-black uppercase tracking-widest" style={{ color: tier.ring }}>
                                        {tier.label}
                                    </span>
                                ) : current !== null ? (
                                    <div className="w-full px-1">
                                        <div className="h-1 overflow-hidden rounded-full bg-white/10">
                                            <div
                                                className="h-full rounded-full bg-gradient-to-r from-amber-700 to-amber-400"
                                                style={{ width: `${pct}%` }}
                                            />
                                        </div>
                                        <p className="mt-0.5 text-center text-[9px] font-bold text-zinc-500 tabular-nums">
                                            {Math.min(current, a.threshold)}/{a.threshold}
                                        </p>
                                    </div>
                                ) : (
                                    <span className="text-[8px] font-black uppercase tracking-widest text-zinc-600">Bloqueado</span>
                                )}
                            </motion.button>

                            {i === selectedRowEnd && (
                                <AnimatePresence initial>
                                    {selectedIndex >= 0 && (
                                        <Detail
                                            key={ACHIEVEMENTS[selectedIndex].id}
                                            a={ACHIEVEMENTS[selectedIndex]}
                                            unlocked={unlocked.has(ACHIEVEMENTS[selectedIndex].id)}
                                            current={stats ? Number(stats[ACHIEVEMENTS[selectedIndex].metric] ?? 0) : null}
                                            date={formatDate(unlockedAt?.[ACHIEVEMENTS[selectedIndex].id])}
                                        />
                                    )}
                                </AnimatePresence>
                            )}
                        </Fragment>
                    )
                })}
            </div>
            {!selected && (
                <p className="mt-3 text-center text-[10px] font-medium text-zinc-600">Tocá un logro para ver el detalle</p>
            )}
        </div>
    )
}
