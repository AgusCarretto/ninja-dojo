'use client'
// Archipiélago: las islitas que se abren por nivel (lib/island/zones.ts), sus puentes
// colgantes y las que todavía están bloqueadas, hundidas entre nubes con su cartel.
// Todo lo fijo de cada islita se une con StaticBatch (pocos dibujos en el celu). Las
// islitas quedan fuera del mapa de sombras de la luz principal: usan sombras de contacto
// falsas (discos de pasto más oscuro) bajo cada pieza.

import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneTheme } from '../theme'
import StaticBatch from '../StaticBatch'
import { BambooGrove, CherryTree, IslandRock, StoneLantern } from '../Island'
import { getRakedSandTexture, getSoftTexture, makeRandom } from '../textures'
import { isTap } from '../camera-math'
import { ZONES, zoneLockLabel, type ZoneDef, type ZoneId, type ZoneState } from '@/lib/island/zones'

type V3 = [number, number, number]

export interface ZoneReveal {
    id: ZoneId
    /** 0 → 1: la islita sube de las nubes (0–0.6) y se arma el puente (0.45–0.95) */
    t: React.RefObject<number>
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeOutBack = (x: number) => {
    const c1 = 1.4
    const c3 = c1 + 1
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
}
const darker = (c: string, k: number) => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`

// ---------- piezas chicas ----------

// Sombra de contacto falsa: disco de pasto más oscuro apenas sobre el pasto
function Blob({ x, z, r, grass }: { x: number; z: number; r: number; grass: string }) {
    return (
        <mesh position={[x, 0.018, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[r, 14]} />
            <meshStandardMaterial color={darker(grass, 0.66)} roughness={1} />
        </mesh>
    )
}

function MossRock({ p, s, rot = 0, moss = '#5f8a3e', snow = false }: { p: V3; s: number; rot?: number; moss?: string | null; snow?: boolean }) {
    return (
        <group position={p} rotation={[0, rot, 0]}>
            <mesh position={[0, s * 0.45, 0]} scale={[s, s * 0.8, s * 0.9]} castShadow>
                <icosahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#858091" flatShading roughness={0.95} />
            </mesh>
            {moss && (
                <mesh position={[0, s * 1.02, 0]} scale={[s * 0.75, s * 0.22, s * 0.7]}>
                    <icosahedronGeometry args={[1, 0]} />
                    <meshStandardMaterial color={moss} flatShading roughness={0.9} />
                </mesh>
            )}
            {snow && (
                <mesh position={[0, s * 1.02, 0]} scale={[s * 0.8, s * 0.2, s * 0.75]}>
                    <icosahedronGeometry args={[1, 1]} />
                    <meshStandardMaterial color="#f4f6fb" flatShading roughness={0.7} />
                </mesh>
            )}
        </group>
    )
}

function Fern({ p, s = 1, color = '#4f8f3c' }: { p: V3; s?: number; color?: string }) {
    return (
        <group position={p} scale={s}>
            {[0, 1.26, 2.51, 3.77, 5.03].map((a, i) => (
                <mesh key={i} position={[Math.cos(a) * 0.1, 0.15, Math.sin(a) * 0.1]} rotation={[Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75]} scale={[1, 1, 0.3]}>
                    <coneGeometry args={[0.08, 0.42, 4]} />
                    <meshStandardMaterial color={i % 2 ? color : darker(color, 0.85)} flatShading roughness={0.85} />
                </mesh>
            ))}
        </group>
    )
}

// Piedras planas de un caminito, de `a` a `b`
function SteppingStones({ a, b, n }: { a: [number, number]; b: [number, number]; n: number }) {
    const stones = useMemo(() => {
        const rand = makeRandom(Math.round((a[0] + b[1]) * 100))
        return Array.from({ length: n }, (_, i) => {
            const t = n === 1 ? 0.5 : i / (n - 1)
            return {
                x: a[0] + (b[0] - a[0]) * t + (rand() - 0.5) * 0.18,
                z: a[1] + (b[1] - a[1]) * t + (rand() - 0.5) * 0.18,
                r: 0.17 + rand() * 0.07,
                ry: rand() * 3,
            }
        })
    }, [a, b, n])
    return (
        <>
            {stones.map((s, i) => (
                <mesh key={i} position={[s.x, 0.03, s.z]} rotation={[0, s.ry, 0]} receiveShadow>
                    <cylinderGeometry args={[s.r, s.r * 1.08, 0.06, 7]} />
                    <meshStandardMaterial color="#9d97a2" flatShading roughness={0.95} />
                </mesh>
            ))}
        </>
    )
}

// ---------- 🎋 Bosque de Bambú ----------

// Los tres bambusales se mecen juntos: 2 dibujos en vez de 6
function Sway({ children, phase }: { children: React.ReactNode; phase: number }) {
    const g = useRef<THREE.Group>(null)
    useFrame((state) => {
        if (!g.current) return
        const t = state.clock.elapsedTime
        g.current.rotation.z = Math.sin(t * 0.8 + phase) * 0.02
        g.current.rotation.x = Math.cos(t * 0.6 + phase) * 0.015
    })
    return <group ref={g}>{children}</group>
}

function BambooContent({ grass, lit, desaturate }: { grass: string; lit: boolean; desaturate: number }) {
    const groves = (
        <>
            <BambooGrove position={[-1.3, 0, -1.1]} seed={3} desaturate={desaturate} still />
            <BambooGrove position={[1.4, 0, -1.5]} seed={5} desaturate={desaturate} still />
            <BambooGrove position={[0.1, 0, -2.5]} seed={8} desaturate={desaturate} still />
        </>
    )
    return (
        <>
            {/* bloqueada: quieto y fundido con el resto; abierta: se mece en su propio grupo */}
            {desaturate > 0 ? groves : <Sway phase={1.3}><StaticBatch>{groves}</StaticBatch></Sway>}
            <Blob x={-1.3} z={-1.1} r={0.95} grass={grass} />
            <Blob x={1.4} z={-1.5} r={0.8} grass={grass} />
            <Blob x={0.1} z={-2.5} r={0.65} grass={grass} />
            <StoneLantern position={[1.7, 0, 0.9]} lit={lit} />
            <Fern p={[-0.3, 0, -0.2]} s={1.1} />
            <Fern p={[0.55, 0, -0.75]} s={0.9} />
            <Fern p={[-2.2, 0, 0.2]} s={1.0} />
            <Fern p={[2.3, 0, -0.4]} s={0.8} />
            <MossRock p={[-2.0, 0, -0.6]} s={0.32} rot={0.4} />
            <MossRock p={[0.9, 0, 0.3]} s={0.2} rot={1.3} />
            <MossRock p={[-0.7, 0, 1.6]} s={0.26} rot={2.2} />
            <SteppingStones a={[2.35, 1.6]} b={[0.4, 0.4]} n={5} />
        </>
    )
}

// ---------- ♨️ Aguas Termales ----------

function SnowMonkey({ p, ry }: { p: V3; ry: number }) {
    const fur = '#9a8a7c'
    return (
        <group position={p} rotation={[0, ry, 0]}>
            <mesh position={[0, 0.1, 0]} scale={[1, 0.85, 0.95]}>
                <sphereGeometry args={[0.2, 10, 8]} />
                <meshStandardMaterial color={fur} flatShading roughness={1} />
            </mesh>
            <mesh position={[0, 0.33, 0.04]}>
                <sphereGeometry args={[0.14, 10, 8]} />
                <meshStandardMaterial color={fur} flatShading roughness={1} />
            </mesh>
            <mesh position={[0, 0.32, 0.15]} scale={[1, 1.1, 0.55]}>
                <sphereGeometry args={[0.085, 10, 8]} />
                <meshStandardMaterial color="#e49a96" flatShading roughness={0.8} />
            </mesh>
            {[-1, 1].map(s => (
                <group key={s}>
                    <mesh position={[s * 0.03, 0.345, 0.19]}>
                        <sphereGeometry args={[0.014, 6, 5]} />
                        <meshStandardMaterial color="#2a1c18" roughness={0.6} />
                    </mesh>
                    <mesh position={[s * 0.13, 0.34, 0.02]}>
                        <sphereGeometry args={[0.035, 6, 5]} />
                        <meshStandardMaterial color="#d48c88" flatShading roughness={0.9} />
                    </mesh>
                    <mesh position={[s * 0.17, 0.12, 0.1]} rotation={[0.6, 0, s * 0.3]} scale={[0.55, 1, 0.55]}>
                        <sphereGeometry args={[0.09, 8, 6]} />
                        <meshStandardMaterial color={fur} flatShading roughness={1} />
                    </mesh>
                </group>
            ))}
            {/* toallita en la cabeza */}
            <mesh position={[0, 0.46, 0.02]} rotation={[0, 0.3, 0.08]}>
                <boxGeometry args={[0.16, 0.04, 0.12]} />
                <meshStandardMaterial color="#f5f2ea" flatShading roughness={0.9} />
            </mesh>
        </group>
    )
}

// Vapor que sube de la pileta: ~22 puntos suaves que suben, se abren y vuelven a empezar
function Steam({ center, radius }: { center: V3; radius: number }) {
    const ref = useRef<THREE.Points>(null)
    const seeds = useMemo(() => {
        const rand = makeRandom(41)
        return Array.from({ length: 22 }, () => ({ a: rand() * Math.PI * 2, r: Math.sqrt(rand()) * radius, ph: rand(), sp: 0.22 + rand() * 0.18 }))
    }, [radius])
    const geometry = useMemo(() => {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.length * 3), 3))
        return g
    }, [seeds])
    useEffect(() => () => geometry.dispose(), [geometry])
    useFrame((state) => {
        const pts = ref.current
        if (!pts) return
        const pos = pts.geometry.getAttribute('position') as THREE.BufferAttribute
        const t = state.clock.elapsedTime
        seeds.forEach((s, i) => {
            const k = (t * s.sp + s.ph) % 1
            const spread = 1 + k * 0.6
            pos.setXYZ(
                i,
                center[0] + Math.cos(s.a + t * 0.2) * s.r * spread + Math.sin(t * 0.7 + i) * 0.08,
                center[1] + k * 1.6,
                center[2] + Math.sin(s.a + t * 0.2) * s.r * spread,
            )
        })
        pos.needsUpdate = true
    })
    return (
        <points ref={ref} geometry={geometry} frustumCulled={false}>
            <pointsMaterial map={getSoftTexture()} color="#ffffff" size={0.9} sizeAttenuation transparent opacity={0.26} depthWrite={false} />
        </points>
    )
}

function OnsenContent({ grass, lit }: { grass: string; lit: boolean }) {
    const ring = useMemo(() => {
        const rand = makeRandom(7)
        return Array.from({ length: 15 }, (_, i) => {
            const a = (i / 15) * Math.PI * 2
            return { x: 0.2 + Math.cos(a) * 1.32, z: -0.5 + Math.sin(a) * 1.26, s: 0.19 + rand() * 0.15, ry: rand() * 3, snow: i % 3 === 0 }
        })
    }, [])
    return (
        <>
            {/* pileta: piso oscuro + agua turquesa lechosa */}
            <mesh position={[0.2, 0.012, -0.5]}>
                <cylinderGeometry args={[1.28, 1.28, 0.03, 20]} />
                <meshStandardMaterial color={darker('#5d6a70', 1)} flatShading roughness={1} />
            </mesh>
            <mesh position={[0.2, 0.05, -0.5]}>
                <cylinderGeometry args={[1.18, 1.18, 0.04, 24]} />
                <meshStandardMaterial color="#9fe6dc" emissive="#4fc2b8" emissiveIntensity={lit ? 0.2 : 0} roughness={0.12} />
            </mesh>
            {ring.map((r, i) => <MossRock key={i} p={[r.x, 0, r.z]} s={r.s} rot={r.ry} moss={null} snow={r.snow} />)}
            <SnowMonkey p={[1.05, 0, -1.05]} ry={-0.7} />
            {/* cerco de cañas y balde de madera */}
            <group position={[-1.6, 0, -1.9]} rotation={[0, 0.55, 0]}>
                {[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map(x => (
                    <mesh key={x} position={[x, 0.42, 0]} castShadow>
                        <cylinderGeometry args={[0.035, 0.04, 0.84, 6]} />
                        <meshStandardMaterial color="#c2aa6c" flatShading roughness={0.8} />
                    </mesh>
                ))}
                {[0.25, 0.62].map(y => (
                    <mesh key={y} position={[0, y, 0.05]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.025, 0.025, 1.15, 5]} />
                        <meshStandardMaterial color="#8a6a3e" flatShading roughness={0.9} />
                    </mesh>
                ))}
            </group>
            <group position={[-1.05, 0, -1.45]}>
                <mesh position={[0, 0.11, 0]} castShadow>
                    <cylinderGeometry args={[0.15, 0.13, 0.22, 10]} />
                    <meshStandardMaterial color="#8a5a36" flatShading roughness={0.9} />
                </mesh>
                <mesh position={[0, 0.17, 0]}>
                    <cylinderGeometry args={[0.155, 0.155, 0.03, 10]} />
                    <meshStandardMaterial color="#3e2a20" flatShading roughness={0.9} />
                </mesh>
            </group>
            <Blob x={1.9} z={-2.1} r={0.6} grass={grass} />
            <CherryTree position={[1.9, 0, -2.1]} scale={0.72} pink="#e2562f" />
            <StoneLantern position={[-1.9, 0, 1.0]} lit={lit} />
            <Fern p={[-2.3, 0, -0.7]} s={0.9} />
            <Fern p={[2.4, 0, 0.6]} s={0.8} />
            <SteppingStones a={[-2.9, -0.15]} b={[-1.4, -0.3]} n={4} />
        </>
    )
}

// ---------- 🪷 Jardín Zen ----------

function ZenContent({ grass, lit, textured }: { grass: string; lit: boolean; textured: boolean }) {
    const edging = useMemo(() => Array.from({ length: 22 }, (_, i) => {
        const a = (i / 22) * Math.PI * 2
        return { x: 0.3 + Math.cos(a) * 1.44, z: -0.7 + Math.sin(a) * 1.44, ry: a }
    }), [])
    const stones: { x: number; z: number; s: number }[] = [
        { x: -0.15, z: -0.95, s: 0.26 }, { x: 0.85, z: -0.35, s: 0.2 }, { x: 0.55, z: -1.45, s: 0.16 },
    ]
    return (
        <>
            {/* arena rastrillada */}
            <mesh position={[0.3, 0.035, -0.7]} receiveShadow>
                <cylinderGeometry args={[1.36, 1.36, 0.07, 32]} />
                {textured
                    ? <meshStandardMaterial map={getRakedSandTexture()} color="#ffffff" roughness={1} />
                    : <meshStandardMaterial color="#d9cfb8" roughness={1} />}
            </mesh>
            {edging.map((e, i) => (
                <mesh key={i} position={[e.x, 0.05, e.z]} rotation={[0, e.ry, 0]}>
                    <boxGeometry args={[0.12, 0.1, 0.34]} />
                    <meshStandardMaterial color="#5f5a66" flatShading roughness={0.95} />
                </mesh>
            ))}
            {stones.map((s, i) => (
                <group key={i}>
                    <MossRock p={[0.3 + s.x, 0.04, -0.7 + s.z]} s={s.s} rot={i * 1.7} />
                    {[1.35, 1.85].map(k => (
                        <mesh key={k} position={[0.3 + s.x, 0.075, -0.7 + s.z]} rotation={[-Math.PI / 2, 0, 0]}>
                            <torusGeometry args={[s.s * k, 0.016, 4, 28]} />
                            <meshStandardMaterial color="#cdbf9e" roughness={1} />
                        </mesh>
                    ))}
                </group>
            ))}
            {/* campana del templo */}
            <group position={[-2.0, 0, -1.5]} rotation={[0, 0.6, 0]}>
                <Blob x={0} z={0} r={0.55} grass={grass} />
                {[-0.36, 0.36].map(x => (
                    <mesh key={x} position={[x, 0.66, 0]} castShadow>
                        <cylinderGeometry args={[0.05, 0.06, 1.32, 6]} />
                        <meshStandardMaterial color="#5a3a2a" flatShading roughness={0.9} />
                    </mesh>
                ))}
                <mesh position={[0, 1.32, 0]}>
                    <boxGeometry args={[0.98, 0.09, 0.12]} />
                    <meshStandardMaterial color="#5a3a2a" flatShading roughness={0.9} />
                </mesh>
                <mesh position={[0, 1.55, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
                    <coneGeometry args={[0.78, 0.36, 4]} />
                    <meshStandardMaterial color="#3d3530" flatShading roughness={0.9} />
                </mesh>
                <mesh position={[0, 0.98, 0]} castShadow>
                    <cylinderGeometry args={[0.15, 0.2, 0.36, 12]} />
                    <meshStandardMaterial color="#b07a3a" metalness={0.6} roughness={0.35} flatShading />
                </mesh>
                <mesh position={[0, 1.17, 0]}>
                    <sphereGeometry args={[0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <meshStandardMaterial color="#b07a3a" metalness={0.6} roughness={0.35} flatShading />
                </mesh>
                <mesh position={[0.0, 0.98, 0.34]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.04, 0.04, 0.5, 6]} />
                    <meshStandardMaterial color="#c9a46a" flatShading roughness={0.9} />
                </mesh>
            </group>
            <Blob x={2.2} z={-2.0} r={0.65} grass={grass} />
            <Blob x={-0.6} z={-2.9} r={0.55} grass={grass} />
            <CherryTree position={[2.2, 0, -2.0]} scale={0.8} />
            <CherryTree position={[-0.6, 0, -2.9]} scale={0.7} pink="#ffb7d2" />
            <StoneLantern position={[2.3, 0, 1.0]} lit={lit} />
            <Fern p={[-2.6, 0, 0.4]} s={0.9} />
            <Fern p={[1.8, 0, -0.1]} s={0.7} />
            <SteppingStones a={[-0.1, 3.3]} b={[0.25, 1.05]} n={5} />
        </>
    )
}

function ZoneContent({ zone, grass, lit, desaturate }: { zone: ZoneDef; grass: string; lit: boolean; desaturate: number }) {
    if (zone.id === 'bamboo') return <BambooContent grass={grass} lit={lit} desaturate={desaturate} />
    if (zone.id === 'onsen') return <OnsenContent grass={grass} lit={lit} />
    return <ZenContent grass={grass} lit={lit} textured={lit} />
}

// ---------- puente colgante ----------

function Bridge({ zone, wood, progress }: { zone: ZoneDef; wood: string; progress: React.RefObject<number> | null }) {
    const planks = useRef<THREE.InstancedMesh>(null)
    const ropes = useRef<THREE.Group>(null)
    const data = useMemo(() => {
        const { from, to } = zone.bridge
        const dx = to.x - from.x
        const dz = to.z - from.z
        const len = Math.hypot(dx, dz)
        const n = Math.max(7, Math.round(len / 0.24))
        const yaw = Math.atan2(dx, dz)
        const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
        const sag = (t: number) => -0.05 - 0.28 * Math.sin(Math.PI * t)
        const at = (t: number) => new THREE.Vector3(from.x + dx * t, sag(t), from.z + dz * t)
        const rail = (s: number) => new THREE.CatmullRomCurve3(
            Array.from({ length: 9 }, (_, i) => at(i / 8).add(side.clone().multiplyScalar(s * 0.44)).add(new THREE.Vector3(0, 0.52 + 0.08 * Math.sin(Math.PI * i / 8), 0))),
        )
        const posts = [0, 1].flatMap(t => [-1, 1].map(s => at(t).add(side.clone().multiplyScalar(s * 0.44))))
        return { n, yaw, len, at, sag, railL: rail(-1), railR: rail(1), posts }
    }, [zone])

    useEffect(() => {
        const mesh = planks.current
        if (!mesh) return
        const rand = makeRandom(zone.level * 13)
        const m = new THREE.Matrix4()
        const q = new THREE.Quaternion()
        const e = new THREE.Euler()
        const sc = new THREE.Vector3(1, 1, 1)
        for (let i = 0; i < data.n; i++) {
            const t = (i + 0.5) / data.n
            const p = data.at(t)
            const slope = (data.sag(t + 0.01) - data.sag(t - 0.01)) / (0.02 * data.len)
            e.set(-Math.atan(slope), data.yaw + (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.06, 'YXZ')
            q.setFromEuler(e)
            sc.set(0.9 + rand() * 0.15, 1, 1)
            m.compose(p, q, sc)
            mesh.setMatrixAt(i, m)
        }
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
    }, [data, zone.level])

    // al desbloquear, las tablas aparecen una por una y las sogas al final
    useFrame(() => {
        const t = progress?.current ?? 1
        const k = clamp01((t - 0.45) / 0.5)
        const count = Math.round(k * data.n)
        if (planks.current && planks.current.count !== count) planks.current.count = count
        if (ropes.current) ropes.current.visible = count === data.n
    })

    return (
        <group>
            <instancedMesh ref={planks} args={[undefined, undefined, data.n]} castShadow receiveShadow>
                <boxGeometry args={[0.86, 0.05, 0.19]} />
                <meshStandardMaterial color={wood} flatShading roughness={0.9} />
            </instancedMesh>
            <group ref={ropes}>
                <StaticBatch shadows={false}>
                    <mesh>
                        <tubeGeometry args={[data.railL, 24, 0.02, 5]} />
                        <meshStandardMaterial color="#c9a46a" roughness={0.9} />
                    </mesh>
                    <mesh>
                        <tubeGeometry args={[data.railR, 24, 0.02, 5]} />
                        <meshStandardMaterial color="#c9a46a" roughness={0.9} />
                    </mesh>
                    {data.posts.map((p, i) => (
                        <mesh key={i} position={[p.x, p.y + 0.3, p.z]} castShadow>
                            <cylinderGeometry args={[0.045, 0.055, 0.72, 6]} />
                            <meshStandardMaterial color={darker(wood, 0.8)} flatShading roughness={0.9} />
                        </mesh>
                    ))}
                </StaticBatch>
            </group>
        </group>
    )
}

// ---------- islita abierta ----------

function OpenZone({ zone, theme, reveal }: { zone: ZoneDef; theme: SceneTheme; reveal: ZoneReveal | null }) {
    const island = useRef<THREE.Group>(null)
    useFrame(() => {
        const g = island.current
        if (!g) return
        const t = reveal?.t.current ?? 1
        const k = clamp01(t / 0.6)
        g.position.y = -7 * (1 - easeOutBack(k))
        g.visible = t > 0
    })
    return (
        <>
            <group ref={island} name={`zone:${zone.id}`} position={[zone.center.x, 0, zone.center.z]}>
                <StaticBatch>
                    <IslandRock theme={theme} radius={zone.radius} height={zone.radius * 0.95} segments={14} drips={Math.round(zone.radius * 9)} />
                    <ZoneContent zone={zone} grass={theme.grass} lit desaturate={0} />
                </StaticBatch>
                {zone.id === 'onsen' && <Steam center={[0.2, 0.06, -0.5]} radius={0.95} />}
            </group>
            <group name={`bridge:${zone.id}`}>
                <Bridge zone={zone} wood={theme.wood} progress={reveal?.t ?? null} />
            </group>
        </>
    )
}

// ---------- islita bloqueada: apagada, hundida entre nubes, con cartel ----------

function useLabelTexture(text: string) {
    const texture = useMemo(() => {
        const w = 640
        const h = 112
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')!
        const r = h / 2 - 6
        ctx.beginPath()
        ctx.roundRect(6, 6, w - 12, h - 12, r)
        ctx.fillStyle = 'rgba(12,8,10,0.72)'
        ctx.fill()
        ctx.lineWidth = 4
        ctx.strokeStyle = 'rgba(251,191,36,0.65)'
        ctx.stroke()
        ctx.fillStyle = '#fff7e6'
        ctx.font = '900 44px system-ui, -apple-system, Segoe UI, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, w / 2, h / 2 + 2, w - 48)
        const t = new THREE.CanvasTexture(canvas)
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 4
        return t
    }, [text])
    useEffect(() => () => texture.dispose(), [texture])
    return texture
}

function LockedZone({ zone, theme, cloud, onTap }: { zone: ZoneDef; theme: SceneTheme; cloud: string; onTap?: (id: ZoneId) => void }) {
    const label = useLabelTexture(zoneLockLabel(zone))
    const clouds = useRef<THREE.Points>(null)
    const cloudGeo = useMemo(() => {
        const rand = makeRandom(zone.level * 31)
        const n = 16
        const arr = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + rand() * 0.3
            const r = zone.radius * (0.75 + rand() * 0.45)
            arr[i * 3] = Math.cos(a) * r
            arr[i * 3 + 1] = -1.3 + rand() * 1.1
            arr[i * 3 + 2] = Math.sin(a) * r
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.BufferAttribute(arr, 3))
        return g
    }, [zone])
    useEffect(() => () => cloudGeo.dispose(), [cloudGeo])
    useFrame((state) => {
        if (clouds.current) clouds.current.rotation.y = state.clock.elapsedTime * 0.03 + zone.level
    })
    const tap = (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (!isTap(e.delta)) return
        onTap?.(zone.id)
    }
    return (
        <group name={`locked:${zone.id}`} position={[zone.center.x, 0, zone.center.z]}>
            <group position={[0, -1.0, 0]}>
                {/* bloqueada: lejos y gris, alcanza con un solo material y sin sombra */}
                <StaticBatch desaturate={0.85} uniform shadows={false}>
                    <IslandRock theme={theme} radius={zone.radius} height={zone.radius * 0.95} segments={12} drips={0} />
                    <ZoneContent zone={zone} grass={theme.grass} lit={false} desaturate={0.85} />
                </StaticBatch>
            </group>
            <points ref={clouds} geometry={cloudGeo}>
                <pointsMaterial map={getSoftTexture()} color={cloud} size={zone.radius * 1.25} sizeAttenuation transparent opacity={0.8} depthWrite={false} />
            </points>
            {/* cartel de tamaño fijo en pantalla y siempre adelante: no se corta ni lo tapa un árbol */}
            <sprite position={[0, 2.6, 0]} scale={[0.36, 0.063, 1]} renderOrder={10}>
                <spriteMaterial map={label} transparent depthWrite={false} depthTest={false} sizeAttenuation={false} />
            </sprite>
            {/* zona de toque: invisible (no se dibuja), pero el rayo de toque la encuentra igual */}
            <mesh position={[0, 0.2, 0]} onClick={tap} visible={false}>
                <cylinderGeometry args={[zone.radius, zone.radius * 0.7, 3, 10]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
        </group>
    )
}

// colores apagados para la roca y el pasto de las islitas bloqueadas (la roca usa colores por vértice)
function lockedLook(theme: SceneTheme): SceneTheme {
    const grey = (c: string, k: number) => {
        const col = new THREE.Color(c)
        const l = col.r * 0.3 + col.g * 0.59 + col.b * 0.11
        col.lerp(new THREE.Color(l, l, l), 0.8).multiplyScalar(k)
        return `#${col.getHexString()}`
    }
    return { ...theme, rock: grey(theme.rock, 0.85), grass: grey(theme.grass, 0.8) }
}

export interface ArchipelagoProps {
    theme: SceneTheme
    states: Record<ZoneId, ZoneState>
    reveal?: ZoneReveal | null
    onLockedTap?: (id: ZoneId) => void
}

export default function Archipelago({ theme, states, reveal = null, onLockedTap }: ArchipelagoProps) {
    const locked = useMemo(() => lockedLook(theme), [theme])
    const cloud = useMemo(() => `#${new THREE.Color(theme.fog).lerp(new THREE.Color('#ffffff'), 0.55).getHexString()}`, [theme.fog])
    return (
        <group>
            {ZONES.map(z => {
                const revealing = reveal?.id === z.id
                if (states[z.id] === 'locked' && !revealing) {
                    return <LockedZone key={z.id + ':locked'} zone={z} theme={locked} cloud={cloud} onTap={onLockedTap} />
                }
                return <OpenZone key={z.id + ':open'} zone={z} theme={theme} reveal={revealing ? reveal : null} />
            })}
        </group>
    )
}
