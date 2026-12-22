'use client'

import ScrollWall from '@/components/dojo/ScrollWall'
import Dojo3D from '@/components/dojo3d/Dojo3D'

interface DojoRoomProps {
    equipped: {
        background?: string
        flame?: string
    }
    streak: number
    dojoOwnerId: string;
    currentUserId: string;
    isSelf: boolean;
}

export default function DojoRoom({ equipped, streak, dojoOwnerId, currentUserId, isSelf }: DojoRoomProps) {
    return (
        <div className="flex flex-col w-full">

            {/* DOJO 3D: isla, fuego de racha y ninja */}
            <div className="relative w-full h-[70vh] min-h-[420px]">
                <Dojo3D
                    streak={streak}
                    backgroundId={equipped?.background}
                    fireColorId={equipped?.flame}
                />
            </div>

            {/* MURO */}
            <div className="w-full bg-background min-h-[50vh] relative z-50 shadow-[0_-20px_40px_rgba(0,0,0,0.9)] border-t border-white/5">
                <ScrollWall dojoOwnerId={dojoOwnerId} currentUserId={currentUserId} isSelf={isSelf} />
            </div>

        </div>
    )
}
