'use client'
// Objetos comprados sobre la isla + editor para colocarlos.
// - Colocados: cada uno con su modelo; al apoyarlo cae con rebote y levanta polvo.
// - En la mano: flota sobre el pasto con un anillo verde (entra) o rojo (no entra).
// - Controles: tocar un objeto lo levanta; arrastrar (en cualquier parte) lo mueve
//   en forma relativa, así el dedo no lo tapa.

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { IslandItem } from '@/lib/constants/decor'
import { DECOR_MODELS } from './decor'
import { editorStore } from './editor/store'
import { canPlace, clampToLand, findFreeSpot, findNearestSpot, radiusOf } from './editor/placement'
import { cameraStore } from './camera-store'
import { getSoftTexture } from './textures'

const LIFT = 0.38           // altura del objeto en la mano
const DROP_TIME = 0.2       // segundos de caída
const SQUASH_TIME = 0.45    // rebote después de tocar el piso

// ---------- objeto colocado ----------
function DecorPiece({ item, register }: { item: IslandItem; register: (id: string, o: THREE.Object3D | null) => void }) {
    const Model = DECOR_MODELS[item.item_id]
    const outer = useRef<THREE.Group>(null)
    const inner = useRef<THREE.Group>(null)
    const animStart = useRef(0)

    useEffect(() => {
        register(item.id, outer.current)
        return () => register(item.id, null)
    }, [item.id, register])

    useFrame(() => {
        const g = inner.current
        if (!g) return
        const drop = editorStore.lastDrop
        if (drop && drop.id === item.id && animStart.current !== drop.at) animStart.current = drop.at
        if (!animStart.current) return
        const t = (performance.now() - animStart.current) / 1000
        if (t < DROP_TIME) {
            const k = t / DROP_TIME
            g.position.y = LIFT * (1 - k * k)
            g.scale.set(0.96, 1.06, 0.96)
        } else if (t < DROP_TIME + SQUASH_TIME) {
            const k = (t - DROP_TIME) / SQUASH_TIME
            const wobble = Math.sin(k * Math.PI * 3) * Math.pow(1 - k, 2)
            g.position.y = 0
            g.scale.set(1 + wobble * 0.14, 1 - wobble * 0.2, 1 + wobble * 0.14)
        } else {
            g.position.y = 0
            g.scale.set(1, 1, 1)
            animStart.current = 0
        }
    })

    if (!Model) return null
    return (
        <group ref={outer} position={[item.x, 0, item.z]} rotation={[0, item.rot, 0]} userData={{ decorId: item.id }}>
            <group ref={inner}>
                <Model />
            </group>
        </group>
    )
}

// ---------- objeto en la mano ----------
function HeldPiece({ itemId }: { itemId: string }) {
    const Model = DECOR_MODELS[itemId]
    const r = Math.max(radiusOf(itemId) + 0.08, 0.5)
    const root = useRef<THREE.Group>(null)
    const body = useRef<THREE.Group>(null)
    const ring = useRef<THREE.Mesh>(null)
    const fill = useRef<THREE.Mesh>(null)
    const shownRot = useRef<number | null>(null)
    const pos = useRef<{ x: number; z: number } | null>(null)

    const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.9, depthWrite: false }), [])
    const fillMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.3, depthWrite: false }), [])
    useEffect(() => () => { ringMat.dispose(); fillMat.dispose() }, [ringMat, fillMat])

    useFrame((state, rawDelta) => {
        const h = editorStore.held
        const g = root.current
        if (!h || !g) return
        const delta = Math.min(rawDelta, 0.05)
        // sigue al dedo con un poquito de inercia
        if (!pos.current) pos.current = { x: h.x, z: h.z }
        pos.current.x = THREE.MathUtils.damp(pos.current.x, h.x, 22, delta)
        pos.current.z = THREE.MathUtils.damp(pos.current.z, h.z, 22, delta)
        g.position.set(pos.current.x, 0, pos.current.z)
        if (shownRot.current === null) shownRot.current = h.rot
        shownRot.current = THREE.MathUtils.damp(shownRot.current, h.rot, 14, delta)

        const t = state.clock.elapsedTime
        const b = body.current
        if (b) {
            b.position.y = LIFT + Math.sin(t * 3.2) * 0.04
            b.rotation.set(Math.sin(t * 2.1) * 0.04, shownRot.current, Math.cos(t * 1.7) * 0.04)
        }
        const color = editorStore.valid ? '#4ade80' : '#f87171'
        const rm = ring.current
        const fm = fill.current
        if (rm && fm) {
            const ringM = rm.material as THREE.MeshBasicMaterial
            ringM.color.set(color)
            ringM.opacity = 0.65 + Math.sin(t * 6) * 0.25
            ;(fm.material as THREE.MeshBasicMaterial).color.set(color)
            const pulse = 1 + Math.sin(t * 6) * 0.04
            rm.scale.set(pulse, pulse, pulse)
        }
    })

    if (!Model) return null
    return (
        <group ref={root}>
            <mesh ref={fill} rotation-x={-Math.PI / 2} position-y={0.03} material={fillMat} renderOrder={5}>
                <circleGeometry args={[r, 40]} />
            </mesh>
            <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.035} material={ringMat} renderOrder={6}>
                <ringGeometry args={[r - 0.11, r, 48]} />
            </mesh>
            <group ref={body}>
                <Model />
            </group>
        </group>
    )
}

// ---------- polvo + onda al apoyar ----------
const DUST_N = 18
function DropBurst() {
    const points = useRef<THREE.Points>(null)
    const wave = useRef<THREE.Mesh>(null)
    const seen = useRef(0)
    const geometry = useMemo(() => {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST_N * 3), 3))
        return g
    }, [])
    const material = useMemo(() => new THREE.PointsMaterial({
        map: getSoftTexture(), color: '#f3e3c3', size: 0.42, transparent: true, depthWrite: false, opacity: 0,
    }), [])
    const waveMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff6d8', transparent: true, opacity: 0, depthWrite: false }), [])
    useEffect(() => () => { geometry.dispose(); material.dispose(); waveMat.dispose() }, [geometry, material, waveMat])

    useFrame(() => {
        const p = points.current
        const w = wave.current
        const drop = editorStore.lastDrop
        if (!p || !w) return
        if (!drop) { p.visible = false; w.visible = false; return }
        const t = (performance.now() - drop.at) / 1000 - DROP_TIME
        if (t < 0 || t > 0.9) { p.visible = false; w.visible = false; return }
        if (seen.current !== drop.at) seen.current = drop.at
        p.visible = true
        w.visible = true
        const k = t / 0.9
        const ease = 1 - Math.pow(1 - k, 3)
        const pos = p.geometry.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < DUST_N; i++) {
            const a = (i / DUST_N) * Math.PI * 2 + (i % 3) * 0.3
            const rr = drop.r * 0.7 + ease * (0.55 + (i % 4) * 0.12)
            pos.setXYZ(i, drop.x + Math.cos(a) * rr, 0.06 + ease * (0.18 + (i % 5) * 0.05), drop.z + Math.sin(a) * rr)
        }
        pos.needsUpdate = true
        ;(p.material as THREE.PointsMaterial).opacity = 0.75 * (1 - k)
        w.position.set(drop.x, 0.04, drop.z)
        const s = drop.r + ease * 0.9
        w.scale.set(s, s, s)
        ;(w.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k)
    })

    return (
        <>
            <points ref={points} geometry={geometry} material={material} frustumCulled={false} visible={false} />
            <mesh ref={wave} rotation-x={-Math.PI / 2} material={waveMat} visible={false}>
                <ringGeometry args={[0.86, 1, 48]} />
            </mesh>
        </>
    )
}

// ---------- controles táctiles del editor ----------
function EditorControls({ items, level, pieces, root }: {
    items: IslandItem[]
    level: number
    pieces: React.RefObject<Map<string, THREE.Object3D>>
    root: React.RefObject<THREE.Group | null>
}) {
    const { gl, camera } = useThree()
    const itemsRef = useRef(items)
    useEffect(() => { itemsRef.current = items }, [items])
    const levelRef = useRef(level)
    useEffect(() => { levelRef.current = level }, [level])

    // la escena le presta al store cómo validar y cómo buscar un lugar libre
    useEffect(() => {
        editorStore.setTools(
            (itemId, x, z, excludeId) => canPlace(itemId, x, z, itemsRef.current, excludeId, levelRef.current),
            // lo nuevo aparece cerca de donde mira la cámara (si mira una islita, ahí)
            (itemId, excludeId) => findFreeSpot(itemId, itemsRef.current, excludeId, levelRef.current, cameraStore.target),
        )
        return () => editorStore.setTools(null, null)
    }, [])

    useEffect(() => {
        const el = gl.domElement
        const raycaster = new THREE.Raycaster()
        raycaster.params.Points = { threshold: 0.08 }
        const ndc = new THREE.Vector2()
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
        const hit = new THREE.Vector3()
        const origin = new THREE.Vector3()
        // vx/vz: adónde iría el objeto sin el límite de la tierra; así puede cruzar el agua
        // hasta otra islita en vez de quedar trabado en el borde
        const drag = { active: false, id: -1, lastX: 0, lastZ: 0, vx: 0, vz: 0 }

        // punto del pasto (coordenadas de la isla) bajo el dedo
        const groundAt = (e: PointerEvent): [number, number] | null => {
            const r = el.getBoundingClientRect()
            ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
            raycaster.setFromCamera(ndc, camera)
            root.current?.getWorldPosition(origin)
            plane.constant = -origin.y
            if (!raycaster.ray.intersectPlane(plane, hit)) return null
            return [hit.x - origin.x, hit.z - origin.z]
        }

        const pieceAt = (): string | null => {
            const list = [...(pieces.current?.values() ?? [])]
            const hits = raycaster.intersectObjects(list, true)
            for (const h of hits) {
                let o: THREE.Object3D | null = h.object
                while (o && !o.userData.decorId) o = o.parent
                if (o) return o.userData.decorId as string
            }
            return null
        }

        const down = (e: PointerEvent) => {
            const g = groundAt(e)
            if (!g) return
            if (!editorStore.held) {
                const id = pieceAt()
                const item = id ? itemsRef.current.find(i => i.id === id) : undefined
                if (!item) return
                editorStore.pickFromIsland(item.id, item.item_id, item.x, item.z, item.rot)
                window.dispatchEvent(new CustomEvent('island-editor-pick'))
            }
            drag.active = true
            editorStore.dragging = true
            drag.id = e.pointerId
            drag.lastX = g[0]
            drag.lastZ = g[1]
            drag.vx = editorStore.held?.x ?? 0
            drag.vz = editorStore.held?.z ?? 0
            el.setPointerCapture?.(e.pointerId)
        }
        const move = (e: PointerEvent) => {
            if (!drag.active || e.pointerId !== drag.id || !editorStore.held) return
            const g = groundAt(e)
            if (!g) return
            drag.vx += g[0] - drag.lastX
            drag.vz += g[1] - drag.lastZ
            const [x, z] = clampToLand(drag.vx, drag.vz, levelRef.current)
            drag.lastX = g[0]
            drag.lastZ = g[1]
            editorStore.move(x, z)
        }
        const up = (e: PointerEvent) => {
            if (e.pointerId !== drag.id) return
            drag.active = false
            editorStore.dragging = false
            el.releasePointerCapture?.(e.pointerId)
            // imán: si lo soltó donde no entra, salta al lugar libre más cercano
            const h = editorStore.held
            if (h && !editorStore.valid) {
                const spot = findNearestSpot(h.itemId, h.x, h.z, itemsRef.current, h.id, levelRef.current)
                if (spot) editorStore.move(spot.x, spot.z)
            }
        }
        el.addEventListener('pointerdown', down)
        el.addEventListener('pointermove', move)
        el.addEventListener('pointerup', up)
        el.addEventListener('pointercancel', up)
        return () => {
            el.removeEventListener('pointerdown', down)
            el.removeEventListener('pointermove', move)
            el.removeEventListener('pointerup', up)
            el.removeEventListener('pointercancel', up)
        }
    }, [gl, camera, pieces, root])

    return null
}

export interface IslandDecorProps {
    items: IslandItem[]
    editing?: boolean
    /** nivel del dueño: qué islitas están abiertas para decorar */
    level?: number
}

export default function IslandDecor({ items, editing = false, level = 1 }: IslandDecorProps) {
    const snap = useSyncExternalStore(editorStore.subscribe, editorStore.getSnapshot, editorStore.getServerSnapshot)
    const root = useRef<THREE.Group>(null)
    const pieces = useRef(new Map<string, THREE.Object3D>())
    const register = useMemo(() => (id: string, o: THREE.Object3D | null) => {
        if (o) pieces.current.set(id, o)
        else pieces.current.delete(id)
    }, [])

    const placed = items.filter(i => i.placed && i.id !== snap.heldId)

    return (
        <group ref={root}>
            {placed.map(item => <DecorPiece key={item.id} item={item} register={register} />)}
            {editing && snap.heldItemId && <HeldPiece key={snap.heldId} itemId={snap.heldItemId} />}
            {editing && <EditorControls items={items} level={level} pieces={pieces} root={root} />}
            <DropBurst />
        </group>
    )
}
