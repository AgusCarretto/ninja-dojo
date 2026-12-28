'use client'
// Si se llegó con Atrás, Next muestra la versión vieja de la página: pedir la nueva.
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { backNav } from '@/lib/back-nav'

export default function RefreshOnBack() {
    const router = useRouter()
    useEffect(() => {
        if (backNav.cameBack()) router.refresh()
    }, [router])
    return null
}
