// A qué grupo de StaticBatch va un material: las mallas del mismo grupo se dibujan juntas.
// uniform: todo a un solo grupo (piezas lejanas o apagadas, donde el brillo no se nota).

export interface BucketMaterial {
    flatShading: boolean
    roughness: number
    metalness: number
    side: number
}

export interface BucketSpec extends BucketMaterial {
    key: string
}

const DOUBLE_SIDE = 2 // THREE.DoubleSide

export function bucketFor(mat: BucketMaterial, uniform: boolean): BucketSpec {
    if (uniform) return { key: 'uniform', flatShading: true, roughness: 0.9, metalness: 0, side: DOUBLE_SIDE }
    const roughness = Math.round(mat.roughness * 5) / 5
    const metalness = Math.round(mat.metalness * 5) / 5
    return {
        key: `${mat.flatShading}|${roughness}|${metalness}|${mat.side}`,
        flatShading: mat.flatShading,
        roughness,
        metalness,
        side: mat.side,
    }
}
