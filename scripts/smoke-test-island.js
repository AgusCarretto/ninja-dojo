// Prueba el circuito completo como el usuario de prueba, dentro de una transacción
// que se deshace al final (no deja rastros):
// completar misión -> oro + logros, comprar objeto de isla, colocarlo, pergamino a un vecino.
// Uso: node --env-file=.env.local scripts/smoke-test-island.js
const { Client } = require('pg')

const EMAIL = process.env.DEMO_USER_EMAIL || 'ninja.demo@example.com'

async function asUser(client, uid) {
    await client.query('SET LOCAL role authenticated')
    await client.query(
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
    const neighbor = (await db.query('SELECT id FROM public.profiles WHERE id <> $1 ORDER BY level DESC LIMIT 1', [uid])).rows[0]?.id

    await db.query('BEGIN')
    try {
        await asUser(db, uid)
        const gold0 = (await db.query('SELECT gold FROM public.profiles WHERE id = $1', [uid])).rows[0].gold

        // 1. Completar misión
        const task = (await db.query('SELECT id FROM public.tasks WHERE user_id = $1 AND NOT is_completed AND NOT is_boss LIMIT 1', [uid])).rows[0]
        const res = (await db.query('SELECT public.complete_task($1) r', [task.id])).rows[0].r
        console.log('complete_task ->', JSON.stringify(res))
        check('da 10 de oro', res.gold === 10)
        check('bonus de racha en la primera del día', res.streak_bonus > 0, `+${res.streak_bonus}`)
        check('la racha sube a 7', res.streak === 7)
        check('desbloquea logros', res.achievements.length > 0, res.achievements.map(a => a.id).join(', '))

        // 2. Comprar objeto de isla (dos veces el mismo: se puede)
        const buy1 = (await db.query(`SELECT public.buy_item('decor_maneki') r`)).rows[0].r
        const buy2 = (await db.query(`SELECT public.buy_item('decor_maneki') r`)).rows[0].r
        check('compra objeto de isla', buy1.success && !!buy1.island_item_id)
        check('se puede comprar repetido', buy2.success && buy2.island_item_id !== buy1.island_item_id)

        // 3. Colocarlo
        const upd = await db.query('UPDATE public.island_items SET x = 2.0, z = 3.6, rot = 0.5, placed = true WHERE id = $1', [buy1.island_item_id])
        check('lo coloca en la isla', upd.rowCount === 1)
        try {
            await db.query('SAVEPOINT s1')
            await db.query('UPDATE public.island_items SET x = 40 WHERE id = $1', [buy1.island_item_id])
            check('no deja ponerlo fuera de la isla', false)
        } catch (e) {
            check('no deja ponerlo fuera de la isla', true, e.message)
            await db.query('ROLLBACK TO SAVEPOINT s1')
        }
        try {
            await db.query('SAVEPOINT s2')
            await db.query(`UPDATE public.island_items SET item_id = 'decor_dragon' WHERE id = $1`, [buy1.island_item_id])
            check('no deja cambiar un objeto por otro', false)
        } catch (e) {
            check('no deja cambiar un objeto por otro', true, e.message)
            await db.query('ROLLBACK TO SAVEPOINT s2')
        }
        const ach2 = (await db.query('SELECT public.check_achievements() r')).rows[0].r
        check('logro por colocar 5 objetos', ach2.some(a => a.id === 'decor_5'), JSON.stringify(ach2))

        // 4. Pergamino en el muro de un vecino
        if (neighbor) {
            await db.query(`INSERT INTO public.scrolls (sender_id, receiver_id, message) VALUES ($1, $2, '🔥 ¡Qué lindo dojo!')`, [uid, neighbor])
            const ach3 = (await db.query('SELECT public.check_achievements() r')).rows[0].r
            check('logro Buen Vecino', ach3.some(a => a.id === 'first_scroll'))
        }

        // 5. Trampas que tienen que fallar
        for (const [label, sql] of [
            ['no deja editar el oro', `UPDATE public.profiles SET gold = 999999 WHERE id = '${uid}'`],
            ['no deja descompletar misiones', `UPDATE public.tasks SET is_completed = false WHERE user_id = '${uid}'`],
            ['no deja crear objetos gratis', `INSERT INTO public.island_items (user_id, item_id) VALUES ('${uid}', 'decor_dragon')`],
            ['no deja regalarse logros', `INSERT INTO public.user_achievements (user_id, achievement_id) VALUES ('${uid}', 'streak_30')`],
        ]) {
            try {
                await db.query('SAVEPOINT t')
                await db.query(sql)
                check(label, false)
            } catch {
                check(label, true)
                await db.query('ROLLBACK TO SAVEPOINT t')
            }
        }

        const gold1 = (await db.query('SELECT gold FROM public.profiles WHERE id = $1', [uid])).rows[0].gold
        console.log(`oro: ${gold0} -> ${gold1}`)
    } finally {
        await db.query('ROLLBACK')
        await db.end()
        console.log('(transacción deshecha: no quedó nada guardado)')
    }
}

main().catch(err => {
    console.error('ERROR:', err.message)
    process.exit(1)
})
