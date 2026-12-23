'use client'

import { useId } from 'react'

// Moneda "mon" japonesa (con el agujero cuadrado), dorada y con brillo.
// SVG puro: se ve nítida en cualquier tamaño y no depende de emojis.
export default function Coin({ size = 24, className, style }: { size?: number; className?: string; style?: React.CSSProperties }) {
    const id = useId().replace(/:/g, '')
    const face = `coin-face-${id}`
    const rim = `coin-rim-${id}`

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 32 32"
            className={className}
            style={style}
            aria-hidden
        >
            <defs>
                <radialGradient id={face} cx="36%" cy="30%" r="78%">
                    <stop offset="0" stopColor="#fffbe0" />
                    <stop offset="0.28" stopColor="#fde68a" />
                    <stop offset="0.62" stopColor="#f59e0b" />
                    <stop offset="1" stopColor="#b45309" />
                </radialGradient>
                <linearGradient id={rim} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fef3c7" />
                    <stop offset="0.5" stopColor="#d97706" />
                    <stop offset="1" stopColor="#78350f" />
                </linearGradient>
            </defs>
            <circle cx="16" cy="16" r="15" fill={`url(#${rim})`} />
            <circle cx="16" cy="16" r="12.6" fill={`url(#${face})`} />
            <circle cx="16" cy="16" r="9.6" fill="none" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1.1" />
            <rect x="13" y="13" width="6" height="6" rx="1.1" fill="#7c2d12" fillOpacity="0.8" />
            <rect x="13" y="13" width="6" height="2" rx="1" fill="#451a03" fillOpacity="0.5" />
            <path d="M7.2 12.2 A9.6 9.6 0 0 1 13.4 6.6" stroke="#fff" strokeOpacity="0.85" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            <circle cx="22.5" cy="23" r="1.1" fill="#fff" fillOpacity="0.55" />
        </svg>
    )
}
