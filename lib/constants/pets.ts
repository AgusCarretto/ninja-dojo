// Mascotas del ninja: se compran una vez (purchased_items) y se equipan (equipped.pet) como el
// fondo o el color de fuego. Caras a propósito: son metas de varias semanas.
// La regla de precio y nivel manda en el servidor (shop_items, migración …_pets.sql).

export type PetId = 'pet_cat' | 'pet_shiba' | 'pet_fox' | 'pet_tanuki'

export interface PetDef {
    id: PetId
    name: string
    description: string
    price: number
    requiredLevel: number
    icon: string     // emoji de respaldo (sin WebGL)
    trait: string    // su gesto, para la tarjeta de la tienda
}

export const PETS: PetDef[] = [
    { id: 'pet_cat', name: 'Gatito', description: 'Gris atigrado, independiente pero siempre cerca. Duerme hecho bolita al lado del fuego.', price: 1500, requiredLevel: 4, icon: '🐈', trait: 'Se estira cuando se aburre' },
    { id: 'pet_shiba', name: 'Shiba', description: 'Perrito color miel con la cola enrulada. Te sigue a todos lados sin quejarse.', price: 2000, requiredLevel: 6, icon: '🐕', trait: 'Salta contento cuando el ninja se levanta' },
    { id: 'pet_fox', name: 'Zorrito', description: 'Zorro de cola enorme con la punta blanca. Dicen que trae suerte a los que no cortan la racha.', price: 2500, requiredLevel: 8, icon: '🦊', trait: 'Mueve la cola todo el tiempo' },
    { id: 'pet_tanuki', name: 'Tanuki', description: 'Panzón, con antifaz y cola a rayas. El compañero más difícil de conseguir.', price: 3000, requiredLevel: 10, icon: '🦝', trait: 'Se rasca la panza' },
]

export const PET_BY_ID: Record<string, PetDef> = Object.fromEntries(PETS.map(p => [p.id, p]))

export function isPetId(id: string | null | undefined): id is PetId {
    return !!id && Object.hasOwn(PET_BY_ID, id)
}
