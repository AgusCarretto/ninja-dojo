'use client'
// Banco de pruebas de la sección "Isla" de la tienda, con datos falsos y sin login.
// /demo/shop            -> 900 de oro, nivel 5, un par de objetos comprados (y un arce de otoño)
// /demo/shop?glcount    -> cuenta los contextos WebGL creados (window.__gl)

import { useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import DecorShop, { type Ally, type DecorBuyResult } from '@/components/shop/DecorShop'
import PetShop from '@/components/shop/PetShop'
import type { PetDef } from '@/lib/constants/pets'
import { GoldCoin, formatGold } from '@/components/shop/decor-ui'
import type { DecorItem } from '@/lib/constants/decor'
import type { UnlockedAchievement } from '@/lib/constants/achievements'
import { saleState } from '@/lib/events/seasons'
import { GIFTS_PER_DAY, giftBlocker } from '@/lib/gifts'

const ALLIES: Ally[] = [
    { id: 'a1', username: 'Kai', level: 6 },
    { id: 'a2', username: 'Hana', level: 3 },
    { id: 'a3', username: 'Ren', level: 9 },
]

// fechas para probar la franja de cada evento (mediodía en Uruguay)
const DATES: [string, Date | undefined][] = [
    ['Hoy', undefined],
    ['Otoño', new Date('2027-04-10T15:00:00Z')],
    ['Invierno', new Date('2027-07-15T15:00:00Z')],
    ['Primavera', new Date('2027-10-10T15:00:00Z')],
]

// Contador de contextos WebGL para verificar que las miniaturas comparten uno solo
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('glcount')) {
    const w = window as unknown as { __gl?: { created: number; lost: number } }
    if (!w.__gl) {
        const stats = { created: 0, lost: 0 }
        w.__gl = stats
        const seen = new WeakSet<HTMLCanvasElement>()
        const original = HTMLCanvasElement.prototype.getContext
        const patched = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
            const ctx = (original as (this: HTMLCanvasElement, t: string, ...r: unknown[]) => RenderingContext | null).call(this, type, ...rest)
            if (ctx && type.startsWith('webgl') && !seen.has(this)) {
                seen.add(this)
                stats.created++
                this.addEventListener('webglcontextlost', () => { stats.lost++ })
            }
            return ctx
        }
        HTMLCanvasElement.prototype.getContext = patched as typeof HTMLCanvasElement.prototype.getContext
    }
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

type Mode = 'ok' | 'fail'

export default function ShopDemoClient() {
    const [gold, setGold] = useState(900)
    const [level, setLevel] = useState(5)
    const [counts, setCounts] = useState<Record<string, number>>({ decor_paper_lantern: 2, decor_maneki: 1, decor_momiji: 1 })
    const [dateIdx, setDateIdx] = useState(0)
    const [today] = useState(() => new Date())
    const at = DATES[dateIdx][1] ?? today
    const [stored, setStored] = useState(1)
    const [mode, setMode] = useState<Mode>('ok')
    const [giftsSent, setGiftsSent] = useState(0)
    const [noAllies, setNoAllies] = useState(false)
    const [tab, setTab] = useState<'isla' | 'mascotas'>('isla')
    const [pets, setPets] = useState<string[]>([])
    const [pet, setPet] = useState<string | undefined>(undefined)
    const [petBusy, setPetBusy] = useState<string | null>(null)

    // Simula buy_item (cosmético) + equip_item('pet')
    const onBuyPet = async (p: PetDef) => {
        setPetBusy(p.id)
        await wait(500)
        setPetBusy(null)
        if (mode === 'fail' || gold < p.price || level < p.requiredLevel) return false
        setGold(g => g - p.price)
        setPets(list => [...list, p.id])
        setPet(p.id)
        return true
    }
    const onEquipPet = async (p: PetDef) => {
        setPetBusy(p.id)
        await wait(300)
        setPetBusy(null)
        setPet(p.id)
        return true
    }

    // Simula buy_item: valida como el servidor y tarda 400 ms
    const onBuy = async (item: DecorItem): Promise<DecorBuyResult> => {
        await wait(400)
        if (mode === 'fail') return { ok: false, error: 'El mercader está ocupado. Probá de nuevo.' }
        if (saleState(item, at) === 'ended') return { ok: false, error: 'Este objeto es de un evento que ya terminó' }
        if (level < item.requiredLevel) return { ok: false, error: 'Nivel insuficiente' }
        if (gold < item.price) return { ok: false, error: 'Oro insuficiente' }
        const total = Object.values(counts).reduce((a, b) => a + b, 0)
        if (total >= 40) return { ok: false, error: 'Tu isla está llena (máximo 40 objetos)' }

        setGold(g => g - item.price)
        setCounts(c => ({ ...c, [item.id]: (c[item.id] ?? 0) + 1 }))
        setStored(s => s + 1)

        const achievements: UnlockedAchievement[] = []
        if (total + 1 === 10) achievements.push({ id: 'collector_10', reward: 200 })
        if (item.id === 'decor_dragon' && !counts.decor_dragon) achievements.push({ id: 'dragon', reward: 300 })
        return { ok: true, achievements }
    }

    // Simula gift_item: mismas reglas que comprar + límite diario
    const onGift = async (item: DecorItem): Promise<DecorBuyResult> => {
        await wait(500)
        if (mode === 'fail') return { ok: false, error: 'El mercader está ocupado. Probá de nuevo.' }
        const blocker = giftBlocker(item, { gold, level, now: at })
        if (blocker) return { ok: false, error: blocker }
        if (giftsSent >= GIFTS_PER_DAY) return { ok: false, error: 'Ya mandaste 5 regalos hoy. Mañana podés mandar más.' }
        setGold(g => g - item.price)
        setGiftsSent(n => n + 1)
        return { ok: true }
    }

    return (
        <main className="min-h-screen bg-background pb-16 text-white">
            <header className="sticky top-0 z-40 border-b border-white/5 bg-background/80 backdrop-blur-md">
                <div className="flex items-center justify-between px-6 py-4">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/35">Demo</p>
                        <h1 className="flex items-center gap-2 text-xl font-black uppercase tracking-tighter text-amber-500">
                            <ShoppingBag size={20} /> Mercado
                        </h1>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-full border border-yellow-500/20 bg-surface px-3 py-1.5">
                        <GoldCoin size={16} />
                        <span className="text-sm font-bold tabular-nums text-yellow-100">{formatGold(gold)}</span>
                    </div>
                </div>
            </header>

            {/* controles de prueba */}
            <div className="flex flex-wrap items-center gap-1.5 px-6 pt-4 text-[11px] font-bold">
                <DemoChip active={tab === 'mascotas'} onClick={() => setTab(t => (t === 'isla' ? 'mascotas' : 'isla'))}>{tab === 'isla' ? 'Pestaña: Isla' : 'Pestaña: Mascotas'}</DemoChip>
                <DemoChip onClick={() => setGold(g => g + 500)}>+500 oro</DemoChip>
                <DemoChip onClick={() => setGold(50)}>Oro 50</DemoChip>
                <DemoChip onClick={() => setLevel(l => (l >= 10 ? 1 : l + 1))}>Nivel {level}</DemoChip>
                <DemoChip active={mode === 'fail'} onClick={() => setMode(m => (m === 'ok' ? 'fail' : 'ok'))}>
                    {mode === 'ok' ? 'Compra: éxito' : 'Compra: error'}
                </DemoChip>
                <DemoChip onClick={() => { setCounts({}); setStored(0) }}>Vaciar</DemoChip>
                <DemoChip onClick={() => setDateIdx(i => (i + 1) % DATES.length)}>Fecha: {DATES[dateIdx][0]}</DemoChip>
                <DemoChip active={noAllies} onClick={() => setNoAllies(v => !v)}>{noAllies ? 'Sin aliados' : `Aliados: ${ALLIES.length}`}</DemoChip>
            </div>

            <div className="p-6 pt-4">
                {tab === 'mascotas' ? (
                    <PetShop gold={gold} level={level} owned={pets} equipped={pet} busyId={petBusy} onBuy={onBuyPet} onEquip={onEquipPet} />
                ) : (
                <DecorShop gold={gold} level={level} ownedCounts={counts} storedCount={stored} onBuy={onBuy} now={DATES[dateIdx][1]} allies={noAllies ? [] : ALLIES} onGift={onGift} />
                )}
            </div>
        </main>
    )
}

function DemoChip({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`rounded-lg border px-2.5 py-1.5 transition-colors active:scale-95 ${active ? 'border-rose-400/40 bg-rose-500/15 text-rose-200' : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'}`}
        >
            {children}
        </button>
    )
}
