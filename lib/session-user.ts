// Quién está logueado, sin ir a Supabase Auth en cada página.
//
// `auth.getUser()` hace un viaje de red al servidor de Auth cada vez. `getClaims()`
// verifica la firma del token acá mismo (clave ES256 del proyecto, el JWKS queda
// en caché), así que cuesta ~0 ms. Si algún día el token viniera firmado con la
// clave vieja (HS256), supabase-js vuelve solo a `getUser()`: nunca es menos seguro.
// Las consultas igual pasan por RLS con ese mismo token.

export type SessionUser = { id: string; email: string | null }

type ClaimsResult = {
    data: { claims: Record<string, unknown> } | null
    error: unknown
}

type HasGetClaims = { auth: { getClaims: () => Promise<ClaimsResult> } }

export async function getSessionUser(supabase: HasGetClaims): Promise<SessionUser | null> {
    try {
        const { data, error } = await supabase.auth.getClaims()
        const sub = data?.claims?.sub
        if (error || typeof sub !== 'string' || !sub) return null
        const email = data?.claims?.email
        return { id: sub, email: typeof email === 'string' ? email : null }
    } catch {
        return null
    }
}
