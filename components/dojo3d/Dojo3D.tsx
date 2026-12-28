'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import useSound from 'use-sound'
import { useSoundContext } from '@/components/ui/SoundContext'
import DojoBackground from '@/components/dojo/DojoBackground'
import StreakFlame from '@/components/dojo/StreakFlame'
import { getFlamePalette, getTheme } from './theme'
import { Camera, Flame, Hammer } from 'lucide-react'
import { toast } from 'sonner'
import PostcardSheet, { type PostcardInfo } from '@/components/dojo/PostcardSheet'
import { captureStore } from './capture-store'
import { sfx } from '@/lib/sfx'
import { cameraStore } from './camera-store'
import type { IslandItem } from '@/lib/constants/decor'
import { ISLAND_LADDER, lockLabel, type IslandProgress, type SlotId } from '@/lib/island/progress'
import { zoneById, zoneLockLabel, type ZoneId } from '@/lib/island/zones'
import EditorHud, { type IslandEditorCallbacks } from './editor/EditorHud'
import { revealStore } from './zones/reveal-store'
import type { DayPhase } from './day-cycle'
import EventBanner from './EventBanner'
import { activeEvents, type EventId } from '@/lib/events/seasons'
import { giftMessage, type PendingGift } from '@/lib/gifts'
import { DECOR_BY_ID } from '@/lib/constants/decor'
import DecorIcon from './editor/DecorIcon'

export type { IslandEditorCallbacks }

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
    decor?: IslandItem[]                 // objetos de la isla (se dibujan los colocados)
    editor?: IslandEditorCallbacks       // si viene, se puede decorar (solo el dueño)
    startEditing?: boolean               // abrir directo en modo decorar (?decorar=1)
    progress?: IslandProgress            // progreso del dueño; sin dato = isla completa (landing)
    ownerId?: string                     // dueño de la isla (recordar piezas vistas)
    celebrate?: boolean                  // isla propia: las piezas nuevas caen del cielo
    celebrateFirstLoad?: boolean         // tutorial: celebrar también en la primera visita
    progressKnown?: boolean              // false si el progreso no se pudo cargar
    zonesSeen?: number | null            // última zona festejada (null = sin escenas de zona)
    onZoneSeen?: (level: number) => void // terminó la escena de una zona
    holdCelebrations?: boolean           // otro festejo en pantalla: las escenas esperan
    phase?: DayPhase                     // fuerza la fase del día (demo)
    postcard?: PostcardInfo              // dojo propio: botón para sacar la postal
    events?: EventId[]                   // fuerza los eventos de temporada (demo)
    gift?: PendingGift | null            // regalo de un aliado sin abrir (cae una caja)
    onGiftOpened?: (id: string) => void  // se abrió la caja de ese regalo
    pet?: string                         // mascota equipada (equipped.pet)
}

export default function Dojo3D({ streak, backgroundId, fireColorId, showCounter = true, showPlaceName = true, showHint = true, className = '', decor, editor, startEditing = false, progress, ownerId, celebrate = false, celebrateFirstLoad = false, progressKnown = true, zonesSeen = null, onZoneSeen, holdCelebrations = false, phase, postcard, events, gift = null, onGiftOpened, pet }: Dojo3DProps) {
    // eventos de hoy (hora UTC−3); cambian a medianoche, alcanza con mirarlos al entrar
    const [today] = useState(() => { const now = new Date(); return { now, events: activeEvents(now) } })
    const shownEvents = events ?? today.events
    const reveal = useSyncExternalStore(revealStore.subscribe, revealStore.getSnapshot, revealStore.getServerSnapshot)
    const bannerZone = reveal.banner ? zoneById(reveal.banner) : null
    const [editing, setEditing] = useState(!!editor && startEditing)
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

    // Decorando: pantalla completa, sin scroll de la página y sin las barras de la app
    // (quedan en otra capa y tapaban el botón Listo y el panel de abajo)
    useEffect(() => {
        if (!editing) return
        const root = document.documentElement
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        root.dataset.decorating = '1'
        return () => {
            document.body.style.overflow = prev
            delete root.dataset.decorating
        }
    }, [editing])

    const storedCount = decor ? decor.filter(i => !i.placed).length : 0

    const handleFireTap = () => {
        playWhoosh()
        setHintVisible(false)
        setPulse(p => p + 1)
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(15)
    }

    // Piedrita de una pieza no ganada: pastilla con el requisito por un momento
    const [lockMsg, setLockMsg] = useState<{ text: string; n: number } | null>(null)
    const lockTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    useEffect(() => () => clearTimeout(lockTimer.current), [])
    const showLock = (text: string) => {
        setHintVisible(false)
        setLockMsg(m => ({ text, n: (m?.n ?? 0) + 1 }))
        clearTimeout(lockTimer.current)
        lockTimer.current = setTimeout(() => setLockMsg(null), 2200)
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(10)
    }
    const handleSlotTap = (id: SlotId) => {
        const def = ISLAND_LADDER.find(s => s.id === id)
        if (def) showLock(lockLabel(def))
    }
    const handleZoneTap = (id: ZoneId) => showLock(zoneLockLabel(zoneById(id)))

    // Postal: la escena saca la foto en el próximo cuadro y se abre la hoja para compartir
    const [shot, setShot] = useState<string | null>(null)
    const [shooting, setShooting] = useState(false)
    const takePhoto = async () => {
        if (!postcard || shooting) return
        setShooting(true)
        setHintVisible(false)
        sfx.tick()
        try {
            setShot(await captureStore.request(postcard.level))
            sfx.chime()
        } catch (err) {
            console.error('postal', err)
            toast.error('No se pudo sacar la foto')
        } finally {
            setShooting(false)
        }
    }
    const closeShot = useCallback(() => setShot(null), [])

    // Regalo: la caja cae cuando no hay otra escena; al abrirla sale la tarjeta y hasta
    // cerrarla no cae la siguiente
    const [giftCard, setGiftCard] = useState<PendingGift | null>(null)
    const giftDropping = !!gift && !giftCard && support === 'webgl' && ready && !editing && !reveal.running && !holdCelebrations
    const handleGiftOpen = () => {
        if (!gift) return
        setGiftCard(gift)
        setHintVisible(false)
        onGiftOpened?.(gift.id)
    }
    const giftItem = giftCard ? DECOR_BY_ID[giftCard.itemId] : undefined
    // el aviso sale cuando la caja ya cayó (si la escena la hace esperar, no se avisa antes)
    const [giftLanded, setGiftLanded] = useState<string | null>(null)
    const handleGiftLand = () => { if (gift) setGiftLanded(gift.id) }

    const handleNinjaTap = () => {
        playGong()
        setHintVisible(false)
    }

    return (
        <div ref={wrapper} className={`relative w-full h-full overflow-hidden bg-zinc-950 ${className}`}>
            {support === 'webgl' && (
                <div className={`${editing ? 'fixed inset-x-0 top-0 h-[100dvh] z-[70] bg-zinc-950' : 'absolute inset-0'} transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
                    <DojoScene
                        streak={streak}
                        backgroundId={backgroundId}
                        fireColorId={fireColorId}
                        active={active}
                        onFireTap={handleFireTap}
                        onNinjaTap={handleNinjaTap}
                        onReady={() => setReady(true)}
                        decor={decor}
                        editing={editing}
                        progress={progress}
                        onSlotTap={progress ? handleSlotTap : undefined}
                        onZoneTap={handleZoneTap}
                        ownerId={ownerId}
                        celebrate={celebrate}
                        celebrateFirstLoad={celebrateFirstLoad}
                        progressKnown={progressKnown}
                        zonesSeen={zonesSeen}
                        onZoneSeen={onZoneSeen}
                        holdCelebrations={holdCelebrations}
                        phase={phase}
                        events={shownEvents}
                        giftKey={giftDropping ? gift.id : null}
                        onGiftOpen={handleGiftOpen}
                        onGiftLand={handleGiftLand}
                        petId={pet}
                    />
                    {editing && editor && (
                        <EditorHud
                            items={decor ?? []}
                            editor={editor}
                            onExit={() => {
                                setEditing(false)
                                // si entró con ?decorar=1, que al recargar no vuelva a abrirse
                                if (window.location.search.includes('decorar')) window.history.replaceState(null, '', window.location.pathname)
                            }}
                        />
                    )}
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

            {/* escena de zona nueva: un toque la salta; el cartel grande sale al final */}
            {reveal.running && !editing && (
                <button
                    type="button"
                    onClick={() => revealStore.requestSkip()}
                    aria-label="Saltar la escena"
                    className="absolute inset-0 z-30 flex items-end justify-center pb-5 cursor-pointer"
                >
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/70 bg-black/40 px-3 py-1 rounded-full backdrop-blur-md">Tocá para seguir</span>
                </button>
            )}
            {bannerZone && !editing && (
                <div className="pointer-events-none absolute inset-x-0 bottom-14 z-30 flex justify-center px-6">
                    <div key={bannerZone.id} className="animate-[streakPop_0.5s_ease-out] flex flex-col items-center text-center rounded-3xl border border-amber-300/50 bg-black/65 backdrop-blur-md px-7 py-4 shadow-[0_0_50px_rgba(251,191,36,0.35)]">
                        <span className="text-5xl leading-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]">{bannerZone.emoji}</span>
                        <span className="mt-2 text-[11px] font-black uppercase tracking-[0.35em] text-amber-300">¡Nueva zona!</span>
                        <span className="text-2xl font-black text-white leading-tight">{bannerZone.name}</span>
                    </div>
                </div>
            )}

            {support === 'webgl' && (
                <EventBanner key={shownEvents.join(',')} events={shownEvents} now={today.now} show={ready && !editing && !reveal.running && !lockMsg} />
            )}

            {lockMsg && !editing && (
                <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-6">
                    <span
                        key={lockMsg.n}
                        className="animate-[streakPop_0.4s_ease-out] text-sm font-black text-amber-100 bg-black/70 backdrop-blur-md border border-amber-400/40 px-4 py-2 rounded-full shadow-[0_8px_30px_rgba(0,0,0,0.6)]"
                    >
                        {lockMsg.text}
                    </span>
                </div>
            )}

            {showPlaceName && (
                <div className="pointer-events-none absolute top-4 left-4">
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/60 bg-black/40 px-3 py-1 rounded-full backdrop-blur-md border border-white/10">
                        {placeName}
                    </span>
                </div>
            )}

            {support === 'webgl' && showCounter && !editing && !reveal.running && (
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

            {/* sin contador (fondo de /login) el dojo es decorado: no hace falta volver al fogón */}
            {support === 'webgl' && showCounter && !editing && ready && !reveal.running && (
                <button
                    onClick={() => { cameraStore.focusHome(); sfx.tick() }}
                    className="absolute left-4 bottom-5 z-10 flex flex-col items-center gap-1 active:scale-90 transition-transform"
                    aria-label="Volver al fogón"
                >
                    <span className="h-12 w-12 rounded-full bg-black/45 backdrop-blur-md border border-amber-300/40 shadow-[0_0_18px_rgba(245,158,11,0.35)] flex items-center justify-center text-amber-300">
                        <Flame size={22} strokeWidth={2.4} />
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white drop-shadow">Fogón</span>
                </button>
            )}

            {support === 'webgl' && editor && !editing && ready && !reveal.running && (
                <button
                    onClick={() => { setEditing(true); setHintVisible(false) }}
                    className="absolute right-4 bottom-5 z-10 flex flex-col items-center gap-1 active:scale-90 transition-transform"
                    aria-label="Decorar la isla"
                    data-tutorial="decorate"
                >
                    <span className="relative h-14 w-14 rounded-full bg-gradient-to-b from-amber-400 to-orange-600 border-2 border-amber-200/60 shadow-[0_0_24px_rgba(245,158,11,0.55)] flex items-center justify-center text-black">
                        <Hammer size={24} strokeWidth={2.4} />
                        {storedCount > 0 && (
                            <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[10px] font-black flex items-center justify-center border-2 border-zinc-950 animate-bounce">
                                {storedCount}
                            </span>
                        )}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white drop-shadow">Decorar</span>
                </button>
            )}

            {support === 'webgl' && postcard && !editing && ready && !reveal.running && (
                <button
                    onClick={takePhoto}
                    disabled={shooting}
                    className={`absolute right-4 ${editor ? 'bottom-[104px]' : 'bottom-5'} z-10 flex flex-col items-center gap-1 active:scale-90 transition-transform disabled:opacity-60`}
                    aria-label="Sacar una foto de tu isla para compartir"
                >
                    <span className="h-12 w-12 rounded-full bg-black/45 backdrop-blur-md border border-white/35 shadow-[0_0_18px_rgba(255,255,255,0.18)] flex items-center justify-center text-white">
                        <Camera size={21} strokeWidth={2.4} className={shooting ? 'animate-pulse' : ''} />
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-white drop-shadow">Foto</span>
                </button>
            )}
            {giftDropping && giftLanded === gift.id && (
                // debajo de los carteles de evento (pueden ser dos)
                <div className="absolute inset-x-0 top-[136px] z-20 flex justify-center px-6">
                    <button
                        type="button"
                        onClick={() => { cameraStore.focusHome(); sfx.tick() }}
                        className="animate-[streakPop_0.5s_ease-out] flex items-center gap-2 rounded-full border border-pink-300/50 bg-black/65 px-4 py-2 text-sm font-black text-white shadow-[0_0_30px_rgba(244,114,182,0.4)] backdrop-blur-md active:scale-95 transition-transform"
                    >
                        <span className="text-lg leading-none">🎁</span>
                        ¡Te llegó un regalo! Tocá la caja
                    </button>
                </div>
            )}
            {giftCard && giftItem && !editing && (
                <div className="absolute inset-x-0 bottom-[118px] z-30 flex justify-center px-5">
                    <div role="dialog" aria-label="Regalo" className="animate-[streakPop_0.45s_ease-out] w-full max-w-xs flex flex-col items-center text-center rounded-3xl border border-pink-300/45 bg-black/75 backdrop-blur-md px-5 pt-3 pb-4 shadow-[0_0_50px_rgba(244,114,182,0.35)]">
                        <DecorIcon itemId={giftItem.id} size={84} />
                        <p className="mt-1 text-base font-black leading-snug text-white">{giftMessage(giftCard.from, giftItem.name)}</p>
                        <p className="mt-0.5 text-xs font-bold text-white/60">Quedó guardado para que lo pongas donde quieras.</p>
                        <div className="mt-3 flex w-full gap-2">
                            <button
                                type="button"
                                onClick={() => { setGiftCard(null); sfx.tick() }}
                                className="flex-1 rounded-2xl border border-white/15 bg-white/10 py-2.5 text-sm font-black text-white active:scale-95 transition-transform"
                            >
                                ¡Gracias!
                            </button>
                            {editor && (
                                <button
                                    type="button"
                                    onClick={() => { setGiftCard(null); setEditing(true); sfx.tick() }}
                                    className="flex-1 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-600 py-2.5 text-sm font-black text-black active:scale-95 transition-transform"
                                >
                                    Colocar
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {shot && postcard && (
                <PostcardSheet shot={shot} username={postcard.username} level={postcard.level} streak={streak} onClose={closeShot} />
            )}

            {support === 'webgl' && showHint && hintVisible && !editing && !reveal.running && (
                <div className="pointer-events-none absolute top-12 left-4 text-[10px] font-bold uppercase tracking-widest text-white/50 bg-black/30 px-3 py-1 rounded-full backdrop-blur-md animate-pulse">
                    Deslizá para recorrer · Pellizcá para acercar
                </div>
            )}
        </div>
    )
}
