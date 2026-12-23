# Archipiélago Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que subir de nivel abra islitas nuevas unidas por puentes, con una escena de desbloqueo al llegar al dojo, cámara libre (paneo + pellizco + botón 🔥), decoración en todas las islas abiertas y una curva de XP más rápida.

**Architecture:** La lógica nueva vive en módulos puros y testeados (`lib/levels.ts`, `lib/island/zones.ts`, `components/dojo3d/camera-math.ts`). El servidor guarda qué nivel y qué zonas ya festejó cada cuenta (`profiles.level_seen`, `profiles.zones_seen`), así el orden "nivel → zona → piezas" se decide con props desde el render del servidor, sin depender de localStorage. Las islitas se arman como la isla principal (geometría fusionada en `StaticBatch`, sin luces propias), con su superficie de pasto en y = 0 para que el editor siga usando el mismo plano.

**Tech Stack:** Next 16.3 (Turbopack), React 19 + React Compiler lint, three 0.188, @react-three/fiber 9, drei, Supabase (Postgres + RLS), node:test con type stripping.

**Spec:** `docs/superpowers/specs/2026-12-23-archipielago-design.md`

## Global Constraints

- Zonas: 🎋 Bosque de Bambú nivel 4, ♨️ Aguas Termales nivel 7, 🪷 Jardín Zen nivel 10. Datos en tabla (sumar zonas = sumar filas).
- Curva: XP para pasar de L a L+1 = `50 + 25·L` (antes `100·L`). Un solo lugar en TS y una función SQL.
- Cartel de zona bloqueada: `🔒 Nivel N · <nombre>`. Cartel de desbloqueo: `¡Nueva zona: <nombre>!`.
- Aviso en Misiones al subir de nivel: `¡Nivel N! Volvé al dojo a ver qué cambió`.
- Orden al llegar al dojo propio: festejo de nivel → zonas nuevas (una tras otra, por nivel) → piezas que caen.
- Visitas a otro dojo: se ve el archipiélago según el nivel del dueño, sin escenas y sin escribir nada.
- Si falla la carga del perfil o del progreso: no se festeja ni se marca nada.
- React Compiler: sin setState sincrónico en efectos, sin `Math.random` en render (usar `makeRandom`), no mutar valores de `useMemo` en `useFrame`, sin efectos dentro de updaters.
- three/R3F: sin luces dentro de piezas (solo emisivo), sin líneas `precision` en shaders.
- Presupuesto: isla llena hoy ~102 draw calls; con las 3 zonas abiertas no más de ~130; zona bloqueada ≤ 3 draw calls.
- Archivos con CRLF/LF mezclados: editar preservando el final de línea del archivo.
- Migraciones: `npx supabase migration new <nombre>` y `node --env-file=.env.local scripts/apply-migration.js <archivo>`; la base es compartida con producción. Smoke tests en transacción con ROLLBACK.
- Tests: `node --test "scripts/tests/*.test.mjs"` (glob, no directorio); los módulos testeados no usan el alias `@/`.
- Lint: `npx eslint .` tiene 3 errores previos (LevelUpModal.tsx, NewTaskModal.tsx:30, StreakFlame.tsx:19); no sumar nuevos. Si LevelUpModal se reescribe y su error desaparece, mejor.
- No push a `main` sin OK del dueño (push = producción).

## Review Focus

1. **Arrastrar para mover la cámara se come los toques** en el fuego, el ninja, los lugares vacíos y las islas bloqueadas. Un toque (< 8 px de movimiento) tiene que seguir funcionando; un arrastre no debe disparar el toque. Test: `isTap` en Task 5.
2. **Varias zonas pendientes a la vez** (usuario que la normalización lleva a nivel 10): se muestran todas en orden, cada una una vez, se pueden saltar con un toque, y las piezas esperan. Test: `pendingZones` ordena y filtra en Task 3.
3. **Falla la carga del perfil** (`zonesSeen`/`levelSeen` = null): no hay escena, no se escribe nada, el archipiélago se ve igual. Test: `pendingZones(level, null)` → `[]` en Task 3.
4. **Arrastrar un objeto entre islas**: sobre el agua/vacío, un puente o una isla bloqueada no queda inválido; el imán lo lleva a tierra abierta; el servidor rechaza tierra bloqueada y acepta lo que ya estaba colocado en la isla principal. Tests: `landAt` en Task 3, trigger en Task 4, verificación en Task 7.
5. **Volver al dojo con el botón Atrás** después de completar una misión: el dueño dijo que vio piezas "ya puestas". Reproducir en producción con el dueño (Atrás del navegador vs. barra de abajo); si Atrás muestra el Inicio viejo del caché, refrescar al restaurar. Checklist en Task 9.

---

### Task 1: Curva de XP más rápida

**Files:**
- Create: `lib/levels.ts`, `scripts/tests/levels.test.mjs`
- Create: `supabase/migrations/<ts>_faster_levels.sql` (vía `npx supabase migration new faster_levels`)
- Create: `scripts/smoke-test-archipelago.js`
- Modify: `components/ui/TopUserBar.tsx:36`, `components/dojo/LevelProgress.tsx:12`, `app/social/page.tsx:338`, y cualquier otro `level * 100` (incluida la lógica falsa de `/demo` si la tiene: `grep -rn "\* 100" app components lib`)

**Interfaces:**
- Produces: `xpForLevel(level: number): number` (= 50 + 25·level), `totalXpToReach(level: number): number` (XP acumulada desde nivel 1 hasta llegar a `level`).
- Produces (SQL): `public.xp_for_level(lvl integer) RETURNS integer IMMUTABLE`; columna `profiles.level_seen integer NOT NULL DEFAULT 1` con `GRANT UPDATE (level_seen) TO authenticated`.

- [ ] **Step 1: Test** `levels.test.mjs`: `xpForLevel(1) === 75`, `xpForLevel(4) === 150`; `totalXpToReach(1) === 0`, `(2) === 75`, `(4) === 300`, `(5) === 450`, `(7) === 825`, `(10) === 1575`, `(15) === 3325`.
- [ ] **Step 2:** `node --test "scripts/tests/*.test.mjs"` → Expected: FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `lib/levels.ts`.
- [ ] **Step 4:** Tests → Expected: PASS.
- [ ] **Step 5: Migración**, en este orden:
  1. `xp_for_level`.
  2. `ALTER TABLE profiles ADD COLUMN level_seen integer NOT NULL DEFAULT 1` + `UPDATE profiles SET level_seen = level` (antes de normalizar: quien suba por la normalización ve el festejo).
  3. `CREATE OR REPLACE FUNCTION public.complete_task(task_id uuid)`: copiar el cuerpo completo de `20261223115733_island_decor_achievements_economy.sql:227-334` sin cambios salvo las dos líneas `v_needed := v_level * 100` → `v_needed := public.xp_for_level(v_level)`. Repetir REVOKE/GRANT.
  4. Normalización única: bloque `DO` que, por perfil, mientras `xp >= xp_for_level(level)` resta y sube nivel (mismo bucle que `complete_task`).
  5. `GRANT UPDATE (level_seen) ON public.profiles TO authenticated`.
- [ ] **Step 6:** `smoke-test-archipelago.js` (mismo patrón que `smoke-test-progress.js`: transacción + ROLLBACK). Checks: `xp_for_level(1)=75`; ningún perfil con `xp >= xp_for_level(level)`; `has_column_privilege('authenticated','public.profiles','level_seen','UPDATE')`; completar una tarea de prueba del usuario demo con `xp` puesta a `xp_for_level(level)-5` sube un nivel.
- [ ] **Step 7:** Aplicar la migración y correr el smoke → Expected: todas las líneas `OK`.
- [ ] **Step 8:** Reemplazar las barras de XP por `xpForLevel(level)`. `npx tsc --noEmit` → limpio.
- [ ] **Step 9: Commit** `feat: subir de nivel mas rapido (50 + 25 por nivel)`.

### Task 2: Lo ganado se festeja al llegar al dojo

**Files:**
- Modify: `components/dojo/LevelUpModal.tsx` (pasa a controlado), `app/missions/page.tsx` (sacar el modal), `app/page.tsx`, `components/dojo/DojoRoom.tsx`, `components/dojo/TaskItem.tsx`
- Test: `scripts/tests/levels.test.mjs` (agregar)

**Interfaces:**
- Consumes: `profiles.level_seen` (Task 1).
- Produces: `levelUpDue(level: number, levelSeen: number | null): boolean` en `lib/levels.ts` (true si `levelSeen !== null && level > levelSeen`).
- Produces: `LevelUpModal({ level, open, onClose }: { level: number; open: boolean; onClose: () => void })` — sin localStorage; sonido y confeti cuando `open` pasa a true. Si el nivel trae zona nueva, el texto lo dice ("¡Se abrió una zona nueva en tu isla!") — usar `ZONES` de Task 3 cuando exista; en esta tarea, texto genérico.
- Produces: `DojoRoom` props nuevas `levelSeen: number | null`; estado interno `levelUpOpen` (inicial `levelUpDue(level, levelSeen)` solo si `isSelf`); al cerrar: `update profiles set level_seen = level` (best effort, error a consola). Expone `holdCelebrations = levelUpOpen` para Task 8.

- [ ] **Step 1: Test** `levelUpDue(5, 4) === true`, `(5, 5) === false`, `(5, null) === false`, `(3, 5) === false`.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** implementar. **Step 4:** Tests → PASS.
- [ ] **Step 5:** `LevelUpModal` controlado, montado dentro de `DojoRoom` (solo dojo propio). Sacarlo de `/missions` y de `app/page.tsx`. `app/page.tsx` pasa `levelSeen={profile ? profile.level_seen ?? null : null}`.
- [ ] **Step 6:** `TaskItem`: si `result.leveled_up`, `toast.success('¡Nivel N! Volvé al dojo a ver qué cambió')`, después de los festejos de XP.
- [ ] **Step 7:** `npx tsc --noEmit` limpio; `npx eslint .` sin errores nuevos.
- [ ] **Step 8: Commit** `feat: el festejo de nivel se ve al volver al dojo`.

### Task 3: Datos y geometría de las zonas

**Files:**
- Create: `lib/island/zones.ts`, `scripts/tests/zones.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export type ZoneId = 'bamboo' | 'onsen' | 'zen'
  export type ZoneState = 'locked' | 'open'
  export interface ZoneDef {
      id: ZoneId; name: string; emoji: string; level: number
      center: { x: number; z: number }; radius: number
      bridge: { from: { x: number; z: number }; to: { x: number; z: number } }
      blocked: { x: number; z: number; r: number }[]   // piezas fijas, coords relativas al centro
  }
  export const ZONES: ZoneDef[]                 // ordenadas por nivel
  export const MAIN_LAND_R: number              // = ISLAND_RADIUS - 0.35 (import relativo de components/dojo3d/layout)
  export const ZONE_LAND_MARGIN = 0.35
  export const ARCHIPELAGO_RADIUS: number       // círculo que contiene todo (límite de cámara)
  export function zoneStates(level: number): Record<ZoneId, ZoneState>
  export function pendingZones(level: number, zonesSeen: number | null): ZoneId[]
  export function landAt(x: number, z: number, level: number): 'main' | ZoneId | null
  export function zoneLockLabel(z: ZoneDef): string   // '🔒 Nivel 7 · Aguas Termales'
  ```
- Valores iniciales (Task 6 los puede ajustar al verlos; los tests usan `ZONES` y no números sueltos): bamboo `center (-9.5,-6.5) r 3.4`, onsen `(9.8,-5.5) r 3.4`, zen `(0.5,-13) r 3.8`. Puente: del borde de la isla principal al borde de la islita, sobre la recta entre centros. Los centros quedan a ≥ `6 + radius + 1.5` del origen.
- `pendingZones`: zonas abiertas con `level > zonesSeen`, en orden de nivel; `null` → `[]`.
- `landAt`: `'main'` si `hypot ≤ MAIN_LAND_R`; si no, la zona abierta cuyo `hypot(x-cx, z-cz) ≤ radius - ZONE_LAND_MARGIN`; si no, `null` (puentes, agua y zonas bloqueadas = `null`).

- [ ] **Step 1: Tests** en `zones.test.mjs`:
  - `ZONES` ordenadas por nivel `[4,7,10]`, ids únicos, ninguna se superpone con la isla principal ni con otra.
  - `zoneStates(3)` todas locked; `(4)` bamboo open; `(10)` todas open.
  - `pendingZones(10, 0)` → `['bamboo','onsen','zen']`; `(10, 4)` → `['onsen','zen']`; `(7, 7)` → `[]`; `(10, null)` → `[]`; `(3, 0)` → `[]`.
  - `landAt(0,0,1) === 'main'`; centro de bamboo con nivel 3 → `null`, con nivel 4 → `'bamboo'`; punto medio del puente de bamboo → `null`; `(30,30,99) → null`.
  - `zoneLockLabel(onsen) === '🔒 Nivel 7 · Aguas Termales'`.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** implementar. **Step 4:** Tests → PASS.
- [ ] **Step 5: Commit** `feat: datos y geometria de las zonas del archipielago`.

### Task 4: El servidor acepta las islas abiertas y guarda las zonas vistas

**Files:**
- Create: `supabase/migrations/<ts>_archipelago_land.sql`
- Modify: `scripts/smoke-test-archipelago.js`

**Interfaces:**
- Consumes: `ZONES`, `landAt` (Task 3).
- Produces (SQL): `public.island_land_ok(px real, pz real, lvl integer) RETURNS boolean IMMUTABLE` — isla principal `px²+pz² <= 34`; zona `lvl >= nivel` y distancia al centro `<= radius - 0.2` (más permisivo que el cliente, que usa 0.35). Trigger `island_items_land_check` BEFORE INSERT OR UPDATE OF x, z, placed, cuando `NEW.placed`: lee `level` del dueño y `RAISE EXCEPTION 'Ese lugar todavía no está abierto'` si `island_land_ok` es falso. Se borra `CONSTRAINT island_items_on_island`. Columna `profiles.zones_seen integer NOT NULL DEFAULT 0` + `GRANT UPDATE (zones_seen)`. Funciones con `SET search_path = ''`.

- [ ] **Step 1:** Agregar al smoke (antes de aplicar, para verlo fallar):
  - Por cada punto de una grilla de 0.5 m en `[-ARCHIPELAGO_RADIUS, ARCHIPELAGO_RADIUS]²` y niveles 1/4/7/10: si `landAt(x,z,lvl) !== null` entonces `island_land_ok` es true (el cliente nunca propone lo que el servidor rechaza). El script es CommonJS: cargar `lib/island/zones.ts` con `await import()` (Node 24 hace type stripping).
  - Con el usuario demo a nivel 3: mover un objeto suyo al centro de bamboo → error; a nivel 4 → OK; un objeto ya colocado en la isla principal sigue moviéndose sin error.
  - `has_column_privilege('authenticated','public.profiles','zones_seen','UPDATE')`.
- [ ] **Step 2:** Correr el smoke → Expected: FAIL (`island_land_ok` no existe).
- [ ] **Step 3:** Escribir y aplicar la migración.
- [ ] **Step 4:** Smoke → Expected: todo `OK`.
- [ ] **Step 5: Commit** `feat: el servidor acepta objetos en las islas abiertas`.

### Task 5: Cámara libre

**Files:**
- Create: `components/dojo3d/camera-math.ts`, `components/dojo3d/camera-store.ts`, `scripts/tests/camera-math.test.mjs`
- Modify: `components/dojo3d/DojoScene.tsx` (`CameraRig`, `touchAction`), `components/dojo3d/Dojo3D.tsx` (botón 🔥, texto de la pista), `components/dojo3d/editor/EditorHud.tsx` (botón 🔥), `Fire3D.tsx`, `Ninja.tsx`, `SlotMarkers.tsx` (toques)

**Interfaces:**
- Consumes: `ARCHIPELAGO_RADIUS` (Task 3).
- Produces (`camera-math.ts`, sin three):
  - `clampTarget(x: number, z: number, radius: number): [number, number]`
  - `applyPinch(zoom: number, prevSpanPx: number, spanPx: number, min: number, max: number): number` (alejar los dedos acerca: `zoom * prev/span`, acotado)
  - `applyWheel(zoom: number, deltaY: number, min: number, max: number): number`
  - `isTap(movedPx: number): boolean` (`< 8`)
  - `ZOOM_MIN = 0.55`, `ZOOM_MAX = 2.4` (multiplican la distancia de juego actual)
- Produces (`camera-store.ts`): `cameraStore = { target: {x,z}, zoom, fly: Fly | null, focusHome(), flyTo(x, z, zoom, seconds), release() }`. `flyTo` lo usa Task 8. `focusHome` = volver suave al fogón con zoom 1.

- [ ] **Step 1: Tests:** `clampTarget(30,0,16)` → `[16,0]`; dentro del radio no cambia. `applyPinch(1,100,200,0.55,2.4)` → `0.55`; `(1,200,100,…)` → `2`. `applyWheel` sube con `deltaY > 0` y respeta los topes. `isTap(7)` true, `isTap(8)` false.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** implementar. **Step 4:** Tests → PASS.
- [ ] **Step 5:** Reescribir `CameraRig`:
  - Un dedo/mouse: "agarrar el piso". El punto del plano y=0 bajo el dedo sigue al dedo y el objetivo se mueve con `clampTarget`.
  - Dos dedos: `applyPinch`. Rueda: `applyWheel`.
  - Sin vuelta automática al centro. Se mantienen la intro, el balanceo suave y la vista alta al decorar.
  - Al alejar el zoom, la elevación sube hacia la vista de conjunto.
  - Al decorar: con un objeto en la mano sigue el comportamiento actual (la cámara persigue al objeto). Si no hay objeto, el arrastre mueve la cámara. Saltear el paneo cuando `editorStore.dragging` es true; los botones de giro siguen andando.
  - Canvas `touchAction: 'none'` siempre.
- [ ] **Step 6:** Toques: los `onClick` de fuego, ninja y lugares vacíos ignoran el evento si `!isTap(e.delta)`.
- [ ] **Step 7:** Botón 🔥 redondo abajo a la izquierda en `Dojo3D` (espejo del botón Decorar, `aria-label="Volver al fogón"`) y en la barra superior de `EditorHud`. Pista: `Deslizá para recorrer · Pellizcá para acercar`.
- [ ] **Step 8:** Verificar en `/demo` (Chrome, 390×844 y escritorio):
  - arrastrar recorre;
  - pellizcar/rueda acerca y aleja;
  - no se puede salir del archipiélago;
  - 🔥 vuelve;
  - tocar el fuego sigue andando y arrastrar sobre el fuego no lo dispara;
  - al decorar, arrastrar el piso mueve la cámara y arrastrar un objeto lo mueve a él.

  `tsc` limpio.
- [ ] **Step 9: Commit** `feat: camara libre con paneo, zoom y boton para volver al fogon`.

### Task 6: Arte de las islitas, puentes y zonas bloqueadas

**Files:**
- Create: `components/dojo3d/zones/build-islet.ts` (roca + pasto con el mismo estilo que `Island.tsx`/`landscape-kit`), `components/dojo3d/zones/build-bamboo.ts`, `build-onsen.ts`, `build-zen.ts` (piezas fijas de cada zona, fusionadas), `components/dojo3d/zones/Bridge.tsx`, `components/dojo3d/zones/Archipelago.tsx`
- Modify: `components/dojo3d/DojoScene.tsx` (montar `Archipelago` dentro de `Floating`; sombras), `app/demo/DemoClient.tsx` (chips de nivel 1–10)

**Interfaces:**
- Consumes: `ZONES`, `zoneStates` (Task 3); `StaticBatch` con `desaturate`; `makeRandom`; tema (`getTheme`).
- Produces: `Archipelago({ theme, states, reveal }: { theme; states: Record<ZoneId, ZoneState>; reveal: { id: ZoneId; t: React.RefObject<number> } | null })`. Con `reveal`, esa zona se dibuja abierta y `t` (0→1) maneja la subida desde abajo (0–0.6) y la aparición del puente tabla por tabla (0.5–1). Sin `reveal`, `t` = 1.
- Cada zona: superficie de pasto en y = 0; sus piezas fijas coinciden con `blocked`; el bambú se mece (shader de viento como el pasto), el onsen tiene vapor (Points baratos) y agua (reusar `props-water`), el zen tiene arena rastrillada (textura procedural en `textures.ts`) y campana.
- Bloqueada: islita + piezas en un `StaticBatch` con `desaturate≈0.85`, un anillo de nubes (sprites o Points) y un cartel (textura de canvas) con `zoneLockLabel`. Tocarla muestra la píldora de `Dojo3D` (`handleSlotTap` admite el texto) solo si `isTap`. ≤ 3 draw calls por zona bloqueada.

- [ ] **Step 1:** Islita base + puente.
- [ ] **Step 2:** Las tres zonas con su arte.
- [ ] **Step 3:** Las zonas bloqueadas.
- [ ] **Step 4:** Chips `Nv 1…10` en `/demo`.
- [ ] **Step 5:** Verificar en `/demo` (390×844 y escritorio, temas de fondo distintos). Para cada nivel 1, 4, 7 y 10, capturas de:
  - la vista inicial (la isla principal encuadrada como hoy, con las islitas asomando);
  - cada isla de cerca;
  - las bloqueadas.

  Draw calls con `window.__dojoGl.info.render.calls`: nivel 10 ≤ ~130. Sin errores de consola. Ajustar posiciones de `ZONES` si hace falta; los tests de Task 3 siguen pasando. Si la sombra no alcanza las islitas, ampliar el frustum o usar sombras falsas pegadas al piso: elegir lo que se vea mejor sin pasar el presupuesto (anotar en el ledger).
- [ ] **Step 6: Commit** `feat: islitas del archipielago con puentes y zonas bloqueadas`.

### Task 7: Decorar en todas las islas abiertas

**Files:**
- Modify: `components/dojo3d/editor/placement.ts`, `components/dojo3d/IslandDecor.tsx`, `components/dojo3d/DojoScene.tsx` (pasa `level`)

**Interfaces:**
- Consumes: `landAt`, `ZONES`, `ZONE_LAND_MARGIN` (Task 3).
- Produces: `canPlace(itemId, x, z, others, excludeId, level: number)`, `findFreeSpot(itemId, others, excludeId, level)`, `findNearestSpot(itemId, x, z, others, excludeId, level, maxDist?)`, `clampToLand(x, z, level): [number, number]` (reemplaza a `clampToIsland`: si el punto no es tierra, lo lleva al borde de la tierra abierta más cercana). `IslandDecor` recibe `level: number`.

- [ ] **Step 1:** `canPlace`:
  - En `'main'`: las reglas de hoy (`freeGround`).
  - En una zona: `hypot(x-cx, z-cz) <= radius - ZONE_LAND_MARGIN - r*0.6` y fuera de `blocked` (+`r*0.55`).
  - `null` → false.
  - Candidatos de `findFreeSpot`: primero los de la isla principal (como hoy), después una grilla de cada zona abierta.
- [ ] **Step 2:** `IslandDecor` usa `clampToLand` al arrastrar y pasa `level` a todo.
- [ ] **Step 3:** Verificar en `/demo` con nivel 10 (las islitas ya existen por Task 6):
  - colocar en cada isla;
  - arrastrar sobre el agua y soltar: el imán lo lleva a tierra;
  - una isla bloqueada (nivel 3) no acepta;
  - recargar: los objetos siguen ahí (el servidor aceptó).
- [ ] **Step 4:** Tests + `tsc` → limpios. **Commit** `feat: decorar en todas las islas abiertas`.

### Task 8: Escena de desbloqueo y orden de festejos

**Files:**
- Create: `components/dojo3d/zones/ZoneUnlockDirector.tsx`
- Modify: `components/dojo3d/DojoScene.tsx`, `components/dojo3d/Dojo3D.tsx` (cartel grande, saltar con un toque), `components/dojo/DojoRoom.tsx`, `app/page.tsx`, `app/dojo/[username]/page.tsx`, `app/demo/DemoClient.tsx`, `components/dojo/LevelUpModal.tsx` (texto de zona nueva), `lib/sfx.ts` (sonido de desbloqueo si hace falta)

**Interfaces:**
- Consumes: `pendingZones` (Task 3), `cameraStore.flyTo/focusHome/release` (Task 5), `Archipelago.reveal` (Task 6), `holdCelebrations` de `DojoRoom` (Task 2), `profiles.zones_seen` (Task 4).
- Produces: props nuevas de `Dojo3D`/`DojoScene`: `zonesSeen: number | null`, `onZoneSeen?: (level: number) => void`, `holdCelebrations?: boolean`. `ZoneUnlockDirector({ queue, hold, onReveal, onDone })` corre la escena de la primera zona de `queue` cuando `!hold`:
  1. vuela la cámara;
  2. `t` 0→1;
  3. polvo, brillos y sonido;
  4. cartel `¡Nueva zona: X!`;
  5. pasa a la siguiente.

  Al terminar la cola, `cameraStore.focusHome()`. Un toque salta la zona actual (la deja abierta y la marca vista). Llama a `onDone(level)` por cada zona.
- `DojoScene`: `queue = celebrate ? pendingZones(level, zonesSeen) : []`; las piezas que caen (`SlotDropDirector current`) esperan mientras `holdCelebrations` o la cola de zonas no está vacía.
- `DojoRoom`: con `isSelf`, `onZoneSeen` actualiza `profiles.zones_seen = GREATEST(actual, level)` (best effort) y estado local para no repetir. `app/page.tsx` pasa `zonesSeen={profile ? profile.zones_seen ?? null : null}`. Dojo vecino: `zonesSeen={null}`, sin `onZoneSeen`.
- `/demo`: `zonesSeen` y `levelSeen` en estado local; botón `▶ Ver desbloqueo` que pone `zonesSeen = 0`.

- [ ] **Step 1:** Implementar el director y el cableado.
- [ ] **Step 2:** Verificar en `/demo`:
  - de nivel 3 a 4: una escena completa y la cámara vuelve al fogón;
  - `▶ Ver desbloqueo` con nivel 10: las 3 zonas en orden;
  - un toque salta;
  - las piezas caen recién después;
  - recargar no repite;
  - el dojo de un vecino no tiene escena.

  Capturas o GIF de una escena. Sin errores de consola.
- [ ] **Step 3:** `LevelUpModal`: si `ZONES` tiene una zona con `level === nivel`, el texto agrega `¡Se abrió <emoji> <nombre> en tu isla!`.
- [ ] **Step 4:** Tests, `tsc`, `eslint` → sin errores nuevos. **Commit** `feat: escena de desbloqueo de zonas al llegar al dojo`.

### Task 9: Salir de decorar bien visible y cierre

**Files:**
- Modify: `components/dojo3d/editor/EditorHud.tsx`, `components/dojo3d/Dojo3D.tsx` (contenedor `fixed inset-0` del modo decorar)

- [ ] **Step 1:** En 360×740 y 390×844:
  - el botón `Listo` (o una `✕` grande a la izquierda) tiene que quedar a la vista y tocable, con al menos 44 px de alto;
  - el panel de abajo tiene que verse entero, sin quedar tapado por la barra del navegador. Usar `h-[100dvh]` y `env(safe-area-inset-bottom)`;
  - el botón 🔥 tampoco debe tapar nada.

  Capturas antes y después.
- [ ] **Step 2:** Pasada completa: `node --test "scripts/tests/*.test.mjs"`, `npx tsc --noEmit`, `npx eslint .` (solo errores previos o menos), `npx next build` (EXIT 0), smoke del archipiélago `OK`.
- [ ] **Step 3:** `/login` (isla de fondo) y el dojo de un vecino se ven bien con las islitas según nivel.
- [ ] **Step 4: Commit** `fix: el boton para salir de decorar se ve y se toca bien`.
- [ ] **Step 5:** Checklist para la prueba del dueño en el celu, en el mensaje final:
  - completar misiones hasta subir de nivel y volver con la barra de abajo;
  - volver con el botón Atrás;
  - ver la escena de zona;
  - decorar en otra isla;
  - mover la cámara.

  Mientras tanto, revisar con el código si Atrás restaura un Inicio viejo (Review Focus 5) y dejar el resultado en el ledger.
