import { createClient } from '@/lib/server-client'
import { redirect } from 'next/navigation'
import MissionBoard from '@/components/dojo/MissionBoard'
import TaskManager from '@/components/dojo/TaskManager'
import TopUserBar from '@/components/ui/TopUserBar'
import { getSessionUser } from '@/lib/session-user'
import { PET_BY_ID, isPetId } from '@/lib/constants/pets'

// "Hechas hoy" depende del día del celular (que el servidor no sabe): se traen las
// cumplidas de las últimas 36 h y el tablón elige las de hoy
function recentSince(): string {
    return new Date(Date.now() - 36 * 3600 * 1000).toISOString()
}

export default async function MissionsPage() {
    const supabase = await createClient()

    const user = await getSessionUser(supabase)
    if (!user) redirect('/login')

    const since = recentSince()
    const [{ data: profile }, { data: tasks }, { data: done }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase
            .from('tasks')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_completed', false)
            .order('is_boss', { ascending: false })
            .order('created_at', { ascending: false }),
        supabase
            .from('tasks')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_completed', true)
            .gte('completed_at', since)
            .order('completed_at', { ascending: false })
            .limit(60),
    ])

    const pet = profile?.equipped?.pet
    const petIcon = isPetId(pet) ? PET_BY_ID[pet].icon : null

    return (
        <main className="min-h-screen bg-background text-white pb-24">
            <TopUserBar profile={profile} />

            <div className="p-6 max-w-xl mx-auto">
                <header className="mb-5">
                    <h1 className="text-2xl font-black uppercase tracking-tighter text-primary">
                        Tablón de Misiones
                    </h1>
                    <p className="text-sm text-text-secondary">Elegí tu batalla, guerrero.</p>
                </header>

                <MissionBoard initialTasks={tasks || []} doneTasks={done || []} petIcon={petIcon} />
            </div>

            <TaskManager />
        </main>
    )
}
