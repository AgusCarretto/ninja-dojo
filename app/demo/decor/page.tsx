import dynamic from 'next/dynamic'

const DecorPreview = dynamic(() => import('./DecorPreview'))

export default function DecorPreviewPage() {
    return <DecorPreview />
}
