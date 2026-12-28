'use client'
// Fuegos artificiales de Año Nuevo detrás de la isla: un solo `points`, todo en el shader.
// Cada cohete repite un ciclo: sube, explota en chispas que caen con gravedad y se apagan.
// Dónde explota y de qué color cambia en cada ciclo (hash del número de ciclo).

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { makeRandom } from './textures'

const ROCKETS = 6
const SPARKS = 72

export default function Fireworks({ strength = 1 }: { strength?: number }) {
    const { geometry, material } = useMemo(() => {
        const n = ROCKETS * SPARKS
        const rand = makeRandom(2027)
        const burst = new Float32Array(n)
        const dir = new Float32Array(n * 3)
        const seed = new Float32Array(n)
        for (let r = 0; r < ROCKETS; r++) {
            for (let s = 0; s < SPARKS; s++) {
                const i = r * SPARKS + s
                burst[i] = r
                // dirección al azar sobre la esfera, con un poco de variación de largo
                const u = rand() * 2 - 1
                const a = rand() * Math.PI * 2
                const k = Math.sqrt(1 - u * u) * (0.75 + rand() * 0.25)
                dir[i * 3] = Math.cos(a) * k
                dir[i * 3 + 1] = u * (0.75 + rand() * 0.25)
                dir[i * 3 + 2] = Math.sin(a) * k
                seed[i] = s === 0 ? -1 : rand() // -1: la chispa que sube como cohete
            }
        }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
        geometry.setAttribute('aBurst', new THREE.BufferAttribute(burst, 1))
        geometry.setAttribute('aDir', new THREE.BufferAttribute(dir, 3))
        geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
        const material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uPixelRatio: { value: 1 },
                uStrength: { value: 1 },
            },
            vertexShader: /* glsl */`
                uniform float uTime;
                uniform float uPixelRatio;
                attribute float aBurst;
                attribute vec3 aDir;
                attribute float aSeed;
                varying vec3 vColor;
                varying float vAlpha;
                varying float vHot;
                float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                vec3 palette(float h) {
                    if (h < 0.17) return vec3(1.0, 0.78, 0.36);   // dorado
                    if (h < 0.34) return vec3(1.0, 0.33, 0.27);   // rojo
                    if (h < 0.5) return vec3(1.0, 0.45, 0.85);    // rosa
                    if (h < 0.67) return vec3(0.45, 0.9, 1.0);    // celeste
                    if (h < 0.84) return vec3(0.6, 1.0, 0.45);    // verde
                    return vec3(1.0, 0.95, 0.85);                 // blanco
                }
                void main() {
                    float period = 3.6 + aBurst * 0.47;
                    float tt = uTime / period + aBurst * 0.173;
                    float cyc = floor(tt);
                    float t = fract(tt);
                    float h1 = hash(vec2(aBurst, cyc));
                    float h2 = hash(vec2(cyc + 3.7, aBurst * 1.3));
                    float h3 = hash(vec2(aBurst * 2.1 + 5.0, cyc * 0.7));
                    vec3 center = vec3((h1 - 0.5) * 14.0, 3.6 + h2 * 3.0, -3.5 - h3 * 5.0);
                    float radius = 2.4 + h2 * 1.6;
                    // la paleta está en sRGB: pasarla a lineal (la salida vuelve a sRGB)
                    vColor = pow(palette(hash(vec2(cyc * 1.9, aBurst + 11.0))), vec3(2.2));
                    vec3 pos;
                    float size;
                    bool lead = aSeed < 0.0;
                    if (t < 0.22) {
                        // sube: solo el cohete, con una estela que titila
                        float k = t / 0.22;
                        k = 1.0 - (1.0 - k) * (1.0 - k);
                        pos = mix(vec3(center.x * 0.85, -1.0, center.z * 0.85), center, k);
                        vAlpha = lead ? 0.9 : 0.0;
                        vHot = 1.0;
                        vColor = vec3(1.0, 0.85, 0.6);
                        size = 20.0;
                    } else if (t < 0.78) {
                        float te = (t - 0.22) / 0.56;
                        float open = 1.0 - pow(1.0 - te, 3.0);
                        pos = center + aDir * radius * open + vec3(0.0, -1.4 * te * te, 0.0);
                        float twinkle = 0.75 + 0.25 * sin(uTime * 30.0 + aSeed * 60.0);
                        vAlpha = pow(1.0 - te, 1.4) * twinkle;
                        vHot = smoothstep(0.12, 0.0, te);
                        size = mix(30.0, 16.0, te);
                    } else {
                        pos = center;
                        vAlpha = 0.0;
                        vHot = 0.0;
                        size = 0.0;
                    }
                    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
                    gl_PointSize = size * uPixelRatio * 4.0 / -mv.z;
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: /* glsl */`
                uniform float uStrength;
                varying vec3 vColor;
                varying float vAlpha;
                varying float vHot;
                void main() {
                    float d = length(gl_PointCoord - 0.5);
                    float a = smoothstep(0.5, 0.0, d);
                    vec3 col = mix(vColor, vec3(1.0), vHot * smoothstep(0.2, 0.0, d)) * 1.4;
                    gl_FragColor = vec4(col * a * vAlpha * uStrength, 1.0);
                    #include <colorspace_fragment>
                }
            `,
        })
        return { geometry, material }
    }, [])

    const ref = useRef<THREE.Points>(null)
    useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

    useFrame((state) => {
        const m = ref.current?.material as THREE.ShaderMaterial | undefined
        if (!m) return
        m.uniforms.uTime.value = state.clock.elapsedTime
        m.uniforms.uPixelRatio.value = state.gl.getPixelRatio()
        m.uniforms.uStrength.value = strength
    })

    return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}
