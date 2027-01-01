# Checkout & Payment Methods

El checkout de KatServices tiene dos modalidades:

- **Invitado (sin cuenta)**: no requiere registro; solo pide un contacto opcional.
- **Cuenta**: aplica automáticamente el descuento de fidelidad, vincula el pedido
  al historial en `/account` y desbloquea los métodos marcados como
  `requiresAccount`.

## Flujo de una compra

1. El cliente agrega servicios al carrito y pulsa **Place order** en `/cart`.
   No elige método de pago todavía.
2. El pedido se crea en estado **pendiente de pago** (`status = pending`,
   `payment_status = unpaid`, `payment_method = null`) y el cliente es
   redirigido a `/order/[id]`.
3. En `/order/[id]` (y también desde `/account` si tiene cuenta) el cliente ve
   **Pay order** con todos los métodos disponibles. Puede elegir cualquiera,
   cambiar de método o cancelar el pedido mientras siga pendiente de pago.
   Los pedidos de invitado se pueden pagar/cancelar desde `/order/[id]`; los
   pedidos de cuenta requieren sesión del dueño.
4. Cuando la pasarela confirma el pago (retorno/webhook) o el admin lo marca
   manualmente, el pedido pasa a **pagado** (`payment_status = paid`). Desde ese
   momento el cliente ya no puede cancelarlo.
5. Cuando el servicio termina, el admin marca el pedido como **completado**.
   El admin debe marcar el pedido como pagado antes de completarlo.

Los pedidos se guardan siempre en Postgres (`orders.payment_method`,
`orders.payment_status`, `orders.payment_url` y el snapshot de conversión
`payment_currency` / `payment_amount` / `payment_rate`). El aviso interno a
Discord (`DISCORD_WEBHOOK_URL`) es opcional y best-effort: si falla, el checkout
igualmente responde OK. El cliente nunca ve menciones a Discord en el flujo de
compra.

## Conversión OSRS GP → moneda real

Los precios siempre se definen en **OSRS GP**. Cuando el cliente paga con una
moneda real (USD, CLP, EUR), la UI muestra explícitamente la conversión
`OSRS GP → moneda` (por ejemplo `125,000,000 OSRS GP → $22.50 USD`) y, al pasar
el mouse o enfocar el icono de información, muestra la tasa actual usada
(`1M OSRS GP = $0.18 USD`, indicando si es tasa en vivo de `kat-data` o el
fallback offline). La conversión también aparece en el carrito, checkout,
panel de pago, página del pedido, cuenta y admin.

La moneda que cobra cada método es fija: OSRS GP cobra GP; PayPal cobra USD;
Mercado Pago y Flow cobran CLP; transferencia, crypto y Binance cobran la moneda
fiat elegida en el carrito (o USD si el carrito está en GP).

## Métodos incluidos

| Método | ID | Disponible cuando... | Cuenta por defecto |
| --- | --- | --- | --- |
| OSRS GP | `osrsgp` | Siempre | No |
| Transferencia bancaria | `bank_transfer` | `PAYMENT_BANK_DETAILS` tiene texto | No |
| Crypto | `crypto` | `PAYMENT_CRYPTO_ADDRESS` o `PAYMENT_CRYPTO_LINK` | No |
| PayPal | `paypal` | `PAYMENT_PAYPAL_ME` o `PAYMENT_PAYPAL_LINK` | Sí (`PAYMENT_PAYPAL_GUEST=true` lo abre a invitados) |
| Mercado Pago | `mercadopago` | `PAYMENT_MERCADOPAGO_LINK` | Sí (`PAYMENT_MERCADOPAGO_GUEST=true`) |
| Binance Pay | `binance` | `PAYMENT_BINANCE_LINK` o `PAYMENT_BINANCE_PAY_ID` | Sí (`PAYMENT_BINANCE_GUEST=true`) |
| Flow | `flow` | `PAYMENT_FLOW_LINK` | Sí (`PAYMENT_FLOW_GUEST=true`) |

Los métodos que no están configurados simplemente no aparecen en el checkout.
Los métodos de pasarela aparecen bloqueados para invitados con un acceso directo
a iniciar sesión / crear cuenta.

## Variables de entorno

```bash
# URL pública y email de respaldo para pasarelas
APP_URL=https://services.pajau.cl
PAYMENT_CONTACT_EMAIL=

# Flow / Mercado Pago / PayPal API
FLOW_API_KEY=
FLOW_SECRET_KEY=
MERCADOPAGO_ACCESS_TOKEN=
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_ENV=sandbox

# OSRS GP
PAYMENT_OSRS_RSN=            # opcional: RSN que se muestra para el trade

# Transferencia bancaria (texto multilínea; cada línea se muestra al cliente)
PAYMENT_BANK_DETAILS="Banco: ...\nCuenta: ...\nTitular: ..."

# Crypto
PAYMENT_CRYPTO_NETWORK=USDT TRC20
PAYMENT_CRYPTO_ADDRESS=T...
PAYMENT_CRYPTO_LINK=          # opcional: link de procesador crypto

# PayPal
PAYMENT_PAYPAL_ME=usuario     # arma https://paypal.me/usuario/<monto>USD
PAYMENT_PAYPAL_LINK=          # alternativa: link propio con placeholders
PAYMENT_PAYPAL_GUEST=false

# Mercado Pago / Binance Pay / Flow
PAYMENT_MERCADOPAGO_LINK=
PAYMENT_MERCADOPAGO_GUEST=false
PAYMENT_BINANCE_LINK=
PAYMENT_BINANCE_PAY_ID=
PAYMENT_BINANCE_GUEST=false
PAYMENT_FLOW_LINK=
PAYMENT_FLOW_GUEST=false
```

## Placeholders

Se reemplazan en `PAYMENT_BANK_DETAILS`, `PAYMENT_CRYPTO_*`, y en los links de
pago (`PAYMENT_PAYPAL_LINK`, `PAYMENT_MERCADOPAGO_LINK`,
`PAYMENT_BINANCE_LINK`, `PAYMENT_FLOW_LINK`, `PAYMENT_CRYPTO_LINK`):

| Placeholder | Ejemplo | Significado |
| --- | --- | --- |
| `{orderId}` | `KAT-AB12CD` | ID del pedido |
| `{totalGP}` / `{gpFormatted}` | `125000000` / `125,000,000 GP` | Total en GP |
| `{currency}` | `USD` | Moneda elegida en el carrito |
| `{amount}` | `22.50` | Monto numérico en la moneda elegida |
| `{amountFormatted}` | `$22.50` | Monto formateado en la moneda elegida |
| `{fiatAmount}` / `{fiatFormatted}` | `22.50` / `$22.50` | Monto fiat (USD si el carrito está en GP) |
| `{amountUSD}`, `{amountEUR}`, `{amountCLP}` | `22.50` | Montos convertidos |
| `{usdFormatted}`, `{eurFormatted}`, `{clpFormatted}` | `$22.50` | Montos formateados |
| `{paymentCurrency}` | `USD` | Moneda real que cobra el método elegido |
| `{paymentAmount}` | `22.50` | Monto numérico en la moneda del método |
| `{paymentFormatted}` | `$22.50 USD` | Monto formateado en la moneda del método |

Los montos fiat usan las tasas en vivo de `kat-data` (con fallback a las tasas
de `lib/exchange.ts`).

## Pasarelas con API (cobro automático)

Ya están integradas de forma server-side:

- **Flow Chile**: `FLOW_API_KEY` + `FLOW_SECRET_KEY`. Crea el pago con
  `payment/create` y confirma por `payment/getStatus` en el retorno y en
  `POST /api/payments/webhook/flow`.
- **Mercado Pago Checkout Pro**: `MERCADOPAGO_ACCESS_TOKEN`. Crea la preferencia
  en CLP y confirma por `GET /api/payments/return/mercadopago` y
  `POST /api/payments/webhook/mercadopago`.
- **PayPal Orders API**: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` y
  `PAYPAL_ENV` (`sandbox` o `live`). Crea la orden en USD y captura en
  `GET /api/payments/return/paypal`. Por seguridad, en producción (`VERCEL_ENV=production`)
  PayPal sandbox no se muestra; se requiere `PAYPAL_ENV=live` y credenciales de
  una cuenta PayPal Business.

Cuando hay credenciales de API configuradas, el checkout usa la API real y
redirige a la pasarela; si no, cae al modo link/instrucciones de la sección
anterior. El estado de pago queda en `/order/[id]` (pública, sin datos de
contacto) y el admin puede corregirlo manualmente si hace falta.

## Pedidos pendientes de pago

Los pedidos pendientes y sin pagar no quedan fijos a ningún método. Desde
`/order/[id]` (invitados y cuentas) y desde `/account` (cuentas) el cliente
puede:

- **Pagar el pedido**: elegir cualquier método disponible (el mismo u otro) y
  generar las instrucciones/link de pago para ese pedido
  (`POST /api/orders/[id]/payment`; también existe el alias de cuenta
  `POST /api/account/orders/[id]/payment`).
- **Cancelar el pedido**: borrar el pedido por completo de la base de datos
  (`orders`, `order_items`, `order_images` y `reviews` en cascada) y eliminar
  sus fotos almacenadas (`POST /api/orders/[id]/cancel`; alias de cuenta
  `POST /api/account/orders/[id]/cancel`).

Los pedidos de invitado se gestionan con el ID del pedido desde `/order/[id]`.
Los pedidos vinculados a una cuenta requieren sesión del dueño. Los pedidos
pagados o completados no se pueden cancelar. Al cancelar, el pedido desaparece
de `/account` y `/admin`, y `/order/[id]` muestra una confirmación de que fue
cancelado y eliminado.

Los links de pago/instrucciones configurables siguen disponibles para Binance
Pay, crypto y transferencia bancaria (o como respaldo de las pasarelas).

## Admin

En `/admin` cada pedido muestra su estado de ciclo de vida (`Pendiente de pago`
/ `Pagado` / `Completado`), el método elegido y la conversión aplicada. El
admin puede marcar un pedido como pagado
(`PATCH /api/admin/orders/[id]/payment`) y, una vez pagado, marcarlo como
completado (`POST /api/admin/orders/[id]/complete`). No se puede completar un
pedido impago. Los pedidos cancelados se eliminan de la base de datos.

## Migración

Las migraciones de Drizzle agregan `payment_method`, `payment_status` y
`payment_url` a `orders` (`0001`/`0002`). La migración `0004` permite
`payment_method = null` hasta que el cliente elige cómo pagar y agrega el
snapshot de conversión (`payment_currency`, `payment_amount`, `payment_rate`).
La migración `0005` elimina los pedidos cancelados que quedaban en la base de
datos. Aplícalas con:

```bash
npm run db:migrate
```
