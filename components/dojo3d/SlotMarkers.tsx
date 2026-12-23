'use client'
// Piedritas con un brillo suave donde va a aparecer cada pieza todavía no ganada.
// Al tocarlas, Dojo3D muestra qué falta ("🔒 Racha 7 · Torii").
// Todo instanciado: 3 llamadas de dibujo para todas las piedritas.

import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { isTap } from './camera-math'
import { ISLAND_LADDER, type SlotId, type SlotState } from '@/lib/island/progress'
import { getSoftTexture } from './textures'
import { DECK_TOP } from './Island'

// piezas que van arriba de la tarima
const ON_DECK = new Set<SlotId>(['katana', 'tea', 'bonsai'])

interface Props {
    states: Record<SlotId, SlotState>
    onTap: (id: SlotId) => void
}

export default function SlotMarkers({ states, onTap }: Props) {
    const spots = useMemo(
        () => ISLAND_LADDER.filter(s => states[s.id] === 'hidden').map(s => ({
            id: s.id,
            pos: new THREE.Vector3(s.marker.x, ON_DECK.has(s.id) ? DECK_TOP : 0, s.marker.z),
        })),
        [states],
    )

    const stones = useRef<THREE.InstancedMesh>(null)
    const hits = useRef<THREE.InstancedMesh>(null)
    const glow = useRef<THREE.Points>(null)

    const glowGeo = useMemo(() => {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(s => [s.pos.x, s.pos.y + 0.16, s.pos.z]), 3))
        return g
    }, [spots])
    useLayoutEffect(() => () => glowGeo.dispose(), [glowGeo])

    useLayoutEffect(() => {
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        spots.forEach((s, i) => {
            q.setFromEuler(new THREE.Euler(0.3, i * 1.7, 0.2))
            m.compose(s.pos.clone().setY(s.pos.y + 0.04), q, new THREE.Vector3(1, 0.62, 1))
            stones.current?.setMatrixAt(i, m)
            m.compose(s.pos.clone().setY(s.pos.y + 0.2), q.identity(), new THREE.Vector3(1, 1, 1))
            hits.current?.setMatrixAt(i, m)
        })
        if (stones.current) stones.current.instanceMatrix.needsUpdate = true
        if (hits.current) hits.current.instanceMatrix.needsUpdate = true
    }, [spots])

    // pulso lento del brillo
    useFrame((state) => {
        const p = glow.current
        if (!p) return
        const t = state.clock.elapsedTime
        const mat = p.material as THREE.PointsMaterial
        mat.opacity = 0.45 + Math.sin(t * 2.2) * 0.2
        mat.size = 0.55 + Math.sin(t * 2.2) * 0.08
    })

    if (!spots.length) return null

    const tap = (e: ThreeEvent<MouseEvent>) => {
        if (e.instanceId == null) return
        e.stopPropagation()
        if (!isTap(e.delta)) return
        onTap(spots[e.instanceId].id)
    }

    return (
        <group>
            <instancedMesh key={'s' + spots.length} ref={stones} args={[undefined, undefined, spots.length]} castShadow receiveShadow>
                <dodecahedronGeometry args={[0.13, 0]} />
                <meshStandardMaterial color="#9a94a3" flatShading roughness={0.9} emissive="#ffb35c" emissiveIntensity={0.12} />
            </instancedMesh>
            {/* zona de toque más grande que la piedrita (dedo en el celu) */}
            <instancedMesh key={'h' + spots.length} ref={hits} args={[undefined, undefined, spots.length]} onClick={tap}>
                <sphereGeometry args={[0.42, 8, 6]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </instancedMesh>
            <points ref={glow} geometry={glowGeo} frustumCulled={false} renderOrder={3}>
                <pointsMaterial
                    map={getSoftTexture()}
                    color="#ffc27a"
                    size={0.55}
                    sizeAttenuation
                    transparent
                    opacity={0.5}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                />
            </points>
        </group>
    )
}
