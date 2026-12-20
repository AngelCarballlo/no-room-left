# Diagnóstico Stripe Sandbox (desconectado de La Liza)

Esta prueba de integración **no forma parte del servidor, la web ni los workspaces de La Liza**. No tiene una ruta de checkout, webhook, pantalla pública, cambios a la base de datos ni permiso para modificar inventarios o fichas. Dejarla en una rama separada evita añadir una dependencia de pagos a la beta entre amigos. La tienda de Marcas de Marea funciona como antes.

## Qué está preparado

El SDK oficial de Stripe Node está fijado en `23.4.0` (API `2026-12-16.endive`). El adaptador solo arranca con `enabled: true`, Node en modo local de desarrollo o prueba, un origen de retorno numérico loopback explícito y credenciales de tipo test. En la suite se exige el transporte offline; sin ninguna opción explícita el adaptador no se instancia.

- **Checkout alojado de diagnóstico:** una línea fija de 1,00 € *simulados*, sin SKU del juego ni datos de cuenta. Incluye la leyenda de que no se cobra ni entrega nada. La misma operación UUID reutiliza la clave de idempotencia. Solo se devuelve una sesión `cs_test_` abierta, con `livemode: false`, referencia coincidente y URL válida del Checkout oficial.
- **Comprobación de una notificación en memoria:** el SDK valida la firma sobre el cuerpo crudo. Se acepta solo `checkout.session.completed` de prueba, con el mismo identificador de sesión y operación, estado pagado de prueba, moneda e importe esperados. Esto no es un recibo comercial, no guarda el evento, no concede ningún objeto, y no confía en la página de retorno.
- Tanto sesión como notificación deben declarar `livemode: false`; la firma de webhook por sí sola no distingue entornos. No se imprimen secretos, cargas privadas, URLs de sesión ni errores detallados del proveedor.

## Prueba local sin Stripe

Desde este directorio y con Node 24:
```sh
npm ci --workspaces=false --ignore-scripts --no-audit --fund=false
npm run typecheck
npm test
```
El instalador descarga la librería oficial si no está en caché; las pruebas interceptan el transporte del **SDK real** con respuestas en memoria. Las firmas se generan como fixture por el SDK con un secreto sintético. No hay petición a la API de Stripe, Checkout real visitado, creación de cuenta, compra ni uso de credenciales de una cuenta.

## Qué falta antes de probar una pasarela externa

Solo con confirmación expresa: una cuenta Stripe Sandbox dedicada (no el modo real ni un destino de la beta), una clave de prueba de ese espacio y su propio secreto de firma, entregados por un canal de secretos y nunca pegados al repositorio o al chat. Hará falta un lanzador local autorizado que ofrezca las pantallas de retorno y use exclusivamente datos de prueba. Entonces se podrá confirmar con Stripe el ciclo de una sesión y un evento sintéticos. Esta rama no trae ese lanzador, ni habilitación desde una variable global de la beta, ni endpoint de escucha. Enviar una notificación real requerirá abrir y autorizar por separado el mecanismo de pruebas.

Si alguna vez se pide integración persistente, necesita otra revisión y almacenamiento aislado con eventos/operaciones únicos, verificación previa de la identidad del operador y límites de creación. La prueba actual no queda conectada a derechos, saldo ni tienda. Pasar a dinero real queda fuera, incluso si funciona en Sandbox.

Referencias oficiales: [entorno Sandbox](https://docs.stripe.com/testing-use-cases), [Stripe Node 23.4.0](https://github.com/stripe/stripe-node/releases/tag/v23.4.0), [Checkout Sessions](https://docs.stripe.com/api/checkout/sessions/create), [modo de la sesión](https://docs.stripe.com/api/checkout/sessions/object), [idempotencia](https://docs.stripe.com/api/idempotent_requests), [firma y cuerpo sin parsear](https://docs.stripe.com/events/manage-webhook-endpoints#signature-errors).
