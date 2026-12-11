# No Room Left

<img src="media/cover.png" width="144" alt="Vagón rojo de No Room Left, visto desde arriba, con viajeros en el interior">

**Ocho paradas. Deja libre el pasillo.**

Puzle 3D de metro para jugar sin internet. Sube a los viajeros, mira dónde se bajan y déjales una salida. ¿Metes a uno más o guardas un hueco para la siguiente parada?

<img src="media/mover-pasajero.gif" width="300" alt="Partida de No Room Left: un pasajero se mueve y libera la salida de Mercado">

## En marcha

| Paseo del Sol | Mercado | Estación Nevada | Terminal |
| :---: | :---: | :---: | :---: |
| <img src="media/01-sol.png" width="180" alt="Embarque al sol junto a un quiosco"> | <img src="media/02-lluvia.png" width="180" alt="Vagón con la salida bloqueada bajo la lluvia"> | <img src="media/03-nieve.png" width="180" alt="Parada nevada entre pinos con la salida libre"> | <img src="media/04-terminal.png" width="180" alt="Resultado y mejor marca al llegar a Terminal"> |

Las cuatro capturas y el GIF salen de una partida del prototipo Godot. No son capturas de iPhone. El sol, la lluvia y la nieve cambian el paisaje, no las reglas.

## Cómo jugar

1. Elige a un viajero del andén y toca un hueco del vagón. La forma que lleva indica su parada.
2. Si alguien no tiene salida, toca al viajero que estorba y luego a un hueco verde. Puedes deshacer la última jugada antes de cerrar las puertas.
3. Cierra las puertas para continuar. Puedes dejar viajeros esperando si prefieres guardar espacio. Cada viajero que llegue a su parada suma 100 puntos.

La partida, el récord y el ajuste de movimiento reducido se guardan en tu dispositivo.

## Ejecutar y probar

- Abre `project.godot` con **Godot 4.7**, usa el renderizador Compatibility y pulsa **F6** desde `main.tscn` o **F5** desde el editor.
- Desde un terminal: `godot --path .`
- Pruebas de reglas: `godot --headless --path . --script tests/route_test.gd`
- Prueba del guardado en un perfil temporal (Linux): `XDG_DATA_HOME="$(mktemp -d)" godot --headless --path . --script tests/save_test.gd`
- Capturas reproducibles con la app renderizando en un escritorio gráfico: `godot --path . --fixed-fps 30 --script tools/capture.gd -- --capture`

**Stack:** Godot 4.7 y GDScript; vagón original de Blender convertido a glTF; estado en JSON local. No requiere cuenta, servidor, base de datos ni conexión.

**Estado:** primera versión jugable de escritorio, preparada para continuar la adaptación a iPhone. Aún no se ha firmado ni probado en iOS. Exportar a iPhone requiere macOS, Xcode y la cuenta de Apple Developer. El modelo previsto es gratuito con anuncios entre partidas; no hay SDK publicitario integrado en esta versión.

## In English

A 3D subway puzzle about seating passengers without blocking their exit. Ride eight stops through sun, rain, and snow. Your run and personal best stay on your device.
