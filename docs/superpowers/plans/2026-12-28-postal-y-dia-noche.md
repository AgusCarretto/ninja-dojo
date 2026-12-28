# Postal + día y noche Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Postal vertical para compartir la isla y ciclo de día/noche en los fondos de día.

**Architecture:** Lógica pura en módulos `.ts` testeados con `node --test` (fase horaria, tema por fase, pose de la cámara de postal, textos). La escena R3F consume esos módulos; la postal se renderiza en el mismo canvas con una cámara propia a 1080×1920 y se compone en un canvas 2D.

**Tech Stack:** Next 16, React 19, three 0.188, R3F 9, drei; tests `node --test "scripts/tests/*.test.mjs"`.

**Spec:** docs/superpowers/specs/2026-12-28-postal-y-dia-noche-design.md

## Global Constraints

- Solo `sunrise` y `dawn_mist` cambian con la hora; `bamboo_night`, `starry_night`, `temple_fire` nunca.
- Fases: mañana [6,10), día [10,18), atardecer [18,21), noche [21,6) en hora local.
- Mañana = tema actual sin cambios.
- Postal 1080×1920; botón solo en el dojo propio, oculto decorando y durante escenas de zona.
- Textos en español rioplatense. Sin cambios de base de datos.
- Módulos testeados importan solo con rutas relativas y extensión `.ts` (nada de `@/`), salvo `import type`.

## Review Focus

- Cambio de fase con la escena abierta (intervalo): no debe romper materiales ni dejar niebla vieja.
- Captura en un celu con `dpr` alto: la vista normal debe volver a su tamaño sin un cuadro en negro.
- `navigator.canShare` ausente o que rechaza archivos: queda Guardar, sin error.
- Usuario cancela el menú de compartir (AbortError): no mostrar error.
- Nivel 1 (sin islitas abiertas) y nivel 10 (todas): la postal encuadra bien en ambos.

---

### Task 1: Módulo de ciclo día/noche

**Files:**
- Create: `components/dojo3d/day-cycle.ts`
- Test: `scripts/tests/day-cycle.test.mjs`

**Interfaces:**
- Produces: `type DayPhase = 'morning'|'day'|'dusk'|'night'`; `DAY_PHASES: DayPhase[]`; `dayPhase(hour: number): DayPhase`; `cyclesWithTime(variant: BgVariant): boolean`; `themeForPhase(theme: SceneTheme, variant: BgVariant, phase: DayPhase): SceneTheme` (misma referencia si no cambia); `landscapeGrade(variant, phase): Grade | null` con `Grade = { tint: string; amount: number; gain: number }`; `gradeHex(hex: string, g: Grade | null): string`; `PHASE_LABEL: Record<DayPhase,string>`.
- `SceneTheme` gana `celestialPos?: [number,number,number]`.

- [ ] Step 1: tests — `dayPhase(6)='morning'`, `(9.99)='morning'`, `(10)='day'`, `(17)='day'`, `(18)='dusk'`, `(21)='night'`, `(0)='night'`, `(5)='night'`; `cyclesWithTime('sunrise')` y `('dawn_mist')` true, los otros tres false; `themeForPhase(t,'sunrise','morning') === t`; `themeForPhase(t,'starry_night','day') === t`; noche de sunrise: `celestial='moon'`, `stars>0`; día de sunrise: `celestial='sun'`, `stars===0`, `ambient > t.ambient`; `gradeHex('#ff0000', null)==='#ff0000'`; `gradeHex(x, landscapeGrade('sunrise','night'))` más oscuro (luminancia menor) que x.
- [ ] Step 2: correr, ver FAIL (módulo no existe).
- [ ] Step 3: implementar (paletas por fase a mano para los 2 fondos; grade = mezcla hacia `tint` por `amount` y multiplica por `gain`).
- [ ] Step 4: correr suite, PASS. Commit `feat: ciclo de dia y noche (logica)`.

### Task 2: Día y noche en la escena

**Files:**
- Modify: `components/dojo3d/theme.ts` (campo `celestialPos`), `Sky.tsx` (usa `celestialPos` en `getGlow` y `Celestial`), `Landscape.tsx` (`build` recibe `grade` y lo aplica a todos los colores del spec; clave incluye fase), `DojoScene.tsx` (estado `phase` con intervalo de 60 s, prop `phase?` que fuerza; tema = `themeForPhase`; `fog` y `Island` con key `${variant}-${phase}`; `NightContext`), `Island.tsx` (`StoneLantern` con halo sprite si noche), `Dojo3D.tsx` (prop `phase?` pasa a la escena; etiqueta del lugar suma la fase si cicla), `app/demo/DemoClient.tsx` (chip que recorre fases).

- [ ] Step 1: implementar.
- [ ] Step 2: `npx tsc --noEmit` limpio; eslint sin errores nuevos.
- [ ] Step 3: ver en `/demo` las 4 fases de `sunrise` y `dawn_mist` y que `starry_night` no cambia; sin errores de consola; draw calls de la noche ≤ +5 respecto de la mañana.
- [ ] Step 4: Commit `feat: dia y noche segun la hora en los fondos de dia`.

### Task 3: Lógica de la postal

**Files:**
- Create: `lib/share/postcard.ts`
- Test: `scripts/tests/postcard.test.mjs`

**Interfaces:**
- Consumes: `zoneStates`/`ZONES` de `lib/island/zones.ts`.
- Produces: `POSTCARD = { width: 1080, height: 1920 }`; `postcardPose(level: number): { target: [number,number,number]; position: [number,number,number]; fov: number }`; `postcardLines({ username, level, streak }): { name: string; level: string; streak: string }`; `shareUrl(origin: string, username: string): string`; `shareText(url: string): string`.

- [ ] Step 1: tests — `shareUrl('https://x.app','ninja demo')==='https://x.app/dojo/ninja%20demo'`; `shareText(u)` contiene `u` y "Mi Camino Ninja"; `postcardLines({username:'kai',level:3,streak:1}).streak==='🔥 1 día de racha'` y con 5 `'🔥 5 días de racha'`, `.level==='Nivel 3'`; streak 0 → `'Fuego por encender'`; `postcardPose(10)` posición más lejos del target que `postcardPose(1)`; en ambas el target cae dentro del radio del archipiélago y la cámara está por encima (y > 4).
- [ ] Step 2: FAIL. Step 3: implementar. Step 4: PASS. Commit `feat: logica de la postal`.

### Task 4: Foto y hoja para compartir

**Files:**
- Create: `components/dojo3d/capture-store.ts` (pedido de captura con promesa), `components/dojo/PostcardSheet.tsx` (compone el canvas 2D, vista previa, Compartir/Guardar).
- Modify: `DojoScene.tsx` (`CaptureDirector`: en `useFrame` atiende el pedido: `setPixelRatio(1)`, `setSize(1080,1920,false)`, cámara de `postcardPose(level)`, `gl.render`, `toDataURL('image/jpeg',0.92)`, restaura tamaño/dpr y vuelve a renderizar con la cámara normal), `Dojo3D.tsx` (prop `postcard?: { username: string; level: number }`; botón 📸 arriba a la derecha), `DojoRoom.tsx` + `app/page.tsx` (pasar `username`), `app/demo/DemoClient.tsx` (postcard demo).

- [ ] Step 1: implementar.
- [ ] Step 2: tsc + eslint + `next build`.
- [ ] Step 3: en `/demo`: botón → vista previa con isla nítida, textos legibles, nivel 1 y nivel 10; la vista normal queda bien después; Guardar descarga; sin errores de consola.
- [ ] Step 4: Commit `feat: postal de la isla para compartir`.
