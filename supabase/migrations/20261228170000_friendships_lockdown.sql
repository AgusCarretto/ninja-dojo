-- Amistades a prueba de trampas.
-- Los regalos (public.gift_item) solo van a aliados: friendships.status = 'accepted'.
-- Antes cualquiera podía insertar una amistad ya aceptada, y el que recibía una solicitud
-- podía cambiarle sender_id/receiver_id: así se fabricaba un "aliado" con cualquiera.
-- La app manda solicitudes con send_friend_request (SECURITY DEFINER), acepta cambiando
-- solo status y borra directo: nada de eso cambia.

DROP POLICY IF EXISTS "Enviar solicitud" ON public.friendships;
CREATE POLICY "Enviar solicitud" ON public.friendships
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT auth.uid()) = sender_id AND status = 'pending' AND receiver_id <> sender_id);

DROP POLICY IF EXISTS "Aceptar solicitud" ON public.friendships;
CREATE POLICY "Aceptar solicitud" ON public.friendships
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = receiver_id)
    WITH CHECK ((SELECT auth.uid()) = receiver_id AND status = 'accepted');

-- al actualizar solo se toca el estado (no quién manda ni quién recibe)
REVOKE UPDATE ON public.friendships FROM PUBLIC, anon, authenticated;
GRANT UPDATE (status) ON public.friendships TO authenticated;
