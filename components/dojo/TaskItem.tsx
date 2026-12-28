'use client'

import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Crown, Sword, Book, Zap, Brain, Users, Trash2, Pencil, Repeat, Moon } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { tutorial } from '@/lib/tutorial'
import { useRouter } from 'next/navigation'
import confetti from 'canvas-confetti'
import { toast } from 'sonner'
import NewTaskModal from './NewTaskModal'
import DeleteAlert from './DeleteAlert'
import useSound from 'use-sound'
import { celebrate, centerOf } from '@/lib/celebrate'
import { localDay, repeatLabel, returnsLabel } from '@/lib/missions/board'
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

const attributeIcons: Record<Attribute, LucideIcon> = {
    STR: Sword, INT: Book, DEX: Zap, WIS: Brain, CHA: Users,
}

// Tinta de cada atributo sobre el papel (clases fijas: Tailwind no ve las armadas)
const inkClass: Record<Attribute, string> = {
    STR: 'text-red-700 border-red-700/70',
    INT: 'text-blue-700 border-blue-700/70',
    DEX: 'text-amber-700 border-amber-700/70',
    WIS: 'text-purple-700 border-purple-700/70',
    CHA: 'text-pink-700 border-pink-700/70',
}

// Confeti con colores según atributo
const colorMap: Record<Attribute, string> = { STR: '#ef4444', INT: '#3b82f6', DEX: '#eab308', WIS: '#a855f7', CHA: '#ec4899' }

// Papel de pergamino: un poco más oscuro en los bordes, como gastado
const PAPER = 'radial-gradient(120% 140% at 50% 40%, #f7ecd2 0%, #efdfba 62%, #e2cc9c 100%)'
const PAPER_BOSS = 'radial-gradient(120% 140% at 50% 40%, #f9e3d6 0%, #f0cdb9 62%, #e3ad96 100%)'

type Phase = 'idle' | 'slashed' | 'collapsing'

// Cuánto se ve el corte antes de que la tarjeta se pliegue
const SLASH_HOLD_MS = 560

const WEEKDAY = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

interface TaskItemProps {
    task: Task
    /** Solo para las demos: reemplaza la llamada a supabase.rpc('complete_task') */
    completeTask?: (taskId: string) => Promise<CompleteTaskResult | null>
    /** grados de inclinación del pergamino en el tablón */
    tilt?: number
    /** diaria que hoy no toca: se ve, se edita, pero no se cumple */
    restDay?: number | null
}

export default function TaskItem({ task, completeTask, tilt = 0, restDay = null }: TaskItemProps) {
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
    const resting = restDay !== null
    const repeat = repeatLabel(task.repeat_days)

    const handleComplete = async () => {
        if (done || resting) return
        const startedAt = performance.now()
        const coinsFrom = centerOf(checkRef.current)
        const xpFrom = centerOf(titleRef.current)

        // Feedback instantáneo: el corte se dibuja ya, sin esperar al servidor
        setPhase('slashed')
        if (navigator.vibrate) navigator.vibrate([50, 50, 50])
        cardRef.current?.animate(
            [
                { transform: `rotate(${tilt}deg) translateX(0)` },
                { transform: `rotate(${tilt - 0.6}deg) translateX(-5px)`, offset: 0.25 },
                { transform: `rotate(${tilt + 0.4}deg) translateX(4px)`, offset: 0.55 },
                { transform: `rotate(${tilt}deg) translateX(0)` },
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
                // el día del celular: una diaria vuelve a la medianoche de quien la usa
                const { data, error } = await supabase.rpc('complete_task', { task_id: task.id, p_today: localDay(new Date()) })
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
            const back = returnsLabel(task.repeat_days, localDay(new Date()))
            if (back) setTimeout(() => toast(back, { icon: '🔁' }), 700)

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
        } catch (error) {
            const msg = error instanceof Error ? error.message : (error as { message?: string } | null)?.message
            toast.error(msg === 'Ya la cumpliste hoy' || msg === 'Hoy no toca esta misión' ? msg : 'Error al completar')
            setPhase('idle')
        }
    }

    const confirmDelete = async () => {
        const { error } = await supabase.from('tasks').delete().eq('id', task.id)

        if (error) {
            toast.error('No se pudo borrar la misión')
        } else {
            toast.info(repeat ? 'Diaria quitada del tablón' : 'Misión abandonada')
            router.refresh()
        }
    }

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
                className={`relative mb-4 pt-2 ${phase === 'collapsing' ? 'overflow-hidden' : ''}`}
            >
                <div
                    ref={cardRef}
                    style={{
                        background: task.is_boss ? PAPER_BOSS : PAPER,
                        transform: `rotate(${tilt}deg)`,
                        boxShadow: '0 10px 18px -10px rgba(0,0,0,0.75), 0 2px 0 rgba(90,55,25,0.35), inset 0 0 0 1px rgba(120,80,40,0.22), inset 0 -14px 22px -16px rgba(120,70,30,0.45)',
                    }}
                    className={`relative group flex items-center gap-3 px-3.5 py-3.5 rounded-[10px] text-[#2b1d12] transition-[opacity,filter] duration-300 ${task.is_boss ? 'ring-2 ring-red-700/60' : ''
                        } ${done ? 'opacity-70 saturate-50' : ''} ${resting ? 'opacity-75' : ''}`}
                >
                    {/* tachuela roja que lo clava al tablón */}
                    <span
                        aria-hidden
                        className="absolute -top-2 left-1/2 -ml-[7px] h-[14px] w-[14px] rounded-full"
                        style={{
                            background: 'radial-gradient(circle at 35% 30%, #fca5a5 0%, #dc2626 38%, #7f1d1d 100%)',
                            boxShadow: '0 3px 4px rgba(0,0,0,0.55)',
                        }}
                    />

                    {/* Destello + corte de katana al completar */}
                    {done && (
                        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[10px]">
                            <motion.div
                                className="absolute inset-0 bg-amber-300/30"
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
                                    style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(220,38,38,0.35), rgba(245,158,11,0.15) 55%, transparent 75%)' }}
                                />
                                <div
                                    className="absolute inset-x-0 top-1/2 h-[6px] -mt-[3px]"
                                    style={{
                                        clipPath: 'polygon(0 50%, 45% 0, 100% 50%, 45% 100%)',
                                        background: 'linear-gradient(90deg, #7f1d1d 0%, #dc2626 25%, #fde68a 45%, #dc2626 75%, #7f1d1d 100%)',
                                    }}
                                />
                            </motion.div>
                        </div>
                    )}

                    {/* Cumplir: un círculo de tinta que se vuelve sello rojo */}
                    {resting ? (
                        <span
                            className="flex-shrink-0 h-9 w-9 rounded-full border-2 border-dashed border-[#6b4f35]/50 flex items-center justify-center text-[#6b4f35]"
                            aria-label={`Hoy no toca. Vuelve el ${WEEKDAY[(restDay ?? 1) - 1]}`}
                        >
                            <Moon size={15} />
                        </span>
                    ) : (
                        <motion.button
                            ref={checkRef}
                            onClick={handleComplete}
                            disabled={done}
                            data-tutorial="task-check"
                            aria-label={`Completar misión: ${task.title}`}
                            animate={done ? { scale: [1, 1.35, 1], rotate: [0, -12, -8] } : { scale: 1 }}
                            transition={{ duration: 0.35, ease: 'easeOut' }}
                            whileTap={done ? undefined : { scale: 0.85 }}
                            className={`relative flex-shrink-0 h-9 w-9 rounded-full border-[2.5px] flex items-center justify-center transition-colors ${done
                                ? 'bg-red-700 border-red-800 text-[#fde9d0] shadow-[0_0_14px_rgba(185,28,28,0.6)]'
                                : task.is_boss
                                    ? 'border-red-700 text-red-700/0 hover:text-red-700 hover:bg-red-700/10'
                                    : 'border-[#3b2a1a]/55 text-transparent hover:text-[#3b2a1a] hover:bg-[#3b2a1a]/5'
                                }`}
                        >
                            <Check size={18} strokeWidth={4} />
                        </motion.button>
                    )}

                    {/* Info (Click para editar) */}
                    <button
                        type="button"
                        onClick={() => setIsEditOpen(true)}
                        disabled={done}
                        aria-label={`Editar misión: ${task.title}`}
                        className="flex-1 min-w-0 text-left"
                    >
                        <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-[1px] rounded-[3px] border-[1.5px] uppercase tracking-wider -rotate-2 ${inkClass[task.attribute] ?? inkClass.STR}`}>
                                <AttrIcon size={10} strokeWidth={3} />
                                {task.attribute}
                            </span>
                            {task.is_boss && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-[1px] rounded-[3px] bg-red-700 text-[#fde9d0] uppercase tracking-wider rotate-1">
                                    <Crown size={10} strokeWidth={3} /> Jefe
                                </span>
                            )}
                            {repeat && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#6b4f35]">
                                    <Repeat size={10} strokeWidth={3} /> {repeat}
                                </span>
                            )}
                        </div>
                        <h3 className={`font-bold leading-snug transition-colors ${done
                            ? 'text-[#6b4f35]'
                            : task.is_boss ? 'text-red-950 text-lg' : 'text-[#2b1d12]'
                            }`}>
                            <span ref={titleRef} className="relative inline-block max-w-full truncate align-bottom">
                                {task.title}
                                {done && (
                                    <span
                                        aria-hidden
                                        className={`absolute left-0 right-0 top-1/2 h-[2.5px] -translate-y-1/2 rounded-full bg-red-700 ${fx.strike}`}
                                    />
                                )}
                            </span>
                        </h3>
                        {resting && (
                            <p className="text-[11px] font-semibold text-[#6b4f35] mt-0.5">Hoy descansa · vuelve el {WEEKDAY[(restDay ?? 1) - 1]}</p>
                        )}
                    </button>

                    {/* Acciones (Editar / Borrar) */}
                    <div className={`flex gap-0.5 transition-opacity ${done ? 'pointer-events-none opacity-0' : ''}`}>
                        <button
                            onClick={() => setIsEditOpen(true)}
                            aria-label={`Editar misión: ${task.title}`}
                            className="p-2 text-[#6b4f35] hover:text-[#2b1d12] hover:bg-[#3b2a1a]/10 rounded-full transition-colors"
                        >
                            <Pencil size={16} />
                        </button>

                        <button
                            onClick={() => setIsDeleteOpen(true)}
                            aria-label={`Borrar misión: ${task.title}`}
                            className="p-2 text-[#6b4f35] hover:text-red-700 hover:bg-red-700/10 rounded-full transition-colors"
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
                {...(repeat ? {
                    title: '¿Quitar esta diaria?',
                    description: 'Deja de aparecer en el tablón. Lo que ya cumpliste queda en tu historial.',
                } : {})}
            />
        </>
    )
}
