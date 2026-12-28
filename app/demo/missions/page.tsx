import type { Metadata } from 'next'
import MissionsDemoClient from './MissionsDemoClient'

export const metadata: Metadata = {
    title: 'Demo misiones | Mi Camino Ninja',
    description: 'El tablón de misiones con datos de prueba (sin login).',
}

export default function MissionsDemoPage() {
    return <MissionsDemoClient />
}
