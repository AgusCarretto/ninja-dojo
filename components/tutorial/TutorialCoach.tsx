'use client'
// Globito guía del tutorial: señala el botón real de cada paso y, si está en otra pantalla,
// señala la pestaña de abajo que lleva ahí. "Saltar tutorial" siempre visible.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { createClient } from '@/lib/supabase'
import { tutorial, TUTORIAL_DONE } from '@/lib/tutorial'
import { getSessionUser } from '@/lib/session-user'
import { celebrate } from '@/lib/celebrate'
import { toast } from 'sonner'

interface StepDef {
    route: string
    target: string
    text: string
    button?: string
    nav: string          // pestaña que lleva a la pantalla del paso
    navText: string
    fallback?: string    // si el objetivo no está en pantalla (ej. modo decorar abierto)
}

const STEPS: Record<number, StepDef> = {
    1: { route: '/', target: 'island', text: 'Esta es tu isla. Crece con tu constancia: cada día de racha suma algo nuevo.', button: '¡Vamos!', nav: 'nav-home', navText: 'Volvé a tu isla para empezar' },
    2: { route: '/missions', target: 'new-task', text: 'Creá tu primera misión', nav: 'nav-missions', navText: 'Tocá Misiones para crear tu primera misión' },
    3: { route: '/missions', target: 'task-check', text: 'Completala para ganar monedas', nav: 'nav-missions', navText: 'Volvé a Misiones para completarla' },
    4: { route: '/', target: 'island', text: '¡Tu isla empezó a crecer! Te regalo 100 monedas para tu primer objeto.', button: 'Recibir regalo', nav: 'nav-home', navText: 'Volvé a tu isla: algo apareció 👀' },
    5: { route: '/shop', target: 'buy-decor', text: 'Elegí tu primer objeto y comprálo', nav: 'nav-shop', navText: 'Tocá Shop para comprar tu primer objeto' },
    6: { route: '/', target: 'decorate', text: 'Tocá Decorar y ponelo donde quieras', nav: 'nav-home', navText: 'Volvé a tu isla para ponerlo', fallback: 'Elegí el objeto abajo, movelo y tocá Colocar' },
    7: { route: '/', target: 'neighbor', text: 'Ahora visitá la isla de un vecino', nav: 'nav-home', navText: 'Volvé a tu isla: abajo están tus vecinos' },
}

const HIDDEN_ON = ['/login', '/demo']

interface Box { top: number; left: number; width: number; height: number }
const same = (a: Box | null, b: Box | null) =>
    a === b || (!!a && !!b && Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1)

export default function TutorialCoach() {
    const pathname = usePathname()
    const router = useRouter()
    const { userId, step } = useSyncExternalStore(tutorial.subscribe, tutorial.get, tutorial.get)
    const [box, setBox] = useState<Box | null>(null)
    const [busy, setBusy] = useState(false)
    const scrolled = useRef<number | null>(null)

    const hidden = HIDDEN_ON.some(p => pathname.startsWith(p))
    const current = step !== null && step < TUTORIAL_DONE ? step + 1 : null
    const def = current ? STEPS[current] : null
    const here = !!def && pathname === def.route
    const targetName = def ? (here ? def.target : def.nav) : null

    // cargar en qué paso va (una vez por sesión de usuario)
    useEffect(() => {
        if (hidden || userId) return
        let cancelled = false
        const supabase = createClient()
        void (async () => {
            const user = await getSessionUser(supabase)
            if (!user || cancelled) return
            const { data } = await supabase.from('profiles').select('tutorial_step').eq('id', user.id).single()
            if (!cancelled && data) tutorial.load(user.id, data.tutorial_step ?? 0)
        })()
        return () => { cancelled = true }
    }, [hidden, userId, pathname])

    // seguir la posición del elemento señalado
    useEffect(() => {
        if (!targetName || hidden) return
        const tick = () => {
            const el = document.querySelector(`[data-tutorial="${targetName}"]`)
            const r = el?.getBoundingClientRect()
            const next = r && r.width > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null
            setBox(prev => (same(prev, next) ? prev : next))
            if (el && current === 7 && here && scrolled.current !== current) {
                scrolled.current = current
                el.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
        }
        tick()
        const id = window.setInterval(tick, 250)
        return () => window.clearInterval(id)
    }, [targetName, hidden, current, here])

    // sin vecinos para visitar: el último paso se da por hecho
    useEffect(() => {
        if (current !== 7 || !here) return
        const t = window.setTimeout(() => {
            if (!document.querySelector('[data-tutorial="neighbor"]')) tutorial.complete(7)
        }, 3000)
        return () => window.clearTimeout(t)
    }, [current, here])

    if (hidden || !def || !current) return null

    const onButton = async () => {
        if (current === 1) { tutorial.complete(1); return }
        if (current === 4) {
            setBusy(true)
            try {
                const { data, error } = await createClient().rpc('claim_welcome_gift')
                if (error) throw error
                if (data?.granted) {
                    celebrate.coins({ amount: 100, from: { x: window.innerWidth / 2, y: window.innerHeight * 0.45 }, label: 'Regalo de bienvenida' })
                }
                tutorial.complete(4)
                router.refresh()
            } catch {
                toast.error('No se pudo entregar el regalo. Probá de nuevo en un momento.')
            } finally {
                setBusy(false)
            }
        }
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 390
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844
    const width = Math.min(300, vw - 24)
    const text = here ? (box ? def.text : def.fallback ?? def.text) : def.navText
    const big = !!box && box.height > vh * 0.4

    // dónde va el globito: dentro (objetivo grande), arriba o abajo del objetivo
    let top = 80
    let arrow: 'up' | 'down' | null = null
    if (box && big) {
        top = Math.min(box.top + box.height * 0.58, vh - 220)
    } else if (box) {
        const below = box.top + box.height / 2 < vh / 2
        top = below ? box.top + box.height + 14 : box.top - 14 - 128
        arrow = below ? 'up' : 'down'
    }
    top = Math.max(12, Math.min(top, vh - 210))
    const cx = box ? box.left + box.width / 2 : vw / 2
    const left = Math.max(12, Math.min(cx - width / 2, vw - width - 12))
    const arrowX = Math.max(18, Math.min(cx - left, width - 18))

    return (
        <div className="pointer-events-none fixed inset-0 z-[95]">
            {box && !big && (
                <div
                    className="absolute rounded-2xl border-2 border-amber-300 shadow-[0_0_0_4px_rgba(251,191,36,0.25),0_0_30px_rgba(251,191,36,0.5)] animate-pulse"
                    style={{ top: box.top - 6, left: box.left - 6, width: box.width + 12, height: box.height + 12 }}
                />
            )}
            <AnimatePresence mode="wait">
                <motion.div
                    key={`${current}-${here}`}
                    initial={{ opacity: 0, y: 10, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="pointer-events-auto absolute rounded-2xl border border-amber-400/50 bg-zinc-950/95 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.7)] backdrop-blur-md"
                    style={{ top, left, width }}
                >
                    {arrow && (
                        <span
                            className={`absolute h-3 w-3 rotate-45 border-amber-400/50 bg-zinc-950 ${arrow === 'up' ? '-top-1.5 border-l border-t' : '-bottom-1.5 border-b border-r'}`}
                            style={{ left: arrowX - 6 }}
                        />
                    )}
                    <div className="mb-1 flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">Paso {current} de 7</span>
                        <button onClick={() => tutorial.skip()} className="text-[11px] font-bold text-white/40 hover:text-white/70">
                            Saltar tutorial
                        </button>
                    </div>
                    <p className="text-sm font-bold leading-snug text-white">{text}</p>
                    {here && def.button && (
                        <button
                            onClick={onButton}
                            disabled={busy}
                            className="mt-3 w-full rounded-xl bg-gradient-to-r from-amber-300 to-orange-500 py-2.5 text-sm font-black text-black active:scale-[0.98] disabled:opacity-60"
                        >
                            {busy ? '…' : def.button}
                        </button>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
