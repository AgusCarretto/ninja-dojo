'use client'
// Detalles de la isla: pagoda, colina con cascada, estanque con koi, arroyo que cae
// por el borde, camino de piedras, guirnalda de farolitos, pasto, flores y raíces.
// Casi todo está fusionado en pocas mallas (≈14 draw calls); el agua y el viento van en GPU.

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { BgVariant, SceneTheme } from './theme'
import { createPropsResources } from './props-build'
import { PROPS_HALF_H, PROPS_TIME } from './props-kit'
import type { SlotId, SlotState } from '@/lib/island/progress'
import { SlotDrop } from './SlotDrop'

export interface IslandPropsProps {
    variant: BgVariant
    theme: SceneTheme
    states: Record<SlotId, SlotState>
    isolate?: SlotId[]          // piezas que se dibujan aparte (para animarlas al ganarlas)
}

const NONE: SlotId[] = []

interface Scratch {
    m: THREE.Matrix4
    q: THREE.Quaternion
    e: THREE.Euler
    v: THREE.Vector3
    one: THREE.Vector3
}

export default function IslandProps({ variant, theme, states, isolate = NONE }: IslandPropsProps) {
    const res = useMemo(() => createPropsResources(theme, variant, states, isolate), [theme, variant, states, isolate])
    useEffect(() => () => res.dispose(), [res])

    const glowRef = useRef<THREE.Mesh>(null)
    const lanternRef = useRef<THREE.InstancedMesh>(null)
    const haloRef = useRef<THREE.Points>(null)
    const scratch = useRef<Scratch | null>(null)

    useFrame((state) => {
        const t = state.clock.elapsedTime
        PROPS_TIME.value = t
        PROPS_HALF_H.value = state.size.height * state.viewport.dpr * 0.5

        // brillo de shoji/cristales/brasas: titila apenas
        const glow = glowRef.current
        if (glow) {
            const f = 0.93 + Math.sin(t * 3.1) * 0.04 + Math.sin(t * 7.7 + 1.3) * 0.03
            ;(glow.material as THREE.MeshStandardMaterial).emissiveIntensity = res.glowBase * f
        }

        // farolitos: se mecen colgados de la cuerda y su halo los sigue
        const lanterns = lanternRef.current
        const halos = haloRef.current
        if (!lanterns || !halos || !res.lanternHalos) {
            if (lanterns) (lanterns.material as THREE.MeshStandardMaterial).emissiveIntensity = res.lanternBase
            return
        }
        if (!scratch.current) {
            scratch.current = {
                m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(),
                v: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1),
            }
        }
        const { m, q, e, v, one } = scratch.current
        const haloPos = halos.geometry.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < res.pivots.length; i++) {
            const p = res.pivots[i]
            const swing = Math.sin(t * 1.25 + i * 1.3) * 0.075 + Math.sin(t * 0.73 + i * 2.1) * 0.035
            const twist = Math.sin(t * 0.9 + i) * 0.14
            e.set(swing, res.lanternYaw + twist, 0, 'YXZ')
            q.setFromEuler(e)
            m.compose(p, q, one)
            lanterns.setMatrixAt(i, m)
            v.set(0, -0.26, 0).applyQuaternion(q).add(p)
            haloPos.setXYZ(i, v.x, v.y, v.z)
        }
        lanterns.instanceMatrix.needsUpdate = true
        haloPos.needsUpdate = true
        const lf = 0.9 + Math.sin(t * 5.3) * 0.06 + Math.sin(t * 12.1) * 0.04
        ;(lanterns.material as THREE.MeshStandardMaterial).emissiveIntensity = res.lanternBase * lf
    })

    return (
        <group>
            <primitive object={res.root} />
            {res.glowMesh && <primitive ref={glowRef} object={res.glowMesh} />}
            {res.lanterns && <primitive ref={lanternRef} object={res.lanterns} />}
            <primitive ref={haloRef} object={res.halos} />
            {(Object.entries(res.slotGroups) as [SlotId, THREE.Group][]).map(([id, g]) => (
                <SlotDrop key={id} id={id}><primitive object={g} /></SlotDrop>
            ))}
        </group>
    )
}
