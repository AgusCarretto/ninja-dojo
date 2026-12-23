-- Estadísticas del usuario para las barras de progreso de los logros.
-- SECURITY INVOKER: corre con los permisos del usuario y RLS filtra solo lo suyo
-- (tareas, objetos de isla, amistades y honores propios; pergaminos son públicos).
CREATE OR REPLACE FUNCTION public.get_my_stats()
RETURNS json
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT json_build_object(
        'tasks', (SELECT count(*) FROM public.tasks t WHERE t.user_id = auth.uid() AND t.is_completed),
        'bosses', (SELECT count(*) FROM public.tasks t WHERE t.user_id = auth.uid() AND t.is_completed AND t.is_boss),
        'streak', (SELECT coalesce(p.streak_count, 0) FROM public.profiles p WHERE p.id = auth.uid()),
        'level', (SELECT coalesce(p.level, 1) FROM public.profiles p WHERE p.id = auth.uid()),
        'placed', (SELECT count(*) FROM public.island_items i WHERE i.user_id = auth.uid() AND i.placed),
        'owned', (SELECT count(*) FROM public.island_items i WHERE i.user_id = auth.uid()),
        'dragon', (SELECT count(*) FROM public.island_items i WHERE i.user_id = auth.uid() AND i.item_id = 'decor_dragon'),
        'scrolls', (SELECT count(*) FROM public.scrolls s WHERE s.sender_id = auth.uid() AND s.receiver_id <> auth.uid()),
        'friends', (SELECT count(*) FROM public.friendships f WHERE f.status = 'accepted' AND (f.sender_id = auth.uid() OR f.receiver_id = auth.uid())),
        'honors', (SELECT count(*) FROM public.honors h WHERE h.receiver_id = auth.uid())
    );
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_stats() TO authenticated, service_role;
