// Registro de modelos 3D de decoración (id de lib/constants/decor.ts -> componente).
// Contrato de cada modelo:
// - se apoya en y = 0, centrado en el origen, mira hacia +Z;
// - entra en el radio `radius` del catálogo;
// - pocas draw calls (lo estático fusionado con MeshBuilder), geometría y
//   materiales cacheados a nivel módulo y compartidos entre instancias;
// - animaciones solo con refs en useFrame.
import type { ComponentType } from 'react'
import PaperLantern from './PaperLantern'
import StoneLantern from './StoneLantern'
import Bonsai from './Bonsai'
import TrainingDummy from './TrainingDummy'
import ManekiNeko from './ManekiNeko'
import SakuraTree from './SakuraTree'
import ZenGarden from './ZenGarden'
import Kitsune from './Kitsune'
import Shishiodoshi from './Shishiodoshi'
import WeaponRack from './WeaponRack'
import Koinobori from './Koinobori'
import TempleBell from './TempleBell'
import Gong from './Gong'
import MiniTorii from './MiniTorii'
import TreasureChest from './TreasureChest'
import DragonStatue from './DragonStatue'
import Kadomatsu from './Kadomatsu'
import Furin from './Furin'
import Momiji from './Momiji'
import Snowman from './Snowman'
import HanamiBlanket from './HanamiBlanket'

export const DECOR_MODELS: Record<string, ComponentType> = {
    decor_paper_lantern: PaperLantern,
    decor_stone_lantern: StoneLantern,
    decor_bonsai: Bonsai,
    decor_dummy: TrainingDummy,
    decor_maneki: ManekiNeko,
    decor_sakura: SakuraTree,
    decor_zen: ZenGarden,
    decor_kitsune: Kitsune,
    decor_shishi: Shishiodoshi,
    decor_weapon_rack: WeaponRack,
    decor_koinobori: Koinobori,
    decor_bell: TempleBell,
    decor_gong: Gong,
    decor_torii_mini: MiniTorii,
    decor_chest: TreasureChest,
    decor_dragon: DragonStatue,
    // de evento
    decor_kadomatsu: Kadomatsu,
    decor_furin: Furin,
    decor_momiji: Momiji,
    decor_snowman: Snowman,
    decor_hanami: HanamiBlanket,
}
