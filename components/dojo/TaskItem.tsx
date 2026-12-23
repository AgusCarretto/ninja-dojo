'use client'

import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Crown, Sword, Book, Zap, Brain, Users, Trash2, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { tutorial } from '@/lib/tutorial'
import { useRouter } from 'next/navigation'
import confetti from 'canvas-confetti'
import { toast } from 'sonner'
import NewTaskModal from './NewTaskModal'
import DeleteAlert from './DeleteAlert'
import useSound from 'use-sound'
import { celebrate, centerOf } from '@/lib/celebrate'
import type { UnlockedAchievement } from '@/lib/constants/achievements'
import type { Task, Attribute } from '@/lib/types'
import type { LucideIcon } from 'lucide-react'
import fx from '@/components/fx/fx.module.css'

// Lo que devuelve supabase.rpc('complete_task')
export interface CompleteTaskResult {
    xp: number
    gold: number
    streak_bonus: number
    capped: boolean
    level: number
    leveled_up: boolean
    streak: number
    streak_up: boolean
    achievements: UnlockedAchievement[]
}

// Mapeo de iconos
const attributeIcons: Record<Attribute, LucideIcon> = {
    STR: Sword, INT: Book, DEX: Zap, WIS: Brain, CHA: Users,
}

// 1. Definimos el mapa de colores de borde (Fuera del componente para no recrearlo)
const borderColors: Record<string, string> = {
    STR: 'border-red-500/50 hover:border-red-500',      // Fuerza: Rojo
    INT: 'border-blue-500/50 hover:border-blue-500',    // Intelecto: Azul
    DEX: 'border-yellow-500/50 hover:border-yellow-500', // Destreza: Amarillo
    WIS: 'border-purple-500/50 hover:border-purple-500', // Espiritu: Violeta
    CHA: 'border-pink-500/50 hover:border-pink-500',    // Carisma: Rosa
}

// Confeti con colores según atributo
const colorMap: Record<Attribute, string> = { STR: '#ef4444', INT: '#3b82f6', DEX: '#eab308', WIS: '#a855f7', CHA: '#ec4899' }

type Phase = 'idle' | 'slashed' | 'collapsing'

// Cuánto se ve el corte antes de que la tarjeta se pliegue
const SLASH_HOLD_MS = 560

interface TaskItemProps {
    task: Task
    /** Solo para /demo/fx: reemplaza la llamada a supabase.rpc('complete_task') */
    completeTask?: (taskId: string) => Promise<CompleteTaskResult | null>
}

export default function TaskItem({ task, completeTask }: TaskItemProps) {
    const [phase, setPhase] = useState<Phase>('idle')
    const [isEditOpen, setIsEditOpen] = useState(false)
    const [isDeleteOpen, setIsDeleteOpen] = useState(false)
    const checkRef = useRef<HTMLButtonElement>(null)
    const titleRef = useRef<HTMLSpanElement>(null)
    const cardRef = useRef<HTMLDivElement>(null)

    const router = useRouter()
    const supabase = createClient()
    const AttrIcon = attributeIcons[task.attribute] || Sword
    const [playGong] = useSound('/sounds/gong.mp3')
    const done = phase !== 'idle'

    const handleComplete = async () => {
        if (done) return
        const startedAt = performance.now()
        const coinsFrom = centerOf(checkRef.current)
        const xpFrom = centerOf(titleRef.current)

        // Feedback instantáneo: el corte se dibuja ya, sin esperar al servidor
        setPhase('slashed')
        if (navigator.vibrate) navigator.vibrate([50, 50, 50])
        cardRef.current?.animate(
            [
                { transform: 'translateX(0)' },
                { transform: 'translateX(-5px) rotate(-0.6deg)', offset: 0.25 },
                { transform: 'translateX(4px) rotate(0.4deg)', offset: 0.55 },
                { transform: 'translateX(0)' },
            ],
            { duration: 260, delay: 90, easing: 'ease-out' },
        )

        confetti({
            particleCount: 50,
            spread: 60,
            origin: { y: 0.7 },
            colors: [colorMap[task.attribute] || '#ffffff', '#ffd700']
        })

        try {
            let result: CompleteTaskResult | null
            if (completeTask) {
                result = await completeTask(task.id)
            } else {
                const { data, error } = await supabase.rpc('complete_task', { task_id: task.id })
                if (error) throw error
                result = (data as CompleteTaskResult | null) ?? null
            }
            playGong()

            const xp = result?.xp ?? (task.is_boss ? 50 : 10)
            const gold = (result?.gold ?? 0) + (result?.streak_bonus ?? 0)
            const bonus = result?.streak_bonus ?? 0
            tutorial.complete(3)

            celebrate.coins({
                amount: gold,
                from: coinsFrom,
                label: bonus > 0 ? `+${bonus} bonus de racha 🔥` : undefined,
            })
            celebrate.reward({ text: `+${xp} XP`, color: '#60a5fa', from: xpFrom })

            if (result?.streak_up && result.streak > 0) {
                const streak = result.streak
                setTimeout(() => celebrate.reward({
                    text: `🔥 Racha de ${streak} ${streak === 1 ? 'día' : 'días'}`,
                    color: '#fb923c',
                    from: xpFrom ? { x: xpFrom.x, y: xpFrom.y + 40 } : undefined,
                }), 420)
            }

            if (result?.capped) toast('Llegaste al tope de oro de hoy. La XP sigue sumando.')

            celebrate.achievements(result?.achievements)

            // El festejo grande se guarda para cuando vuelva al dojo; acá solo un aviso
            if (result?.leveled_up) {
                const level = result.level
                setTimeout(() => toast.success(`¡Nivel ${level}! Volvé al dojo a ver qué cambió`), 900)
            }

            // Se pliega cuando ya se vio el corte (si el refresh no la sacó antes)
            const wait = Math.max(0, SLASH_HOLD_MS - (performance.now() - startedAt))
            setTimeout(() => setPhase(p => (p === 'slashed' ? 'collapsing' : p)), wait)
            router.refresh()
        } catch {
            toast.error('Error al completar')
            setPhase('idle')
        }
    }

    const handleDeleteClick = () => {
        setIsDeleteOpen(true)
    }

    const confirmDelete = async () => {
        const { error } = await supabase.from('tasks').delete().eq('id', task.id)

        if (error) {
            toast.error("No se pudo borrar la misión")
        } else {
            toast.info("Misión abandonada")
            router.refresh()
        }
    }

    // 2. Lógica para seleccionar el estilo del borde
    // Si es BOSS, gana el estilo rojo fuerte. Si no, usa el color del atributo.
    const borderClass = task.is_boss
        ? 'border-red-500 shadow-[0_0_15px_-5px_rgba(239,68,68,0.3)]' // Boss Style Override
        : borderColors[task.attribute] || 'border-white/10 hover:border-white/30' // Color normal o fallback

    return (
        <>
            <motion.div
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={phase === 'collapsing'
                    ? {
                        opacity: 0, x: 48, height: 0, marginBottom: 0,
                        transition: {
                            height: { duration: 0.32, ease: [0.4, 0, 0.2, 1], delay: 0.08 },
                            marginBottom: { duration: 0.32, ease: [0.4, 0, 0.2, 1], delay: 0.08 },
                            opacity: { duration: 0.22 },
                            x: { duration: 0.26, ease: 'easeIn' },
                        },
                    }
                    : { opacity: 1, y: 0 }}
                exit={done
                    ? { opacity: 0, x: 60, transition: { duration: 0.26, ease: 'easeIn' } }
                    : { opacity: 0, scale: 0.9 }}
                className={`relative mb-3 ${phase === 'collapsing' ? 'overflow-hidden' : ''}`}
            >
                <div
                    ref={cardRef}
                    // 3. Aplicamos border-2 y la clase dinámica
                    className={`relative group flex items-center gap-4 p-4 rounded-2xl border-2 transition-[border-color,background-color,opacity,filter] duration-300 ${task.is_boss ? 'bg-red-500/5' : 'bg-surface'
                        } ${borderClass} ${done ? 'opacity-70 saturate-50' : ''}`}
                >
                    {/* Destello + corte de katana al completar */}
                    {done && (
                        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                            <motion.div
                                className="absolute inset-0 bg-amber-300/25"
                                initial={{ opacity: 1 }}
                                animate={{ opacity: 0 }}
                                transition={{ duration: 0.5, ease: 'easeOut' }}
                            />
                            {/* filo: grueso al centro y fino en las puntas, con resplandor */}
                            <motion.div
                                className="absolute -left-[8%] -right-[8%] top-1/2 h-6 -mt-3 origin-left"
                                style={{ rotate: -9 }}
                                initial={{ scaleX: 0, scaleY: 1, opacity: 1 }}
                                animate={{ scaleX: [0, 1, 1], scaleY: [1.6, 1, 0.1], opacity: [1, 1, 0] }}
                                transition={{ duration: 0.65, times: [0, 0.28, 1], ease: 'easeOut' }}
                            >
                                <div
                                    className="absolute inset-0"
                                    style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(251,191,36,0.55), rgba(245,158,11,0.15) 55%, transparent 75%)' }}
                                />
                                <div
                                    className="absolute inset-x-0 top-1/2 h-[6px] -mt-[3px]"
                                    style={{
                                        clipPath: 'polygon(0 50%, 45% 0, 100% 50%, 45% 100%)',
                                        background: 'linear-gradient(90deg, #f59e0b 0%, #fde68a 25%, #ffffff 45%, #fde68a 75%, #f59e0b 100%)',
                                    }}
                                />
                            </motion.div>
                        </div>
                    )}

                    {/* Botón Check */}
                    <motion.button
                        ref={checkRef}
                        onClick={handleComplete}
                        disabled={done}
                        data-tutorial="task-check"
                        aria-label={`Completar misión: ${task.title}`}
                        animate={done ? { scale: [1, 1.35, 1] } : { scale: 1 }}
                        transition={{ duration: 0.35, ease: 'easeOut' }}
                        whileTap={done ? undefined : { scale: 0.85 }}
                        className={`relative flex-shrink-0 h-8 w-8 rounded-full border-2 flex items-center justify-center transition-colors ${done
                            ? 'bg-primary border-primary text-black shadow-[0_0_16px_rgba(245,158,11,0.7)]'
                            : task.is_boss
                                ? 'border-red-500 text-red-500 hover:bg-red-500 hover:text-white'
                                : 'border-white/20 text-transparent hover:border-primary hover:text-primary'
                            }`}
                    >
                        <Check size={16} strokeWidth={4} />
                    </motion.button>

                    {/* Info (Click para editar) */}
                    <button
                        type="button"
                        onClick={() => setIsEditOpen(true)}
                        disabled={done}
                        aria-label={`Editar misión: ${task.title}`}
                        className="flex-1 min-w-0 text-left"
                    >
                        <div className="flex items-center gap-2 mb-1">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${task.is_boss ? 'bg-red-500 text-white' : 'bg-white/10 text-text-secondary'
                                }`}>
                                <AttrIcon size={10} />
                                {task.attribute}
                            </span>
                            {task.is_boss && <Crown size={12} className="text-yellow-500" />}
                        </div>
                        <h3 className={`font-medium cursor-pointer transition-colors ${done
                            ? 'text-zinc-500'
                            : task.is_boss ? 'text-red-100 text-lg hover:text-primary' : 'text-text-primary hover:text-primary'
                            }`}>
                            <span ref={titleRef} className="relative inline-block max-w-full truncate align-bottom">
                                {task.title}
                                {done && (
                                    <span
                                        aria-hidden
                                        className={`absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-primary ${fx.strike}`}
                                    />
                                )}
                            </span>
                        </h3>
                    </button>

                    {/* Acciones (Editar / Borrar) */}
                    <div className={`flex gap-2 transition-opacity ${done ? 'pointer-events-none opacity-0' : ''}`}>
                        <button
                            onClick={() => setIsEditOpen(true)}
                            aria-label={`Editar misión: ${task.title}`}
                            className="p-2 text-text-secondary hover:text-primary hover:bg-white/5 rounded-full transition-colors"
                        >
                            <Pencil size={16} />
                        </button>

                        <button
                            onClick={handleDeleteClick}
                            aria-label={`Borrar misión: ${task.title}`}
                            className="p-2 text-text-secondary hover:text-red-500 hover:bg-red-500/10 rounded-full transition-colors"
                        >
                            <Trash2 size={16} />
                        </button>
                    </div>
                </div>
            </motion.div>

            {/* Modales */}
            <NewTaskModal
                isOpen={isEditOpen}
                onClose={() => setIsEditOpen(false)}
                taskToEdit={task}
            />

            <DeleteAlert
                isOpen={isDeleteOpen}
                onClose={() => setIsDeleteOpen(false)}
                onConfirm={confirmDelete}
            />
        </>
    )
}
