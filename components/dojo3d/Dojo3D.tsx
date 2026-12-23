'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import useSound from 'use-sound'
import { useSoundContext } from '@/components/ui/SoundContext'
import DojoBackground from '@/components/dojo/DojoBackground'
import StreakFlame from '@/components/dojo/StreakFlame'
import { getFlamePalette, getTheme } from './theme'

// three.js solo en el cliente y en un bundle aparte
const DojoScene = dynamic(() => import('./DojoScene'), {
    ssr: false,
    loading: () => <SceneLoading />,
})

function SceneLoading() {
    return (
        <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-10 h-10 rounded-full border-2 border-white/10 border-t-orange-400 animate-spin" />
        </div>
    )
}

let webglCache: boolean | null = null
function hasWebGL(): boolean {
    if (webglCache !== null) return webglCache
    try {
        const c = document.createElement('canvas')
        webglCache = !!(c.getContext('webgl2') || c.getContext('webgl'))
    } catch {
        webglCache = false
    }
    return webglCache
}
const noopSubscribe = () => () => {}

// 'checking' en el servidor, el resultado real en el cliente (sin desajuste de hidratación)
function useWebGLSupport(): 'checking' | 'webgl' | 'none' {
    return useSyncExternalStore(
        noopSubscribe,
        () => (hasWebGL() ? 'webgl' : 'none'),
        () => 'checking',
    )
}

// Cuenta animada desde el valor mostrado actual hasta el nuevo
function useCountUp(target: number) {
    const [value, setValue] = useState(0)
    const current = useRef(0)
    useEffect(() => {
        let raf = 0
        const from = current.current
        const start = performance.now()
        const duration = Math.min(400 + Math.abs(target - from) * 25, 1200)
        const tick = (now: number) => {
            const p = Math.min((now - start) / duration, 1)
            const v = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3)))
            current.current = v
            setValue(v)
            if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [target])
    return value
}

export interface Dojo3DProps {
    streak: number
    backgroundId?: string
    fireColorId?: string
    showCounter?: boolean
    showPlaceName?: boolean
    showHint?: boolean
    className?: string
}

export default function Dojo3D({ streak, backgroundId, fireColorId, showCounter = true, showPlaceName = true, showHint = true, className = '' }: Dojo3DProps) {
    const support = useWebGLSupport()
    const [active, setActive] = useState(true)
    const [hintVisible, setHintVisible] = useState(true)
    const [pulse, setPulse] = useState(0)
    const [ready, setReady] = useState(false)
    const wrapper = useRef<HTMLDivElement>(null)
    const { isMuted } = useSoundContext()
    const [playWhoosh] = useSound('/sounds/shwing.mp3', { volume: 0.35, soundEnabled: !isMuted })
    const [playGong] = useSound('/sounds/gong.mp3', { volume: 0.25, soundEnabled: !isMuted })

    const { name: placeName, variant } = getTheme(backgroundId)
    const palette = getFlamePalette(streak, fireColorId)
    const displayStreak = useCountUp(streak)

    // Pausa el render cuando el dojo no está en pantalla (batería)
    useEffect(() => {
        const el = wrapper.current
        if (!el) return
        const io = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), { threshold: 0.05 })
        io.observe(el)
        const onVis = () => setActive(!document.hidden && el.getBoundingClientRect().bottom > 0)
        document.addEventListener('visibilitychange', onVis)
        return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis) }
    }, [])

    const handleFireTap = () => {
        playWhoosh()
        setHintVisible(false)
        setPulse(p => p + 1)
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(15)
    }

    const handleNinjaTap = () => {
        playGong()
        setHintVisible(false)
    }

    return (
        <div ref={wrapper} className={`relative w-full h-full overflow-hidden bg-zinc-950 ${className}`}>
            {support === 'webgl' && (
                <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
                    <DojoScene
                        streak={streak}
                        backgroundId={backgroundId}
                        fireColorId={fireColorId}
                        active={active}
                        onFireTap={handleFireTap}
                        onNinjaTap={handleNinjaTap}
                        onReady={() => setReady(true)}
                    />
                </div>
            )}

            {/* Primera carga: bajar three.js y compilar shaders puede tardar en el celu */}
            {(support === 'checking' || (support === 'webgl' && !ready)) && <SceneLoading />}

            {support === 'none' && (
                // Sin WebGL: el dojo 2D de siempre
                <div className="absolute inset-0 flex items-center justify-center">
                    <DojoBackground variant={variant} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/40" />
                    <div className="relative">
                        <StreakFlame streak={streak} fireColorId={fireColorId} />
                    </div>
                </div>
            )}

            {/* viñeta para que el HUD se lea sobre cualquier cielo */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/30 to-transparent" />

            {showPlaceName && (
                <div className="pointer-events-none absolute top-4 left-4">
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/60 bg-black/40 px-3 py-1 rounded-full backdrop-blur-md border border-white/10">
                        {placeName}
                    </span>
                </div>
            )}

            {support === 'webgl' && showCounter && (
                <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center">
                    <div
                        key={pulse}
                        className="flex items-baseline gap-2 animate-[streakPop_0.5s_ease-out]"
                    >
                        <span
                            className="text-6xl font-black tabular-nums text-white"
                            style={{ textShadow: `0 0 24px ${palette.light}aa, 0 4px 12px rgba(0,0,0,0.9)` }}
                        >
                            {displayStreak}
                        </span>
                    </div>
                    <p className="text-[11px] font-bold text-white/85 uppercase tracking-[0.25em] -mt-1">
                        {streak === 1 ? 'Día de racha' : 'Días de racha'}
                    </p>
                    <span
                        className="mt-2 text-[10px] font-black uppercase tracking-[0.2em] px-2.5 py-0.5 rounded-full border"
                        style={{ color: palette.mid, borderColor: `${palette.mid}55`, background: `${palette.outer}22` }}
                    >
                        {streak > 0 ? `Llama ${palette.name}` : 'Fuego apagado'}
                    </span>
                </div>
            )}

            {support === 'webgl' && showHint && hintVisible && (
                <div className="pointer-events-none absolute top-12 left-4 text-[10px] font-bold uppercase tracking-widest text-white/50 bg-black/30 px-3 py-1 rounded-full backdrop-blur-md animate-pulse">
                    Tocá el fuego · Deslizá para girar
                </div>
            )}
        </div>
    )
}
