'use client'

import { useEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { sfx } from '@/lib/sfx'
import { isoDow } from '@/lib/missions/board'

const WEEKDAY = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

interface DayProgressProps {
    today: string
    done: number
    total: number
    complete: boolean
    /** emoji de la mascota que acompaña al ninja (si tiene) */
    petIcon?: string | null
}

// La tablilla del día: el ninja (y su mascota) avanzan por la cuerda a medida que se
// cumplen las misiones de hoy; al terminar todo cae el sello rojo 済 ("cumplido")
export default function DayProgress({ today, done, total, complete, petIcon }: DayProgressProps) {
    const reduce = useReducedMotion()
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    const wasComplete = useRef(complete)

    useEffect(() => {
        if (complete && !wasComplete.current) {
            sfx.chime()
            if (navigator.vibrate) navigator.vibrate([30, 40, 80])
        }
        wasComplete.current = complete
    }, [complete])

    const dayNum = Number(today.slice(8, 10))
    const label = `${WEEKDAY[isoDow(today) - 1]} ${dayNum}`

    return (
        <div
            className="relative mb-5 rounded-2xl px-4 pt-3 pb-4 border border-[#2a1a0e] overflow-hidden"
            style={{
                background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0 1px, transparent 1px 9px), linear-gradient(180deg, #5c3b22 0%, #462c18 100%)',
                boxShadow: 'inset 0 1px 0 rgba(255,220,170,0.12), inset 0 -3px 0 rgba(0,0,0,0.35), 0 8px 20px -10px rgba(0,0,0,0.8)',
            }}
        >
            <div className="flex items-baseline justify-between">
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-200/70">Hoy · {label}</p>
                <p className={`text-sm font-black text-amber-100 tabular-nums ${complete ? 'invisible' : ''}`} aria-live="polite">
                    {total === 0 ? 'Sin misiones' : `${done} de ${total}`}
                </p>
            </div>

            {/* la cuerda con el ninja */}
            <div className={`relative mt-7 h-3 transition-[margin] duration-500 ${complete ? 'mr-[86px]' : ''}`}>
                <div className="absolute inset-0 rounded-full bg-black/45 shadow-[inset_0_1px_3px_rgba(0,0,0,0.7)]" />
                <motion.div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ background: complete ? 'linear-gradient(90deg, #b91c1c, #ef4444)' : 'linear-gradient(90deg, #d97706, #fbbf24)' }}
                    initial={false}
                    animate={{ width: `${pct}%` }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18 }}
                />
                <motion.div
                    className="absolute -top-7 flex items-end gap-0.5 -translate-x-1/2"
                    initial={false}
                    animate={{ left: `${Math.min(96, Math.max(4, pct))}%` }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18 }}
                >
                    {petIcon && <span className="text-[15px] leading-none -scale-x-100 translate-y-0.5" aria-hidden>{petIcon}</span>}
                    <motion.span
                        className="text-[22px] leading-none"
                        aria-hidden
                        animate={reduce || complete ? undefined : { y: [0, -3, 0] }}
                        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                    >
                        🥷
                    </motion.span>
                </motion.div>
            </div>

            {complete && (
                <motion.div
                    className="absolute right-3 top-1/2 -mt-[30px] flex flex-col items-center"
                    initial={reduce ? { opacity: 0 } : { scale: 2.4, opacity: 0, rotate: -32 }}
                    animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: -12 }}
                    transition={reduce ? { duration: 0.2 } : { type: 'spring', stiffness: 420, damping: 16, delay: 0.25 }}
                    role="img"
                    aria-label="Día completado"
                >
                    <span
                        className="flex h-[52px] w-[52px] items-center justify-center rounded-md border-[3px] border-red-600 text-[30px] font-black text-red-600 bg-red-950/30"
                        style={{ boxShadow: '0 0 0 2px rgba(220,38,38,0.25), 0 0 18px rgba(220,38,38,0.45)' }}
                    >
                        済
                    </span>
                    <span className="mt-1 text-[9px] font-black uppercase tracking-widest text-red-400">¡Día completo!</span>
                </motion.div>
            )}
        </div>
    )
}
