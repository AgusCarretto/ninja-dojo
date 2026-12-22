import type { Metadata } from 'next'
import DemoClient from './DemoClient'

export const metadata: Metadata = {
    title: 'Demo | Mi Camino Ninja',
    description: 'Probá el dojo 3D: tu racha alimenta el fuego.',
}

export default function DemoPage() {
    return <DemoClient />
}
