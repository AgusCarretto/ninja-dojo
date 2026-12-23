// Estado compartido de la cámara libre. Lo mueven los dedos (CameraRig), el botón 🔥 y la
// escena de desbloqueo de zonas. CameraRig lo lee en cada cuadro y lo sigue con suavidad.

export const DEFAULT_LAMBDA = 6

class CameraStore {
    /** punto del piso (coordenadas de la isla) que mira la cámara */
    target = { x: 0, z: 0 }
    /** multiplica la distancia de juego: < 1 acerca, > 1 aleja */
    zoom = 1
    /** hay dedos apoyados: la cámara sigue al dedo sin retraso */
    touching = false
    /** escena de desbloqueo en curso: los dedos no mueven la cámara */
    locked = false
    /** qué tan rápido alcanza el objetivo (más alto = más rápido) */
    lambda = DEFAULT_LAMBDA

    reset() {
        this.target = { x: 0, z: 0 }
        this.zoom = 1
        this.touching = false
        this.locked = false
        this.lambda = DEFAULT_LAMBDA
    }

    /** volver al fogón */
    focusHome() {
        this.target = { x: 0, z: 0 }
        this.zoom = 1
        this.lambda = 2.6
    }

    /** vuelo controlado (escena de desbloqueo); bloquea los dedos hasta release() */
    flyTo(x: number, z: number, zoom: number, lambda = 1.6) {
        this.target = { x, z }
        this.zoom = zoom
        this.lambda = lambda
        this.locked = true
    }

    release() {
        this.locked = false
    }

    /** el usuario tomó el control: velocidad normal */
    userMoved() {
        this.lambda = DEFAULT_LAMBDA
    }
}

export const cameraStore = new CameraStore()
