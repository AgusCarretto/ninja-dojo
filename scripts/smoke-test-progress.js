// Prueba la isla progresiva en la base real, dentro de una transacción que se deshace
// al final: racha efectiva (con escudo de 1 día), mejor racha, regalo de bienvenida,
// permisos de tutorial_step / best_streak y acceso anónimo al estado de la isla.
// Uso: node --env-file=.env.local scripts/smoke-test-progress.js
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
    const uid = (await db.query('SELECT id FROM auth.users WHERE email = $1', [EMAIL])).rows[0]?.id
    if (!uid) throw new Error('No existe el usuario de prueba: correr scripts/seed-demo-user.js')

    // Fija el perfil como postgres y lee el estado como el dueño
    const stateWith = async (daysAgo, streak, shields) => {
        await db.query('RESET ROLE')
        await db.query(
            'UPDATE public.profiles SET last_active_date = CURRENT_DATE - $2::int, streak_count = $3, streak_shields = $4 WHERE id = $1',
            [uid, daysAgo, streak, shields],
        )
        await asUser(db, uid)
        return (await db.query('SELECT public.get_island_state($1) s', [uid])).rows[0].s
    }

    await db.query('BEGIN')
    try {
        let s = await stateWith(3, 9, 0)
        check('racha vieja (hace 3 días) cuenta 0', s.effective_streak === 0, JSON.stringify(s))
        check('devuelve nivel y si completó misiones', typeof s.level === 'number' && typeof s.has_completed_task === 'boolean')
        s = await stateWith(1, 9, 0)
        check('activo ayer: racha efectiva 9', s.effective_streak === 9)
        s = await stateWith(2, 9, 1)
        check('el escudo cubre un día perdido', s.effective_streak === 9)
        s = await stateWith(3, 9, 1)
        check('el escudo no cubre dos días', s.effective_streak === 0)

        await db.query('RESET ROLE')
        await db.query('UPDATE public.profiles SET best_streak = 0 WHERE id = $1', [uid])
        await db.query('UPDATE public.profiles SET streak_count = 12 WHERE id = $1', [uid])
        let best = (await db.query('SELECT best_streak FROM public.profiles WHERE id = $1', [uid])).rows[0].best_streak
        check('la mejor racha sube con la racha', best === 12)
        await db.query('UPDATE public.profiles SET streak_count = 3 WHERE id = $1', [uid])
        best = (await db.query('SELECT best_streak FROM public.profiles WHERE id = $1', [uid])).rows[0].best_streak
        check('la mejor racha no baja', best === 12)

        await db.query('UPDATE public.profiles SET welcome_gift_claimed = false WHERE id = $1', [uid])
        const gold0 = (await db.query('SELECT gold FROM public.profiles WHERE id = $1', [uid])).rows[0].gold
        await asUser(db, uid)
        const g1 = (await db.query('SELECT public.claim_welcome_gift() r')).rows[0].r
        const g2 = (await db.query('SELECT public.claim_welcome_gift() r')).rows[0].r
        await db.query('RESET ROLE')
        const gold1 = (await db.query('SELECT gold FROM public.profiles WHERE id = $1', [uid])).rows[0].gold
        check('regalo de bienvenida: +100 una sola vez', g1.granted === true && g2.granted === false && gold1 - gold0 === 100, `${gold0} -> ${gold1}`)

        await asUser(db, uid)
        const t = await db.query('UPDATE public.profiles SET tutorial_step = 3 WHERE id = $1', [uid])
        check('el dueño puede avanzar su tutorial', t.rowCount === 1)
        try {
            await db.query('SAVEPOINT s1')
            await db.query('UPDATE public.profiles SET best_streak = 99 WHERE id = $1', [uid])
            check('el dueño NO puede editar su mejor racha', false)
        } catch (e) {
            await db.query('ROLLBACK TO SAVEPOINT s1')
            check('el dueño NO puede editar su mejor racha', /permission denied/.test(e.message), e.message)
        }

        await db.query('RESET ROLE')
        await db.query('SET LOCAL role anon')
        const a = (await db.query('SELECT public.get_island_state($1) s', [uid])).rows[0].s
        check('un visitante sin sesión ve el estado de la isla', a && typeof a.best_streak === 'number')
        const none = (await db.query(`SELECT public.get_island_state('00000000-0000-0000-0000-000000000000') s`)).rows[0].s
        check('usuario inexistente devuelve null', none === null)
    } finally {
        await db.query('ROLLBACK')
        await db.end()
        console.log('(transacción deshecha: no quedó ningún cambio)')
    }
}

main().catch(e => { console.error('ERROR', e.message); process.exit(1) })
