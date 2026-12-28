// ¿Se llegó a esta página con el botón Atrás del navegador?
// Next reusa la página que tenía en memoria al ir Atrás/Adelante: sirve para pedir
// datos frescos y que los festejos (nivel, piezas, zonas) se vean al volver al dojo.

export function createBackNav(now: () => number) {
    let last = -Infinity
    return {
        mark() { last = now() },
        /** hubo un Atrás/Adelante hace menos de `ms` milisegundos */
        cameBack(ms = 3000) { return now() - last < ms },
    }
}

export const backNav = createBackNav(() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))

if (typeof window !== 'undefined') window.addEventListener('popstate', () => backNav.mark())
