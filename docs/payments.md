# Checkout & Payment Methods

El checkout de KatServices tiene dos modalidades:

- **Invitado (sin cuenta)**: no requiere registro; solo pide un contacto opcional
  y muestra los métodos de pago disponibles para invitados.
- **Cuenta**: aplica automáticamente el descuento de fidelidad, vincula el pedido
  al historial en `/account` y desbloquea los métodos marcados como
  `requiresAccount`.

Los pedidos se guardan siempre en Postgres (`orders.payment_method` y
`orders.payment_status`). El aviso interno a Discord (`DISCORD_WEBHOOK_URL`) es
opcional y best-effort: si falla, el checkout igualmente responde OK. El cliente
nunca ve menciones a Discord en el flujo de compra.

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

Los links de pago/instrucciones configurables siguen disponibles para Binance
Pay, crypto y transferencia bancaria (o como respaldo de las pasarelas).

## Admin

En `/admin` cada pedido muestra el método de pago y su estado
(`Pagado` / `Pago pendiente`), con un botón para alternar el estado mediante
`PATCH /api/admin/orders/[id]/payment`.

## Migración

La migración de Drizzle agrega `payment_method` (default `osrsgp`) y
`payment_status` (default `unpaid`) a `orders`. Aplícala con:

```bash
npm run db:migrate
```
