'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Sword, Book, Zap, Brain, Users, Crown, Save, Repeat, CalendarDays, Target } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { tutorial } from '@/lib/tutorial'
import { getSessionUser } from '@/lib/session-user'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { DAY_SHORT, EVERY_DAY } from '@/lib/missions/board'
import type { Task, Attribute } from '@/lib/types'

interface NewTaskModalProps {
    isOpen: boolean
    onClose: () => void
    taskToEdit?: Task // Prop opcional: Si viene, es edición
}

type RepeatMode = 'once' | 'daily' | 'some'

const attributes: { id: Attribute, label: string, icon: typeof Sword, color: string, active: string }[] = [
    { id: 'STR', label: 'Fuerza', icon: Sword, color: 'text-red-500', active: 'border-red-500 bg-red-500/10' },
    { id: 'INT', label: 'Intelecto', icon: Book, color: 'text-blue-500', active: 'border-blue-500 bg-blue-500/10' },
    { id: 'DEX', label: 'Destreza', icon: Zap, color: 'text-yellow-500', active: 'border-yellow-500 bg-yellow-500/10' },
    { id: 'WIS', label: 'Espíritu', icon: Brain, color: 'text-purple-500', active: 'border-purple-500 bg-purple-500/10' },
    { id: 'CHA', label: 'Carisma', icon: Users, color: 'text-pink-500', active: 'border-pink-500 bg-pink-500/10' },
]

const repeatModes: { id: RepeatMode, label: string, icon: typeof Repeat }[] = [
    { id: 'once', label: 'Una vez', icon: Target },
    { id: 'daily', label: 'Todos los días', icon: Repeat },
    { id: 'some', label: 'Algunos días', icon: CalendarDays },
]

function modeOf(days: number[] | null | undefined): RepeatMode {
    if (!days || days.length === 0) return 'once'
    return days.length === 7 ? 'daily' : 'some'
}

export default function NewTaskModal({ isOpen, onClose, taskToEdit }: NewTaskModalProps) {
    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        onClick={onClose} className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[60]"
                    />
                    <motion.div
                        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                        className="fixed bottom-0 left-0 right-0 bg-surface border-t border-white/10 rounded-t-3xl p-6 z-[70] max-h-[90vh] overflow-y-auto"
                    >
                        {/* se arma de nuevo cada vez que se abre: arranca con los datos de la misión */}
                        <TaskForm key={taskToEdit?.id ?? 'new'} taskToEdit={taskToEdit} onClose={onClose} />
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    )
}

function TaskForm({ taskToEdit, onClose }: { taskToEdit?: Task; onClose: () => void }) {
    const [title, setTitle] = useState(taskToEdit?.title ?? '')
    const [attribute, setAttribute] = useState<Attribute>(taskToEdit?.attribute ?? 'STR')
    const [isBoss, setIsBoss] = useState(taskToEdit?.is_boss ?? false)
    const [mode, setMode] = useState<RepeatMode>(modeOf(taskToEdit?.repeat_days))
    const [days, setDays] = useState<number[]>(
        taskToEdit?.repeat_days && taskToEdit.repeat_days.length < 7 ? taskToEdit.repeat_days : [1, 2, 3, 4, 5],
    )
    const [loading, setLoading] = useState(false)

    const supabase = createClient()
    const router = useRouter()

    const toggleDay = (d: number) => setDays(ds => (ds.includes(d) ? ds.filter(x => x !== d) : [...ds, d].sort((a, b) => a - b)))

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!title.trim()) return
        if (mode === 'some' && days.length === 0) {
            toast.error('Elegí al menos un día')
            return
        }
        setLoading(true)
        const repeat_days = mode === 'once' ? null : mode === 'daily' ? EVERY_DAY : days

        const user = await getSessionUser(supabase)

        if (user) {
            let error

            if (taskToEdit) {
                const { error: updateError } = await supabase
                    .from('tasks')
                    .update({ title: title.trim(), attribute, is_boss: isBoss, repeat_days })
                    .eq('id', taskToEdit.id)
                error = updateError
            } else {
                const { error: insertError } = await supabase
                    .from('tasks')
                    .insert({ user_id: user.id, title: title.trim(), attribute, is_boss: isBoss, repeat_days })
                error = insertError
            }

            if (error) {
                toast.error('Error al guardar la misión')
            } else {
                toast.success(taskToEdit ? 'Misión actualizada' : repeat_days ? 'Diaria clavada en el tablón' : 'Misión aceptada')
                if (!taskToEdit) tutorial.complete(2)
                router.refresh()
                onClose()
            }
        }
        setLoading(false)
    }

    return (
        <>
            <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-white">
                    {taskToEdit ? 'Editar Misión' : 'Nueva Misión'}
                </h2>
                <button onClick={onClose} aria-label="Cerrar" className="p-2 bg-white/5 rounded-full text-text-secondary">
                    <X size={20} />
                </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
                {/* Título */}
                <div className="space-y-2">
                    <label htmlFor="task-title" className="text-xs uppercase tracking-wider text-text-secondary font-bold">Objetivo</label>
                    <input
                        id="task-title"
                        autoFocus
                        type="text"
                        value={title}
                        maxLength={80}
                        placeholder="Ej: Leer 10 páginas"
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full p-4 bg-background border border-white/10 rounded-xl text-white placeholder:text-text-secondary/60 focus:outline-none focus:border-primary transition-colors"
                    />
                </div>

                {/* Se repite */}
                <div className="space-y-2">
                    <span className="text-xs uppercase tracking-wider text-text-secondary font-bold">Se repite</span>
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Se repite">
                        {repeatModes.map(m => (
                            <button
                                key={m.id}
                                type="button"
                                role="radio"
                                aria-checked={mode === m.id}
                                onClick={() => setMode(m.id)}
                                className={`flex flex-col items-center justify-center gap-1 p-3 rounded-xl border transition-all ${mode === m.id
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-transparent bg-background text-text-secondary opacity-70 hover:opacity-100'
                                    }`}
                            >
                                <m.icon size={20} />
                                <span className="text-[11px] font-bold leading-tight text-center">{m.label}</span>
                            </button>
                        ))}
                    </div>
                    <AnimatePresence initial={false}>
                        {mode === 'some' && (
                            <motion.div
                                initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden"
                            >
                                <div className="flex justify-between gap-1.5 pt-2">
                                    {DAY_SHORT.map((label, i) => {
                                        const d = i + 1
                                        const on = days.includes(d)
                                        return (
                                            <button
                                                key={d}
                                                type="button"
                                                aria-pressed={on}
                                                aria-label={['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][i]}
                                                onClick={() => toggleDay(d)}
                                                className={`h-10 flex-1 rounded-full text-sm font-black transition-all active:scale-90 ${on
                                                    ? 'bg-primary text-background shadow-[0_0_12px_rgba(245,158,11,0.45)]'
                                                    : 'bg-background text-text-secondary border border-white/10'
                                                    }`}
                                            >
                                                {label}
                                            </button>
                                        )
                                    })}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                    {mode !== 'once' && (
                        <p className="text-xs text-text-secondary">Al cumplirla vuelve sola al tablón {mode === 'daily' ? 'al día siguiente' : 'el próximo día elegido'}.</p>
                    )}
                </div>

                {/* Atributos */}
                <div className="space-y-2">
                    <span className="text-xs uppercase tracking-wider text-text-secondary font-bold">Atributo</span>
                    <div className="grid grid-cols-3 gap-2">
                        {attributes.map((attr) => (
                            <button
                                key={attr.id}
                                type="button"
                                aria-pressed={attribute === attr.id}
                                onClick={() => setAttribute(attr.id)}
                                className={`flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${attribute === attr.id
                                    ? attr.active
                                    : 'border-transparent bg-background opacity-60 hover:opacity-100'
                                    }`}
                            >
                                <attr.icon size={24} className={`mb-1 ${attr.color}`} />
                                <span className="text-[10px] font-bold text-text-secondary">{attr.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Boss Switch */}
                <button
                    type="button"
                    role="switch"
                    aria-checked={isBoss}
                    onClick={() => setIsBoss(!isBoss)}
                    className={`w-full flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-all text-left ${isBoss ? 'bg-red-500/20 border-red-500' : 'bg-background border-white/5'
                        }`}
                >
                    <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${isBoss ? 'bg-red-500 text-white' : 'bg-white/5 text-text-secondary'}`}>
                            <Crown size={24} />
                        </div>
                        <div>
                            <p className={`font-bold ${isBoss ? 'text-red-400' : 'text-text-primary'}`}>Es un JEFE</p>
                            <p className="text-xs text-text-secondary">Una batalla grande: más XP y oro</p>
                        </div>
                    </div>
                </button>

                <button
                    disabled={loading}
                    type="submit"
                    className="w-full py-4 bg-primary text-background font-black uppercase tracking-widest rounded-xl hover:bg-primary/90 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                    <Save size={18} />
                    {loading ? 'Guardando...' : taskToEdit ? 'Guardar cambios' : 'Clavar en el tablón'}
                </button>
            </form>
        </>
    )
}
