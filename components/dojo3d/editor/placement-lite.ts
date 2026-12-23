// Parte de las reglas de colocación que no necesita three.js (la usa el HUD).
import { DECOR_BY_ID } from '@/lib/constants/decor'

export function radiusOf(itemId: string): number {
    return DECOR_BY_ID[itemId]?.radius ?? 0.5
}
