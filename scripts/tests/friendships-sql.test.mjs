// Los regalos confían en friendships.status = 'accepted': nadie puede fabricarse un aliado
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../supabase/migrations/20261228170000_friendships_lockdown.sql', import.meta.url), 'utf8')

test('una solicitud nueva solo entra pendiente', () => {
    assert.match(sql, /CREATE POLICY "Enviar solicitud" ON public\.friendships\s+FOR INSERT TO authenticated\s+WITH CHECK \(\(SELECT auth\.uid\(\)\) = sender_id AND status = 'pending' AND receiver_id <> sender_id\)/)
})

test('solo el que recibe acepta, y no puede cambiar quiénes son', () => {
    assert.match(sql, /CREATE POLICY "Aceptar solicitud" ON public\.friendships\s+FOR UPDATE TO authenticated\s+USING \(\(SELECT auth\.uid\(\)\) = receiver_id\)\s+WITH CHECK \(\(SELECT auth\.uid\(\)\) = receiver_id AND status = 'accepted'\)/)
    assert.match(sql, /REVOKE UPDATE ON public\.friendships FROM PUBLIC, anon, authenticated;/)
    assert.match(sql, /GRANT UPDATE \(status\) ON public\.friendships TO authenticated;/)
})
