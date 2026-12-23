'use client'

// Banco de pruebas de los efectos de recompensa (/demo/fx). Todo con datos de prueba: no requiere login.

import { useState } from 'react'
import Link from 'next/link'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, RotateCcw, Sparkles } from 'lucide-react'
import { celebrate, centerOf } from '@/lib/celebrate'
import { ACHIEVEMENT_BY_ID, type UnlockedAchievement } from '@/lib/constants/achievements'
import GoldDisplay from '@/components/dojo/GoldDisplay'
import TaskItem, { type CompleteTaskResult } from '@/components/dojo/TaskItem'
import AchievementsGrid from '@/components/dojo/AchievementsGrid'
import { AchievementBadgeRow } from '@/components/dojo/AchievementBadges'
import { ScrollWallView } from '@/components/dojo/ScrollWall'
import type { Scroll, Task } from '@/lib/types'

// Hora de referencia para los pergaminos de prueba (fuera del render)
const NOW = Date.now()
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

const ME = { id: 'me', username: 'Vos', level: 5, avatar_url: '🥷' }
const KENJI = { id: 'u-kenji', username: 'Kenji', level: 9, avatar_url: '🐉' }
const SAKURA = { id: 'u-sakura', username: 'Sakura', level: 4, avatar_url: '🌸' }

const INITIAL_SCROLLS: Scroll[] = [
    { id: 's1', message: '🔥 ¡Seguí así!', created_at: ago(4), sender: KENJI },
    { id: 's2', message: 'Qué lindo quedó el puente con los faroles. Mañana entreno con vos a las 7, no me falles 💪', created_at: ago(95), sender: SAKURA },
    { id: 's3', message: '🍵 Paz y disciplina', created_at: ago(60 * 30), sender: KENJI },
]

const ach = (...ids: string[]): UnlockedAchievement[] => ids.map(id => ({ id, reward: ACHIEVEMENT_BY_ID[id].reward }))

const ACH_PRESETS: { label: string; list: UnlockedAchievement[]; color: string }[] = [
    { label: '1 Bronce', list: ach('first_mission'), color: '#cd7f32' },
    { label: '3 Bronce', list: ach('first_boss', 'streak_3', 'first_scroll'), color: '#cd7f32' },
    { label: '1 Plata', list: ach('streak_7'), color: '#d4d4d8' },
    { label: '3 Plata', list: ach('missions_50', 'collector_10', 'friends_3'), color: '#d4d4d8' },
    { label: '1 Oro', list: ach('dragon'), color: '#fbbf24' },
    { label: '3 Oro', list: ach('missions_100', 'bosses_10', 'streak_30'), color: '#fbbf24' },
]

const base = (over: Partial<CompleteTaskResult>): CompleteTaskResult => ({
    xp: 10, gold: 10, streak_bonus: 0, capped: false, level: 5, leveled_up: false,
    streak: 5, streak_up: false, achievements: [], ...over,
})

const TASK_PRESETS: { task: Task; result: CompleteTaskResult }[] = [
    {
        task: { id: 't1', user_id: 'me', title: 'Primera del día: 20 flexiones', attribute: 'STR', is_boss: false, is_completed: false, created_at: '2026-12-23T09:00:00Z' },
        result: base({ streak_bonus: 14, streak: 6, streak_up: true }),
    },
    {
        task: { id: 't2', user_id: 'me', title: 'Leer 15 páginas', attribute: 'INT', is_boss: false, is_completed: false, created_at: '2026-12-23T09:01:00Z' },
        result: base({}),
    },
    {
        task: { id: 't3', user_id: 'me', title: 'BOSS: terminar el informe', attribute: 'WIS', is_boss: true, is_completed: false, created_at: '2026-12-23T09:02:00Z' },
        result: base({ xp: 50, gold: 40, achievements: ach('first_boss') }),
    },
    {
        task: { id: 't4', user_id: 'me', title: 'Meditar 10 minutos (ya hay tope)', attribute: 'DEX', is_boss: false, is_completed: false, created_at: '2026-12-23T09:03:00Z' },
        result: base({ gold: 0, capped: true }),
    },
]

const GRID_UNLOCKED = ['first_mission', 'missions_10', 'first_boss', 'streak_3', 'first_decor', 'first_scroll', 'level_5']
const GRID_DATES: Record<string, string> = Object.fromEntries(GRID_UNLOCKED.map((id, i) => [id, `2026-12-${String(3 + i * 3).padStart(2, '0')}T18:30:00Z`]))
const GRID_STATS = { tasks: 23, bosses: 3, streak: 5, level: 6, placed: 3, owned: 6, dragon: 0, scrolls: 4, friends: 2, honors: 1 }
const BADGES = ['level_10', 'dragon', 'missions_50', 'streak_7', 'collector_10', 'friends_3', 'first_mission', 'first_boss']

function Btn({ onClick, children, color }: { onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; children: React.ReactNode; color?: string }) {
    return (
        <button
            onClick={onClick}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-bold text-white/90 transition-all hover:border-white/25 hover:bg-white/[0.08] active:scale-95"
            style={color ? { borderColor: `${color}55`, color } : undefined}
        >
            {children}
        </button>
    )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
    return (
        <section className="rounded-3xl border border-white/5 bg-zinc-900/40 p-4">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-primary">{title}</h2>
            {hint && <p className="mt-0.5 text-[11px] text-zinc-500">{hint}</p>}
            <div className="mt-3">{children}</div>
        </section>
    )
}

export default function FxHarness() {
    const [gold, setGold] = useState(1250)
    const [tasks, setTasks] = useState(() => TASK_PRESETS.map(p => p.task))
    const [scrolls, setScrolls] = useState<Scroll[]>(INITIAL_SCROLLS)
    const [freshIds, setFreshIds] = useState<string[]>([])
    const [wallSelf, setWallSelf] = useState(false)
    const [compact, setCompact] = useState(false)
    const [scrollAchDone, setScrollAchDone] = useState(false)

    const coins = (amount: number, label?: string) => (e: React.MouseEvent<HTMLButtonElement>) => {
        celebrate.coins({ amount, from: centerOf(e.currentTarget), label })
        setTimeout(() => setGold(g => g + amount), 250)
    }

    const achievements = (list: UnlockedAchievement[]) => () => {
        celebrate.achievements(list)
        // el oro llega cuando cada banner suelta sus monedas
        list.forEach((a, i) => setTimeout(() => setGold(g => g + a.reward), 120 + i * 3080 + 2700))
    }

    const mockComplete = async (taskId: string) => {
        await sleep(280)
        const preset = TASK_PRESETS.find(p => p.task.id === taskId.split('-')[0])
        const result = preset?.result ?? base({})
        // simula el router.refresh(): la lista nueva llega un rato después
        setTimeout(() => {
            setTasks(ts => ts.filter(t => t.id !== taskId))
            setGold(g => g + result.gold + result.streak_bonus)
        }, 700)
        return result
    }

    const sendScroll = async (message: string, from?: { x: number; y: number }) => {
        await sleep(350)
        const id = `new-${scrolls.length}-${message.length}-${freshIds.length}`
        const scroll: Scroll = { id, message, created_at: new Date().toISOString(), sender: ME }
        setFreshIds(f => [...f, id])
        setScrolls(s => [scroll, ...s])
        celebrate.reward({ text: '✉️ ¡Colgado!', color: '#fde68a', from })
        if (!wallSelf && !scrollAchDone) {
            setScrollAchDone(true)
            setTimeout(() => celebrate.achievements(ach('first_scroll')), 500)
        }
        return true
    }

    return (
        <main className="min-h-screen bg-background pb-24 text-white">
            {/* Barra superior de prueba con el contador de oro (destino de las monedas) */}
            <header className="sticky top-0 z-40 border-b border-white/5 bg-background/80 backdrop-blur-md">
                <div className="flex items-center justify-between px-5 py-4">
                    <div className="flex items-center gap-3">
                        <Link href="/demo" aria-label="Volver a la demo" className="rounded-full bg-white/5 p-2 text-white/70 hover:text-white">
                            <ArrowLeft size={18} />
                        </Link>
                        <div>
                            <h1 className="flex items-center gap-1.5 text-base font-black tracking-tight">
                                <Sparkles size={15} className="text-primary" /> FX Lab
                            </h1>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-500">Mi Camino Ninja</p>
                        </div>
                    </div>
                    <GoldDisplay amount={gold} />
                </div>
            </header>

            <div className="mx-auto w-full max-w-md space-y-4 px-4 pt-5">
                <Section title="Monedas" hint="Salen del botón y vuelan al contador.">
                    <div className="grid grid-cols-2 gap-2">
                        <Btn onClick={coins(10)}>+10 oro (misión)</Btn>
                        <Btn onClick={coins(40)}>+40 oro (Boss)</Btn>
                        <Btn onClick={coins(24, '+14 bonus de racha 🔥')}>+24 con racha</Btn>
                        <Btn onClick={() => celebrate.coins({ amount: 100 })}>+100 desde el centro</Btn>
                    </div>
                </Section>

                <Section title="Logros" hint="Se encolan de a uno. Tocá el banner para cerrarlo.">
                    <div className="grid grid-cols-2 gap-2">
                        {ACH_PRESETS.map(p => (
                            <Btn key={p.label} color={p.color} onClick={achievements(p.list)}>{p.label}</Btn>
                        ))}
                    </div>
                </Section>

                <Section title="Textos flotantes">
                    <div className="grid grid-cols-3 gap-2">
                        <Btn onClick={e => celebrate.reward({ text: '+10 XP', color: '#60a5fa', from: centerOf(e.currentTarget) })}>+10 XP</Btn>
                        <Btn onClick={e => celebrate.reward({ text: '+50 XP', color: '#60a5fa', from: centerOf(e.currentTarget) })}>+50 XP</Btn>
                        <Btn onClick={e => celebrate.reward({ text: '🔥 Racha de 6 días', color: '#fb923c', from: centerOf(e.currentTarget) })}>Racha</Btn>
                    </div>
                </Section>

                <Section title="Completar misión" hint="TaskItem real con un RPC simulado (racha, normal, Boss + logro, tope).">
                    <div className="space-y-2">
                        <AnimatePresence mode="popLayout">
                            {tasks.map(task => (
                                <TaskItem key={task.id} task={task} completeTask={mockComplete} />
                            ))}
                        </AnimatePresence>
                        {tasks.length < TASK_PRESETS.length && (
                            <button
                                onClick={() => setTasks(TASK_PRESETS.map(p => ({ ...p.task, id: `${p.task.id}-${Date.now()}` })))}
                                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 py-2.5 text-xs font-bold text-zinc-400 hover:text-white"
                            >
                                <RotateCcw size={13} /> Reponer misiones
                            </button>
                        )}
                    </div>
                </Section>

                <Section title="Grilla de logros">
                    <div className="mb-3 flex gap-2">
                        <Btn onClick={() => setCompact(c => !c)}>{compact ? 'Vista normal' : 'Vista compacta'}</Btn>
                    </div>
                    <AchievementsGrid unlockedIds={GRID_UNLOCKED} unlockedAt={GRID_DATES} stats={GRID_STATS} compact={compact} />
                </Section>

                <Section title="Insignias del dojo público">
                    <AchievementBadgeRow ids={BADGES} />
                </Section>
            </div>

            <div className="mx-auto mt-4 flex w-full max-w-md gap-2 px-4">
                <Btn onClick={() => setWallSelf(s => !s)}>{wallSelf ? 'Ver como visitante' : 'Ver como dueño'}</Btn>
                <Btn onClick={() => { setScrolls([]); setFreshIds([]) }}>Vaciar muro</Btn>
                <Btn onClick={() => setScrolls(INITIAL_SCROLLS)}>Restaurar</Btn>
            </div>
            <ScrollWallView
                scrolls={scrolls}
                isSelf={wallSelf}
                currentUserId={ME.id}
                freshIds={freshIds}
                onSend={sendScroll}
                onDelete={id => setScrolls(s => s.filter(x => x.id !== id))}
            />
        </main>
    )
}
