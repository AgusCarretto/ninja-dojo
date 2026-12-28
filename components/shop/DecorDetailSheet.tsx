'use client'
// Ficha de un objeto de la isla: vista previa 3D en vivo, datos y el botón de compra.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
    AnimatePresence, animate, motion, useDragControls, useMotionValue, useTransform,
} from 'framer-motion'
import { Check, Loader2, Lock, MoveHorizontal, Ruler, Sparkles, X, Package } from 'lucide-react'
import { RARITY_STYLE, type DecorItem } from '@/lib/constants/decor'
import { daysLeftLabel, type SaleState, type SeasonEvent } from '@/lib/events/seasons'
import { DecorShopStyles, GoldCoin, Sparkle, ThumbLoading, formatGold, sizeLabel } from './decor-ui'
import type { SpinState } from './DecorPreview3D'
import GiftPanel from './GiftPanel'
import type { Ally } from './decor-ui'

const DecorPreview3D = dynamic(() => import('./DecorPreview3D'), { ssr: false })
const DecorThumb = dynamic(
    () => import('@/components/dojo3d/decor/thumbnails').then(m => m.DecorThumb),
    { ssr: false, loading: () => <ThumbLoading /> },
)

export interface DecorDetailSheetProps {
    item: DecorItem
    gold: number
    level: number
    ownedCount: number
    busy: boolean
    popKey: number          // sube con cada compra exitosa de este objeto
    failKey: number         // sube con cada compra fallida (sacudón)
    justBought: boolean     // mostrar "¡Es tuyo!" en el botón
    sale?: ItemSale         // objeto de evento: a la venta (con días que quedan) o terminado
    gift?: SheetGift        // regalar a un aliado (sin dato: no se ofrece)
    onBuy: () => void
    onClose: () => void
}

export interface ItemSale { state: SaleState; event: SeasonEvent; daysLeft: number }

export interface SheetGift { allies: Ally[]; now: Date; onGift: (ally: Ally) => Promise<boolean> }

export default function DecorDetailSheet(props: DecorDetailSheetProps) {
    // portal: por encima del header pegajoso y la barra de navegación
    if (typeof document === 'undefined') return null
    return createPortal(<SheetBody {...props} />, document.body)
}

function SheetBody({ item, gold, level, ownedCount, busy, popKey, failKey, justBought, sale, gift, onBuy, onClose }: DecorDetailSheetProps) {
    const rarity = RARITY_STYLE[item.rarity]
    const legendary = item.rarity === 'legendario'
    const locked = level < item.requiredLevel
    const missing = Math.max(0, item.price - gold)
    const ended = sale?.state === 'ended' ? sale.event : null
    const canBuy = !locked && !ended && missing === 0 && !busy
    const dragControls = useDragControls()
    const [liveOn, setLiveOn] = useState(false)
    const [liveReady, setLiveReady] = useState(false)
    const [hintGone, setHintGone] = useState(false)
    const spinRef = useRef<SpinState>({ angle: 0, vel: 0, dragging: false })
    const drag = useRef({ x: 0, t: 0 })

    // Escape cierra; el fondo no scrollea mientras la ficha está abierta
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => {
            window.removeEventListener('keydown', onKey)
            document.body.style.overflow = prev
        }
    }, [onClose])

    const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
        spinRef.current.dragging = true
        drag.current = { x: e.clientX, t: e.timeStamp }
        e.currentTarget.setPointerCapture(e.pointerId)
        setHintGone(true)
    }
    const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
        const spin = spinRef.current
        if (!spin.dragging) return
        const dx = e.clientX - drag.current.x
        const dt = Math.max(e.timeStamp - drag.current.t, 8) / 1000
        spin.angle += dx * 0.013
        spin.vel = Math.max(-14, Math.min(14, (dx * 0.013) / dt))
        drag.current = { x: e.clientX, t: e.timeStamp }
    }
    const endDrag = () => { spinRef.current.dragging = false }

    return (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-labelledby="decor-sheet-title">
            <DecorShopStyles />
            <motion.button
                type="button"
                aria-label="Cerrar"
                className="absolute inset-0 bg-black/70 backdrop-blur-[3px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                onClick={onClose}
            />

            <motion.div
                className="absolute inset-x-0 bottom-0 mx-auto max-h-[94dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-white/10 bg-[#0f0f13] shadow-[0_-20px_60px_-10px_rgba(0,0,0,0.8)] no-scrollbar"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 32, stiffness: 340, mass: 0.9 }}
                drag="y"
                dragControls={dragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.7 }}
                onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 600) onClose() }}
                onAnimationComplete={() => setLiveOn(true)}
            >
                {/* manija + barra superior (desde acá se arrastra para cerrar) */}
                <div
                    className="sticky top-0 z-20 cursor-grab touch-none bg-gradient-to-b from-[#0f0f13] via-[#0f0f13]/95 to-transparent px-5 pb-2 pt-2.5 active:cursor-grabbing"
                    onPointerDown={(e) => dragControls.start(e)}
                >
                    <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-white/15" />
                    <div className="flex items-center justify-between gap-3">
                        <RarityPill label={rarity.label} color={rarity.color} legendary={legendary} />
                        <div className="flex items-center gap-2">
                            <GoldCounter gold={gold} spendKey={popKey} spent={item.price} />
                            <button
                                type="button"
                                onClick={onClose}
                                onPointerDown={(e) => e.stopPropagation()}
                                aria-label="Cerrar"
                                className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    </div>
                </div>

                <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                    {/* escenario */}
                    <div
                        className="relative mt-1 h-[300px] select-none overflow-hidden rounded-[26px] border bg-[#0b0b0f]"
                        style={{ borderColor: `${rarity.color}33` }}
                    >
                        <StageBackdrop color={rarity.color} glow={rarity.glow} legendary={legendary} />

                        {/* miniatura mientras arranca el 3D (mismo ángulo de cámara) */}
                        <div className={`absolute inset-0 p-8 transition-opacity duration-500 ${liveReady ? 'opacity-0' : 'opacity-100'}`}>
                            <DecorThumb id={item.id} />
                        </div>

                        <div
                            className={`absolute inset-0 cursor-grab touch-pan-y transition-opacity duration-500 active:cursor-grabbing ${liveReady ? 'opacity-100' : 'opacity-0'}`}
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            onLostPointerCapture={endDrag}
                        >
                            {liveOn && (
                                <DecorPreview3D id={item.id} popKey={popKey} spinRef={spinRef} onReady={() => setLiveReady(true)} />
                            )}
                        </div>

                        {popKey > 0 && <SparkleBurst key={popKey} color={rarity.color} />}

                        <div
                            className={`pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-[11px] font-semibold text-white/70 backdrop-blur-sm transition-opacity duration-500 ${hintGone || !liveReady ? 'opacity-0' : 'opacity-100'}`}
                        >
                            <MoveHorizontal size={13} /> Arrastrá para girar
                        </div>

                        {ownedCount > 0 && (
                            <motion.div
                                key={ownedCount}
                                initial={{ scale: 0.6, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                                className="absolute right-3 top-3 flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-300 backdrop-blur-sm"
                            >
                                <Check size={12} strokeWidth={3} /> Tenés ×{ownedCount}
                            </motion.div>
                        )}
                    </div>

                    {/* datos */}
                    <div className="mt-5">
                        <h2 id="decor-sheet-title" className="text-[26px] font-black leading-[1.05] tracking-tight text-white">
                            {item.name}
                        </h2>
                        <p className="mt-2 text-[14px] leading-relaxed text-zinc-400">{item.description}</p>
                        {sale?.state === 'on_sale' && (
                            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1.5 text-[12px] font-black text-amber-100">
                                <span className="text-sm leading-none">{sale.event.emoji}</span>
                                Solo en {sale.event.name}
                                <span className="font-bold text-amber-200/80">· {daysLeftLabel(sale.daysLeft)}</span>
                            </p>
                        )}
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2">
                        <Stat icon={<Sparkles size={14} />} label="Rareza" value={rarity.label} color={rarity.color} />
                        <Stat icon={<Ruler size={14} />} label="Tamaño" value={sizeLabel(item.radius)} />
                        <Stat icon={<Package size={14} />} label="En tu isla" value={ownedCount > 0 ? `×${ownedCount}` : '—'} />
                    </div>

                    {/* compra */}
                    <div className="mt-5">
                        <BuyButton
                            price={item.price}
                            locked={locked}
                            requiredLevel={item.requiredLevel}
                            level={level}
                            missing={missing}
                            busy={busy}
                            justBought={justBought}
                            owned={ownedCount > 0}
                            canBuy={canBuy}
                            failKey={failKey}
                            ended={ended}
                            onBuy={onBuy}
                        />
                        <AnimatePresence initial={false}>
                            {ownedCount > 0 && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="overflow-hidden"
                                >
                                    <Link
                                        href="/?decorar=1"
                                        className="mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] text-[14px] font-bold text-white/85 transition-colors hover:bg-white/[0.08] active:scale-[0.99]"
                                    >
                                        Colocar en mi isla <span aria-hidden>→</span>
                                    </Link>
                                </motion.div>
                            )}
                        </AnimatePresence>
                        {gift && (
                            <GiftPanel item={item} gold={gold} level={level} now={gift.now} allies={gift.allies} busy={busy} onGift={gift.onGift} />
                        )}
                    </div>
                </div>
            </motion.div>
        </div>
    )
}

function RarityPill({ label, color, legendary }: { label: string; color: string; legendary: boolean }) {
    return (
        <span
            className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em]"
            style={{ color, borderColor: `${color}55`, background: `${color}14` }}
        >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
            {label}
            {legendary && (
                <span className="dshop-anim pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[dshop-shine_3.2s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
            )}
        </span>
    )
}

function StageBackdrop({ color, glow, legendary }: { color: string; glow: string; legendary: boolean }) {
    return (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
            <div className="absolute inset-0" style={{ background: `radial-gradient(70% 62% at 50% 58%, ${glow}, transparent 72%)` }} />
            <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_-10%,rgba(255,255,255,0.07),transparent_60%)]" />
            {legendary && (
                <div
                    className="dshop-anim absolute -inset-[40%] animate-[dshop-spin_22s_linear_infinite] opacity-60"
                    style={{
                        background: 'repeating-conic-gradient(from 0deg, rgba(251,191,36,0.22) 0deg 7deg, transparent 7deg 22deg)',
                        WebkitMaskImage: 'radial-gradient(circle, black 18%, transparent 58%)',
                        maskImage: 'radial-gradient(circle, black 18%, transparent 58%)',
                    }}
                />
            )}
            {/* piso: elipse de luz bajo el pedestal */}
            <div className="absolute bottom-[12%] left-1/2 h-10 w-3/4 -translate-x-1/2 rounded-[50%] blur-2xl" style={{ background: `${color}22` }} />
        </div>
    )
}

function Stat({ icon, label, value, color }: { icon: ReactNode; label: string; value: string; color?: string }) {
    return (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {icon} {label}
            </div>
            <div className="mt-1 truncate text-[14px] font-black text-white" style={color ? { color } : undefined}>{value}</div>
        </div>
    )
}

// Contador de oro de la ficha: baja animado y suelta un "-N" hacia el botón
function GoldCounter({ gold, spendKey, spent }: { gold: number; spendKey: number; spent: number }) {
    const mv = useMotionValue(gold)
    const text = useTransform(mv, v => formatGold(v))
    useEffect(() => {
        const controls = animate(mv, gold, { duration: 0.8, ease: [0.2, 0.8, 0.2, 1] })
        return () => controls.stop()
    }, [gold, mv])
    return (
        <div className="relative flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/[0.07] py-1 pl-1.5 pr-3">
            <GoldCoin size={18} />
            <motion.span className="text-[13px] font-black tabular-nums text-amber-100">{text}</motion.span>
            <AnimatePresence>
                {spendKey > 0 && (
                    <motion.span
                        key={spendKey}
                        className="pointer-events-none absolute right-1 top-full mt-1 whitespace-nowrap text-[13px] font-black text-rose-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
                        initial={{ opacity: 0, y: -6, scale: 0.8 }}
                        animate={{ opacity: [0, 1, 1, 0], y: [-6, 6, 22, 44], scale: [0.8, 1.15, 1, 0.95] }}
                        transition={{ duration: 1.3, times: [0, 0.15, 0.6, 1], ease: 'easeOut' }}
                    >
                        −{formatGold(spent)}
                    </motion.span>
                )}
            </AnimatePresence>
        </div>
    )
}

interface BuyButtonProps {
    price: number
    locked: boolean
    requiredLevel: number
    level: number
    missing: number
    busy: boolean
    justBought: boolean
    owned: boolean
    canBuy: boolean
    failKey: number
    ended: SeasonEvent | null
    onBuy: () => void
}

function BuyButton({ price, locked, requiredLevel, level, missing, busy, justBought, owned, canBuy, failKey, ended, onBuy }: BuyButtonProps) {
    if (ended) {
        return (
            <div className="flex h-[60px] w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-zinc-300">
                <span className="flex items-center gap-2 text-[15px] font-black">{ended.emoji} Evento terminado</span>
                <span className="text-[11px] font-semibold text-zinc-500">Vuelve a la tienda cuando llegue de nuevo: {ended.name}.</span>
            </div>
        )
    }
    if (locked) {
        return (
            <div className="flex h-[60px] w-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-zinc-300">
                <span className="flex items-center gap-2 text-[15px] font-black"><Lock size={16} /> Se desbloquea en nivel {requiredLevel}</span>
                <span className="text-[11px] font-semibold text-zinc-500">Estás en nivel {level}. Completá misiones para subir.</span>
            </div>
        )
    }
    if (justBought) {
        return (
            <motion.div
                initial={{ scale: 0.94 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                className="flex h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 text-[17px] font-black text-emerald-950 shadow-[0_10px_30px_-8px_rgba(16,185,129,0.7)]"
            >
                <Check size={20} strokeWidth={3} /> ¡Es tuyo!
            </motion.div>
        )
    }
    if (missing > 0 && !busy) {
        return (
            <motion.div
                key={failKey}
                animate={failKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
                transition={{ duration: 0.4 }}
                className="flex h-[60px] w-full flex-col items-center justify-center rounded-2xl border border-rose-500/25 bg-rose-500/[0.06]"
            >
                <span className="flex items-center gap-1.5 text-[16px] font-black text-rose-300">
                    Te faltan <GoldCoin size={16} /> {formatGold(missing)}
                </span>
                <span className="text-[11px] font-semibold text-rose-200/50">Completá misiones para ganar oro</span>
            </motion.div>
        )
    }
    return (
        <motion.button
            key={failKey}
            type="button"
            disabled={!canBuy}
            onClick={onBuy}
            whileTap={canBuy ? { scale: 0.97 } : undefined}
            animate={failKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
            transition={{ duration: 0.4 }}
            className="relative flex h-[60px] w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 text-[17px] font-black text-[#2a1503] shadow-[0_12px_34px_-10px_rgba(245,158,11,0.85),inset_0_1px_0_rgba(255,255,255,0.6)] disabled:opacity-80"
        >
            {!busy && (
                <span className="dshop-anim pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[dshop-shine_2.8s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            )}
            {busy ? (
                <><Loader2 size={20} className="animate-spin" /> Comprando…</>
            ) : (
                <>
                    {owned ? 'Comprar otro' : 'Comprar'}
                    <span className="flex items-center gap-1.5 rounded-xl bg-black/15 px-2.5 py-1 text-[16px] tabular-nums">
                        <GoldCoin size={18} /> {formatGold(price)}
                    </span>
                </>
            )}
        </motion.button>
    )
}

// Anillo + destellos que salen del objeto al comprarlo
const BURST = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.2
    const d = 105 + ((i * 37) % 45)
    return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8, s: 10 + ((i * 53) % 9), delay: (i % 4) * 0.025 }
})

function SparkleBurst({ color }: { color: string }) {
    return (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
            <motion.div
                className="absolute left-1/2 top-[55%] h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: `radial-gradient(circle, rgba(255,255,255,0.85), ${color}55 35%, transparent 70%)` }}
                initial={{ opacity: 0.9, scale: 0.3 }}
                animate={{ opacity: 0, scale: 2.2 }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
            />
            <motion.div
                className="absolute left-1/2 top-[55%] h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]"
                style={{ borderColor: color, boxShadow: `0 0 24px ${color}, inset 0 0 18px ${color}` }}
                initial={{ opacity: 1, scale: 0.2 }}
                animate={{ opacity: 0, scale: 1.7 }}
                transition={{ duration: 0.75, ease: [0.1, 0.7, 0.3, 1] }}
            />
            {BURST.map((p, i) => (
                <motion.div
                    key={i}
                    className="absolute left-1/2 top-[55%]"
                    initial={{ x: 0, y: 0, opacity: 0, scale: 0.2, rotate: 0 }}
                    animate={{ x: p.x, y: p.y, opacity: [0, 1, 1, 0], scale: [0.2, 1.1, 0.9, 0.3], rotate: 90 }}
                    transition={{ duration: 0.95, delay: p.delay, ease: [0.15, 0.8, 0.3, 1] }}
                >
                    <Sparkle className="-translate-x-1/2 -translate-y-1/2" style={{ width: p.s, height: p.s, filter: `drop-shadow(0 0 6px ${color})` }} color={i % 3 === 0 ? '#ffffff' : color} />
                </motion.div>
            ))}
        </div>
    )
}
