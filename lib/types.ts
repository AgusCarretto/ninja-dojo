export type Attribute = 'STR' | 'INT' | 'DEX' | 'WIS' | 'CHA'

export interface EquippedItems {
    background?: string
    mat?: string
    relic?: string
    artifact?: string
    flame?: string
    title?: string
    pet?: string        // mascota que sigue al ninja (lib/constants/pets.ts)
}

export interface Profile {
    id: string
    username: string
    level: number
    xp: number
    gold: number
    streak_count: number
    streak_shields: number
    str_points: number
    int_points: number
    dex_points: number
    wis_points: number
    cha_points: number
    purchased_items: string[]
    equipped: EquippedItems
    avatar_url: string | null
}

export interface Task {
    id: string
    user_id: string
    title: string
    attribute: Attribute
    is_boss: boolean
    is_completed: boolean
    created_at: string
    completed_at?: string | null
    /** 1 = lunes … 7 = domingo. null = una sola vez */
    repeat_days?: number[] | null
    /** último día (del usuario) en que se cumplió la diaria; lo escribe el servidor */
    last_done_on?: string | null
    /** si es la copia cumplida de una diaria, cuál */
    repeat_of?: string | null
}

export interface PublicProfile {
    id: string
    username: string
    level: number
    avatar_url: string | null
}

export interface LeaderboardEntry extends PublicProfile {
    xp: number
}

export interface FriendRequest {
    id: string
    sender: PublicProfile
}

export interface Scroll {
    id: string
    message: string
    created_at: string
    sender: PublicProfile
}
