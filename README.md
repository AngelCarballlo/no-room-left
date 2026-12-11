# No Room Left

**Un vagón, varias paradas y solo un puñado de cambios de asiento.**

[**Jugar en el navegador**](https://gherkin-games.cream-raven-3881.chatgpt.site/play/no-room-left/)

<img src="media/service-cover.webp" width="320" alt="Vagón rojo junto al andén del Mercado durante una partida">

## El primer servicio

1. **Abre las puertas** para que bajen quienes han llegado.
2. **Sube a quienes esperan.** Toca a un viajero en el andén o su billete y elige un asiento. En el primer servicio, los círculos señalan plazas libres; un triángulo avisa de que esa plaza complicaría la siguiente salida.
3. **Cierra y sal.** Si alguien no tiene paso, recoloca a quien le bloquea. **Deshacer** también recupera el andén anterior.

La campaña tiene cinco servicios de tres o cuatro paradas con una reserva de cambios compartida para todo el viaje. En el último, una pareja necesita dos plazas contiguas. **Turnos** también conserva los retos Despacho, Exprés y las tres líneas clásicas con sus propios récords.

| Deja bajar | Consulta la próxima salida | Sube a una pareja | Completa el servicio |
| :---: | :---: | :---: | :---: |
| <img src="media/service-start.webp" width="180" alt="Mercado con pasajeros listos para bajar"> | <img src="media/service-forecast.webp" width="180" alt="El pronóstico indica si alguien quedaría sin salida"> | <img src="media/service-pair.webp" width="180" alt="Dos plazas contiguas para un billete doble"> | <img src="media/service-complete.webp" width="180" alt="Resultado del servicio al llegar a la última parada"> |

<img src="media/service-departure.gif" width="250" alt="Animación real: los viajeros cruzan por la puerta que da al andén y el vagón se pone en marcha">

Capturas de Godot. El andén se dibuja detrás de la interfaz, el vagón sale y llega físicamente y los viajeros usan la puerta que toca. Sol, lluvia y nieve cambian el entorno y la música. **Movimiento reducido** elimina esos desplazamientos sin cambiar el puzle.

## Desarrollo

- **Godot 4.8 estable**, GDScript y vagón original glTF. Renderer Compatibility. El export web usa la plantilla 4.7.2 de la compilación automatizada.
- Importar: `godot --headless --path . --editor --import --quit`. Jugar: F5 o `godot --path .`.
- Nativo: pausas, marcas y servicio en curso en un JSON local. Web: última compilación pública y partida nueva al abrir, sin login.
- Sonido original: `python3 tools/render_rail_cues.py` para los efectos; `tools/render_score.py` para la banda sonora. [Licencia de las fuentes](assets/wayfinding/LICENSE-DejaVu.txt).
- Sigue pendiente la distribución firmada y la comprobación en iPhone físico.
