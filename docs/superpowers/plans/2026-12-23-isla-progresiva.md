# Isla progresiva + tutorial — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La isla 3D arranca con tatami + fogón + ninja y se llena según nivel y racha (piezas de racha se "duermen" si la racha actual baja), con piedritas en los lugares vacíos, celebración al ganar piezas y un tutorial de primera vez.

**Architecture:** Una escalera fija en TS (`lib/island/progress.ts`) traduce el progreso del dueño (`level`, `best_streak`, racha efectiva, si completó alguna misión) a un estado por pieza (`hidden | awake | asleep`). El progreso lo da una función SQL `get_island_state(uuid)` que devuelve sólo valores calculados. La escena 3D (`Island.tsx` y `props-build.ts`) construye cada pieza según su estado; las dormidas van desaturadas y sin brillos/agua animada.

**Tech Stack:** Next 16.3 (App Router), React 19 (React Compiler lint), three 0.188 + @react-three/fiber 9, Supabase (Postgres + RLS), `node --test` (Node 24, type stripping) para la lógica pura.

**Spec:** `docs/superpowers/specs/2026-12-23-isla-progresiva-design.md`

## Global Constraints

- Leer `node_modules/next/dist/docs/` ante cualquier API de Next; `searchParams` de página es Promise.
- React Compiler lint: nada de setState síncrono en efectos, nada de `Math.random` en render (usar `makeRandom`), no mutar valores de `useMemo` dentro de `useFrame` (mutar vía refs de malla).
- Shaders sin líneas `precision`. No agregar luces dentro de piezas; "apagado" = emisivo en 0.
- Supabase: funciones `SECURITY DEFINER` con `SET search_path = ''`, `REVOKE ALL ... FROM PUBLIC, anon` y GRANT explícito. Migraciones con `npx supabase migration new <nombre>` y `node --env-file=.env.local scripts/apply-migration.js <archivo>`. La base es la de producción: migraciones sólo aditivas.
- Archivos con CRLF: al editar por script, normalizar y restaurar `\r\n`.
- Rendimiento: con la isla completa, `renderer.info.render.calls` no puede crecer más de 6 respecto de hoy (medir en `/demo` antes de empezar la Task 3).
- Usuarios existentes arrancan de 0: `best_streak = 0`, `tutorial_step = 0`. No se resetea nivel, oro, misiones, objetos ni logros.
- Commits locales en `main` por tarea; **push sólo en la Task 9**, después de build verde (push = deploy a producción).
- `npx eslint .` hoy tiene 3 errores previos en `LevelUpModal.tsx`, `NewTaskModal.tsx` y `StreakFlame.tsx`; no agregar ninguno nuevo.

## Escalera (valores exactos)

| SlotId | Nombre (UI) | Tipo | Umbral | Contenido 3D |
|---|---|---|---|---|
| `path` | Camino de piedras | `first_task` | 1 | `buildPath` + `Stones` |
| `katana` | Soporte de katana | `level` | 2 | `KatanaStand` |
| `tea` | Juego de té | `level` | 3 | mitad "juego de té" de `DeckDecor` |
| `nobori` | Estandarte | `level` | 4 | `Nobori` |
| `bonsai` | Bonsái | `level` | 5 | mitad "bonsái" de `DeckDecor` |
| `lantern_l` | Farol de piedra | `streak` | 2 | `StoneLantern` (-2.45, 1.35) |
| `lantern_r` | Farol de piedra | `streak` | 3 | `StoneLantern` (2.45, 1.55) |
| `flowers` | Flores | `streak` | 3 | flores instanciadas de `props-build` |
| `tree_1` | Cerezo | `streak` | 5 | árbol en `TREE_SPOTS[0]` |
| `torii` | Torii | `streak` | 7 | `Torii` |
| `trees_2` | Arboleda | `streak` | 10 | árboles en `TREE_SPOTS[1]`, `[2]` |
| `tsukubai` | Fuente de piedra | `streak` | 10 | `buildTsukubai` + su chorrito |
| `water` | Cascada y estanque | `streak` | 14 | `buildHill`, `buildPond`, `buildStream`, `buildBridge`, cascadas y salpicaduras |
| `lantern_string` | Guirnalda de farolitos | `streak` | 21 | `buildLanternString` + farolitos instanciados + halos |
| `hokora` | Santuario | `streak` | 21 | `buildHokora` |
| `pagoda` | Pagoda | `streak` | 30 | `buildPagoda` |
| `trees_3` | Bosque | `streak` | 45 | árboles en `TREE_SPOTS[3]`, `[4]` |

Siempre visibles (inicio): roca, `Deck`, fogón, ninja, matas de pasto, hojarasca, raíces/cristales de abajo (`buildUnderside`), extras de variante (`buildDeadExtras`, `buildMushrooms`), `FloatingRocks`.

## Review Focus

1. **Usuario nuevo** (nivel 1, sin misiones, racha 0): sólo piezas de inicio, piedritas en todos los slots, cero errores en consola.
2. **Racha vieja**: `last_active_date` hace 3 días y `streak_count = 9` → racha efectiva 0 → todas las piezas de racha ganadas se ven dormidas, tanto en la isla propia como en la vista de vecino.
3. **Estabilidad del layout**: ganar una pieza no puede mover árboles, pasto ni flores ya visibles (cada pieza usa su propia semilla).
4. **Visitante sin sesión** en `/dojo/[username]`: la isla se ve con el estado del dueño (la función se puede llamar como `anon`).
5. **Falla de la RPC o `localStorage` bloqueado** (modo incógnito): la isla se dibuja con progreso de inicio y no se rompe nada; sin celebración.

---

### Task 1: Base de datos — mejor racha, estado de isla, tutorial y regalo de bienvenida

**Files:**
- Create: `supabase/migrations/<timestamp>_island_progress.sql` (vía `npx supabase migration new island_progress`)
- Create: `scripts/smoke-test-progress.js`

**Interfaces:**
- Produces:
  - `profiles.best_streak int not null default 0`;
  - `profiles.tutorial_step int not null default 0`;
  - `profiles.welcome_gift_claimed boolean not null default false`;
  - `public.get_island_state(p_user uuid) returns json` → `{ level: int, best_streak: int, effective_streak: int, has_completed_task: bool }`, o `null` si el usuario no existe;
  - `public.claim_welcome_gift() returns json` → `{ granted: bool, gold: int }`.

- [ ] **Step 1: Escribir `scripts/smoke-test-progress.js`** con el mismo patrón de conexión y `BEGIN … ROLLBACK` que `scripts/smoke-test-island.js`. Sobre un perfil existente, con `set local role authenticated` y `request.jwt.claims` del dueño, debe verificar:
  - `get_island_state` de un perfil con `last_active_date = current_date - 3`, `streak_count = 9`, `streak_shields = 0` devuelve `effective_streak = 0`.
  - Con `last_active_date = current_date - 1`, `streak_count = 9` → `effective_streak = 9`.
  - Con `last_active_date = current_date - 2`, `streak_count = 9`, `streak_shields = 1` → `effective_streak = 9` (el escudo cubre 1 día).
  - Con `last_active_date = current_date - 3`, `streak_shields = 1` → `effective_streak = 0`.
  - `UPDATE profiles SET streak_count = 12` (como `postgres`) deja `best_streak = 12`; volver a `3` deja `best_streak = 12`.
  - `claim_welcome_gift()` la primera vez devuelve `granted = true` y suma exactamente 100 de oro; la segunda devuelve `granted = false` sin sumar.
  - Como `authenticated`: `UPDATE profiles SET tutorial_step = 3` en la fila propia funciona; `UPDATE profiles SET best_streak = 99` falla con permiso denegado.
  - Como `anon`: `select get_island_state('<id>')` funciona.

- [ ] **Step 2: Correr y ver que falla**
  Run: `node --env-file=.env.local scripts/smoke-test-progress.js`
  Expected: FAIL (la función `get_island_state` no existe).

- [ ] **Step 3: Escribir la migración.**
  - Las 3 columnas, con backfill implícito por los defaults (`best_streak = 0` para todos, decisión del usuario).
  - Trigger `BEFORE UPDATE OF streak_count ON profiles` que fija `NEW.best_streak := greatest(OLD.best_streak, NEW.streak_count)`. Así no se toca `complete_task`.
  - `get_island_state`: `SECURITY DEFINER`, `STABLE`. La racha efectiva es:
    - `streak_count` si `last_active_date >= current_date - 1`;
    - `streak_count` si `last_active_date = current_date - 2 and streak_shields > 0`;
    - `0` en cualquier otro caso.
    - `has_completed_task` = `exists(select 1 from tasks where user_id = p_user and is_completed)`.
    - GRANT EXECUTE a `anon, authenticated, service_role`.
  - `claim_welcome_gift`: `SECURITY DEFINER`. Toma `auth.uid()`; si es null devuelve `granted = false`. Bloquea la fila (`FOR UPDATE`); si `welcome_gift_claimed` es falso, suma 100 de oro y lo marca. GRANT a `authenticated, service_role`.
  - `GRANT UPDATE (tutorial_step) ON profiles TO authenticated` (las columnas ya permitidas no cambian).

- [ ] **Step 4: Aplicar y pasar el smoke test**
  Run: `node --env-file=.env.local scripts/apply-migration.js supabase/migrations/<timestamp>_island_progress.sql` y luego `node --env-file=.env.local scripts/smoke-test-progress.js`
  Expected: todas las verificaciones OK, rollback final.
  Si da ENOTFOUND o "tenant not found", el proyecto está pausado: pedirle al usuario que lo restaure.

- [ ] **Step 5: Commit** — `feat: base de datos para isla progresiva (mejor racha, estado de isla, tutorial)`

### Task 2: Escalera y cálculo de estado (lógica pura)

**Files:**
- Create: `lib/island/progress.ts` (sin imports con alias `@/`, sólo sintaxis TS borrable: nada de `enum` ni `namespace`)
- Create: `scripts/tests/island-progress.test.mjs`

**Interfaces:**
- Produces (en `lib/island/progress.ts`):
  - `type SlotId = 'path' | 'katana' | 'tea' | 'nobori' | 'bonsai' | 'lantern_l' | 'lantern_r' | 'flowers' | 'tree_1' | 'torii' | 'trees_2' | 'tsukubai' | 'water' | 'lantern_string' | 'hokora' | 'pagoda' | 'trees_3'`
  - `type SlotKind = 'first_task' | 'level' | 'streak'`
  - `type SlotState = 'hidden' | 'awake' | 'asleep'`
  - `interface IslandProgress { level: number; bestStreak: number; effectiveStreak: number; hasCompletedTask: boolean }`
  - `interface SlotDef { id: SlotId; name: string; kind: SlotKind; at: number; marker: { x: number; z: number } }`
  - `const ISLAND_LADDER: readonly SlotDef[]`: valores de la tabla de arriba. `marker` es un punto de suelo libre junto al lugar de la pieza: para los árboles, su `TREE_SPOTS[i]`; para el resto, el centro de su zona en `components/dojo3d/layout.ts`, copiado como número para no importar three.
  - `const START_PROGRESS: IslandProgress`: `{ level: 1, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: false }`
  - `const FULL_PROGRESS: IslandProgress`: `{ level: 99, bestStreak: 999, effectiveStreak: 999, hasCompletedTask: true }`
  - `function slotStates(p: IslandProgress): Record<SlotId, SlotState>`
  - `function lockLabel(def: SlotDef): string`: `"🔒 Racha 7 · Torii"`, `"🔒 Nivel 3 · Juego de té"`, `"🔒 Primera misión · Camino de piedras"`.
  - `function progressFromRow(row: { level: number; best_streak: number; effective_streak: number; has_completed_task: boolean } | null): IslandProgress` (con `null` devuelve `START_PROGRESS`).

- [ ] **Step 1: Escribir los tests** en `scripts/tests/island-progress.test.mjs` (`node:test` + `node:assert/strict`, importando `../../lib/island/progress.ts`):
  - `slotStates(START_PROGRESS)` → todos `hidden`.
  - `slotStates({ level: 4, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: true })` → `path`, `katana`, `tea`, `nobori` = `awake`; `bonsai` = `hidden`.
  - `slotStates({ level: 1, bestStreak: 7, effectiveStreak: 7, hasCompletedTask: true })` → `lantern_l`, `lantern_r`, `flowers`, `tree_1`, `torii` = `awake`; `trees_2` = `hidden`.
  - `slotStates({ level: 1, bestStreak: 14, effectiveStreak: 3, hasCompletedTask: true })` → `lantern_l`, `lantern_r`, `flowers` = `awake`; `tree_1`, `torii`, `trees_2`, `tsukubai`, `water` = `asleep`; `lantern_string` = `hidden`.
  - Las piezas de nivel nunca son `asleep`: `slotStates({ level: 5, bestStreak: 0, effectiveStreak: 0, hasCompletedTask: false }).katana === 'awake'`.
  - `slotStates(FULL_PROGRESS)` → todos `awake`.
  - `lockLabel(ISLAND_LADDER.find(s => s.id === 'torii'))` === `'🔒 Racha 7 · Torii'`.
  - `progressFromRow(null)` deep-equals `START_PROGRESS`.
  - Cada `marker` cumple `x² + z² ≤ 34` y los 17 `SlotId` aparecen exactamente una vez en `ISLAND_LADDER`.

- [ ] **Step 2: Correr y ver que falla** — Run: `node --test scripts/tests/` · Expected: FAIL (no se encuentra el módulo).
- [ ] **Step 3: Implementar `lib/island/progress.ts`.** Reglas: `first_task` → `hasCompletedTask ? 'awake' : 'hidden'`; `level` → `level >= at ? 'awake' : 'hidden'`; `streak` → `bestStreak < at ? 'hidden' : effectiveStreak >= at ? 'awake' : 'asleep'`.
- [ ] **Step 4: Correr** — Run: `node --test scripts/tests/` y `npx tsc --noEmit` · Expected: PASS y tsc limpio.
- [ ] **Step 5: Commit** — `feat: escalera de la isla progresiva`

### Task 3: Escena — piezas de `Island.tsx` según estado

**Files:**
- Modify: `components/dojo3d/Island.tsx`, `components/dojo3d/StaticBatch.tsx`

**Interfaces:**
- Consumes: `SlotId`, `SlotState` (Task 2).
- Produces: `Island({ theme, states }: { theme: SceneTheme; states: Record<SlotId, SlotState> })`; `StaticBatch` acepta `desaturate?: number` (0–1, mezcla de los colores de vértice hacia su luminancia, oscurecidos ×0.8).

- [ ] **Step 1: Medir la línea de base.** En `/demo` (dev, 390×844) leer `renderer.info.render.calls` con `useThree` en un componente temporal o desde la consola, y anotar el número en el mensaje del commit.
- [ ] **Step 2: Implementar:**
  - Dos `StaticBatch`: uno para las piezas `awake` y otro con `desaturate={0.85}` para las `asleep`. Las `hidden` no se montan.
  - Cada uno con `key` = la lista de slots que contiene, para que se remonte cuando cambia.
  - `Deck` siempre visible.
  - `Flora` recibe qué árboles (índices de `TREE_SPOTS`) dibujar y cuáles dormidos.
  - Árbol dormido: cerezo sin copa de flores, sólo tronco y ramas.
  - `DeckDecor` se separa en `TeaSet` y `DeckBonsai`.
  - `StoneLantern` recibe `lit: boolean`; apagado = emisivo 0.
  - `Stones` va con el slot `path`.
- [ ] **Step 3: Verificar** en `/demo` (cableado temporal con `FULL_PROGRESS` y un estado con varias `asleep`): las piezas aparecen o se duermen; las llamadas de dibujo con isla completa no crecen más de 3 respecto de la línea de base; `npx tsc --noEmit` limpio.
- [ ] **Step 4: Commit** — `feat: piezas fijas de la isla segun progreso`

### Task 4: Escena — detalles de `props-build.ts` según estado

**Files:**
- Modify: `components/dojo3d/props-build.ts`, `components/dojo3d/IslandProps.tsx`

**Interfaces:**
- Consumes: `SlotId`, `SlotState` (Task 2).
- Produces:
  - `createPropsResources(theme, variant, states: Record<SlotId, SlotState>, isolate: SlotId[] = [])` → `PropsResources` con el campo nuevo `slotGroups: Partial<Record<SlotId, THREE.Group>>`. Las piezas de `isolate` se construyen en su propio grupo (fuera de las mallas fusionadas) para animarlas.
  - `IslandProps({ variant, theme, states, isolate? })`.

- [ ] **Step 1: Implementar:**
  - **Semillas:** cada pieza usa su propio `makeRandom(semilla fija por SlotId)`. Pasto y hojarasca usan otra semilla, también fija. `freeGround` no cambia: los lugares siguen reservados.
  - **Dormidas:** las piezas `asleep` van a un `MeshBuilder` aparte cuyos colores de vértice se desaturan (mismo criterio que `StaticBatch.desaturate`).
  - **Sin brillos:** no aportan nada a `Gl` (brillos), `H` (halos), `F` (cascadas) ni `P` (salpicaduras).
  - **Agua dormida:** con `water` en `asleep`, el estanque se dibuja pero sin cascadas ni salpicaduras.
  - **Farolitos dormidos:** con `lantern_string` en `asleep`, se dibujan con `emissiveIntensity` 0 y sin halos.
  - Las `hidden` no se construyen.
- [ ] **Step 2: Verificar** en `/demo`:
  - pasando de racha 13 a 14, las matas de pasto y los árboles ya visibles no se mueven (comparar dos capturas);
  - isla completa: draw calls ≤ línea de base + 6;
  - `npx tsc --noEmit` limpio.
- [ ] **Step 3: Commit** — `feat: detalles de la isla segun progreso`

### Task 5: Cablear el progreso (casa, vecino, demo)

**Files:**
- Modify: `components/dojo3d/Dojo3D.tsx`, `components/dojo3d/DojoScene.tsx`, `components/dojo/DojoRoom.tsx`, `app/page.tsx`, `app/dojo/[username]/page.tsx`, `app/demo/DemoClient.tsx`

**Interfaces:**
- Consumes: `slotStates`, `progressFromRow`, `FULL_PROGRESS`, `START_PROGRESS` (Task 2); `get_island_state` (Task 1).
- Produces: `Dojo3DProps.progress?: IslandProgress` (si falta → `FULL_PROGRESS`, para landing y vistas sin perfil); `DojoRoom` acepta `progress: IslandProgress`.

- [ ] **Step 1: Implementar:**
  - `app/page.tsx` llama `supabase.rpc('get_island_state', { p_user: user.id })` junto a las otras consultas y pasa `progressFromRow(data)`.
  - `app/dojo/[username]/page.tsx` hace lo mismo con `profile.id`.
  - Si la RPC falla: `START_PROGRESS` y `console.error`.
  - `DojoScene` calcula `slotStates(progress)` con `useMemo` y lo pasa a `Island` e `IslandProps`.
  - `/demo`: controles "−1 día / +1 día" de racha y "Nivel −/+", sobre un `IslandProgress` en estado. Arranca en `{ level: 4, bestStreak: 10, effectiveStreak: 10, hasCompletedTask: true }`.
- [ ] **Step 2: Verificar:**
  - `npx next build` OK;
  - en `/demo` los controles hacen aparecer y dormir piezas;
  - con el usuario demo (lo prueba el usuario; Claude no inicia sesión), anotar lo que hay que mirar en el resumen final.
- [ ] **Step 3: Commit** — `feat: la isla muestra el progreso real del dueno`

### Task 6: Piedritas en lugares vacíos

**Files:**
- Create: `components/dojo3d/SlotMarkers.tsx`
- Modify: `components/dojo3d/DojoScene.tsx`, `components/dojo3d/Dojo3D.tsx`

**Interfaces:**
- Consumes: `ISLAND_LADDER`, `lockLabel`, `SlotState` (Task 2).
- Produces: `SlotMarkers({ states, onTap }: { states: Record<SlotId, SlotState>; onTap: (id: SlotId) => void })`.

- [ ] **Step 1: Implementar.**
  - **Piedrita:** una por slot `hidden`, en `marker`: canto rodado bajo (≈0.12 de alto), color de piedra del tema.
  - **Brillo:** un `Points` con un pulso suave hecho con material emisivo, sin luces.
  - **Instancias:** una sola `InstancedMesh` para todas las piedritas.
  - **Toque:** se detecta en el `onPointerDown` de esa malla con `instanceId`.
  - **Etiqueta:** `Dojo3D` muestra durante 2.2 s una pastilla DOM (estilo oscuro/ámbar como el resto) con `lockLabel`.
  - **Ocultas:** las piedritas no se montan cuando `editing` es verdadero.
- [ ] **Step 2: Verificar** en `/demo` (390×844): con racha 2, tocar la piedrita del torii muestra `🔒 Racha 7 · Torii`; en modo Decorar no hay piedritas; sin errores en consola.
- [ ] **Step 3: Commit** — `feat: lugares vacios de la isla con requisito al tocar`

### Task 7: Celebración de pieza nueva

**Files:**
- Create: `components/dojo3d/useNewSlots.ts`, `components/dojo3d/SlotDrop.tsx`
- Modify: `components/dojo3d/DojoScene.tsx`, `components/dojo3d/Dojo3D.tsx`, `components/dojo3d/Island.tsx`

**Interfaces:**
- Consumes: `slotStates`, `ISLAND_LADDER` (Task 2); `isolate`/`slotGroups` (Task 4); `celebrate.reward` (`lib/celebrate.ts`); `DropBurst` (exportarlo desde `IslandDecor.tsx`).
- Produces:
  - `useNewSlots(ownerId: string | undefined, states: Record<SlotId, SlotState>, opts: { celebrateFirstLoad: boolean }): { pending: SlotId[]; done: (id: SlotId) => void }`.
  - `Dojo3DProps.ownerId?: string` y `Dojo3DProps.celebrate?: boolean` (sólo la isla propia pasa `true`).

- [ ] **Step 1: Implementar.**
  - **Registro de vistas:** clave `island-seen:v1:<ownerId>` en `localStorage`. "Ganada" = estado distinto de `hidden`.
  - **Primera carga sin registro:** guarda todo como visto y devuelve `pending` vacío, salvo que `celebrateFirstLoad` sea verdadero (lo usa el tutorial en la Task 8).
  - **Errores de `localStorage`:** se ignoran y `pending` queda vacío.
  - **Escalonado:** las piezas pendientes se aíslan (`isolate`) y caen de a una, cada 700 ms. Usan la misma caída que los objetos decorativos (subir 0.38 y bajar en 0.2 s con aplastamiento), con `DropBurst` y `celebrate.reward({ text: '¡Nuevo en tu isla: <name>!' })`.
  - **Al terminar** cada caída, `done(id)` la marca como vista y la pieza vuelve a las mallas fusionadas.
  - **Isla de vecino:** sin celebración.
- [ ] **Step 2: Verificar** en `/demo` (pasar `ownerId="demo"` y `celebrate`): subir la racha de 6 a 7 hace caer el torii con polvo y aviso; recargar no lo repite; en incógnito no hay errores.
- [ ] **Step 3: Commit** — `feat: las piezas nuevas caen del cielo con celebracion`

### Task 8: Tutorial de primera vez

**Files:**
- Create: `lib/tutorial.ts`, `components/tutorial/TutorialCoach.tsx`
- Modify: `app/layout.tsx` (montarlo), `components/dojo/NewTaskModal.tsx` o `TaskManager.tsx` (avance al crear), `components/dojo/TaskItem.tsx` (avance al completar), `app/shop/page.tsx` (avance al comprar decor), `components/dojo/DojoRoom.tsx` (avance al colocar), `app/dojo/[username]/page.tsx` (avance al visitar), y los elementos con `data-tutorial`.

**Interfaces:**
- Consumes: `tutorial_step` y `claim_welcome_gift` (Task 1); `celebrateFirstLoad` (Task 7); `celebrate.coins` (`lib/celebrate.ts`).
- Produces:
  - `lib/tutorial.ts`: `TUTORIAL_DONE = 99`, `tutorial.reached(step: number): void` (avanza si el paso actual es `step - 1`, guarda en `profiles.tutorial_step` y emite un evento) y `onTutorial(fn)`.
  - Marcadores `data-tutorial`: `"island"`, `"new-task"`, `"task-check"`, `"nav-shop"` (enlace visible a `/shop`), `"buy-decor"`, `"decorate"`, `"neighbor"`.

| Paso | Dónde | Señala | Texto | Avanza cuando |
|---|---|---|---|---|
| 1 | `/` | `island` | "Esta es tu isla. Crece con tu constancia." + botón "¡Vamos!" | toca el botón |
| 2 | `/missions` | `new-task` | "Creá tu primera misión" | se crea una tarea |
| 3 | `/missions` | `task-check` | "Completala para ganar monedas" | `complete_task` OK |
| 4 | `/` | `island` | "¡Mirá! Tu primer camino" + regalo de 100 de oro | cae el camino (Task 7 con `celebrateFirstLoad`) y se cobra `claim_welcome_gift` |
| 5 | `/shop` (pestaña Isla) | `nav-shop` → `buy-decor` | "Comprá tu primer objeto" | compra decor OK |
| 6 | `/` | `decorate` | "Ponelo donde quieras" | `onPlace` OK |
| 7 | `/` | `neighbor` | "Visitá la isla de un vecino" | se abre `/dojo/[username]` → `TUTORIAL_DONE` |

- [ ] **Step 1: Implementar.**
  - **Globito:** se posiciona junto al elemento señalado (busca `document.querySelector('[data-tutorial=…]')` en cada paso), con una flecha.
  - **Saltar:** "Saltar tutorial" siempre visible; pone `TUTORIAL_DONE`.
  - **Navegación:** si el elemento señalado está en otra ruta, el globito dice adónde ir ("Tocá Misiones abajo").
  - **Fin:** con `tutorial_step >= 99` no se monta nada.
  - **Sin vecinos:** el paso 7 se completa solo.
- [ ] **Step 2: Verificar:**
  - `npx tsc --noEmit` y `npx eslint` de los archivos tocados sin errores nuevos;
  - `npx next build` OK;
  - en `/demo` no aparece el tutorial (no hay perfil);
  - preparar un script `scripts/reset-tutorial.js <email>` que ponga `tutorial_step = 0`, `welcome_gift_claimed = false` y borre las tareas pendientes de ese usuario, para que el usuario lo pruebe.
- [ ] **Step 3: Commit** — `feat: tutorial de primera vez con regalo de bienvenida`

### Task 9: Verificación final y deploy

- [ ] **Step 1:** Correr:
  - `node --test scripts/tests/`
  - `npx tsc --noEmit`
  - `npx eslint .` (sólo los 3 errores previos)
  - `npx next build`
  - `node --env-file=.env.local scripts/smoke-test-progress.js`

  Expected: todo verde.
- [ ] **Step 2:** En `/demo` a 390×844, recorrer racha 0 → 45 y nivel 1 → 5:
  - cada pieza aparece y se duerme bien;
  - no se mueve nada;
  - las piedritas funcionan;
  - consola limpia.
- [ ] **Step 3:** `git push origin main` (deploy en Vercel). Avisarle al usuario qué probar con `ninja.demo@example.com` después de correr `scripts/reset-tutorial.js`.
