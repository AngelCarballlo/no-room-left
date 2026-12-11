# No Room Left

<img src="media/cover.png" width="144" alt="Vagón rojo de No Room Left con viajeros en su interior">

**Ocho paradas por línea. ¿Quién se baja primero?**

Si colocas a alguien que viaja hasta la última parada junto a la puerta, puede bloquear a todos los que bajan antes. Súbelos, mira el siguiente andén y deja un camino libre.

<img src="media/mover-pasajero.gif" width="310" alt="Partida: se despeja el andén derecho para que salgan dos viajeros">

## Despacho

Desde el botón **Despacho** puedes jugar seis turnos cortos con el vagón ya ocupado. Deja salir a quienes llegan antes de abrir el embarque, sube a toda la cola y prepara el siguiente andén. Tienes uno o dos cambios para las dos paradas. Al arrastrar, ves cuántos viajeros quedarían sin salida antes de gastar el cambio. Sin reloj. Puedes deshacer también un desembarque o el salto al siguiente andén: no hace falta reiniciar. Las marcas se guardan aparte; **Modo clásico** recupera tu partida anterior.
[Ver una jugada real con el pronóstico abierto](media/despacho.jpg).

### Conexión exprés

Activa **Exprés** en el selector de turnos si quieres aplicar un contrato alternativo. Sube un viajero más sin ganar otro cambio de asiento. En la última parada, todos los que bajan deben estar a un máximo de dos o tres pasos de su puerta, según el turno. Una ruta libre pero demasiado larga se marca en morado; arrastra para comprobar cuántos cumplirían el límite antes de mover. El turno se puede deshacer y sus marcas son independientes.
[Pronóstico de una jugada real](media/expres.jpg).

## Tres líneas

| Línea | Qué cambia | Meta de dominio |
| :--- | :--- | :--- |
| **1 · Paseo del Sol** | Las dos puertas abren en todas las paradas. | 15 viajeros, hasta 3 cambios. |
| **2 · Trasbordo de Ribera** | En algunos andenes solo abre la izquierda o la derecha. | 17 viajeros, hasta 4 cambios. |
| **3 · Expreso a Cumbre** | Las primeras paradas concentran viajeros que recorren casi toda la línea. | 16 viajeros, hasta 3 cambios. |

No hay reloj. Recolocar un pasajero aumenta el contador de cambios; subirlo por primera vez no. Cada viajero que llega suma **100 puntos**. Ante empate en puntos, el récord de cada línea favorece menos cambios. Cambia de línea tocando el número de arriba para dejar una partida y retomarla más tarde.

## Antes de cerrar

- El **símbolo** de cada pasajero coincide con su parada. Toca un viajero del andén y un hueco para subirlo. Entrará por el lado abierto; al bajar recorrerá el camino marcado hasta la salida.
- Arrastra a un viajero del vagón hasta otro hueco: el hueco se [resalta antes de soltar](media/arrastre.png). También puedes tocar primero al viajero y luego el hueco.
- Las **rayas** marcan la puerta cerrada. La **cruz** señala al pasajero sin salida; los **aros ocres**, a quienes le cortan el paso. La línea punteada indica un camino libre.
- **Ver siguiente** calcula el andén y las salidas de la próxima parada para quienes ya van a bordo. Si subes a otra persona, vuelve a mirar.
- **Deshacer** revierte movimientos y embarques de la parada actual hasta que cierres las puertas. Puedes dejar gente en el andén, pero no contará como entregada.

| Embarque al sol | Salida bloqueada | Previsión en la nieve | Dominio de Cumbre |
| :---: | :---: | :---: | :---: |
| <img src="media/01-sol.png" width="180" alt="Partida de Ribera: embarque al sol junto a un quiosco"> | <img src="media/02-lluvia.png" width="180" alt="En Mercado llueve y dos viajeros quedan bloqueados por el lado cerrado"> | <img src="media/03-nieve.png" width="180" alt="Vagón nevado y previsualización del andén siguiente"> | <img src="media/04-terminal.png" width="180" alt="Resumen de Cumbre con todos los pasajeros y marca personal"> |

El vagón tiene acabados mates y el andén cambia de materiales e iluminación con el tiempo. Los viajeros caminan y giran al cruzar la puerta abierta.

Imágenes y GIF capturados de partidas en Godot. No son capturas de iPhone. Sol, lluvia y nieve cambian el paisaje y la música, nunca las reglas. El ajuste de movimiento reducido desactiva precipitación y desplazamientos, sin perder las marcas de decisión.

## Ejecutar y probar

1. Abre `project.godot` con **Godot 4.8 estable**, usa Compatibility y pulsa **F5**. Desde terminal, importa una vez con `godot --headless --path . --editor --import --quit` y luego ejecuta `godot --path .`
2. Pruebas: `godot --headless --path . --script tests/route_test.gd`, `tests/depth_test.gd` y `tests/mastery_test.gd` con el mismo prefijo. Los recorridos de prueba demuestran que los objetivos de las tres líneas son alcanzables.
3. Guardado real aislado (Linux): `XDG_DATA_HOME="$(mktemp -d)" godot --headless --path . --script tests/save_test.gd`
4. Capturas con escritorio gráfico: `godot --path . --fixed-fps 30 --script tools/capture.gd -- --capture`.

**Stack:** Godot 4.8 estable, GDScript y vagón original de Blender convertido a glTF. Partidas y marcas en JSON local. Sin cuentas, base de datos, servidor ni conexión.

**Estado:** jugable en escritorio. La exportación a iPhone sigue pendiente de prueba, firma y revisión; requiere macOS/Xcode y Apple Developer. El modelo previsto es gratis con anuncios entre partidas; el SDK no está integrado.

### Ventanas y andenes

Banda sonora original sin conexión. Sol usa un piano de fieltro con escobillas; lluvia baja el pulso y oscurece la armonía; nieve deja espacio entre acordes y campanas. Las líneas tienen señales melódicas propias. La música se cruza entre biomas y se puede apagar en Pausa. Los archivos Ogg están incluidos y se regeneran con `python tools/render_score.py` (NumPy y ffmpeg solo para regenerarlos).

## In English

A 3D subway puzzle about who gets off first. Three replayable lines, changing platforms and separate local bests. Read the next platform before you fill the carriage.
