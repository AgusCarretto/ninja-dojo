'use client'
// Sección "Isla" de la tienda: objetos 3D que se compran con oro y se colocan en la isla.
// Presentacional: los datos y la compra real llegan por props (ver app/shop/page.tsx).

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Lock, Plus } from 'lucide-react'
import useSound from 'use-sound'
import { toast } from 'sonner'
import { DECOR_BY_ID, DECOR_ITEMS, RARITY_STYLE, type DecorItem, type DecorRarity } from '@/lib/constants/decor'
import { celebrate } from '@/lib/celebrate'
import { sfx } from '@/lib/sfx'
import { useSoundContext } from '@/components/ui/SoundContext'
import DecorDetailSheet, { type ItemSale } from './DecorDetailSheet'
import { EVENT_BY_ID, daysLeft, daysLeftLabel, saleState, splitShop } from '@/lib/events/seasons'
import {
    DecorShopStyles, GoldCoin, RARITY_ORDER, Sparkle, ThumbLoading, formatGold,
    type Ally, type DecorBuyHandler, type DecorBuyResult, type DecorGiftHandler,
} from './decor-ui'
import { withArticle } from '@/lib/gifts'

export type { Ally, DecorBuyResult, DecorBuyHandler, DecorGiftHandler } from './decor-ui'

// three.js en un bundle aparte y solo en el cliente
const DecorThumb = dynamic(
    () => import('@/components/dojo3d/decor/thumbnails').then(m => m.DecorThumb),
    { ssr: false, loading: () => <ThumbLoading /> },
)

export interface DecorShopProps {
    gold: number
    level: number
    ownedCounts: Record<string, number>   // item_id -> cuántos tiene (colocados + guardados)
    storedCount: number                   // comprados que todavía no están en la isla
    onBuy: DecorBuyHandler
    busyId?: string | null
    now?: Date                            // fecha para los eventos (demo); sin dato: hoy
    allies?: Ally[]                       // a quién se le puede regalar (sin dato: no se ofrece regalar)
    onGift?: DecorGiftHandler
}

type Filter = 'todos' | DecorRarity
const FILTERS: Filter[] = ['todos', ...RARITY_ORDER]

interface Fx {
    id: string | null
    pop: number         // compras exitosas en esta ficha
    fail: number        // compras fallidas en esta ficha
    bought: boolean     // mostrando "¡Es tuyo!"
}

function errorMessage(e: unknown): string {
    if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
        return (e as { message: string }).message
    }
    return 'No se pudo completar la compra.'
}

export default function DecorShop({ gold, level, ownedCounts, storedCount, onBuy, busyId = null, now, allies, onGift }: DecorShopProps) {
    const [filter, setFilter] = useState<Filter>('todos')
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [pending, setPending] = useState<string | null>(null)
    const [fx, setFx] = useState<Fx>({ id: null, pop: 0, fail: 0, bought: false })
    const boughtTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const router = useRouter()
    const { isMuted } = useSoundContext()
    const [playKaching] = useSound('/sounds/kaching.mp3', { volume: 0.55, soundEnabled: !isMuted })

    useEffect(() => () => clearTimeout(boughtTimer.current), [])

    // eventos: se mira la fecha al abrir la tienda
    const [today] = useState(() => new Date())
    const at = now ?? today
    const { limited, regular } = splitShop(DECOR_ITEMS, at, ownedCounts)
    const items = filter === 'todos' ? regular : regular.filter(i => i.rarity === filter)
    const selected = selectedId ? DECOR_BY_ID[selectedId] ?? null : null
    const selectedSale: ItemSale | undefined = selected?.season
        ? { state: saleState(selected, at), event: EVENT_BY_ID[selected.season], daysLeft: daysLeft(selected.season, at) }
        : undefined

    const openItem = (item: DecorItem) => {
        sfx.pop()
        setSelectedId(item.id)
        setFx({ id: item.id, pop: 0, fail: 0, bought: false })
    }
    const closeSheet = useCallback(() => setSelectedId(null), [])

    const buy = async (item: DecorItem) => {
        if (pending || busyId || saleState(item, at) === 'ended') return
        setPending(item.id)
        let result: DecorBuyResult
        try {
            result = await onBuy(item)
        } catch (e) {
            result = { ok: false, error: errorMessage(e) }
        }
        setPending(null)

        if (result.ok) {
            playKaching()
            if (typeof navigator !== 'undefined') navigator.vibrate?.([14, 40, 22])
            setFx(f => ({ id: item.id, pop: (f.id === item.id ? f.pop : 0) + 1, fail: f.id === item.id ? f.fail : 0, bought: true }))
            clearTimeout(boughtTimer.current)
            boughtTimer.current = setTimeout(() => setFx(f => ({ ...f, bought: false })), 1700)
            toast.success(`¡${item.name} es tuyo!`, {
                description: 'Quedó guardado, listo para tu isla.',
                icon: item.icon,
                action: { label: 'Colocar ahora', onClick: () => router.push('/?decorar=1') },
            })
            const unlocked = result.achievements
            if (unlocked?.length) setTimeout(() => celebrate.achievements(unlocked), 900)
        } else {
            sfx.deny()
            setFx(f => ({ id: item.id, pop: f.id === item.id ? f.pop : 0, fail: (f.id === item.id ? f.fail : 0) + 1, bought: false }))
            toast.error(result.error || 'No se pudo completar la compra.')
        }
    }

    const gift = async (item: DecorItem, ally: Ally): Promise<boolean> => {
        if (!onGift || pending || busyId) return false
        setPending(item.id)
        let result: DecorBuyResult
        try {
            result = await onGift(item, ally)
        } catch (e) {
            result = { ok: false, error: errorMessage(e) }
        }
        setPending(null)
        if (!result.ok) {
            sfx.deny()
            toast.error(result.error || 'No se pudo mandar el regalo.')
            return false
        }
        playKaching()
        if (typeof navigator !== 'undefined') navigator.vibrate?.([14, 40, 22])
        toast.success(`🎁 ¡Le mandaste ${withArticle(item.name)} a ${ally.username}!`, {
            description: 'Le va a caer en su isla la próxima vez que entre.',
        })
        return true
    }

    const sheetFx = selected && fx.id === selected.id ? fx : { pop: 0, fail: 0, bought: false }

    return (
        <section className="space-y-5">
            <DecorShopStyles />
            <IslandBanner storedCount={storedCount} ownedCounts={ownedCounts} />

            {limited.length > 0 && (
                <section aria-labelledby="limited-title" className="relative overflow-hidden rounded-[26px] p-[1.5px]">
                    <div
                        className="dshop-anim absolute -inset-[60%] animate-[dshop-spin_6s_linear_infinite]"
                        style={{ background: 'conic-gradient(from 0deg, rgba(244,63,94,0.25) 0deg, #fb7185 60deg, #fde68a 110deg, #f59e0b 160deg, rgba(244,63,94,0.25) 230deg, rgba(244,63,94,0.25) 360deg)' }}
                    />
                    <div className="relative rounded-[24.5px] bg-gradient-to-b from-[#1d1014] to-[#0e0b0e] p-3">
                        <div className="mb-3 flex items-end justify-between gap-2 px-1">
                            <div>
                                <h2 id="limited-title" className="text-[15px] font-black text-white">⏳ Solo por tiempo limitado</h2>
                                <p className="text-[11.5px] font-semibold text-zinc-400">Comprado, es tuyo para siempre.</p>
                            </div>
                            <span className="shrink-0 text-xl leading-none" aria-hidden>{limited.map(l => l.event.emoji).join(' ')}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            {limited.map(({ item, event, daysLeft: left }, i) => (
                                <DecorCard
                                    key={item.id}
                                    item={item}
                                    index={i}
                                    gold={gold}
                                    level={level}
                                    owned={ownedCounts[item.id] ?? 0}
                                    badge={`${event.emoji} ${daysLeftLabel(left)}`}
                                    onOpen={openItem}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* filtros por rareza */}
            <div
                className="flex gap-2 overflow-x-auto no-scrollbar [mask-image:linear-gradient(to_right,black_88%,transparent)] pr-8"
                role="tablist"
                aria-label="Filtrar por rareza"
            >
                {FILTERS.map(f => {
                    const active = filter === f
                    const color = f === 'todos' ? '#f59e0b' : RARITY_STYLE[f].color
                    return (
                        <button
                            key={f}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setFilter(f)}
                            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] font-bold transition-all duration-200 active:scale-95 ${active ? '' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200'}`}
                            style={active ? { color, borderColor: `${color}80`, background: `${color}1c`, boxShadow: `0 0 18px -4px ${color}66` } : undefined}
                        >
                            {f !== 'todos' && <span className="h-1.5 w-1.5 rounded-full" style={{ background: color, boxShadow: active ? `0 0 6px ${color}` : undefined }} />}
                            {f === 'todos' ? 'Todos' : RARITY_STYLE[f].label}
                        </button>
                    )
                })}
            </div>

            <div className="relative grid grid-cols-2 gap-3">
                <AnimatePresence mode="popLayout" initial={true}>
                    {items.map((item, i) => (
                        <DecorCard
                            key={item.id}
                            item={item}
                            index={i}
                            gold={gold}
                            level={level}
                            owned={ownedCounts[item.id] ?? 0}
                            badge={item.season ? 'Edición limitada' : undefined}
                            ended={!!item.season}
                            tutorialTarget={i === 0}
                            onOpen={openItem}
                        />
                    ))}
                </AnimatePresence>
            </div>

            <AnimatePresence>
                {selected && (
                    <DecorDetailSheet
                        key="decor-sheet"
                        item={selected}
                        gold={gold}
                        level={level}
                        ownedCount={ownedCounts[selected.id] ?? 0}
                        busy={pending === selected.id || busyId === selected.id}
                        popKey={sheetFx.pop}
                        failKey={sheetFx.fail}
                        justBought={sheetFx.bought}
                        sale={selectedSale}
                        gift={allies && onGift ? { allies, now: at, onGift: ally => gift(selected, ally) } : undefined}
                        onBuy={() => buy(selected)}
                        onClose={closeSheet}
                    />
                )}
            </AnimatePresence>
        </section>
    )
}

// ---------- tarjeta ----------

interface DecorCardProps {
    item: DecorItem
    index: number
    gold: number
    level: number
    owned: number
    badge?: string             // cinta abajo de la vitrina (evento: días que quedan)
    tutorialTarget?: boolean   // el tutorial señala esta tarjeta
    ended?: boolean            // de un evento que ya terminó (solo se ve si lo tenés): no se compra
    onOpen: (item: DecorItem) => void
}

function DecorCard({ item, index, gold, level, owned, badge, tutorialTarget = false, ended = false, onOpen }: DecorCardProps) {
    const rarity = RARITY_STYLE[item.rarity]
    const locked = level < item.requiredLevel
    const affordable = gold >= item.price
    const dim = locked || ended
    const legendary = item.rarity === 'legendario'
    const epic = item.rarity === 'epico'

    return (
        <motion.button
            layout
            type="button"
            onClick={() => onOpen(item)}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            whileTap={{ scale: 0.965 }}
            transition={{
                type: 'spring', stiffness: 380, damping: 30, delay: Math.min(index, 12) * 0.03,
                layout: { type: 'spring', stiffness: 420, damping: 36 },
            }}
            data-tutorial={tutorialTarget ? 'buy-decor' : undefined}
            aria-label={`${item.name}, ${rarity.label}, ${item.price} de oro${locked ? `, se desbloquea en nivel ${item.requiredLevel}` : ''}${owned ? `, tenés ${owned}` : ''}${ended ? ', evento terminado' : ''}`}
            className="group relative overflow-hidden rounded-[22px] p-[1.5px] text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
            style={legendary ? undefined : { background: `linear-gradient(180deg, ${rarity.color}5c, ${rarity.color}12 46%, rgba(255,255,255,0.05))` }}
        >
            {legendary && (
                <div
                    className="dshop-anim absolute -inset-[60%] animate-[dshop-spin_3.6s_linear_infinite]"
                    style={{ background: 'conic-gradient(from 0deg, rgba(251,191,36,0.12) 0deg, #f59e0b 40deg, #fff4c2 75deg, #fbbf24 105deg, rgba(251,191,36,0.12) 165deg, rgba(251,191,36,0.12) 360deg)' }}
                />
            )}

            <div className="relative h-full overflow-hidden rounded-[20.5px] bg-gradient-to-b from-[#18181e] to-[#0e0e12]">
                {/* vitrina */}
                <div className="relative aspect-[1/0.92] overflow-hidden">
                    <div className="absolute inset-0" style={{ background: `radial-gradient(72% 62% at 50% 60%, ${rarity.glow}, transparent 74%)` }} />
                    <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_-12%,rgba(255,255,255,0.07),transparent_58%)]" />
                    {legendary && (
                        <div
                            className="dshop-anim absolute -inset-[35%] animate-[dshop-spin_20s_linear_infinite] opacity-70"
                            style={{
                                background: 'repeating-conic-gradient(from 0deg, rgba(251,191,36,0.28) 0deg 7deg, transparent 7deg 22deg)',
                                WebkitMaskImage: 'radial-gradient(circle, black 14%, transparent 60%)',
                                maskImage: 'radial-gradient(circle, black 14%, transparent 60%)',
                            }}
                        />
                    )}
                    {(epic || legendary) && !locked && (
                        <>
                            <Sparkle className="dshop-anim absolute left-[16%] top-[30%] h-2.5 w-2.5 animate-[dshop-twinkle_2.4s_ease-in-out_infinite]" color={rarity.color} />
                            <Sparkle className="dshop-anim absolute right-[15%] top-[22%] h-2 w-2 animate-[dshop-twinkle_2.4s_ease-in-out_0.9s_infinite]" color="#ffffff" />
                            <Sparkle className="dshop-anim absolute right-[24%] bottom-[30%] h-1.5 w-1.5 animate-[dshop-twinkle_2.4s_ease-in-out_1.6s_infinite]" color={rarity.color} />
                        </>
                    )}

                    <div
                        className={`absolute inset-x-[5%] bottom-[2%] top-[9%] transition-[transform,filter] duration-300 ease-out group-hover:-translate-y-1 group-hover:scale-[1.03] ${locked ? 'brightness-[0.5] grayscale-[0.8]' : ''}`}
                    >
                        <DecorThumb id={item.id} />
                    </div>

                    {legendary && !locked && (
                        <div className="dshop-anim pointer-events-none absolute inset-y-0 left-0 w-1/2 animate-[dshop-shine_4.5s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-amber-100/20 to-transparent" />
                    )}

                    <span
                        className="absolute left-2 top-2 rounded-full border px-2 py-[3px] text-[9px] font-black uppercase tracking-[0.12em] backdrop-blur-sm"
                        style={{ color: rarity.color, borderColor: `${rarity.color}4d`, background: 'rgba(10,10,14,0.55)' }}
                    >
                        {rarity.label}
                    </span>

                    {owned > 0 && (
                        <motion.span
                            key={owned}
                            initial={{ scale: 0.5, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 520, damping: 17 }}
                            className="absolute right-2 top-2 rounded-full border border-emerald-400/35 bg-emerald-950/70 px-2 py-[3px] text-[9.5px] font-black text-emerald-300 backdrop-blur-sm"
                        >
                            Tenés ×{owned}
                        </motion.span>
                    )}

                    {badge && !locked && (
                        <div className="absolute inset-x-0 bottom-2 flex justify-center">
                            <span className="rounded-full border border-amber-200/40 bg-black/70 px-2.5 py-1 text-[10px] font-black text-amber-100 backdrop-blur">
                                {badge}
                            </span>
                        </div>
                    )}
                    {locked && (
                        <div className="absolute inset-x-0 bottom-2.5 flex justify-center">
                            <span className="flex items-center gap-1 rounded-full border border-white/10 bg-black/70 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-zinc-200 backdrop-blur">
                                <Lock size={11} strokeWidth={2.5} /> Nivel {item.requiredLevel}
                            </span>
                        </div>
                    )}
                </div>

                {/* datos */}
                <div className="px-3 pb-3 pt-1.5">
                    <h3 className={`line-clamp-2 min-h-[2.5em] text-[13.5px] font-bold leading-[1.25] ${locked ? 'text-zinc-400' : 'text-white'}`}>
                        {item.name}
                    </h3>
                    <div className="mt-1.5 flex items-center justify-between">
                        <span className={`flex items-center gap-1.5 text-[15px] font-black tabular-nums ${dim ? 'text-zinc-500' : affordable ? 'text-amber-200' : 'text-rose-300/85'}`}>
                            <GoldCoin size={16} className={dim ? 'opacity-50 grayscale' : ''} />
                            {formatGold(item.price)}
                        </span>
                        <span
                            className={`grid h-7 w-7 place-items-center rounded-full transition-colors ${dim
                                ? ended ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.04] text-zinc-500'
                                : affordable
                                    ? 'bg-amber-400 text-[#2a1503] shadow-[0_0_14px_-2px_rgba(245,158,11,0.7)] group-hover:bg-amber-300'
                                    : 'bg-white/[0.06] text-zinc-300'}`}
                            aria-hidden
                        >
                            {locked ? <Lock size={13} /> : ended ? <Check size={14} strokeWidth={3} /> : <Plus size={15} strokeWidth={3} />}
                        </span>
                    </div>
                </div>
            </div>
        </motion.button>
    )
}

// ---------- banner ----------

const RARITY_RANK: Record<DecorRarity, number> = { comun: 0, raro: 1, epico: 2, legendario: 3 }

function IslandBanner({ storedCount, ownedCounts }: { storedCount: number; ownedCounts: Record<string, number> }) {
    const ownedItems = DECOR_ITEMS
        .filter(i => (ownedCounts[i.id] ?? 0) > 0)
        .sort((a, b) => RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] || b.price - a.price)
    const totalOwned = ownedItems.reduce((n, i) => n + (ownedCounts[i.id] ?? 0), 0)
    const shown = ownedItems.slice(0, 4)
    const extra = ownedItems.length - shown.length

    const title = storedCount > 0
        ? `${storedCount} ${storedCount === 1 ? 'objeto espera' : 'objetos esperan'} su lugar`
        : totalOwned > 0 ? 'Todo en su lugar' : 'Tu isla te espera'
    const subtitle = storedCount > 0
        ? 'Están guardados. Ubicalos donde quieras.'
        : totalOwned > 0 ? 'Sumá más objetos y seguí decorando.' : 'Comprá tu primer objeto y hacela tuya.'

    return (
        <div
            className="relative overflow-hidden rounded-[26px] border border-white/10 p-4 shadow-[0_20px_40px_-24px_rgba(0,0,0,0.9)]"
            style={{ background: 'linear-gradient(135deg, #1d1636 0%, #10212d 55%, #2b1a06 100%)' }}
        >
            {/* cielo: estrellitas y resplandor */}
            <div className="pointer-events-none absolute inset-0" aria-hidden>
                <div className="absolute -right-10 -top-12 h-44 w-44 rounded-full bg-amber-400/20 blur-3xl" />
                <div className="absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-sky-400/10 blur-3xl" />
                {[[12, 18], [30, 10], [48, 22], [8, 60], [40, 78], [62, 12], [92, 70]].map(([x, y], i) => (
                    <span
                        key={i}
                        className="dshop-anim absolute h-[3px] w-[3px] animate-[dshop-twinkle_3s_ease-in-out_infinite] rounded-full bg-white/70"
                        style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.45}s` }}
                    />
                ))}
            </div>

            <FloatingIslandArt className="dshop-anim pointer-events-none absolute -right-1 top-2 w-[128px] animate-[dshop-float_4.5s_ease-in-out_infinite]" />

            <div className="relative">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-400/90">Tu isla</p>
                <h2 className="mt-1 max-w-[62%] text-[19px] font-black leading-[1.12] tracking-tight text-white">{title}</h2>
                <p className="mt-1 max-w-[60%] text-[12px] leading-snug text-zinc-400">{subtitle}</p>

                <div className="mt-4 flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center">
                        {shown.length > 0 ? (
                            <div className="flex -space-x-2.5">
                                {shown.map(i => (
                                    <div
                                        key={i.id}
                                        className="relative h-10 w-10 overflow-hidden rounded-full border-2 bg-[#14141a]"
                                        style={{ borderColor: `${RARITY_STYLE[i.rarity].color}aa`, boxShadow: `0 0 10px -2px ${RARITY_STYLE[i.rarity].glow}` }}
                                        title={i.name}
                                    >
                                        <DecorThumb id={i.id} className="scale-[1.25]" />
                                    </div>
                                ))}
                                {extra > 0 && (
                                    <div className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-white/15 bg-[#14141a] text-[11px] font-black text-zinc-300">
                                        +{extra}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <span className="text-[11px] font-semibold text-zinc-500">Sin objetos todavía</span>
                        )}
                    </div>

                    <Link
                        href="/?decorar=1"
                        className="relative flex shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-4 py-2.5 text-[13px] font-black text-[#2a1503] shadow-[0_10px_24px_-10px_rgba(245,158,11,0.9),inset_0_1px_0_rgba(255,255,255,0.55)] transition-transform active:scale-95"
                    >
                        Decorar mi isla <span aria-hidden>→</span>
                        {storedCount > 0 && (
                            <span className="absolute -right-1 -top-1 flex h-4 w-4">
                                <span className="dshop-anim absolute inline-flex h-full w-full animate-[dshop-ping_1.6s_ease-out_infinite] rounded-full bg-rose-400" />
                                <span className="relative inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black text-white">
                                    {storedCount > 9 ? '9+' : storedCount}
                                </span>
                            </span>
                        )}
                    </Link>
                </div>
            </div>
        </div>
    )
}

// Islita flotante con torii y cerezo (ilustración del banner)
function FloatingIslandArt({ className = '' }: { className?: string }) {
    return (
        <svg viewBox="0 0 120 100" className={className} aria-hidden>
            <defs>
                <linearGradient id="dshop-rock" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#6b6180" />
                    <stop offset="1" stopColor="#262033" />
                </linearGradient>
                <linearGradient id="dshop-grass" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#9ccc6a" />
                    <stop offset="1" stopColor="#6a9a48" />
                </linearGradient>
                <radialGradient id="dshop-isl-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0" stopColor="#fbbf24" stopOpacity="0.35" />
                    <stop offset="1" stopColor="#fbbf24" stopOpacity="0" />
                </radialGradient>
            </defs>
            <circle cx="62" cy="46" r="46" fill="url(#dshop-isl-glow)" />
            <path d="M17 52 Q60 64 103 52 L84 74 L70 95 L60 82 L47 88 L33 70 Z" fill="url(#dshop-rock)" />
            <path d="M15 49 Q60 62 105 49 L101 56 Q60 68 19 56 Z" fill="#6b4a30" />
            <ellipse cx="60" cy="48" rx="45.5" ry="11" fill="url(#dshop-grass)" />
            <ellipse cx="55" cy="45.5" rx="30" ry="5.5" fill="#b4dd84" opacity="0.35" />
            {/* torii */}
            <rect x="40.5" y="31" width="2.6" height="15.5" rx="0.8" fill="#c7321f" />
            <rect x="52" y="31" width="2.6" height="15.5" rx="0.8" fill="#c7321f" />
            <path d="M36.5 28.5 Q47.5 26.4 58.6 28.5 L58 31 Q47.5 29.4 37 31 Z" fill="#e0452e" />
            <rect x="38.5" y="33.6" width="18.2" height="2" rx="0.6" fill="#c7321f" />
            <rect x="36.6" y="27.8" width="22" height="1.2" rx="0.6" fill="#2a1a14" />
            {/* cerezo */}
            <path d="M76 47 C76.5 41 77.5 37 80 32" stroke="#5a3a2a" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            <circle cx="80" cy="27" r="9" fill="#f4a6c0" />
            <circle cx="72.5" cy="30.5" r="6" fill="#f8bfd2" />
            <circle cx="87.5" cy="31" r="6.5" fill="#ee93b2" />
            <circle cx="82" cy="22.5" r="4.5" fill="#fbd3e0" />
            {/* farolito */}
            <rect x="64" y="40.5" width="4" height="6" rx="1.6" fill="#ff5a3c" />
            <circle cx="66" cy="43.5" r="5" fill="#ff8a4a" opacity="0.25" />
            {/* pétalos y polvo */}
            <circle cx="96" cy="40" r="1.2" fill="#fbd3e0" />
            <circle cx="24" cy="38" r="1" fill="#fde68a" />
            <circle cx="104" cy="24" r="0.9" fill="#fde68a" />
        </svg>
    )
}
