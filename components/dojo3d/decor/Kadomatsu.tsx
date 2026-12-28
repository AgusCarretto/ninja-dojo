'use client'
// Kadomatsu (Año Nuevo): tres cañas de bambú cortadas en diagonal dentro de un balde de
// paja atado con cuerda, ramitas de pino alrededor y flores de ciruelo rojas. 1 draw call.
import * as THREE from 'three'
import { MeshBuilder, jitterGeo, tint } from '../props-kit'
import { makeRandom } from '../textures'
import { getStdMat } from './_kitA'

let cache: THREE.BufferGeometry | null = null

// caña con el corte en diagonal: la tapa baja hacia +z (el corte mira a la cámara)
function cutBamboo(r: number, h: number, slope: number): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(r, r * 1.04, h, 8, 1, false)
    const pos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > h / 2 - 1e-4) pos.setY(i, h / 2 - pos.getZ(i) * slope)
    }
    g.translate(0, h / 2, 0)
    return g
}

function getGeo(): THREE.BufferGeometry {
    if (cache) return cache
    const rand = makeRandom(1228)
    const B = new MeshBuilder(rand)
    const straw = new THREE.Color('#c9a25e')
    const green = new THREE.Color('#5f9a3a')
    const cut = new THREE.Color('#f1e6bf')

    // balde de paja con franjas y dos ataduras de cuerda
    B.add(new THREE.CylinderGeometry(0.2, 0.17, 0.26, 12), null, {
        pos: [0, 0.13, 0], jitter: 0.06,
        face: (cy, _nx, ny) => (ny > 0.5 ? tint('#6e5233', -0.05) : tint(straw, Math.sin(cy * 90) * 0.05)),
    })
    for (const y of [0.06, 0.2]) {
        B.add(new THREE.CylinderGeometry(0.207, 0.207, 0.022, 12), '#7a5a30', { pos: [0, y, 0], jitter: 0.04 })
    }
    // nudo de la cuerda al frente
    B.add(new THREE.IcosahedronGeometry(0.03, 0), '#6b4c28', { pos: [0, 0.2, 0.205], scale: [1.4, 0.8, 0.7] })

    // tres cañas: alta atrás, media y baja adelante
    const canes: [number, number, number, number][] = [
        [0, -0.05, 0.78, 0.05],
        [-0.075, 0.05, 0.62, 0.046],
        [0.08, 0.055, 0.52, 0.046],
    ]
    for (const [x, z, h, r] of canes) {
        B.add(cutBamboo(r, h, 0.9), null, {
            pos: [x, 0.12, z], jitter: 0.05,
            face: (_cy, _nx, ny) => (ny > 0.45 ? cut : tint(green, (rand() - 0.5) * 0.06)),
        })
        // nudos del bambú
        for (let y = 0.3; y < 0.12 + h - 0.12; y += 0.17) {
            B.add(new THREE.CylinderGeometry(r * 1.12, r * 1.12, 0.014, 8), tint(green, -0.08), { pos: [x, y, z] })
        }
    }

    // ramitas de pino alrededor de la boca del balde
    const pine = new THREE.Color('#2f6a3a')
    for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 + 0.2
        const s = 0.07 + rand() * 0.03
        B.add(jitterGeo(new THREE.ConeGeometry(s, s * 1.8, 5), rand, s * 0.15), null, {
            pos: [Math.cos(a) * 0.15, 0.29, Math.sin(a) * 0.15],
            rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9],
            face: (_cy, _nx, ny) => tint(pine, ny * 0.06 + (rand() - 0.5) * 0.05),
        })
    }
    // flores de ciruelo: rojas y blancas sobre el pino, al frente
    for (const [x, z, c] of [[-0.12, 0.13, '#e2342c'], [0.13, 0.12, '#f6efe8'], [0.02, 0.17, '#e2342c'], [-0.16, -0.02, '#f6efe8']] as const) {
        B.add(new THREE.IcosahedronGeometry(0.025, 0), c, { pos: [x, 0.33, z] })
        B.add(new THREE.IcosahedronGeometry(0.009, 0), '#ffd04a', { pos: [x, 0.355, z] })
    }
    cache = B.build()!
    return cache
}

export default function Kadomatsu() {
    return (
        <group dispose={null}>
            <mesh geometry={getGeo()} material={getStdMat(0.75)} castShadow receiveShadow />
        </group>
    )
}
