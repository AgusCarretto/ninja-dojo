// Tinte de día/noche sobre los uniforms de color del paisaje.
// Los colores de SPECS se crean una sola vez (al cargar el módulo) y se comparten entre
// armados: nunca se modifican, se reemplazan por copias teñidas (si no, el tinte se acumula
// en cada armado y queda puesto hasta en la mañana).

import type * as THREE from 'three'
import { gradeRgb, type Grade } from './day-cycle.ts'

// las luces del relieve no: los vértices ya están teñidos (sería oscurecer dos veces)
export const LIGHT_UNIFORMS = new Set(['uSun', 'uSky', 'uGround'])

interface WithUniforms { uniforms: Record<string, { value: unknown }> }

export function gradeUniforms(mats: WithUniforms[], g: Grade): void {
    // un color compartido entre materiales sigue compartido (una sola copia teñida)
    const done = new Map<THREE.Color, THREE.Color>()
    for (const mat of mats) {
        for (const [name, u] of Object.entries(mat.uniforms)) {
            if (LIGHT_UNIFORMS.has(name)) continue
            const c = u.value as THREE.Color | null
            if (!c || !(c as { isColor?: boolean }).isColor) continue
            let out = done.get(c)
            if (!out) {
                const rgb = gradeRgb([c.r, c.g, c.b], g)
                out = c.clone().setRGB(rgb[0], rgb[1], rgb[2])
                done.set(c, out)
            }
            u.value = out
        }
    }
}
