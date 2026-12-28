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
