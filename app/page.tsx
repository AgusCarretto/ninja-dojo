import { createClient } from '@/lib/server-client'
import { redirect } from 'next/navigation'
import SignOutButton from '@/components/ui/SignOutButton'
import LevelProgress from '@/components/dojo/LevelProgress'
import StreakWatcher from '@/components/dojo/StreakWatcher'
import GoldDisplay from '@/components/dojo/GoldDisplay'
import TopUserBar from '@/components/ui/TopUserBar'
import DojoRoom from '@/components/dojo/DojoRoom'
import RefreshOnBack from '@/components/ui/RefreshOnBack'
import type { IslandItem } from '@/lib/constants/decor'
import type { Neighbor } from '@/components/dojo/NeighborsStrip'
import { progressFromRow } from '@/lib/island/progress'
import { getSessionUser } from '@/lib/session-user'

// Esta página es asíncrona porque busca datos en el servidor
type ServerClient = Awaited<ReturnType<typeof createClient>>

async function loadNeighbors(supabase: ServerClient, userId: string): Promise<Neighbor[]> {
  const [{ data: sent }, { data: received }] = await Promise.all([
    supabase.from('friendships').select('receiver_id').eq('sender_id', userId).eq('status', 'accepted'),
    supabase.from('friendships').select('sender_id').eq('receiver_id', userId).eq('status', 'accepted'),
  ])
  const friendIds = new Set<string>([
    ...(sent ?? []).map(r => r.receiver_id as string),
    ...(received ?? []).map(r => r.sender_id as string),
  ])

  const cols = 'id, username, level, streak_count, avatar_url'
  const [{ data: friends }, { data: top }] = await Promise.all([
    friendIds.size
      ? supabase.from('profiles').select(cols).in('id', [...friendIds])
      : Promise.resolve({ data: [] as never[] }),
    supabase.from('profiles').select(cols).neq('id', userId).order('streak_count', { ascending: false }).order('level', { ascending: false }).limit(10),
  ])

  const seen = new Set<string>()
  const list = [...(friends ?? []), ...(top ?? [])].filter(p => {
    if (!p.username || seen.has(p.id)) return false
    seen.add(p.id)
    return true
  }).slice(0, 8)

  const { data: decor } = list.length
    ? await supabase.from('island_items').select('user_id').eq('placed', true).in('user_id', list.map(p => p.id))
    : { data: [] as { user_id: string }[] }
  const decorCount = new Map<string, number>()
  for (const d of decor ?? []) decorCount.set(d.user_id, (decorCount.get(d.user_id) ?? 0) + 1)

  return list.map(p => ({
    id: p.id,
    username: p.username,
    level: p.level ?? 1,
    streak_count: p.streak_count ?? 0,
    avatar_url: p.avatar_url || null,
    decor: decorCount.get(p.id) ?? 0,
    friend: friendIds.has(p.id),
  }))
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { decorar } = await searchParams
  const supabase = await createClient()

  // 1. Verificamos si hay usuario
  const user = await getSessionUser(supabase)

  if (!user) {
    redirect('/login')
  }

  // 2-5 en paralelo: perfil, objetos de la isla, estado de la isla y vecinos
  const [{ data: profile }, { data: decor }, island, neighbors] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single(),
    supabase.from('island_items').select('id, item_id, x, z, rot, placed, gift_from, gift_opened, created_at, giver:profiles!gift_from(username)').eq('user_id', user.id).order('created_at', { ascending: true }),
    supabase.rpc('get_island_state', { p_user: user.id }),
    // islas vecinas: primero los aliados, después los de mejor racha
    loadNeighbors(supabase, user.id),
  ])
  if (island.error) console.error('get_island_state', island.error.message)
  const progress = progressFromRow(island.error ? null : island.data)


  // Si no hay perfil (error raro), mostramos datos default
  const warriorName = profile?.username || user.email?.split('@')[0] || "Guerrero"

  const currentStreak = profile?.streak_count || 0
  const level = profile?.level || 1

  return (
    <main className="min-h-screen bg-background text-white pb-20 overflow-hidden relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-orange-900/20 via-background to-background pointer-events-none" />
      <StreakWatcher />
      {/* volver con Atrás muestra datos viejos: refrescar para que los festejos se vean */}
      <RefreshOnBack />
      {/* Header del Dojo */}
      <TopUserBar profile={profile} />

      {/* Sección Hero: La Llama */}
      <section className="flex flex-col items-center justify-center min-h-[60vh] space-y-8 relative z-10">
        <DojoRoom
          // si al refrescar cambió el nivel, se rearma y festeja el nivel nuevo
          key={profile.level}
          equipped={profile?.equipped}
          streak={currentStreak}
          dojoOwnerId={profile.id}
          currentUserId={user.id}
          isSelf={true}
          initialDecor={(decor as unknown as IslandItem[] | null) ?? []}
          startEditing={decorar === '1'}
          neighbors={neighbors}
          progress={progress}
          progressKnown={!island.error}
          levelSeen={profile ? (profile.level_seen ?? null) : null}
          zonesSeen={profile ? (profile.zones_seen ?? null) : null}
          username={profile?.username ?? undefined}
        />

        {currentStreak === 0 && (
          <p className="text-center text-sm text-text-secondary max-w-[200px] animate-pulse">
            Tu fuego es débil. Completá una misión hoy para encenderlo.
          </p>
        )}
      </section>
    </main>
  )
}