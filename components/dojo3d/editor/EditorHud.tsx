'use client'
// HUD del modo decorar (DOM, encima del canvas): inventario de objetos guardados,
// acciones sobre el objeto en la mano y salida.

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { Archive, Check, Flame, RotateCcw, RotateCw, RefreshCw, Store, Move } from 'lucide-react'
import { DECOR_BY_ID, RARITY_STYLE, type IslandItem } from '@/lib/constants/decor'
import { sfx } from '@/lib/sfx'
import { editorStore } from './store'
import { cameraStore } from '../camera-store'
import { radiusOf } from './placement-lite'
import DecorIcon from './DecorIcon'

export interface IslandEditorCallbacks {
    onPlace: (id: string, x: number, z: number, rot: number) => void
    onStore: (id: string) => void
}

interface Props {
    items: IslandItem[]
    editor: IslandEditorCallbacks
    onExit: () => void
}

function vibrate(ms: number) {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(ms)
}

export default function EditorHud({ items, editor, onExit }: Props) {
    const snap = useSyncExternalStore(editorStore.subscribe, editorStore.getSnapshot, editorStore.getServerSnapshot)
    const lastHeld = useRef<string | null>(null)

    // sonido + vibración al levantar algo (desde la isla o el inventario)
    useEffect(() => {
        if (snap.heldId && snap.heldId !== lastHeld.current) {
            sfx.pop()
            vibrate(10)
        }
        lastHeld.current = snap.heldId
    }, [snap.heldId])

    // objetos guardados agrupados por tipo
    const stored = useMemo(() => {
        const groups = new Map<string, IslandItem[]>()
        for (const it of items) {
            if (it.placed || it.id === snap.heldId || !DECOR_BY_ID[it.item_id]) continue
            const list = groups.get(it.item_id) ?? []
            list.push(it)
            groups.set(it.item_id, list)
        }
        return [...groups.entries()]
            .map(([itemId, list]) => ({ itemId, list, item: DECOR_BY_ID[itemId] }))
            .sort((a, b) => a.item.price - b.item.price)
    }, [items, snap.heldId])

    const placedCount = items.filter(i => i.placed).length
    const held = snap.heldItemId ? DECOR_BY_ID[snap.heldItemId] : null

    const place = () => {
        const h = editorStore.held
        if (!h) return
        if (!editorStore.valid) {
            sfx.deny()
            vibrate(30)
            return
        }
        editorStore.markDrop(h.id, h.x, h.z, radiusOf(h.itemId))
        editor.onPlace(h.id, h.x, h.z, h.rot)
        editorStore.clear()
        // el golpe suena cuando toca el piso
        setTimeout(() => { sfx.place(); vibrate(25) }, 190)
    }

    const store = () => {
        const h = editorStore.held
        if (!h) return
        if (h.from === 'island') editor.onStore(h.id)
        editorStore.clear()
        sfx.whoosh()
    }

    const rotate = () => {
        editorStore.rotate()
        sfx.tick()
        vibrate(5)
    }

    const exit = () => {
        const h = editorStore.held
        if (h) {
            // si entra, se queda donde está; si no, vuelve a donde estaba
            if (editorStore.valid) place()
            else editorStore.clear()
        }
        editorStore.camAz = 0
        onExit()
    }

    return (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between">
            {/* barra superior: solo el título y una salida grande, siempre a la vista */}
            <div className="pointer-events-auto bg-gradient-to-b from-black/75 via-black/40 to-transparent px-4 pt-[max(env(safe-area-inset-top),12px)] pb-5">
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-400/90">Modo decorar</p>
                        <h2 className="text-lg font-black text-white leading-tight flex items-center gap-2 whitespace-nowrap">Tu isla <span className="text-[10px] font-black text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-full px-2 py-0.5">{placedCount}</span></h2>
                    </div>
                    <button
                        onClick={exit}
                        aria-label="Terminar de decorar"
                        className="shrink-0 h-12 pl-4 pr-5 rounded-full bg-gradient-to-b from-amber-300 to-orange-500 text-black font-black text-base uppercase tracking-wider ring-2 ring-white/70 shadow-[0_0_24px_rgba(245,158,11,0.6)] active:scale-95 transition-transform flex items-center gap-2"
                    >
                        <Check size={20} strokeWidth={3.5} /> Listo
                    </button>
                </div>
            </div>

            {/* cámara: columna a la derecha, debajo de Listo */}
            <div className="pointer-events-auto absolute right-3 top-[calc(max(env(safe-area-inset-top),12px)+64px)] flex flex-col gap-2.5">
                <button
                    onClick={() => { cameraStore.focusHome(); sfx.tick() }}
                    aria-label="Volver al fogón"
                    className="h-11 w-11 rounded-full bg-black/45 border backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform shadow-lg border-amber-300/50 text-amber-300"
                >
                    <Flame size={19} />
                </button>
                <button
                    onClick={() => { editorStore.nudgeCamera(-0.6); sfx.tick() }}
                    aria-label="Girar cámara a la izquierda"
                    className="h-11 w-11 rounded-full bg-black/45 border backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform shadow-lg border-white/20 text-white"
                >
                    <RotateCcw size={19} />
                </button>
                <button
                    onClick={() => { editorStore.nudgeCamera(0.6); sfx.tick() }}
                    aria-label="Girar cámara a la derecha"
                    className="h-11 w-11 rounded-full bg-black/45 border backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform shadow-lg border-white/20 text-white"
                >
                    <RotateCw size={19} />
                </button>
            </div>

            {/* panel inferior */}
            <div className="pointer-events-auto">
                <AnimatePresence mode="wait" initial={false}>
                    {held ? (
                        <motion.div
                            key="held"
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            transition={{ type: 'spring', damping: 24, stiffness: 340 }}
                            className="mx-3 mb-[max(env(safe-area-inset-bottom),12px)] rounded-3xl border border-white/10 bg-zinc-950/85 backdrop-blur-xl p-4 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]"
                        >
                            <div className="flex items-center gap-3 mb-3">
                                <DecorIcon itemId={held.id} size={44} />
                                <div className="min-w-0 flex-1">
                                    <p className="font-black text-white truncate">{held.name}</p>
                                    <p className={`text-xs font-bold flex items-center gap-1 ${snap.valid ? 'text-emerald-400' : 'text-red-400'}`}>
                                        {snap.valid
                                            ? <><Move size={12} /> Arrastrá en cualquier parte para moverlo</>
                                            : 'No entra acá: buscá pasto libre'}
                                    </p>
                                </div>
                                <span
                                    className="text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-full border"
                                    style={{ color: RARITY_STYLE[held.rarity].color, borderColor: `${RARITY_STYLE[held.rarity].color}55` }}
                                >
                                    {RARITY_STYLE[held.rarity].label}
                                </span>
                            </div>
                            <div className="grid grid-cols-[1fr_1fr_1.6fr] gap-2">
                                <button
                                    onClick={rotate}
                                    className="h-12 rounded-2xl bg-white/8 border border-white/10 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                                >
                                    <RefreshCw size={16} /> Girar
                                </button>
                                <button
                                    onClick={store}
                                    className="h-12 rounded-2xl bg-white/8 border border-white/10 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                                >
                                    <Archive size={16} /> Guardar
                                </button>
                                <button
                                    onClick={place}
                                    className={`h-12 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 ${snap.valid
                                        ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-black shadow-[0_0_22px_rgba(52,211,153,0.45)]'
                                        : 'bg-red-500/15 text-red-300 border border-red-500/30'}`}
                                >
                                    <Check size={18} strokeWidth={3} /> Colocar
                                </button>
                            </div>
                        </motion.div>
                    ) : (
                        <motion.div
                            key="inventory"
                            initial={{ y: 40, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 40, opacity: 0 }}
                            transition={{ type: 'spring', damping: 24, stiffness: 340 }}
                            className="rounded-t-3xl border-t border-white/10 bg-zinc-950/85 backdrop-blur-xl pt-4 pb-[max(env(safe-area-inset-bottom),14px)] shadow-[0_-10px_40px_rgba(0,0,0,0.5)]"
                        >
                            <div className="px-5 flex items-baseline justify-between mb-3">
                                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white/80">Guardados</h3>
                                <p className="text-[11px] text-white/45">Tocá un objeto de la isla para moverlo</p>
                            </div>
                            {stored.length === 0 ? (
                                <div className="px-5 flex items-center gap-3">
                                    <p className="text-sm text-white/60 flex-1">No tenés objetos guardados. Conseguí más en el mercado.</p>
                                    <Link
                                        href="/shop"
                                        className="shrink-0 h-11 px-4 rounded-2xl bg-amber-500 text-black font-black text-sm flex items-center gap-1.5 active:scale-95 transition-transform"
                                    >
                                        <Store size={16} /> Mercado
                                    </Link>
                                </div>
                            ) : (
                                <div className="flex gap-3 overflow-x-auto no-scrollbar px-5 pb-1">
                                    {stored.map(({ itemId, list, item }) => (
                                        <button
                                            key={itemId}
                                            onClick={() => editorStore.pickFromInventory(list[0].id, itemId)}
                                            className="relative shrink-0 w-[92px] rounded-2xl border bg-white/[0.04] p-2 pt-2.5 flex flex-col items-center active:scale-95 transition-transform"
                                            style={{ borderColor: `${RARITY_STYLE[item.rarity].color}40`, boxShadow: `inset 0 -18px 30px -18px ${RARITY_STYLE[item.rarity].glow}` }}
                                        >
                                            <DecorIcon itemId={itemId} size={58} />
                                            <span className="mt-1.5 text-[10px] font-bold text-white/85 leading-tight text-center line-clamp-2">{item.name}</span>
                                            {list.length > 1 && (
                                                <span className="absolute top-1.5 right-1.5 min-w-5 h-5 px-1 rounded-full bg-amber-500 text-black text-[10px] font-black flex items-center justify-center">
                                                    ×{list.length}
                                                </span>
                                            )}
                                        </button>
                                    ))}
                                    <Link
                                        href="/shop"
                                        className="shrink-0 w-[92px] rounded-2xl border border-dashed border-white/15 flex flex-col items-center justify-center gap-1 text-white/50 text-[10px] font-bold"
                                    >
                                        <Store size={22} /> Más objetos
                                    </Link>
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    )
}
