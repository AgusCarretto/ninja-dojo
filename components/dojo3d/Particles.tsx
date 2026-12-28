'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import type { SceneTheme } from './theme'
import type { SeasonFx } from './season-fx'
import type { DayPhase } from './day-cycle'
import { getPetalTexture, makeRandom } from './textures'

type FallKind = Exclude<SceneTheme['petals'], 'none'> | 'maple' | 'snow'

// color, segundo color (cada partícula mezcla entre los dos), punto redondo en vez de pétalo,
// tamaño y velocidad de caída
const KINDS: Record<FallKind, { color: string; color2: string; round: boolean; size: number; speed: number; count: number }> = {
    sakura: { color: '#ffb7d5', color2: '#ffb7d5', round: false, size: 22, speed: 1, count: 130 },
    leaves: { color: '#8fd16a', color2: '#8fd16a', round: false, size: 22, speed: 1, count: 130 },
    ash: { color: '#ff8a4a', color2: '#ff8a4a', round: true, size: 9, speed: 1, count: 180 },
    maple: { color: '#e0401f', color2: '#f7a33a', round: false, size: 26, speed: 0.85, count: 110 },
    snow: { color: '#ffffff', color2: '#cfe3ff', round: true, size: 18, speed: 0.5, count: 340 },
}

// Pétalos/hojas/ceniza/nieve cayendo en espiral alrededor de la isla (todo en GPU)
function Falling({ kind, count: countOverride }: { kind: FallKind; count?: number }) {
    const cfg = KINDS[kind]
    const count = countOverride ?? cfg.count
    const { geometry, material } = useMemo(() => {
        const rand = makeRandom(count + kind.length)
        const seeds = new Float32Array(count * 4)
        const positions = new Float32Array(count * 3)
        for (let i = 0; i < count; i++) {
            seeds[i * 4] = (rand() - 0.5) * 16      // x
            seeds[i * 4 + 1] = (rand() - 0.5) * 14   // z
            seeds[i * 4 + 2] = rand()               // fase de caída
            seeds[i * 4 + 3] = 0.6 + rand() * 0.8   // velocidad
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
        const isAsh = kind === 'ash'
        const material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: isAsh ? THREE.AdditiveBlending : THREE.NormalBlending,
            uniforms: {
                uTime: { value: 0 },
                uMap: { value: getPetalTexture() },
                uColor: { value: new THREE.Color(cfg.color) },
                uColor2: { value: new THREE.Color(cfg.color2) },
                uPixelRatio: { value: 1 },
                uRise: { value: isAsh ? 1 : 0 },
                uRound: { value: cfg.round ? 1 : 0 },
                uSize: { value: cfg.size },
                uSpeed: { value: cfg.speed },
            },
            vertexShader: /* glsl */`
                uniform float uTime;
                uniform float uPixelRatio;
                uniform float uRise;
                uniform float uSize;
                uniform float uSpeed;
                attribute vec4 aSeed;
                varying float vAlpha;
                varying float vRot;
                varying float vMix;
                void main() {
                    float span = 9.0;
                    float p = fract(aSeed.z + uTime * 0.035 * aSeed.w * uSpeed);
                    float y = mix(6.0 - p * span, -3.0 + p * span, uRise);
                    vec3 pos = vec3(
                        aSeed.x + sin(uTime * 0.7 * aSeed.w + aSeed.z * 20.0) * 0.6,
                        y,
                        aSeed.y + cos(uTime * 0.5 * aSeed.w + aSeed.z * 13.0) * 0.6
                    );
                    vAlpha = smoothstep(0.0, 0.12, p) * smoothstep(1.0, 0.8, p);
                    vRot = uTime * aSeed.w * 2.0 * uSpeed + aSeed.z * 6.28;
                    vMix = fract(aSeed.z * 7.13);
                    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
                    gl_PointSize = uSize * (0.7 + aSeed.w * 0.3) * uPixelRatio / -mv.z * 4.0;
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: /* glsl */`
                uniform sampler2D uMap;
                uniform vec3 uColor;
                uniform vec3 uColor2;
                uniform float uRound;
                varying float vAlpha;
                varying float vRot;
                varying float vMix;
                void main() {
                    vec2 c = gl_PointCoord - 0.5;
                    float s = sin(vRot), co = cos(vRot);
                    vec2 uv = vec2(co * c.x - s * c.y, s * c.x + co * c.y) + 0.5;
                    float a = uRound > 0.5 ? smoothstep(0.5, 0.05, length(c)) : texture2D(uMap, uv).a;
                    gl_FragColor = vec4(mix(uColor, uColor2, vMix), a * vAlpha * 0.9);
                    #include <colorspace_fragment>
                }
            `,
        })
        return { geometry, material }
    }, [count, kind, cfg])

    const ref = useRef<THREE.Points>(null)

    useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

    useFrame((state) => {
        const m = ref.current?.material as THREE.ShaderMaterial | undefined
        if (!m) return
        m.uniforms.uTime.value = state.clock.elapsedTime
        m.uniforms.uPixelRatio.value = state.gl.getPixelRatio()
    })

    // frustumCulled false: las posiciones reales se calculan en el shader
    return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}

const NO_FX: SeasonFx = { fireworks: false, snow: false, maple: false, sakuraBoost: false, summerGlow: false }

export default function Particles({ theme, fx = NO_FX, phase }: { theme: SceneTheme; fx?: SeasonFx; phase?: DayPhase }) {
    const night = theme.stars > 0
    // en verano las luciérnagas salen también al atardecer y son más
    const fireflies = night || (fx.summerGlow && phase === 'dusk')
    return (
        <>
            {theme.petals !== 'none' && <Falling kind={theme.petals} />}
            {fx.snow && <Falling kind="snow" />}
            {fx.maple && <Falling kind="maple" />}
            {fx.sakuraBoost && <Falling kind="sakura" count={theme.petals === 'sakura' ? 150 : 220} />}
            {fireflies && (
                <Sparkles key={fx.summerGlow ? 'summer' : 'base'} count={fx.summerGlow ? 120 : 60} scale={[13, 3, 11]} position={[0, 1.4, 0]} size={fx.summerGlow ? 3.6 : 3} speed={0.35} color="#d8ff8a" opacity={0.9} />
            )}
            {fx.summerGlow && !fireflies && (
                // de día: motas doradas de sol flotando
                <Sparkles count={45} scale={[12, 2.5, 10]} position={[0, 1.2, 0]} size={2.4} speed={0.2} color="#ffd98a" opacity={0.75} />
            )}
        </>
    )
}
