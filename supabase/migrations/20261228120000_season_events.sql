-- Eventos de temporada: objetos que solo se compran mientras dura su evento.
-- Ver docs/superpowers/specs/2026-12-28-ninja-eventos-regalos-design.md (sección 2).
-- Las fechas tienen que coincidir con lib/events/seasons.ts (scripts/tests/season-sql.test.mjs).
-- Idempotente: se puede correr más de una vez.

-- =====================================================================
-- 1. Temporada de cada objeto (NULL = se vende siempre)
-- =====================================================================
ALTER TABLE public.shop_items ADD COLUMN IF NOT EXISTS season text;
ALTER TABLE public.shop_items DROP CONSTRAINT IF EXISTS shop_items_season_check;
ALTER TABLE public.shop_items ADD CONSTRAINT shop_items_season_check
    CHECK (season IS NULL OR season IN ('new_year', 'summer', 'autumn', 'winter', 'spring'));

-- =====================================================================
-- 2. ¿Está activa la temporada? Día de calendario en UTC−3 (Uruguay/Argentina, sin horario de verano)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.season_active(p_season text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
    SELECT CASE p_season
        WHEN 'new_year' THEN d.md >= 1228 OR d.md <= 106
        WHEN 'summer' THEN d.md >= 1221 OR d.md <= 320
        WHEN 'autumn' THEN d.md BETWEEN 321 AND 620
        WHEN 'winter' THEN d.md BETWEEN 621 AND 920
        WHEN 'spring' THEN d.md BETWEEN 921 AND 1220
        ELSE false
    END
    FROM (
        SELECT extract(month FROM t)::int * 100 + extract(day FROM t)::int AS md
        FROM (SELECT (now() AT TIME ZONE 'UTC') - interval '3 hours' AS t) AS s
    ) AS d;
$function$;

-- =====================================================================
-- 3. Los cinco objetos de evento (lib/constants/decor.ts)
-- =====================================================================
INSERT INTO public.shop_items (id, name, price, required_level, category, slot, season) VALUES
    ('decor_kadomatsu', 'Kadomatsu', 240, 1, 'decor', NULL, 'new_year'),
    ('decor_furin', 'Fūrin', 160, 1, 'decor', NULL, 'summer'),
    ('decor_momiji', 'Arce Momiji', 300, 1, 'decor', NULL, 'autumn'),
    ('decor_snowman', 'Muñeco de Nieve', 200, 1, 'decor', NULL, 'winter'),
    ('decor_hanami', 'Manta de Hanami', 260, 1, 'decor', NULL, 'spring')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price = EXCLUDED.price,
    required_level = EXCLUDED.required_level,
    category = EXCLUDED.category,
    slot = EXCLUDED.slot,
    season = EXCLUDED.season;

-- =====================================================================
-- 4. buy_item: igual que antes + chequeo de temporada
-- =====================================================================
CREATE OR REPLACE FUNCTION public.buy_item(item_id text)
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
    v_purchased text[];
    v_shields integer;
    v_count integer;
    v_new_id uuid;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado';
    END IF;

    SELECT s.price, s.required_level, s.category, s.season
    INTO v_price, v_required_level, v_category, v_season
    FROM public.shop_items s
    WHERE s.id = buy_item.item_id;

    IF v_price IS NULL THEN
        RAISE EXCEPTION 'Ítem inexistente';
    END IF;

    -- objeto de evento: solo mientras dura su temporada
    IF v_season IS NOT NULL AND NOT public.season_active(v_season) THEN
        RAISE EXCEPTION 'Este objeto es de un evento que ya terminó';
    END IF;

    -- FOR UPDATE: dos compras simultáneas no pueden gastar el mismo oro
    SELECT p.gold, p.level, p.purchased_items, p.streak_shields
    INTO v_gold, v_level, v_purchased, v_shields
    FROM public.profiles p
    WHERE p.id = v_uid
    FOR UPDATE;

    IF v_level < v_required_level THEN
        RAISE EXCEPTION 'Nivel insuficiente';
    END IF;

    IF v_gold < v_price THEN
        RAISE EXCEPTION 'Oro insuficiente';
    END IF;

    IF v_category = 'consumable' THEN
        IF v_shields >= 1 THEN
            RAISE EXCEPTION 'Ya tienes un amuleto activo';
        END IF;

        UPDATE public.profiles
        SET gold = gold - v_price, streak_shields = streak_shields + 1
        WHERE id = v_uid;
    ELSIF v_category = 'decor' THEN
        SELECT count(*) INTO v_count FROM public.island_items i WHERE i.user_id = v_uid;
        IF v_count >= 40 THEN
            RAISE EXCEPTION 'Tu isla está llena (máximo 40 objetos)';
        END IF;

        UPDATE public.profiles SET gold = gold - v_price WHERE id = v_uid;

        INSERT INTO public.island_items (user_id, item_id)
        VALUES (v_uid, buy_item.item_id)
        RETURNING id INTO v_new_id;
    ELSE
        IF buy_item.item_id = ANY(v_purchased) THEN
            RAISE EXCEPTION 'Ya posees este objeto';
        END IF;

        UPDATE public.profiles
        SET gold = gold - v_price, purchased_items = array_append(purchased_items, buy_item.item_id)
        WHERE id = v_uid;
    END IF;

    RETURN json_build_object(
        'success', true,
        'island_item_id', v_new_id,
        'gold', v_gold - v_price,
        'achievements', public.check_achievements()
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.buy_item(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buy_item(text) TO authenticated, service_role;
