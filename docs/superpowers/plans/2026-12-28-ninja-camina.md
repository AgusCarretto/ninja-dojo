# Ninja que camina Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El ninja se levanta, pasea por la isla y las islitas abiertas sin atravesar nada, mira cosas y vuelve a meditar.

**Architecture:** Lógica pura testeada: mapa caminable + A* sobre grilla (`lib/island/ninja-walk.ts`) y un "cerebro" por pasos (`components/dojo3d/ninja-brain.ts`) que dado el estado y `dt` devuelve posición/rumbo/postura. `Ninja.tsx` gana piernas de pie y animación de paso leyendo un ref `gait`; el almohadón queda en su lugar.

**Tech Stack:** three 0.188, R3F 9; tests `node --test "scripts/tests/*.test.mjs"`.

**Spec:** docs/superpowers/specs/2026-12-28-ninja-eventos-regalos-design.md (parte 1)

## Global Constraints

- Radio del ninja 0.22. Velocidad ~0.85 u/s. Piso del pasto y = 0; tarima y = `DECK_TOP` (0.22); puente y = sag(t) = −0.05 − 0.28·sin(πt).
- Nunca pisa: piezas fijas de `layout.ts` (salvo tarima y camino de piedras), el fogón (círculo (0, −0.3) r 0.6), objetos colocados (radio de `DECOR_BY_ID`), `blocked` de las islitas, agua.
- Solo islitas abiertas (`zoneStates(level)`), por su puente.
- Sin racha o decorando → vuelve al almohadón y se sienta. De noche medita más.
- Hogar: (−1.15, 0.5), rumbo 0.55. Módulos testeados con imports relativos `.ts`.
- +4 llamadas de dibujo como máximo.

## Review Focus

- Objeto colocado encima del camino mientras camina: re-planifica, no lo atraviesa.
- Bajar de nivel / islita que deja de estar abierta mientras está en ella: vuelve por el puente o, si no hay camino, aparece en el hogar.
- Salir de decorar con el ninja sentado: retoma el paseo sin saltos.
- Toques repetidos mientras camina.
- Pestaña oculta (dt grande): no se teletransporta a través de cosas.

---

### Task 1: Mapa caminable y caminos

**Files:** Create `lib/island/ninja-walk.ts`; Test `scripts/tests/ninja-walk.test.mjs`

**Interfaces — Produces:** `NINJA_R = 0.22`; `HOME = { x: -1.15, z: 0.5, yaw: 0.55 }`; `type Obstacle = { x, z, r }`; `obstaclesFrom(items: {item_id, x, z, placed}[]): Obstacle[]`; `walkable(x, z, level, obs): boolean`; `groundY(x, z, level): number`; `segmentClear(a, b, level, obs): boolean`; `planPath(from, to, level, obs): {x,z}[] | null` (sin `from`, termina en `to`); `pointsOfInterest(level, obs): { x, z, faceX, faceZ }[]`.

- [ ] Tests: hogar caminable; centro del fogón, torii, estanque, árbol, agua (8, 8) no; islita bambú no caminable en nivel 3 y sí en nivel 4; punto sobre el puente del bambú caminable en nivel 4 y `groundY` ahí < 0; `groundY` en el hogar = 0.22 y en (0, 4) = 0; un objeto en (2, 3) r 0.6 bloquea ese punto; `planPath(hogar → centro bambú, 4)` no nulo, cada tramo pasa `segmentClear`, y algún punto del camino cae sobre el puente; `planPath(hogar → bambú, 3)` nulo; `planPath` rodea un objeto puesto en medio de un tramo recto; todos los `pointsOfInterest` caminables.
- [ ] FAIL → implementar (grilla 0.35, A* 8 vecinos, alisado por visibilidad) → PASS. Commit `feat: mapa caminable del ninja`.

### Task 2: Cerebro del ninja

**Files:** Create `components/dojo3d/ninja-brain.ts`; Test `scripts/tests/ninja-brain.test.mjs`

**Interfaces — Consumes:** Task 1. **Produces:** `createBrain(seed): Brain`; `stepBrain(b, ctx: { level, obs, awake, night, editing }, dt): void` (dt se recorta a 0.1); campos `b.x, b.y, b.z, b.yaw, b.stand (0 sentado … 1 parado), b.phase, b.speed (0…1), b.mode ('sit'|'rise'|'walk'|'look'|'settle')`; `tapBrain(b, faceYaw)`.

- [ ] Tests (simulación con dt 1/30): arranca sentado en el hogar; despierto, en ≤ 60 s simulados se levanta y camina; durante 400 s cada posición es caminable (o está en el hogar sentado) y nunca avanza más de 0.1 por paso; con `awake=false` en ≤ 40 s vuelve al hogar con `stand < 0.05`; con `editing=true` lo mismo; tras `tapBrain` caminando, `speed` llega a 0 y luego sigue; si se agrega un obstáculo sobre su camino, no lo atraviesa.
- [ ] FAIL → implementar → PASS. Commit `feat: cerebro del ninja`.

### Task 3: Piernas, paso y conexión a la escena

**Files:** Modify `components/dojo3d/Ninja.tsx` (prop `gait?: RefObject<Brain>`; almohadón fijo en el hogar; cuerpo en `gait.x,y,z,yaw`; piernas de pie: dos mallas con pivote en la cadera, balanceo `sin(phase)`; rebote y giro de torso; aura y levitación solo sentado; piernas cruzadas solo sentado), `components/dojo3d/DojoScene.tsx` (`NinjaWalker`: crea el brain, `stepBrain` en `useFrame` con obstáculos de `decor`, `night`, `editing`, `awake`; toque → `tapBrain` mirando a la cámara).

- [ ] tsc + eslint sin errores nuevos.
- [ ] `/demo`: se levanta, camina con paso, cruza al bambú en nivel 4, rodea objetos, vuelve y se sienta; romper racha → vuelve y duerme; decorar → vuelve; draw calls +≤4; sin errores de consola.
- [ ] Commit `feat: el ninja camina por la isla`.
