-- Isla progresiva: mejor racha, estado calculado de la isla, tutorial y regalo de bienvenida.
-- Todo es aditivo. Todos arrancan de 0 (best_streak = 0, tutorial_step = 0): decisión del usuario.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS best_streak integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS tutorial_step integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS welcome_gift_claimed boolean NOT NULL DEFAULT false;

-- La mejor racha nunca baja: se actualiza sola cada vez que cambia la racha.
CREATE OR REPLACE FUNCTION public.track_best_streak()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.best_streak := GREATEST(OLD.best_streak, NEW.streak_count);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_track_best_streak ON public.profiles;
CREATE TRIGGER profiles_track_best_streak
    BEFORE UPDATE OF streak_count ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.track_best_streak();

REVOKE ALL ON FUNCTION public.track_best_streak() FROM PUBLIC, anon, authenticated;

-- Estado de la isla de cualquier usuario. Devuelve sólo valores calculados:
-- no expone escudos ni la fecha de última actividad.
-- La racha efectiva es 0 si pasó más de un día sin actividad; un escudo cubre como máximo un día.
CREATE OR REPLACE FUNCTION public.get_island_state(p_user uuid)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_level integer;
    v_best integer;
    v_streak integer;
    v_last date;
    v_shields integer;
    v_effective integer;
BEGIN
    SELECT p.level, p.best_streak, p.streak_count, p.last_active_date, p.streak_shields
    INTO v_level, v_best, v_streak, v_last, v_shields
    FROM public.profiles p
    WHERE p.id = p_user;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF v_last IS NOT NULL AND v_last >= CURRENT_DATE - 1 THEN
        v_effective := v_streak;
    ELSIF v_last = CURRENT_DATE - 2 AND v_shields > 0 THEN
        v_effective := v_streak;
    ELSE
        v_effective := 0;
    END IF;

    RETURN json_build_object(
        'level', v_level,
        'best_streak', GREATEST(v_best, v_effective),
        'effective_streak', v_effective,
        'has_completed_task', EXISTS (
            SELECT 1 FROM public.tasks t WHERE t.user_id = p_user AND t.is_completed
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_island_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_island_state(uuid) TO anon, authenticated, service_role;

-- Regalo de bienvenida (paso del tutorial): 100 de oro, una sola vez por usuario.
CREATE OR REPLACE FUNCTION public.claim_welcome_gift()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_claimed boolean;
    v_gold integer;
BEGIN
    IF v_uid IS NULL THEN
        RETURN json_build_object('granted', false, 'gold', 0);
    END IF;

    SELECT p.welcome_gift_claimed, p.gold INTO v_claimed, v_gold
    FROM public.profiles p WHERE p.id = v_uid
    FOR UPDATE;

    IF NOT FOUND OR v_claimed THEN
        RETURN json_build_object('granted', false, 'gold', COALESCE(v_gold, 0));
    END IF;

    UPDATE public.profiles
    SET gold = gold + 100, welcome_gift_claimed = true
    WHERE id = v_uid
    RETURNING gold INTO v_gold;

    RETURN json_build_object('granted', true, 'gold', v_gold);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_welcome_gift() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_welcome_gift() TO authenticated, service_role;

-- El dueño puede guardar en qué paso del tutorial va (dato inofensivo).
GRANT UPDATE (tutorial_step) ON public.profiles TO authenticated;
