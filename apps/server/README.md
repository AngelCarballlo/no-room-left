# Servidor de La Liza

Un proceso Node 24 sirve HTTP, matchmaking de Colyseus y el WebSocket de juego. Por defecto escucha en 2567. Respeta `HOST` y `PORT`. Tras el build, el mismo origen sirve `apps/client/dist`. Para jugar por Internet hacen falta un host accesible, HTTPS/WSS, proxy con Upgrade de WebSocket y una única réplica; este paquete no los aprovisiona.

**Estado:** cada sala vive en memoria. Una caída del proceso termina sus partidas. La reconexión de 45 s recupera una sesión tras un corte de red, no tras un reinicio. No hay cuentas ni persistencia en este módulo.

### Cliente 0.16.22

- `client.create('arena', {mode:'2v2'|'3v3', hero})`: crea sala privada. Invitar con el código de ocho caracteres `room.roomId`. Entrar con `client.joinById(code, {hero})`. Nunca exponer el token de reconexión como código.
- `client.joinOrCreate('queue', {mode, hero})`: busca una sala pública del mismo modo; no entra en las salas privadas. Inicia en cuanto todos los puestos se llenen y den el listo.
- Registrar manejadores al entrar y enviar `sync` para recibir el estado actual. `lobby` contiene `code, host, mode, phase, players`; el identificador local es `room.sessionId`. `notice` indica por qué una acción de sala no se aplicó.
- `select`: `{hero, team:0|1, ready:boolean}`. En una sala privada, el anfitrión envía `start` con `{fillBots:true}` para completar los puestos vacíos; los humanos conectados deben dar el listo primero.
- `input`: intenciones `move`, `attack`, `cast` y `buy` del contrato de `packages/sim`. El servidor decide daño, compra, enfriamientos y posición a 20 pasos por segundo; cada cliente recibe únicamente el `snapshot` de su equipo.
- `ping`: `{kind:'here'|'help'|'danger',x,z}`; `chat`: `{text}`. Llegan únicamente al mismo equipo con `sender` y `team` añadidos por el servidor.
- Guardar `room.reconnectionToken` en la pestaña, no en logs ni enlaces. Un cliente nuevo puede usar `client.reconnect(token)` durante 45 s. Una salida voluntaria o la expiración del plazo en una partida pone a un bot a cargo del personaje.

### Comprobación reproducible

`npm test -w @gherkin/server` lanza un servidor local en un puerto libre y clientes SDK en procesos independientes. Verifica una sala privada 2vs2 con dos bots, movimiento y recuperación del asiento, y una cola 3vs3 con seis clientes mientras otras salas están activas. No es una prueba entre ordenadores ni de disponibilidad pública.
