'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneTheme } from './theme'
import { getSoftTexture } from './textures'

// Altura de la superficie de la tarima: el fuego y el ninja se apoyan acá.
export const DECK_TOP = 0.22

// Ruido determinístico por posición (los vértices duplicados de la costura reciben lo mismo)
function hash3(x: number, y: number, z: number) {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return s - Math.floor(s)
}

function useRockGeometry() {
    return useMemo(() => {
        const g = new THREE.CylinderGeometry(4.05, 0.35, 3.6, 16, 6, false)
        const pos = g.attributes.position as THREE.BufferAttribute
        const v = new THREE.Vector3()
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i)
            const key = [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100] as const
            if (v.y < 1.79) {
                const n = hash3(key[0], key[1], key[2])
                const depth = (1.8 - v.y) / 3.6 // más irregular hacia abajo
                const r = 1 + (n - 0.5) * (0.35 + depth * 0.4)
                v.x *= r
                v.z *= r
                v.y += (hash3(key[2], key[0], key[1]) - 0.5) * 0.35 * depth
            }
            pos.setXYZ(i, v.x, v.y, v.z)
        }
        g.computeVertexNormals()
        return g
    }, [])
}

function Rock({ theme }: { theme: SceneTheme }) {
    const geometry = useRockGeometry()
    useEffect(() => () => geometry.dispose(), [geometry])
    return (
        <group>
            {/* cuerpo de roca */}
            <mesh geometry={geometry} position={[0, -2.0, 0]} receiveShadow>
                <meshStandardMaterial color={theme.rock} flatShading roughness={0.95} />
            </mesh>
            {/* capa de tierra */}
            <mesh position={[0, -0.22, 0]}>
                <cylinderGeometry args={[4.22, 4.1, 0.2, 16]} />
                <meshStandardMaterial color="#5a3e2e" flatShading roughness={1} />
            </mesh>
            {/* pasto */}
            <mesh position={[0, -0.06, 0]} receiveShadow>
                <cylinderGeometry args={[4.3, 4.22, 0.14, 16]} />
                <meshStandardMaterial color={theme.grass} flatShading roughness={0.9} />
            </mesh>
        </group>
    )
}

function Deck({ theme }: { theme: SceneTheme }) {
    const planks = useMemo(() => {
        const base = new THREE.Color(theme.wood)
        return Array.from({ length: 7 }, (_, i) => {
            const c = base.clone().offsetHSL(0, 0, (hash3(i, 1, 2) - 0.5) * 0.08)
            return { z: -1.25 + i * 0.43, color: `#${c.getHexString()}` }
        })
    }, [theme.wood])
    const frame = useMemo(() => `#${new THREE.Color(theme.wood).offsetHSL(0, 0, -0.12).getHexString()}`, [theme.wood])

    return (
        <group position={[0, 0, 0.1]}>
            {/* estructura */}
            <mesh position={[0, 0.07, 0]} receiveShadow castShadow>
                <boxGeometry args={[3.6, 0.14, 3.1]} />
                <meshStandardMaterial color={frame} roughness={0.85} />
            </mesh>
            {/* tablones */}
            {planks.map((p, i) => (
                <mesh key={i} position={[0, 0.18, p.z]} receiveShadow>
                    <boxGeometry args={[3.5, 0.08, 0.4]} />
                    <meshStandardMaterial color={p.color} roughness={0.8} />
                </mesh>
            ))}
            {/* escalón de piedra */}
            <mesh position={[0, 0.05, 1.8]} receiveShadow castShadow>
                <boxGeometry args={[1.1, 0.1, 0.4]} />
                <meshStandardMaterial color="#8a8490" flatShading roughness={0.95} />
            </mesh>
        </group>
    )
}

function Torii({ theme }: { theme: SceneTheme }) {
    const lacquer = <meshStandardMaterial color={theme.accent} roughness={0.55} />
    const black = <meshStandardMaterial color="#141016" roughness={0.6} />
    return (
        <group position={[0, 0, -2.45]}>
            {[-1.35, 1.35].map(x => (
                <group key={x} position={[x, 0, 0]}>
                    <mesh position={[0, 1.35, 0]} castShadow>
                        <cylinderGeometry args={[0.1, 0.13, 2.7, 12]} />
                        {lacquer}
                    </mesh>
                    <mesh position={[0, 0.12, 0]} castShadow>
                        <cylinderGeometry args={[0.16, 0.17, 0.24, 12]} />
                        {black}
                    </mesh>
                </group>
            ))}
            {/* nuki */}
            <mesh position={[0, 2.15, 0]} castShadow>
                <boxGeometry args={[3.2, 0.14, 0.14]} />
                {lacquer}
            </mesh>
            {/* gakuzuka + placa */}
            <mesh position={[0, 2.4, 0]}>
                <boxGeometry args={[0.12, 0.4, 0.1]} />
                {lacquer}
            </mesh>
            <mesh position={[0, 2.4, 0.07]}>
                <boxGeometry args={[0.34, 0.42, 0.05]} />
                {black}
            </mesh>
            {/* kasagi */}
            <mesh position={[0, 2.66, 0]} castShadow>
                <boxGeometry args={[3.7, 0.16, 0.26]} />
                {lacquer}
            </mesh>
            <mesh position={[0, 2.79, 0]} castShadow>
                <boxGeometry args={[3.5, 0.1, 0.32]} />
                {black}
            </mesh>
            {/* puntas curvas hacia arriba */}
            {[-1, 1].map(s => (
                <mesh key={s} position={[s * 1.95, 2.84, 0]} rotation={[0, 0, s * 0.22]} castShadow>
                    <boxGeometry args={[0.55, 0.1, 0.32]} />
                    {black}
                </mesh>
            ))}
        </group>
    )
}

function StoneLantern({ position }: { position: [number, number, number] }) {
    const light = useRef<THREE.MeshStandardMaterial>(null)
    const halo = useRef<THREE.Sprite>(null)
    const seed = position[0] * 3.1
    useFrame((state) => {
        const t = state.clock.elapsedTime
        const f = 0.85 + Math.sin(t * 7 + seed) * 0.08 + Math.sin(t * 13.3 + seed) * 0.05
        if (light.current) light.current.emissiveIntensity = 2.2 * f
        if (halo.current) halo.current.scale.setScalar(1.1 * f)
    })
    const stone = <meshStandardMaterial color="#8d8794" flatShading roughness={0.95} />
    return (
        <group position={position}>
            <mesh position={[0, 0.07, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.3, 0.34, 0.14, 6]} />
                {stone}
            </mesh>
            <mesh position={[0, 0.42, 0]} castShadow>
                <cylinderGeometry args={[0.09, 0.11, 0.56, 6]} />
                {stone}
            </mesh>
            <mesh position={[0, 0.74, 0]} castShadow>
                <cylinderGeometry args={[0.27, 0.22, 0.09, 6]} />
                {stone}
            </mesh>
            {/* caja de luz */}
            <mesh position={[0, 0.93, 0]}>
                <boxGeometry args={[0.24, 0.26, 0.24]} />
                <meshStandardMaterial ref={light} color="#ffcf7a" emissive="#ffa040" emissiveIntensity={2.2} toneMapped={false} />
            </mesh>
            {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z], i) => (
                <mesh key={i} position={[x * 0.14, 0.93, z * 0.14]} castShadow>
                    <boxGeometry args={[0.05, 0.3, 0.05]} />
                    {stone}
                </mesh>
            ))}
            <mesh position={[0, 1.18, 0]} castShadow>
                <coneGeometry args={[0.42, 0.26, 6]} />
                {stone}
            </mesh>
            <mesh position={[0, 1.36, 0]}>
                <sphereGeometry args={[0.07, 8, 6]} />
                {stone}
            </mesh>
            <sprite ref={halo} position={[0, 0.93, 0]}>
                <spriteMaterial map={getSoftTexture()} color="#ffb060" transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
        </group>
    )
}

// ---------- FLORA ----------

function CherryTree({ position, scale = 1, pink = '#ff9ec4' }: { position: [number, number, number]; scale?: number; pink?: string }) {
    const blossoms = useMemo(() => {
        const base = new THREE.Color(pink)
        return [
            [0, 2.3, 0, 0.75], [0.6, 2.1, 0.2, 0.55], [-0.55, 2.0, -0.1, 0.6], [0.2, 2.75, -0.2, 0.5],
            [-0.2, 2.55, 0.45, 0.45], [0.75, 2.55, -0.35, 0.4], [-0.7, 2.45, 0.3, 0.38],
        ].map(([x, y, z, r], i) => ({
            pos: [x, y, z] as [number, number, number],
            r,
            color: `#${base.clone().offsetHSL(0, 0, (hash3(i, 3, 7) - 0.5) * 0.14).getHexString()}`,
        }))
    }, [pink])
    return (
        <group position={position} scale={scale}>
            <mesh position={[0, 0.75, 0]} rotation={[0, 0, 0.12]} castShadow>
                <cylinderGeometry args={[0.1, 0.17, 1.5, 7]} />
                <meshStandardMaterial color="#4a2e26" flatShading roughness={1} />
            </mesh>
            <mesh position={[-0.12, 1.75, 0]} rotation={[0, 0, -0.35]} castShadow>
                <cylinderGeometry args={[0.07, 0.1, 0.8, 6]} />
                <meshStandardMaterial color="#4a2e26" flatShading roughness={1} />
            </mesh>
            <mesh position={[0.25, 1.7, 0.05]} rotation={[0.2, 0, 0.6]} castShadow>
                <cylinderGeometry args={[0.05, 0.08, 0.7, 6]} />
                <meshStandardMaterial color="#4a2e26" flatShading roughness={1} />
            </mesh>
            {blossoms.map((b, i) => (
                <mesh key={i} position={b.pos} castShadow>
                    <icosahedronGeometry args={[b.r, 1]} />
                    <meshStandardMaterial color={b.color} flatShading roughness={0.8} emissive={b.color} emissiveIntensity={0.08} />
                </mesh>
            ))}
        </group>
    )
}

function PineTree({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
    const pads: [number, number, number, number][] = [
        [-0.3, 1.5, 0, 0.7], [0.45, 1.95, 0.1, 0.6], [-0.1, 2.4, -0.1, 0.55], [0.5, 1.3, -0.2, 0.45],
    ]
    return (
        <group position={position} scale={scale}>
            <mesh position={[0, 0.8, 0]} rotation={[0, 0, -0.15]} castShadow>
                <cylinderGeometry args={[0.08, 0.16, 1.6, 7]} />
                <meshStandardMaterial color="#3e2a22" flatShading roughness={1} />
            </mesh>
            <mesh position={[0.15, 1.9, 0]} rotation={[0, 0, 0.3]} castShadow>
                <cylinderGeometry args={[0.05, 0.08, 1.0, 6]} />
                <meshStandardMaterial color="#3e2a22" flatShading roughness={1} />
            </mesh>
            {pads.map(([x, y, z, r], i) => (
                <mesh key={i} position={[x, y, z]} scale={[1, 0.42, 1]} castShadow>
                    <icosahedronGeometry args={[r, 1]} />
                    <meshStandardMaterial color={i % 2 ? '#2c5a3a' : '#264f34'} flatShading roughness={0.9} />
                </mesh>
            ))}
        </group>
    )
}

function BambooGrove({ position }: { position: [number, number, number] }) {
    const group = useRef<THREE.Group>(null)
    const stalks = useMemo(() => Array.from({ length: 7 }, (_, i) => ({
        x: (hash3(i, 2, 9) - 0.5) * 1.3,
        z: (hash3(9, i, 2) - 0.5) * 1.1,
        h: 3.2 + hash3(i, i, 4) * 1.8,
        r: 0.05 + hash3(4, i, 1) * 0.03,
        phase: i * 1.7,
    })), [])
    useFrame((state) => {
        if (!group.current) return
        const t = state.clock.elapsedTime
        group.current.children.forEach((c, i) => {
            c.rotation.z = Math.sin(t * 0.8 + stalks[i].phase) * 0.03
            c.rotation.x = Math.cos(t * 0.6 + stalks[i].phase) * 0.02
        })
    })
    return (
        <group ref={group} position={position}>
            {stalks.map((s, i) => (
                <group key={i} position={[s.x, 0, s.z]}>
                    <mesh position={[0, s.h / 2, 0]} castShadow>
                        <cylinderGeometry args={[s.r, s.r * 1.1, s.h, 6]} />
                        <meshStandardMaterial color={i % 2 ? '#4f8a3e' : '#5f9a48'} flatShading roughness={0.7} />
                    </mesh>
                    {[0.25, 0.5, 0.75].map(k => (
                        <mesh key={k} position={[0, s.h * k, 0]}>
                            <cylinderGeometry args={[s.r * 1.35, s.r * 1.35, 0.04, 6]} />
                            <meshStandardMaterial color="#3a6a2e" roughness={0.8} />
                        </mesh>
                    ))}
                    {[0, 2.1, 4.2].map(a => (
                        <mesh key={a} position={[Math.cos(a) * 0.22, s.h - 0.1, Math.sin(a) * 0.22]} rotation={[0, -a, -1.1]} scale={[1, 1, 0.25]}>
                            <coneGeometry args={[0.09, 0.55, 4]} />
                            <meshStandardMaterial color="#5aa64a" flatShading side={THREE.DoubleSide} />
                        </mesh>
                    ))}
                </group>
            ))}
        </group>
    )
}

function DeadTree({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
    const wood = <meshStandardMaterial color="#1e1412" flatShading roughness={1} />
    return (
        <group position={position} scale={scale}>
            <mesh position={[0, 0.9, 0]} rotation={[0, 0, 0.1]} castShadow>
                <cylinderGeometry args={[0.06, 0.16, 1.8, 6]} />
                {wood}
            </mesh>
            <mesh position={[0.3, 1.6, 0]} rotation={[0, 0, -0.9]} castShadow>
                <cylinderGeometry args={[0.03, 0.06, 0.8, 5]} />
                {wood}
            </mesh>
            <mesh position={[-0.25, 1.4, 0.1]} rotation={[0.3, 0, 0.8]} castShadow>
                <cylinderGeometry args={[0.03, 0.06, 0.7, 5]} />
                {wood}
            </mesh>
            <mesh position={[0.05, 2.0, -0.1]} rotation={[-0.3, 0, 0.3]} castShadow>
                <cylinderGeometry args={[0.02, 0.04, 0.6, 5]} />
                {wood}
            </mesh>
        </group>
    )
}

function Flora({ theme }: { theme: SceneTheme }) {
    switch (theme.flora) {
        case 'cherry':
            return (
                <>
                    <CherryTree position={[-2.95, 0, -1.35]} scale={1.05} />
                    <CherryTree position={[3.05, 0, -1.75]} scale={0.8} pink="#ffb3d1" />
                </>
            )
        case 'bamboo':
            return (
                <>
                    <BambooGrove position={[-3.0, 0, -1.4]} />
                    <BambooGrove position={[3.1, 0, -1.2]} />
                </>
            )
        case 'dead':
            return (
                <>
                    <DeadTree position={[-3.0, 0, -1.3]} scale={1.1} />
                    <DeadTree position={[3.1, 0, -1.6]} scale={0.9} />
                </>
            )
        default:
            return (
                <>
                    <PineTree position={[-3.0, 0, -1.3]} scale={1.1} />
                    <PineTree position={[3.1, 0, -1.6]} scale={0.85} />
                </>
            )
    }
}

// ---------- DETALLES ----------

function Stones() {
    const stones = useMemo(() => [
        [-3.6, 0.06, 0.6, 0.22], [-3.3, 0.05, 1.3, 0.14], [3.5, 0.06, 0.9, 0.2],
        [2.4, 0.05, 2.6, 0.16], [-2.2, 0.05, 2.9, 0.18], [3.7, 0.05, -0.3, 0.13],
    ].map(([x, y, z, r], i) => ({ pos: [x, y, z] as [number, number, number], r, rot: hash3(i, 5, 5) * 3 })), [])
    return (
        <>
            {stones.map((s, i) => (
                <mesh key={i} position={s.pos} rotation={[s.rot, s.rot * 2, 0]} scale={[1, 0.6, 1]} castShadow receiveShadow>
                    <dodecahedronGeometry args={[s.r, 0]} />
                    <meshStandardMaterial color="#77727f" flatShading roughness={0.95} />
                </mesh>
            ))}
        </>
    )
}

// Bandera nobori con el kanji 忍 (shinobi), ondeando
function Nobori({ theme }: { theme: SceneTheme }) {
    const { geometry, texture, base } = useMemo(() => {
        const geometry = new THREE.PlaneGeometry(0.55, 1.5, 10, 16)
        geometry.translate(0.275, 0, 0) // borde izquierdo pegado al mástil
        const base = Float32Array.from(geometry.attributes.position.array)
        const canvas = document.createElement('canvas')
        canvas.width = 128
        canvas.height = 352
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = theme.accent === '#1a0d0a' ? '#6a1a10' : theme.accent
        ctx.fillRect(0, 0, 128, 352)
        ctx.fillStyle = 'rgba(0,0,0,0.25)'
        ctx.fillRect(0, 0, 128, 18)
        ctx.fillStyle = '#f6efe2'
        ctx.font = 'bold 96px "Noto Sans JP", "Yu Gothic", "Hiragino Sans", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('忍', 64, 120)
        ctx.font = 'bold 30px sans-serif'
        ctx.fillText('NINJA', 64, 250)
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        return { geometry, texture, base }
    }, [theme.accent])

    useEffect(() => () => { geometry.dispose(); texture.dispose() }, [geometry, texture])

    const cloth = useRef<THREE.Mesh>(null)

    useFrame((state) => {
        if (!cloth.current) return
        const t = state.clock.elapsedTime
        const geo = cloth.current.geometry
        const pos = geo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < pos.count; i++) {
            const x = base[i * 3]
            const y = base[i * 3 + 1]
            const k = x / 0.55 // 0 en el mástil, 1 en la punta
            pos.setZ(i, Math.sin(t * 2.4 + x * 6 + y * 1.5) * 0.08 * k)
        }
        pos.needsUpdate = true
        geo.computeVertexNormals()
    })

    return (
        <group position={[2.1, 0, -0.95]} rotation={[0, -0.5, 0]}>
            <mesh position={[0, 1.25, 0]} castShadow>
                <cylinderGeometry args={[0.03, 0.035, 2.5, 6]} />
                <meshStandardMaterial color="#2a1e18" roughness={0.8} />
            </mesh>
            <mesh position={[0.29, 2.45, 0]}>
                <cylinderGeometry args={[0.015, 0.015, 0.6, 5]} />
                <meshStandardMaterial color="#2a1e18" />
            </mesh>
            <mesh ref={cloth} geometry={geometry} position={[0.02, 1.68, 0]} castShadow>
                <meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.85} />
            </mesh>
        </group>
    )
}

// Soporte con dos katanas
function KatanaStand() {
    const lacquer = <meshStandardMaterial color="#2a0f0c" roughness={0.4} />
    return (
        <group position={[1.25, DECK_TOP, 0.85]} rotation={[0, -0.6, 0]} scale={0.9}>
            <mesh position={[0, 0.03, 0]} castShadow>
                <boxGeometry args={[0.9, 0.06, 0.22]} />
                {lacquer}
            </mesh>
            {[-0.32, 0.32].map(x => (
                <mesh key={x} position={[x, 0.22, 0]} castShadow>
                    <boxGeometry args={[0.06, 0.38, 0.12]} />
                    {lacquer}
                </mesh>
            ))}
            {[0.24, 0.38].map((y, i) => (
                <group key={y} position={[0, y, 0.02]}>
                    {/* saya */}
                    <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                        <cylinderGeometry args={[0.022, 0.022, 0.75, 8]} />
                        <meshStandardMaterial color={i ? '#14141a' : '#3a1010'} roughness={0.25} metalness={0.2} />
                    </mesh>
                    {/* tsuba */}
                    <mesh position={[-0.39, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.045, 0.045, 0.015, 12]} />
                        <meshStandardMaterial color="#c9a24a" metalness={0.8} roughness={0.3} />
                    </mesh>
                    {/* tsuka */}
                    <mesh position={[-0.52, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.02, 0.02, 0.24, 8]} />
                        <meshStandardMaterial color="#e8e0d0" roughness={0.9} />
                    </mesh>
                </group>
            ))}
        </group>
    )
}

// Rocas chicas flotando alrededor de la isla
function FloatingRocks({ theme }: { theme: SceneTheme }) {
    const group = useRef<THREE.Group>(null)
    const rocks = useMemo(() => [
        { pos: [-5.6, -0.8, -1.5], s: 0.45, phase: 0 },
        { pos: [5.4, -1.6, 0.6], s: 0.35, phase: 2 },
        { pos: [4.6, 0.6, -3.6], s: 0.28, phase: 4 },
        { pos: [-4.8, -2.4, 2.2], s: 0.3, phase: 1 },
    ], [])
    useFrame((state) => {
        if (!group.current) return
        const t = state.clock.elapsedTime
        group.current.children.forEach((c, i) => {
            c.position.y = rocks[i].pos[1] + Math.sin(t * 0.7 + rocks[i].phase) * 0.18
            c.rotation.y = t * 0.15 + rocks[i].phase
        })
    })
    return (
        <group ref={group}>
            {rocks.map((r, i) => (
                <group key={i} position={r.pos as [number, number, number]} scale={r.s}>
                    <mesh position={[0, -0.6, 0]} rotation={[Math.PI, 0, 0]}>
                        <coneGeometry args={[1, 1.6, 6]} />
                        <meshStandardMaterial color={theme.rock} flatShading roughness={0.95} />
                    </mesh>
                    <mesh position={[0, 0.25, 0]}>
                        <cylinderGeometry args={[1.02, 1, 0.12, 6]} />
                        <meshStandardMaterial color={theme.grass} flatShading />
                    </mesh>
                </group>
            ))}
        </group>
    )
}

export default function Island({ theme }: { theme: SceneTheme }) {
    return (
        <group>
            <Rock theme={theme} />
            <Deck theme={theme} />
            <Torii theme={theme} />
            <StoneLantern position={[-2.45, 0, 1.35]} />
            <StoneLantern position={[2.45, 0, 1.55]} />
            <Flora theme={theme} />
            <Stones />
            <Nobori theme={theme} />
            <KatanaStand />
            <FloatingRocks theme={theme} />
        </group>
    )
}
