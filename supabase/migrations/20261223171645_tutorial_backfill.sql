-- El tutorial no se guardaba (la consulta del cliente nunca se enviaba) y volvía a
-- empezar en cada sesión. Una sola vez: deducir hasta dónde llegó cada cuenta por lo
-- que ya hizo, para que no tenga que repetir pasos.
--   regalo cobrado + objeto colocado  -> terminado (99)
--   regalo cobrado + objeto comprado  -> 5
--   regalo cobrado                    -> 4
--   alguna misión completada          -> 3
UPDATE public.profiles p
SET tutorial_step = GREATEST(p.tutorial_step, CASE
        WHEN p.welcome_gift_claimed AND EXISTS (SELECT 1 FROM public.island_items i WHERE i.user_id = p.id AND i.placed) THEN 99
        WHEN p.welcome_gift_claimed AND EXISTS (SELECT 1 FROM public.island_items i WHERE i.user_id = p.id) THEN 5
        WHEN p.welcome_gift_claimed THEN 4
        WHEN EXISTS (SELECT 1 FROM public.tasks t WHERE t.user_id = p.id AND t.is_completed) THEN 3
        ELSE 0
    END)
WHERE p.tutorial_step < 99;
