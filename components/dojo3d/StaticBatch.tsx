'use client'

import { useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bucketFor } from './batch-bucket'

// Agrupador estático: al montar, junta todas las mallas fijas de sus hijos que
// comparten tipo de material en UNA malla con colores por vértice, y oculta las
// originales. Así decenas de piezas (tablas, torii, árboles, piedras) cuestan
// 1-4 dibujos en vez de cientos, clave para celulares de gama media.
//
// Se saltean (quedan como están): mallas instanciadas, invisibles, con textura,
// transparentes, emisivas (faroles) o que ya usan colores por vértice.
// Para que refleje cambios de props hay que remontarlo (usar `key`).

interface Bucket {
    geos: THREE.BufferGeometry[]
    flatShading: boolean
    roughness: number
    metalness: number
    side: THREE.Side
    cast: boolean
    receive: boolean
}

// desaturate (0-1): mezcla los colores hacia gris y los oscurece un poco (piezas "dormidas").
// uniform: un solo material para todo (1 dibujo); shadows={false}: no proyecta sombra.
export default function StaticBatch({ children, desaturate = 0, uniform = false, shadows = true }: { children: React.ReactNode; desaturate?: number; uniform?: boolean; shadows?: boolean }) {
    const group = useRef<THREE.Group>(null)

    useLayoutEffect(() => {
        const root = group.current
        if (!root) return
        root.updateMatrixWorld(true)
        const toLocal = new THREE.Matrix4().copy(root.matrixWorld).invert()
        const rel = new THREE.Matrix4()
        const buckets = new Map<string, Bucket>()
        const hidden: THREE.Object3D[] = []

        root.traverse(obj => {
            const mesh = obj as THREE.Mesh
            if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !mesh.visible) return
            if (mesh.userData.batched) return
            const mat = mesh.material as THREE.MeshStandardMaterial
            if (Array.isArray(mat) || !mat.isMeshStandardMaterial) return
            if (mat.map || mat.transparent || mat.vertexColors) return
            const emissive = Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b) * mat.emissiveIntensity
            if (emissive > 0.3) return

            // posición + normal en el espacio del grupo, color del material por vértice
            const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
            const geo = new THREE.BufferGeometry()
            geo.setAttribute('position', src.getAttribute('position').clone())
            geo.setAttribute('normal', src.getAttribute('normal').clone())
            src.dispose()
            rel.multiplyMatrices(toLocal, mesh.matrixWorld)
            geo.applyMatrix4(rel)
            const n = geo.getAttribute('position').count
            const colors = new Float32Array(n * 3)
            const { r, g, b: bl } = mat.color
            const lum = r * 0.3 + g * 0.59 + bl * 0.11
            const dim = 1 - desaturate * 0.22
            const cr = (r + (lum - r) * desaturate) * dim
            const cg = (g + (lum - g) * desaturate) * dim
            const cb = (bl + (lum - bl) * desaturate) * dim
            for (let i = 0; i < n; i++) {
                colors[i * 3] = cr
                colors[i * 3 + 1] = cg
                colors[i * 3 + 2] = cb
            }
            geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

            const spec = bucketFor(mat, uniform)
            let b = buckets.get(spec.key)
            if (!b) {
                b = { geos: [], flatShading: spec.flatShading, roughness: spec.roughness, metalness: spec.metalness, side: spec.side as THREE.Side, cast: false, receive: false }
                buckets.set(spec.key, b)
            }
            b.geos.push(geo)
            b.cast ||= shadows && mesh.castShadow
            b.receive ||= mesh.receiveShadow
            hidden.push(mesh)
        })

        const created: THREE.Mesh[] = []
        buckets.forEach(b => {
            const merged = mergeGeometries(b.geos, false)
            b.geos.forEach(g => g.dispose())
            if (!merged) return
            const material = new THREE.MeshStandardMaterial({
                vertexColors: true,
                flatShading: b.flatShading,
                roughness: b.roughness,
                metalness: b.metalness,
                side: b.side,
            })
            const mesh = new THREE.Mesh(merged, material)
            mesh.castShadow = b.cast
            mesh.receiveShadow = b.receive
            mesh.userData.batched = true
            root.add(mesh)
            created.push(mesh)
        })
        hidden.forEach(o => { o.visible = false })

        return () => {
            created.forEach(m => {
                root.remove(m)
                m.geometry.dispose()
                ;(m.material as THREE.Material).dispose()
            })
            hidden.forEach(o => { o.visible = true })
        }
    }, [desaturate, uniform, shadows])

    return <group ref={group}>{children}</group>
}
