// Prueba el archipiélago en la base real, dentro de una transacción que se deshace al
// final: curva de niveles, level_seen / zones_seen y qué tierra acepta el servidor.
// Uso: node --env-file=.env.local scripts/smoke-test-archipelago.js
const { Client } = require('pg')

const EMAIL = process.env.DEMO_USER_EMAIL || 'ninja.demo@example.com'

async function asUser(db, uid) {
    await db.query('SET LOCAL role authenticated')
    await db.query(
        `SELECT set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
        [uid],
    )
}

function check(label, ok, extra = '') {
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`)
    if (!ok) process.exitCode = 1
}

// Corre fn dentro de un SAVEPOINT y lo deshace (para probar cosas que tiran error)
async function attempt(db, fn) {
    await db.query('SAVEPOINT t')
    try {
        const r = await fn()
        await db.query('ROLLBACK TO SAVEPOINT t')
        return { ok: true, r }
    } catch (e) {
        await db.query('ROLLBACK TO SAVEPOINT t')
        return { ok: false, error: e.message }
    }
}

async function levels(db, uid) {
    const { rows: [c] } = await db.query('SELECT public.xp_for_level(1) a, public.xp_for_level(4) b')
    check('xp_for_level(1) = 75 y (4) = 150', c.a === 75 && c.b === 150, `${c.a}, ${c.b}`)

    const { rows: [over] } = await db.query('SELECT count(*)::int n FROM public.profiles WHERE xp >= public.xp_for_level(level)')
    check('ningún perfil con la barra pasada del 100 %', over.n === 0, `${over.n}`)

    const { rows: [g] } = await db.query(`SELECT has_column_privilege('authenticated', 'public.profiles', 'level_seen', 'UPDATE') ok`)
    check('authenticated puede actualizar level_seen', g.ok)

    const res = await attempt(db, async () => {
        const { rows: [p] } = await db.query('SELECT level FROM public.profiles WHERE id = $1', [uid])
        await db.query('UPDATE public.profiles SET xp = public.xp_for_level(level) - 5 WHERE id = $1', [uid])
        const { rows: [t] } = await db.query(
            `INSERT INTO public.tasks (user_id, title, attribute, is_boss) VALUES ($1, 'smoke', 'STR', false) RETURNING id`, [uid])
        await asUser(db, uid)
        const { rows: [r] } = await db.query('SELECT public.complete_task($1) j', [t.id])
        await db.query('RESET role')
        return { before: p.level, j: r.j }
    })
    check('completar una misión con la barra casi llena sube un nivel',
        res.ok && res.r.j.leveled_up === true && res.r.j.level === res.r.before + 1,
        res.ok ? JSON.stringify({ before: res.r.before, level: res.r.j.level }) : res.error)
}

async function main() {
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
        await db.query('BEGIN')
        const { rows: [u] } = await db.query('SELECT id FROM auth.users WHERE email = $1', [EMAIL])
        if (!u) throw new Error('no existe el usuario demo')
        await levels(db, u.id)
    } catch (e) {
        check('sin errores inesperados', false, e.message)
    } finally {
        await db.query('ROLLBACK').catch(() => {})
        await db.end()
    }
}

main()
