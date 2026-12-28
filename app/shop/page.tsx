'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase'
import { tutorial } from '@/lib/tutorial'
import { getSessionUser } from '@/lib/session-user'
import { SHOP_ITEMS, ShopItem } from '@/lib/constants/items'
import type { DecorItem } from '@/lib/constants/decor'
import type { UnlockedAchievement } from '@/lib/constants/achievements'
import { Coins, Lock, CheckCircle2, ShoppingBag, Image as ImageIcon, Sparkles, Flame } from 'lucide-react'
import TopUserBar from '@/components/ui/TopUserBar'
import DojoLoader from '@/components/ui/DojoLoader'
import Image from 'next/image'
import { toast } from 'sonner'
import type { EquippedItems, Profile } from '@/lib/types'
import SpriteItem from '@/components/ui/SpriteItem'
import DojoBackground from '@/components/dojo/DojoBackground'
import DecorShop, { type Ally, type DecorBuyResult } from '@/components/shop/DecorShop'
import { IslandIcon } from '@/components/shop/decor-ui'
import { openedItems } from '@/lib/gifts'
import PetShop from '@/components/shop/PetShop'
import type { PetDef } from '@/lib/constants/pets'
import { celebrate } from '@/lib/celebrate'
import { sfx } from '@/lib/sfx'
import { PawPrint } from 'lucide-react'
import { adoptPet } from '@/lib/pet-adopt'

type Category = 'isla' | 'mascotas' | 'background' | 'mat' | 'relic' | 'artifact' | 'flame' | 'consumable'

interface IslandInventory {
    counts: Record<string, number>   // item_id -> cuántos tiene
    stored: number                   // comprados sin colocar
}

interface BuyItemResponse {
    success?: boolean
    message?: string
    island_item_id?: string
    gold?: number
    achievements?: UnlockedAchievement[] | null
}

function errorMessage(error: unknown, fallback: string): string {
    if (error && typeof error === 'object' && 'message' in error) {
        const message = (error as { message: unknown }).message
        if (typeof message === 'string' && message) return message
    }
    return fallback
}

const fitScale = (w: number, h: number, target = 104) => Math.max(1, Math.floor(target / Math.max(w, h)))

export default function ShopPage() {
    const [profile, setProfile] = useState<Profile | null>(null)
    const [loading, setLoading] = useState(true)
    const [actionLoading, setActionLoading] = useState<string | null>(null)
    const [activeCategory, setActiveCategory] = useState<Category>('isla')
    const [island, setIsland] = useState<IslandInventory>({ counts: {}, stored: 0 })
    const [decorBusy, setDecorBusy] = useState<string | null>(null)
    const [allies, setAllies] = useState<Ally[]>([])

    const [supabase] = useState(() => createClient())

    // Perfil + objetos de la isla (para "Tenés ×2" y los guardados)
    const fetchProfile = useCallback(async () => {
        const user = await getSessionUser(supabase)
        if (!user) { setLoading(false); return }

        const [{ data }, { data: islandRows }, { data: sent }, { data: received }] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', user.id).single(),
            supabase.from('island_items').select('id, item_id, placed, gift_opened').eq('user_id', user.id),
            // aliados (para regalar): puedo ser el que mandó la solicitud o el que la aceptó
            supabase.from('friendships').select('other:profiles!receiver_id (id, username, level, avatar_url)').eq('sender_id', user.id).eq('status', 'accepted'),
            supabase.from('friendships').select('other:profiles!sender_id (id, username, level, avatar_url)').eq('receiver_id', user.id).eq('status', 'accepted'),
        ])
        // el join se infiere como array aunque en runtime es un solo objeto (FK 1:1)
        type AllyRow = { other: { id: string; username: string | null; level: number | null; avatar_url: string | null } | null }
        const allyRows = [...((sent ?? []) as unknown as AllyRow[]), ...((received ?? []) as unknown as AllyRow[])]
        setAllies(allyRows
            .flatMap(r => (r.other ? [{ id: r.other.id, username: r.other.username ?? 'Ninja', level: r.other.level ?? undefined, avatarUrl: r.other.avatar_url }] : []))
            .sort((a, b) => a.username.localeCompare(b.username)))
        if (data) {
            if (!data.purchased_items) data.purchased_items = []
            if (!data.equipped) data.equipped = {}
        }
        if (islandRows) {
            const counts: Record<string, number> = {}
            let stored = 0
            // un regalo sin abrir no se cuenta: que la caja sea sorpresa
            for (const row of openedItems(islandRows as { item_id: string; placed: boolean; gift_opened: boolean }[])) {
                counts[row.item_id] = (counts[row.item_id] ?? 0) + 1
                if (!row.placed) stored++
            }
            setIsland({ counts, stored })
        }
        // si se cortó la red al recargar, se queda lo que ya se veía (no la tienda entera en error)
        setProfile(p => data ?? p)
        setLoading(false)
    }, [supabase])

    useEffect(() => {
        void fetchProfile()
    }, [fetchProfile])

    const defaultItems = ['bg_mountain', 'mat_default']

    const isOwned = (itemId: string) => {
        return defaultItems.includes(itemId) || profile?.purchased_items?.includes(itemId)
    }

    const isEquipped = (item: ShopItem) => {
        if (item.category === 'consumable') return false
        return profile?.equipped?.[item.type as keyof EquippedItems] === item.id
    }

    const handleBuy = async (item: ShopItem) => {
        if (!profile) return

        setActionLoading(item.id)
        try {
            const { error } = await supabase.rpc('buy_item', { item_id: item.id })
            if (error) throw error

            await fetchProfile()
            toast.success(`¡Has adquirido: ${item.name}!`, { icon: '🛍️' })
        } catch (error) {
            const message = error instanceof Error ? error.message : 'El mercader rechazó la transacción.'
            toast.error(message)
        } finally {
            setActionLoading(null)
        }
    }

    // Objetos 3D de la isla: se pueden comprar varias veces
    const handleBuyDecor = async (item: DecorItem): Promise<DecorBuyResult> => {
        if (!profile) return { ok: false, error: 'No se pudo cargar tu perfil.' }
        setDecorBusy(item.id)
        try {
            const { data, error } = await supabase.rpc('buy_item', { item_id: item.id })
            if (error) throw error
            const result = (data ?? {}) as BuyItemResponse
            if (result.success === false) throw new Error(result.message || 'El mercader rechazó la transacción.')

            // al instante en pantalla; después se confirma con el servidor
            setProfile(p => p ? { ...p, gold: typeof result.gold === 'number' ? result.gold : p.gold - item.price } : p)
            setIsland(s => ({ counts: { ...s.counts, [item.id]: (s.counts[item.id] ?? 0) + 1 }, stored: s.stored + 1 }))
            void fetchProfile()
            tutorial.complete(5)
            return { ok: true, achievements: result.achievements ?? null }
        } catch (error) {
            return { ok: false, error: errorMessage(error, 'El mercader rechazó la transacción.') }
        } finally {
            setDecorBusy(null)
        }
    }

    // Regalo: lo paga el que regala; al aliado le cae la caja en su isla
    const handleGiftDecor = async (item: DecorItem, ally: Ally): Promise<DecorBuyResult> => {
        if (!profile) return { ok: false, error: 'No se pudo cargar tu perfil.' }
        setDecorBusy(item.id)
        try {
            const { data, error } = await supabase.rpc('gift_item', { p_item_id: item.id, p_to: ally.id })
            if (error) throw error
            const result = (data ?? {}) as BuyItemResponse
            setProfile(p => p ? { ...p, gold: typeof result.gold === 'number' ? result.gold : p.gold - item.price } : p)
            void fetchProfile()
            return { ok: true }
        } catch (error) {
            return { ok: false, error: errorMessage(error, 'No se pudo mandar el regalo.') }
        } finally {
            setDecorBusy(null)
        }
    }

    // Mascotas: se compran una vez y quedan acompañando (buy_item + equip_item('pet'))
    const [petBusy, setPetBusy] = useState<string | null>(null)
    const equipPet = async (pet: PetDef) => {
        const { error } = await supabase.rpc('equip_item', { slot: 'pet', item_id: pet.id })
        if (error) throw error
        setProfile(p => p ? { ...p, equipped: { ...p.equipped, pet: pet.id } } : p)
    }
    const handleBuyPet = async (pet: PetDef): Promise<boolean> => {
        if (!profile) return false
        setPetBusy(pet.id)
        try {
            const r = await adoptPet(async () => {
                const { data, error } = await supabase.rpc('buy_item', { item_id: pet.id })
                if (error) throw error
                const result = (data ?? {}) as BuyItemResponse
                setProfile(p => p ? { ...p, gold: typeof result.gold === 'number' ? result.gold : p.gold - pet.price, purchased_items: [...(p.purchased_items ?? []), pet.id] } : p)
                return result
            }, () => equipPet(pet))
            if (r.status === 'failed') {
                sfx.deny()
                toast.error(errorMessage(r.error, 'El mercader rechazó la transacción.'))
                void fetchProfile()
                return false
            }
            sfx.coin()
            sfx.chime()
            if (r.status === 'equipped') {
                toast.success(`¡${pet.name} ya te acompaña!`, { description: 'Lo vas a ver siguiendo a tu ninja por la isla.', icon: pet.icon })
            } else {
                // la compra salió; lo que no salió fue llevarla: ya es tuya
                toast.success(`¡Adoptaste a ${pet.name}!`, { description: 'Tocá «Llevar conmigo» para que te acompañe en la isla.', icon: pet.icon })
            }
            const unlocked = r.bought.achievements
            if (unlocked?.length) setTimeout(() => celebrate.achievements(unlocked), 900)
            void fetchProfile()
            return true
        } finally {
            setPetBusy(null)
        }
    }
    const handleEquipPet = async (pet: PetDef): Promise<boolean> => {
        setPetBusy(pet.id)
        try {
            await equipPet(pet)
            sfx.chime()
            toast.success(`${pet.name} te acompaña`, { icon: pet.icon })
            return true
        } catch (error) {
            toast.error(errorMessage(error, 'No se pudo llamar a tu mascota.'))
            return false
        } finally {
            setPetBusy(null)
        }
    }

    const handleEquip = async (item: ShopItem) => {
        if (!profile) return
        setActionLoading(item.id)
        try {
            const { error } = await supabase.rpc('equip_item', { slot: item.type, item_id: item.id })
            if (error) throw error

            await fetchProfile()
            toast.success(`${item.name} equipado en tu Dojo.`, { icon: '⛩️' })
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Error al intentar equipar el objeto.'
            toast.error(message)
        } finally {
            setActionLoading(null)
        }
    }

    if (loading) return <DojoLoader text="Abriendo las puertas del mercado..." />
    if (!profile) return <DojoLoader text="No se pudo cargar tu perfil. Reintentá en unos segundos." />

    const filteredItems = SHOP_ITEMS.filter(item => item.type === activeCategory)

    const categories: { id: Category, label: string, icon: React.ReactNode }[] = [
        { id: 'isla', label: 'Isla', icon: <IslandIcon size={16} /> },
        { id: 'mascotas', label: 'Mascotas', icon: <PawPrint size={16} /> },
        { id: 'background', label: 'Fondos', icon: <ImageIcon size={16} /> },
        { id: 'flame', label: 'Colores', icon: <Flame size={16} /> },
        { id: 'consumable', label: 'Amuletos', icon: <Sparkles size={16} /> },
    ]

    const activeShields = profile.streak_shields || 0

    return (
        <main className="min-h-screen bg-background text-white pb-24">
            <TopUserBar profile={profile} />

            <div className="p-6">
                <header className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-black uppercase tracking-tighter text-amber-500 flex items-center gap-2">
                            <ShoppingBag className="text-amber-500" /> Mercado
                        </h1>
                        <p className="text-sm text-text-secondary">Invertí tu oro en la gloria de tu dojo.</p>
                    </div>
                </header>

                <div className="flex overflow-x-auto pb-4 mb-4 gap-2 no-scrollbar">
                    {categories.map((cat) => (
                        <button
                            key={cat.id}
                            onClick={() => setActiveCategory(cat.id)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl whitespace-nowrap transition-all text-sm font-bold uppercase tracking-wider
                ${activeCategory === cat.id
                                    ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                                    : 'bg-surface text-text-secondary border border-white/5 hover:bg-white/5'}`}
                        >
                            {cat.icon}
                            {cat.label}
                        </button>
                    ))}
                </div>

                {activeCategory === 'mascotas' ? (
                    <PetShop
                        gold={profile.gold}
                        level={profile.level}
                        owned={profile.purchased_items ?? []}
                        equipped={profile.equipped?.pet}
                        busyId={petBusy}
                        onBuy={handleBuyPet}
                        onEquip={handleEquipPet}
                    />
                ) : activeCategory === 'isla' ? (
                    <DecorShop
                        gold={profile.gold}
                        level={profile.level}
                        ownedCounts={island.counts}
                        storedCount={island.stored}
                        onBuy={handleBuyDecor}
                        busyId={decorBusy}
                        allies={allies}
                        onGift={handleGiftDecor}
                    />
                ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredItems.map((item) => {
                        const owned = isOwned(item.id)
                        const equipped = isEquipped(item)
                        const canAfford = profile.gold >= item.price
                        const isProcessing = actionLoading === item.id

                        // 🔥 NUEVA LÓGICA: ¿Tiene nivel suficiente?
                        const levelLocked = item.requiredLevel ? profile.level < item.requiredLevel : false

                        return (
                            <div key={item.id} className={`relative bg-surface border rounded-2xl p-4 overflow-hidden group transition-all duration-300
                ${equipped ? 'border-primary/50 shadow-[0_0_15px_rgba(245,158,11,0.1)]' : 'border-white/5 hover:border-white/10'}
              `}>

                                {equipped && (
                                    <div className="absolute top-0 right-0 bg-primary text-black text-[10px] font-black uppercase px-3 py-1 rounded-bl-lg z-10">
                                        Equipado
                                    </div>
                                )}

                                {/* 🔥 ETIQUETA ROJA DE NIVEL REQUERIDO */}
                                {!owned && levelLocked && (
                                    <div className="absolute top-0 left-0 bg-red-900/80 text-red-200 border-b border-r border-red-500/30 text-[10px] font-black uppercase px-3 py-1 rounded-br-lg z-10 flex items-center gap-1 backdrop-blur-md">
                                        <Lock size={10} /> Req. Nivel {item.requiredLevel}
                                    </div>
                                )}

                                <div className="w-full h-32 bg-black/40 rounded-xl mb-4 relative flex items-center justify-center overflow-hidden border border-white/5 group-hover:bg-black/60 transition-colors">
                                    {item.bgVariant ? (
                                        <div className={`absolute inset-0 ${(!owned || levelLocked) && 'opacity-50 grayscale'}`}>
                                            <DojoBackground variant={item.bgVariant} />
                                        </div>
                                    ) : item.sprite ? (
                                        <SpriteItem
                                            sheet={item.sprite.sheet}
                                            x={item.sprite.x}
                                            y={item.sprite.y}
                                            w={item.sprite.w}
                                            h={item.sprite.h}
                                            scale={fitScale(item.sprite.w, item.sprite.h)}
                                            alt={item.name}
                                            className={`drop-shadow-2xl transition-transform duration-500 group-hover:scale-110 ${item.cssClass || ''}
                        ${(!owned || levelLocked) && 'opacity-50 grayscale'}`}
                                        />
                                    ) : item.imageUrl ? (
                                        <Image
                                            src={item.imageUrl}
                                            alt={item.name}
                                            fill
                                            className={`object-contain p-2 drop-shadow-2xl transition-transform duration-500 group-hover:scale-110
                        ${(!owned || levelLocked) && 'opacity-50 grayscale'}`}
                                        />
                                    ) : (
                                        <span className="text-5xl opacity-50">{item.image}</span>
                                    )}

                                    {(!owned || levelLocked) && (
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                                            <Lock className="text-white/30" size={32} />
                                        </div>
                                    )}
                                </div>

                                <div className="mb-4">
                                    <h3 className="font-bold text-lg text-white group-hover:text-primary transition-colors">{item.name}</h3>
                                    <p className="text-xs text-text-secondary line-clamp-2 mt-1">{item.description}</p>
                                </div>

                                <div className="mt-auto">
                                    {item.category === 'consumable' ? (
                                        activeShields >= 1 ? (
                                            <div className="w-full py-3 rounded-xl flex items-center justify-center gap-2 font-bold text-sm uppercase bg-white/5 text-text-secondary">
                                                <CheckCircle2 size={18} /> Amuleto Activo
                                            </div>
                                        ) : (
                                            <button
                                                onClick={() => handleBuy(item)}
                                                disabled={!canAfford || isProcessing}
                                                className={`w-full py-3 rounded-xl flex items-center justify-center gap-2 font-bold text-sm transition-all
                        ${canAfford
                                                        ? 'bg-amber-500 text-black hover:bg-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]'
                                                        : 'bg-red-500/10 text-red-500 border border-red-500/20 cursor-not-allowed'}`}
                                            >
                                                <Coins size={18} className={canAfford ? "text-black" : "text-red-500"} />
                                                {isProcessing ? 'Comprando...' : canAfford ? `Comprar por ${item.price}` : `Faltan ${item.price - profile.gold} de Oro`}
                                            </button>
                                        )
                                    ) : owned ? (
                                        <button
                                            onClick={() => handleEquip(item)}
                                            disabled={equipped || isProcessing}
                                            className={`w-full py-3 rounded-xl flex items-center justify-center gap-2 font-bold text-sm uppercase transition-all
                        ${equipped
                                                    ? 'bg-white/5 text-text-secondary cursor-not-allowed'
                                                    : 'bg-primary/20 text-primary hover:bg-primary hover:text-black border border-primary/30'}`}
                                        >
                                            {isProcessing ? 'Procesando...' : equipped ? <><CheckCircle2 size={18} /> En Uso</> : 'Equipar'}
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => handleBuy(item)}
                                            // 🔥 BLOQUEAMOS EL BOTÓN SI NO TIENE NIVEL
                                            disabled={!canAfford || isProcessing || levelLocked}
                                            className={`w-full py-3 rounded-xl flex items-center justify-center gap-2 font-bold text-sm transition-all
                        ${levelLocked
                                                    ? 'bg-red-950/50 text-red-500 border border-red-900/50 cursor-not-allowed'
                                                    : canAfford
                                                        ? 'bg-amber-500 text-black hover:bg-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]'
                                                        : 'bg-red-500/10 text-red-500 border border-red-500/20 cursor-not-allowed'}`}
                                        >
                                            {levelLocked ? (
                                                <>
                                                    <Lock size={18} /> Nivel {item.requiredLevel} Requerido
                                                </>
                                            ) : (
                                                <>
                                                    <Coins size={18} className={canAfford ? "text-black" : "text-red-500"} />
                                                    {isProcessing ? 'Comprando...' : canAfford ? `Comprar por ${item.price}` : `Faltan ${item.price - profile.gold} de Oro`}
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
                )}
            </div>
        </main>
    )
}