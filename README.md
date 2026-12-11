# No Room Left

<img src="media/cover.png" width="144" alt="No Room Left: a cutaway red train with miniature passengers">

**Ocho paradas. Deja libre el pasillo.**

Puzle 3D para iPhone. Coloca a los viajeros, fíjate en el símbolo de su destino y hazles sitio para llegar a la puerta. En cada parada puede que tengas que mover a alguien antes de que los demás puedan bajarse. Llena el vagón si quieres mejorar tu ronda, pero deja margen para la siguiente parada.

La ruta empieza al sol en la ciudad, pasa por un tramo verde bajo la lluvia y acaba entre pinos y nieve. El tiempo cambia el paisaje, no las reglas.

## Una jugada

<img src="media/mover-pasajero.gif" width="300" alt="Prueba de animación 3D: un pasajero sale del pasillo y se mueve al asiento verde">

La figura recorre el vagón hasta el asiento libre. Es una prueba de animación de la escena 3D, no una partida grabada.

## Cuatro vistas del juego

| Embarque al sol | Trasbordo con lluvia | Parada en la nieve | Mapa de la ruta |
| :---: | :---: | :---: | :---: |
| <img src="media/01-sol.png" width="200" alt="Paseo del Sol: vagón abierto al sol, dos viajeros esperan en el andén"> | <img src="media/02-lluvia.png" width="200" alt="Mercado: cielo lluvioso, andén verde y un pasajero bloqueando la salida"> | <img src="media/03-nieve.png" width="200" alt="Estación Nevada: pinos nevados junto al vagón y el pasillo despejado"> | <img src="media/04-ruta.png" width="200" alt="Mapa de la línea que enlaza los entornos urbano, verde y nevado"> |

Son bocetos de interfaz hechos con renders originales de Blender. La portada es un candidato a icono. Las capturas de la App Store se harán en un iPhone con el juego implementado.

## Stack previsto

- **Godot 4 y GDScript:** juego 3D, controles táctiles y lógica del puzle. Pruebas iniciales en Windows; exportación y firma para iPhone con macOS y Xcode.
- **Blender:** modelos originales del vagón, viajeros y escenarios. En `design/` están la escena de lluvia editable con la animación y el generador de escenarios.
- **JSON local:** partidas y récords en el dispositivo. Sin cuentas, servidor ni base de datos.
- **Gratis:** los anuncios se plantean solo entre partidas y no están integrados todavía. En modo avión o si no se carga un anuncio, se puede jugar igual.

**Estado:** diseño y prototipo visual. Aún no hay un juego jugable ni ficha publicada.

## In English

A 3D subway puzzle about seating passengers without blocking their exit. Eight stops take you from a sunny city to a rainy stretch and a snowy station. Play offline; progress stays on the device.
