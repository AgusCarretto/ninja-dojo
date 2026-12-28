// Mascotas como modelos del estudio de miniaturas (sentadas, sin cerebro)
import type { ComponentType } from 'react'
import { PETS } from '@/lib/constants/pets'
import PetModel from './PetModel'

export const PET_MODELS: Record<string, ComponentType> = Object.fromEntries(
    PETS.map(p => {
        const Sitting = () => <PetModel id={p.id} />
        Sitting.displayName = `Pet(${p.id})`
        return [p.id, Sitting]
    }),
)
