// Guarda en qué paso del tutorial va el usuario.
// Ojo: las consultas de supabase-js solo se envían cuando alguien llama a then()
// (await). Un `void client.from(...).update(...)` arma la consulta y no la manda nunca:
// por eso el tutorial volvía a empezar en cada sesión.

type Client = {
    from(table: string): {
        update(values: Record<string, unknown>): {
            eq(col: string, val: string): PromiseLike<{ error: unknown }>
        }
    }
}

export async function persistStep(client: Client, userId: string, step: number): Promise<void> {
    try {
        const { error } = await client.from('profiles').update({ tutorial_step: step }).eq('id', userId)
        if (error) console.error('tutorial_step', error)
    } catch (e) {
        console.error('tutorial_step', e)
    }
}
