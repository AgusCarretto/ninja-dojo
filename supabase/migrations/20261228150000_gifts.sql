-- Regalos entre aliados: comprarle un objeto de la isla a un aliado con tu oro.
-- Ver docs/superpowers/specs/2026-12-28-ninja-eventos-regalos-design.md (sección 3).
-- Idempotente: se puede correr más de una vez.

-- =====================================================================
-- 1. El regalo es una pieza más de la isla del que lo recibe
--    gift_from: quién lo mandó (NULL = lo compró él); gift_opened: ya vio la caja
-- =====================================================================
ALTER TABLE public.island_items ADD COLUMN IF NOT EXISTS gift_from uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.island_items ADD COLUMN IF NOT EXISTS gift_opened boolean NOT NULL DEFAULT true;

-- límite diario: cuántos mandó hoy cada uno
CREATE INDEX IF NOT EXISTS island_items_gift_from_idx ON public.island_items (gift_from, created_at) WHERE gift_from IS NOT NULL;

-- abrir la caja: el dueño cambia solo esta columna (la política "se mueven por su dueno" lo limita a sus filas)
GRANT UPDATE (gift_opened) ON public.island_items TO authenticated;

-- =====================================================================
-- 2. gift_item: mismas reglas que buy_item (nivel y oro del que regala, temporada,
--    isla del otro no llena) + solo a aliados + hasta 5 por día (UTC−3)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.gift_item(p_item_id text, p_to uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_price integer;
    v_required_level integer;
    v_category text;
    v_season text;
    v_gold integer;
    v_level integer;
    v_count integer;
    v_sent integer;
    v_day_start timestamptz;
    v_new_id uuid;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado';
    END IF;

    IF p_to IS NULL OR p_to = v_uid THEN
        RAISE EXCEPTION 'Elegí a un aliado';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.friendships f
        WHERE f.status = 'accepted'
          AND ((f.sender_id = v_uid AND f.receiver_id = p_to) OR (f.sender_id = p_to AND f.receiver_id = v_uid))
    ) THEN
        RAISE EXCEPTION 'Solo podés regalarle a tus aliados';
    END IF;

    SELECT s.price, s.required_level, s.category, s.season
    INTO v_price, v_required_level, v_category, v_season
    FROM public.shop_items s
    WHERE s.id = p_item_id;

    IF v_price IS NULL OR v_category <> 'decor' THEN
        RAISE EXCEPTION 'Ese objeto no se puede regalar';
    END IF;

    IF v_season IS NOT NULL AND NOT public.season_active(v_season) THEN
        RAISE EXCEPTION 'Este objeto es de un evento que ya terminó';
    END IF;

    -- FOR UPDATE de los dos perfiles, siempre en el mismo orden (sin bloqueos cruzados):
    -- dos regalos a la vez no gastan el mismo oro ni pasan la isla de 40
    PERFORM 1 FROM public.profiles p WHERE p.id IN (v_uid, p_to) ORDER BY p.id FOR UPDATE;

    SELECT p.gold, p.level INTO v_gold, v_level FROM public.profiles p WHERE p.id = v_uid;

    IF v_level < v_required_level THEN
        RAISE EXCEPTION 'Nivel insuficiente';
    END IF;

    IF v_gold < v_price THEN
        RAISE EXCEPTION 'Oro insuficiente';
    END IF;

    v_day_start := (date_trunc('day', (now() AT TIME ZONE 'UTC') - interval '3 hours') + interval '3 hours') AT TIME ZONE 'UTC';
    SELECT count(*) INTO v_sent FROM public.island_items i
    WHERE i.gift_from = v_uid AND i.created_at >= v_day_start;
    IF v_sent >= 5 THEN
        RAISE EXCEPTION 'Ya mandaste 5 regalos hoy. Mañana podés mandar más.';
    END IF;

    SELECT count(*) INTO v_count FROM public.island_items i WHERE i.user_id = p_to;
    IF v_count >= 40 THEN
        RAISE EXCEPTION 'La isla de tu aliado está llena';
    END IF;

    UPDATE public.profiles SET gold = gold - v_price WHERE id = v_uid;

    INSERT INTO public.island_items (user_id, item_id, gift_from, gift_opened)
    VALUES (p_to, p_item_id, v_uid, false)
    RETURNING id INTO v_new_id;

    RETURN json_build_object(
        'success', true,
        'island_item_id', v_new_id,
        'gold', v_gold - v_price
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.gift_item(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_item(text, uuid) TO authenticated, service_role;
