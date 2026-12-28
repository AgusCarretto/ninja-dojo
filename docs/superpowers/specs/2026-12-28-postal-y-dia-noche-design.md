# Postal para compartir + día y noche — diseño

Fecha: 2026-12-28 · Estado: aprobado en el chat ("Vamos con A")

## Por qué

"A la gente le convence lo visual." La isla es lo más lindo de la app y hoy no sale del celu de
cada uno. Una postal lista para WhatsApp/Instagram trae gente nueva; el ciclo de día y noche hace
que la isla se sienta viva y que valga la pena volver a distintas horas.

## Parte 1 — Postal para compartir

- Botón 📸 "Foto" arriba a la derecha del dojo **propio** (no en el de otros, no decorando, no
  durante una escena de zona).
- Al tocarlo se renderiza la isla en vertical 1080×1920 (formato historia/estado) con una cámara
  propia de "postal": de frente al fogón, alta, encuadrando la isla y las islitas abiertas
  (las bloqueadas pueden asomar: dan ganas de abrirlas). No usa la cámara del usuario.
- Encima, en 2D: arriba la marca "MI CAMINO NINJA"; abajo el nombre del ninja, "Nivel N",
  "🔥 N días de racha" y el link al dojo público (`/dojo/<usuario>`). Degradés oscuros detrás del
  texto para que se lea sobre cualquier cielo.
- Se abre una hoja con la vista previa y dos botones: **Compartir** (menú nativo con la imagen y
  el texto "Mirá mi isla en Mi Camino Ninja: <link>") y **Guardar** (descarga el PNG/JPG). Si el
  navegador no puede compartir archivos, solo queda Guardar.
- Fallo al generar → toast "No se pudo sacar la foto" y nada más.

## Parte 2 — Día y noche (opción A)

- Solo los fondos de día cambian con la hora local del celu: **Amanecer de montaña** (`sunrise`,
  el gratis) y **Niebla del alba** (`dawn_mist`). Bambú nocturno, Noche estrellada y Templo de
  fuego quedan como se compraron.
- Fases: mañana 6–10 h (el look actual), día 10–18 h, atardecer 18–21 h, noche 21–6 h.
- Cada fase cambia cielo, niebla, luces, sol/luna y altura del sol; el paisaje (montañas, mar,
  nubes) se tiñe con un ajuste de color por fase para que no quede rosado bajo un cielo azul.
- De noche: luna, estrellas y luciérnagas (las mismas que ya tienen los fondos nocturnos), y los
  faroles de piedra muestran un halo cálido.
- Se revisa la hora cada minuto; al cambiar de fase la escena se rearma (pasa pocas veces al día).
- La demo (`/demo`) tiene un chip para recorrer las fases y poder mostrarlo sin esperar.
- El dojo de un amigo se ve con la hora de quien mira.

## Enfoques considerados

- **A (elegido):** cambian solo los fondos de día; los comprados de noche/volcán se respetan.
- B: cambian todos — más efecto, pero pisa lo que la gente compró.
- C: solo el fondo gratis — lo más simple, se pierde al comprar otro fondo.

Postal: render dedicado a resolución fija (elegido) vs. captura de lo que se ve en pantalla
(baja resolución en celu y depende de dónde dejó la cámara el usuario).

## No-objetivos

- No hay transición animada entre fases (salto al cambiar de fase).
- No se guarda la postal en el servidor ni se genera imagen OG del link.
- Sin cambios de base de datos.

## A criterio del que construye

Colores exactos por fase, encuadre fino de la postal, tipografía de la postal (Geist del sitio),
JPG vs PNG.
