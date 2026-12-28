// Adoptar una mascota son dos pasos en el servidor: comprarla (buy_item) y llevarla
// (equip_item 'pet'). Si el segundo falla, la compra ya está hecha: la mascota es tuya.
export type AdoptResult<T> =
    | { status: 'equipped'; bought: T }
    | { status: 'owned'; bought: T; error: unknown }
    | { status: 'failed'; error: unknown }

export async function adoptPet<T>(buy: () => Promise<T>, equip: () => Promise<void>): Promise<AdoptResult<T>> {
    let bought: T
    try {
        bought = await buy()
    } catch (error) {
        return { status: 'failed', error }
    }
    try {
        await equip()
        return { status: 'equipped', bought }
    } catch (error) {
        return { status: 'owned', bought, error }
    }
}
