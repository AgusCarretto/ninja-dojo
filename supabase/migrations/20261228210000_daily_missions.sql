-- Misiones diarias (lib/missions/board.ts): una misión puede repetirse todos los días o
-- algunos días de la semana. Al cumplirla vuelve sola al día siguiente.
--
-- repeat_days: 1 = lunes … 7 = domingo (ISO). NULL = una sola vez (como siempre).
-- last_done_on: último día (del celular del usuario) en que se cumplió. Solo el servidor.
-- repeat_of: en la copia cumplida que deja cada día, de qué diaria es.

ALTER TABLE public.tasks
    ADD COLUMN IF NOT EXISTS repeat_days smallint[],
    ADD COLUMN IF NOT EXISTS last_done_on date,
    ADD COLUMN IF NOT EXISTS repeat_of uuid REFERENCES public.tasks(id) ON DELETE SET NULL;

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_repeat_days_valid;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_repeat_days_valid CHECK (
    repeat_days IS NULL
    OR (cardinality(repeat_days) BETWEEN 1 AND 7 AND repeat_days <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[])
);

-- el tope diario y "hechas hoy" buscan las cumplidas recientes de cada uno
CREATE INDEX IF NOT EXISTS tasks_user_done_at_idx ON public.tasks (user_id, completed_at) WHERE is_completed;

-- complete_task: igual que antes (recompensas, tope de 10 con oro, racha, logros) más
-- las diarias. Cambia la firma (suma p_today), por eso el DROP.
DROP FUNCTION IF EXISTS public.complete_task(uuid);

CREATE FUNCTION public.complete_task(task_id uuid, p_today date DEFAULT NULL)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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
    v_title text;
    v_repeat smallint[];
    v_last_done date;
    v_today date := CURRENT_DATE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'No autenticado';
    END IF;

    -- "hoy" del celular (las diarias vuelven a su medianoche), cerca del día del servidor
    IF p_today IS NOT NULL AND p_today BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 1 THEN
        v_today := p_today;
    END IF;

    SELECT t.user_id, t.attribute, t.is_boss, t.title, t.repeat_days, t.last_done_on
    INTO v_owner, v_attribute, v_is_boss, v_title, v_repeat, v_last_done
    FROM public.tasks t
    WHERE t.id = complete_task.task_id AND t.is_completed = false
    FOR UPDATE;

    IF v_owner IS NULL OR v_owner <> v_uid THEN
        RAISE EXCEPTION 'Misión no encontrada';
    END IF;

    -- Diaria: solo los días que toca y una vez por día
    IF v_repeat IS NOT NULL THEN
        IF NOT (EXTRACT(ISODOW FROM v_today)::smallint = ANY(v_repeat)) THEN
            RAISE EXCEPTION 'Hoy no toca esta misión';
        END IF;
        IF v_last_done IS NOT NULL AND v_last_done >= v_today THEN
            RAISE EXCEPTION 'Ya la cumpliste hoy';
        END IF;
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

    -- Una vez: queda cumplida. Diaria: sigue abierta (vuelve mañana) y lo cumplido de hoy
    -- queda en una copia, que es lo que cuentan el tope de oro, los logros y las estadísticas
    IF v_repeat IS NULL THEN
        UPDATE public.tasks SET is_completed = true, completed_at = now()
        WHERE id = complete_task.task_id;
    ELSE
        UPDATE public.tasks SET last_done_on = v_today
        WHERE id = complete_task.task_id;
        INSERT INTO public.tasks (user_id, title, attribute, is_boss, is_completed, completed_at, repeat_of)
        VALUES (v_uid, v_title, v_attribute, v_is_boss, true, now(), complete_task.task_id);
    END IF;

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
    v_needed := public.xp_for_level(v_level);
    WHILE v_xp >= v_needed LOOP
        v_xp := v_xp - v_needed;
        v_level := v_level + 1;
        v_needed := public.xp_for_level(v_level);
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

REVOKE EXECUTE ON FUNCTION public.complete_task(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, date) TO authenticated, service_role;

-- Cerrojos de la economía.
-- 1. El cliente solo crea misiones abiertas: hasta ahora podía insertar filas ya cumplidas
--    (is_completed, completed_at) y fabricarse logros, que dan oro.
REVOKE INSERT, UPDATE ON public.tasks FROM anon, authenticated;
REVOKE INSERT (id, is_completed, completed_at, created_at, last_done_on, repeat_of) ON public.tasks FROM anon, authenticated;
GRANT INSERT (user_id, title, attribute, is_boss, repeat_days) ON public.tasks TO authenticated;
GRANT UPDATE (title, attribute, is_boss, repeat_days) ON public.tasks TO authenticated;

-- 2. Una misión cumplida no se edita ni se borra: borrarlas reiniciaba el tope de 10
--    misiones con oro por día (complete_task cuenta las cumplidas de hoy).
DROP POLICY IF EXISTS "Users can manage their own tasks" ON public.tasks;
DROP POLICY IF EXISTS tasks_select_own ON public.tasks;
DROP POLICY IF EXISTS tasks_insert_own ON public.tasks;
DROP POLICY IF EXISTS tasks_update_open ON public.tasks;
DROP POLICY IF EXISTS tasks_delete_open ON public.tasks;

CREATE POLICY tasks_select_own ON public.tasks
    FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = user_id);

CREATE POLICY tasks_insert_own ON public.tasks
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY tasks_update_open ON public.tasks
    FOR UPDATE TO authenticated
    USING ((SELECT auth.uid()) = user_id AND is_completed = false)
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY tasks_delete_open ON public.tasks
    FOR DELETE TO authenticated
    USING ((SELECT auth.uid()) = user_id AND is_completed = false);
