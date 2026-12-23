// Canal global de celebraciones (logros, monedas, recompensas).
// Cualquier parte de la app emite; <Celebrations /> (montado en el layout) dibuja.
import type { UnlockedAchievement } from '@/lib/constants/achievements'

export interface CoinBurst {
    amount: number                       // oro ganado (se muestra "+N")
    from?: { x: number; y: number }      // punto de pantalla de donde salen (px); default centro
    label?: string                       // texto extra debajo, ej. "+14 bonus de racha"
}

export interface RewardPopup {
    text: string                         // ej. "+10 XP"
    color?: string
    from?: { x: number; y: number }
}

export type CelebrationEvent =
    | { type: 'achievements'; list: UnlockedAchievement[] }
    | { type: 'coins'; burst: CoinBurst }
    | { type: 'reward'; popup: RewardPopup }

type Listener = (e: CelebrationEvent) => void
const listeners = new Set<Listener>()

export function onCelebration(fn: Listener): () => void {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
}

function emit(e: CelebrationEvent) {
    listeners.forEach(fn => fn(e))
}

export const celebrate = {
    achievements(list: UnlockedAchievement[] | null | undefined) {
        if (list && list.length) emit({ type: 'achievements', list })
    },
    coins(burst: CoinBurst) {
        if (burst.amount > 0) emit({ type: 'coins', burst })
    },
    reward(popup: RewardPopup) {
        emit({ type: 'reward', popup })
    },
}

// Centro de un elemento en pantalla (para que las monedas salgan del botón que tocaste)
export function centerOf(el: Element | null | undefined): { x: number; y: number } | undefined {
    if (!el) return undefined
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
