'use client'

import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Sword, Book, Zap, Brain, Users, Layers, ChevronDown, Check, Plus, Repeat, Pencil, Trash2 } from 'lucide-react'
import TaskItem, { type CompleteTaskResult } from './TaskItem'
import NewTaskModal from './NewTaskModal'
import DeleteAlert from './DeleteAlert'
import DayProgress from '@/components/missions/DayProgress'
import { createClient } from '@/lib/supabase'
import { getSessionUser } from '@/lib/session-user'
import { tutorial } from '@/lib/tutorial'
import { boardFor, nextDay, tiltFor, EVERY_DAY, TEMPLATES, type DoneRow, type Template } from '@/lib/missions/board'
import { useLocalDay } from '@/lib/missions/use-local-day'
import type { Task } from '@/lib/types'

type FilterType = 'ALL' | 'STR' | 'INT' | 'DEX' | 'WIS' | 'CHA'

// clases fijas por filtro (Tailwind no ve las que se arman con texto)
const filters: { id: FilterType; label: string; icon: typeof Layers; on: string }[] = [
    { id: 'ALL', label: 'Todas', icon: Layers, on: 'bg-amber-100 text-[#2b1d12] border-amber-200' },
    { id: 'STR', label: 'Fuerza', icon: Sword, on: 'bg-red-500/25 text-red-200 border-red-400/70' },
    { id: 'INT', label: 'Intelecto', icon: Book, on: 'bg-blue-500/25 text-blue-200 border-blue-400/70' },
    { id: 'DEX', label: 'Destreza', icon: Zap, on: 'bg-yellow-500/25 text-yellow-100 border-yellow-400/70' },
    { id: 'WIS', label: 'Espíritu', icon: Brain, on: 'bg-purple-500/25 text-purple-200 border-purple-400/70' },
    { id: 'CHA', label: 'Carisma', icon: Users, on: 'bg-pink-500/25 text-pink-200 border-pink-400/70' },
]

// madera: tablas horizontales con veta, marco oscuro
const WOOD = [
    'repeating-linear-gradient(180deg, transparent 0 138px, rgba(0,0,0,0.38) 138px 140px, rgba(255,210,150,0.06) 140px 141px)',
    'repeating-linear-gradient(90deg, rgba(255,255,255,0.022) 0 1px, transparent 1px 7px, rgba(0,0,0,0.04) 7px 9px, transparent 9px 15px)',
    'radial-gradient(140% 90% at 30% 0%, #7a4e2d 0%, #5d3a20 55%, #432815 100%)',
].join(', ')

interface MissionBoardProps {
    initialTasks: Task[]          // abiertas (de una vez y diarias)
    doneTasks?: Task[]            // cumplidas recientes (el tablón elige las de hoy)
    petIcon?: string | null
    /** Solo para las demos */
    completeTask?: (taskId: string) => Promise<CompleteTaskResult | null>
    onTemplate?: (t: Template) => Promise<void>
}

export default function MissionBoard({ initialTasks, doneTasks = [], petIcon, completeTask, onTemplate }: MissionBoardProps) {
    const [filter, setFilter] = useState<FilterType>('ALL')
    const today = useLocalDay()
    const board = useMemo(() => (today ? boardFor(initialTasks, doneTasks, today) : null), [initialTasks, doneTasks, today])

    // en el servidor no se sabe qué día es para quien mira: un esqueleto del tablón
    if (!board || !today) return <BoardSkeleton />

    const match = (t: Task) => filter === 'ALL' || t.attribute === filter
    const pending = board.pending.filter(match)
    const later = board.later.filter(match)
    const nothingAtAll = board.pending.length + board.later.length + board.doneToday.length === 0

    return (
        <div className="w-full">
            <DayProgress today={today} {...board.progress} petIcon={petIcon} />

            {/* Filtros: etiquetas de madera */}
            {!nothingAtAll && (
                <div className="flex gap-2 overflow-x-auto pb-4 mb-1 no-scrollbar px-1">
                    {filters.map((f) => {
                        const isActive = filter === f.id
                        return (
                            <button
                                key={f.id}
                                onClick={() => setFilter(f.id)}
                                aria-pressed={isActive}
                                className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all whitespace-nowrap active:scale-95 ${isActive
                                    ? f.on
                                    : 'bg-surface border-white/5 text-text-secondary hover:bg-white/5'
                                    }`}
                            >
                                <f.icon size={14} />
                                <span className="text-xs font-bold uppercase tracking-wider">{f.label}</span>
                            </button>
                        )
                    })}
                </div>
            )}

            {/* El tablón */}
            <div
                className="relative rounded-2xl border-[6px] border-[#25160b] px-3 pt-4 pb-2"
                style={{ background: WOOD, boxShadow: 'inset 0 0 0 1px rgba(255,210,150,0.08), inset 0 10px 30px -10px rgba(0,0,0,0.6), 0 18px 40px -18px rgba(0,0,0,0.9)' }}
            >
                {/* clavos de las esquinas */}
                {['left-2 top-2', 'right-2 top-2', 'left-2 bottom-2', 'right-2 bottom-2'].map(pos => (
                    <span key={pos} aria-hidden className={`absolute ${pos} h-1.5 w-1.5 rounded-full bg-[#1a0f07] shadow-[0_1px_0_rgba(255,210,150,0.2)]`} />
                ))}

                <BoardLabel>Para hoy{pending.length > 0 ? ` · ${pending.length}` : ''}</BoardLabel>

                <AnimatePresence mode="popLayout">
                    {pending.map(task => (
                        <TaskItem key={task.id} task={task} tilt={tiltFor(task.id)} completeTask={completeTask} />
                    ))}
                </AnimatePresence>

                {pending.length === 0 && (
                    nothingAtAll
                        ? <Templates onTemplate={onTemplate} />
                        : <EmptyToday allDone={board.progress.complete} filtered={filter !== 'ALL' && board.pending.length > 0} />
                )}

                {board.doneToday.length > 0 && (
                    <Fold title={`Hechas hoy · ${board.doneToday.length}`}>
                        <ul className="space-y-1.5">
                            {board.doneToday.map(row => <DoneItem key={row.task.id} row={row} />)}
                        </ul>
                    </Fold>
                )}

                {later.length > 0 && (
                    <Fold title={`Otros días · ${later.length}`}>
                        {later.map(task => (
                            <TaskItem key={task.id} task={task} tilt={tiltFor(task.id)} restDay={nextDay(task.repeat_days, today)} />
                        ))}
                    </Fold>
                )}
            </div>
        </div>
    )
}

// Una cumplida de hoy. Si es de una diaria, la diaria se puede editar o quitar desde acá
// (hasta mañana no está en "Para hoy")
function DoneItem({ row }: { row: DoneRow }) {
    const [editing, setEditing] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const router = useRouter()
    const supabase = createClient()
    const { task, daily } = row

    const remove = async () => {
        if (!daily) return
        const { error } = await supabase.from('tasks').delete().eq('id', daily.id)
        if (error) toast.error('No se pudo quitar la diaria')
        else {
            toast.info('Diaria quitada del tablón')
            router.refresh()
        }
    }

    return (
        <li className="flex items-center gap-2.5 rounded-lg bg-[#24160b]/90 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,210,150,0.06)]">
            <span className="flex h-6 w-6 flex-shrink-0 -rotate-6 items-center justify-center rounded bg-red-700 text-[#fde9d0]">
                <Check size={14} strokeWidth={4} />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-amber-100/70">
                <span className="relative">
                    {task.title}
                    <span aria-hidden className="absolute left-0 right-0 top-1/2 h-[1.5px] bg-red-500/70" />
                </span>
            </span>
            {daily && (
                <>
                    <Repeat size={12} className="flex-shrink-0 text-amber-200/50" aria-hidden />
                    <button type="button" onClick={() => setEditing(true)} aria-label={`Editar diaria: ${daily.title}`} className="p-1.5 rounded-full text-amber-100/60 hover:text-amber-100 hover:bg-white/5">
                        <Pencil size={14} />
                    </button>
                    <button type="button" onClick={() => setDeleting(true)} aria-label={`Quitar diaria: ${daily.title}`} className="p-1.5 rounded-full text-amber-100/60 hover:text-red-400 hover:bg-red-500/10">
                        <Trash2 size={14} />
                    </button>
                    <NewTaskModal isOpen={editing} onClose={() => setEditing(false)} taskToEdit={daily} />
                    <DeleteAlert
                        isOpen={deleting}
                        onClose={() => setDeleting(false)}
                        onConfirm={remove}
                        title="¿Quitar esta diaria?"
                        description="Deja de aparecer en el tablón. Lo que ya cumpliste queda en tu historial."
                    />
                </>
            )}
        </li>
    )
}

function BoardLabel({ children }: { children: React.ReactNode }) {
    return (
        <div className="mb-3 flex justify-center">
            <span
                className="rounded-md px-3 py-1 text-[11px] font-black uppercase tracking-[0.22em] text-amber-100/90"
                style={{ background: 'linear-gradient(180deg, #2f1d0f, #22140a)', boxShadow: 'inset 0 1px 0 rgba(255,210,150,0.15), 0 2px 4px rgba(0,0,0,0.5)' }}
            >
                {children}
            </span>
        </div>
    )
}

function Fold({ title, children }: { title: string; children: React.ReactNode }) {
    const [open, setOpen] = useState(false)
    return (
        <div className="mt-2 mb-2">
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                aria-expanded={open}
                className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-black uppercase tracking-[0.18em] text-amber-100/75 hover:bg-black/15"
            >
                {title}
                <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="pt-2">{children}</div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

function EmptyToday({ allDone, filtered }: { allDone: boolean; filtered: boolean }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center py-8 text-center"
        >
            <div className="text-4xl mb-2">{filtered ? '🍃' : allDone ? '🏯' : '🌙'}</div>
            <p className="text-sm font-bold text-amber-100/90">
                {filtered ? 'No hay misiones de este tipo para hoy.' : allDone ? 'Cumpliste todo lo de hoy.' : 'Hoy no toca ninguna misión.'}
            </p>
            {!filtered && (
                <p className="text-xs text-amber-100/55 mt-1 max-w-[16rem]">
                    {allDone ? 'Descansá, guerrero. Tus diarias vuelven mañana.' : 'Descansá o clavá una nueva con el +.'}
                </p>
            )}
        </motion.div>
    )
}

// Para el que arranca: diarias de un toque
function Templates({ onTemplate }: { onTemplate?: (t: Template) => Promise<void> }) {
    const [busy, setBusy] = useState<string | null>(null)
    const router = useRouter()
    const supabase = createClient()

    const add = async (t: Template) => {
        if (busy) return
        setBusy(t.title)
        try {
            if (onTemplate) {
                await onTemplate(t)
            } else {
                const user = await getSessionUser(supabase)
                if (!user) return
                const { error } = await supabase.from('tasks').insert({
                    user_id: user.id, title: t.title, attribute: t.attribute, is_boss: false, repeat_days: EVERY_DAY,
                })
                if (error) throw error
                router.refresh()
            }
            tutorial.complete(2)
            toast.success('Diaria clavada en el tablón', { icon: t.icon })
        } catch {
            toast.error('No se pudo agregar la misión')
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="pb-4 pt-1">
            <p className="text-center text-sm font-bold text-amber-100/90">Tu tablón está vacío</p>
            <p className="text-center text-xs text-amber-100/55 mt-1 mb-4">Tocá una para empezar: se repite todos los días.</p>
            <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map(t => (
                    <button
                        key={t.title}
                        type="button"
                        onClick={() => add(t)}
                        disabled={busy !== null}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-[#2b1d12] transition-transform active:scale-95 disabled:opacity-60"
                        style={{ background: 'linear-gradient(180deg, #f5e8cb, #e7d3a6)', boxShadow: '0 4px 8px -4px rgba(0,0,0,0.6)' }}
                    >
                        <span className="text-xl leading-none">{t.icon}</span>
                        <span className="min-w-0 flex-1 text-[12px] font-bold leading-tight">{busy === t.title ? 'Clavando…' : t.title}</span>
                        <Plus size={14} className="flex-shrink-0 opacity-60" />
                    </button>
                ))}
            </div>
        </div>
    )
}

function BoardSkeleton() {
    return (
        <div className="w-full animate-pulse" aria-hidden>
            <div className="mb-5 h-[92px] rounded-2xl bg-[#462c18]/60" />
            <div className="h-10 mb-4 rounded-full bg-surface w-3/4" />
            <div className="rounded-2xl border-[6px] border-[#25160b] bg-[#4f321c]/70 p-3 space-y-4">
                {[0, 1, 2].map(i => <div key={i} className="h-[72px] rounded-[10px] bg-[#efdfba]/25" />)}
            </div>
        </div>
    )
}
