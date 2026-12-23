// Logros. Ids, umbrales y premios iguales a la tabla public.achievements
// (supabase/migrations/20261223115733_island_decor_achievements_economy.sql).
// El servidor decide qué se desbloquea (check_achievements); acá solo está lo visual.

export type AchievementTier = 'bronce' | 'plata' | 'oro'

export interface Achievement {
    id: string
    name: string
    description: string
    icon: string
    reward: number
    tier: AchievementTier
    metric: 'tasks' | 'bosses' | 'streak' | 'level' | 'placed' | 'owned' | 'dragon' | 'scrolls' | 'friends' | 'honors'
    threshold: number
}

export const ACHIEVEMENTS: Achievement[] = [
    { id: 'first_mission', name: 'Primer Paso', description: 'Completá tu primera misión.', icon: '🥋', reward: 20, tier: 'bronce', metric: 'tasks', threshold: 1 },
    { id: 'missions_10', name: 'Disciplina', description: 'Completá 10 misiones.', icon: '📜', reward: 60, tier: 'bronce', metric: 'tasks', threshold: 10 },
    { id: 'missions_50', name: 'Constancia de Hierro', description: 'Completá 50 misiones.', icon: '⚙️', reward: 200, tier: 'plata', metric: 'tasks', threshold: 50 },
    { id: 'missions_100', name: 'Centurión', description: 'Completá 100 misiones.', icon: '🏯', reward: 400, tier: 'oro', metric: 'tasks', threshold: 100 },
    { id: 'first_boss', name: 'Cazador de Jefes', description: 'Derrotá tu primer Boss.', icon: '👹', reward: 50, tier: 'bronce', metric: 'bosses', threshold: 1 },
    { id: 'bosses_10', name: 'Azote de Jefes', description: 'Derrotá 10 Bosses.', icon: '👑', reward: 250, tier: 'oro', metric: 'bosses', threshold: 10 },
    { id: 'streak_3', name: 'Llama Viva', description: 'Llegá a 3 días de racha.', icon: '🔥', reward: 30, tier: 'bronce', metric: 'streak', threshold: 3 },
    { id: 'streak_7', name: 'Semana de Fuego', description: 'Llegá a 7 días de racha.', icon: '☄️', reward: 100, tier: 'plata', metric: 'streak', threshold: 7 },
    { id: 'streak_30', name: 'Voluntad de Acero', description: 'Llegá a 30 días de racha.', icon: '🌋', reward: 500, tier: 'oro', metric: 'streak', threshold: 30 },
    { id: 'level_5', name: 'Aprendiz del Dojo', description: 'Alcanzá el nivel 5.', icon: '⭐', reward: 100, tier: 'plata', metric: 'level', threshold: 5 },
    { id: 'level_10', name: 'Maestro', description: 'Alcanzá el nivel 10.', icon: '🌟', reward: 300, tier: 'oro', metric: 'level', threshold: 10 },
    { id: 'first_decor', name: 'Primer Adorno', description: 'Colocá tu primer objeto en la isla.', icon: '🏮', reward: 20, tier: 'bronce', metric: 'placed', threshold: 1 },
    { id: 'decor_5', name: 'Isla Viva', description: 'Tené 5 objetos colocados en tu isla.', icon: '🏝️', reward: 80, tier: 'plata', metric: 'placed', threshold: 5 },
    { id: 'collector_10', name: 'Coleccionista', description: 'Conseguí 10 objetos para tu isla.', icon: '💎', reward: 200, tier: 'plata', metric: 'owned', threshold: 10 },
    { id: 'dragon', name: 'Despertar del Dragón', description: 'Conseguí la Estatua del Dragón.', icon: '🐉', reward: 300, tier: 'oro', metric: 'dragon', threshold: 1 },
    { id: 'first_scroll', name: 'Buen Vecino', description: 'Dejá un pergamino en el muro de otro dojo.', icon: '✉️', reward: 20, tier: 'bronce', metric: 'scrolls', threshold: 1 },
    { id: 'scrolls_10', name: 'Cartero del Clan', description: 'Dejá 10 pergaminos en muros ajenos.', icon: '📮', reward: 100, tier: 'plata', metric: 'scrolls', threshold: 10 },
    { id: 'friends_3', name: 'Clan Unido', description: 'Sumá 3 aliados.', icon: '🤝', reward: 100, tier: 'plata', metric: 'friends', threshold: 3 },
    { id: 'honored_5', name: 'Respetado', description: 'Recibí 5 honores de otros guerreros.', icon: '🙇', reward: 100, tier: 'plata', metric: 'honors', threshold: 5 },
]

export const ACHIEVEMENT_BY_ID: Record<string, Achievement> = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]))

export const TIER_STYLE: Record<AchievementTier, { ring: string; glow: string; label: string }> = {
    bronce: { ring: '#cd7f32', glow: 'rgba(205,127,50,0.45)', label: 'Bronce' },
    plata: { ring: '#d4d4d8', glow: 'rgba(212,212,216,0.45)', label: 'Plata' },
    oro: { ring: '#fbbf24', glow: 'rgba(251,191,36,0.55)', label: 'Oro' },
}

// Lo que devuelve el servidor al desbloquear
export interface UnlockedAchievement {
    id: string
    reward: number
}
