'use client'
// "Regalar a un aliado" dentro de la ficha de un objeto: elegís el aliado, confirmás y lo
// pagás vos. Al otro le cae una caja de regalo en su isla la próxima vez que entra.

import { useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { Gift, Loader2, Users } from 'lucide-react'
import type { DecorItem } from '@/lib/constants/decor'
import { giftBlocker } from '@/lib/gifts'
import { GoldCoin, formatGold, type Ally } from './decor-ui'

interface GiftPanelProps {
    item: DecorItem
    gold: number
    level: number
    now: Date
    allies: Ally[]
    busy: boolean
    onGift: (ally: Ally) => Promise<boolean>   // true si salió bien
}

export default function GiftPanel({ item, gold, level, now, allies, busy, onGift }: GiftPanelProps) {
    const [open, setOpen] = useState(false)
    const [picked, setPicked] = useState<Ally | null>(null)
    const blocker = giftBlocker(item, { gold, level, now })

    const send = async () => {
        if (!picked || busy || blocker) return
        if (await onGift(picked)) {
            setOpen(false)
            setPicked(null)
        }
    }

    return (
        <div className="mt-2.5">
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                aria-expanded={open}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-pink-300/25 bg-pink-400/[0.07] text-[14px] font-bold text-pink-100 transition-colors hover:bg-pink-400/[0.12] active:scale-[0.99]"
            >
                <Gift size={17} /> Regalar a un aliado
            </button>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="mt-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                            {allies.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-2 text-center">
                                    <Users size={20} className="text-zinc-400" />
                                    <p className="text-[13px] font-semibold text-zinc-300">Todavía no tenés aliados.</p>
                                    <Link href="/social" className="text-[13px] font-black text-pink-200 underline underline-offset-4">
                                        Buscá aliados en Social
                                    </Link>
                                </div>
                            ) : (
                                <>
                                    <p className="mb-2 text-[11px] font-black uppercase tracking-[0.16em] text-zinc-500">¿A quién?</p>
                                    <div role="radiogroup" aria-label="Elegí un aliado" className="flex max-h-44 flex-col gap-1.5 overflow-y-auto">
                                        {allies.map(a => {
                                            const on = picked?.id === a.id
                                            return (
                                                <button
                                                    key={a.id}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={on}
                                                    onClick={() => setPicked(a)}
                                                    className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${on ? 'border-pink-300/60 bg-pink-400/15' : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'}`}
                                                >
                                                    <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-b from-zinc-600 to-zinc-800 text-[13px] font-black uppercase text-white">
                                                        {a.avatarUrl
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            ? <img src={a.avatarUrl} alt="" className="h-full w-full object-cover" />
                                                            : a.username.slice(0, 1)}
                                                    </span>
                                                    <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-white">{a.username}</span>
                                                    {a.level !== undefined && <span className="text-[11px] font-bold text-zinc-500">Nv {a.level}</span>}
                                                </button>
                                            )
                                        })}
                                    </div>
                                    {blocker ? (
                                        <p className="mt-3 text-center text-[12.5px] font-bold text-rose-300">{blocker}</p>
                                    ) : (
                                        <button
                                            type="button"
                                            disabled={!picked || busy}
                                            onClick={send}
                                            className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-pink-300 to-rose-500 text-[14.5px] font-black text-[#2b0614] shadow-[0_10px_28px_-10px_rgba(244,114,182,0.8)] disabled:opacity-45"
                                        >
                                            {busy ? <Loader2 size={18} className="animate-spin" /> : <Gift size={17} />}
                                            {picked ? `Regalar a ${picked.username}` : 'Elegí a quién'}
                                            <span className="flex items-center gap-1 rounded-full bg-black/15 px-2 py-0.5 text-[13px]">
                                                <GoldCoin size={13} /> {formatGold(item.price)}
                                            </span>
                                        </button>
                                    )}
                                    <p className="mt-2 text-center text-[11px] font-semibold text-zinc-500">
                                        Lo pagás vos. Le cae en su isla cuando entre. Hasta 5 regalos por día.
                                    </p>
                                </>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
