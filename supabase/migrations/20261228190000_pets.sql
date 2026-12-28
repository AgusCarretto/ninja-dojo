-- Mascotas del ninja (lib/constants/pets.ts): cosméticos del espacio "pet".
-- Se compran con buy_item (rama cosmético: van a purchased_items) y se llevan con
-- equip_item('pet', id) (equipped.pet): no hacen falta funciones nuevas.
-- Caras a propósito: son metas de varias semanas.

INSERT INTO public.shop_items (id, name, price, required_level, category, slot, season) VALUES
    ('pet_cat', 'Gatito', 1500, 4, 'cosmetic', 'pet', NULL),
    ('pet_shiba', 'Shiba', 2000, 6, 'cosmetic', 'pet', NULL),
    ('pet_fox', 'Zorrito', 2500, 8, 'cosmetic', 'pet', NULL),
    ('pet_tanuki', 'Tanuki', 3000, 10, 'cosmetic', 'pet', NULL)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price = EXCLUDED.price,
    required_level = EXCLUDED.required_level,
    category = EXCLUDED.category,
    slot = EXCLUDED.slot,
    season = EXCLUDED.season;

-- Llevar una mascota exige haberla comprado. equip_item ya lo valida, pero el cliente
-- también puede escribir equipped directo (GRANT UPDATE (equipped) a authenticated):
-- sin esto, cualquiera se pondría el Tanuki de 3000 sin pagarlo. purchased_items no es
-- editable por el cliente, así que es la fuente de verdad. Sacar la mascota (NULL) se puede.
CREATE OR REPLACE FUNCTION public.guard_equipped_pet()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_pet text := NEW.equipped ->> 'pet';
BEGIN
    IF v_pet IS NOT NULL
       AND v_pet IS DISTINCT FROM (OLD.equipped ->> 'pet')
       AND NOT (v_pet = ANY(COALESCE(NEW.purchased_items, '{}'::text[]))) THEN
        RAISE EXCEPTION 'No posees esa mascota';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.guard_equipped_pet() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_equipped_pet ON public.profiles;
CREATE TRIGGER guard_equipped_pet
    BEFORE UPDATE OF equipped ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.guard_equipped_pet();
