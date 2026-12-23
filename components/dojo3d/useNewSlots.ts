'use client'
// Qué piezas de la isla se ganaron desde la última vez que el dueño la vio.
// Se guarda en localStorage por usuario. La primera vez (sin registro) lo ya ganado
// cuenta como visto, salvo en el tutorial, donde se quiere ver caer el camino.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ISLAND_LADDER, type SlotId, type SlotState } from '@/lib/island/progress'
import { initialSeen } from '@/lib/island/seen'

const keyOf = (owner: string) => `island-seen:v1:${owner}`
type Seen = Set<SlotId> | 'off'

function earned(states: Record<SlotId, SlotState>): SlotId[] {
    return ISLAND_LADDER.map(s => s.id).filter(id => states[id] !== 'hidden')
}

function load(owner: string | undefined, states: Record<SlotId, SlotState>, celebrateFirstLoad: boolean, known: boolean): Seen {
    if (!owner) return 'off'
    try {
        const raw = window.localStorage.getItem(keyOf(owner))
        return initialSeen({ raw, earned: earned(states), celebrateFirstLoad, known })
    } catch {
        return 'off'   // sin localStorage (incógnito estricto): sin celebración
    }
}

export function useNewSlots(
    ownerId: string | undefined,
    states: Record<SlotId, SlotState>,
    opts: { celebrateFirstLoad: boolean; known: boolean },
): { pending: SlotId[]; done: (id: SlotId) => void } {
    const [seen, setSeen] = useState<Seen>(() => load(ownerId, states, opts.celebrateFirstLoad, opts.known))

    useEffect(() => {
        if (seen === 'off' || !ownerId) return
        try { window.localStorage.setItem(keyOf(ownerId), JSON.stringify([...seen])) } catch { /* sin espacio o bloqueado */ }
    }, [seen, ownerId])

    const pending = useMemo(
        () => (seen === 'off' ? [] : earned(states).filter(id => !seen.has(id))),
        [seen, states],
    )
    const done = useCallback((id: SlotId) => setSeen(prev => (prev === 'off' ? prev : new Set(prev).add(id))), [])
    return { pending, done }
}
