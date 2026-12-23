'use client'

// Capa global de "juice": lluvia de monedas, banners de logros y textos flotantes.
// Se monta una sola vez en el layout y escucha el bus de lib/celebrate.ts.

import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import confetti from 'canvas-confetti'
import { onCelebration, centerOf, type CoinBurst, type RewardPopup } from '@/lib/celebrate'
import { ACHIEVEMENT_BY_ID, TIER_STYLE, type AchievementTier, type UnlockedAchievement } from '@/lib/constants/achievements'
import { sfx } from '@/lib/sfx'
import Coin from './Coin'
import Medallion from './Medallion'
import fx from './fx.module.css'

type Pt = { x: number; y: number }

// ---------------------------------------------------------------------------
// Monedas
// ---------------------------------------------------------------------------

interface CoinSpec {
    burst: Pt       // adonde salta al explotar
    ctrl: Pt        // punto de control de la curva hacia el contador
    burstDur: number // ms que dura la explosión
    flyAt: number   // ms en que arranca el vuelo (siempre > burstDur)
    flyDur: number
    drift: number   // cuánto sube flotando mientras espera
    size: number
    spinDelay: number
}

interface CoinBurstItem {
    id: number
    amount: number
    label?: string
    showAmount: boolean
    from: Pt
    labelAt: Pt
    target: Pt
    coins: CoinSpec[]
    duration: number
}

const BURST_MS = 320
const QUICK_BURST_MS = 220
const COIN_SIZE = 26

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeOutBack = (t: number) => {
    const c1 = 1.5
    const c3 = c1 + 1
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
// arranca con algo de velocidad y acelera hacia el contador ("lo chupa")
const easeSuck = (t: number) => 0.35 * t + 0.65 * t * t * t

function findGoldCounter(): HTMLElement | null {
    if (typeof document === 'undefined') return null
    const els = document.querySelectorAll<HTMLElement>('[data-gold-counter]')
    for (const el of els) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return el
    }
    return null
}

function goldTarget(): Pt {
    const el = findGoldCounter()
    if (el) {
        const r = el.getBoundingClientRect()
        // apuntamos al ícono de moneda (lado izquierdo de la pastilla)
        return { x: r.left + Math.min(r.width / 2, 20), y: r.top + r.height / 2 }
    }
    return { x: viewport().vw - 36, y: 30 }
}

// Tamaño útil de la capa fija (sin la barra de scroll en escritorio)
function viewport() {
    const de = document.documentElement
    return { vw: de.clientWidth || window.innerWidth, vh: de.clientHeight || window.innerHeight }
}

function prefersReducedMotion() {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

// quick: versión corta (premio de un logro) sin el "+N" grande, para no pisar el próximo banner
function buildBurst(id: number, b: CoinBurst, quick = false): CoinBurstItem {
    const { vw, vh } = viewport()
    const from = b.from ?? { x: vw / 2, y: vh / 2 }
    const target = goldTarget()
    const reduced = prefersReducedMotion()
    const n = reduced ? 4 : clamp(Math.round(5 + b.amount / 5), 8, 14)

    const coins: CoinSpec[] = []
    for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.9
        const r = quick ? 30 + Math.random() * 40 : 46 + Math.random() * 62
        const burst = {
            x: clamp(from.x + Math.cos(ang) * r, 18, vw - 18),
            y: clamp(from.y + Math.sin(ang) * r * 0.75 - 34, 18, vh - 18),
        }
        const dx = target.x - burst.x
        const dy = target.y - burst.y
        const dist = Math.hypot(dx, dy) || 1
        const nx = -dy / dist
        const ny = dx / dist
        const side = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.3) * Math.min(dist, 420)
        coins.push({
            burst,
            // la curva primero se abre hacia un costado y después "cae" en el contador
            ctrl: { x: burst.x + dx * 0.2 + nx * side, y: burst.y + dy * 0.2 + ny * side },
            burstDur: quick ? QUICK_BURST_MS : BURST_MS,
            flyAt: quick
                ? QUICK_BURST_MS + 30 + i * 24 + Math.random() * 20
                : BURST_MS + 60 + i * 48 + Math.random() * 30,
            flyDur: 480 + Math.random() * 120 + Math.min(dist, 700) * 0.12,
            drift: 6 + Math.random() * 10,
            size: COIN_SIZE + Math.round((Math.random() - 0.5) * 6),
            spinDelay: -Math.random() * 600,
        })
    }
    const duration = Math.max(...coins.map(c => c.flyAt + c.flyDur))

    return {
        id,
        amount: b.amount,
        label: b.label,
        showAmount: !quick,
        from,
        labelAt: { x: clamp(from.x, 96, vw - 96), y: clamp(from.y - 46, 70, vh - 60) },
        target,
        coins,
        duration,
    }
}

// Keyframes muestreados (transform + opacity: corre en el compositor aunque React esté ocupado)
function coinKeyframes(from: Pt, target: Pt, c: CoinSpec): Keyframe[] {
    const total = c.flyAt + c.flyDur
    const half = c.size / 2
    const frames: Keyframe[] = []
    let last = 0
    const push = (t: number, x: number, y: number, s: number, o = 1) => {
        // WAAPI exige offsets no decrecientes
        last = Math.max(last, clamp(t / total, 0, 1))
        frames.push({
            offset: last,
            transform: `translate3d(${(x - half).toFixed(1)}px, ${(y - half).toFixed(1)}px, 0) scale(${s.toFixed(3)})`,
            opacity: o,
        })
    }
    const STEP = 20

    // 1) explosión
    const B = c.burstDur
    for (let t = 0; t < B; t += STEP) {
        const p = easeOutBack(t / B)
        push(t, lerp(from.x, c.burst.x, p), lerp(from.y, c.burst.y, p), lerp(0.25, 1, Math.min(1, (t / B) * 1.5)))
    }
    // 2) flota un instante
    const hover = Math.max(1, c.flyAt - B)
    for (let t = 0; t < hover; t += STEP) {
        const p = easeOutCubic(t / hover)
        push(B + t, c.burst.x, c.burst.y - c.drift * p, 1 + 0.06 * Math.sin(p * Math.PI))
    }
    // 3) vuelo en curva hasta el contador
    const start = { x: c.burst.x, y: c.burst.y - c.drift }
    for (let t = 0; t <= c.flyDur; t += STEP) {
        const u = easeSuck(t / c.flyDur)
        const iu = 1 - u
        const x = iu * iu * start.x + 2 * iu * u * c.ctrl.x + u * u * target.x
        const y = iu * iu * start.y + 2 * iu * u * c.ctrl.y + u * u * target.y
        push(c.flyAt + t, x, y, lerp(1, 0.5, u), u > 0.94 ? lerp(1, 0, (u - 0.94) / 0.06) : 1)
    }
    push(total, target.x, target.y, 0.5, 0)
    return frames
}

function popCounter() {
    const el = findGoldCounter()
    el?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.3 }, { transform: 'scale(1)' }],
        { duration: 240, easing: 'cubic-bezier(.3,1.5,.5,1)' },
    )
}

const CoinBurstView = memo(function CoinBurstView({ item, onDone }: { item: CoinBurstItem; onDone: (id: number) => void }) {
    const coinRefs = useRef<(HTMLDivElement | null)[]>([])
    const flashRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        const anims: Animation[] = []
        item.coins.forEach((c, i) => {
            const el = coinRefs.current[i]
            if (!el || typeof el.animate !== 'function') return
            let a: Animation
            try {
                a = el.animate(coinKeyframes(item.from, item.target, c), { duration: c.flyAt + c.flyDur, fill: 'forwards', easing: 'linear' })
            } catch {
                return // un efecto nunca debe romper la app
            }
            a.onfinish = () => {
                sfx.coin(i)
                popCounter()
                flashRef.current?.animate(
                    [
                        { transform: 'scale(0.3)', opacity: 0.95 },
                        { transform: 'scale(1.6)', opacity: 0 },
                    ],
                    { duration: 340, easing: 'cubic-bezier(.2,.8,.3,1)' },
                )
                if ((i === 0 || i === item.coins.length - 1) && navigator.vibrate) navigator.vibrate(8)
            }
            anims.push(a)
        })
        const t = setTimeout(() => onDone(item.id), Math.max(item.duration, 1700) + 150)
        return () => {
            anims.forEach(a => { a.onfinish = null; a.cancel() })
            clearTimeout(t)
        }
    }, [item, onDone])

    return (
        <>
            {/* destello en el contador cuando llega cada moneda */}
            <div className="absolute" style={{ left: item.target.x - 22, top: item.target.y - 22 }}>
                <div
                    ref={flashRef}
                    className="h-11 w-11 rounded-full opacity-0"
                    style={{ background: 'radial-gradient(circle, rgba(255,247,194,0.95) 0%, rgba(251,191,36,0.6) 35%, transparent 70%)' }}
                />
            </div>

            {item.coins.map((c, i) => (
                <div
                    key={i}
                    ref={el => { coinRefs.current[i] = el }}
                    className="absolute left-0 top-0 will-change-transform"
                    style={{ width: c.size, height: c.size, transform: `translate3d(${item.from.x - c.size / 2}px, ${item.from.y - c.size / 2}px, 0) scale(0)` }}
                >
                    <div
                        className="absolute -inset-2 rounded-full"
                        style={{ background: 'radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(251,191,36,0) 65%)' }}
                    />
                    <div className={fx.coinSpin} style={{ animationDelay: `${c.spinDelay}ms` }}>
                        <Coin size={c.size} />
                    </div>
                </div>
            ))}

            {/* "+N" grande */}
            {item.showAmount && <div className="absolute" style={{ left: item.labelAt.x, top: item.labelAt.y }}>
                <motion.div
                    className="-translate-x-1/2 -translate-y-1/2 flex flex-col items-center whitespace-nowrap"
                    initial={{ opacity: 0, y: 14, scale: 0.4 }}
                    animate={{ opacity: [0, 1, 1, 0], y: [14, -4, -10, -44], scale: [0.4, 1.18, 1, 0.94] }}
                    transition={{ duration: 1.7, times: [0, 0.16, 0.7, 1], ease: 'easeOut' }}
                >
                    <div className="flex items-center gap-1.5">
                        <Coin size={30} />
                        <span
                            className={`${fx.outlined} text-[38px] font-black leading-none tracking-tight`}
                            style={{
                                color: '#fde047',
                                ['--fx-stroke' as string]: '6px',
                                ['--fx-stroke-color' as string]: '#3b1604',
                                textShadow: '0 0 22px rgba(251,191,36,0.65), 0 4px 0 rgba(0,0,0,0.35)',
                            }}
                        >
                            +{item.amount}
                        </span>
                    </div>
                    {item.label && (
                        <span
                            className={`${fx.outlined} mt-1 text-[14px] font-extrabold leading-none`}
                            style={{
                                color: '#fed7aa',
                                ['--fx-stroke' as string]: '4px',
                                ['--fx-stroke-color' as string]: '#3b1604',
                                textShadow: '0 0 12px rgba(251,146,60,0.6)',
                            }}
                        >
                            {item.label}
                        </span>
                    )}
                </motion.div>
            </div>}
        </>
    )
})

// ---------------------------------------------------------------------------
// Texto flotante ("+10 XP")
// ---------------------------------------------------------------------------

interface PopupItem {
    id: number
    text: string
    color: string
    at: Pt
}

function PopupView({ item, onDone }: { item: PopupItem; onDone: (id: number) => void }) {
    return (
        <div className="absolute" style={{ left: item.at.x, top: item.at.y }}>
            <motion.div
                className={`${fx.outlined} -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-[26px] font-black leading-none`}
                style={{
                    color: item.color,
                    ['--fx-stroke' as string]: '5px',
                    ['--fx-stroke-color' as string]: '#0b1020',
                    textShadow: `0 0 18px ${item.color}99`,
                }}
                initial={{ opacity: 0, y: 8, scale: 0.5 }}
                animate={{ opacity: [0, 1, 1, 0], y: [8, -8, -30, -70], scale: [0.5, 1.15, 1, 0.95] }}
                transition={{ duration: 1.4, times: [0, 0.15, 0.6, 1], ease: 'easeOut' }}
                onAnimationComplete={() => onDone(item.id)}
            >
                {item.text}
            </motion.div>
        </div>
    )
}

// ---------------------------------------------------------------------------
// Banner de logro
// ---------------------------------------------------------------------------

interface BannerItem {
    key: number
    id: string
    reward: number
    remaining: number
}

const BANNER_MS = 2600
const BANNER_TOP = 76 // debajo de la barra superior, así el contador de oro queda a la vista

const TIER_CONFETTI: Record<AchievementTier, string[]> = {
    bronce: ['#cd7f32', '#e8a165', '#f6c896', '#fde68a', '#ffffff'],
    plata: ['#ffffff', '#f4f4f5', '#d4d4d8', '#a1a1aa', '#e0f2fe'],
    oro: ['#fbbf24', '#f59e0b', '#fde68a', '#fff7c2', '#ffffff'],
}

function burstConfetti(tier: AchievementTier) {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const cardLeft = Math.max(12, (vw - 380) / 2)
    const origin = { x: (cardLeft + 52) / vw, y: (BANNER_TOP + 52) / vh }
    const colors = TIER_CONFETTI[tier]
    const base = { colors, zIndex: 199, disableForReducedMotion: true, ticks: 220, scalar: 0.9 }
    confetti({ ...base, particleCount: tier === 'oro' ? 80 : 55, spread: 80, startVelocity: 34, angle: 300, origin })
    confetti({ ...base, particleCount: tier === 'oro' ? 60 : 35, spread: 100, startVelocity: 30, angle: 250, origin: { x: 0.72, y: origin.y } })
    if (tier === 'oro') {
        confetti({ ...base, particleCount: 40, spread: 60, startVelocity: 45, angle: 60, origin: { x: 0, y: 0.55 } })
        confetti({ ...base, particleCount: 40, spread: 60, startVelocity: 45, angle: 120, origin: { x: 1, y: 0.55 } })
    }
}

const SPARKS = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2
    const r = i % 2 ? 44 : 54
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, d: 0.12 + (i % 3) * 0.05 }
})

function AchievementBanner({ item, onTap, rewardRef }: {
    item: BannerItem
    onTap: () => void
    rewardRef: React.RefObject<HTMLSpanElement | null>
}) {
    const a = ACHIEVEMENT_BY_ID[item.id]
    if (!a) return null
    const tier = TIER_STYLE[a.tier]

    return (
        <motion.div
            role="status"
            aria-live="polite"
            className="pointer-events-auto absolute left-1/2 w-[calc(100%-24px)] max-w-[380px] cursor-pointer select-none"
            style={{ top: `calc(env(safe-area-inset-top, 0px) + ${BANNER_TOP}px)`, x: '-50%' }}
            initial={{ y: -220, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -40, opacity: 0, scale: 0.94, transition: { duration: 0.22, ease: 'easeIn' } }}
            transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.9 }}
            onClick={onTap}
            whileTap={{ scale: 0.97 }}
        >
            <div
                className="relative overflow-hidden rounded-[22px] border"
                style={{
                    borderColor: `${tier.ring}88`,
                    background: `radial-gradient(circle at 52px 50%, ${tier.glow} 0%, transparent 55%), linear-gradient(135deg, #1c1917 0%, #0c0a09 70%)`,
                    boxShadow: `0 20px 44px -14px rgba(0,0,0,0.85), 0 0 32px -8px ${tier.glow}, inset 0 1px 0 rgba(255,255,255,0.08)`,
                }}
            >
                {/* línea brillante arriba */}
                <div className="absolute inset-x-6 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${tier.ring}, transparent)` }} />

                {/* barrido de brillo */}
                <div
                    aria-hidden
                    className={`pointer-events-none absolute inset-y-0 left-0 w-1/3 ${fx.shine}`}
                    style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.13), transparent)' }}
                />

                <div className="relative flex items-center gap-3.5 p-3.5 pr-4">
                    <div className="relative h-[76px] w-[76px] shrink-0 flex items-center justify-center">
                        {SPARKS.map((s, i) => (
                            <motion.span
                                key={i}
                                className="absolute h-1.5 w-1.5 rounded-full"
                                style={{ background: i % 3 ? tier.ring : '#fff', boxShadow: `0 0 6px ${tier.ring}` }}
                                initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
                                animate={{ x: s.x, y: s.y, opacity: [0, 1, 0], scale: [0, 1.2, 0.3] }}
                                transition={{ duration: 0.9, delay: s.d, ease: 'easeOut' }}
                            />
                        ))}
                        <motion.div
                            initial={{ scale: 0, rotate: -35 }}
                            animate={{ scale: 1, rotate: 0 }}
                            transition={{ type: 'spring', stiffness: 380, damping: 14, delay: 0.1 }}
                        >
                            <Medallion icon={a.icon} tier={a.tier} size={68} rays />
                        </motion.div>
                    </div>

                    <div className="min-w-0 flex-1">
                        <motion.p
                            className="text-[10px] font-black uppercase tracking-[0.2em]"
                            style={{ color: tier.ring }}
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.15 }}
                        >
                            ¡Logro desbloqueado!
                        </motion.p>
                        <motion.p
                            className="mt-0.5 text-[18px] font-black leading-tight text-white"
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.22 }}
                        >
                            {a.name}
                        </motion.p>
                        <motion.p
                            className="mt-0.5 text-[12px] leading-snug text-zinc-400"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 0.3 }}
                        >
                            {a.description}
                        </motion.p>
                        <motion.div
                            className="mt-2 flex items-center gap-2"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.38, type: 'spring', stiffness: 500, damping: 22 }}
                        >
                            <span
                                ref={rewardRef}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 py-0.5 pl-1 pr-2.5 text-[12px] font-black text-amber-300"
                            >
                                <Coin size={16} />
                                +{item.reward} oro
                            </span>
                            <span
                                className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-widest"
                                style={{ color: tier.ring, background: `${tier.ring}1f`, border: `1px solid ${tier.ring}40` }}
                            >
                                {tier.label}
                            </span>
                            {item.remaining > 0 && (
                                <span className="ml-auto text-[10px] font-bold text-zinc-500">+{item.remaining} más</span>
                            )}
                        </motion.div>
                    </div>
                </div>

                {/* tiempo restante */}
                <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/5">
                    <div
                        key={item.key}
                        className={`h-full ${fx.timer}`}
                        style={{ background: `linear-gradient(90deg, ${tier.ring}, #fff8)`, ['--fx-timer' as string]: `${BANNER_MS}ms` }}
                    />
                </div>
            </div>
        </motion.div>
    )
}

// ---------------------------------------------------------------------------
// Capa
// ---------------------------------------------------------------------------

export default function Celebrations() {
    const [bursts, setBursts] = useState<CoinBurstItem[]>([])
    const [popups, setPopups] = useState<PopupItem[]>([])
    const [banner, setBanner] = useState<BannerItem | null>(null)
    const rewardRef = useRef<HTMLSpanElement | null>(null)
    const dismissRef = useRef<() => void>(() => { })

    const removeBurst = useCallback((id: number) => setBursts(list => list.filter(b => b.id !== id)), [])
    const removePopup = useCallback((id: number) => setPopups(list => list.filter(p => p.id !== id)), [])

    useEffect(() => {
        let seq = 0
        let coinsBusyUntil = 0
        const queue: BannerItem[] = []
        let current: BannerItem | null = null
        let hideTimer: ReturnType<typeof setTimeout> | undefined
        let nextTimer: ReturnType<typeof setTimeout> | undefined
        const timers = new Set<ReturnType<typeof setTimeout>>()
        const later = (fn: () => void, ms: number) => {
            const t = setTimeout(() => { timers.delete(t); fn() }, ms)
            timers.add(t)
        }

        const addCoins = (b: CoinBurst, quick = false) => {
            const item = buildBurst(++seq, b, quick)
            coinsBusyUntil = Math.max(coinsBusyUntil, performance.now() + Math.min(item.duration, 1100))
            setBursts(list => [...list, item])
        }

        const addPopup = (p: RewardPopup) => {
            const { vw, vh } = viewport()
            const from = p.from ?? { x: vw / 2, y: vh / 2 }
            const half = Math.min(vw / 2 - 8, [...p.text].length * 8 + 6)
            setPopups(list => [...list, {
                id: ++seq,
                text: p.text,
                color: p.color ?? '#60a5fa',
                // ancho aproximado del texto (26px, font-black) para que no se salga de la pantalla
                at: { x: clamp(from.x, half + 8, vw - half - 8), y: clamp(from.y, 60, vh - 40) },
            }])
        }

        const show = () => {
            nextTimer = undefined
            const next = queue.shift()
            if (!next) return
            current = { ...next, remaining: queue.length }
            setBanner(current)
            const def = ACHIEVEMENT_BY_ID[next.id]
            sfx.chime()
            if (navigator.vibrate) navigator.vibrate([18, 40, 18])
            if (def) later(() => burstConfetti(def.tier), 160)
            hideTimer = setTimeout(hide, BANNER_MS)
        }

        const hide = () => {
            if (!current) return
            clearTimeout(hideTimer)
            const done = current
            current = null
            const from = centerOf(rewardRef.current)
            setBanner(null)
            if (done.reward > 0) later(() => addCoins({ amount: done.reward, from }, true), 60)
            if (queue.length) nextTimer = setTimeout(show, done.reward > 0 ? 950 : 420)
        }
        dismissRef.current = hide

        const enqueue = (list: UnlockedAchievement[]) => {
            for (const u of list) {
                if (ACHIEVEMENT_BY_ID[u.id]) queue.push({ key: ++seq, id: u.id, reward: u.reward ?? ACHIEVEMENT_BY_ID[u.id].reward, remaining: 0 })
            }
            if (current) {
                const remaining = queue.length
                setBanner(b => (b ? { ...b, remaining } : b))
                return
            }
            if (nextTimer || !queue.length) return
            // si hay monedas volando, esperamos a que lleguen para no taparlas
            nextTimer = setTimeout(show, Math.max(120, coinsBusyUntil - performance.now()))
        }

        const off = onCelebration(e => {
            if (e.type === 'coins') addCoins(e.burst)
            else if (e.type === 'reward') addPopup(e.popup)
            else if (e.type === 'achievements') enqueue(e.list)
        })

        return () => {
            off()
            clearTimeout(hideTimer)
            clearTimeout(nextTimer)
            timers.forEach(clearTimeout)
            dismissRef.current = () => { }
        }
    }, [])

    return (
        <div className="pointer-events-none fixed inset-0 z-[200] overflow-hidden">
            <AnimatePresence>
                {banner && (
                    <AchievementBanner
                        key={banner.key}
                        item={banner}
                        rewardRef={rewardRef}
                        onTap={() => dismissRef.current()}
                    />
                )}
            </AnimatePresence>

            {bursts.map(b => <CoinBurstView key={b.id} item={b} onDone={removeBurst} />)}
            {popups.map(p => <PopupView key={p.id} item={p} onDone={removePopup} />)}
        </div>
    )
}
