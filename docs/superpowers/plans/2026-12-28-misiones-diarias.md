# Misiones diarias + Tablón — plan

**Goal:** que las misiones de hábito vuelvan solas cada día (o los días elegidos) y que la pantalla de misiones sea un tablón visual con el avance del día.

**Pedido del usuario:** "arrancá con las misiones diarias y el tablón, me gusta lo que habías dicho". Lo propuesto: misiones que se repiten (todos los días / algunos días), barra del día con el ninja y la mascota, misiones como pergaminos clavados en un tablón de madera, sello "Día completado", sección "Hechas hoy", plantillas de un toque para empezar, arreglar el color del filtro activo.

## Decisiones

- `tasks.repeat_days smallint[]` (1 = lunes … 7 = domingo, ISO). `NULL` = una sola vez.
- `tasks.last_done_on date`: último día (del usuario) en que se cumplió la diaria. Solo lo escribe el servidor.
- Al cumplir una diaria, `complete_task` **inserta una copia cumplida** (`repeat_of` = la diaria) y marca `last_done_on`. La diaria queda `is_completed = false`. Así el tope de oro (cuenta filas cumplidas de hoy), los logros y las estadísticas siguen igual.
- "Hoy" es el día local del celular: `complete_task(task_id, p_today date default null)`. El servidor acepta `p_today` solo entre `CURRENT_DATE - 1` y `CURRENT_DATE + 1` (si no, usa `CURRENT_DATE`). Un día que no toca → error "Hoy no toca esta misión". Ya cumplida hoy → "Ya la cumpliste hoy".
- Seguridad, misma migración:
  - INSERT del cliente solo en (`user_id`, `title`, `attribute`, `is_boss`, `repeat_days`). Hoy se puede insertar `is_completed`/`completed_at` y fabricarse logros con oro.
  - UPDATE del cliente en (`title`, `attribute`, `is_boss`, `repeat_days`).
  - No se borra una misión cumplida (hoy borrar las cumplidas resetea el tope de 10 por día).
- El tablón se arma en el cliente (`lib/missions/board.ts`, puro y probado) con el día local: para hoy / hechas hoy / otros días.

## Tareas

1. `lib/missions/board.ts` + `scripts/tests/missions-board.test.mjs`: `localDay`, `isoDow`, `boardFor`, `repeatLabel`, `TEMPLATES`.
2. Migración `supabase/migrations/20261228210000_daily_missions.sql` + `scripts/tests/daily-missions-sql.test.mjs`; verificación en transacción descartada contra la base.
3. UI: `TaskItem` (pergamino, `p_today`, etiqueta de repetición), `NewTaskModal` (se repite: una vez / todos los días / algunos días), `MissionBoard` (tablón, `DayProgress`, secciones, plantillas, filtro activo con color), `app/missions/page.tsx` (trae también las cumplidas de las últimas 36 h y la mascota).
4. `/demo/missions` con datos simulados para mirarlo sin cuenta.
5. Revisión de toda la rama, build, y con el OK del usuario: migración + main.

## Review focus

- Cumplir a las 23:50 y que a las 00:05 la diaria vuelva (día local, no UTC).
- Diaria de "algunos días" en un día que no toca: no aparece para hoy ni se puede cumplir.
- Borrar una diaria: las copias cumplidas quedan (historial) con `repeat_of` en NULL.
- Usuarios con misiones viejas (sin `repeat_days`): se comportan exactamente como antes.
- Tutorial: crear y completar la primera misión sigue marcando los pasos 2 y 3.
