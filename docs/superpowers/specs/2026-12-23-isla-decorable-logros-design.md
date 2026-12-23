# Isla decorable, logros y economía — diseño

Fecha: 2026-12-23 · Rama: `feat/dojo-3d`

## Por qué

El usuario quiere el circuito completo funcionando con una cuenta real:
completar tareas → ganar monedas → comprar objetos → ponerlos en la isla 3D,
con efectos, sonidos, logros y pergaminos en los muros de los vecinos.
"A la gente le convence lo visual": cada recompensa tiene que sentirse.

## Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Objetos 3D | 16 modelos low-poly procedurales (código, sin descargas), mismo estilo que la isla | Combinan con la luz y los 5 fondos; cero licencias; pocos draw calls |
| Inventario | `island_items`: cada compra es una fila; `placed=false` = guardado | Permite comprar el mismo objeto varias veces sin tabla de cantidades |
| Colocación | Validación en el cliente (zonas de `layout.ts` + `freeGround` + distancia entre objetos); el servidor solo exige estar dentro del radio | La regla fina es estética, no de seguridad |
| Edición | Pantalla completa, cámara alta; arrastre **relativo** (el dedo no tapa el objeto); imán al soltar en lugar inválido; la cámara se acerca al objeto en la mano | En celular la isla es chica y el lugar libre es difícil de acertar |
| Persistencia | Optimista: la isla cambia al instante; `update` directo con RLS + GRANT por columna (x, z, rot, placed); si falla, vuelve atrás | Sin RPC extra y sin poder cambiar un objeto por otro |
| Logros | Definiciones en tabla `achievements` (umbral + premio) y espejo visual en `lib/constants/achievements.ts`; `check_achievements()` calcula, desbloquea y paga | El servidor decide; el cliente solo celebra |
| Economía | Misión 10 oro (boss 40), bonus de racha en la primera del día (2×racha, tope 30), tope de 10 misiones con oro por día; precios de la isla 60–1200 | Antes 5 oro/misión: comprar era eterno. El tope evita farmear con tareas vacías |
| Seguridad | El cliente ya no puede escribir oro/XP/nivel/racha en `profiles` ni "descompletar" tareas (GRANT por columna) | Antes cualquier usuario podía darse oro infinito desde la consola |
| Efectos | Bus global `lib/celebrate.ts` + `<Celebrations />` en el layout; SFX sintetizados en `lib/sfx.ts` (respetan el mute) | Cualquier pantalla celebra igual, sin cargar audio extra |

## Archivos principales

- `supabase/migrations/20261223115733_island_decor_achievements_economy.sql`, `20261223120354_my_stats.sql`
- `lib/constants/decor.ts`, `lib/constants/achievements.ts`, `lib/celebrate.ts`, `lib/sfx.ts`
- `components/dojo3d/decor/*` (modelos), `components/dojo3d/IslandDecor.tsx`, `components/dojo3d/editor/*`
- `components/dojo3d/Dojo3D.tsx` (botón Decorar + HUD), `components/dojo3d/DojoScene.tsx` (cámara del editor)
- `components/dojo/DojoRoom.tsx` (guardado), `app/page.tsx` (`?decorar=1`), `app/dojo/[username]/page.tsx` (isla del vecino)
- `scripts/seed-demo-user.js` (cuenta de prueba), `scripts/smoke-test-island.js` (circuito completo en una transacción deshecha)

## Fuera de alcance (por ahora)

- Vender objetos, intercambiar con vecinos, objetos animados por eventos (ej. campana que suena al completar).
- Sincronización en vivo (Realtime) de la isla del vecino.
