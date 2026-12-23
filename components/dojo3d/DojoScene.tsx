'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { getFlameIntensity, getFlamePalette, getTheme } from './theme'
import Sky from './Sky'
import Island, { DECK_TOP } from './Island'
import Particles from './Particles'
import IslandProps from './IslandProps'
import Landscape from './Landscape'
import Fire3D from './Fire3D'
import Ninja from './Ninja'
import IslandDecor from './IslandDecor'
import SlotMarkers from './SlotMarkers'
import { SlotDropDirector } from './SlotDrop'
import { useNewSlots } from './useNewSlots'
import { editorStore } from './editor/store'
import type { IslandItem } from '@/lib/constants/decor'
import { FULL_PROGRESS, progressKey, slotStates, type IslandProgress, type SlotId } from '@/lib/island/progress'

export interface DojoSceneProps {
    streak: number
    backgroundId?: string
    fireColorId?: string
    active?: boolean            // false = pausa el render (fuera de pantalla)
    onFireTap?: () => void
    onNinjaTap?: () => void
    onReady?: () => void        // se llama cuando ya se pintaron los primeros cuadros
    decor?: IslandItem[]        // objetos comprados (se dibujan los colocados)
    editing?: boolean           // modo decorar: cámara alta y controles de colocación
    progress?: IslandProgress   // progreso del dueño (sin dato: isla completa)
    onSlotTap?: (id: SlotId) => void  // tocó la piedrita de una pieza no ganada
    ownerId?: string            // dueño (para recordar qué piezas ya vio caer)
    celebrate?: boolean         // sólo en la isla propia: las piezas nuevas caen del cielo
    celebrateFirstLoad?: boolean // tutorial: celebrar aunque sea la primera vez que la ve
    progressKnown?: boolean     // false si el progreso no se pudo cargar (no celebrar ni recordar)
}

const TARGET = new THREE.Vector3(0, 1.45, 0)
const FOV = 50

// Cámara: se aleja o acerca según el aspecto (vertical en celu, horizontal en desktop),
// gira con arrastre horizontal, vuelve sola al encuadre y entra con un barrido inicial.
function CameraRig({ editing }: { editing: boolean }) {
    const { camera, gl, size } = useThree()
    const state = useRef({ az: 0.9, targetAz: 0, dragging: false, lastX: 0, idle: 0, intro: 0, edit: 0, fx: 0, fz: 0, zoom: 1 })
    const editingRef = useRef(editing)
    useEffect(() => { editingRef.current = editing }, [editing])

    useEffect(() => {
        const el = gl.domElement
        const s = state.current
        const down = (e: PointerEvent) => { if (editingRef.current) return; s.dragging = true; s.lastX = e.clientX; s.idle = 0 }
        const move = (e: PointerEvent) => {
            if (!s.dragging) return
            const dx = e.clientX - s.lastX
            s.lastX = e.clientX
            s.targetAz = THREE.MathUtils.clamp(s.targetAz - dx * 0.006, -1.15, 1.15)
            s.idle = 0
        }
        const up = () => { s.dragging = false }
        el.addEventListener('pointerdown', down)
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        return () => {
            el.removeEventListener('pointerdown', down)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            window.removeEventListener('pointercancel', up)
        }
    }, [gl])

    useFrame((_, rawDelta) => {
        const delta = Math.min(rawDelta, 0.1)
        const s = state.current
        const cam = camera as THREE.PerspectiveCamera
        const aspect = size.width / Math.max(size.height, 1)

        // Modo decorar: transición suave a una vista alta de toda la isla
        s.edit = THREE.MathUtils.damp(s.edit, editingRef.current ? 1 : 0, 4, delta)
        const e = s.edit * s.edit * (3 - 2 * s.edit)

        // Distancia para que entre el ancho de la tarima + torii (o la isla entera al decorar)
        const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect
        const playDist = THREE.MathUtils.clamp(3.3 / tanH, 9.5, 14.5)
        const editDist = THREE.MathUtils.clamp(5.0 / tanH, 11, 21)
        // con un objeto en la mano la cámara se acerca y lo sigue
        const held = editingRef.current ? editorStore.held : null
        if (!editorStore.dragging) {
            s.fx = THREE.MathUtils.damp(s.fx, held ? held.x * 0.75 : 0, 3, delta)
            s.fz = THREE.MathUtils.damp(s.fz, held ? held.z * 0.75 : 0, 3, delta)
        }
        s.zoom = THREE.MathUtils.damp(s.zoom, held ? 0.62 : 1, 3, delta)
        const dist = THREE.MathUtils.lerp(playDist, editDist * s.zoom, e)

        // Intro (0 → 1 en ~2.4s, ease out)
        s.intro = Math.min(s.intro + delta / 2.4, 1)
        const k = 1 - Math.pow(1 - s.intro, 3)

        // Vuelve al centro después de 3s sin tocar
        s.idle += delta
        if (editingRef.current) s.targetAz = editorStore.camAz
        else if (!s.dragging && s.idle > 3) s.targetAz *= Math.pow(0.35, delta)

        s.az = THREE.MathUtils.damp(s.az, s.targetAz, s.dragging ? 12 : 3, delta)
        const t = performance.now() / 1000
        const sway = Math.sin(t * 0.18) * 0.06 * (1 - e)

        const az = s.az + sway + (1 - k) * 0.9
        const el = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.8, 0.29, k), 0.74, e)
        const d = dist * THREE.MathUtils.lerp(1.7, 1, k)

        const ty = THREE.MathUtils.lerp(TARGET.y, -0.9, e)
        const tx = TARGET.x + s.fx * e
        const tz = TARGET.z + s.fz * e
        cam.position.set(
            tx + Math.sin(az) * d * Math.cos(el),
            ty + d * Math.sin(el),
            tz + Math.cos(az) * d * Math.cos(el),
        )
        cam.lookAt(tx, ty, tz)
    })

    return null
}

function Lights({ theme }: { theme: ReturnType<typeof getTheme>['theme'] }) {
    const key = useRef<THREE.DirectionalLight>(null)
    useEffect(() => {
        const l = key.current
        if (!l) return
        l.shadow.mapSize.set(1024, 1024)
        l.shadow.camera.left = -8.5
        l.shadow.camera.right = 8.5
        l.shadow.camera.top = 8.5
        l.shadow.camera.bottom = -8.5
        l.shadow.camera.near = 1
        l.shadow.camera.far = 40
        l.shadow.bias = -0.0008
        l.shadow.normalBias = 0.02
        l.shadow.camera.updateProjectionMatrix()
    }, [])
    return (
        <>
            <ambientLight intensity={theme.ambient} />
            <hemisphereLight args={[theme.hemiSky, theme.hemiGround, 0.9]} />
            <directionalLight
                ref={key}
                position={theme.keyPosition}
                color={theme.keyColor}
                intensity={theme.keyIntensity}
                castShadow
            />
            {/* luz de relleno frontal suave para que el ninja se lea */}
            <directionalLight position={[2, 4, 8]} intensity={0.35} color="#ffffff" />
        </>
    )
}

// Avisa cuando la escena ya pintó (tras compilar shaders): el wrapper saca el loader
function ReadySignal({ onReady }: { onReady?: () => void }) {
    const frames = useRef(0)
    useFrame((state) => {
        frames.current += 1
        if (frames.current === 3) onReady?.()
        // en desarrollo: deja el renderer a mano para medir llamadas de dibujo desde la consola
        if (frames.current === 3 && process.env.NODE_ENV !== 'production') (window as unknown as { __dojoGl?: THREE.WebGLRenderer }).__dojoGl = state.gl
    })
    return null
}

// La isla entera respira: sube y baja apenas
function Floating({ children }: { children: React.ReactNode }) {
    const g = useRef<THREE.Group>(null)
    useFrame((state) => {
        if (g.current) g.current.position.y = Math.sin(state.clock.elapsedTime * 0.5) * 0.06
    })
    return <group ref={g}>{children}</group>
}

export default function DojoScene({ streak, backgroundId, fireColorId, active = true, onFireTap, onNinjaTap, onReady, decor, editing = false, progress = FULL_PROGRESS, onSlotTap, ownerId, celebrate = false, celebrateFirstLoad = false, progressKnown = true }: DojoSceneProps) {
    const { theme, variant } = useMemo(() => getTheme(backgroundId), [backgroundId])
    // por clave: un router.refresh() trae un objeto nuevo con el mismo progreso y no debe rearmar la isla
    const pkey = progressKey(progress)
    const states = useMemo(() => {
        const [level, best, eff, task] = pkey.split('|').map(Number)
        return slotStates({ level, bestStreak: best, effectiveStreak: eff, hasCompletedTask: task === 1 })
    }, [pkey])
    const { pending, done } = useNewSlots(celebrate ? ownerId : undefined, states, { celebrateFirstLoad, known: progressKnown })
    const isolate = useMemo(() => pending.filter(id => states[id] === 'awake'), [pending, states])
    const current = pending[0] ?? null
    const palette = useMemo(() => getFlamePalette(streak, fireColorId), [streak, fireColorId])
    const intensity = getFlameIntensity(streak)
    const [dpr, setDpr] = useState(1.75)

    return (
        <Canvas
            shadows="percentage"
            dpr={[1, dpr]}
            frameloop={active ? 'always' : 'never'}
            camera={{ fov: FOV, near: 0.1, far: 220, position: [0, 8, 20] }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            style={{ touchAction: editing ? 'none' : 'pan-y' }}
            onCreated={({ gl }) => { gl.toneMappingExposure = 1.05 }}
        >
            <ReadySignal onReady={onReady} />
            <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.75)} />
            <fog key={variant} attach="fog" args={[theme.fog, theme.fogNear, theme.fogFar]} />
            <CameraRig editing={editing} />
            <Lights theme={theme} />
            <Sky theme={theme} />
            <Landscape variant={variant} theme={theme} />
            <Floating>
                <Island key={variant} theme={theme} states={states} isolate={isolate} />
                <IslandProps variant={variant} theme={theme} states={states} isolate={isolate} />
                <SlotDropDirector current={current} onDone={done} />
                <group position={[0, DECK_TOP, -0.3]} scale={1.2}>
                    <Fire3D intensity={intensity} palette={palette} onTap={editing ? undefined : onFireTap} />
                </group>
                <Ninja
                    position={[-1.15, DECK_TOP, 0.5]}
                    rotation={[0, 0.55, 0]}
                    awake={streak > 0}
                    headbandColor={theme.accent === '#1a0d0a' ? '#d8402a' : theme.accent}
                    onTap={editing ? undefined : onNinjaTap}
                />
                <IslandDecor items={decor ?? []} editing={editing} />
                {!editing && onSlotTap && <SlotMarkers states={states} onTap={onSlotTap} />}
            </Floating>
            <Particles theme={theme} />
        </Canvas>
    )
}
