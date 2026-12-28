'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import * as THREE from 'three'
import type { SceneTheme } from './theme'
import { getSoftTexture, makeRandom } from './textures'

// Dónde está el resplandor del cielo según el tema (sol, luna o volcán)
export function getGlow(theme: SceneTheme): { dir: THREE.Vector3; color: string; strength: number } {
    if (theme.celestialPos && theme.celestial !== 'none') {
        const dir = new THREE.Vector3(...theme.celestialPos).normalize()
        return { dir, color: theme.celestialColor, strength: theme.celestial === 'sun' ? 0.9 : 0.25 }
    }
    if (theme.celestial === 'sun') return { dir: new THREE.Vector3(-5, 6, -55).normalize(), color: theme.celestialColor, strength: 0.9 }
    if (theme.celestial === 'moon') return { dir: new THREE.Vector3(5.5, 9, -50).normalize(), color: theme.celestialColor, strength: 0.25 }
    return { dir: new THREE.Vector3(0, 0.02, -1).normalize(), color: '#ff5a1a', strength: 0.7 }
}

// Domo de cielo con gradiente de 3 colores (abajo → horizonte → arriba)
// más un resplandor alrededor del sol/luna y una banda clara en el horizonte
function SkyDome({ theme }: { theme: SceneTheme }) {
    const material = useMemo(() => {
        const glow = getGlow(theme)
        return new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
            uTop: { value: new THREE.Color(theme.skyTop) },
            uHorizon: { value: new THREE.Color(theme.skyHorizon) },
            uBottom: { value: new THREE.Color(theme.skyBottom) },
            uGlowDir: { value: glow.dir },
            uGlowColor: { value: new THREE.Color(glow.color) },
            uGlowStrength: { value: glow.strength },
        },
        vertexShader: /* glsl */`
            varying vec3 vDir;
            void main() {
                vDir = normalize(position);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */`
            uniform vec3 uTop;
            uniform vec3 uHorizon;
            uniform vec3 uBottom;
            uniform vec3 uGlowDir;
            uniform vec3 uGlowColor;
            uniform float uGlowStrength;
            varying vec3 vDir;
            void main() {
                vec3 d = normalize(vDir);
                float h = d.y;
                vec3 col = h > 0.0
                    ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, h), 0.7))
                    : mix(uHorizon, uBottom, smoothstep(0.0, 0.35, -h));
                // resplandor: nucleo cercano + halo ancho
                float g = max(dot(d, uGlowDir), 0.0);
                col += uGlowColor * (pow(g, 24.0) * 0.6 + pow(g, 4.0) * 0.28) * uGlowStrength;
                // banda luminosa fina sobre el horizonte
                col += uHorizon * exp(-abs(h - 0.02) * 30.0) * 0.18;
                gl_FragColor = vec4(col, 1.0);
                #include <colorspace_fragment>
            }
        `,
        })
    }, [theme])

    useEffect(() => () => material.dispose(), [material])

    return (
        <mesh material={material} renderOrder={-10}>
            <sphereGeometry args={[80, 32, 16]} />
        </mesh>
    )
}

// Estrellas que titilan, solo en la mitad superior del domo
function Stars({ count }: { count: number }) {
    const { geometry, material } = useMemo(() => {
        const rand = makeRandom(count * 7 + 1)
        const positions = new Float32Array(count * 3)
        const seeds = new Float32Array(count)
        const sizes = new Float32Array(count)
        for (let i = 0; i < count; i++) {
            const theta = rand() * Math.PI * 2
            const y = 0.02 + Math.pow(rand(), 1.8) * 0.98 // más densas cerca del horizonte (lo que ve la cámara)
            const r = Math.sqrt(1 - y * y)
            positions[i * 3] = Math.cos(theta) * r * 70
            positions[i * 3 + 1] = y * 70
            positions[i * 3 + 2] = Math.sin(theta) * r * 70
            seeds[i] = rand() * 100
            sizes[i] = 1 + Math.pow(rand(), 4) * 3.5
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
        geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
        const material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending,
            uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
            vertexShader: /* glsl */`
                uniform float uTime;
                uniform float uPixelRatio;
                attribute float aSeed;
                attribute float aSize;
                varying float vAlpha;
                void main() {
                    vAlpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * (0.8 + fract(aSeed) * 2.2) + aSeed));
                    gl_PointSize = aSize * uPixelRatio;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: /* glsl */`
                    varying float vAlpha;
                void main() {
                    float d = length(gl_PointCoord - 0.5);
                    float a = smoothstep(0.5, 0.0, d);
                    gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * a * vAlpha, a * vAlpha);
                }
            `,
        })
        return { geometry, material }
    }, [count])

    const ref = useRef<THREE.Points>(null)

    useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

    useFrame((state) => {
        const m = ref.current?.material as THREE.ShaderMaterial | undefined
        if (!m) return
        m.uniforms.uTime.value = state.clock.elapsedTime
        m.uniforms.uPixelRatio.value = state.gl.getPixelRatio()
    })

    return <points ref={ref} geometry={geometry} material={material} renderOrder={-9} />
}

// Sol o luna con halo suave
function Celestial({ theme }: { theme: SceneTheme }) {
    const halo = useRef<THREE.Sprite>(null)
    const texture = getSoftTexture()
    const isMoon = theme.celestial === 'moon'
    const position: [number, number, number] = theme.celestialPos ?? (isMoon ? [5.5, 9, -50] : [-5, 6, -55])
    const size = isMoon ? 3.2 : 5

    useFrame((state) => {
        if (!halo.current) return
        const s = size * (isMoon ? 5 : 7) * (1 + Math.sin(state.clock.elapsedTime * 0.6) * 0.03)
        halo.current.scale.set(s, s, 1)
    })

    if (theme.celestial === 'none') return null

    return (
        // Billboard: disco y halo siempre de frente a la cámara (sin cortes al cruzarse)
        <Billboard position={position}>
            <mesh position={[0, 0, -1]} renderOrder={-8}>
                <circleGeometry args={[size, 40]} />
                <meshBasicMaterial color={theme.celestialColor} fog={false} toneMapped={false} />
            </mesh>
            {isMoon && (
                // cráteres sutiles
                <>
                    <mesh position={[-0.9, 0.6, -0.95]} renderOrder={-7}>
                        <circleGeometry args={[0.7, 20]} />
                        <meshBasicMaterial color="#d8d0b8" fog={false} transparent opacity={0.5} toneMapped={false} />
                    </mesh>
                    <mesh position={[0.8, -0.7, -0.95]} renderOrder={-7}>
                        <circleGeometry args={[0.5, 20]} />
                        <meshBasicMaterial color="#d8d0b8" fog={false} transparent opacity={0.45} toneMapped={false} />
                    </mesh>
                </>
            )}
            <sprite ref={halo} renderOrder={-6}>
                <spriteMaterial
                    map={texture}
                    color={theme.celestialColor}
                    transparent
                    opacity={isMoon ? 0.35 : 0.6}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                    fog={false}
                    toneMapped={false}
                />
            </sprite>
        </Billboard>
    )
}

// Bancos de niebla que rodean la isla y respiran lento
function Mist({ color, dense }: { color: string; dense: boolean }) {
    const group = useRef<THREE.Group>(null)
    const texture = getSoftTexture()
    const puffs = useMemo(() => {
        const rand = makeRandom(dense ? 99 : 42)
        const n = dense ? 16 : 9
        return Array.from({ length: n }, (_, i) => {
            const a = (i / n) * Math.PI * 2 + rand() * 0.4
            const r = 5.5 + rand() * 4
            return {
                pos: [Math.cos(a) * r, -1.2 - rand() * 2.2, Math.sin(a) * r] as [number, number, number],
                scale: 6 + rand() * 5,
                speed: 0.05 + rand() * 0.08,
                phase: rand() * Math.PI * 2,
            }
        })
    }, [dense])

    useFrame((state) => {
        if (!group.current) return
        group.current.rotation.y = state.clock.elapsedTime * 0.012
        group.current.children.forEach((child, i) => {
            const p = puffs[i]
            child.position.y = p.pos[1] + Math.sin(state.clock.elapsedTime * p.speed * 4 + p.phase) * 0.25
        })
    })

    return (
        <group ref={group}>
            {puffs.map((p, i) => (
                <sprite key={i} position={p.pos} scale={[p.scale, p.scale * 0.45, 1]}>
                    <spriteMaterial
                        map={texture}
                        color={color}
                        transparent
                        opacity={dense ? 0.55 : 0.3}
                        depthWrite={false}
                    />
                </sprite>
            ))}
        </group>
    )
}

export default function Sky({ theme }: { theme: SceneTheme }) {
    return (
        <>
            <SkyDome theme={theme} />
            {theme.stars > 0 && <Stars count={theme.stars} />}
            <Celestial theme={theme} />
            <Mist color={theme.mistColor ?? (theme.mist ? '#e8e0ea' : theme.fog)} dense={theme.mist} />
        </>
    )
}
