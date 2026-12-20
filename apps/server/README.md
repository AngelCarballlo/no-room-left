# Servidor de La Liza

Un proceso Node 24 sirve HTTP, matchmaking de Colyseus y el WebSocket de juego. Por defecto escucha en 2567. Respeta `HOST` y `PORT`. Tras el build, el mismo origen sirve `apps/client/dist`. Para jugar por Internet hacen falta un host accesible, HTTPS/WSS, proxy con Upgrade de WebSocket y una única réplica; este paquete no los aprovisiona.

**Estado:** cada sala vive en memoria. Una caída del proceso termina sus partidas. La reconexión de 45 s recupera una sesión tras un corte de red, no tras un reinicio. Los resultados finalizados pueden persistir en PostgreSQL; el estado en vivo nunca se escribe en la base de datos.

### Cliente 0.16.22

- `client.create('arena', {mode:'2v2'|'3v3', hero})`: crea sala privada. Invitar con el código de ocho caracteres `room.roomId`. Entrar con `client.joinById(code, {hero})`. Nunca exponer el token de reconexión como código.
- `client.joinOrCreate('queue', {mode, hero})`: busca una sala pública del mismo modo; no entra en las salas privadas. Inicia en cuanto todos los puestos se llenen y den el listo.
- Registrar manejadores al entrar y enviar `sync` para recibir el estado actual. `lobby` contiene `code, host, mode, phase, players`; el identificador local es `room.sessionId`. `notice` indica por qué una acción de sala no se aplicó.
- `select`: `{hero, team:0|1, ready:boolean}`. En una sala privada, el anfitrión envía `start` con `{fillBots:true}` para completar los puestos vacíos; los humanos conectados deben dar el listo primero.
- `input`: intenciones `move`, `attack`, `cast` y `buy` del contrato de `packages/sim`. El servidor decide daño, compra, enfriamientos y posición a 20 pasos por segundo; cada cliente recibe únicamente el `snapshot` de su equipo.
- `ping`: `{kind:'here'|'help'|'danger',x,z}`; `chat`: `{text}`. Llegan únicamente al mismo equipo con `sender` y `team` añadidos por el servidor.
- Guardar `room.reconnectionToken` en la pestaña, no en logs ni enlaces. Un cliente nuevo puede usar `client.reconnect(token)` durante 45 s. Una plaza con cuenta exige una sesión vigente de la misma cuenta en el momento de reanudar; volver a iniciar sesión es válido, una sesión caducada o revocada no. El modo de prueba local explícito admite recuperar plazas invitadas. Una salida voluntaria o la expiración del plazo en una partida pone a un bot a cargo del personaje.

### Comprobación reproducible

`npm test -w @gherkin/server` lanza un servidor local en un puerto libre y clientes SDK en procesos independientes. Verifica una sala privada 2vs2 con dos bots, movimiento y recuperación del asiento, y una cola 3vs3 con seis clientes mientras otras salas están activas. No es una prueba entre ordenadores ni de disponibilidad pública.


## Cuentas e invitación

- `DATABASE_URL`: una base PostgreSQL dedicada a La Liza, con permisos para crear las tablas de su esquema y usarlas. El servidor aplica la migración inicial al arrancar. Si no se configura, la API de cuentas responde 503 y las partidas quedan cerradas salvo modo invitado local. No subir URLs con credenciales al repositorio.
- `ARENA_PREVIEW_INVITE`: invitación privada de 24–512 caracteres, generada con suficiente entropía y compartida solo con el grupo. El formulario envía el valor en el cuerpo JSON del registro. No se imprime ni se devuelve al cliente. Sin una invitación configurada, un servidor privado no acepta altas. Cambiarla limita altas futuras; no revoca cuentas anteriores.
- `PUBLIC_ORIGIN`: origen HTTPS exacto del servidor (API y cliente del juego bajo el mismo host). Obligatorio con PostgreSQL en producción. La cookie de sesión es HttpOnly, SameSite=Strict, Secure bajo HTTPS; caduca a los siete días. Cerrar sesión revoca el token actual.
- `ACCOUNT_TRUST_PROXY_HOPS`: opcional, solo si controlas y conoces toda la ruta de proxies. De lo contrario no se confía en cabeceras reenviadas. Las operaciones de acceso tienen un límite temporal local por IP.
- `HOST=127.0.0.1 ALLOW_GUEST_PLAY=1 npm start`: modo de prueba local explícito y reversible. Rechaza hosts no loopback y `NODE_ENV=production`. En cualquier otro modo crear, buscar o entrar en salas requiere una sesión autenticada. El código de sala sigue siendo obligatorio para invitaciones privadas.

### API propia

`GET /api/v1/account/access` indica si hay cuentas, si son obligatorias y si el registro requiere invitación, sin revelar el valor. Registro, login, logout, perfil, historial, amigos y clasificación viven bajo `/api/v1/account`. Los alias son seudónimos de 3–24 caracteres ASCII. No se solicitan nombres reales, imágenes ni correo. No hay recuperación por email ni pagos en este módulo. Las contraseñas se hashean con bcryptjs y los tokens aleatorios de sesión se guardan por hash.

Las partidas se registran desde el resultado terminal del simulador para las cuentas autenticadas al entrar en la sala; no se pueden enviar resultados desde el navegador. Reintentar una misma partida no duplica el historial ni sus estadísticas. El servidor intenta salvar fallos breves de base de datos, no promete recuperación de resultados tras caída del proceso. El ranking no es público: solo la cuenta actual y amistades mutuas. Los totales incluyen partidas terminadas con bots.

`TEST_DATABASE_URL=postgresql://… npm test -w @gherkin/server` ejercita además una instancia PostgreSQL separada; el rol de pruebas necesita permisos para crear y eliminar un esquema temporal. Si no hay URL de pruebas se informa como omitida.

`GET /healthz` indica que el proceso escucha. `GET /readyz` indica que la base de cuentas responde o que el modo invitado local está habilitado (200); si no, devuelve 503. Ambos informan el protocolo sin datos privados. El chequeo comparte una consulta y reutiliza su resultado durante 1,5 s.

La prueba `test/completed-match.test.mjs` usa dos clientes Colyseus autenticados y el servidor de verdad: dos bots destruyen el núcleo, la fase terminal guarda un solo resultado y, tras reiniciar, los historiales siguen intactos mientras se pierde la partida que seguía en curso. El primer reloj se acelera mediante un módulo que solo precarga el runner de pruebas; no cambia ninguna regla de simulación, no escribe resultados desde el test y no se puede invocar por red. El segundo reloj y el reinicio usan el funcionamiento normal.

Para comprobar además la pantalla real de historial en Chromium, compila primero el cliente con interfaz de cuentas y ejecuta:
```sh
TEST_DATABASE_URL=postgresql://… ARENA_HISTORY_BROWSER=/ruta/a/chromium \
  node --test apps/server/test/completed-match.test.mjs
```
Opcionalmente, `ARENA_HISTORY_SCREENSHOT` guarda una captura con cuentas sintéticas. La prueba utiliza solo la instancia PostgreSQL local y su propio esquema temporal.

## Cosméticos sin pagos

`GET /api/v1/account/shop` devuelve el saldo, catálogo, inventario propio, objetos equipados y las 50 últimas operaciones visibles para esa cuenta. `POST /shop/purchase` recibe `{sku, recipientId?}` bajo el mismo prefijo y una cabecera `Idempotency-Key` con un UUID nuevo por intención de compra. Repetir una compra aplicada devuelve su recibo anterior sin volver a cobrar. Usar esa clave para otro artículo o destinatario devuelve un conflicto. Un regalo es una compra directa, solo para una amistad ya aceptada; queda en los historiales de ambos. `POST /shop/equip` recibe `{kind,sku}` (o `sku:null` para quitarlo); todos los cambios son de presentación y no modifican el simulador ni sus estadísticas.

Las Marcas de Marea solo se obtienen por resultados elegibles: victoria 28, derrota 20, máximo diez premios por día UTC. La sala autoritativa exige una cuenta activa a cada lado, umbral de duración, órdenes aceptadas en tres periodos distintos y actividad reciente y conexión humana al terminar. Las partidas de práctica, abandonos y victorias contra bots sin rivales humanos no producen fichas. Resultado, premio y asiento del libro mayor se escriben en la misma transacción; las compras y regalos comprueban saldo, amistad, propiedad y topes dentro del bloqueo de las cuentas. No hay dinero real, pagos, proveedor externo ni transferencia de saldo.

Solo se habilita un icono si consta en `apps/client/dist/art/cosmetics/available.json` (versión 1) y su SVG verificado está en la misma build. Sin build o recurso, no se puede comprar. La publicación del catálogo y los archivos visuales debe probarse junta antes de activar esas referencias en una versión.

## Espectadores de una sala privada

El anfitrión conectado de una sala privada puede invitar a hasta cuatro amistades aceptadas, desde el vestíbulo o durante el encuentro. La cuenta invitada recibe un código separado con prefijo `S-` que no permite entrar como jugador, no reserva plazas, no sirve para reconectar ni permite enviar órdenes. La vista mantiene la niebla del bando del anfitrión y llega con 45 segundos de retraso desde la captura, incluido el resultado. No devuelve oro, compras, maná ni enfriamientos. Las invitaciones desaparecen al revocar, rechazar, retirar la amistad, entrar como jugador o cerrarse una sala sin resultado. Si todos salen después de terminar, solo se retiene el resultado filtrado, disponible al cumplir su retraso y durante 30 s más. Conserva los permisos y la revocación del anfitrión; no hay repeticiones ni se mantiene abierta la sala.

Los métodos HTTP viven bajo `/api/v1/account/spectate` y requieren sesión vigente. `GET` lista tus invitaciones; `GET /:code` devuelve `waiting`, `playing` o `ended` y una instantánea solo cuando ha cumplido su retardo. `POST /invite` y `POST /revoke` reciben `{code,friendId}` con el código de sala del anfitrión. `POST /:code/decline` usa el código de espectador. El cliente consulta la vista una vez por segundo.

`TEST_DATABASE_URL=postgresql://… ARENA_WATCH_REAL_DELAY=1 node --test apps/server/test/spectator.test.mjs` prueba una sesión normal y espera los 45 segundos reales. El runner habitual usa un reloj acelerado aislado, no configurable en el servidor desplegado.
