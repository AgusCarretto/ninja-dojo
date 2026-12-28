'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { POSTCARD, postcardLines, shareText, shareUrl } from '@/lib/share/postcard'

export interface PostcardInfo {
    username: string
    level: number
}

interface PostcardSheetProps extends PostcardInfo {
    streak: number
    shot: string          // render de la isla (data URL, 1080×1920)
    onClose: () => void
}

const FILE_NAME = 'mi-isla-ninja.jpg'

// Arma la postal: isla de fondo, marca arriba, nombre / nivel / racha / link abajo
async function compose(shot: string, info: PostcardInfo & { streak: number }, url: string): Promise<Blob> {
    const img = new Image()
    img.src = shot
    await img.decode()
    const { width: W, height: H } = POSTCARD
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('sin canvas 2D')
    ctx.drawImage(img, 0, 0, W, H)

    const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
    const top = ctx.createLinearGradient(0, 0, 0, 380)
    top.addColorStop(0, 'rgba(0,0,0,0.6)')
    top.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = top
    ctx.fillRect(0, 0, W, 380)
    const bottom = ctx.createLinearGradient(0, H - 780, 0, H)
    bottom.addColorStop(0, 'rgba(0,0,0,0)')
    bottom.addColorStop(0.45, 'rgba(0,0,0,0.55)')
    bottom.addColorStop(1, 'rgba(0,0,0,0.88)')
    ctx.fillStyle = bottom
    ctx.fillRect(0, H - 780, W, 780)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 18

    // marca
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 58px ${font}`
    ctx.letterSpacing = '10px'
    ctx.fillText('MI CAMINO NINJA', W / 2, 150)
    ctx.fillStyle = '#fbbf24'
    ctx.font = `800 30px ${font}`
    ctx.letterSpacing = '8px'
    ctx.fillText('MI ISLA', W / 2, 205)
    ctx.letterSpacing = '0px'

    const lines = postcardLines(info)
    // nombre (achica la letra si es largo)
    let size = 104
    ctx.font = `900 ${size}px ${font}`
    while (ctx.measureText(lines.name).width > W - 140 && size > 56) {
        size -= 6
        ctx.font = `900 ${size}px ${font}`
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillText(lines.name, W / 2, H - 390)

    // nivel en una pastilla
    ctx.font = `900 40px ${font}`
    const lw = ctx.measureText(lines.level.toUpperCase()).width + 70
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(251,191,36,0.18)'
    ctx.strokeStyle = 'rgba(251,191,36,0.75)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(W / 2 - lw / 2, H - 340, lw, 70, 35)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fcd34d'
    ctx.letterSpacing = '4px'
    ctx.fillText(lines.level.toUpperCase(), W / 2, H - 291)
    ctx.letterSpacing = '0px'

    ctx.shadowBlur = 18
    ctx.fillStyle = '#ffedd5'
    ctx.font = `800 54px ${font}`
    ctx.fillText(lines.streak, W / 2, H - 185)

    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.font = `700 32px ${font}`
    ctx.fillText(url.replace(/^https?:\/\//, ''), W / 2, H - 100)

    return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.92))
}

export default function PostcardSheet(props: PostcardSheetProps) {
    // portal: por encima del header pegajoso y la barra de navegación
    if (typeof document === 'undefined') return null
    return createPortal(<SheetBody {...props} />, document.body)
}

function SheetBody({ shot, username, level, streak, onClose }: PostcardSheetProps) {
    const [file, setFile] = useState<File | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const url = shareUrl(window.location.origin, username)

    useEffect(() => {
        let alive = true
        let objectUrl: string | null = null
        compose(shot, { username, level, streak }, url)
            .then(blob => {
                if (!alive) return
                objectUrl = URL.createObjectURL(blob)
                setFile(new File([blob], FILE_NAME, { type: 'image/jpeg' }))
                setPreview(objectUrl)
            })
            .catch(err => {
                console.error('postal', err)
                if (alive) {
                    toast.error('No se pudo sacar la foto')
                    onClose()
                }
            })
        return () => {
            alive = false
            if (objectUrl) URL.revokeObjectURL(objectUrl)
        }
    }, [shot, username, level, streak, url, onClose])

    // Escape cierra; el fondo no scrollea mientras está abierta
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        const prev = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => {
            window.removeEventListener('keydown', onKey)
            document.body.style.overflow = prev
        }
    }, [onClose])

    const canShareFile = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] })

    const share = async () => {
        if (!file) return
        try {
            await navigator.share({ files: [file], text: shareText(url) })
        } catch (err) {
            // cerró el menú sin elegir: no es un error
            if ((err as DOMException)?.name === 'AbortError') return
            console.error('compartir', err)
            toast.error('No se pudo compartir. Probá con Guardar.')
        }
    }

    const save = () => {
        if (!preview) return
        const a = document.createElement('a')
        a.href = preview
        a.download = FILE_NAME
        a.click()
        toast.success('Foto guardada')
    }

    return (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-black/85 backdrop-blur-md px-5 py-6" role="dialog" aria-modal="true" aria-label="Tu postal">
            <button
                onClick={onClose}
                className="absolute right-4 top-[max(env(safe-area-inset-top),16px)] h-11 w-11 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white active:scale-90 transition-transform"
                aria-label="Cerrar"
            >
                <X size={22} />
            </button>
            <p className="text-[11px] font-black uppercase tracking-[0.3em] text-amber-300">Tu postal</p>
            <div className="relative aspect-[9/16] h-[min(66dvh,560px)] rounded-2xl overflow-hidden border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.7)] bg-zinc-900">
                {preview
                    // eslint-disable-next-line @next/next/no-img-element -- imagen local recién generada
                    ? <img src={preview} alt="Postal de tu isla" className="h-full w-full object-cover animate-[streakPop_0.4s_ease-out]" />
                    : <div className="absolute inset-0 flex items-center justify-center"><div className="w-9 h-9 rounded-full border-2 border-white/10 border-t-amber-400 animate-spin" /></div>}
            </div>
            <div className="flex w-full max-w-sm gap-3">
                {canShareFile && (
                    <button
                        onClick={share}
                        className="flex-1 h-12 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-600 text-black font-black uppercase tracking-wider text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform shadow-[0_8px_30px_rgba(245,158,11,0.45)]"
                    >
                        <Share2 size={18} /> Compartir
                    </button>
                )}
                <button
                    onClick={save}
                    disabled={!preview}
                    className={`${canShareFile ? 'flex-none px-5' : 'flex-1'} h-12 rounded-2xl border border-white/20 bg-white/10 text-white font-black uppercase tracking-wider text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-40`}
                >
                    <Download size={18} /> Guardar
                </button>
            </div>
        </div>
    )
}
