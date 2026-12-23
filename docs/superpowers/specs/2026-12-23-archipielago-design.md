# Archipiélago: la isla crece por nivel — diseño

Fecha: 2026-12-23 · Estado: aprobado por el dueño en conversación (falta su lectura del documento)

## Intención

Hoy la isla tiene tamaño fijo: se llena de piezas por nivel (2–5) y por racha, pero el
mundo nunca se agranda. El dueño quiere que **subir de nivel abra zonas nuevas**, con un
desbloqueo que se sienta épico ("que sea god cuando se desbloquee la isla nueva"), más
lugar para acomodar lo que se compra, y una cámara que permita recorrer todo.

Por qué por nivel y no por racha: el nivel nunca baja, así que lo ganado queda para
siempre. La racha ya tiene su recompensa visual (el fuego crece y las piezas de racha se
duermen si se corta) y eso no cambia.

La prioridad del producto es lo visual: a la gente la convence lo que ve.

## Objetivos

1. **Islas nuevas por nivel.** Islitas flotantes alrededor de la principal, unidas por
   puentes. Tres en esta tanda:

   | Zona | Nivel | Contenido propio (ya decorada al aparecer) |
   |---|---|---|
   | 🎋 Bosque de Bambú | 4 | bambú alto, faroles, puentecito colgante |
   | ♨️ Aguas Termales | 7 | onsen con vapor, rocas, un mono de nieve |
   | 🪷 Jardín Zen | 10 | arena rastrillada, campana, cerezos |

   La lista vive en datos (una tabla de zonas como `ISLAND_LADDER`) para sumar una 4ª y
   5ª (niveles 13 y 16) más adelante sin tocar la lógica.
2. **Zonas bloqueadas visibles.** Se ven entre las nubes, apagadas/desaturadas y con
   bruma, con un cartel "🔒 Nivel 7". Tocarlas muestra el mismo tipo de aviso que los
   lugares vacíos de hoy (`lockLabel`).
3. **Desbloqueo cinematográfico al llegar al dojo.** Cuando el dueño entra a su dojo y
   tiene una zona nueva sin ver:
   1. primero el festejo de subir de nivel (el `LevelUpModal` actual);
   2. al cerrarlo, la cámara viaja a la zona nueva;
   3. la isla sube desde las nubes, el puente se arma tabla por tabla;
   4. sonido, polvo/brillos y un cartel grande con el nombre ("¡Nueva zona: Bosque de Bambú!");
   5. la cámara vuelve sola al fogón.
   Se toca en cualquier momento para saltarlo.

   **Una vez por cuenta, no por celu** *(llamada mía)*: el servidor guarda hasta qué
   zona vio el dueño (`profiles.zones_seen`, el nivel de la última zona festejada). Se
   actualiza al terminar o saltar la escena, solo en el dojo propio. Así:
   - quien ya tiene nivel 4, 7 o 10 cuando esto sale **sí ve la escena** una vez (es el
     momento que el dueño quiere que se viva);
   - en un celu nuevo no se repite;
   - si falla la carga del progreso o de `zones_seen`, no se festeja nada esa vez (se
     muestra el archipiélago tal cual) y no se marca nada.
   - Varias zonas pendientes juntas se muestran una detrás de la otra, en orden de
     nivel, cada una con su cartel (la vuelta al fogón solo al final).
   - Si no hay festejo de nivel para mostrar (ese nivel ya se festejó antes, o en otro
     celu), la escena de la zona arranca sola al llegar.
4. **Más lugar para decorar.** Los objetos de la tienda se pueden colocar en cualquier
   isla desbloqueada, no en las bloqueadas ni en los puentes.
5. **Cámara libre.** Arrastrar con un dedo mueve la cámara por el archipiélago (paneo),
   pellizcar acerca/aleja; con mouse: arrastrar + rueda. Límites: no se sale más allá de
   las islas ni se acerca hasta atravesar cosas. Botón 🔥 siempre visible que vuelve al
   fogón con una transición suave. Ya no vuelve sola al centro a los 3 s.
6. **Modo decorar con la misma cámara**, para ir a cualquier isla a poner cosas. El
   botón para salir ("Listo") tiene que verse y tocarse bien en un celu chico
   (360×740) sin quedar tapado por la barra de arriba ni por la de abajo.
7. **Lo ganado se ve al volver al dojo.** Las sorpresas (piezas nuevas, nivel nuevo,
   zona nueva) se festejan al llegar al dojo, no en la pantalla de Misiones:
   - el `LevelUpModal` se saca de `/missions` (hoy salta ahí y deja el nivel marcado como
     visto, así que en el dojo ya no se nota);
   - su registro de "último nivel festejado" pasa al servidor (`profiles.level_seen`,
     por cuenta; hoy es una clave `ninja_level` de localStorage compartida por todas las
     cuentas del celu) y solo se usa/marca en el dojo propio *(llamada mía)*;
   - en Misiones, al subir de nivel, solo un aviso chico: "¡Nivel N! Volvé al dojo a ver
     qué cambió" *(llamada mía: empuja a volver sin gastar la sorpresa)*;
   - las piezas ya están pensadas para caer al llegar; el dueño dijo que en el celu las
     vio ya puestas. Hay que reproducirlo: si pasa, es un error y se arregla; si no se
     reproduce con la versión actual, se deja constancia.
   - Orden al llegar: nivel → zona nueva → piezas nuevas que caen.
8. **Subir de nivel más rápido.** Con 5–10 misiones por día (≈50–100 XP; normal 10, jefe
   50) el nivel 5 tiene que llegar en alrededor de una semana, no en un mes.
   Nueva curva: **XP para pasar del nivel L al L+1 = 50 + 25·L** (antes 100·L).

   | Nivel | XP total | Con ~70 XP/día |
   |---|---|---|
   | 2 | 75 | 1 día |
   | 4 | 300 | ~4 días → Bosque de Bambú |
   | 5 | 450 | ~1 semana |
   | 7 | 825 | ~12 días → Aguas Termales |
   | 10 | 1575 | ~3 semanas → Jardín Zen |
   | 15 | 3325 | ~7 semanas |

   La fórmula se define en un solo lugar del lado del cliente (`lib/`) y en una función
   SQL usada por la lógica de completar misión. Todas las barras de XP (`TopUserBar`,
   `LevelProgress`, ranking de Social) usan la nueva. Las piezas por nivel (2–5) y los
   requisitos de nivel de la tienda quedan como están: simplemente llegan antes.
   Usuarios existentes *(llamada mía)*: la migración corre una sola vez el mismo bucle
   de subida con la curva nueva sobre su `xp` actual (que es la XP dentro del nivel).
   Nadie pierde XP: el que tenía de sobra sube de nivel en ese momento, aunque sean
   varios niveles, y al entrar al dojo ve el festejo de nivel y las zonas que haya
   ganado. Ninguna barra queda pasada del 100 %. Son pocos usuarios y con poco avance,
   así que el salto es chico. Los logros de nivel 5 y 10 (100 y 300 de oro) quedan
   igual: llegan antes, como todo lo demás.

## No objetivos (esta tanda)

- Zonas 4 y 5 (quedan previstas en datos, sin arte).
- Expandir por racha, comprar terreno con monedas, mover las islas de lugar.
- Caminar con el ninja entre islas, día/noche, eventos de temporada.
- Cambiar las piezas de la isla principal, la escalera de racha o el fuego.

## Anti-objetivos (sería un fracaso aunque funcione)

- Que en el celu baje la fluidez de forma notable: hoy la isla llena está en ~102 draw
  calls; las islas bloqueadas tienen que costar muy poco.
- Que el arte de las islas nuevas se vea más pobre o de otro estilo que la principal.
- Que el desbloqueo se repita, se pierda (por ejemplo si falla la carga del progreso),
  o salte en la isla de un vecino como si fuera propia.
- Que un objeto ya colocado quede inválido o desaparezca con la migración.
- Que la cámara libre haga sentir "perdido" al jugador: el fogón siempre a un toque.

## Restricciones

- Next 16 / React 19 con reglas del React Compiler; three 0.188, R3F 9, drei. Mismas
  reglas que la tanda anterior (sin setState sincrónico en efectos, sin `Math.random` en
  render, sin luces dentro de piezas: solo emisivo, sin líneas `precision` en shaders).
- Base compartida entre producción y desarrollo: migración con
  `npx supabase migration new`, aplicada con `scripts/apply-migration.js`, con smoke test
  que corre en transacción y hace rollback.
- `island_items` hoy tiene `CHECK (x*x + z*z <= 34)`: solo isla principal. Hay que
  reemplazarlo por una regla que acepte también las islas nuevas, y el servidor debe
  rechazar posiciones en zonas que el dueño todavía no desbloqueó (es solo trampa
  cosmética, pero no se debe poder).
- Visitas: `/dojo/[username]` ve el archipiélago del vecino según su nivel, sin
  cinemática y sin marcar nada como visto.
- `/demo` tiene que poder mostrar todo: chips de nivel hasta 10 y la cinemática.
- Entregar en partes chicas revisadas; push a `main` = producción, solo con OK del dueño.

## Enfoques considerados

- **A) Archipiélago: islitas separadas unidas por puentes** — elegido. Es lo más vistoso,
  cada zona se siente un lugar propio, la cámara tiene a dónde viajar y el desbloqueo
  puede ser una escena (sube de las nubes, se arma el puente). El dueño lo imaginaba al
  revés pero le gustó más este.
- B) La isla principal se agranda en anillos. Más simple y todo junto, pero el
  desbloqueo luce menos y no hay "lugar nuevo". Descartado.

## Decidido por el dueño

- Zonas por nivel, nunca por racha; la racha sigue moviendo el fuego.
- Archipiélago con puentes; desbloqueo épico.
- Cámara que se mueve + botón para centrar en el fogón.
- Salir de decorar tiene que verse bien.
- Lo ganado (piezas, nivel) se nota al volver al dojo, no en Misiones.
- Subir de nivel más rápido con 5–10 misiones por día.

## Llamadas mías (el dueño puede corregirlas)

- Tres zonas en esta tanda con niveles 4, 7 y 10 y esos temas.
- La curva 50 + 25·L.
- El aviso chico en Misiones al subir de nivel.
- Paneo con un dedo + pellizco (no rotación libre).
- Zonas bloqueadas visibles entre nubes con cartel.

## Lo que queda al constructor

- Ubicación exacta de cada islita y forma de cada puente (deben dejar a la isla
  principal encuadrada en la vista inicial con las otras asomando).
- Tamaño de cada islita y cuánto lugar libre deja para decorar.
- Cómo se dibujan barato las bloqueadas, sombras que alcancen a las islas nuevas,
  duración y curvas de la cinemática, sonido.
- Si la validación del servidor es una función, un trigger o ambas.
- Cómo se reproduce y arregla (si existe) el caso de "las piezas ya estaban puestas".
