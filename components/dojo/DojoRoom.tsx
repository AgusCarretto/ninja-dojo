'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import ScrollWall from '@/components/dojo/ScrollWall'
import NeighborsStrip, { type Neighbor } from '@/components/dojo/NeighborsStrip'
import Dojo3D, { type IslandEditorCallbacks } from '@/components/dojo3d/Dojo3D'
import { createClient } from '@/lib/supabase'
import { tutorial } from '@/lib/tutorial'
import { celebrate } from '@/lib/celebrate'
import { levelUpDue } from '@/lib/levels'
import { seenMemory } from '@/lib/seen-memory'
import LevelUpModal from '@/components/dojo/LevelUpModal'
import type { IslandItem } from '@/lib/constants/decor'
import type { IslandProgress } from '@/lib/island/progress'
import { openedItems, pendingGifts } from '@/lib/gifts'
import type { UnlockedAchievement } from '@/lib/constants/achievements'

interface DojoRoomProps {
    equipped: {
        background?: string
        flame?: string
        pet?: string
    }
    streak: number
    dojoOwnerId: string;
    currentUserId: string;
    isSelf: boolean;
    initialDecor?: IslandItem[]
    startEditing?: boolean
    neighbors?: Neighbor[]
    progress: IslandProgress
    progressKnown?: boolean
    /** último nivel festejado (profiles.level_seen); null = no se pudo leer → no se festeja */
    levelSeen?: number | null
    /** nivel de la última zona del archipiélago festejada (profiles.zones_seen); null = no festejar */
    zonesSeen?: number | null
    /** dueño del dojo propio: para la postal y su link */
    username?: string
}

export default function DojoRoom({ equipped, streak, dojoOwnerId, currentUserId, isSelf, initialDecor = [], startEditing = false, neighbors = [], progress, progressKnown = true, levelSeen = null, zonesSeen = null, username }: DojoRoomProps) {
    const [decor, setDecor] = useState<IslandItem[]>(initialDecor)
    const supabase = useMemo(() => createClient(), [])
    // Festejo de nivel al llegar al dojo propio (no en Misiones)
    // (con piso en memoria: volver con Atrás trae level_seen viejo y no debe repetir el festejo)
    const [levelUpOpen, setLevelUpOpen] = useState(() => isSelf && levelUpDue(progress.level, seenMemory.floor(`level:${dojoOwnerId}`, levelSeen)))
    const closeLevelUp = () => {
        setLevelUpOpen(false)
        seenMemory.remember(`level:${dojoOwnerId}`, progress.level)
        void (async () => {
            const { error } = await supabase.from('profiles').update({ level_seen: progress.level }).eq('id', dojoOwnerId)
            if (error) console.error('level_seen', error.message)
        })()
    }
    // Zonas nuevas: la escena se ve una vez; se recuerda en el servidor (best effort) y acá
    const [zonesSeenLocal, setZonesSeenLocal] = useState(() => seenMemory.floor(`zones:${dojoOwnerId}`, zonesSeen))
    const onZoneSeen = (lvl: number) => {
        seenMemory.remember(`zones:${dojoOwnerId}`, lvl)
        setZonesSeenLocal(prev => (prev === null ? prev : Math.max(prev, lvl)))
        void (async () => {
            const { error } = await supabase.from('profiles').update({ zones_seen: lvl }).eq('id', dojoOwnerId).lt('zones_seen', lvl)
            if (error) console.error('zones_seen', error.message)
        })()
    }
    // Regalos de aliados sin abrir: cae una caja por vez; hasta abrirla el objeto no aparece
    const [gifts, setGifts] = useState(() => (isSelf ? pendingGifts(initialDecor) : []))
    const shownDecor = useMemo(() => openedItems(decor), [decor])
    const onGiftOpened = (id: string) => {
        setDecor(list => list.map(i => (i.id === id ? { ...i, gift_opened: true } : i)))
        setGifts(list => list.filter(g => g.id !== id))
        void (async () => {
            const { error } = await supabase.from('island_items').update({ gift_opened: true }).eq('id', id)
            if (error) console.error('gift_opened', error.message)
        })()
    }
    const decorRef = useRef(decor)
    useEffect(() => { decorRef.current = decor }, [decor])

    // Guardado optimista: la isla cambia al instante y si el servidor falla se vuelve atrás
    const editor: IslandEditorCallbacks | undefined = useMemo(() => {
        if (!isSelf) return undefined

        const save = async (id: string, patch: Partial<IslandItem>, prev: IslandItem | undefined) => {
            setDecor(list => list.map(i => (i.id === id ? { ...i, ...patch } : i)))
            const { error } = await supabase.from('island_items').update(patch).eq('id', id)
            if (error) {
                if (prev) setDecor(list => list.map(i => (i.id === id ? prev : i)))
                toast.error('No se pudo guardar tu isla. Probá de nuevo.')
                return
            }
            const { data } = await supabase.rpc('check_achievements')
            celebrate.achievements(data as UnlockedAchievement[] | null)
        }

        return {
            onPlace: (id, x, z, rot) => {
                const r = (n: number) => Math.round(n * 1000) / 1000
                const prev = decorRef.current.find(i => i.id === id)
                void save(id, { x: r(x), z: r(z), rot: r(rot % (Math.PI * 2)), placed: true }, prev)
                tutorial.complete(6)
            },
            onStore: (id) => {
                const prev = decorRef.current.find(i => i.id === id)
                void save(id, { placed: false }, prev)
            },
        }
    }, [isSelf, supabase])

    return (
        <div className="flex flex-col w-full">

            {/* DOJO 3D: isla, fuego de racha, ninja y los objetos comprados */}
            <div className="relative w-full h-[70vh] min-h-[420px]" data-tutorial="island">
                <Dojo3D
                    streak={streak}
                    backgroundId={equipped?.background}
                    fireColorId={equipped?.flame}
                    pet={equipped?.pet}
                    decor={shownDecor}
                    editor={editor}
                    startEditing={startEditing}
                    progress={progress}
                    ownerId={dojoOwnerId}
                    celebrate={isSelf}
                    progressKnown={progressKnown}
                    zonesSeen={isSelf ? zonesSeenLocal : null}
                    onZoneSeen={isSelf ? onZoneSeen : undefined}
                    holdCelebrations={levelUpOpen}
                    postcard={isSelf && username ? { username, level: progress.level } : undefined}
                    gift={gifts[0] ?? null}
                    onGiftOpened={onGiftOpened}
                />
            </div>

            {/* MURO */}
            <div className="w-full bg-background min-h-[50vh] relative z-50 shadow-[0_-20px_40px_rgba(0,0,0,0.9)] border-t border-white/5">
                <NeighborsStrip neighbors={neighbors} />
                <ScrollWall dojoOwnerId={dojoOwnerId} currentUserId={currentUserId} isSelf={isSelf} />
            </div>

            {isSelf && <LevelUpModal level={progress.level} open={levelUpOpen} onClose={closeLevelUp} />}
        </div>
    )
}
