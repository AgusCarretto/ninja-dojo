'use client'
// "Islas vecinas": acceso rápido a los dojos de aliados (y de los más constantes),
// para visitarlos, darles honor y dejarles un pergamino.
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ChevronRight, Flame, Users } from 'lucide-react'

export interface Neighbor {
    id: string
    username: string
    level: number
    streak_count: number
    avatar_url: string | null
    decor: number          // objetos colocados en su isla
    friend: boolean
}

const HUES = [18, 200, 280, 140, 330, 45, 170, 240]

function hueOf(name: string) {
    let h = 0
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
    return HUES[h % HUES.length]
}

export default function NeighborsStrip({ neighbors }: { neighbors: Neighbor[] }) {
    if (!neighbors.length) return null
    return (
        <section className="w-full max-w-lg mx-auto px-5 pt-6">
            <div className="flex items-end justify-between mb-3">
                <div>
                    <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white/85 flex items-center gap-2">
                        <Users size={16} className="text-amber-400" /> Islas vecinas
                    </h3>
                    <p className="text-[11px] text-white/45 mt-0.5">Visitalas, dales honor y dejá un pergamino</p>
                </div>
                <Link href="/social" className="text-[11px] font-bold text-amber-400/90 flex items-center">
                    Ver clan <ChevronRight size={14} />
                </Link>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2 -mx-5 px-5">
                {neighbors.map((n, i) => {
                    const hue = hueOf(n.username)
                    return (
                        <motion.div
                            key={n.id}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.05, type: 'spring', damping: 20, stiffness: 260 }}
                            className="shrink-0"
                        >
                            <Link
                                href={`/dojo/${encodeURIComponent(n.username)}`}
                                data-tutorial={i === 0 ? 'neighbor' : undefined}
                                className="relative block w-[124px] rounded-2xl overflow-hidden border border-white/10 active:scale-95 transition-transform"
                                style={{ background: `linear-gradient(160deg, hsl(${hue} 55% 22%), hsl(${hue + 30} 45% 10%) 70%)` }}
                            >
                                {/* mini isla */}
                                <div className="relative h-[70px] flex items-end justify-center">
                                    <div className="absolute inset-x-4 bottom-3 h-5 rounded-[50%] bg-gradient-to-b from-emerald-500/80 to-emerald-800/80 shadow-[0_6px_14px_rgba(0,0,0,0.45)]" />
                                    <div className="absolute inset-x-7 bottom-0 h-4 rounded-b-[60%] bg-gradient-to-b from-stone-600 to-stone-900" />
                                    <div className="relative mb-4 w-11 h-11 rounded-full border-2 border-white/25 bg-black/40 backdrop-blur flex items-center justify-center text-lg font-black text-white shadow-lg">
                                        {n.avatar_url || n.username.slice(0, 1).toUpperCase()}
                                    </div>
                                    {n.streak_count > 0 && (
                                        <span className="absolute top-2 right-2 flex items-center gap-0.5 text-[10px] font-black text-orange-200 bg-black/45 rounded-full px-1.5 py-0.5">
                                            <Flame size={10} className="text-orange-400" /> {n.streak_count}
                                        </span>
                                    )}
                                    {n.friend && (
                                        <span className="absolute top-2 left-2 text-[9px] font-black uppercase tracking-wider text-emerald-200 bg-emerald-500/25 border border-emerald-400/30 rounded-full px-1.5 py-0.5">
                                            Aliado
                                        </span>
                                    )}
                                </div>
                                <div className="px-2.5 pb-2.5 pt-1.5 bg-black/30">
                                    <p className="text-xs font-black text-white truncate">{n.username}</p>
                                    <p className="text-[10px] text-white/55 font-bold">
                                        Nv {n.level} · {n.decor} {n.decor === 1 ? 'objeto' : 'objetos'}
                                    </p>
                                </div>
                            </Link>
                        </motion.div>
                    )
                })}
            </div>
        </section>
    )
}
