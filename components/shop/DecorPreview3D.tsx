'use client'
// Vista previa 3D en vivo de un objeto de la isla (solo mientras la ficha está abierta).
// Mismo estudio que las miniaturas: arranca en el mismo ángulo, gira solo, se puede
// arrastrar y "salta" con un rebote cuando se compra.

import { useLayoutEffect, useRef, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { DECOR_MODELS } from '@/components/dojo3d/decor'
import {
    ContactShadow, Pedestal, STUDIO_EXPOSURE, STUDIO_VIEW, StudioLights,
    fitStudioCamera, studioFramingPoints,
} from '@/components/dojo3d/decor/thumbnails'

export interface SpinState {
    angle: number
    vel: number
    dragging: boolean
}

export interface DecorPreview3DProps {
    id: string
    popKey: number                      // cambia en cada compra: rebote + giro
    spinRef: RefObject<SpinState>       // lo mueve el contenedor (arrastre)
    onReady?: () => void                // primer cuadro dibujado
}

const AUTO_SPIN = 0.45   // rad/s

function PreviewScene({ id, popKey, spinRef, onReady }: DecorPreview3DProps) {
    const Model = DECOR_MODELS[id]
    const turntable = useRef<THREE.Group>(null)
    const popGroup = useRef<THREE.Group>(null)
    const model = useRef<THREE.Group>(null)
    const camera = useThree(s => s.camera)
    const width = useThree(s => s.size.width)
    const height = useThree(s => s.size.height)
    const anim = useRef({ fitted: false, frames: 0, popT: -1, lastPop: popKey, ready: false })

    // reencuadrar si cambia el tamaño
    useLayoutEffect(() => { anim.current.fitted = false }, [width, height, id])

    // compra: arranca el rebote y un giro de presentación
    useLayoutEffect(() => {
        const a = anim.current
        if (popKey === a.lastPop) return
        a.lastPop = popKey
        a.popT = 0
        const spin = spinRef.current
        if (spin) spin.vel += 9
    }, [popKey, spinRef])

    useFrame((_, rawDt) => {
        const dt = Math.min(rawDt, 0.05)
        const a = anim.current
        const spin = spinRef.current
        const table = turntable.current
        if (!table || !spin) return

        if (!spin.dragging) {
            spin.vel = THREE.MathUtils.damp(spin.vel, AUTO_SPIN, 1.4, dt)
            spin.angle += spin.vel * dt
        }
        table.rotation.y = spin.angle

        // rebote: estira, aplasta y se asienta; un saltito de la isla entera
        const g = popGroup.current
        if (g) {
            if (a.popT >= 0) {
                a.popT += dt
                const t = a.popT
                const k = Math.exp(-5 * t)
                const sy = 1 + 0.34 * k * Math.sin(t * 16)
                const sxz = 1 / Math.sqrt(sy)
                g.scale.set(sxz, sy, sxz)
                table.position.y = t < 0.42 ? Math.sin((t / 0.42) * Math.PI) * 0.16 : 0
                if (t > 1.6) { a.popT = -1; g.scale.set(1, 1, 1); table.position.y = 0 }
            }
        }

        if (!a.fitted && model.current) {
            fitStudioCamera(camera as THREE.PerspectiveCamera, studioFramingPoints(model.current, id, true), STUDIO_VIEW, 1.2)
            a.fitted = true
        }
        a.frames++
        if (!a.ready && a.frames >= 2) {
            a.ready = true
            onReady?.()
        }
    })

    return (
        <>
            <StudioLights id={id} />
            <group ref={turntable} dispose={null}>
                <Pedestal id={id} />
                <ContactShadow id={id} />
                <group ref={popGroup}>
                    <group ref={model}>{Model ? <Model /> : null}</group>
                </group>
            </group>
        </>
    )
}

export default function DecorPreview3D(props: DecorPreview3DProps) {
    return (
        <Canvas
            dpr={[1, 2]}
            shadows="percentage"
            gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
            camera={{ fov: STUDIO_VIEW.fov, near: 0.05, far: 80, position: [2, 1.5, 4] }}
            onCreated={({ gl }) => { gl.toneMappingExposure = STUDIO_EXPOSURE }}
            style={{ touchAction: 'pan-y' }}
        >
            <PreviewScene {...props} />
        </Canvas>
    )
}
