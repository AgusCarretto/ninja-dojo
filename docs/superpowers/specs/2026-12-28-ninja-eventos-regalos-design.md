# Ninja que camina, eventos de temporada y regalos — diseño

Fecha: 2026-12-28 · Estado: aprobado en el chat (las cuatro opciones recomendadas)

Tres proyectos independientes, en este orden: 1) ninja, 2) eventos, 3) regalos. Cada uno se
planifica, se construye, se revisa y se sube por separado.

## Por qué

"A la gente le convence lo visual." Un ninja que vive en su isla la hace sentir propia; los
eventos dan motivos para volver en fechas puntuales; los regalos suman lo social entre aliados.

---

## 1. El ninja camina por la isla

- Piernitas chibi con paso: caderas que balancean las piernas, brazos que acompañan, cuerpo
  que sube y baja al pisar, cabeza que mira alrededor. Sentado sigue igual que hoy (almohadón
  junto al fogón); el almohadón queda en su lugar cuando se levanta.
- Comportamiento (máquina de estados): medita en el almohadón → se levanta → camina a un punto
  → mira (se para unos segundos, gira la cabeza) → a veces sigue a otro punto → vuelve y se
  sienta. Puntos de interés: los objetos colocados (se para delante y lo mira), los faroles, el
  torii, bordes con vista y las islitas abiertas (cruza el puente).
- Sin racha (fuego apagado): vuelve al almohadón y duerme, como hoy. De noche (fase noche o
  fondo nocturno) pasea menos y medita más junto al fuego.
- Decorando: vuelve al almohadón y se queda quieto (no estorba al colocar).
- Tocarlo: se frena, mira a la cámara y hace la reacción feliz de siempre.
- No atraviesa objetos ni piezas fijas: el camino se arma con tramos rectos que se chequean
  contra lo ocupado; a una islita va por su puente.
- Rendimiento: no más de +4 llamadas de dibujo; nada de física.

## 2. Eventos de temporada (hemisferio sur, hora de Uruguay/Argentina UTC−3)

- **Año Nuevo** (28 dic – 6 ene): fuegos artificiales sobre la isla (se notan más al atardecer
  y de noche). Objeto exclusivo: **Kadomatsu** (adorno de bambú y pino de Año Nuevo).
- **Verano** (21 dic – 20 mar): más luciérnagas al atardecer/noche y brillo de sol. Objeto:
  **Fūrin** (campanita de viento).
- **Otoño** (21 mar – 20 jun): hojas rojas de arce cayendo. Objeto: **Arce Momiji**.
- **Invierno** (21 jun – 20 sep): nieve cayendo y pasto con escarcha. Objeto: **Muñeco de nieve**.
- **Primavera** (21 sep – 20 dic): lluvia de pétalos de sakura más intensa. Objeto: **Manta de
  Hanami** (manta con dango y té).
- Los objetos de evento solo se compran mientras dura su evento (lo valida el servidor). Si lo
  compraste, es tuyo para siempre. En la tienda aparecen en una franja "Solo por tiempo
  limitado" con cuántos días quedan.
- Cartel chico en el dojo durante el evento ("🎆 Año Nuevo") al entrar.
- La demo tiene un chip para ver cada evento.

## 3. Regalos entre aliados

- En la ficha de un objeto de la tienda: botón **Regalar** → elegís un aliado (amistad aceptada)
  → lo pagás vos con tu oro. Mismas reglas que comprar (nivel del que regala, oro, objeto de
  evento solo durante el evento, isla del otro no llena). No se regalan monedas.
- Al otro le queda guardado el objeto marcado como regalo, con quién lo mandó.
- Cuando entra a su dojo, cae del cielo una **caja de regalo** con moño sobre la isla; la toca,
  se abre con brillos y sonido, y aparece "¡Kai te regaló un Cerezo Joven!". Varios regalos =
  varias cajas, de a una. Se abre una sola vez (se recuerda en el servidor).
- Límite anti-abuso: hasta 5 regalos por día por persona.

## Enfoques considerados

- Ninja: caminar de verdad (elegido) vs. levitar sobre el almohadón (más simple, menos vivo).
- Eventos: Año Nuevo + 4 estaciones (elegido) vs. solo estaciones vs. solo fechas.
- Regalos: comprar un objeto para otro (elegido) vs. también monedas (riesgo de cuentas truchas)
  vs. regalar objetos propios guardados. Destinatarios: solo aliados (elegido) vs. cualquier vecino.

## No-objetivos

- El ninja no sigue a la cámara ni se controla con el dedo.
- No hay notificaciones push de regalos (se ven al entrar al dojo).
- Los eventos no cambian precios ni dan XP extra.

## Cambios de base de datos (proyectos 2 y 3, con permiso antes de aplicarlos)

- `shop_items.season` (texto, nulo = siempre) + función de temporada activa + chequeo en
  `buy_item` y en la compra de regalo; filas de los 5 objetos nuevos.
- Regalos: columnas en `island_items` (quién lo regaló, si ya se abrió), función `gift_item`
  (SECURITY DEFINER como `buy_item`, verifica la amistad y el límite diario) y `open_gift`.

## A criterio del que construye

Modelos y colores exactos, tiempos de la máquina de estados, cantidad de fuegos y nieve,
textos menores.
