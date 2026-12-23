import type { Metadata } from 'next'
import ShopDemoClient from './ShopDemoClient'

export const metadata: Metadata = {
    title: 'Demo tienda | Mi Camino Ninja',
    description: 'La tienda de la isla con datos de prueba (sin login).',
}

export default function ShopDemoPage() {
    return <ShopDemoClient />
}
