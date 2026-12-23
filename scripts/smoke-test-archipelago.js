// Prueba el archipiélago en la base real, dentro de una transacción que se deshace al
// final: curva de niveles, level_seen / zones_seen y qué tierra acepta el servidor.
// Uso: node --env-file=.env.local scripts/smoke-test-archipelago.js
const { Client } = require('pg')
const path = require('path')
const { pathToFileURL } = require('url')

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

// La tierra que el cliente propone siempre la acepta el servidor, y las zonas bloqueadas no
async function land(db, uid) {
    const zones = await import(pathToFileURL(path.join(__dirname, '..', 'lib', 'island', 'zones.ts')).href)
    const R = zones.ARCHIPELAGO_RADIUS
    const xs = [], zs = [], ls = [], want = []
    for (const lvl of [1, 4, 7, 10]) {
        for (let x = -R; x <= R; x += 0.5) {
            for (let z = -R; z <= R; z += 0.5) {
                xs.push(x); zs.push(z); ls.push(lvl); want.push(zones.landAt(x, z, lvl) !== null)
            }
        }
    }
    const { rows } = await db.query(
        `SELECT t.i::int i, public.island_land_ok(t.x, t.z, t.l) ok
         FROM unnest($1::real[], $2::real[], $3::int[]) WITH ORDINALITY AS t(x, z, l, i)`,
        [xs, zs, ls],
    )
    const bad = rows.filter(r => want[r.i - 1] && !r.ok)
    check(`el servidor acepta toda la tierra del cliente (${rows.length} puntos)`, bad.length === 0, bad.length ? `${bad.length} rechazados` : '')

    const b = zones.ZONES.find(z => z.id === 'bamboo')
    const { rows: [item] } = await db.query('SELECT id, x, z FROM public.island_items WHERE user_id = $1 LIMIT 1', [uid])
    if (!item) { check('el usuario demo tiene objetos para probar', false); return }
    const moveTo = (x, z, lvl) => attempt(db, async () => {
        await db.query('UPDATE public.profiles SET level = $2 WHERE id = $1', [uid, lvl])
        await asUser(db, uid)
        await db.query('UPDATE public.island_items SET x = $2, z = $3, placed = true WHERE id = $1', [item.id, x, z])
        await db.query('RESET role')
    })
    const locked = await moveTo(b.center.x, b.center.z, 3)
    check('nivel 3: no se puede colocar en el Bosque de Bambú', !locked.ok, locked.error || 'se aceptó')
    const open = await moveTo(b.center.x, b.center.z, 4)
    check('nivel 4: sí se puede colocar en el Bosque de Bambú', open.ok, open.error || '')
    const main = await moveTo(1.5, 3.5, 1)
    check('la isla principal sigue aceptando objetos', main.ok, main.error || '')

    const { rows: [g] } = await db.query(`SELECT has_column_privilege('authenticated', 'public.profiles', 'zones_seen', 'UPDATE') ok`)
    check('authenticated puede actualizar zones_seen', g.ok)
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
        await land(db, u.id)
    } catch (e) {
        check('sin errores inesperados', false, e.message)
    } finally {
        await db.query('ROLLBACK').catch(() => {})
        await db.end()
    }
}

main()
