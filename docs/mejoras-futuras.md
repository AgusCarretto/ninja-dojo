# Mejoras a futuro — Mi Camino Ninja

Ideas anotadas el 23/12/2026, después de cerrar el ciclo completo: misiones → monedas → tienda → isla 3D → logros → muro de vecinos.
Prioridad puesta en lo **visual**, que es lo que convence a la gente.

## Ideas (en orden de impacto)

1. **Foto de tu isla para compartir.** Captura con marco, tu racha y tu nivel, lista para Instagram/WhatsApp. Es el loop viral más barato: cada usuario que la comparte muestra la app.
2. **La isla crece con el nivel.** Expansiones de terreno al subir de nivel: puente, cascada, segunda isla flotante. Da una meta grande de largo plazo y algo nuevo para mirar.
3. **Día y noche según la hora real.** Cielo, luz y faroles que se prenden de noche. Barato de hacer y muy llamativo.
4. **El ninja vive en la isla.** Camina entre los objetos y los usa: se sienta bajo el sakura, toca la campana, entrena con el muñeco.
5. **Eventos de temporada.** Objetos que sólo se consiguen por tiempo limitado (sakura en primavera, Año Nuevo, Halloween). Es lo que hace volver a la gente.
6. **Regalos entre vecinos.** Mandar un objeto o dejar un farol encendido en la isla de un amigo, que se vea cuando entra.
7. **Primeros 2 minutos (onboarding).** Isla vacía, un regalo de bienvenida y el primer objeto colocado antes de la primera tarea, para que la persona entienda el juego jugando.

## Riesgos a tener en cuenta

- **Contenido:** la tienda necesita objetos nuevos seguido; sin eso la gente deja de volver.
- **Rendimiento 3D:** probar en Androids baratos de verdad antes de lanzar.
- **Monetización:** sólo cosas estéticas (objetos, fondos, fuegos). Nunca pagar para ganar.

## Competidores para mirar

- **Focus Friend:** el más parecido (concentrarte da monedas para decorar un cuarto). Prueba de que la idea vende.
- **Finch:** mascota de autocuidado, muy exitosa y con comunidad fiel.
- **Habitica:** tareas como juego de rol; potente pero visualmente viejo.
- **Forest:** plantar árboles concentrándote; simple y pulida.
- **LifeUp:** muy configurable, sin parte social ni visual.

## Costos cuando se lance en serio (aprox., verificar al momento)

| Qué | Para qué | Costo aprox. |
|---|---|---|
| Supabase Pro | que la base no se pause sola | ~25 USD/mes |
| Vercel Pro | uso comercial (el plan gratis es no comercial) | ~20 USD/mes |
| Google Play Developer | publicar en Play Store | ~25 USD, pago único |

## Próximo paso decidido (pedido del 23/12/2026)

Prioridad para la próxima sesión de trabajo:

1. **Tutorial guiado:** primera misión, primeras monedas, primer objeto puesto, primera visita a un vecino.
2. **La isla arranca casi vacía:** sólo el tatami y el fogón. Todo lo demás (dojo, árboles, faroles, etc.) se va desbloqueando.
3. **La racha pone cosas solas en el mapa:** al llegar a 3, 7, 14, 30… días aparece automáticamente un objeto o detalle nuevo en la isla, como premio visible.
4. **Expandir el terreno:** la isla crece por nivel o por racha (más terreno, puente, cascada, segunda isla). Al usuario le gustó mucho esta idea.

Ojo al implementarlo: los usuarios que ya existen (por ejemplo `ninja_demo`) tienen la isla completa. Decidir si se les respeta lo que tienen o se los migra al sistema nuevo.
