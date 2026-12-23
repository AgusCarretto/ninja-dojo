// Efectos de sonido cortos sintetizados con WebAudio (sin archivos que bajar).
// Respetan el mute global: SoundProvider llama a setSfxMuted().

let ctx: AudioContext | null = null
let muted = false

export function setSfxMuted(value: boolean) {
    muted = value
}

function audio(): AudioContext | null {
    if (muted || typeof window === 'undefined') return null
    if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!AC) return null
        ctx = new AC()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
}

function tone(
    a: AudioContext, freq: number, freqEnd: number, start: number, dur: number,
    type: OscillatorType = 'sine', vol = 0.2,
) {
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, start)
    o.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), start + dur)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.exponentialRampToValueAtTime(vol, start + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
    o.connect(g).connect(a.destination)
    o.start(start)
    o.stop(start + dur + 0.02)
}

function noise(a: AudioContext, start: number, dur: number, cutoff: number, vol = 0.25) {
    const len = Math.ceil(a.sampleRate * dur)
    const buf = a.createBuffer(1, len, a.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2)
    const src = a.createBufferSource()
    src.buffer = buf
    const f = a.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = cutoff
    const g = a.createGain()
    g.gain.value = vol
    src.connect(f).connect(g).connect(a.destination)
    src.start(start)
}

export const sfx = {
    // agarrar un objeto
    pop() {
        const a = audio(); if (!a) return
        tone(a, 520, 980, a.currentTime, 0.09, 'sine', 0.18)
    },
    // apoyar un objeto en el pasto
    place() {
        const a = audio(); if (!a) return
        const t = a.currentTime
        tone(a, 180, 70, t, 0.16, 'sine', 0.35)
        noise(a, t, 0.18, 900, 0.22)
        tone(a, 880, 1320, t + 0.05, 0.12, 'triangle', 0.06)
    },
    // girar
    tick() {
        const a = audio(); if (!a) return
        tone(a, 1400, 1100, a.currentTime, 0.04, 'square', 0.04)
    },
    // no se puede
    deny() {
        const a = audio(); if (!a) return
        const t = a.currentTime
        tone(a, 220, 160, t, 0.12, 'square', 0.06)
        tone(a, 180, 120, t + 0.1, 0.14, 'square', 0.06)
    },
    // guardar en el inventario
    whoosh() {
        const a = audio(); if (!a) return
        noise(a, a.currentTime, 0.25, 2400, 0.12)
        tone(a, 700, 300, a.currentTime, 0.2, 'sine', 0.05)
    },
    // una moneda que llega al contador
    coin(i = 0) {
        const a = audio(); if (!a) return
        const t = a.currentTime
        const base = 1320 + (i % 4) * 90
        tone(a, base, base, t, 0.07, 'square', 0.035)
        tone(a, base * 1.5, base * 1.5, t + 0.06, 0.18, 'square', 0.03)
    },
    // logro desbloqueado: arpegio
    chime() {
        const a = audio(); if (!a) return
        const t = a.currentTime
        ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            tone(a, f, f, t + i * 0.09, 0.5, 'triangle', 0.12)
            tone(a, f * 2, f * 2, t + i * 0.09, 0.3, 'sine', 0.03)
        })
    },
    // pergamino enviado
    paper() {
        const a = audio(); if (!a) return
        noise(a, a.currentTime, 0.12, 5000, 0.1)
        noise(a, a.currentTime + 0.08, 0.1, 3500, 0.08)
    },
}
