# Simulación de Gherkin Arena

Núcleo autoritativo en TypeScript sin dependencias externas. Consume las mismas rutas, orillas navegables, zonas de ocultación y campamentos de `packages/maps` que el cliente. No usa el reloj del sistema ni números aleatorios.

- `createMatch(players)`: los cuatro/seis jugadores seleccionan el mapa de una/dos calles. Los identificadores de los participantes son de la sesión, no nombres de presentación.
- `command(match, id, order)` acepta intenciones: movimiento, ataque, lanzamiento o compra. El cliente no elige daño, coste, velocidad ni tiempos de reaparición.
- `step(match)`: avanza exactamente un tick; 20 ticks = 1 segundo.
- `snapshot(match, team)`: vista para un equipo. No incluye los rivales que no ve, sus enfriamientos, su oro o los efectos privados de otras posiciones. La vista global sin equipo es para el servidor/espectador.
- Ajustes de los seis kits y sus cuatro habilidades: `src/balance.ts`. QWER están disponibles desde el inicio. En ambos mapas hay que destruir todas las torres enemigas antes del núcleo.
- Tienda: filo y coraza son mejoras acumulables (seis espacios); el tónico recupera vida/maná inmediatamente. Solo se compra vivo cerca de la fuente y con oro de esa partida. Los cosméticos no afectan al simulador.

### Desarrollo
Desde la raíz, con Node 24:
```sh
node --test packages/sim/test/battle.test.mjs
node packages/sim/balance.mjs 2v2 --mirror
node packages/sim/balance.mjs 3v3 --picks=roller,boar,scout,smith,tide,spark
```
El arnés compara composiciones en las dos orientaciones y muestra duración, núcleo restante, bajas, nivel y oro; un ganador nulo indica que se alcanzó el límite de observación de 20 minutos, no un empate automático. La simulación determinista de bots no sustituye pruebas de equilibrio con jugadores.

