'use client'
// Estado del tutorial de primera vez. `step` = cantidad de pasos completados (0..7);
// TUTORIAL_DONE = terminado o salteado. Se guarda en profiles.tutorial_step.
// Cualquier parte de la app avisa con tutorial.complete(n); sólo cuenta si es el paso que toca.

import { createClient } from '@/lib/supabase'
import { persistStep } from '@/lib/tutorial-persist'

export const TUTORIAL_DONE = 99
export const TUTORIAL_STEPS = 7

interface TutorialState {
    userId: string | null
    step: number | null       // null = todavía no se cargó
}

let state: TutorialState = { userId: null, step: null }
const subs = new Set<() => void>()
const queued = new Set<number>()   // pasos completados antes de cargar el estado

function set(next: TutorialState) {
    state = next
    subs.forEach(fn => fn())
}

function persist(step: number) {
    if (!state.userId) return
    void persistStep(createClient(), state.userId, step)
}

export const tutorial = {
    subscribe(fn: () => void) {
        subs.add(fn)
        return () => { subs.delete(fn) }
    },
    get: () => state,
    load(userId: string, step: number) {
        set({ userId, step })
        const pending = [...queued].sort((a, b) => a - b)
        queued.clear()
        pending.forEach(n => tutorial.complete(n))
    },
    complete(step: number) {
        if (state.step === null) { queued.add(step); return }
        if (state.step !== step - 1) return
        const next = step >= TUTORIAL_STEPS ? TUTORIAL_DONE : step
        set({ ...state, step: next })
        persist(next)
    },
    skip() {
        if (state.step === null) return
        set({ ...state, step: TUTORIAL_DONE })
        persist(TUTORIAL_DONE)
    },
}
