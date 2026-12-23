-- Subir de nivel más rápido: XP para pasar de L a L+1 = 50 + 25·L (antes 100·L).
-- Con 5–10 misiones por día el nivel 5 llega en ~1 semana. La misma fórmula está en lib/levels.ts.

-- 1. La curva
CREATE OR REPLACE FUNCTION public.xp_for_level(lvl integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$ SELECT 50 + 25 * lvl $$;

GRANT EXECUTE ON FUNCTION public.xp_for_level(integer) TO anon, authenticated, service_role;

-- 2. Último nivel festejado en el dojo (por cuenta, no por celu).
--    Se copia el nivel actual ANTES de normalizar: quien suba por la curva nueva lo ve festejado.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS level_seen integer NOT NULL DEFAULT 1;
UPDATE public.profiles SET level_seen = level;
GRANT UPDATE (level_seen) ON public.profiles TO authenticated;

-- 3. complete_task con la curva nueva (definición tomada de la base; solo cambia v_needed)
CREATE OR REPLACE FUNCTION public.complete_task(task_id uuid)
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

REVOKE EXECUTE ON FUNCTION public.complete_task(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid) TO authenticated, service_role;

-- 4. Normalización única: la XP guardada es la de dentro del nivel. Con la curva nueva
--    puede alcanzar para subir uno o más niveles: se suben ahora (nadie pierde XP).
DO $$
DECLARE
    r record;
    v_xp integer;
    v_level integer;
BEGIN
    FOR r IN SELECT id, xp, level FROM public.profiles FOR UPDATE LOOP
        v_xp := COALESCE(r.xp, 0);
        v_level := COALESCE(r.level, 1);
        WHILE v_xp >= public.xp_for_level(v_level) LOOP
            v_xp := v_xp - public.xp_for_level(v_level);
            v_level := v_level + 1;
        END LOOP;
        IF v_level <> r.level OR v_xp <> r.xp THEN
            UPDATE public.profiles SET xp = v_xp, level = v_level WHERE id = r.id;
        END IF;
    END LOOP;
END $$;
