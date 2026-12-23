// Estado del editor de la isla, compartido entre el HUD (DOM) y la escena 3D.
// Lo que cambia a cada cuadro (posición del objeto en la mano) vive en campos
// mutables que la escena lee en useFrame; el HUD solo se entera de los cambios
// de "qué tengo en la mano" y "entra o no entra" (snapshot inmutable).

export type HeldFrom = 'inventory' | 'island'

export interface Held {
    id: string              // id de la fila island_items
    itemId: string          // id del catálogo (decor_*)
    x: number
    z: number
    rot: number
    from: HeldFrom
    origin?: { x: number; z: number; rot: number }
}

export interface EditorSnapshot {
    heldId: string | null
    heldItemId: string | null
    from: HeldFrom | null
    valid: boolean
}

type Validator = (itemId: string, x: number, z: number, excludeId: string) => boolean
type SpotFinder = (itemId: string, excludeId: string) => { x: number; z: number } | null

const EMPTY: EditorSnapshot = { heldId: null, heldItemId: null, from: null, valid: false }

class EditorStore {
    held: Held | null = null
    valid = false
    lastDrop: DropInfo | null = null
    camAz = 0                // giro de cámara elegido con los botones del editor
    dragging = false         // mientras se arrastra, la cámara no persigue al objeto (evita que se deslice)
    private validator: Validator | null = null
    private spotFinder: SpotFinder | null = null
    private snap: EditorSnapshot = EMPTY
    private listeners = new Set<() => void>()

    subscribe = (fn: () => void) => {
        this.listeners.add(fn)
        return () => { this.listeners.delete(fn) }
    }
    getSnapshot = () => this.snap
    getServerSnapshot = () => EMPTY

    private emit() {
        const h = this.held
        this.snap = h
            ? { heldId: h.id, heldItemId: h.itemId, from: h.from, valid: this.valid }
            : EMPTY
        this.listeners.forEach(fn => fn())
    }

    // La escena registra cómo validar y cómo buscar lugar (necesita la geometría de la isla)
    setTools(validator: Validator | null, spotFinder: SpotFinder | null) {
        this.validator = validator
        this.spotFinder = spotFinder
    }

    private revalidate() {
        const h = this.held
        const v = !!h && !!this.validator && this.validator(h.itemId, h.x, h.z, h.id)
        if (v !== this.valid) {
            this.valid = v
            this.emit()
        }
    }

    // Agarrar un objeto guardado: aparece en el mejor lugar libre cerca del frente
    pickFromInventory(id: string, itemId: string) {
        const spot = this.spotFinder?.(itemId, id) ?? { x: 1.4, z: 3.4 }
        this.held = { id, itemId, x: spot.x, z: spot.z, rot: 0, from: 'inventory' }
        this.valid = !!this.validator?.(itemId, spot.x, spot.z, id)
        this.emit()
    }

    // Agarrar un objeto que ya estaba en la isla
    pickFromIsland(id: string, itemId: string, x: number, z: number, rot: number) {
        this.held = { id, itemId, x, z, rot, from: 'island', origin: { x, z, rot } }
        this.valid = !!this.validator?.(itemId, x, z, id)
        this.emit()
    }

    move(x: number, z: number) {
        if (!this.held) return
        this.held.x = x
        this.held.z = z
        this.revalidate()
    }

    rotate(step = Math.PI / 4) {
        if (!this.held) return
        this.held.rot += step
    }

    markDrop(id: string, x: number, z: number, r: number) {
        this.lastDrop = { id, at: performance.now(), x, z, r }
    }

    nudgeCamera(d: number) {
        this.camAz = Math.max(-1.2, Math.min(1.2, this.camAz + d))
    }

    clear() {
        if (!this.held) return
        this.held = null
        this.valid = false
        this.emit()
    }
}

export const editorStore = new EditorStore()

// Último objeto apoyado (para la animación de caída + polvo)
export interface DropInfo { id: string; at: number; x: number; z: number; r: number }
