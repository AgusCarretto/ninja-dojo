'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { createClient } from '@/lib/supabase'
import { Loader2, ScrollText, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { celebrate, centerOf } from '@/lib/celebrate'
import { sfx } from '@/lib/sfx'
import type { UnlockedAchievement } from '@/lib/constants/achievements'
import type { Scroll } from '@/lib/types'
import fx from '@/components/fx/fx.module.css'

interface ScrollWallProps {
    dojoOwnerId: string;
    currentUserId?: string;
    isSelf: boolean;
}

const MAX_LEN = 280
const SCROLL_SELECT = 'id, message, created_at, sender:profiles!sender_id(id, username, avatar_url)'

// Sellos de un toque para los visitantes
export const SELLOS = ['🔥 ¡Seguí así!', '🙇 Respeto', '🌸 Hermoso dojo', '⚔️ ¡A entrenar!', '🍵 Paz y disciplina']
const SELLO_SET = new Set(SELLOS)

// ---------------------------------------------------------------------------
// Tiempo relativo ("hace 5 min") que se actualiza solo cada minuto
// ---------------------------------------------------------------------------

function subscribeMinute(cb: () => void) {
    const id = setInterval(cb, 30_000)
    return () => clearInterval(id)
}
const minuteNow = () => Math.floor(Date.now() / 60_000)
const minuteServer = () => 0

const rtf = typeof Intl !== 'undefined' && 'RelativeTimeFormat' in Intl
    ? new Intl.RelativeTimeFormat('es', { numeric: 'auto', style: 'short' })
    : null

function timeAgo(iso: string, nowMin: number): string {
    if (!nowMin) return ''
    const then = new Date(iso).getTime()
    if (Number.isNaN(then)) return ''
    const mins = Math.max(0, nowMin - Math.floor(then / 60_000))
    if (mins < 1) return 'recién'
    if (!rtf) return `hace ${mins} min`
    if (mins < 60) return rtf.format(-mins, 'minute')
    const hours = Math.floor(mins / 60)
    if (hours < 24) return rtf.format(-hours, 'hour')
    const days = Math.floor(hours / 24)
    if (days < 7) return rtf.format(-days, 'day')
    if (days < 30) return rtf.format(-Math.floor(days / 7), 'week')
    if (days < 365) return rtf.format(-Math.floor(days / 30), 'month')
    return rtf.format(-Math.floor(days / 365), 'year')
}

// Inclinación "colgada a mano", estable por id (nada de Math.random en el render)
function tiltFor(id: string) {
    let h = 0
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
    return ((Math.abs(h) % 100) / 100 - 0.5) * 2.4
}

// ---------------------------------------------------------------------------
// Un pergamino
// ---------------------------------------------------------------------------

function Rod() {
    return (
        <div className={`relative h-3 rounded-full ${fx.rod}`}>
            <span className={`absolute -left-1.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full ${fx.rodCap}`} />
            <span className={`absolute -right-1.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full ${fx.rodCap}`} />
        </div>
    )
}

function ScrollCard({ scroll, index, fresh, canDelete, onDelete, nowMin }: {
    scroll: Scroll
    index: number
    fresh: boolean
    canDelete: boolean
    onDelete: (id: string) => void
    nowMin: number
}) {
    const tilt = tiltFor(scroll.id)
    const isSello = SELLO_SET.has(scroll.message)
    const [selloEmoji, ...selloRest] = isSello ? scroll.message.split(' ') : []
    const name = scroll.sender?.username || 'Guerrero'

    return (
        <motion.li
            layout
            className="relative list-none"
            style={{ transformOrigin: 'top center' }}
            initial={fresh
                ? { opacity: 0, y: -110, scale: 0.55, rotate: -14 }
                : { opacity: 0, scaleY: 0.25, y: -6, rotate: tilt }}
            animate={{ opacity: 1, y: 0, scale: 1, scaleY: 1, rotate: tilt }}
            exit={{ opacity: 0, scaleY: 0.15, y: -8, transition: { duration: 0.28, ease: 'easeIn' } }}
            transition={fresh
                ? { type: 'spring', stiffness: 260, damping: 17, mass: 0.9 }
                : { type: 'spring', stiffness: 300, damping: 26, delay: Math.min(index * 0.06, 0.5) }}
        >
            {/* cordel y clavo */}
            <svg className="mx-auto block h-3 w-1/2" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden>
                <path d="M2 12 L50 1 L98 12" fill="none" stroke="#6b4a2a" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            </svg>
            <span aria-hidden className="absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-400 shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />

            <div className="drop-shadow-[0_10px_14px_rgba(0,0,0,0.55)]">
                <Rod />
                <div className={`relative mx-2 px-4 pb-4 pt-3 text-[#3b2a1a] ${fx.paper}`}>
                    <div className="mb-1.5 flex items-center gap-2 pr-8">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#b8925a] bg-[#e5cf9f] text-sm shadow-[inset_0_1px_2px_rgba(90,55,20,0.35)]">
                            {scroll.sender?.avatar_url || '🥷'}
                        </div>
                        <div className="min-w-0">
                            <p className="truncate text-[13px] font-black leading-tight text-[#7c2d12]">{name}</p>
                            <p className="text-[10px] font-semibold leading-tight text-[#8a6a45]">{timeAgo(scroll.created_at, nowMin)}</p>
                        </div>
                    </div>

                    {isSello ? (
                        <div className="flex items-center gap-2.5 py-1 pr-8">
                            <span className="text-3xl leading-none drop-shadow-[0_2px_1px_rgba(90,55,20,0.35)]">{selloEmoji}</span>
                            <span className="rounded-md border-2 border-[#b91c1c]/70 px-2 py-0.5 text-[15px] font-black uppercase tracking-wide text-[#b91c1c]/85 -rotate-2 mix-blend-multiply">
                                {selloRest.join(' ')}
                            </span>
                        </div>
                    ) : (
                        <p className="break-words pr-7 font-serif text-[15px] leading-relaxed">{scroll.message}</p>
                    )}

                    {/* hanko (sello rojo con la inicial) */}
                    <span
                        aria-hidden
                        className="pointer-events-none absolute bottom-2 right-3 flex h-7 w-7 -rotate-6 items-center justify-center rounded-[6px] border-2 border-[#b91c1c]/60 text-[12px] font-black text-[#b91c1c]/70 mix-blend-multiply"
                    >
                        {name.charAt(0).toUpperCase()}
                    </span>

                    {canDelete && (
                        <button
                            onClick={() => onDelete(scroll.id)}
                            className="absolute right-1.5 top-1.5 rounded-full p-2 text-[#8a6a45] transition-colors hover:bg-red-700/10 hover:text-red-700"
                            aria-label="Borrar pergamino"
                        >
                            <Trash2 size={15} />
                        </button>
                    )}
                </div>
                <Rod />
            </div>
        </motion.li>
    )
}

// ---------------------------------------------------------------------------
// Vista (sin datos). La usa ScrollWall y también /demo/fx con datos de prueba.
// ---------------------------------------------------------------------------

export interface ScrollWallViewProps {
    scrolls: Scroll[]
    loading?: boolean
    isSelf: boolean
    currentUserId?: string
    /** ids recién enviados: entran volando */
    freshIds?: string[]
    /** devuelve true si se publicó (para limpiar el input) */
    onSend: (message: string, from?: { x: number; y: number }) => Promise<boolean>
    onDelete: (id: string) => void
}

export function ScrollWallView({ scrolls, loading = false, isSelf, currentUserId, freshIds = [], onSend, onDelete }: ScrollWallViewProps) {
    const [draft, setDraft] = useState('')
    const [sending, setSending] = useState<string | null>(null) // texto que se está enviando
    const sendRef = useRef<HTMLButtonElement>(null)
    const nowMin = useSyncExternalStore(subscribeMinute, minuteNow, minuteServer)
    const fresh = new Set(freshIds)

    const post = async (message: string, from?: { x: number; y: number }) => {
        const text = message.trim()
        if (!text || text.length > MAX_LEN || sending) return
        setSending(text)
        const ok = await onSend(text, from)
        setSending(null)
        if (ok && text === draft.trim()) setDraft('')
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        post(draft, centerOf(sendRef.current))
    }

    const len = draft.length

    return (
        <div className={`mx-auto mt-12 w-full max-w-lg rounded-t-3xl border-t border-white/10 p-6 pb-24 ${fx.wall}`}>
            <div className="mb-5 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-text-secondary">
                    <ScrollText size={18} className="text-primary" />
                    Muro de Pergaminos
                </h3>
                {scrolls.length > 0 && (
                    <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-black text-primary tabular-nums">
                        {scrolls.length}
                    </span>
                )}
            </div>

            {/* Sellos rápidos (solo visitantes) */}
            {!isSelf && (
                <div className="-mx-6 mb-3 overflow-x-auto px-6 no-scrollbar">
                    <div className="flex w-max gap-2">
                        {SELLOS.map(s => (
                            <motion.button
                                key={s}
                                type="button"
                                disabled={!!sending}
                                onClick={e => post(s, centerOf(e.currentTarget))}
                                whileTap={{ scale: 0.88, rotate: -3 }}
                                animate={sending === s ? { scale: [1, 1.12, 1] } : { scale: 1 }}
                                transition={{ duration: 0.3 }}
                                className="shrink-0 rounded-xl border border-amber-500/25 bg-gradient-to-b from-amber-200/[0.09] to-amber-200/[0.03] px-3 py-2 text-xs font-bold text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-amber-400/50 disabled:opacity-50"
                            >
                                {sending === s ? <Loader2 size={13} className="mx-6 animate-spin" /> : s}
                            </motion.button>
                        ))}
                    </div>
                </div>
            )}

            {/* Input */}
            <form
                onSubmit={handleSubmit}
                className="mb-8 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/40 p-1.5 pl-4 transition-colors focus-within:border-primary/50"
            >
                <input
                    type="text"
                    placeholder={isSelf ? 'Escribí una nota para tus visitantes...' : 'Dejá un mensaje en este dojo...'}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={MAX_LEN}
                    className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                />
                {len > 200 && (
                    <span className={`text-[10px] font-bold tabular-nums ${len >= MAX_LEN ? 'text-red-400' : 'text-zinc-500'}`}>
                        {len}/{MAX_LEN}
                    </span>
                )}
                <motion.button
                    ref={sendRef}
                    type="submit"
                    aria-label="Enviar pergamino"
                    disabled={!draft.trim() || !!sending}
                    whileTap={{ scale: 0.88 }}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-black shadow-[0_0_16px_-2px_rgba(245,158,11,0.6)] transition-[opacity,box-shadow] disabled:bg-primary/20 disabled:text-primary disabled:shadow-none"
                >
                    {sending && sending === draft.trim() ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </motion.button>
            </form>

            {/* Lista */}
            {loading ? (
                <div className="space-y-6" aria-hidden>
                    {[0, 1].map(i => (
                        <div key={i} className="animate-pulse">
                            <div className="h-3 rounded-full bg-[#3a2716]" />
                            <div className="mx-2 h-20 bg-[#2a2018]" />
                            <div className="h-3 rounded-full bg-[#3a2716]" />
                        </div>
                    ))}
                </div>
            ) : scrolls.length === 0 ? (
                <div className="flex flex-col items-center py-8 text-center">
                    <div className={`mb-5 ${fx.float}`} aria-hidden>
                        {/* pergamino enrollado */}
                        <div className="relative w-28">
                            <div className={`h-3 rounded-full ${fx.rod}`} />
                            <div className={`mx-2 h-7 ${fx.paper}`} />
                            <div className={`h-3 rounded-full ${fx.rod}`} />
                            <span className="absolute left-1/2 top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#b91c1c] text-[11px] shadow-[0_2px_4px_rgba(0,0,0,0.5)]">✉️</span>
                        </div>
                    </div>
                    <p className="text-base font-black text-amber-100">
                        {isSelf ? 'Tu muro está esperando su primer pergamino' : '¡Sé el primero en dejar un pergamino!'}
                    </p>
                    <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-500">
                        {isSelf
                            ? 'Cuando tu clan visite tu dojo, sus mensajes van a aparecer colgados acá.'
                            : 'Tocá un sello o escribí unas palabras de aliento. Un buen vecino se hace notar. ✨'}
                    </p>
                </div>
            ) : (
                <ul className="space-y-5">
                    <AnimatePresence initial={true}>
                        {scrolls.map((scroll, i) => (
                            <ScrollCard
                                key={scroll.id}
                                scroll={scroll}
                                index={i}
                                fresh={fresh.has(scroll.id)}
                                canDelete={isSelf || currentUserId === scroll.sender?.id}
                                onDelete={onDelete}
                                nowMin={nowMin}
                            />
                        ))}
                    </AnimatePresence>
                </ul>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------
// Muro conectado a Supabase
// ---------------------------------------------------------------------------

export default function ScrollWall({ dojoOwnerId, currentUserId, isSelf }: ScrollWallProps) {
    const [scrolls, setScrolls] = useState<Scroll[]>([])
    const [loading, setLoading] = useState(true)
    const [freshIds, setFreshIds] = useState<string[]>([])

    const supabase = createClient()

    useEffect(() => {
        if (!dojoOwnerId) return
        let alive = true

        supabase
            .from('scrolls')
            .select(SCROLL_SELECT)
            .eq('receiver_id', dojoOwnerId)
            .order('created_at', { ascending: false })
            .limit(20)
            .then(({ data }) => {
                if (!alive) return
                // Sin tipos generados de Supabase, el join `sender:profiles!sender_id(...)`
                // se infiere como array aunque en runtime siempre es un solo objeto (FK 1:1).
                setScrolls((data as unknown as Scroll[]) || [])
                setLoading(false)
            })

        return () => { alive = false }
    }, [dojoOwnerId, supabase])

    const handleSend = async (message: string, from?: { x: number; y: number }) => {
        if (!currentUserId) return false
        try {
            const { data: insertedScroll, error } = await supabase
                .from('scrolls')
                .insert({
                    sender_id: currentUserId,
                    receiver_id: dojoOwnerId,
                    message,
                })
                .select(SCROLL_SELECT)
                .single()

            if (error) throw error

            const scroll = insertedScroll as unknown as Scroll
            sfx.paper()
            setFreshIds(prev => [...prev, scroll.id])
            setScrolls(prev => [scroll, ...prev])
            celebrate.reward({ text: '✉️ ¡Colgado!', color: '#fde68a', from })

            // Dejar pergaminos en muros ajenos desbloquea logros
            if (!isSelf) {
                supabase.rpc('check_achievements').then(({ data }) => {
                    celebrate.achievements(data as UnlockedAchievement[] | null)
                })
            }
            return true
        } catch {
            toast.error('No se pudo clavar el pergamino.')
            return false
        }
    }

    const handleDeleteScroll = async (scrollId: string) => {
        try {
            const { error } = await supabase.from('scrolls').delete().eq('id', scrollId)
            if (error) throw error
            setScrolls(prev => prev.filter(s => s.id !== scrollId))
            toast.info('Pergamino destruido.')
        } catch {
            toast.error('Error al quemar el pergamino.')
        }
    }

    if (!dojoOwnerId || !currentUserId) return null;

    return (
        <ScrollWallView
            scrolls={scrolls}
            loading={loading}
            isSelf={isSelf}
            currentUserId={currentUserId}
            freshIds={freshIds}
            onSend={handleSend}
            onDelete={handleDeleteScroll}
        />
    )
}
