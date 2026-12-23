# Isla progresiva + tutorial — diseño

Fecha: 23/12/2026 · Rama: `main` (deploy automático en Vercel) · Primera tanda de dos (la segunda es la expansión del terreno).

## Intención

Hoy todo usuario, nuevo o no, ve la isla 3D completa (tarima, torii, árboles, pagoda, cascada…). No hay sensación de progreso: la isla no cuenta tu historia. Queremos que **cada isla arranque casi vacía (tatami + fogón + ninja) y se vaya llenando sola** a medida que la persona avanza, para que la constancia se *vea*. Lo visual es lo que convence a la gente: el crecimiento de la isla es la recompensa principal del juego, por encima de los números.

Además, un **tutorial corto** que lleve a la persona nueva por el ciclo completo en sus primeros minutos.

## Objetivos

- Isla inicial mínima: tatami (tarima), fogón, ninja, pasto/roca base y rocas flotantes.
- Las piezas fijas del escenario aparecen según una **escalera** de nivel y racha (tabla abajo).
- **Racha cortada = piezas apagadas, no perdidas** (opción B, decidida por el usuario): las piezas de racha cuyo umbral supera la racha *actual* se muestran "dormidas"; se vuelven a prender una por una al recuperar la racha. Nunca desaparecen una vez ganadas.
- Lugares vacíos marcados con una piedrita brillante; al tocarla dice qué falta ("🔒 Racha 7 · Torii").
- Cuando se gana una pieza nueva: cae del cielo con polvo + confeti + aviso ("¡Nuevo en tu isla: Torii!").
- Tutorial de primera vez: crear primera misión → completarla → ver aparecer el camino → comprar y colocar el primer objeto → visitar un vecino.
- Los vecinos ven tu isla con el mismo estado (piezas ganadas, dormidas y vacías) que vos.
- `/demo`: control para adelantar nivel/racha y mostrar cómo crece la isla.

## No-objetivos (esta tanda)

- Expansión del terreno (más superficie, puente, segunda isla): tanda 2.
- Piezas nuevas de escenario: se usan las que ya existen.
- Cambiar la economía, la tienda o los objetos decorativos comprados (siguen igual, se colocan donde siempre).

## Anti-objetivos (fracaso aunque funcione)

- Que alguien sienta que **perdió** algo por cortar la racha.
- Que la isla vacía se vea pobre o rota: tiene que verse como "un comienzo lindo", con el fogón como protagonista.
- Que baje el rendimiento en celulares de gama media (hoy lo fijo se dibuja en pocas mallas a propósito).
- Un tutorial largo o que no se pueda saltear.

## Escalera (decidida; los números se ajustan en una constante)

| Disparador | Pieza(s) | ¿Se duerme si baja la racha? | Cómo se ve dormida |
|---|---|---|---|
| Inicio | tatami/tarima + escalón, fogón, ninja, pasto, roca, rocas flotantes | — | — |
| 1ª misión completada | camino de piedras | no | — |
| Nivel 2 | soporte de katana | no | — |
| Nivel 3 | juego de té (sobre la tarima) | no | — |
| Nivel 4 | estandarte (nobori) | no | — |
| Racha 2 | farol de piedra izquierdo | sí | luz apagada |
| Racha 3 | farol derecho + flores/flora baja | sí | farol apagado, flores cerradas/apagadas |
| Racha 5 | primer cerezo | sí | sin flores (ramas desnudas) |
| Racha 7 | torii | sí | desaturado/gris |
| Racha 10 | dos árboles más | sí | desaturados, sin flores |
| Racha 14 | colina + cascada + estanque + arroyo | sí | agua quieta (sin cascada ni partículas) |
| Racha 21 | guirnalda de farolitos | sí | farolitos apagados |
| Racha 30 | pagoda | sí | sin brillo de shoji/luces |

Piezas que hoy existen y no están en la tabla (bonsái de la tarima, piedras sueltas, árboles restantes, detalles de cada fondo): el builder las asigna al escalón que mejor encaje visualmente, completando la escalera sin dejar huecos grandes (ver "Queda para el builder").

"1ª misión" = al menos una tarea completada alguna vez. "Nivel" = `profiles.level`. Para las de racha, **ganada** = `best_streak ≥ umbral`; **despierta** = `streak_count ≥ umbral`.

## Enfoques considerados

1. **Escalera en código, estado calculado (elegido).** Una constante TS define pieza → disparador. El estado de la isla se calcula del perfil (`level`, `streak_count`, `best_streak`, y si completó alguna tarea). Sólo se agrega `best_streak` a la base. Pro: sin sincronización, los usuarios existentes ven lo que ganaron sin migrar, los vecinos lo ven igual. Contra: cambiar la escalera requiere deploy (aceptable).
2. **Tabla de piezas ganadas en la base**, insertadas por `complete_task`. Más flexible, pero duplica estado derivable y exige migrar a los usuarios existentes.
3. **Regalar las piezas como objetos movibles.** Descartado: cascada, pagoda y estanque son terreno, no se pueden mover.

Elegido por Claude (el usuario delegó el cómo).

## Decisiones de implementación (de Claude, corregibles)

- **Base de datos:**
  - `profiles.best_streak int not null default 0`. Backfill: `best_streak = 0` para todos (ver "Usuarios existentes").
  - `complete_task` actualiza `best_streak = greatest(best_streak, nueva_racha)`.
  - `best_streak` NO entra en las columnas que el cliente puede editar (ya están restringidas por GRANT).
  - Migración con `npx supabase migration new` y aplicación con `scripts/apply-migration.js`, como las anteriores.
- **"Completó alguna misión":** se toma de un dato del perfil para que el vecino también lo pueda ver.
  - Si no hay uno, se agrega `profiles.tasks_completed int`, que `complete_task` incrementa y se backfillea contando `tasks` completadas.
  - El builder elige la vía más simple, pero el vecino tiene que poder verlo sin leer las tareas de otro, que están cerradas por RLS.
- **Racha actual real:** si el usuario no entró hace días, `streak_count` puede estar viejo hasta que algo lo resetee.
  - El estado "despierta/dormida" usa la racha efectiva: si `last_active_date` es anterior a ayer, cuenta como 0 (salvo que el escudo de racha lo cubra, según la lógica que ya existe).
  - Se calcula en un único helper compartido entre la isla propia y la del vecino.
  - **Escudo (decisión de Claude):** para despierta/dormida, el escudo cubre como máximo un día perdido. Si no, alguien ausente hace meses con un escudo guardado se vería despierto para siempre.
  - **Privacidad (decisión de Claude):** el vecino no lee `streak_shields` ni `last_active_date` directo. El estado de la isla de otro sale de una función `SECURITY DEFINER` que devuelve sólo los valores ya calculados (nivel, mejor racha, racha efectiva, si completó alguna misión).
- **Escena 3D:**
  - Hoy `Island.tsx` agrupa lo fijo en un `StaticBatch` y `IslandProps` construye su escena con `props-build.ts` en un solo objeto.
  - Hay que separar por pieza (un grupo por cada slot de la escalera), manteniendo pocas mallas: un batch por estado (ganada-despierta / ganada-dormida), o el criterio de rendimiento que el builder mida mejor.
  - El estado dormido es: color desaturado hacia gris + emisivos apagados + partículas/animaciones de agua pausadas.
  - Al cambiar el estado se remonta el batch (`key`).
- **Zonas reservadas:** los lugares de las piezas no ganadas siguen reservados para el editor de decoración (`freeGround` no cambia), así al ganarlas nunca chocan con objetos del usuario.
- **Piedrita de lugar vacío:**
  - Una por slot no ganado: pequeña, baja, con brillo suave.
  - Al tocarla aparece una etiqueta con candado, requisito y nombre.
  - No se ve en modo decorar.
- **Pieza nueva (celebración):**
  - El cliente guarda en `localStorage` (por usuario) qué slots ya vio ganados.
  - Al cargar la isla con un slot nuevo, éste cae del cielo con la animación de caída de los objetos decorativos (polvo + onda), y se dispara `celebrate` con banner "¡Nuevo en tu isla!".
  - Si gana varios a la vez, caen escalonados.
  - En la isla de un vecino no se celebra.
  - **Primera carga (decisión de Claude):** si no hay registro en `localStorage`, todo lo ganado se marca como visto sin animación, para que no lluevan todas las piezas juntas. La excepción es el usuario en tutorial, que sí ve caer el camino.
- **Tutorial:**
  - Persistido en `profiles` (`tutorial_step int default 0`; el builder puede usar jsonb si le resulta más simple) para que sirva en cualquier dispositivo. Usuarios existentes: también lo ven (arrancan de 0).
  - Pasos: (1) bienvenida sobre la isla vacía: "Esta es tu isla. Crece con tu constancia." (2) crear la primera misión, (3) completarla, (4) ver caer el camino, (5) ir a la tienda → pestaña Isla, comprar un objeto barato, (6) Decorar → colocarlo, (7) visitar un vecino.
  - Formato: globito/coach mark que señala el botón real, con "Saltar tutorial" siempre visible.
  - Un usuario nuevo arranca con oro suficiente para el paso 5 (verificar el oro inicial actual; si no alcanza para el objeto más barato, 60, darle un regalo de bienvenida al llegar a ese paso).
- **`/demo`:**
  - Control simple (slider o botones +1 día / nivel) para simular la progresión.
  - Por defecto arranca en un estado intermedio vistoso.
- **Landing/otras vistas que usan `Dojo3D` sin perfil:** isla completa, como hoy.

## Usuarios existentes (decidido por el usuario)

Todos arrancan de 0: hay poco avance y nadie sostuvo rachas. `best_streak = 0`, sin compensación ni mensaje especial, y todos ven el tutorial.

No se resetea ningún otro dato: nivel, oro, misiones, objetos comprados y logros se conservan (lectura de Claude). Las piezas por nivel y por "1ª misión" aparecen según esos datos, como para cualquiera.

## Restricciones

- Next 16 (leer `node_modules/next/dist/docs/` ante dudas), React 19 con reglas del compilador: nada de setState en efectos, nada de `Math.random` en render, no mutar valores de `useMemo` en `useFrame`.
- Shaders sin líneas `precision`; no agregar luces dentro de piezas (recompila todos los shaders). Los "faroles apagados" se logran con emisivo, no con luces.
- Supabase: RLS + GRANTs explícitos; funciones `SECURITY DEFINER` con `search_path = ''`.
- Archivos con CRLF.
- Rendimiento: mantener el número de draw calls de la isla completa en el orden de hoy; probar en vista celular 390×844.
- Entregar en partes chicas y revisables, con commits en `main` (deploy automático; no romper producción a mitad de camino).

## Queda para el builder

- Asignación exacta de piezas no listadas en la tabla a escalones, y cómo se ve la escalera en cada fondo/variante (`IslandProps` recibe `variant`).
- Estrategia concreta de batching por pieza.
- Diseño visual de la piedrita y de los globitos del tutorial (estilo coherente con la UI actual: oscuro, ámbar, redondeado).
- Orden de las partes de entrega.
