# Dojo 3D: diseño

**Fecha:** 2026-12-22 · **Rama:** `feat/dojo-3d`

## Por qué
Hacía falta una demo para mostrar en el celular, con 3D, sin perder nada de lo que ya funciona (login, misiones, tienda, social, rachas, push).

## Decisión de motor
**Three.js con React Three Fiber, dentro de la app Next.js actual.** No se usa Unity ni Godot:
- no están instalados, y cualquiera de los dos implica rehacer auth, Supabase, misiones, tienda y social;
- sus builds web pesan mucho (10-30 MB) para abrirse en un celular dentro de la TWA;
- con Three.js el 3D vive en la misma app que se empaqueta para Play Store con Bubblewrap.

## Qué se construyó
- `components/dojo3d/`: escena de una isla flotante con tarima de madera, torii, faroles de piedra, bandera nobori 忍, soporte de katanas, rocas flotantes, cielo con gradiente, sol/luna, estrellas, niebla y partículas (sakura, hojas, ceniza, luciérnagas).
- **Brasero con fuego 3D** (`Fire3D`): el tamaño sigue a la racha (`getFlameIntensity`) y el color sigue al tier de la racha (10/30/60 días) o al color de fuego comprado (`getFlamePalette`). Al tocarlo hay una llamarada, chispas, sonido y vibración.
- **Ninja chibi** (`Ninja`): medita y levita con la racha viva; con la racha en 0 se queda dormido. Al tocarlo salta.
- Los 5 fondos de la tienda se traducen a temas 3D (`theme.ts`): cielo, niebla, luces, flora y partículas.
- Se integra en la home (`DojoRoom`), en el dojo público de amigos y como portada del login.
- `/demo`: ruta pública sin login, con controles de racha, escenario y color de fuego, más un botón "Completar misión del día".

## Celular
- Cámara que se ajusta al aspecto de la pantalla. El arrastre horizontal gira la isla y el vertical sigue haciendo scroll (`touch-action: pan-y`).
- `dpr` máximo de 1.75, que baja a 1 si cae el rendimiento (`PerformanceMonitor`). El render se pausa cuando el dojo sale de pantalla o la pestaña se oculta.
- Sin WebGL se muestra el dojo 2D de siempre.
- Todo es procedural: no se descarga ningún modelo ni textura.

## Fuera de alcance
- La tienda sigue mostrando las previews 2D de los fondos.
- No hay modelos glTF externos ni postprocesado (bloom), para cuidar el rendimiento en gama media.

## Segunda vuelta (2026-12-23): escenarios más ricos e isla más grande
- **Isla de radio 6** (antes 4.3). `layout.ts` es el mapa de zonas que comparten `Island.tsx` e `IslandProps.tsx`.
- **`IslandProps`**: pagoda de 3 pisos enmarcada por el torii, colina con cascada que cae a un estanque con kois y nenúfares, arroyo con puente y cascada que cae por el borde de la isla, camino de piedras, guirnalda de farolitos, pasto y flores instanciados, fuente de piedra (tsukubai) y un santuario chico (hokora), y raíces y cristales bajo la isla.
- **`Landscape`** (paisaje lejano por escenario), con mar de nubes, nubes low-poly y cordilleras en capas en todos:
  - Amanecer: monte tipo Fuji y bandada de pájaros.
  - Bambú: colinas con bambú y una aldea con luces.
  - Templo: volcán con lava y columna de humo.
  - Noche estrellada: vía láctea y estrellas fugaces.
  - Niebla: pilares kársticos y grullas.
- **Cielo**: resplandor alrededor del sol, de la luna o del volcán. La cámara se inclinó para que el paisaje entre en pantalla en el celular.
- **Rendimiento**: `StaticBatch` junta las piezas fijas en pocas mallas con colores por vértice. Medido en el navegador, bajó de 250–495 dibujos por cuadro a 81–108, con sombras incluidas.
