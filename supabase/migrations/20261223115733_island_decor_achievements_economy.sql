-- Isla decorable + logros + economía.
-- Ver docs/superpowers/specs/2026-12-23-isla-decorable-logros-design.md
-- Idempotente: se puede correr más de una vez.

-- =====================================================================
-- 1. Catálogo: categoría 'decor' y filas que faltaban
-- =====================================================================
ALTER TABLE public.shop_items DROP CONSTRAINT IF EXISTS shop_items_category_check;
ALTER TABLE public.shop_items ADD CONSTRAINT shop_items_category_check
    CHECK (category IN ('cosmetic', 'consumable', 'decor'));

INSERT INTO public.shop_items (id, name, price, required_level, category, slot) VALUES
    -- fondos y colores de fuego que estaban en la tienda pero no en esta tabla (no se podían comprar)
    ('bg_starry_night', 'Noche Estrellada', 200, 2, 'cosmetic', 'background'),
    ('bg_dawn_mist', 'Niebla del Alba', 600, 6, 'cosmetic', 'background'),
    ('fire_emerald', 'Llama Esmeralda', 500, 3, 'cosmetic', 'flame'),
    ('fire_sakura', 'Llama Sakura', 700, 5, 'cosmetic', 'flame'),
    ('fire_shadow', 'Llama de las Sombras', 1200, 8, 'cosmetic', 'flame'),
    -- objetos 3D para la isla (lib/constants/decor.ts)
    ('decor_paper_lantern', 'Farol Chōchin', 60, 1, 'decor', NULL),
    ('decor_stone_lantern', 'Tōrō de Piedra', 80, 1, 'decor', NULL),
    ('decor_bonsai', 'Bonsái Ancestral', 100, 1, 'decor', NULL),
    ('decor_dummy', 'Muñeco de Entrenamiento', 120, 2, 'decor', NULL),
    ('decor_maneki', 'Gato de la Fortuna', 180, 2, 'decor', NULL),
    ('decor_sakura', 'Cerezo Joven', 220, 2, 'decor', NULL),
    ('decor_zen', 'Jardín Zen', 260, 3, 'decor', NULL),
    ('decor_kitsune', 'Estatua Kitsune', 300, 3, 'decor', NULL),
    ('decor_shishi', 'Fuente Shishi-odoshi', 340, 3, 'decor', NULL),
    ('decor_weapon_rack', 'Armero de Katanas', 400, 4, 'decor', NULL),
    ('decor_koinobori', 'Koinobori', 420, 4, 'decor', NULL),
    ('decor_bell', 'Campana del Templo', 480, 4, 'decor', NULL),
    ('decor_gong', 'Gong de Bronce', 520, 5, 'decor', NULL),
    ('decor_torii_mini', 'Torii de Ofrendas', 560, 5, 'decor', NULL),
    ('decor_chest', 'Cofre del Tesoro', 650, 5, 'decor', NULL),
    ('decor_dragon', 'Estatua del Dragón', 1200, 8, 'decor', NULL)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price = EXCLUDED.price,
    required_level = EXCLUDED.required_level,
    category = EXCLUDED.category,
    slot = EXCLUDED.slot;

-- =====================================================================
-- 2. Objetos de la isla (cada compra = una pieza; placed=false = guardada)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.island_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    item_id text NOT NULL REFERENCES public.shop_items(id),
    x real NOT NULL DEFAULT 0,
    z real NOT NULL DEFAULT 0,
    rot real NOT NULL DEFAULT 0,
    placed boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT island_items_on_island CHECK (x * x + z * z <= 34)
);

CREATE INDEX IF NOT EXISTS island_items_user_id_idx ON public.island_items (user_id);

ALTER TABLE public.island_items ENABLE ROW LEVEL SECURITY;

-- Las piezas colocadas se ven en el dojo público; las guardadas solo las ve su dueño.
DROP POLICY IF EXISTS "island_items visibles" ON public.island_items;
CREATE POLICY "island_items visibles"
    ON public.island_items FOR SELECT
    TO anon, authenticated
    USING (placed OR (SELECT auth.uid()) = user_id);

-- El dueño solo puede moverlas, rotarlas, colocarlas o guardarlas (ver GRANT por columna).
-- Comprarlas pasa por buy_item().
DROP POLICY IF EXISTS "island_items se mueven por su dueno" ON public.island_items;
CREATE POLICY "island_items se mueven por su dueno"
    ON public.island_items FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);

REVOKE ALL ON public.island_items FROM anon, authenticated;
GRANT SELECT ON public.island_items TO anon, authenticated;
GRANT UPDATE (x, z, rot, placed) ON public.island_items TO authenticated;
GRANT ALL ON public.island_items TO service_role;

-- =====================================================================
-- 3. Logros
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.achievements (
    id text PRIMARY KEY,
    metric text NOT NULL,
    threshold integer NOT NULL,
    reward_gold integer NOT NULL DEFAULT 0,
    sort integer NOT NULL DEFAULT 0
);

ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "achievements son publicos" ON public.achievements;
CREATE POLICY "achievements son publicos"
    ON public.achievements FOR SELECT
    TO anon, authenticated
    USING (true);
REVOKE ALL ON public.achievements FROM anon, authenticated;
GRANT SELECT ON public.achievements TO anon, authenticated;
GRANT ALL ON public.achievements TO service_role;

-- Mismo orden e ids que lib/constants/achievements.ts
INSERT INTO public.achievements (id, metric, threshold, reward_gold, sort) VALUES
    ('first_mission', 'tasks', 1, 20, 1),
    ('missions_10', 'tasks', 10, 60, 2),
    ('missions_50', 'tasks', 50, 200, 3),
    ('missions_100', 'tasks', 100, 400, 4),
    ('first_boss', 'bosses', 1, 50, 5),
    ('bosses_10', 'bosses', 10, 250, 6),
    ('streak_3', 'streak', 3, 30, 7),
    ('streak_7', 'streak', 7, 100, 8),
    ('streak_30', 'streak', 30, 500, 9),
    ('level_5', 'level', 5, 100, 10),
    ('level_10', 'level', 10, 300, 11),
    ('first_decor', 'placed', 1, 20, 12),
    ('decor_5', 'placed', 5, 80, 13),
    ('collector_10', 'owned', 10, 200, 14),
    ('dragon', 'dragon', 1, 300, 15),
    ('first_scroll', 'scrolls', 1, 20, 16),
    ('scrolls_10', 'scrolls', 10, 100, 17),
    ('friends_3', 'friends', 3, 100, 18),
    ('honored_5', 'honors', 5, 100, 19)
ON CONFLICT (id) DO UPDATE SET
    metric = EXCLUDED.metric,
    threshold = EXCLUDED.threshold,
    reward_gold = EXCLUDED.reward_gold,
    sort = EXCLUDED.sort;

CREATE TABLE IF NOT EXISTS public.user_achievements (
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    achievement_id text NOT NULL REFERENCES public.achievements(id),
    unlocked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, achievement_id)
);

ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
-- Públicos: se muestran en el dojo de cada uno. Solo se escriben desde check_achievements().
DROP POLICY IF EXISTS "user_achievements son publicos" ON public.user_achievements;
CREATE POLICY "user_achievements son publicos"
    ON public.user_achievements FOR SELECT
    TO anon, authenticated
    USING (true);
REVOKE ALL ON public.user_achievements FROM anon, authenticated;
GRANT SELECT ON public.user_achievements TO anon, authenticated;
GRANT ALL ON public.user_achievements TO service_role;

-- Calcula las estadísticas del usuario, desbloquea lo que corresponda, paga el oro
-- y devuelve solo lo nuevo: [{ "id": "...", "reward": 20 }, ...]
CREATE OR REPLACE FUNCTION public.check_achievements()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_tasks integer; v_bosses integer; v_streak integer; v_level integer;
    v_placed integer; v_owned integer; v_dragon integer;
    v_scrolls integer; v_friends integer; v_honors integer;
    v_new json;
    v_reward integer;
BEGIN
    IF v_uid IS NULL THEN
        RETURN '[]'::json;
    END IF;

    SELECT count(*) FILTER (WHERE t.is_completed), count(*) FILTER (WHERE t.is_completed AND t.is_boss)
    INTO v_tasks, v_bosses
    FROM public.tasks t WHERE t.user_id = v_uid;

    SELECT p.streak_count, p.level INTO v_streak, v_level
    FROM public.profiles p WHERE p.id = v_uid;

    SELECT count(*) FILTER (WHERE i.placed), count(*), count(*) FILTER (WHERE i.item_id = 'decor_dragon')
    INTO v_placed, v_owned, v_dragon
    FROM public.island_items i WHERE i.user_id = v_uid;

    SELECT count(*) INTO v_scrolls
    FROM public.scrolls s WHERE s.sender_id = v_uid AND s.receiver_id <> v_uid;

    SELECT count(*) INTO v_friends
    FROM public.friendships f
    WHERE f.status = 'accepted' AND (f.sender_id = v_uid OR f.receiver_id = v_uid);

    SELECT count(*) INTO v_honors FROM public.honors h WHERE h.receiver_id = v_uid;

    WITH stats(metric, val) AS (
        VALUES ('tasks', v_tasks), ('bosses', v_bosses), ('streak', coalesce(v_streak, 0)),
               ('level', coalesce(v_level, 1)), ('placed', v_placed), ('owned', v_owned),
               ('dragon', v_dragon), ('scrolls', v_scrolls), ('friends', v_friends), ('honors', v_honors)
    ),
    earned AS (
        INSERT INTO public.user_achievements (user_id, achievement_id)
        SELECT v_uid, a.id
        FROM public.achievements a
        JOIN stats s ON s.metric = a.metric
        WHERE s.val >= a.threshold
        ON CONFLICT DO NOTHING
        RETURNING achievement_id
    )
    SELECT coalesce(json_agg(json_build_object('id', a.id, 'reward', a.reward_gold) ORDER BY a.sort), '[]'::json),
           coalesce(sum(a.reward_gold), 0)
    INTO v_new, v_reward
    FROM earned e JOIN public.achievements a ON a.id = e.achievement_id;

    IF v_reward > 0 THEN
        UPDATE public.profiles SET gold = gold + v_reward WHERE id = v_uid;
    END IF;

    RETURN v_new;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.check_achievements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_achievements() TO authenticated, service_role;

-- =====================================================================
-- 4. complete_task: más oro, bonus diario por racha, tope diario y resultado detallado
-- =====================================================================
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at timestamptz;

-- Cambia el tipo de retorno (void -> json): hace falta el DROP.
DROP FUNCTION IF EXISTS public.complete_task(uuid);

CREATE FUNCTION public.complete_task(task_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_owner uuid;
    v_attribute text;
    v_is_boss boolean;
    v_xp_gain integer;
    v_gold_gain integer;
    v_bonus integer := 0;
    v_done_today integer;
    v_capped boolean := false;
    v_xp integer;
    v_level integer;
    v_old_level integer;
    v_needed integer;
    v_streak integer;
    v_last date;
    v_new_streak integer;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado';
    END IF;

    SELECT t.user_id, t.attribute, t.is_boss
    INTO v_owner, v_attribute, v_is_boss
    FROM public.tasks t
    WHERE t.id = complete_task.task_id AND t.is_completed = false
    FOR UPDATE;

    IF v_owner IS NULL OR v_owner <> v_uid THEN
        RAISE EXCEPTION 'Misión no encontrada';
    END IF;

    -- Normal: 10 XP y 10 de oro. Boss: 50 XP y 40 de oro.
    v_xp_gain := CASE WHEN v_is_boss THEN 50 ELSE 10 END;
    v_gold_gain := CASE WHEN v_is_boss THEN 40 ELSE 10 END;

    -- Tope: solo las primeras 10 misiones del día dan oro (la XP sigue)
    SELECT count(*) INTO v_done_today
    FROM public.tasks t
    WHERE t.user_id = v_uid AND t.is_completed AND t.completed_at >= CURRENT_DATE;
    IF v_done_today >= 10 THEN
        v_gold_gain := 0;
        v_capped := true;
    END IF;

    UPDATE public.tasks SET is_completed = true, completed_at = now()
    WHERE id = complete_task.task_id;

    SELECT p.xp, p.level, p.streak_count, p.last_active_date
    INTO v_xp, v_level, v_streak, v_last
    FROM public.profiles p WHERE p.id = v_uid
    FOR UPDATE;

    v_old_level := v_level;

    IF v_last = CURRENT_DATE THEN
        v_new_streak := v_streak;
    ELSIF v_last = CURRENT_DATE - 1 THEN
        v_new_streak := v_streak + 1;
    ELSE
        v_new_streak := 1;
    END IF;

    -- Primera misión del día: bonus por racha (2 de oro por día, hasta 30)
    IF v_last IS DISTINCT FROM CURRENT_DATE THEN
        v_bonus := LEAST(v_new_streak, 15) * 2;
    END IF;

    v_xp := v_xp + v_xp_gain;
    v_needed := v_level * 100;
    WHILE v_xp >= v_needed LOOP
        v_xp := v_xp - v_needed;
        v_level := v_level + 1;
        v_needed := v_level * 100;
    END LOOP;

    UPDATE public.profiles
    SET xp = v_xp,
        level = v_level,
        streak_count = v_new_streak,
        last_active_date = CURRENT_DATE,
        gold = gold + v_gold_gain + v_bonus,
        str_points = str_points + (CASE WHEN v_attribute = 'STR' THEN v_xp_gain ELSE 0 END),
        int_points = int_points + (CASE WHEN v_attribute = 'INT' THEN v_xp_gain ELSE 0 END),
        dex_points = dex_points + (CASE WHEN v_attribute = 'DEX' THEN v_xp_gain ELSE 0 END),
        wis_points = wis_points + (CASE WHEN v_attribute = 'WIS' THEN v_xp_gain ELSE 0 END),
        cha_points = cha_points + (CASE WHEN v_attribute = 'CHA' THEN v_xp_gain ELSE 0 END)
    WHERE id = v_uid;

    RETURN json_build_object(
        'xp', v_xp_gain,
        'gold', v_gold_gain,
        'streak_bonus', v_bonus,
        'capped', v_capped,
        'level', v_level,
        'leveled_up', v_level > v_old_level,
        'streak', v_new_streak,
        'streak_up', v_last IS DISTINCT FROM CURRENT_DATE,
        'achievements', public.check_achievements()
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.complete_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid) TO authenticated, service_role;

-- =====================================================================
-- 5. buy_item: los objetos de la isla se pueden comprar varias veces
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

    SELECT s.price, s.required_level, s.category
    INTO v_price, v_required_level, v_category
    FROM public.shop_items s
    WHERE s.id = buy_item.item_id;

    IF v_price IS NULL THEN
        RAISE EXCEPTION 'Ítem inexistente';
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

-- =====================================================================
-- 6. Cerrar atajos de la economía
-- =====================================================================
-- El oro, la XP, el nivel y la racha solo los cambian las funciones del servidor.
-- Desde el cliente solo se edita lo cosmético (equipped: título equipado, etc.).
REVOKE INSERT, UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (username, full_name, avatar_url, equipped, updated_at) ON public.profiles TO authenticated;

-- Una misión completada no se puede "descompletar" para cobrarla de nuevo.
REVOKE UPDATE ON public.tasks FROM anon, authenticated;
GRANT UPDATE (title, attribute, is_boss) ON public.tasks TO authenticated;

-- Pergaminos: largo razonable (NOT VALID: no revisa los viejos)
ALTER TABLE public.scrolls DROP CONSTRAINT IF EXISTS scrolls_message_len;
ALTER TABLE public.scrolls ADD CONSTRAINT scrolls_message_len
    CHECK (char_length(message) BETWEEN 1 AND 280) NOT VALID;
