'use client'

import { useEffect, useRef, useState } from 'react'
import { Coins } from 'lucide-react'

// Espera para que el conteo arranque cuando llegan las monedas de <Celebrations />
const COUNT_DELAY = 650

export default function GoldDisplay({ amount }: { amount: number }) {
    const [shown, setShown] = useState(amount)
    const shownRef = useRef(amount)
    const numberRef = useRef<HTMLSpanElement>(null)

    useEffect(() => {
        const from = shownRef.current
        if (from === amount) return

        const gaining = amount > from
        const diff = Math.abs(amount - from)
        const duration = gaining ? Math.min(900, 350 + diff * 12) : 380
        let raf = 0

        const run = () => {
            const start = performance.now()
            if (gaining) {
                numberRef.current?.animate(
                    [
                        { transform: 'scale(1)', color: '#fef9c3' },
                        { transform: 'scale(1.35)', color: '#fde047', offset: 0.35 },
                        { transform: 'scale(1)', color: '#fef9c3' },
                    ],
                    { duration: 420, easing: 'cubic-bezier(.3,1.5,.5,1)' },
                )
            }
            const step = (now: number) => {
                const p = Math.min(1, (now - start) / duration)
                const eased = 1 - Math.pow(1 - p, 3)
                const value = Math.round(from + (amount - from) * eased)
                shownRef.current = value
                setShown(value)
                if (p < 1) raf = requestAnimationFrame(step)
            }
            raf = requestAnimationFrame(step)
        }

        const t = setTimeout(run, gaining ? COUNT_DELAY : 0)
        return () => {
            clearTimeout(t)
            cancelAnimationFrame(raf)
        }
    }, [amount])

    return (
        <div
            data-gold-counter
            className="flex items-center gap-2 bg-surface border border-yellow-500/20 px-3 py-1.5 rounded-full shadow-[0_0_15px_-5px_rgba(234,179,8,0.2)]"
        >
            <Coins size={16} className="text-yellow-400" />
            <span
                ref={numberRef}
                className="inline-block origin-center font-bold text-yellow-100 text-sm tracking-wide tabular-nums"
            >
                {shown}
            </span>
        </div>
    )
}
