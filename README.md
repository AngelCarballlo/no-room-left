# La Liza

Un MOBA 3D de Gherkin Games. Forma equipo, protege tu núcleo y abre paso por la arena enemiga.

Esta primera versión incluye salas por código, partidas 2 contra 2 y 3 contra 3, seis campeones originales, bots y un servidor que decide el resultado de las acciones. Los objetos que compras durante una partida se pagan con el oro de esa partida. No hay compras con dinero real.

## Jugar en local

Necesitas Node.js 24 LTS.

```sh
npm ci
npm run build
HOST=127.0.0.1 ALLOW_GUEST_PLAY=1 npm start
```

Abre <http://127.0.0.1:2567>. Crea una sala y comparte su código con el resto de jugadores de la prueba. Para probar en la misma máquina, abre otra sesión de navegador.

| Acción | Control |
|---|---|
| Moverse o atacar a un objetivo | Clic derecho |
| Habilidades | Q, W, E y R |
| Señalar peligro | Alt + clic |
| Comprar objetos | Tienda, junto a tu núcleo |

## Comprobar y operar

`npm run check` comprueba TypeScript, la simulación, la red y la compilación. Consulta [operaciones y publicación](docs/operations.md) para probar la build en navegador, configurar HTTPS/WebSocket y volver a una versión anterior.

Para habilitar cuentas, historial y un ranking entre amistades aceptadas, consulta la [configuración del servidor](apps/server/README.md). El alojamiento público y la tienda cosmética son fases separadas. No se requiere contratar alojamiento para la prueba local. El contenido original de No Room Left se conserva en [su rama de respaldo](https://github.com/AngelCarballlo/no-room-left/tree/backup/no-room-left-before-moba).
