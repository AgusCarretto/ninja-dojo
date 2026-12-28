// Pedido de foto de postal: la UI pide, la escena (dentro del Canvas) atiende en el
// próximo cuadro y devuelve la imagen como data URL.

interface CaptureRequest {
    level: number
    resolve: (url: string) => void
    reject: (err: unknown) => void
}

let pending: CaptureRequest | null = null

export const captureStore = {
    request(level: number): Promise<string> {
        pending?.reject(new Error('reemplazado'))
        return new Promise((resolve, reject) => {
            pending = { level, resolve, reject }
            // si la escena está en pausa (fuera de pantalla) no queda colgado
            setTimeout(() => {
                if (pending?.resolve === resolve) {
                    pending = null
                    reject(new Error('la escena no respondió'))
                }
            }, 4000)
        })
    },
    take(): CaptureRequest | null {
        const r = pending
        pending = null
        return r
    },
}
