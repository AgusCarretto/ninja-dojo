'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { ArrowLeft, Shield, Loader2 } from 'lucide-react'
import DojoLoader from '@/components/ui/DojoLoader'
import Dojo3D from '@/components/dojo3d/Dojo3D'
import { toast } from 'sonner'
import ScrollWall from '@/components/dojo/ScrollWall'
import AchievementBadges from '@/components/dojo/AchievementBadges'
import { getSessionUser, type SessionUser } from '@/lib/session-user'
import type { Profile } from '@/lib/types'
import type { IslandItem } from '@/lib/constants/decor'
import { tutorial } from '@/lib/tutorial'
import { progressFromRow, START_PROGRESS, type IslandProgress } from '@/lib/island/progress'

type PublicDojoProfile = Pick<Profile, 'id' | 'username' | 'level' | 'streak_count' | 'equipped' | 'avatar_url'>

export default function PublicDojoPage() {
    const { username } = useParams()
    const router = useRouter()
    const [profile, setProfile] = useState<PublicDojoProfile | null>(null)
    const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)

    const [loading, setLoading] = useState(true)
    const [actionLoading, setActionLoading] = useState(false)
    const [isSelf, setIsSelf] = useState(false)
    const [honorsLeft, setHonorsLeft] = useState(3)
    const [alreadyGiven, setAlreadyGiven] = useState(false)
    const [decor, setDecor] = useState<IslandItem[]>([])
    const [progress, setProgress] = useState<IslandProgress>(START_PROGRESS)
    const [progressOk, setProgressOk] = useState(true)

    const supabase = createClient()

    useEffect(() => {
        const fetchProfileAndStatus = async () => {
            const decodedUsername = decodeURIComponent(username as string)
            const user = await getSessionUser(supabase)
            setCurrentUser(user)

            const { data: profileData, error } = await supabase
                .from('profiles')
                .select('id, username, level, streak_count, equipped, avatar_url')
                .eq('username', decodedUsername)
                .single()

            if (error || !profileData) {
                toast.error('El dojo de este guerrero está oculto en las sombras.')
                router.push('/social')
                return
            }
            setProfile(profileData)

            // Objetos colocados en su isla (los guardados no se ven) y cuánto creció la isla
            // (y, si es el dojo de otro, cuántos honores me quedan: todo en el mismo viaje)
            const visitingOther = !!user && user.id !== profileData.id
            const [{ data: decorData }, island, honor] = await Promise.all([
                supabase.from('island_items').select('id, item_id, x, z, rot, placed').eq('user_id', profileData.id).eq('placed', true),
                supabase.rpc('get_island_state', { p_user: profileData.id }),
                visitingOther
                    ? supabase.rpc('get_honor_status', { target_user_id: profileData.id })
                    : Promise.resolve({ data: null }),
            ])
            setDecor((decorData as IslandItem[] | null) ?? [])
            if (island.error) console.error('get_island_state', island.error.message)
            setProgress(progressFromRow(island.error ? null : island.data))
            setProgressOk(!island.error)

            if (user) {
                if (user.id === profileData.id) {
                    setIsSelf(true)
                } else {
                    tutorial.complete(7)
                    const status = honor.data
                    if (status) {
                        setHonorsLeft(status.honors_left)
                        setAlreadyGiven(status.already_given)
                    }
                }
            }
            setLoading(false)
        }
        fetchProfileAndStatus()
    }, [username, router, supabase])

    const handleGiveHonor = async () => {
        if (!profile || isSelf || alreadyGiven || honorsLeft <= 0 || actionLoading) return
        setActionLoading(true)
        try {
            const { data, error } = await supabase.rpc('give_honor', { target_user_id: profile.id })
            if (error) throw error

            if (data.success) {
                toast.success(`Has mostrado tus respetos a ${profile.username} 🙇‍♂️`, {
                    icon: '⛩️',
                    description: `Te quedan ${data.honors_left} tributos por hoy.`
                })
                setAlreadyGiven(true)
                setHonorsLeft(data.honors_left)
            } else {
                toast.error(data.message)
            }
        } catch (err) {
            toast.error('Ocurrió un error al intentar dar honor.')
        } finally {
            setActionLoading(false)
        }
    }

    if (loading) return <DojoLoader text={`Viajando al dojo de ${decodeURIComponent(username as string)}...`} />
    if (!profile) return null

    return (
        <main className="min-h-screen flex flex-col w-full bg-zinc-950 text-white">

            <div className="relative w-full h-[70vh] min-h-[420px] flex flex-col items-center justify-center overflow-hidden">

                {/* HUD TOP: Botón volver y Datos del Usuario */}
                <header className="absolute top-0 w-full p-4 flex justify-between items-start z-50">
                    <button
                        onClick={() => router.back()}
                        aria-label="Volver"
                        className="p-3 bg-black/50 backdrop-blur-md border border-white/10 rounded-full hover:bg-white/10 transition-colors"
                    >
                        <ArrowLeft size={20} />
                    </button>

                    <div className="flex flex-col items-end">
                        <div className="flex items-center gap-3 bg-black/50 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/10">
                            <span className="font-bold text-sm tracking-wide">{profile.username}</span>
                            <div className="w-8 h-8 rounded-full bg-zinc-800 border-2 border-primary/30 flex items-center justify-center text-sm shadow-[0_0_10px_rgba(245,158,11,0.3)]">
                                {profile.avatar_url || '🥷'}
                            </div>
                        </div>
                        <span className="text-[10px] font-black text-primary mt-2 mr-2 bg-black/60 px-3 py-1 rounded-full border border-primary/20 backdrop-blur-md uppercase tracking-widest">
                            Nivel {profile.level}
                        </span>
                        <div className="mt-2">
                            <AchievementBadges userId={profile.id} />
                        </div>
                    </div>
                </header>

                {/* DOJO 3D */}
                <div className="absolute inset-0">
                    <Dojo3D
                        streak={progressOk ? progress.effectiveStreak : profile.streak_count}
                        backgroundId={profile.equipped?.background}
                        fireColorId={profile.equipped?.flame}
                        showPlaceName={false}
                        decor={decor}
                        pet={profile.equipped?.pet}
                        progress={progress}
                    />
                </div>

                {/* HUD BOTTOM: Botón de Honor (Derecha) */}
                <div className="absolute bottom-4 right-4 z-50 flex flex-col items-end gap-2">
                    {!isSelf && (
                        <div className="flex gap-1.5 bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-md border border-white/10">
                            {[1, 2, 3].map((star) => (
                                <div key={star} className={`w-2 h-2 rounded-full ${star <= honorsLeft ? 'bg-primary shadow-[0_0_10px_rgba(245,158,11,0.8)]' : 'bg-white/20'}`} />
                            ))}
                        </div>
                    )}

                    <button
                        onClick={handleGiveHonor}
                        disabled={isSelf || alreadyGiven || honorsLeft <= 0 || actionLoading}
                        className={`px-4 py-3 rounded-2xl flex items-center gap-2 font-black text-xs uppercase tracking-wider transition-all shadow-xl backdrop-blur-md
              ${isSelf ? 'bg-black/50 text-white/50 border border-white/5 hidden' :
                                alreadyGiven ? 'bg-green-500/20 text-green-500 border border-green-500/30' :
                                    honorsLeft <= 0 ? 'bg-red-500/10 text-red-500 border border-red-500/20' :
                                        'bg-black/80 border border-primary/30 text-primary hover:bg-primary/20 active:scale-95'
                            }`}
                    >
                        {actionLoading ? <Loader2 className="animate-spin" size={16} /> : <Shield size={16} />}
                        {alreadyGiven ? 'Honor Dado' : honorsLeft <= 0 ? 'Sin Tributos' : 'Dar Honor'}
                    </button>
                </div>

            </div>

            {/* --- MURO DE PERGAMINOS --- */}
            <div className="w-full bg-background min-h-[40vh] relative z-50 shadow-[0_-20px_40px_rgba(0,0,0,0.9)] border-t border-white/5">
                <ScrollWall
                    dojoOwnerId={profile.id}
                    currentUserId={currentUser?.id}
                    isSelf={isSelf}
                />
            </div>

        </main>
    )
}