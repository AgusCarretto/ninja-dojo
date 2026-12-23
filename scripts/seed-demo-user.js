// Crea (o reinicia) la cuenta de prueba "ninja_demo" con un dojo listo para mostrar:
// oro para comprar, racha de 6 días (la primera misión de hoy la lleva a 7),
// misiones pendientes, 4 objetos colocados en la isla y 1 guardado para colocar.
//
// Uso: node --env-file=.env.local scripts/seed-demo-user.js
// Lee DEMO_USER_EMAIL / DEMO_USER_PASSWORD de .env.local; si no están, genera una
// contraseña y la agrega a .env.local (que no se commitea).
const fs = require('fs')
const crypto = require('crypto')
const { Client } = require('pg')
const { createClient } = require('@supabase/supabase-js')

const EMAIL = process.env.DEMO_USER_EMAIL || 'ninja.demo@example.com'
const USERNAME = 'ninja_demo'

function makePassword() {
    // fácil de tipear en el celu: palabra + número + símbolo
    const words = ['Katana', 'Sakura', 'Bonsai', 'Kitsune', 'Shuriken']
    return `${words[crypto.randomInt(words.length)]}-${crypto.randomInt(1000, 9999)}!`
}

async function main() {
    let password = process.env.DEMO_USER_PASSWORD
    if (!password) {
        password = makePassword()
        fs.appendFileSync('.env.local', `\nDEMO_USER_EMAIL=${EMAIL}\nDEMO_USER_PASSWORD=${password}\n`)
        console.log('Contraseña nueva guardada en .env.local (DEMO_USER_PASSWORD).')
    }

    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
    })

    // ¿Ya existe?
    let userId = null
    for (let page = 1; page < 20 && !userId; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
        if (error) throw error
        const found = data.users.find(u => u.email === EMAIL)
        if (found) userId = found.id
        if (data.users.length < 200) break
    }

    if (userId) {
        const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true })
        if (error) throw error
        console.log('Usuario existente, contraseña actualizada.')
    } else {
        const { data, error } = await admin.auth.admin.createUser({
            email: EMAIL,
            password,
            email_confirm: true,
            user_metadata: { username: USERNAME, full_name: 'Ninja Demo' },
        })
        if (error) throw error
        userId = data.user.id
        console.log('Usuario creado.')
    }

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

        await db.query(
            `UPDATE public.profiles SET
                username = $2, full_name = 'Ninja Demo',
                level = 5, xp = 40, gold = 1500,
                streak_count = 6, last_active_date = CURRENT_DATE - 1, streak_shields = 0,
                str_points = 120, int_points = 90, dex_points = 60, wis_points = 110, cha_points = 40,
                purchased_items = ARRAY['bg_starry_night'],
                equipped = '{"background": "bg_mountain", "title": "title_novato"}'::jsonb
             WHERE id = $1`,
            [userId, USERNAME],
        )

        // Misiones: historial (9 completadas en días anteriores) + pendientes de hoy
        await db.query('DELETE FROM public.tasks WHERE user_id = $1', [userId])
        const history = [
            ['Correr 5 km', 'STR', false], ['Leer 20 páginas', 'INT', false], ['Meditar 10 min', 'WIS', false],
            ['Ordenar el escritorio', 'DEX', false], ['Llamar a la abuela', 'CHA', false], ['Entrenar piernas', 'STR', false],
            ['Terminar el informe del trimestre', 'INT', true], ['Practicar guitarra', 'DEX', false], ['Escribir el diario', 'WIS', false],
        ]
        for (let i = 0; i < history.length; i++) {
            const [title, attr, boss] = history[i]
            await db.query(
                `INSERT INTO public.tasks (user_id, title, attribute, is_boss, is_completed, completed_at, created_at)
                 VALUES ($1, $2, $3, $4, true, now() - ($5 || ' days')::interval, now() - ($5 || ' days')::interval)`,
                [userId, title, attr, boss, String(1 + Math.floor(i / 2))],
            )
        }
        const today = [
            ['Entrenar 30 minutos', 'STR', false], ['Leer un capítulo', 'INT', false], ['Meditar 10 minutos', 'WIS', false],
            ['Tomar 2 litros de agua', 'DEX', false], ['Escribirle a un amigo', 'CHA', false], ['Estudiar inglés 20 min', 'INT', false],
            ['Ordenar la pieza', 'DEX', false],
            ['Terminar el proyecto final', 'INT', true], ['Correr 10 km', 'STR', true],
        ]
        for (const [title, attr, boss] of today) {
            await db.query(
                'INSERT INTO public.tasks (user_id, title, attribute, is_boss) VALUES ($1, $2, $3, $4)',
                [userId, title, attr, boss],
            )
        }

        // Isla: 4 colocados + 1 guardado (para estrenar el editor)
        await db.query('DELETE FROM public.island_items WHERE user_id = $1', [userId])
        const island = [
            ['decor_sakura', -3.6, 0.6, 0.4, true],
            ['decor_stone_lantern', 1.3, 3.0, -0.3, true],
            ['decor_bonsai', -1.6, 3.0, 0.5, true],
            ['decor_dummy', 3.5, 0.2, -0.8, true],
            ['decor_paper_lantern', 0, 0, 0, false],
        ]
        for (const [item, x, z, rot, placed] of island) {
            await db.query(
                'INSERT INTO public.island_items (user_id, item_id, x, z, rot, placed) VALUES ($1, $2, $3, $4, $5, $6)',
                [userId, item, x, z, rot, placed],
            )
        }

        // Logros ya ganados (sin pagar oro: es historia). Hoy quedan a tiro
        // "Disciplina" (10 misiones), "Semana de Fuego" (racha 7) e "Isla Viva" (5 colocados).
        await db.query('DELETE FROM public.user_achievements WHERE user_id = $1', [userId])
        for (const a of ['first_mission', 'first_boss', 'streak_3', 'level_5', 'first_decor']) {
            await db.query(
                'INSERT INTO public.user_achievements (user_id, achievement_id, unlocked_at) VALUES ($1, $2, now() - interval \'2 days\')',
                [userId, a],
            )
        }

        await db.query('COMMIT')
    } catch (err) {
        await db.query('ROLLBACK')
        throw err
    } finally {
        await db.end()
    }

    console.log(`Listo: ${USERNAME} <${EMAIL}>`)
}

main().catch(err => {
    console.error('ERROR:', err.message)
    process.exit(1)
})
