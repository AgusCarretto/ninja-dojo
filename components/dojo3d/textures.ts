import * as THREE from 'three'

// Texturas generadas en canvas (sin descargas): se crean una sola vez y se comparten.

let softTexture: THREE.CanvasTexture | null = null
let petalTexture: THREE.CanvasTexture | null = null

// Punto radial suave: halos, niebla, luciérnagas
export function getSoftTexture(): THREE.CanvasTexture {
    if (softTexture) return softTexture
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.6)')
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    softTexture = new THREE.CanvasTexture(canvas)
    softTexture.colorSpace = THREE.SRGBColorSpace
    return softTexture
}

// Pétalo/hoja: óvalo con punta, se tiñe con el color del material
export function getPetalTexture(): THREE.CanvasTexture {
    if (petalTexture) return petalTexture
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.translate(size / 2, size / 2)
    ctx.rotate(Math.PI / 5)
    ctx.beginPath()
    ctx.moveTo(0, -size * 0.42)
    ctx.quadraticCurveTo(size * 0.3, -size * 0.05, 0, size * 0.4)
    ctx.quadraticCurveTo(-size * 0.3, -size * 0.05, 0, -size * 0.42)
    ctx.fillStyle = 'rgba(255,255,255,0.95)'
    ctx.fill()
    petalTexture = new THREE.CanvasTexture(canvas)
    petalTexture.colorSpace = THREE.SRGBColorSpace
    return petalTexture
}

// Generador pseudoaleatorio con semilla (mulberry32): resultados estables entre renders
export function makeRandom(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
