'use client'

import { useState } from 'react'
import Link from 'next/link'
import confetti from 'canvas-confetti'
import useSound from 'use-sound'
import { Flame, Sparkles, Mountain, Swords } from 'lucide-react'
import Dojo3D from '@/components/dojo3d/Dojo3D'
import { SHOP_ITEMS } from '@/lib/constants/items'
import { getFlamePalette } from '@/components/dojo3d/theme'
import { useSoundContext } from '@/components/ui/SoundContext'

const BACKGROUNDS = SHOP_ITEMS.filter(i => i.type === 'background')
const FLAMES = SHOP_ITEMS.filter(i => i.type === 'flame')

const STREAK_PRESETS = [
    { value: 0, label: 'Apagado' },
    { value: 3, label: '3 días' },
    { value: 12, label: '12 días' },
    { value: 35, label: '35 días' },
    { value: 70, label: '70 días' },
]

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
    return (
        <button
            onClick={onClick}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition-all duration-200 active:scale-95 ${active
                ? 'bg-white/15 border-white/40 text-white shadow-[0_0_16px_rgba(255,255,255,0.12)]'
                : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white hover:border-white/25'
                }`}
            style={active && color ? { borderColor: color, boxShadow: `0 0 18px ${color}55` } : undefined}
        >
            {children}
        </button>
    )
}

export default function DemoClient() {
    const [streak, setStreak] = useState(12)
    const [background, setBackground] = useState('bg_mountain')
    const [flame, setFlame] = useState<string | undefined>(undefined)
    const { isMuted } = useSoundContext()
    const [playGong] = useSound('/sounds/gong.mp3', { volume: 0.4, soundEnabled: !isMuted })
    const [playLevelUp] = useSound('/sounds/levelup.mp3', { volume: 0.5, soundEnabled: !isMuted })

    const palette = getFlamePalette(streak, flame)

    const completeMission = () => {
        const next = streak + 1
        setStreak(next)
        const tierUp = [1, 10, 30, 60].includes(next)
        if (tierUp) {
            playLevelUp()
        } else {
            playGong()
        }
        confetti({
            particleCount: tierUp ? 160 : 70,
            spread: tierUp ? 100 : 60,
            startVelocity: 38,
            origin: { y: 0.55 },
            colors: [palette.core, palette.mid, palette.outer, '#ffffff'],
            disableForReducedMotion: true,
        })
    }

    return (
        <main className="min-h-[100dvh] bg-background text-white flex flex-col">
            {/* ESCENA */}
            <section className="relative h-[62dvh] min-h-[400px]">
                <Dojo3D streak={streak} backgroundId={background} fireColorId={flame} showPlaceName={false} />
                <header className="absolute top-0 inset-x-0 flex justify-center pt-3 pointer-events-none">
                    <div className="flex items-center gap-2 bg-black/45 backdrop-blur-md border border-white/10 rounded-full pl-3 pr-1.5 py-1">
                        <span className="text-xs font-black tracking-wide">Mi Camino Ninja</span>
                        <span className="text-[9px] font-black uppercase tracking-widest bg-orange-500 text-black px-1.5 py-0.5 rounded-full">Demo</span>
                    </div>
                </header>
            </section>

            {/* CONTROLES */}
            <section className="relative z-10 -mt-4 flex-1 rounded-t-3xl bg-zinc-950/95 border-t border-white/10 px-4 pt-5 pb-10 space-y-5 shadow-[0_-20px_40px_rgba(0,0,0,0.8)]">
                <button
                    onClick={completeMission}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl font-black uppercase tracking-wider text-sm text-black active:scale-[0.98] transition-transform"
                    style={{ background: `linear-gradient(135deg, ${palette.core}, ${palette.mid} 55%, ${palette.outer})`, boxShadow: `0 8px 30px ${palette.mid}55` }}
                >
                    <Swords size={18} /> Completar misión del día
                </button>

                <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                        <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-white/50">
                            <Flame size={14} /> Racha
                        </h2>
                        <span className="text-sm font-black tabular-nums" style={{ color: palette.mid }}>{streak} días</span>
                    </div>
                    <input
                        type="range"
                        min={0}
                        max={100}
                        value={streak}
                        onChange={e => setStreak(Number(e.target.value))}
                        aria-label="Días de racha"
                        className="w-full h-2 rounded-full appearance-none bg-white/10 cursor-pointer"
                        style={{ accentColor: palette.mid }}
                    />
                    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
                        {STREAK_PRESETS.map(p => (
                            <Chip key={p.value} active={streak === p.value} onClick={() => setStreak(p.value)}>
                                {p.label}
                            </Chip>
                        ))}
                    </div>
                </div>

                <div className="space-y-2.5">
                    <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-white/50">
                        <Mountain size={14} /> Escenario
                    </h2>
                    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
                        {BACKGROUNDS.map(bg => (
                            <Chip key={bg.id} active={background === bg.id} onClick={() => setBackground(bg.id)}>
                                <span className="mr-1">{bg.image}</span>{bg.name}
                            </Chip>
                        ))}
                    </div>
                </div>

                <div className="space-y-2.5">
                    <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-white/50">
                        <Sparkles size={14} /> Color de fuego
                    </h2>
                    <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
                        <Chip active={!flame} onClick={() => setFlame(undefined)} color={getFlamePalette(streak).mid}>
                            🔥 Según racha
                        </Chip>
                        {FLAMES.map(f => (
                            <Chip key={f.id} active={flame === f.id} onClick={() => setFlame(f.id)} color={getFlamePalette(streak, f.id).mid}>
                                <span className="mr-1">{f.image}</span>{f.name}
                            </Chip>
                        ))}
                    </div>
                </div>

                <p className="text-center text-xs text-white/40 leading-relaxed pt-2">
                    Tu racha alimenta el fuego del dojo: crece cada día que cumplís tus misiones y cambia de color a los 10, 30 y 60 días.
                </p>
                <Link
                    href="/login"
                    className="block w-full text-center py-3 rounded-2xl border border-white/15 text-sm font-bold text-white/80 hover:bg-white/5"
                >
                    Empezar mi camino
                </Link>
            </section>
        </main>
    )
}
