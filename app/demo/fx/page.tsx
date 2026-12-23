import type { Metadata } from 'next'
import FxHarness from './FxHarness'

export const metadata: Metadata = {
    title: 'FX Lab | Mi Camino Ninja',
    description: 'Banco de pruebas de los efectos de recompensa.',
}

export default function FxDemoPage() {
    return <FxHarness />
}
