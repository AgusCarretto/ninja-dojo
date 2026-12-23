-- Archipiélago: los objetos se pueden colocar en la isla principal y en las islitas que
-- el dueño ya abrió por nivel. La geometría sale de lib/island/zones.ts
-- (scripts/gen/archipelago-land-sql.mjs); si se mueve una zona, regenerar esta función.

-- 1. Qué tierra está abierta para un nivel
CREATE OR REPLACE FUNCTION public.island_land_ok(px real, pz real, lvl integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT px * px + pz * pz <= 34   -- isla principal
        OR (lvl >= 4 AND (px - (-9.5)) * (px - (-9.5)) + (pz - (-6.5)) * (pz - (-6.5)) <= 3.200 * 3.200)   -- Bosque de Bambú
        OR (lvl >= 7 AND (px - (9.8)) * (px - (9.8)) + (pz - (-5.5)) * (pz - (-5.5)) <= 3.200 * 3.200)   -- Aguas Termales
        OR (lvl >= 10 AND (px - (0.5)) * (px - (0.5)) + (pz - (-13)) * (pz - (-13)) <= 3.600 * 3.600)   -- Jardín Zen
$$;

GRANT EXECUTE ON FUNCTION public.island_land_ok(real, real, integer) TO anon, authenticated, service_role;

-- 2. Reemplaza el CHECK que solo aceptaba la isla principal por un trigger que mira el nivel del dueño
CREATE OR REPLACE FUNCTION public.island_items_check_land()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_level integer;
BEGIN
    IF NOT NEW.placed THEN
        RETURN NEW;
    END IF;
    SELECT p.level INTO v_level FROM public.profiles p WHERE p.id = NEW.user_id;
    IF NOT public.island_land_ok(NEW.x, NEW.z, COALESCE(v_level, 1)) THEN
        RAISE EXCEPTION 'Ese lugar todavía no está abierto' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS island_items_land_check ON public.island_items;
CREATE TRIGGER island_items_land_check
    BEFORE INSERT OR UPDATE OF x, z, placed ON public.island_items
    FOR EACH ROW EXECUTE FUNCTION public.island_items_check_land();

ALTER TABLE public.island_items DROP CONSTRAINT IF EXISTS island_items_on_island;

-- 3. Hasta qué zona vio festejar el dueño (nivel de la última zona festejada, por cuenta)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS zones_seen integer NOT NULL DEFAULT 0;
GRANT UPDATE (zones_seen) ON public.profiles TO authenticated;
