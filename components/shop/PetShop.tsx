'use client'
// Pestaña "Mascotas" de la tienda: cuatro compañeros caros (metas de varias semanas).
// Se compran una vez y se llevan (equipped.pet); la que te acompaña sigue al ninja en la isla.
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Check, Lock } from 'lucide-react'
import { PETS, type PetDef } from '@/lib/constants/pets'
import { DecorShopStyles, GoldCoin, Sparkle, ThumbLoading, formatGold } from './decor-ui'

const DecorThumb = dynamic(
    () => import('@/components/dojo3d/decor/thumbnails').then(m => m.DecorThumb),
    { ssr: false, loading: () => <ThumbLoading /> },
)

export interface PetShopProps {
    gold: number
    level: number
    owned: string[]                                   // purchased_items
    equipped?: string                                 // equipped.pet
    busyId?: string | null
    onBuy: (pet: PetDef) => Promise<boolean>          // compra y la lleva
    onEquip: (pet: PetDef) => Promise<boolean>
}

const GLOW: Record<string, string> = {
    pet_cat: 'rgba(160,170,190,0.45)',
    pet_shiba: 'rgba(245,160,80,0.45)',
    pet_fox: 'rgba(255,120,40,0.5)',
    pet_tanuki: 'rgba(190,140,90,0.5)',
}

export default function PetShop({ gold, level, owned, equipped, busyId = null, onBuy, onEquip }: PetShopProps) {
    // las caras se confirman con un segundo toque
    const [confirm, setConfirm] = useState<string | null>(null)

    return (
        <div className="space-y-4">
            <DecorShopStyles />
            <p className="text-sm text-text-secondary">
                Un compañero que sigue a tu ninja por la isla, se sienta con él junto al fuego y se duerme de noche.
                Lo ven tus aliados y sale en tu postal.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PETS.map(pet => {
                    const has = owned.includes(pet.id)
                    const withYou = equipped === pet.id
                    const locked = level < pet.requiredLevel
                    const missing = Math.max(0, pet.price - gold)
                    const busy = busyId === pet.id
                    const asking = confirm === pet.id
                    const buy = async () => {
                        if (!asking) { setConfirm(pet.id); return }
                        setConfirm(null)
                        await onBuy(pet)
                    }
                    return (
                        <div
                            key={pet.id}
                            className={`relative overflow-hidden rounded-[22px] p-[1.5px] ${withYou ? 'bg-gradient-to-b from-amber-300/80 via-amber-500/30 to-white/5' : 'bg-gradient-to-b from-white/15 to-white/5'}`}
                        >
                            <div className="relative h-full overflow-hidden rounded-[20.5px] bg-gradient-to-b from-[#18181e] to-[#0e0e12]">
                                <div className="relative h-48 overflow-hidden">
                                    <div className="absolute inset-0" style={{ background: `radial-gradient(70% 64% at 50% 62%, ${GLOW[pet.id]}, transparent 74%)` }} />
                                    {!locked && (
                                        <>
                                            <Sparkle className="dshop-anim absolute left-[18%] top-[26%] h-2.5 w-2.5 animate-[dshop-twinkle_2.4s_ease-in-out_infinite]" color="#ffd27a" />
                                            <Sparkle className="dshop-anim absolute right-[17%] top-[20%] h-2 w-2 animate-[dshop-twinkle_2.4s_ease-in-out_0.9s_infinite]" color="#ffffff" />
                                        </>
                                    )}
                                    <div className={`absolute inset-x-[12%] bottom-[2%] top-[6%] ${locked ? 'brightness-[0.45] grayscale-[0.8]' : ''}`}>
                                        <DecorThumb id={pet.id} alt={pet.name} />
                                    </div>
                                    {withYou && (
                                        <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-black">
                                            <Check size={12} strokeWidth={3} /> Te acompaña
                                        </span>
                                    )}
                                    {locked && (
                                        <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white/80 border border-white/10">
                                            <Lock size={11} /> Nivel {pet.requiredLevel}
                                        </span>
                                    )}
                                </div>
                                <div className="p-4 pt-2">
                                    <div className="flex items-baseline justify-between gap-2">
                                        <h3 className="text-lg font-black text-white">{pet.name}</h3>
                                        {!has && (
                                            <span className="flex items-center gap-1 text-base font-black tabular-nums text-amber-300">
                                                <GoldCoin size={16} /> {formatGold(pet.price)}
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-0.5 text-xs font-bold text-amber-200/80">✨ {pet.trait}</p>
                                    <p className="mt-1.5 text-sm leading-snug text-text-secondary">{pet.description}</p>

                                    {!has && !locked && missing > 0 && (
                                        <div className="mt-3">
                                            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                                                <div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300" style={{ width: `${Math.min(100, (gold / pet.price) * 100)}%` }} />
                                            </div>
                                            <p className="mt-1 text-[11px] font-bold text-white/50">Te faltan {formatGold(missing)} de oro</p>
                                        </div>
                                    )}

                                    <div className="mt-3">
                                        {has ? (
                                            <button
                                                type="button"
                                                disabled={withYou || busy}
                                                onClick={() => void onEquip(pet)}
                                                className={`w-full rounded-2xl py-3 text-sm font-black uppercase tracking-wider transition-transform active:scale-95 ${withYou ? 'bg-white/5 text-amber-300 border border-amber-400/30' : 'bg-gradient-to-b from-amber-400 to-orange-600 text-black'}`}
                                            >
                                                {busy ? 'Llamándolo…' : withYou ? 'Ya te acompaña' : 'Llevar conmigo'}
                                            </button>
                                        ) : locked ? (
                                            <button type="button" disabled className="w-full rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-black uppercase tracking-wider text-white/40">
                                                Se desbloquea en nivel {pet.requiredLevel}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={missing > 0 || busy}
                                                onClick={() => void buy()}
                                                onBlur={() => setConfirm(c => (c === pet.id ? null : c))}
                                                className={`w-full rounded-2xl py-3 text-sm font-black uppercase tracking-wider transition-transform active:scale-95 disabled:opacity-40 ${asking ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-black' : 'bg-gradient-to-b from-amber-400 to-orange-600 text-black'}`}
                                            >
                                                {busy ? 'Comprando…' : asking ? `¿Seguro? Comprar por ${formatGold(pet.price)}` : missing > 0 ? 'Oro insuficiente' : 'Adoptar'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
