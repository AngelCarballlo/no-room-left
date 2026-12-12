# Marea Ciega · Estación 07

Primer episodio jugable de un JRPG 2 contra 2. Un último tren, un guardián de andén y una criatura sujeta a una cadena. Todo el texto y las criaturas y dibujos son originales; no se usan marcas, personajes ni materiales de Pokémon.

- **Jugar:** sirve esta carpeta como archivos estáticos (por ejemplo `python3 -m http.server 8080`) y abre el enlace local. No requiere instalar dependencias para jugar; sin login, red de juego ni guardados. La configuración de sonido por defecto es silencio. El sonido optativo se sintetiza en el navegador.
- **Offline:** `node build.cjs` prepara `dist/marea-ciega.html`. Abre ese archivo en un navegador: contiene el juego, ilustraciones y sonido sin pedir archivos externos. No depende de una caché, ni instala un worker que pueda mantener versiones antiguas de la web. Reiniciar vuelve al principio.
- **Combate:** da una orden a cada compañero vivo, elige blanco si hace falta y confirma el turno. Ascua ataca rápido y se cubre; Bruma protege al equipo o cura usando pulsos. El Vigía y Lumbre anuncian a quién golpearán. Liberar a Lumbre exige dejarla en 16 PV o menos sin derribarla y gastar un turno que podrías dedicar a atacar. Elegir acceso y cómo resolver la emboscada cambia lo que ocurre. Hay dos finales y un cierre de derrota con reintento.
- **Pruebas:** `node --test tests/combat.test.js`. `node build.cjs` vuelve a generar los hashes SHA-256 de los recursos públicos en `marea-release.json`. `node tests/browser.cjs` usa Playwright y WebKit instalado; puedes configurar `PLAYWRIGHT_MODULE` y `QA_OUT`. Ese recorrido comprueba el toque en 320 × 568, los desenlaces, la vuelta al inicio, el sonido voluntario y el HTML autocontenido sin red.
- **Alcance:** prototipo de un episodio, no juego completo ni versión firmada para App Store. Prueba móvil automatizada en WebKit de escritorio emulado; ensayo en un iPhone físico pendiente.

Arte vectorial hecho para este episodio en `art/`. `combat.js` es un modelo determinista, `game.js` encadena las pantallas y `style.css` contiene el diseño adaptable.
