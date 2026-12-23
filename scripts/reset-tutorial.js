// Vuelve a mostrar el tutorial a un usuario (para probarlo): paso 0 y regalo de bienvenida sin cobrar.
// No borra misiones, objetos ni logros.
// Uso: node --env-file=.env.local scripts/reset-tutorial.js [email]
const { Client } = require('pg')

async function main() {
    const email = process.argv[2] || process.env.DEMO_USER_EMAIL
    if (!email) throw new Error('Falta el email')
    const db = new Client({
        host: process.env.SUPABASE_DB_POOLER_HOST,
        port: 5432,
        database: 'postgres',
        user: process.env.SUPABASE_DB_POOLER_USER,
        password: process.env.SUPABASE_DB_PASSWORD,
        ssl: { rejectUnauthorized: false },
    })
    await db.connect()
    try {
        const r = await db.query(
            `UPDATE public.profiles p SET tutorial_step = 0, welcome_gift_claimed = false
             FROM auth.users u WHERE u.id = p.id AND u.email = $1 RETURNING p.username`,
            [email],
        )
        console.log(r.rowCount ? `Tutorial reiniciado para ${r.rows[0].username}` : 'No existe ese usuario')
    } finally {
        await db.end()
    }
}

main().catch(e => { console.error('ERROR', e.message); process.exit(1) })
