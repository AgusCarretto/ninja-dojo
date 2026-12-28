'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { getFlameIntensity, getFlamePalette, getTheme } from './theme'
import Sky from './Sky'
import Island, { DECK_TOP } from './Island'
import Particles from './Particles'
import Fireworks from './Fireworks'
import { seasonFx, seasonTheme } from './season-fx'
import { activeEvents, type EventId } from '@/lib/events/seasons'
import IslandProps from './IslandProps'
import Landscape from './Landscape'
import Fire3D from './Fire3D'
import Ninja from './Ninja'
import GiftBox from './GiftBox'
import PetModel from './pets/PetModel'
import { createPet, stepPet, type PetState } from '@/lib/island/pet-follow'
import { isPetId, type PetId } from '@/lib/constants/pets'
import IslandDecor from './IslandDecor'
import SlotMarkers from './SlotMarkers'
import { SlotDropDirector } from './SlotDrop'
import { useNewSlots } from './useNewSlots'
import { editorStore } from './editor/store'
import { cameraStore } from './camera-store'
import { applyPinch, applyWheel, clampTarget, ZOOM_MAX, ZOOM_MIN } from './camera-math'
import { ARCHIPELAGO_RADIUS, pendingZones, zoneById, type ZoneId } from '@/lib/island/zones'
import { displayZoneStates } from '@/lib/island/zone-reveal'
import Archipelago from './zones/Archipelago'
import ZoneUnlockDirector from './zones/ZoneUnlockDirector'
import { revealStore } from './zones/reveal-store'
import { dayPhase, landscapeGrade, themeForPhase, type DayPhase } from './day-cycle'
import { NightContext } from './night-context'
import { captureStore } from './capture-store'
import { createBrain, stepBrain, tapBrain, type Brain } from './ninja-brain'
import { HOME, obstaclesFrom, walkLevel } from '@/lib/island/ninja-walk'
import { POSTCARD, postcardPose } from '@/lib/share/postcard'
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
    onZoneTap?: (id: ZoneId) => void  // tocó una islita todavía bloqueada
    zonesSeen?: number | null   // nivel de la última zona festejada (null = no festejar zonas)
    onZoneSeen?: (level: number) => void  // terminó (o se saltó) la escena de una zona
    holdCelebrations?: boolean  // hay otro festejo en pantalla (modal de nivel): esperar
    phase?: DayPhase            // fuerza la fase del día (demo); sin dato: la hora del celu
    events?: EventId[]          // eventos de temporada (demo); sin dato: los de hoy
    giftKey?: string | null     // regalo de un aliado esperando: cae una caja para abrir
    onGiftOpen?: () => void     // se abrió la caja (terminó la animación)
    onGiftLand?: () => void     // la caja ya está en el pasto (recién ahí se avisa)
    petId?: string | null       // mascota equipada (sigue al ninja)
}

const hourNow = () => {
    const d = new Date()
    return d.getHours() + d.getMinutes() / 60
}

const TARGET = new THREE.Vector3(0, 1.45, 0)
const NO_DECOR: IslandItem[] = []
const FOV = 50

// Cámara libre: un dedo "agarra el piso" y recorre el archipiélago, dos dedos (o la rueda)
// acercan y alejan, y se adapta al aspecto (vertical en celu, horizontal en desktop).
// Entra con un barrido inicial. El botón 🔥 y la escena de desbloqueo la mueven vía cameraStore.
const PAN_RADIUS = ARCHIPELAGO_RADIUS - 2

function CameraRig({ editing }: { editing: boolean }) {
    const { camera, gl, size } = useThree()
    const state = useRef({ az: 0.9, intro: 0, edit: 0, fx: 0, fz: 0, held: 1, tx: 0, tz: 0, zoom: 1 })
    const editingRef = useRef(editing)
    useEffect(() => { editingRef.current = editing }, [editing])

    useEffect(() => {
        cameraStore.reset()
        const el = gl.domElement
        const pointers = new Map<number, { x: number; y: number }>()
        const ray = new THREE.Raycaster()
        const ndc = new THREE.Vector2()
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
        const hit = new THREE.Vector3()
        let span = 0

        const ground = (cx: number, cy: number): [number, number] | null => {
            const r = el.getBoundingClientRect()
            ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
            ray.setFromCamera(ndc, camera)
            return ray.ray.intersectPlane(plane, hit) ? [hit.x, hit.z] : null
        }
        const spanOf = () => {
            const [a, b] = [...pointers.values()]
            return Math.hypot(a.x - b.x, a.y - b.y)
        }
        // decorando con un objeto en la mano, el dedo mueve el objeto y no la cámara
        const busy = () => editingRef.current && (editorStore.held !== null || editorStore.dragging)

        const down = (e: PointerEvent) => {
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
            cameraStore.touching = true
            if (pointers.size === 2) span = spanOf()
        }
        const move = (e: PointerEvent) => {
            const p = pointers.get(e.pointerId)
            if (!p) return
            if (pointers.size >= 2) {
                p.x = e.clientX
                p.y = e.clientY
                if (cameraStore.locked) return
                const next = spanOf()
                cameraStore.zoom = applyPinch(cameraStore.zoom, span, next, ZOOM_MIN, ZOOM_MAX)
                cameraStore.userMoved()
                span = next
                return
            }
            const a = cameraStore.locked || busy() ? null : ground(p.x, p.y)
            const b = a ? ground(e.clientX, e.clientY) : null
            p.x = e.clientX
            p.y = e.clientY
            if (!a || !b) return
            const [x, z] = clampTarget(cameraStore.target.x + (a[0] - b[0]), cameraStore.target.z + (a[1] - b[1]), PAN_RADIUS)
            cameraStore.target = { x, z }
            cameraStore.userMoved()
        }
        const up = (e: PointerEvent) => {
            pointers.delete(e.pointerId)
            cameraStore.touching = pointers.size > 0
            span = pointers.size === 2 ? spanOf() : 0
        }
        const wheel = (e: WheelEvent) => {
            e.preventDefault()
            if (cameraStore.locked) return
            cameraStore.zoom = applyWheel(cameraStore.zoom, e.deltaY, ZOOM_MIN, ZOOM_MAX)
            cameraStore.userMoved()
        }
        el.addEventListener('pointerdown', down)
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
        el.addEventListener('wheel', wheel, { passive: false })
        return () => {
            el.removeEventListener('pointerdown', down)
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            window.removeEventListener('pointercancel', up)
            el.removeEventListener('wheel', wheel)
        }
    }, [gl, camera])

    useFrame((_, rawDelta) => {
        const delta = Math.min(rawDelta, 0.1)
        const s = state.current
        const cam = camera as THREE.PerspectiveCamera
        const aspect = size.width / Math.max(size.height, 1)

        // Modo decorar: transición suave a una vista alta
        s.edit = THREE.MathUtils.damp(s.edit, editingRef.current ? 1 : 0, 4, delta)
        const e = s.edit * s.edit * (3 - 2 * s.edit)

        // Objetivo y zoom: con el dedo apoyado sigue sin retraso; si no, a la velocidad pedida
        const lambda = cameraStore.touching && !cameraStore.locked ? 28 : cameraStore.lambda
        s.tx = THREE.MathUtils.damp(s.tx, cameraStore.target.x, lambda, delta)
        s.tz = THREE.MathUtils.damp(s.tz, cameraStore.target.z, lambda, delta)
        s.zoom = THREE.MathUtils.damp(s.zoom, cameraStore.zoom, cameraStore.locked ? cameraStore.lambda : 10, delta)

        // Distancia para que entre el ancho de la tarima + torii (o la isla entera al decorar)
        const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect
        const playDist = THREE.MathUtils.clamp(3.3 / tanH, 9.5, 14.5)
        const editDist = THREE.MathUtils.clamp(5.0 / tanH, 11, 21)
        // con un objeto en la mano la cámara se acerca y lo sigue
        const held = editingRef.current ? editorStore.held : null
        if (!editorStore.dragging) {
            s.fx = THREE.MathUtils.damp(s.fx, held ? (held.x - s.tx) * 0.75 : 0, 3, delta)
            s.fz = THREE.MathUtils.damp(s.fz, held ? (held.z - s.tz) * 0.75 : 0, 3, delta)
        }
        s.held = THREE.MathUtils.damp(s.held, held ? 0.62 : 1, 3, delta)
        const dist = THREE.MathUtils.lerp(playDist, editDist * s.held, e) * s.zoom

        // Intro (0 → 1 en ~2.4s, ease out)
        s.intro = Math.min(s.intro + delta / 2.4, 1)
        const k = 1 - Math.pow(1 - s.intro, 3)

        // Giro: fijo al jugar; en decorar, el que eligen los botones
        s.az = THREE.MathUtils.damp(s.az, editingRef.current ? editorStore.camAz : 0, 3, delta)
        const t = performance.now() / 1000
        const sway = Math.sin(t * 0.18) * 0.06 * (1 - e)
        const az = s.az + sway + (1 - k) * 0.9

        // Al alejarse la cámara sube para mostrar el archipiélago; al acercarse baja un poco
        const out = THREE.MathUtils.smoothstep(s.zoom, 1, ZOOM_MAX)
        const inn = 1 - THREE.MathUtils.smoothstep(s.zoom, ZOOM_MIN, 1)
        const playEl = 0.29 + out * 0.45 - inn * 0.08
        const el = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.8, playEl, k), 0.74, e)
        const d = dist * THREE.MathUtils.lerp(1.7, 1, k)

        const ty = THREE.MathUtils.lerp(THREE.MathUtils.lerp(TARGET.y, 0.3, out), -0.9, e)
        const tx = TARGET.x + s.tx + s.fx * e
        const tz = TARGET.z + s.tz + s.fz * e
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

// El ninja pasea: el cerebro decide en cada cuadro y Ninja dibuja la postura
function NinjaWalker({ onBrain, awake, level, decor, editing, night, headbandColor, onTap }: {
    onBrain?: (b: Brain) => void   // la mascota lee al mismo cerebro
    awake: boolean; level: number; decor: IslandItem[]; editing: boolean; night: boolean
    headbandColor: string; onTap?: () => void
}) {
    const brain = useRef<Brain | null>(null)
    const camera = useThree(s => s.camera)
    const obs = useMemo(() => obstaclesFrom(decor), [decor])
    const ctx = useRef({ level, obs, awake, night, editing })
    useEffect(() => { ctx.current = { level, obs, awake, night, editing } }, [level, obs, awake, night, editing])
    useFrame((_, delta) => {
        if (!brain.current) {
            brain.current = createBrain(Math.floor(Math.random() * 1e9))
            // en desarrollo: el cerebro a mano desde la consola
            if (process.env.NODE_ENV !== 'production') (window as unknown as { __ninja?: Brain }).__ninja = brain.current
            onBrain?.(brain.current)
        }
        stepBrain(brain.current, ctx.current, delta)
    })
    const handleTap = () => {
        const b = brain.current
        if (b) {
            // gira hacia la cámara
            tapBrain(b, Math.atan2(camera.position.x - b.x, camera.position.z - b.z))
        }
        onTap?.()
    }
    return (
        <Ninja
            position={[HOME.x, DECK_TOP, HOME.z]}
            rotation={[0, HOME.yaw, 0]}
            awake={awake}
            headbandColor={headbandColor}
            onTap={onTap ? handleTap : undefined}
            gait={brain}
        />
    )
}

// La mascota: camina sobre el rastro del ninja (lib/island/pet-follow.ts)
function PetWalker({ id, brain, awake, night, level, decor }: {
    id: PetId; brain: React.RefObject<Brain | null>; awake: boolean; night: boolean; level: number
    decor: IslandItem[]
}) {
    const pet = useRef<PetState | null>(null)
    // los mismos objetos que esquiva el ninja: para correrse a un costado o aparecer sin pisarlos
    const obs = useMemo(() => obstaclesFrom(decor), [decor])
    const ctx = useRef({ awake, night, level, obs })
    useEffect(() => { ctx.current = { awake, night, level, obs } }, [awake, night, level, obs])
    useFrame((_, delta) => {
        const b = brain.current
        if (!b) return
        if (!pet.current) {
            pet.current = createPet()
            // en desarrollo: la mascota a mano desde la consola
            if (process.env.NODE_ENV !== 'production') (window as unknown as { __pet?: PetState }).__pet = pet.current
        }
        stepPet(pet.current, { x: b.x, z: b.z, y: b.y, sitting: b.mode === 'sit' || b.mode === 'settle' }, ctx.current, Math.min(delta, 0.1))
    })
    return <PetModel id={id} pet={pet} onTap={() => {}} />
}

// Foto de postal: en un cuadro pinta la isla con la cámara de postal a 1080×1920,
// la lee y deja todo como estaba (el render normal de este cuadro viene después)
function CaptureDirector() {
    const { gl, scene } = useThree()
    useFrame((state) => {
        const req = captureStore.take()
        if (!req) return
        const prevDpr = gl.getPixelRatio()
        const fog = scene.fog instanceof THREE.Fog ? scene.fog : null
        const fogWas = fog ? [fog.near, fog.far] : null
        // carteles de tamaño fijo en pantalla (candados de zonas): en la postal quedarían gigantes
        const hidden: THREE.Object3D[] = []
        scene.traverse(o => {
            const m = (o as THREE.Sprite).material as THREE.SpriteMaterial | undefined
            if ((o as THREE.Sprite).isSprite && o.visible && m && m.sizeAttenuation === false) {
                o.visible = false
                hidden.push(o)
            }
        })
        try {
            const pose = postcardPose(req.level)
            const cam = new THREE.PerspectiveCamera(pose.fov, POSTCARD.width / POSTCARD.height, 0.1, 260)
            cam.position.set(...pose.position)
            cam.lookAt(...pose.target)
            cam.updateMatrixWorld()
            // la cámara está más lejos que la de juego: correr la niebla para que la isla no se borre
            if (fog) { fog.near += pose.fogPush; fog.far += pose.fogPush }
            // solo el buffer de dibujo (setPixelRatio + setSize lo reasignaría tres veces,
            // una de ellas a 1080×1920 × dpr: mucha memoria en celus chicos)
            gl.setDrawingBufferSize(POSTCARD.width, POSTCARD.height, 1)
            gl.render(scene, cam)
            req.resolve(gl.domElement.toDataURL('image/jpeg', 0.92))
        } catch (err) {
            req.reject(err)
        } finally {
            if (fog && fogWas) { fog.near = fogWas[0]; fog.far = fogWas[1] }
            for (const o of hidden) o.visible = true
            gl.setDrawingBufferSize(state.size.width, state.size.height, prevDpr)
        }
    })
    return null
}

// Avisa cuando la escena ya pintó (tras compilar shaders): el wrapper saca el loader
function ReadySignal({ onReady }: { onReady?: () => void }) {
    const frames = useRef(0)
    useFrame((state) => {
        frames.current += 1
        if (frames.current === 3) onReady?.()
        // en desarrollo: deja el renderer a mano para medir llamadas de dibujo desde la consola
        if (frames.current === 3 && process.env.NODE_ENV !== 'production') {
            const w = window as unknown as { __dojoGl?: THREE.WebGLRenderer; __dojoScene?: THREE.Scene }
            w.__dojoGl = state.gl
            w.__dojoScene = state.scene
        }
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

export default function DojoScene({ streak, backgroundId, fireColorId, active = true, onFireTap, onNinjaTap, onReady, decor, editing = false, progress = FULL_PROGRESS, onSlotTap, ownerId, celebrate = false, celebrateFirstLoad = false, progressKnown = true, onZoneTap, zonesSeen = null, onZoneSeen, holdCelebrations = false, phase, events, giftKey = null, onGiftOpen, onGiftLand, petId = null }: DojoSceneProps) {
    const ninjaBrain = useRef<Brain | null>(null)
    const onNinjaBrain = useCallback((b: Brain) => { ninjaBrain.current = b }, [])
    // día y noche: la hora del celu (se revisa cada minuto) salvo que la demo fuerce una fase
    const [clockPhase, setClockPhase] = useState<DayPhase>(() => dayPhase(hourNow()))
    useEffect(() => {
        const id = setInterval(() => setClockPhase(dayPhase(hourNow())), 60_000)
        return () => clearInterval(id)
    }, [])
    const ph = phase ?? clockPhase
    const { theme: baseTheme, variant } = useMemo(() => getTheme(backgroundId), [backgroundId])
    const [todayEvents] = useState<EventId[]>(() => activeEvents(new Date()))
    const ev = events ?? todayEvents
    const fx = useMemo(() => seasonFx(ev), [ev])
    const theme = useMemo(() => seasonTheme(themeForPhase(baseTheme, variant, ph), ev), [baseTheme, variant, ph, ev])
    const grade = useMemo(() => landscapeGrade(variant, ph), [variant, ph])
    const night = theme.stars > 0
    // por clave: un router.refresh() trae un objeto nuevo con el mismo progreso y no debe rearmar la isla
    const pkey = progressKey(progress)
    const states = useMemo(() => {
        const [level, best, eff, task] = pkey.split('|').map(Number)
        return slotStates({ level, bestStreak: best, effectiveStreak: eff, hasCompletedTask: task === 1 })
    }, [pkey])
    const level = Number(pkey.split('|')[0])
    // zonas nuevas por festejar: primero sus escenas, después caen las piezas nuevas
    // (las terminadas se olvidan cuando cambia zonesSeen: desde ahí manda el valor nuevo)
    const [doneIds, setDoneIds] = useState<ZoneId[]>([])
    const [doneFor, setDoneFor] = useState(zonesSeen)
    if (doneFor !== zonesSeen) {
        setDoneFor(zonesSeen)
        setDoneIds([])
    }
    const zoneQueue = useMemo(
        () => (celebrate ? pendingZones(level, zonesSeen) : []).filter(id => !doneIds.includes(id)),
        [celebrate, level, zonesSeen, doneIds],
    )
    const [revealing, setRevealing] = useState<ZoneId | null>(null)
    const zones = useMemo(() => displayZoneStates(level, zoneQueue, revealing), [level, zoneQueue, revealing])
    // el ninja no pisa islitas en cola ni la que está subiendo: espera a que termine su escena
    const ninjaLevel = useMemo(() => walkLevel(level, displayZoneStates(level, zoneQueue, null)), [level, zoneQueue])
    const reveal = useMemo(() => (revealing ? { id: revealing, t: revealStore.t } : null), [revealing])
    const zoneDone = useCallback((id: ZoneId) => {
        setDoneIds(list => [...list, id])
        onZoneSeen?.(zoneById(id).level)
    }, [onZoneSeen])
    const { pending, done } = useNewSlots(celebrate ? ownerId : undefined, states, { celebrateFirstLoad, known: progressKnown })
    const isolate = useMemo(() => pending.filter(id => states[id] === 'awake'), [pending, states])
    const current = holdCelebrations || zoneQueue.length > 0 ? null : (pending[0] ?? null)
    // la caja de regalo espera a que terminen las escenas de zona y las piezas nuevas
    const giftBusy = pending.length > 0 || zoneQueue.length > 0 || revealing !== null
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
            style={{ touchAction: 'none' }}
            onCreated={({ gl }) => { gl.toneMappingExposure = 1.05 }}
        >
            <ReadySignal onReady={onReady} />
            <CaptureDirector />
            <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.75)} />
            <fog key={`${variant}-${ph}`} attach="fog" args={[theme.fog, theme.fogNear, theme.fogFar]} />
            <CameraRig editing={editing} />
            <Lights theme={theme} />
            <Sky theme={theme} />
            <Landscape variant={variant} theme={theme} grade={grade} />
            <NightContext.Provider value={night}>
            <Floating>
                <Island key={variant} theme={theme} states={states} isolate={isolate} />
                <IslandProps variant={variant} theme={theme} states={states} isolate={isolate} />
                <Archipelago key={`arch-${variant}`} theme={theme} states={zones} reveal={reveal} onLockedTap={editing ? undefined : onZoneTap} />
                <ZoneUnlockDirector queue={zoneQueue} hold={holdCelebrations || editing} onReveal={setRevealing} onDone={zoneDone} />
                <SlotDropDirector current={current} onDone={done} />
                <group position={[0, DECK_TOP, -0.3]} scale={1.2}>
                    <Fire3D intensity={intensity} palette={palette} onTap={editing ? undefined : onFireTap} />
                </group>
                <NinjaWalker
                    onBrain={onNinjaBrain}
                    awake={streak > 0}
                    level={ninjaLevel}
                    decor={decor ?? NO_DECOR}
                    editing={editing}
                    night={night}
                    headbandColor={theme.accent === '#1a0d0a' ? '#d8402a' : theme.accent}
                    onTap={editing ? undefined : onNinjaTap}
                />
                {isPetId(petId) && <PetWalker key={petId} id={petId} brain={ninjaBrain} awake={streak > 0} night={night} level={ninjaLevel} decor={decor ?? NO_DECOR} />}
                {giftKey && onGiftOpen && !giftBusy && <GiftBox key={giftKey} delay={1.2} onOpen={onGiftOpen} onLand={onGiftLand} />}
                <IslandDecor items={decor ?? []} editing={editing} level={level} />
                {!editing && onSlotTap && <SlotMarkers states={states} onTap={onSlotTap} />}
            </Floating>
            </NightContext.Provider>
            <Particles theme={theme} fx={fx} phase={ph} />
            {/* de día se ven menos: más tenues */}
            {fx.fireworks && <Fireworks strength={night || ph === 'dusk' || theme.celestial !== 'sun' ? 1 : 0.5} />}
        </Canvas>
    )
}
