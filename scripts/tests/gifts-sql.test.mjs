// La migración de regalos repite las reglas de lib/gifts.ts y de buy_item
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GIFTS_PER_DAY } from '../../lib/gifts.ts'

const sql = readFileSync(new URL('../../supabase/migrations/20261228150000_gifts.sql', import.meta.url), 'utf8')
const fn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.gift_item'))

test('columnas del regalo y permiso solo para abrirlo', () => {
    assert.match(sql, /ADD COLUMN IF NOT EXISTS gift_from uuid REFERENCES public\.profiles\(id\) ON DELETE SET NULL/)
    assert.match(sql, /ADD COLUMN IF NOT EXISTS gift_opened boolean NOT NULL DEFAULT true/)
    assert.match(sql, /GRANT UPDATE \(gift_opened\) ON public\.island_items TO authenticated;/)
})

test('gift_item: mismas reglas que comprar, más aliados y límite diario', () => {
    assert.match(fn, /SECURITY DEFINER/)
    assert.match(fn, /SET search_path = ''/)
    assert.match(fn, /auth\.uid\(\)/)
    assert.match(fn, /f\.status = 'accepted'/)
    assert.match(fn, /v_category <> 'decor'/)
    assert.match(fn, /NOT public\.season_active\(v_season\)/)
    assert.match(fn, /Nivel insuficiente/)
    assert.match(fn, /Oro insuficiente/)
    assert.match(fn, /v_count >= 40/)
    assert.match(fn, new RegExp(`v_sent >= ${GIFTS_PER_DAY}`))
    assert.match(fn, /interval '3 hours'/)
    assert.match(fn, /FOR UPDATE/)
    assert.match(fn, /gift_opened\)\s*VALUES \(p_to, p_item_id, v_uid, false\)/)
})

test('permisos de gift_item', () => {
    assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.gift_item\(text, uuid\) FROM PUBLIC, anon;/)
    assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.gift_item\(text, uuid\) TO authenticated, service_role;/)
})
