'use client'

import { useState } from 'react'
import MissionBoard from '@/components/dojo/MissionBoard'
import type { CompleteTaskResult } from '@/components/dojo/TaskItem'
import { EVERY_DAY, localDay, isoDow, type Template } from '@/lib/missions/board'
import type { Task } from '@/lib/types'

// El tablón de /missions con datos de prueba: cumplir mueve la misión a "Hechas hoy"
// (las diarias dejan su copia y vuelven mañana), como hace complete_task en el servidor
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString()

function seed(): { open: Task[]; done: Task[] } {
    const today = localDay(new Date())
    const dow = isoDow(today)
    const other = [1, 2, 3, 4, 5, 6, 7].filter(d => d !== dow).slice(0, 2)
    const base = { user_id: 'demo', is_completed: false, completed_at: null, last_done_on: null, repeat_of: null }
    return {
        open: [
            { ...base, id: 'boss', title: 'Terminar el informe del trimestre', attribute: 'INT', is_boss: true, repeat_days: null, created_at: hoursAgo(30) },
            { ...base, id: 'read', title: 'Leer 10 páginas', attribute: 'INT', is_boss: false, repeat_days: EVERY_DAY, created_at: hoursAgo(80) },
            { ...base, id: 'walk', title: 'Caminar 20 minutos', attribute: 'STR', is_boss: false, repeat_days: EVERY_DAY, created_at: hoursAgo(70) },
            { ...base, id: 'water', title: 'Tomar 2 litros de agua', attribute: 'DEX', is_boss: false, repeat_days: [1, 2, 3, 4, 5], created_at: hoursAgo(60) },
            { ...base, id: 'call', title: 'Llamar a la abuela', attribute: 'CHA', is_boss: false, repeat_days: null, created_at: hoursAgo(5) },
            { ...base, id: 'gym', title: 'Gimnasio: piernas', attribute: 'STR', is_boss: false, repeat_days: other, created_at: hoursAgo(90) },
            { ...base, id: 'med', title: 'Meditar 5 minutos', attribute: 'WIS', is_boss: false, repeat_days: EVERY_DAY, last_done_on: today, created_at: hoursAgo(100) },
        ] as Task[],
        done: [
            { ...base, id: 'med-copy', title: 'Meditar 5 minutos', attribute: 'WIS', is_boss: false, repeat_days: null, repeat_of: 'med', is_completed: true, completed_at: new Date().toISOString(), created_at: new Date().toISOString() },
        ] as Task[],
    }
}

const PETS = [null, '🦊', '🐈', '🐕', '🦝']

export default function MissionsDemoClient() {
    const [state, setState] = useState(seed)
    const [pet, setPet] = useState<string | null>('🦊')

    const completeTask = async (id: string): Promise<CompleteTaskResult> => {
        await new Promise(r => setTimeout(r, 450))
        const now = new Date().toISOString()
        const today = localDay(new Date())
        setState(s => {
            const t = s.open.find(x => x.id === id)
            if (!t) return s
            if (t.repeat_days) {
                return {
                    open: s.open.map(x => (x.id === id ? { ...x, last_done_on: today } : x)),
                    done: [{ ...t, id: `${id}-${Date.now()}`, repeat_days: null, repeat_of: id, is_completed: true, completed_at: now }, ...s.done],
                }
            }
            return { open: s.open.filter(x => x.id !== id), done: [{ ...t, is_completed: true, completed_at: now }, ...s.done] }
        })
        return { xp: 10, gold: 10, streak_bonus: 0, capped: false, level: 4, leveled_up: false, streak: 3, streak_up: false, achievements: [] }
    }

    const onTemplate = async (t: Template) => {
        await new Promise(r => setTimeout(r, 300))
        setState(s => ({
            ...s,
            open: [{ id: `tpl-${Date.now()}`, user_id: 'demo', title: t.title, attribute: t.attribute, is_boss: false, is_completed: false, created_at: new Date().toISOString(), completed_at: null, repeat_days: EVERY_DAY, last_done_on: null, repeat_of: null }, ...s.open],
        }))
    }

    const chip = 'px-3 py-1.5 rounded-full border border-white/10 bg-surface text-xs font-bold text-text-secondary hover:text-white'

    return (
        <main className="min-h-screen bg-background text-white pb-24">
            <div className="p-6 max-w-xl mx-auto">
                <div className="mb-4 flex flex-wrap gap-2">
                    <button className={chip} onClick={() => setState(seed())}>Con misiones</button>
                    <button className={chip} onClick={() => setState({ open: [], done: [] })}>Vacío (plantillas)</button>
                    <button className={chip} onClick={() => setPet(p => PETS[(PETS.indexOf(p) + 1) % PETS.length])}>Mascota: {pet ?? 'ninguna'}</button>
                </div>
                <header className="mb-5">
                    <h1 className="text-2xl font-black uppercase tracking-tighter text-primary">Tablón de Misiones</h1>
                    <p className="text-sm text-text-secondary">Elegí tu batalla, guerrero.</p>
                </header>
                <MissionBoard initialTasks={state.open} doneTasks={state.done} petIcon={pet} completeTask={completeTask} onTemplate={onTemplate} />
            </div>
        </main>
    )
}
