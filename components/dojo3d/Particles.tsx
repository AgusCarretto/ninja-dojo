'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import type { SceneTheme } from './theme'
import { getPetalTexture, makeRandom } from './textures'

const PETAL_COLORS: Record<Exclude<SceneTheme['petals'], 'none'>, string> = {
    sakura: '#ffb7d5',
    leaves: '#8fd16a',
    ash: '#ff8a4a',
}

// Pétalos/hojas/ceniza cayendo en espiral alrededor de la isla (todo en GPU)
function Falling({ kind }: { kind: Exclude<SceneTheme['petals'], 'none'> }) {
    const count = kind === 'ash' ? 180 : 130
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
                uColor: { value: new THREE.Color(PETAL_COLORS[kind]) },
                uPixelRatio: { value: 1 },
                uRise: { value: isAsh ? 1 : 0 },
            },
            vertexShader: /* glsl */`
                uniform float uTime;
                uniform float uPixelRatio;
                uniform float uRise;
                attribute vec4 aSeed;
                varying float vAlpha;
                varying float vRot;
                void main() {
                    float span = 9.0;
                    float p = fract(aSeed.z + uTime * 0.035 * aSeed.w);
                    float y = mix(6.0 - p * span, -3.0 + p * span, uRise);
                    vec3 pos = vec3(
                        aSeed.x + sin(uTime * 0.7 * aSeed.w + aSeed.z * 20.0) * 0.6,
                        y,
                        aSeed.y + cos(uTime * 0.5 * aSeed.w + aSeed.z * 13.0) * 0.6
                    );
                    vAlpha = smoothstep(0.0, 0.12, p) * smoothstep(1.0, 0.8, p);
                    vRot = uTime * aSeed.w * 2.0 + aSeed.z * 6.28;
                    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
                    gl_PointSize = (uRise > 0.5 ? 9.0 : 22.0) * uPixelRatio / -mv.z * 4.0;
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: /* glsl */`
                    uniform sampler2D uMap;
                uniform vec3 uColor;
                uniform float uRise;
                varying float vAlpha;
                varying float vRot;
                void main() {
                    vec2 c = gl_PointCoord - 0.5;
                    float s = sin(vRot), co = cos(vRot);
                    vec2 uv = vec2(co * c.x - s * c.y, s * c.x + co * c.y) + 0.5;
                    float a = uRise > 0.5 ? smoothstep(0.5, 0.0, length(c)) : texture2D(uMap, uv).a;
                    gl_FragColor = vec4(uColor, a * vAlpha * 0.9);
                    #include <colorspace_fragment>
                }
            `,
        })
        return { geometry, material }
    }, [count, kind])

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

export default function Particles({ theme }: { theme: SceneTheme }) {
    const night = theme.stars > 0
    return (
        <>
            {theme.petals !== 'none' && <Falling kind={theme.petals} />}
            {night && (
                <Sparkles count={60} scale={[13, 3, 11]} position={[0, 1.4, 0]} size={3} speed={0.35} color="#d8ff8a" opacity={0.9} />
            )}
        </>
    )
}
