// Escena de desbloqueo de una zona: tiempos y qué se ve mientras tanto.
import { zoneStates, type ZoneId, type ZoneState } from './zones.ts'

/** segundos de cada parte: la cámara vuela, la isla sube y se arma el puente, queda el cartel */
export const REVEAL = { fly: 1.2, rise: 2.6, hold: 2.2 }

export type RevealPhase = 'fly' | 'rise' | 'hold' | 'done'

/** Momento de la escena a los `elapsed` segundos: fase, avance de la isla (0→1) y si va el cartel */
export function revealAt(elapsed: number): { phase: RevealPhase; t: number; banner: boolean } {
    const riseEnd = REVEAL.fly + REVEAL.rise
    const end = riseEnd + REVEAL.hold
    const t = elapsed >= riseEnd ? 1 : Math.max(0, (elapsed - REVEAL.fly) / REVEAL.rise)
    const phase: RevealPhase = elapsed < REVEAL.fly ? 'fly' : elapsed < riseEnd ? 'rise' : elapsed < end ? 'hold' : 'done'
    // el cartel sale cuando el puente ya casi está (Archipelago arma las tablas hasta t = 0.95)
    const banner = phase !== 'done' && t >= 0.9
    return { phase, t, banner }
}

/** Estados para dibujar: las zonas en cola se ven cerradas hasta que les toca su escena */
export function displayZoneStates(level: number, queue: ZoneId[], revealing: ZoneId | null): Record<ZoneId, ZoneState> {
    const s = zoneStates(level)
    for (const id of queue) if (id !== revealing) s[id] = 'locked'
    return s
}
