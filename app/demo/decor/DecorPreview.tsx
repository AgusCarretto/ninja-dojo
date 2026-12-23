'use client'
// Vista previa de los modelos de decoración (para modelar y revisar).
// /demo/decor            -> todos en grilla
// /demo/decor?only=id    -> uno solo, grande
// /demo/decor?bg=bg_forest -> con la luz de otro fondo (noche: revisar brillos)

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Html } from '@react-three/drei'
import { DECOR_MODELS } from '@/components/dojo3d/decor'
import { DECOR_BY_ID } from '@/lib/constants/decor'
import { getTheme } from '@/components/dojo3d/theme'

function Scene() {
    const params = useSearchParams()
    const only = params.get('only')
    const { theme } = getTheme(params.get('bg') ?? undefined)
    const ids = only ? [only] : Object.keys(DECOR_MODELS)
    const cols = Math.ceil(Math.sqrt(ids.length))
    const spacing = 2.2
    const span = (cols - 1) * spacing

    return (
        <Canvas
            shadows="percentage"
            dpr={[1, 2]}
            camera={{ fov: 40, position: only ? [2.2, 1.8, 3.6] : [0, span * 0.9 + 4, span * 1.05 + 5] }}
            style={{ background: theme.skyHorizon }}
        >
            <ambientLight intensity={theme.ambient} />
            <hemisphereLight args={[theme.hemiSky, theme.hemiGround, 0.9]} />
            <directionalLight
                position={theme.keyPosition}
                color={theme.keyColor}
                intensity={theme.keyIntensity}
                castShadow
                shadow-mapSize={[2048, 2048]}
                shadow-camera-left={-12}
                shadow-camera-right={12}
                shadow-camera-top={12}
                shadow-camera-bottom={-12}
            />
            <directionalLight position={[2, 4, 8]} intensity={0.35} />
            <mesh rotation-x={-Math.PI / 2} receiveShadow>
                <circleGeometry args={[only ? 3 : span + 3, 48]} />
                <meshStandardMaterial color={theme.grass} flatShading roughness={0.95} />
            </mesh>
            {ids.map((id, i) => {
                const Model = DECOR_MODELS[id]
                if (!Model) return null
                const x = only ? 0 : (i % cols) * spacing - span / 2
                const z = only ? 0 : Math.floor(i / cols) * spacing - span / 2
                const r = DECOR_BY_ID[id]?.radius ?? 0.5
                return (
                    <group key={id} position={[x, 0, z]}>
                        <Model />
                        {/* huella del catálogo: el modelo no debería salirse de este anillo */}
                        <mesh rotation-x={-Math.PI / 2} position-y={0.005}>
                            <ringGeometry args={[r - 0.02, r, 40]} />
                            <meshBasicMaterial color="#ffffff" transparent opacity={0.5} />
                        </mesh>
                        {!only && (
                            <Html position={[0, -0.05, r + 0.35]} center>
                                <span style={{ font: '600 11px system-ui', color: '#fff', background: 'rgba(0,0,0,.55)', padding: '2px 6px', borderRadius: 6, whiteSpace: 'nowrap' }}>
                                    {DECOR_BY_ID[id]?.name ?? id}
                                </span>
                            </Html>
                        )}
                    </group>
                )
            })}
            <OrbitControls target={[0, only ? 0.6 : 0, 0]} />
        </Canvas>
    )
}

export default function DecorPreview() {
    return (
        <div style={{ position: 'fixed', inset: 0 }}>
            <Suspense fallback={null}>
                <Scene />
            </Suspense>
        </div>
    )
}
