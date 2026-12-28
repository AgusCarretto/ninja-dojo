'use client'
// Cartel chico del evento de temporada al entrar al dojo ("🎆 Año Nuevo · Quedan 10 días").
// Sale una sola vez por visita y se va solo.

import { useState } from 'react'
import { EVENT_BY_ID, daysLeft, daysLeftLabel, type EventId } from '@/lib/events/seasons'

export default function EventBanner({ events, show, now }: { events: EventId[]; show: boolean; now: Date }) {
    const [done, setDone] = useState(false)
    // una sola vez por visita: arranca la primera vez que se puede mostrar y, si después algo
    // lo tapa (decorar, un cartel de zona), la animación sigue corriendo escondida
    const [started, setStarted] = useState(false)
    if (show && !started) setStarted(true)
    if (done || !started || !events.length) return null
    return (
        <div className={`pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center px-6 ${show ? '' : 'invisible'}`}>
            <div
                onAnimationEnd={() => setDone(true)}
                className="flex flex-col items-center gap-1 opacity-0 animate-[eventBanner_5.5s_ease-out_0.6s_forwards] motion-reduce:animate-[eventBannerFade_5.5s_linear_0.6s_forwards]"
            >
                {events.slice(0, 2).map(id => {
                    const e = EVENT_BY_ID[id]
                    const left = daysLeft(id, now)
                    return (
                        <span
                            key={id}
                            className="flex items-center gap-2 rounded-full border border-amber-200/35 bg-black/60 px-3.5 py-1.5 text-[12px] font-black text-white shadow-[0_6px_24px_rgba(0,0,0,0.45)] backdrop-blur-md"
                        >
                            <span className="text-base leading-none">{e.emoji}</span>
                            {e.name}
                            {left > 0 && <span className="font-bold text-amber-200/90">· {daysLeftLabel(left)}</span>}
                        </span>
                    )
                })}
            </div>
        </div>
    )
}
