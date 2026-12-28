// Misiones diarias en la base: columnas, complete_task con el día local y los cerrojos
// de la economía (no insertar cumplidas, no borrar cumplidas)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../supabase/migrations/20261228210000_daily_missions.sql', import.meta.url), 'utf8')
const fn = sql.slice(sql.indexOf('CREATE FUNCTION public.complete_task'), sql.indexOf('$function$;', sql.indexOf('CREATE FUNCTION public.complete_task')))

test('columnas: días que se repite (1..7), último día cumplida y de qué diaria es copia', () => {
    assert.match(sql, /ADD COLUMN IF NOT EXISTS repeat_days smallint\[\]/)
    assert.match(sql, /ADD COLUMN IF NOT EXISTS last_done_on date/)
    assert.match(sql, /ADD COLUMN IF NOT EXISTS repeat_of uuid REFERENCES public\.tasks\(id\) ON DELETE SET NULL/)
    assert.match(sql, /repeat_days <@ ARRAY\[1, 2, 3, 4, 5, 6, 7\]::smallint\[\]/)
})

test('complete_task recibe el día del celular, acotado a ±1 día del servidor', () => {
    assert.match(sql, /DROP FUNCTION IF EXISTS public\.complete_task\(uuid\);/)
    assert.match(fn, /CREATE FUNCTION public\.complete_task\(task_id uuid, p_today date DEFAULT NULL\)/)
    assert.match(fn, /p_today BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE \+ 1/)
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.complete_task\(uuid, date\) TO authenticated, service_role;/)
    assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.complete_task\(uuid, date\) FROM PUBLIC, anon;/)
})

test('una diaria: no se cumple un día que no toca ni dos veces el mismo día; deja una copia cumplida', () => {
    assert.match(fn, /EXTRACT\(ISODOW FROM v_today\)::smallint = ANY\(v_repeat\)/)
    assert.match(fn, /RAISE EXCEPTION 'Hoy no toca esta misión'/)
    assert.match(fn, /v_last_done >= v_today/)
    assert.match(fn, /RAISE EXCEPTION 'Ya la cumpliste hoy'/)
    assert.match(fn, /UPDATE public\.tasks SET last_done_on = v_today/)
    assert.match(fn, /INSERT INTO public\.tasks \(user_id, title, attribute, is_boss, is_completed, completed_at, repeat_of\)/)
})

test('la economía de complete_task no cambia: mismas recompensas, tope de 10 y racha', () => {
    assert.match(fn, /v_xp_gain := CASE WHEN v_is_boss THEN 50 ELSE 10 END;/)
    assert.match(fn, /v_gold_gain := CASE WHEN v_is_boss THEN 40 ELSE 10 END;/)
    assert.match(fn, /IF v_done_today >= 10 THEN/)
    assert.match(fn, /v_bonus := LEAST\(v_new_streak, 15\) \* 2;/)
    assert.match(fn, /'achievements', public\.check_achievements\(\)/)
    assert.match(fn, /SECURITY DEFINER/)
    assert.match(fn, /SET search_path TO ''/)
})

test('cerrojos: el cliente no inserta misiones cumplidas ni borra las cumplidas', () => {
    assert.match(sql, /REVOKE INSERT, UPDATE ON public\.tasks FROM anon, authenticated;/)
    assert.match(sql, /GRANT INSERT \(user_id, title, attribute, is_boss, repeat_days\) ON public\.tasks TO authenticated;/)
    assert.match(sql, /GRANT UPDATE \(title, attribute, is_boss, repeat_days\) ON public\.tasks TO authenticated;/)
    assert.match(sql, /DROP POLICY IF EXISTS "Users can manage their own tasks" ON public\.tasks;/)
    assert.match(sql, /FOR DELETE TO authenticated\s+USING \(\(SELECT auth\.uid\(\)\) = user_id AND is_completed = false\)/)
    assert.match(sql, /FOR UPDATE TO authenticated\s+USING \(\(SELECT auth\.uid\(\)\) = user_id AND is_completed = false\)\s+WITH CHECK \(\(SELECT auth\.uid\(\)\) = user_id\)/)
})
