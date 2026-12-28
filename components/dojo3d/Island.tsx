'use client'

import { useContext, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneTheme } from './theme'
import { getSoftTexture, makeRandom } from './textures'
import { ISLAND_RADIUS, ISLAND_SEGMENTS, TREE_SPOTS, isOccupied } from './layout'
import StaticBatch from './StaticBatch'
import type { SlotId, SlotState } from '@/lib/island/progress'
import { SlotDrop } from './SlotDrop'
import { NightContext } from './night-context'

// Altura de la superficie de la tarima: el fuego y el ninja se apoyan acá.
export const DECK_TOP = 0.22

// Ruido determinístico por posición (los vértices duplicados de la costura reciben lo mismo)
function hash3(x: number, y: number, z: number) {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    return s - Math.floor(s)
}

function useRockGeometry(radius: number, height: number, segments: number) {
    return useMemo(() => {
        const h2 = height / 2
        const g = new THREE.CylinderGeometry(radius - 0.05, 0.5 * (radius / ISLAND_RADIUS), height, segments, 8, false)
        const pos = g.attributes.position as THREE.BufferAttribute
        const v = new THREE.Vector3()
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i)
            const key = [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100] as const
            if (v.y < h2 - 0.01) {
                const n = hash3(key[0], key[1], key[2])
                const depth = (h2 - v.y) / height // más irregular hacia abajo
                const r = 1 + (n - 0.5) * (0.35 + depth * 0.4)
                v.x *= r
                v.z *= r
                v.y += (hash3(key[2], key[0], key[1]) - 0.5) * 0.35 * depth
            }
            pos.setXYZ(i, v.x, v.y, v.z)
        }
        // Vetas por altura (estratos) y más oscuro hacia la punta: multiplica el color del tema
        const colors = new Float32Array(pos.count * 3)
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i)
            const n = hash3(Math.round(pos.getX(i) * 10), Math.round(y * 10), Math.round(pos.getZ(i) * 10))
            const band = 0.82 + 0.18 * Math.sin(y * 3.4 + n * 1.5)
            const depth = 0.55 + 0.45 * THREE.MathUtils.clamp((y + h2) / height, 0, 1)
            const k = band * depth
            // cerca del borde superior un tinte tierra cálido
            const warm = THREE.MathUtils.smoothstep(y, h2 - 0.9, h2) * 0.25
            colors[i * 3] = k * (1 + warm * 0.6)
            colors[i * 3 + 1] = k * (1 + warm * 0.2)
            colors[i * 3 + 2] = k * (1 - warm * 0.3)
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        g.computeVertexNormals()
        return g
    }, [radius, height, segments])
}

// Pasto que "chorrea" por el borde de la isla, estilo isla flotante de dibujo animado
function GrassDrips({ color, radius = ISLAND_RADIUS, count = 56 }: { color: string; radius?: number; count?: number }) {
    const ref = useRef<THREE.InstancedMesh>(null)
    useEffect(() => {
        const mesh = ref.current
        if (!mesh) return
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)
        const p = new THREE.Vector3()
        const sc = new THREE.Vector3()
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + hash3(i, 7, 3) * 0.08
            const len = 0.18 + hash3(i, 1, 9) * 0.5
            const w = 0.14 + hash3(3, i, 5) * 0.14
            p.set(Math.sin(a) * (radius + 0.04), -0.12 - len / 2, Math.cos(a) * (radius + 0.04))
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a).multiply(flip)
            sc.set(w, len, w)
            m.compose(p, q, sc)
            mesh.setMatrixAt(i, m)
        }
        mesh.instanceMatrix.needsUpdate = true
    }, [radius, count])
    return (
        <instancedMesh ref={ref} args={[undefined, undefined, count]}>
            <coneGeometry args={[1, 1, 5]} />
            <meshStandardMaterial color={color} flatShading roughness={0.9} />
        </instancedMesh>
    )
}

// Roca + tierra + pasto de una isla flotante (la principal y las islitas del archipiélago)
export function IslandRock({ theme, radius = ISLAND_RADIUS, height = 5, segments = ISLAND_SEGMENTS, drips = 56 }: { theme: SceneTheme; radius?: number; height?: number; segments?: number; drips?: number }) {
    const geometry = useRockGeometry(radius, height, segments)
    useEffect(() => () => geometry.dispose(), [geometry])
    return (
        <group>
            {/* cuerpo de roca */}
            <mesh geometry={geometry} position={[0, -height / 2 - 0.3, 0]} receiveShadow>
                <meshStandardMaterial color={theme.rock} vertexColors flatShading roughness={0.95} />
            </mesh>
            {/* capa de tierra */}
            <mesh position={[0, -0.22, 0]}>
                <cylinderGeometry args={[radius + 0.02, radius - 0.1, 0.2, segments]} />
                <meshStandardMaterial color="#5a3e2e" flatShading roughness={1} />
            </mesh>
            {/* pasto */}
            <mesh position={[0, -0.06, 0]} receiveShadow>
                <cylinderGeometry args={[radius + 0.1, radius + 0.02, 0.14, segments]} />
                <meshStandardMaterial color={theme.grass} flatShading roughness={0.9} />
            </mesh>
            {drips > 0 && <GrassDrips color={theme.grass} radius={radius} count={drips} />}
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

export function StoneLantern({ position, lit = true }: { position: [number, number, number]; lit?: boolean }) {
    const light = useRef<THREE.MeshStandardMaterial>(null)
    const halo = useRef<THREE.Sprite>(null)
    const night = useContext(NightContext)
    const seed = position[0] * 3.1
    const haloSize = night ? 2.1 : 1.1
    useFrame((state) => {
        const t = state.clock.elapsedTime
        const f = 0.85 + Math.sin(t * 7 + seed) * 0.08 + Math.sin(t * 13.3 + seed) * 0.05
        if (light.current) light.current.emissiveIntensity = 2.2 * f
        if (halo.current) halo.current.scale.setScalar(haloSize * f)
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
            {/* caja de luz (apagada: papel gris, se fusiona con la piedra) */}
            <mesh position={[0, 0.93, 0]}>
                <boxGeometry args={[0.24, 0.26, 0.24]} />
                {lit
                    ? <meshStandardMaterial ref={light} color="#ffcf7a" emissive="#ffa040" emissiveIntensity={2.2} toneMapped={false} />
                    : <meshStandardMaterial color="#8a8378" roughness={0.9} />}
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
            {lit && (
                <sprite ref={halo} position={[0, 0.93, 0]}>
                    <spriteMaterial map={getSoftTexture()} color="#ffb060" transparent opacity={night ? 0.8 : 0.55} depthWrite={false} blending={THREE.AdditiveBlending} />
                </sprite>
            )}
            {/* de noche: charco de luz cálida en el pasto */}
            {lit && night && (
                <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
                    <planeGeometry args={[2.4, 2.4]} />
                    <meshBasicMaterial map={getSoftTexture()} color="#ff9a40" transparent opacity={0.45} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
                </mesh>
            )}
        </group>
    )
}

// ---------- FLORA ----------

export function CherryTree({ position, scale = 1, pink = '#ff9ec4', bare = false }: { position: [number, number, number]; scale?: number; pink?: string; bare?: boolean }) {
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
            {!bare && blossoms.map((b, i) => (
                <mesh key={i} position={b.pos} castShadow>
                    <icosahedronGeometry args={[b.r, 1]} />
                    <meshStandardMaterial color={b.color} flatShading roughness={0.8} emissive={b.color} emissiveIntensity={0.08} />
                </mesh>
            ))}
        </group>
    )
}

export function PineTree({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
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

// seed: varía la forma (islitas con varios bambusales); desaturate: zona todavía bloqueada.
// still: no se mece ni se fusiona por su cuenta, para que el StaticBatch de afuera lo junte todo
export function BambooGrove({ position, seed = 0, desaturate = 0, still = false }: { position: [number, number, number]; seed?: number; desaturate?: number; still?: boolean }) {
    const group = useRef<THREE.Group>(null)
    const stalks = useMemo(() => Array.from({ length: 7 }, (_, i) => ({
        x: (hash3(i + seed * 7, 2, 9) - 0.5) * 1.3,
        z: (hash3(9, i + seed * 7, 2) - 0.5) * 1.1,
        h: 3.2 + hash3(i + seed * 7, i, 4) * 1.8,
        r: 0.05 + hash3(4, i + seed * 7, 1) * 0.03,
    })), [seed])
    const phase = position[0] * 1.7 + position[2]
    // el grupo entero se mece (un solo dibujo gracias a StaticBatch)
    useFrame((state) => {
        if (!group.current || still) return
        const t = state.clock.elapsedTime
        group.current.rotation.z = Math.sin(t * 0.8 + phase) * 0.025
        group.current.rotation.x = Math.cos(t * 0.6 + phase) * 0.018
    })
    const body = stalks.map((s, i) => (
                <group key={i} position={[s.x, 0, s.z]}>
                    <mesh position={[0, s.h / 2, 0]} castShadow>
                        <cylinderGeometry args={[s.r, s.r * 1.1, s.h, 6]} />
                        <meshStandardMaterial color={i % 2 ? '#4f8a3e' : '#5f9a48'} flatShading roughness={0.7} />
                    </mesh>
                    {[0.25, 0.5, 0.75].map(k => (
                        <mesh key={k} position={[0, s.h * k, 0]}>
                            <cylinderGeometry args={[s.r * 1.35, s.r * 1.35, 0.04, 6]} />
                            <meshStandardMaterial color="#3a6a2e" flatShading roughness={0.7} />
                        </mesh>
                    ))}
                    {[0, 2.1, 4.2].map(a => (
                        <mesh key={a} position={[Math.cos(a) * 0.22, s.h - 0.1, Math.sin(a) * 0.22]} rotation={[0, -a, -1.1]} scale={[1, 1, 0.25]}>
                            <coneGeometry args={[0.09, 0.55, 4]} />
                            <meshStandardMaterial color="#5aa64a" flatShading side={THREE.DoubleSide} />
                        </mesh>
                    ))}
                </group>
            ))
    return (
        <group ref={group} position={position}>
            {still ? body : <StaticBatch desaturate={desaturate}>{body}</StaticBatch>}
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

// Árboles en TREE_SPOTS: sólo los índices pedidos. bare = dormidos (cerezos sin flores).
function Flora({ theme, only, bare = false }: { theme: SceneTheme; only: number[]; bare?: boolean }) {
    const at = (i: number): [number, number, number] => [TREE_SPOTS[i].x, 0, TREE_SPOTS[i].z]
    const tree = (i: number) => {
        switch (theme.flora) {
            case 'cherry': {
                const cherry: Record<number, { scale: number; pink?: string }> = {
                    0: { scale: 1.2 }, 1: { scale: 1.0, pink: '#ffb3d1' }, 3: { scale: 0.9, pink: '#ffc4dc' }, 4: { scale: 1.05 },
                }
                const c = cherry[i]
                return c
                    ? <CherryTree key={i} position={at(i)} scale={c.scale} pink={c.pink} bare={bare} />
                    : <PineTree key={i} position={at(i)} scale={1.0} />
            }
            case 'bamboo':
                return <BambooGrove key={i} position={at(i)} />
            case 'dead':
                return <DeadTree key={i} position={at(i)} scale={0.9 + (i % 3) * 0.15} />
            default:
                return <PineTree key={i} position={at(i)} scale={0.85 + (i % 3) * 0.15} />
        }
    }
    return <>{only.map(tree)}</>
}

// ---------- DETALLES ----------

function Stones() {
    const stones = useMemo(() => {
        const rand = makeRandom(2024)
        const out: { pos: [number, number, number]; r: number; rot: number }[] = []
        let guard = 0
        while (out.length < 16 && guard++ < 400) {
            const a = rand() * Math.PI * 2
            const d = 2.5 + rand() * (ISLAND_RADIUS - 2.9)
            const x = Math.sin(a) * d
            const z = Math.cos(a) * d
            if (isOccupied(x, z, 0.25)) continue
            const r = 0.1 + rand() * 0.16
            out.push({ pos: [x, r * 0.3, z], r, rot: rand() * 3 })
        }
        return out
    }, [])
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

// Detalles sobre la tarima: bonsái en maceta
function DeckBonsai() {
    const pot = <meshStandardMaterial color="#3b4a6b" roughness={0.4} />
    return (
        <group position={[0, DECK_TOP, 0]}>
            {/* bonsái (esquina trasera izquierda) */}
            <group position={[-1.45, 0, -1.0]}>
                <mesh position={[0, 0.07, 0]} castShadow>
                    <cylinderGeometry args={[0.2, 0.15, 0.14, 8]} />
                    {pot}
                </mesh>
                <mesh position={[0.02, 0.24, 0]} rotation={[0, 0, -0.35]} castShadow>
                    <cylinderGeometry args={[0.025, 0.045, 0.3, 6]} />
                    <meshStandardMaterial color="#4a3326" flatShading />
                </mesh>
                {([[0.1, 0.42, 0, 0.16], [-0.08, 0.36, 0.05, 0.12], [0.02, 0.5, -0.05, 0.1]] as const).map(([x, y, z, r], i) => (
                    <mesh key={i} position={[x, y, z]} scale={[1, 0.55, 1]} castShadow>
                        <icosahedronGeometry args={[r, 0]} />
                        <meshStandardMaterial color={i ? '#3f7a45' : '#356b3c'} flatShading />
                    </mesh>
                ))}
            </group>
        </group>
    )
}

// Detalles sobre la tarima: juego de té
function TeaSet() {
    const ceramic = <meshStandardMaterial color="#e9e2d4" roughness={0.35} />
    return (
        <group position={[0, DECK_TOP, 0]}>
            {/* juego de té (esquina delantera izquierda) */}
            <group position={[-1.3, 0, 1.25]} rotation={[0, 0.4, 0]}>
                <mesh position={[0, 0.1, 0]} castShadow>
                    <boxGeometry args={[0.55, 0.04, 0.38]} />
                    <meshStandardMaterial color="#2a1410" roughness={0.35} />
                </mesh>
                {[[-0.22, -0.14], [0.22, -0.14], [-0.22, 0.14], [0.22, 0.14]].map(([x, z], i) => (
                    <mesh key={i} position={[x, 0.04, z]}>
                        <boxGeometry args={[0.04, 0.08, 0.04]} />
                        <meshStandardMaterial color="#2a1410" />
                    </mesh>
                ))}
                <mesh position={[-0.08, 0.19, 0]} castShadow>
                    <sphereGeometry args={[0.08, 10, 8]} />
                    {ceramic}
                </mesh>
                <mesh position={[0.02, 0.2, 0]} rotation={[0, 0, -1.1]}>
                    <cylinderGeometry args={[0.01, 0.018, 0.1, 6]} />
                    {ceramic}
                </mesh>
                {[[0.14, -0.06], [0.16, 0.09]].map(([x, z], i) => (
                    <mesh key={i} position={[x, 0.15, z]}>
                        <cylinderGeometry args={[0.035, 0.028, 0.05, 8]} />
                        {ceramic}
                    </mesh>
                ))}
            </group>
        </group>
    )
}

// Rocas chicas flotando alrededor de la isla
function FloatingRocks({ theme }: { theme: SceneTheme }) {
    const group = useRef<THREE.Group>(null)
    const rocks = useMemo(() => [
        { pos: [-8.6, -0.6, -2.2], s: 0.6, phase: 0 },
        { pos: [7.6, -1.8, 4.6], s: 0.45, phase: 2 },   // lejos de las islitas del archipiélago
        { pos: [6.6, 1.2, -6.0], s: 0.38, phase: 4 },
        { pos: [-7.2, -3.0, 3.8], s: 0.4, phase: 1 },
        { pos: [-3.5, 1.8, -8.6], s: 0.3, phase: 3 },
        { pos: [3.8, -3.6, 7.0], s: 0.32, phase: 5 },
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
                  <StaticBatch>
                    <mesh position={[0, -0.6, 0]} rotation={[Math.PI, 0, 0]}>
                        <coneGeometry args={[1, 1.6, 6]} />
                        <meshStandardMaterial color={theme.rock} flatShading roughness={0.95} />
                    </mesh>
                    <mesh position={[0, 0.25, 0]}>
                        <cylinderGeometry args={[1.02, 1, 0.12, 6]} />
                        <meshStandardMaterial color={theme.grass} flatShading />
                    </mesh>
                  </StaticBatch>
                </group>
            ))}
        </group>
    )
}

// Qué árboles (índice en TREE_SPOTS) trae cada pieza de la escalera
const TREE_SLOTS: [SlotId, number[]][] = [['tree_1', [0]], ['trees_2', [1, 2]], ['trees_3', [3, 4]]]

// Piezas de la escalera que dibuja este archivo, en el estado pedido (despierta o dormida)
function SlotPieces({ theme, states, want, skip }: { theme: SceneTheme; states: Record<SlotId, SlotState>; want: SlotState; skip?: SlotId[] }) {
    const on = (id: SlotId) => states[id] === want && !skip?.includes(id)
    const asleep = want === 'asleep'
    const trees = TREE_SLOTS.filter(([id]) => on(id)).flatMap(([, idx]) => idx)
    return (
        <>
            {on('path') && <Stones />}
            {on('katana') && <KatanaStand />}
            {on('tea') && <TeaSet />}
            {on('bonsai') && <DeckBonsai />}
            {on('nobori') && <Nobori theme={theme} />}
            {on('lantern_l') && <StoneLantern position={[-2.45, 0, 1.35]} lit={!asleep} />}
            {on('lantern_r') && <StoneLantern position={[2.45, 0, 1.55]} lit={!asleep} />}
            {on('torii') && <Torii theme={theme} />}
            {trees.length > 0 && <Flora theme={theme} only={trees} bare={asleep} />}
        </>
    )
}

const keyOf = (states: Record<SlotId, SlotState>, want: SlotState, skip: SlotId[] = []) =>
    (Object.keys(states) as SlotId[]).filter(id => states[id] === want && !skip.includes(id)).join(',')

const NONE: SlotId[] = []

// estado donde sólo una pieza está despierta (para dibujarla sola mientras cae)
const only = (states: Record<SlotId, SlotState>, id: SlotId) =>
    Object.fromEntries((Object.keys(states) as SlotId[]).map(k => [k, k === id ? 'awake' : 'hidden'])) as Record<SlotId, SlotState>

// isolate: piezas recién ganadas que se dibujan aparte para caer del cielo (ver SlotDrop)
export default function Island({ theme, states, isolate = NONE }: { theme: SceneTheme; states: Record<SlotId, SlotState>; isolate?: SlotId[] }) {
    const asleepKey = keyOf(states, 'asleep')
    return (
        <group>
            <IslandRock theme={theme} />
            {/* todo lo fijo se une en pocas mallas (rendimiento en celular); se rearma si cambia el progreso */}
            <StaticBatch key={'awake:' + keyOf(states, 'awake', isolate)}>
                <Deck theme={theme} />
                <SlotPieces theme={theme} states={states} want="awake" skip={isolate} />
            </StaticBatch>
            {isolate.map(id => (
                <SlotDrop key={id} id={id}>
                    <SlotPieces theme={theme} states={only(states, id)} want="awake" />
                </SlotDrop>
            ))}
            {asleepKey && (
                <StaticBatch key={'asleep:' + asleepKey} desaturate={0.85}>
                    <SlotPieces theme={theme} states={states} want="asleep" />
                </StaticBatch>
            )}
            <FloatingRocks theme={theme} />
        </group>
    )
}
